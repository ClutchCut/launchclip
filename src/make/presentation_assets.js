// The static deck shares LaunchClip's style-pack palette, font registry and
// generation budget path. Rendered HTML only embeds validated raster bytes.
import { createRequire } from "node:module";
import { mkdir, readFile, readdir, realpath, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { contrastRatio, mixColor } from "@launchclip/core/catalog-b-base.mjs";
import { registeredFamily, registryFontFaces, fontFaceRule, FONT_ROLE_DEFAULTS } from "@launchclip/core/fonts.mjs";
import { resolveStyleV2 } from "../style_store.js";
import { presentationImageSlots } from "./presentation_canvas.js";
import { makeGenerator } from "./generate.js";

const require = createRequire(import.meta.url);
const IMAGE = /\.(png|jpe?g|webp)$/i;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const STYLE_FOR_THEME = { professional: "minimal-tech", playful: "comic-print", indie: "paper-collage" };
const hex = (value) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const bestText = (bg, colors) => colors.reduce((best, color) => contrastRatio(color, bg) > contrastRatio(best, bg) ? color : best);

export async function presentationStyle(plan, options, cwd) {
  const requested = options.style ?? (!plan.brand ? STYLE_FOR_THEME[plan.theme] : null);
  const loaded = requested ? await resolveStyleV2(requested, { projectDir: cwd }) : null;
  const source = loaded?.pack?.brand ?? plan.brand;
  const fonts = Object.fromEntries(["display", "body", "meta"].map(role => [role, registeredFamily(source?.fonts?.[role]) ?? FONT_ROLE_DEFAULTS[role]]));
  const faces = registryFontFaces([...new Set(Object.values(fonts))]).filter(face => face.style === "normal");
  const fontCss = (await Promise.all(faces.map(async face => fontFaceRule(face, `data:font/woff2;base64,${(await readFile(require.resolve(face.module))).toString("base64")}`)))).join("\n");
  const typeCss = Object.entries(fonts).map(([role, family]) => `--${role}-font:'${family}'`).join(";");
  const name = loaded?.name ?? plan.style ?? plan.theme ?? "light";
  let paletteCss = "";
  let brand = null;
  if (source?.colors) {
    const colors = Object.fromEntries(Object.entries(source.colors).filter(([role, value]) => ["bg", "paper", "ink", "primary", "accent"].includes(role) && hex(value)));
    const bg = colors.bg ?? "#f8f7f3";
    const candidates = [colors.paper, colors.ink, "#111111", "#ffffff"].filter(hex);
    const ink = bestText(bg, candidates);
    const panel = mixColor(ink, bg, 0.06);
    const accent = [colors.accent, colors.primary, ink].filter(hex).find(color => contrastRatio(color, bg) >= 4.5 && contrastRatio(color, panel) >= 4.5) ?? ink;
    const cover = colors.primary ?? bg;
    const coverInk = bestText(cover, candidates);
    paletteCss = `--bg:${bg};--ink:${ink};--muted:${ink};--accent:${accent};--panel:${panel};--line:${mixColor(ink, bg, 0.28)};--cover:${cover};--cover-ink:${coverInk};--cover-accent:${coverInk};--cover-muted:${coverInk};`;
    brand = { colors, fonts };
  }
  return { name, brand, css: `${fontCss}\nbody[class]{${typeCss};${paletteCss}}` };
}

export async function availablePresentationImages(root) {
  if (!root) return [];
  const files=[];
  async function visit(dir,prefix,depth) {
    const entries=(await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name));
    for(const entry of entries) {
      if(files.length>=200)return;
      const relative=prefix?prefix+"/"+entry.name:entry.name;
      if(entry.isFile()&&IMAGE.test(entry.name))files.push(relative);
      else if(entry.isDirectory()&&!entry.name.startsWith(".")&&depth<3)await visit(path.join(dir,entry.name),relative,depth+1);
    }
  }
  await visit(root,"",0);
  return files;
}

async function readableImage(root, src) {
  if (path.isAbsolute(src) || path.win32.isAbsolute(src) || src.includes("\\") || src.split("/").some(part => part === ".." || part === ".")) throw new Error("slide image src must be a relative file inside the supplied assets directory");
  const base = await realpath(root);
  const file = await realpath(path.resolve(base, src));
  const relative = path.relative(base, file);
  if (!relative || relative.startsWith(".."+path.sep) || relative === ".." || path.isAbsolute(relative)) throw new Error("slide image must stay inside the supplied assets directory");
  return file;
}

async function imageBytes(file) {
  const info = await stat(file);
  if (!info.isFile() || info.size > MAX_IMAGE_BYTES) throw new Error("slide images must be ordinary PNG, JPEG or WebP files of at most 12 MB");
  const bytes = await readFile(file);
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error("slide image exceeds 12 MB");
  return validatedRaster(bytes);
}
function validatedRaster(bytes) {
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error("slide image exceeds 12 MB");
  const kind = bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) ? "png"
    : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? "jpeg"
      : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" ? "webp" : null;
  if (!kind) throw new Error("slide image is not a PNG, JPEG or WebP file");
  return { bytes, kind };
}

// Shared by the revision lane: validate bytes without changing the source plan
// or writing any files. Paths are bounded to the caller's supplied root.
export async function readPresentationImage(image, root) {
  if (image.data) {
    const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image.data);
    if (!match || match[2].length > Math.ceil(MAX_IMAGE_BYTES*4/3)) throw new Error("invalid embedded raster image");
    const raster = validatedRaster(Buffer.from(match[2], "base64"));
    if (raster.kind !== match[1]) throw new Error("embedded image type does not match its bytes");
    return raster;
  }
  if (!image.src) throw new Error("slide image needs a local raster file or embedded data");
  return imageBytes(await readableImage(root, image.src));
}

export async function preparePresentationImages(plan, { project, root, options, adapters, prompt, brand }) {
  const images = new Map();
  const slots=presentationImageSlots(plan);
  const needsGeneration = slots.filter(slot=>slot.image.prompt);
  const supplied = new Map();
  let total = 0;
  for (const slot of slots) {
    if (!slot.image.src && !slot.image.data) continue;
    const image = await readPresentationImage(slot.image, root);
    total += image.bytes.length;
    if (total > 80 * 1024 * 1024) throw new Error("presentation images exceed 80 MB; resize them before exporting the self-contained deck");
    supplied.set(slot.key, image);
  }
  let generated = new Map();
  if (needsGeneration.length && !options.planOnly) {
    if (!options.generate && !options.generateImage) throw new Error("slides request generated pictures; supply local image src files or opt in with --generate <provider> and --budget");
    const generator = await (adapters.presentationGenerator ?? makeGenerator)({ project, text: prompt, format: { width: 1200, height: 900, fps: 30 }, options, env: adapters.env ?? process.env, adapters, say: adapters.notice ?? (() => {}) }, { brand });
    try {
      const results = await Promise.allSettled(needsGeneration.map(async slot => {
        const {image,index,key,name,width,height}=slot;
        const scale=1200/Math.max(width,height);
        const size={width:Math.max(256,Math.round(width*scale)),height:Math.max(256,Math.round(height*scale))};
        const shot = await generator.findShot({ id: `presentation-${name}`, type: "image", still: true, keyframeOnly: true, shows: plan.direction?.artDirection ? `${image.prompt}. Consistent deck art direction: ${plan.direction.artDirection}` : image.prompt, format: size, duration: 4 });
        if (!shot?.file) throw new Error(`slide ${index + 1}: image generation was refused or failed; use an approved provider/budget or supply a local file`);
        return [key, shot.file];
      }));
      const failed = results.find(result => result.status === "rejected");
      if (failed) throw failed.reason;
      generated = new Map(results.map(result => result.value));
    } finally { await generator.close(); }
  }
  for (const slot of slots) {
    const image = supplied.get(slot.key) ?? (generated.has(slot.key) ? await imageBytes(generated.get(slot.key)) : null);
    if (!image) continue; // plan-only: show the promised picture as a placeholder.
    const { bytes, kind } = image;
    if (generated.has(slot.key)) total += bytes.length;
    if (total > 80 * 1024 * 1024) throw new Error("presentation images exceed 80 MB; resize them before exporting the self-contained deck");
    const relative = `presentation-assets/${slot.name}.${kind}`;
    await mkdir(path.join(project, "presentation-assets"), { recursive: true });
    await writeFile(path.join(project, relative), bytes);
    slot.image.src=relative;
    delete slot.image.prompt;
    delete slot.image.data;
    images.set(slot.key, `data:image/${kind};base64,${bytes.toString("base64")}`);
  }
  return images;
}
