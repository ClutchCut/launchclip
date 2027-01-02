// The static deck shares LaunchClip's style-pack palette, font registry and
// generation budget path. Rendered HTML embeds validated local raster and video bytes.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, realpath, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { registeredFamily, registryFontFaces, fontFaceRule, FONT_ROLE_DEFAULTS, SYMBOL_FALLBACK } from "@launchclip/core/fonts.mjs";
import { resolveStyleV2 } from "../style_store.js";
import { MAX_VIDEO_BYTES, MAX_DECK_VIDEO_BYTES, VIDEO_EXTENSION, localVideoPath, presentationVideoSlots, videoKind } from "./presentation_video.js";
import { presentationImageSlots } from "./presentation_canvas.js";
import { makeGenerator } from "./generate.js";
import { paletteCSS, resolvePalette, selectedWorld, worldBrand, validHex } from "./presentation_theme.js";

const require = createRequire(import.meta.url);
const IMAGE = /\.(png|jpe?g|webp|gif)$/i;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const STYLE_FOR_THEME = { professional: "minimal-tech", playful: "comic-print", indie: "paper-collage" };


export async function presentationStyle(plan, options, cwd) {
  const requested = options.style ?? (!plan.brand && !plan.designWorld ? STYLE_FOR_THEME[plan.theme] : null);
  const loaded = requested ? await resolveStyleV2(requested, { projectDir: cwd }) : null;
  const source = loaded?.pack?.brand ?? plan.brand ?? worldBrand(plan.designWorld);
  const fonts = Object.fromEntries(["display", "body", "meta"].map(role => [role, registeredFamily(source?.fonts?.[role]) ?? FONT_ROLE_DEFAULTS[role]]));
  const faces = registryFontFaces([...new Set([...Object.values(fonts),SYMBOL_FALLBACK])]).filter(face => face.style === "normal");
  const fontCss = (await Promise.all(faces.map(async face => fontFaceRule(face, `data:font/woff2;base64,${(await readFile(require.resolve(face.module))).toString("base64")}`)))).join("\n");
  const typeCss = Object.entries(fonts).map(([role, family]) => `--${role}-font:'${family}'`).join(";")+ `;--symbols-font:'${SYMBOL_FALLBACK}'`;
  const name = loaded?.name ?? plan.style ?? plan.designWorld ?? plan.theme ?? "light";
  let paletteCss = "";
  let brand = null;
  if (source?.colors) {
    const colors = Object.fromEntries(Object.entries(source.colors).filter(([role, value]) => ["bg", "paper", "ink", "primary", "secondary", "accent"].includes(role) && validHex(value)));
    const roles = resolvePalette(colors);
    paletteCss = paletteCSS(roles)+`--bg:${roles.bg};--ink:${roles.ink};--muted:${roles.muted};--accent:${roles["accent-text"]};--panel:${roles.panel};--line:${roles.line};--cover:${roles.cover};--cover-ink:${roles["on-cover"]};--cover-accent:${roles["on-cover"]};--cover-muted:${roles["on-cover"]};`;
    brand = { colors, fonts };
  }
  return { name, brand, css: `${fontCss}\nbody[class]{${typeCss};${paletteCss}}` };
}

async function availablePresentationAssets(root,extension) {
  if (!root) return [];
  const files=[];
  async function visit(dir,prefix,depth) {
    const entries=(await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name));
    for(const entry of entries) {
      if(files.length>=200)return;
      const relative=prefix?prefix+"/"+entry.name:entry.name;
      if(entry.isFile()&&extension.test(entry.name))files.push(relative);
      else if(entry.isDirectory()&&!entry.name.startsWith(".")&&depth<3)await visit(path.join(dir,entry.name),relative,depth+1);
    }
  }
  await visit(root,"",0);
  return files;
}

export const availablePresentationImages = root => availablePresentationAssets(root,IMAGE);
export const availablePresentationVideos = root => availablePresentationAssets(root,VIDEO_EXTENSION);

async function readableImage(root, src, type="image") {
  if (path.isAbsolute(src) || path.win32.isAbsolute(src) || src.includes("\\") || src.split("/").some(part => part === ".." || part === ".")) throw new Error(`slide ${type} src must be a relative file inside the supplied assets directory`);
  const base = await realpath(root);
  const file = await realpath(path.resolve(base, src));
  const relative = path.relative(base, file);
  if (!relative || relative.startsWith(".."+path.sep) || relative === ".." || path.isAbsolute(relative)) throw new Error(`slide ${type} must stay inside the supplied assets directory`);
  return file;
}

async function imageBytes(file) {
  const info = await stat(file);
  if (!info.isFile() || info.size > MAX_IMAGE_BYTES) throw new Error("slide images must be ordinary PNG, JPEG, WebP or GIF files of at most 12 MB");
  const bytes = await readFile(file);
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error("slide image exceeds 12 MB");
  return validatedRaster(bytes);
}
function validatedRaster(bytes) {
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error("slide image exceeds 12 MB");
  const kind = bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) ? "png"
    : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? "jpeg"
      : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" ? "webp"
        : /^(GIF87a|GIF89a)$/.test(bytes.toString("ascii",0,6))?"gif":null;
  if (!kind) throw new Error("slide image is not a PNG, JPEG, WebP or GIF file");
  return { bytes, kind };
}

// Shared by the revision lane: validate bytes without changing the source plan
// or writing any files. Paths are bounded to the caller's supplied root.
export async function readPresentationImage(image, root) {
  if (image.data) {
    const match = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image.data);
    if (!match || match[2].length > Math.ceil(MAX_IMAGE_BYTES*4/3)) throw new Error("invalid embedded raster image");
    const raster = validatedRaster(Buffer.from(match[2], "base64"));
    if (raster.kind !== match[1]) throw new Error("embedded image type does not match its bytes");
    return raster;
  }
  if (!image.src) throw new Error("slide image needs a local raster file or embedded data");
  return imageBytes(await readableImage(root, image.src));
}

// The image request needs the deck's art medium, not the video footage
// generator's default photographic look and empty lower third. This brief
// still flows through the same generator, quote, budget, retries and ledger.
export function presentationAssetBrief({id, image, width, height, plan, brand}) {
  const world=selectedWorld(plan.designWorld);
  const colorLine=brand?.colors?Object.entries(brand.colors).map(([role,value])=>`${role} ${value}`).join(", "):null;
  const content=[
    `Original presentation asset: ${image.prompt}.`,
    world?`Visual world: ${world.art}`:null,
    plan.direction?.artDirection?`Deck art direction: ${plan.direction.artDirection}.`:null,
    colorLine?`Use this coordinated brand palette where appropriate: ${colorLine}.`:null,
    `Compose for the actual ${width}×${height} placement; focal subject well framed, allow crop only if requested. Keep each image specific to the slide and aesthetically coherent with the other deck assets.`,
    "Produce only the artwork, not a finished slide, and no lettering, labels, logos, watermarks, fake screenshots or invented evidence. Do not depict real people, products, sites or events as documentary proof. Exact diagrams, text and measurements belong to editable native layers."
  ].filter(Boolean).join(" ");
  const body={id,kind:"presentation",steps:["image"],image:{prompt:content,negative:"text, lettering, watermarks, logos, user interface, fake evidence",width,height,references:[]},video:null};
  return {...body,brief_hash:`sha256:${createHash("sha256").update(JSON.stringify(body)).digest("hex")}`};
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
        const id=`presentation-${name}`;
        const storyBrief=presentationAssetBrief({id,image,...size,plan,brand});
        const shot = await generator.findShot({ id, type: "image", still: true, keyframeOnly: true, shows: image.prompt, format: size, duration: 4, storyBrief });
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

// Verify bounded, local bytes before they are embedded under a media-only CSP.
export async function readPresentationVideo(video,root) {
  let bytes,kind;
  if(video.data){
    const match=/^data:video\/(mp4|webm);base64,([A-Za-z0-9+/]+={0,2})$/.exec(video.data);
    if(!match||match[2].length>Math.ceil(MAX_VIDEO_BYTES/3)*4)throw Error("invalid embedded video");
    bytes=Buffer.from(match[2],"base64");kind=match[1];
  }else{
    if(!localVideoPath(video.src))throw Error("video src must be a relative MP4 or WebM");
    const file=await readableImage(root,video.src,"video"),info=await stat(file);
    if(!info.isFile()||info.size>MAX_VIDEO_BYTES)throw Error("slide video must be a local MP4 or WebM at most 64 MB");
    bytes=await readFile(file);kind=path.extname(video.src).slice(1).toLowerCase();
  }
  if(bytes.length>MAX_VIDEO_BYTES||videoKind(bytes)!==kind)throw Error("video file type does not match its bytes or exceeds 64 MB");
  return {bytes,kind};
}
export async function preparePresentationVideos(plan,{project,root}) {
  const videos=new Map();let total=0;
  for(const slot of presentationVideoSlots(plan)){
    const {bytes,kind}=await readPresentationVideo(slot.video,root);
    total+=bytes.length;if(total>MAX_DECK_VIDEO_BYTES)throw Error("presentation videos exceed 128 MB; compress them before exporting");
    const relative=`presentation-assets/${slot.name}.${kind}`;
    await mkdir(path.join(project,"presentation-assets"),{recursive:true});
    await writeFile(path.join(project,relative),bytes);
    slot.video.src=relative;delete slot.video.data;
    videos.set(slot.key,`data:video/${kind};base64,${bytes.toString("base64")}`);
  }
  return videos;
}

export async function readPresentationAudio(track,root) {
  const {audioKind,audioMime,localAudioPath,MAX_TRACK_BYTES}=await import("./presentation_audio.js");
  let bytes,mime;
  if(track.data){
    const match=/^data:(audio\/(?:mpeg|wav|ogg|mp4));base64,([A-Za-z0-9+/]+={0,2})$/.exec(track.data);
    if(!match||match[2].length>Math.ceil(MAX_TRACK_BYTES/3)*4)throw Error("invalid embedded soundtrack");
    bytes=Buffer.from(match[2],"base64");mime=match[1];
  }else{
    if(!localAudioPath(track.src))throw Error("soundtrack src must be a local MP3, WAV, Ogg or M4A");
    const file=await readableImage(root,track.src,"soundtrack"),info=await stat(file);
    if(!info.isFile()||info.size>MAX_TRACK_BYTES)throw Error("soundtrack must be an ordinary file of at most 24 MB");
    bytes=await readFile(file);mime=audioMime(path.extname(track.src).slice(1).toLowerCase());
  }
  const kind=audioKind(bytes);
  if(!kind||audioMime(kind)!==mime||bytes.length>MAX_TRACK_BYTES)throw Error("soundtrack file type does not match its bytes or exceeds 24 MB");
  return {bytes,kind,mime};
}
export async function preparePresentationAudio(plan,{project,root,options={},adapters={}}) {
  const {MAX_SOUNDTRACK_BYTES}=await import("./presentation_audio.js");
  const generated=(plan.soundtracks??[]).filter(t=>t.generate);
  let provider,receipts=[],paramsFor=t=>({seconds:t.generate.seconds,prompt:t.generate.prompt,presentationPrompt:true,presentationLyrics:t.generate.lyrics});
  if(generated.length){
    const env=adapters.env??process.env;
    const raw=options.maxCostUsd??env.LAUNCHCLIP_MAX_COST_USD;
    if(!options.slidePlan||String(options.music).toLowerCase()!=="elevenlabs"||typeof raw==="boolean"||raw==null||!Number.isFinite(Number(raw))||Number(raw)<=0)throw Error("generated soundtrack needs an authored --slide-plan, explicit --music elevenlabs and finite --max-cost-usd");
    if(options.planOnly)throw Error("generated soundtrack is paid; omit --plan-only or supply a local file");
    const {create}=await import("../music/elevenlabs.js");
    provider=adapters.presentationMusicProvider??create({env});
    const quotes=generated.map(t=>provider.cacheStatus({},paramsFor(t)));
    const estimate=quotes.reduce((sum,q)=>sum+(q.cached?0:q.cost_usd_estimate),0);
    if(!Number.isFinite(estimate)||estimate>Number(raw))throw Error("soundtrack generation would exceed --max-cost-usd");
    adapters.notice?.(`presentation: explicitly requested soundtrack generation, estimated US$${estimate.toFixed(2)} (cached tracks free)`);
  }
  const supplied=new Map();let total=0;
  for(const [i,track] of (plan.soundtracks??[]).entries())if(!track.generate){
    const media=await readPresentationAudio(track,root);total+=media.bytes.length;
    if(total>MAX_SOUNDTRACK_BYTES)throw Error("soundtracks exceed 64 MB; compress tracks before exporting");
    supplied.set(i,media);
  }
  const audio=new Map();
  for(const [i,track] of (plan.soundtracks??[]).entries()){
    const dir=path.join(project,"presentation-assets");await mkdir(dir,{recursive:true});
    let media=supplied.get(i);
    if(track.generate){
      const out=path.join(dir,`soundtrack-${i+1}.mp3`);
      const receipt=await provider.generate({},paramsFor(track),{outFile:out});
      receipts.push({track:i+1,provider:"elevenlabs",model:receipt.model,cached:receipt.cached,cost_usd:receipt.cost_usd,generated_seconds:receipt.generated_seconds});
      media=await readPresentationAudio({src:path.basename(out)},dir);
      total+=media.bytes.length;
      if(total>MAX_SOUNDTRACK_BYTES)throw Error("soundtracks exceed 64 MB; compress tracks before exporting");
    }
    const relative=`presentation-assets/soundtrack-${i+1}.${media.kind}`;
    await writeFile(path.join(project,relative),media.bytes);
    track.src=relative;delete track.data;delete track.generate;
    audio.set(i,`data:${media.mime};base64,${media.bytes.toString("base64")}`);
  }
  return {audio,receipts};
}
