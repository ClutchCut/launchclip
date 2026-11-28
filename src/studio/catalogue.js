// The studio gallery's data and its samples.
//
// The catalogue is read from the kit's own registries, so the gallery never
// has a list of its own to fall behind. A sample is made the first time a
// tile asks for it and kept for the life of the server:
//
// - a module, caption preset, look or transition is its sample story compiled
//   to the page the HyperFrames renderer screenshots, inside the preview
//   player (src/preview.js). The tile holds it at a settled frame and plays
//   it on hover; nothing is rendered.
// - an effect is a strip of six frames from the VFX painter, as a PNG.
// - a sound is the procedural kit's WAV (needs ffmpeg).
//
// The sample stories are the ones the contact sheets and parity runs draw
// (test/fixtures/parity*, scripts/*-sheet.mjs). They ship with the source
// checkout; without them a tile shows why it has no preview.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { deflateSync } from "node:zlib";
import { PACKAGE_ROOT } from "../runtime_paths.js";

const PARITY_DIR = path.join(PACKAGE_ROOT, "test", "fixtures", "parity");
const FOOTAGE_DIR = path.join(PACKAGE_ROOT, "test", "fixtures", "parity-footage");
const CAPTION_BASE = path.join(PACKAGE_ROOT, "examples", "story", "minimal");
const SYNTH_SCRIPT = path.join(PACKAGE_ROOT, "src", "scripts", "synth-audio-kit.mjs");
const SOURCE_ONLY = "Samples come with the source checkout (git clone), not the installed package.";
const gone = (message) => Object.assign(new Error(message), { status: 404 });
const script = (name) => import(pathToFileURL(path.join(PACKAGE_ROOT, "scripts", name)).href);
const core = (name) => import(`@launchclip/core/${name}`);

const FX_TILE = Object.freeze({ effect: [304, 256], wide: [320, 180] });
export const FX_FRAMES = 6;

/** Module id → its sample stories: [{key, variant, width, height, t, duration}], the default variant in landscape first. */
async function moduleSamples() {
  const out = {};
  for (const file of (await readdir(PARITY_DIR).catch(() => [])).filter((name) => name.endsWith(".json")).sort()) {
    let fixture;
    try { fixture = JSON.parse(await readFile(path.join(PARITY_DIR, file), "utf8")); } catch { continue; }
    const scenes = fixture.story?.scenes ?? [];
    const scene = scenes.find((entry) => entry.id === fixture.sceneId) ?? scenes[0];
    if (!scene?.module || typeof scene.start !== "number" || typeof scene.end !== "number") continue;
    const { width, height, duration } = fixture.story.format ?? {};
    (out[scene.module] ??= []).push({
      key: file.slice(0, -5), variant: scene.params?.variant ?? null, width, height, duration,
      // Past the build, before the exit.
      t: Math.round((scene.start + Math.min((scene.end - scene.start) * 0.62, Math.max(0, scene.end - scene.start - 1))) * 100) / 100
    });
  }
  // Modules that sit over a recording have their samples in the footage fixtures: a scene of an example project.
  for (const file of (await readdir(FOOTAGE_DIR).catch(() => [])).filter((name) => name.endsWith(".json")).sort()) {
    try {
      const fixture = JSON.parse(await readFile(path.join(FOOTAGE_DIR, file), "utf8"));
      if (!fixture.sceneId || fixture.patch || fixture.files) continue;
      const story = JSON.parse(await readFile(path.join(PACKAGE_ROOT, fixture.project, "storyboard.json"), "utf8"));
      const scene = story.scenes.find((entry) => entry.id === fixture.sceneId);
      if (!scene?.module || out[scene.module] || typeof scene.start !== "number" || typeof scene.end !== "number") continue;
      out[scene.module] = [{ kind: "footage", key: file.slice(0, -5), variant: null, width: story.format.width, height: story.format.height, duration: story.format.duration, t: Math.round((scene.start + Math.min((scene.end - scene.start) * 0.62, Math.max(0, scene.end - scene.start - 1))) * 100) / 100 }];
    } catch { /* a fixture that does not read has no sample */ }
  }
  return out;
}

// focus: the tile fills its width with the frame and centres this fraction of its height (the caption band of a portrait frame).
const frame = (kind, sample) => ({ type: "frame", url: `/sample/${kind}/${encodeURIComponent(sample.key)}.html`, width: sample.width, height: sample.height, t: sample.t, duration: sample.duration, ...(sample.focus ? { focus: sample.focus } : {}) });
const missing = (why) => ({ type: "none", why });

function paramsOf(schema) {
  const required = new Set(schema.required ?? []);
  return Object.entries(schema.properties ?? {}).map(([name, spec]) => ({
    name,
    type: spec.enum ? spec.enum.join(" | ") : Array.isArray(spec.type) ? spec.type.join(" | ") : spec.type ?? spec["x-launchclip-editor"] ?? "",
    required: required.has(name),
    description: spec.description ?? ""
  }));
}

let built = null;
/** Everything the gallery lists: {groups: [{id, title, blurb, items}]}. Built once. */
export function catalogue() {
  built ??= build();
  return built;
}

async function build() {
  const [{ listModuleSchemas }, { catalogModules }, captions, look, transitions, vfx, sound, families] = await Promise.all([
    core("module-schemas.mjs"), core("modules.mjs"), core("captions.mjs"), core("look.mjs"), core("transitions.mjs"), core("vfx/catalog.mjs"), core("sound/options.mjs"), core("sound/families.mjs")
  ]);
  const samples = await moduleSamples();
  const definitions = catalogModules();
  const haveScripts = existsSync(path.join(PACKAGE_ROOT, "scripts", "vfx-sheet.mjs"));
  const haveFfmpeg = await promisify(execFile)("ffmpeg", ["-version"]).then(() => true, () => false);

  const modules = listModuleSchemas().map(({ id, schema }) => {
    const info = schema["x-launchclip-module"] ?? {};
    const own = samples[id] ?? [];
    // The tile shows the default variant, in landscape when there is one: a row of tiles then reads as one grid.
    const variants = info.variants ?? [];
    const rank = (sample) => (sample.variant && sample.variant !== variants[0] ? 2 : 0) + (sample.height > sample.width ? 1 : 0);
    const first = [...own].sort((a, b) => rank(a) - rank(b))[0];
    return {
      id, title: id, description: schema.description ?? "",
      tags: [info.kind === "editorial" ? "editorial panel" : "module", ...(definitions[id]?.aspects ?? []), ...(definitions[id]?.mood ?? [])],
      params: paramsOf(schema), variants, events: info.events ?? [],
      sample: first ? frame(first.kind ?? "parity", first) : missing(existsSync(PARITY_DIR) ? "No sample story draws this module yet." : SOURCE_ONLY),
      variantSamples: Object.fromEntries(variants.map((name, index) => {
        const match = [...own].filter((sample) => sample.variant === name || (index === 0 && !sample.variant)).sort((a, b) => (a.height > a.width) - (b.height > b.width))[0];
        return [name, match ? frame(match.kind ?? "parity", match) : null];
      }))
    };
  });

  // Catalogue modules fill the frame; editorial panels sit small in a corner of it, so they come after.
  modules.sort((a, b) => (a.tags[0] === "editorial panel") - (b.tags[0] === "editorial panel"));

  const strip = (kind, name, [width, height]) => (haveScripts ? { type: "strip", url: `/sample/${kind}/${encodeURIComponent(name)}.png`, width, height, frames: FX_FRAMES } : missing(SOURCE_ONLY));
  const effects = [
    ...Object.entries(vfx.VFX_EFFECTS).map(([id, info]) => ({ id, title: id, description: info.use, detail: vfx.VFX_MODULES[id]?.meta?.desc ?? "", tags: ["effect", `sfx ${info.sfx}`], sample: strip("vfx", id, FX_TILE.effect) })),
    ...Object.entries(vfx.VFX_WEATHER).map(([id, mod]) => ({ id, title: id, description: mod.meta?.desc ?? "", tags: ["weather", "loop"], sample: strip("weather", id, FX_TILE.wide) }))
  ];

  const transitionItems = transitions.TRANSITION_TYPES.map((id) => ({
    id, title: id, description: "",
    tags: [transitions.VFX_COVER_TRANSITIONS.includes(id) ? "pixel cover" : transitions.CAMERA_TRANSITION_TYPES.includes(id) ? "camera" : transitions.CARRY_TRANSITIONS.includes(id) ? "carries the card" : "transition"],
    sample: id === "cut" ? missing("A cut has nothing to show: one frame is the old scene, the next is the new one.")
      : id === "overview" ? missing("An overview pulls the camera back over a world story; there is no short sample of one yet.") : frame("transition", { key: id, width: 1920, height: 1080, t: TRANSITION_STORY.cut + 0.22, duration: TRANSITION_STORY.duration })
  }));

  const captionItems = Object.entries(captions.CAPTION_PRESETS).map(([id, preset]) => ({
    id, title: id, description: preset.description ?? "", tags: ["captions"],
    sample: haveScripts ? frame("captions", { key: id, width: 1080, height: 1920, t: 2.1, duration: 6, focus: 0.68 }) : missing(SOURCE_ONLY)
  }));

  const lookItems = Object.entries(look.LOOK_INFO).map(([id, info]) => ({
    id, title: id, description: info.describe ?? "", detail: info.honest ?? "", tags: ["look", ...(info.step ? [`${info.step} fps steps`] : [])],
    sample: haveScripts ? frame("looks", { key: id, width: 1920, height: 1080, t: 2, duration: 6 }) : missing(SOURCE_ONLY)
  }));

  const audio = (kind, name) => (haveFfmpeg ? { type: "audio", url: `/sample/${kind}/${encodeURIComponent(name)}.wav` } : missing("Install ffmpeg to hear this."));
  const soundItems = [
    ...sound.SFX_FAMILY_NAMES.map((id) => ({ id, title: id, description: families.FAMILY_BUILDERS[id]?.intent ?? "", tags: ["effect family"], sample: audio("sfx", id) })),
    ...sound.SOUND_PALETTES.map((id) => ({ id, title: id, description: sound.SOUND_PALETTE_NOTES[id] ?? "", detail: "Plays the impact family in this palette.", tags: ["palette"], sample: audio("palette", id) })),
    ...sound.AMBIENCE_BEDS.map((id) => ({ id, title: id, description: sound.AMBIENCE_NOTES[id] ?? "", tags: ["ambience bed"], sample: missing("No audio preview for beds yet.") })),
    ...sound.MUSIC_GENRES.map((id) => ({ id, title: id, description: "", tags: ["music genre"], sample: missing("No audio preview for music yet.") }))
  ];

  return {
    groups: [
      { id: "modules", title: "Modules", blurb: "What a scene draws. A scene names one in its module field and fills its params.", items: modules },
      { id: "effects", title: "Effects", blurb: "Pixel effects cued on a moment, and weather loops behind a scene.", items: effects },
      { id: "transitions", title: "Transitions", blurb: "How one scene hands over to the next: a scene's in.type.", items: transitionItems },
      { id: "captions", title: "Caption presets", blurb: "How the spoken words are set: the captions overlay's preset.", items: captionItems },
      { id: "looks", title: "Looks", blurb: "One treatment over the whole video: the story's look.", items: lookItems },
      { id: "sound", title: "Sound", blurb: "Effect families, the palettes that voice them, ambience beds and music genres.", items: soundItems }
    ]
  };
}

// Two cards and the transition between them; the tile rests part-way through it.
const TRANSITION_STORY = Object.freeze({ cut: 2.2, duration: 5 });
function transitionStory(type) {
  const card = (id, start, end, text, icon, tone, extra = {}) => ({ id, module: "concept-card", start, end, params: { text, icon, tone }, ...extra });
  return {
    schema: "launchclip.story.v1", title: `Transition: ${type}`, lane: "motion",
    format: { width: 1920, height: 1080, fps: 30, duration: TRANSITION_STORY.duration },
    brand: { colors: { bg: "#06070d", primary: "#fdb022", accent: "#46d4ff", ink: "#06070d", paper: "#f2eee6" }, fonts: { display: "anton", body: "space-grotesk", meta: "jetbrains-mono" } },
    // pixel-dissolve belongs to the retro look.
    ...(type === "pixel-dissolve" ? { look: "pixel-arcade" } : {}),
    scenes: [card("before", 0, TRANSITION_STORY.cut, "Before", "clock", "accent"), card("after", TRANSITION_STORY.cut, TRANSITION_STORY.duration, "After", "rocket", "primary", { in: { type, dur: 0.6 } })]
  };
}

/** The story a frame sample plays: {story (resolved), sourceDir}. */
async function sampleStory(kind, key) {
  const { resolveStory } = await core("story.mjs");
  if (kind === "parity") {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(key)) throw gone("no such sample");
    const fixture = JSON.parse(await readFile(path.join(PARITY_DIR, `${key}.json`), "utf8"));
    // A fixture that names narration it does not carry is drawn as a silent motion story: the picture is the same.
    const silent = fixture.story.lane === "voiceover-motion" ? { ...fixture.story, lane: "motion", audio: undefined } : fixture.story;
    return { story: resolveStory(silent), sourceDir: PARITY_DIR };
  }
  if (kind === "footage") {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(key)) throw gone("no such sample");
    const fixture = JSON.parse(await readFile(path.join(FOOTAGE_DIR, `${key}.json`), "utf8"));
    const project = path.resolve(PACKAGE_ROOT, fixture.project);
    return { story: (await (await import("../story_loader.js")).readProjectStory(project)).resolved, sourceDir: project };
  }
  if (kind === "captions") {
    const { CAPTION_PRESET_NAMES } = await core("captions.mjs");
    if (!CAPTION_PRESET_NAMES.includes(key)) throw gone("no such caption preset");
    const { captionStory } = await script("parity-captions.mjs");
    return { story: (await captionStory({ preset: key })).story, sourceDir: CAPTION_BASE };
  }
  if (kind === "looks") {
    const { LOOK_NAMES } = await core("look.mjs");
    if (!LOOK_NAMES.includes(key)) throw gone("no such look");
    const { lookTestStory } = await script("look-sheet.mjs");
    return { story: resolveStory(lookTestStory(key, { landscape: true })), sourceDir: null };
  }
  if (kind === "transition") {
    const { TRANSITION_TYPES } = await core("transitions.mjs");
    if (!TRANSITION_TYPES.includes(key)) throw gone("no such transition");
    return { story: resolveStory(transitionStory(key)), sourceDir: null };
  }
  throw gone("no such sample");
}

// A minimal PNG writer (RGBA, no filter), so effect strips need no ffmpeg.
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function png({ width, height, data }) {
  const chunk = (type, body) => {
    const head = Buffer.alloc(8), tail = Buffer.alloc(4);
    head.writeUInt32BE(body.length); head.write(type, 4, "latin1");
    let crc = 0xffffffff;
    for (const byte of head.subarray(4)) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8);
    for (const byte of body) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8);
    tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([head, body, tail]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width); header.writeUInt32BE(height, 4); header.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(rows, y * (width * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

/**
 * The sample cache of one server: file(kind, name) → the path of the sample,
 * made if it is not there yet. name carries its extension ("stat-card.html").
 * A kind's samples share one fonts/ and assets/ folder beside their pages.
 */
export async function createSamples() {
  const root = await mkdtemp(path.join(os.tmpdir(), "launchclip-studio-"));
  const making = new Map();
  // One page is built at a time: pages of a kind copy the same fonts into one folder.
  let line = Promise.resolve();
  const inTurn = (fn) => (line = line.then(fn, fn));

  async function frameSample(kind, key, file) {
    const { story, sourceDir } = await sampleStory(kind, key);
    const [{ compileStoryToHyperFrames }, { playerPage, gsapFile }] = await Promise.all([import("../../kit/hyperframes/story-compiler.mjs"), import("../preview.js")]);
    const work = await mkdtemp(path.join(root, ".build-"));
    try {
      const compiled = await compileStoryToHyperFrames(story, { projectDir: work, ...(sourceDir ? { sourceDir } : {}) });
      let html = compiled.html;
      const cdn = html.match(/<script src="(https:\/\/[^"]*gsap[^"]*)"><\/script>/);
      if (cdn && gsapFile()) html = html.replace(cdn[0], '<script src="/vendor/gsap.min.js"></script>');
      // What the page loads goes beside the kind's pages, once; of the copied assets only the ones this page names.
      const shared = path.dirname(file);
      const walk = async (folder) => {
        for (const entry of await readdir(folder, { withFileTypes: true })) {
          const from = path.join(folder, entry.name), relative = path.relative(work, from).split(path.sep).join("/");
          if (entry.isDirectory()) { await walk(from); continue; }
          if (relative === "index.html" || (relative.startsWith("assets/") && !html.includes(relative) && !html.includes(encodeURI(relative)))) continue;
          let to = path.join(shared, relative);
          if (existsSync(to)) {
            if (!relative.startsWith("assets/") || (await stat(to)).size === (await stat(from)).size) continue;
            // Another sample's file of the same name: this page gets its own copy.
            const own = `assets/${key}--${relative.slice(7).replaceAll("/", "-")}`;
            html = html.replaceAll(relative, own).replaceAll(encodeURI(relative), encodeURI(own));
            to = path.join(shared, own);
          }
          await mkdir(path.dirname(to), { recursive: true });
          await cp(from, to);
        }
      };
      await walk(work);
      const { width, height } = story.format;
      const duration = Number(story.resolved?.duration ?? story.format.duration);
      await writeFile(file, playerPage({ title: story.title ?? key, composition_id: compiled.compositionId, format: { width, height, duration }, plan: "full" }, html));
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  }

  async function stripSample(kind, name, file) {
    const vfx = await core("vfx/catalog.mjs");
    const table = kind === "vfx" ? vfx.VFX_MODULES : kind === "weather" ? vfx.VFX_WEATHER : null;
    if (!table || !Object.hasOwn(table, name)) throw gone("no such effect");
    const { sheetPixels } = await script("vfx-sheet.mjs");
    await writeFile(file, png(sheetPixels(null, { [name]: table[name] }, kind === "vfx" ? FX_TILE.effect : FX_TILE.wide)));
  }

  async function audioSample(kind, name, file) {
    const sound = await core("sound/options.mjs");
    const family = kind === "palette" ? "impact" : name;
    if (!(kind === "palette" ? sound.SOUND_PALETTES : sound.SFX_FAMILY_NAMES).includes(name)) throw gone("no such sound");
    const work = await mkdtemp(path.join(root, ".build-"));
    try {
      await promisify(execFile)(process.execPath, [SYNTH_SCRIPT, work, "--only", family, ...(kind === "palette" ? ["--palette", name] : [])], { maxBuffer: 1 << 26 });
      await rename(path.join(work, "sfx", `${family}.wav`), file);
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  }

  const MAKERS = { parity: [".html", frameSample], footage: [".html", frameSample], captions: [".html", frameSample], looks: [".html", frameSample], transition: [".html", frameSample], vfx: [".png", stripSample], weather: [".png", stripSample], sfx: [".wav", audioSample], palette: [".wav", audioSample] };

  return {
    root,
    /** → the file, or throws (no such sample, or it could not be made). */
    async file(kind, name) {
      const maker = Object.hasOwn(MAKERS, kind) ? MAKERS[kind] : null;
      if (!maker || !name.endsWith(maker[0]) || !/^[a-z0-9][a-z0-9-]*\.[a-z]+$/.test(name)) throw gone("no such sample");
      const file = path.join(root, kind, name);
      if (existsSync(file)) return file;
      const id = `${kind}/${name}`;
      if (!making.has(id)) {
        making.set(id, (async () => {
          await mkdir(path.dirname(file), { recursive: true });
          await (maker[1] === frameSample ? inTurn(() => frameSample(kind, name.slice(0, -5), file)) : maker[1](kind, name.slice(0, -maker[0].length), file));
          return file;
        })().finally(() => making.delete(id)));
      }
      return making.get(id);
    },
    close: () => rm(root, { recursive: true, force: true })
  };
}
