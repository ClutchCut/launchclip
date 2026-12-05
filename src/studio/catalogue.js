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
// - a sound is the procedural kit's WAV (needs ffmpeg): an effect family, a
//   palette, a few bars of a music genre or a loop of an ambience bed.
//
// A frame sample takes options (sampleOptions): the aspect to draw it in, a
// built-in style or five brand colours to draw it with, and a background. So
// one module can be seen in every style without anything being rendered.
//
// The sample stories are the ones the contact sheets and parity runs draw
// (test/fixtures/parity*, scripts/*-sheet.mjs). They ship with the source
// checkout; without them a tile shows why it has no preview.
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { deflateSync } from "node:zlib";
import { HOOK_WORDS, formatPrompt } from "../format_card.js";
import { PACKAGE_ROOT } from "../runtime_paths.js";

const PARITY_DIR = path.join(PACKAGE_ROOT, "test", "fixtures", "parity");
const FOOTAGE_DIR = path.join(PACKAGE_ROOT, "test", "fixtures", "parity-footage");
const STYLES_DIR = path.join(PACKAGE_ROOT, "kit", "styles");
import { RECIPES_DIR, exampleVideo, hasExample } from "./examples.js";
export { RECIPES_DIR };
const LAYOUTS_DIR = path.join(PACKAGE_ROOT, "kit", "layouts");
const FORMAT_NAMES = path.join(PACKAGE_ROOT, "kit", "formats", "catalogue.json");
const CAPTION_BASE = path.join(PACKAGE_ROOT, "examples", "story", "minimal");
const SYNTH_SCRIPT = path.join(PACKAGE_ROOT, "src", "scripts", "synth-audio-kit.mjs");
const SOURCE_ONLY = "Samples come with the source checkout (git clone), not the installed package.";
const gone = (message) => Object.assign(new Error(message), { status: 404 });
const script = (name) => import(pathToFileURL(path.join(PACKAGE_ROOT, "scripts", name)).href);
const core = (name) => import(`@launchclip/core/${name}`);

const FX_TILE = Object.freeze({ effect: [304, 256], wide: [320, 180] });
export const FX_FRAMES = 6;
const FORMATS = Object.freeze({ p: { width: 1080, height: 1920 }, l: { width: 1920, height: 1080 } });
const BRAND = Object.freeze({ colors: { bg: "#06070d", primary: "#fdb022", accent: "#46d4ff", ink: "#06070d", paper: "#f2eee6" }, fonts: { display: "anton", body: "space-grotesk", meta: "jetbrains-mono" } });
export const COLOR_ROLES = Object.freeze(["bg", "primary", "accent", "ink", "paper"]);
// Where a presenter clip of your own goes: <LAUNCHCLIP_HOME>/studio/presenter-9x16.mp4 (and -16x9).
export const presenterDir = (env = process.env) => path.join(path.resolve(env.LAUNCHCLIP_HOME ?? path.join(os.homedir(), ".launchclip")), "studio");
export const presenterFile = (aspect, env = process.env) => path.join(presenterDir(env), `presenter-${aspect === "l" ? "16x9" : "9x16"}.mp4`);
// The person cut out of it (VP9 with alpha), when the studio made it (src/studio/presenter.js).
export const presenterMatte = (aspect, env = process.env) => presenterFile(aspect, env).replace(/\.mp4$/, ".matte.webm");
// VP9 with alpha at realtime speed: a few seconds, not twenty.
export const MATTE_CODEC = Object.freeze(["-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "34", "-row-mt", "1", "-deadline", "realtime", "-cpu-used", "8", "-auto-alt-ref", "0"]);
/** Whether the user has put a presenter clip in place, for the page to say so. */
export const presenterStatus = (env = process.env) => ({ dir: presenterDir(env), portrait: existsSync(presenterFile("p", env)), landscape: existsSync(presenterFile("l", env)), cutout: existsSync(presenterMatte("p", env)) });

/**
 * The catalogue as a page gets it: with a presenter of your own, the Formats
 * cards that need a recording play their story live with you in it.
 */
export function withPresenter(all, status) {
  if (!status.portrait) return all;
  return { ...all, groups: all.groups.map((group) => group.id !== "formats" ? group : { ...group, items: group.items.map((item) => (item.presenterSample ? { ...item, sample: item.presenterSample } : item)) }) };
}

const settle = (start, end) => Math.round((start + Math.min((end - start) * 0.62, Math.max(0, end - start - 1))) * 100) / 100;

/** Module id → its sample stories: [{kind, key, variant, native (p | l), t, duration}]. */
async function moduleSamples() {
  const out = {};
  for (const file of (await readdir(PARITY_DIR).catch(() => [])).filter((name) => name.endsWith(".json")).sort()) {
    let fixture;
    try { fixture = JSON.parse(await readFile(path.join(PARITY_DIR, file), "utf8")); } catch { continue; }
    const scenes = fixture.story?.scenes ?? [];
    const scene = scenes.find((entry) => entry.id === fixture.sceneId) ?? scenes[0];
    if (!scene?.module || typeof scene.start !== "number" || typeof scene.end !== "number") continue;
    const { width, height, duration } = fixture.story.format ?? {};
    (out[scene.module] ??= []).push({ kind: "parity", key: file.slice(0, -5), variant: scene.params?.variant ?? null, native: height > width ? "p" : "l", duration, t: settle(scene.start, scene.end) });
  }
  // Modules that sit over a recording have their samples in the footage fixtures: a scene of an example project.
  for (const file of (await readdir(FOOTAGE_DIR).catch(() => [])).filter((name) => name.endsWith(".json")).sort()) {
    try {
      const fixture = JSON.parse(await readFile(path.join(FOOTAGE_DIR, file), "utf8"));
      if (!fixture.sceneId || fixture.patch || fixture.files) continue;
      const story = JSON.parse(await readFile(path.join(PACKAGE_ROOT, fixture.project, "storyboard.json"), "utf8"));
      const scene = story.scenes.find((entry) => entry.id === fixture.sceneId);
      if (!scene?.module || out[scene.module] || typeof scene.start !== "number" || typeof scene.end !== "number") continue;
      out[scene.module] = [{ kind: "footage", key: file.slice(0, -5), variant: null, native: story.format.height > story.format.width ? "p" : "l", duration: story.format.duration, t: settle(scene.start, scene.end), footage: true }];
    } catch { /* a fixture that does not read has no sample */ }
  }
  return out;
}

// tune: the page may ask for it in a style, in brand colours and on a background. fixed: it is drawn in its own aspect only.
const frame = (kind, sample, extra = {}) => ({ type: "frame", url: `/sample/${kind}/${encodeURIComponent(sample.key)}.html`, t: sample.t, duration: sample.duration, ...(sample.native ? { native: sample.native } : {}), ...extra });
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

async function builtinStyles() {
  const out = [];
  for (const file of (await readdir(STYLES_DIR).catch(() => [])).filter((name) => name.endsWith(".json")).sort()) {
    try { out.push(JSON.parse(await readFile(path.join(STYLES_DIR, file), "utf8"))); } catch { /* skipped */ }
  }
  return out;
}

/** A theme's texture and transitions in words, for its style card; null without a theme. */
function themeDetail(pack) {
  const { texture, transitions } = pack.theme ?? {};
  const finish = typeof texture?.finish === "string" ? [texture.finish] : (texture?.finish ?? []).map((entry) => entry.pass);
  const backdrop = typeof texture?.background === "string" ? texture.background : texture?.background?.kind;
  const parts = [
    finish.length || texture?.grain ? `Texture: ${[...finish, texture?.grain ? `grain ${texture.grain}` : null].filter(Boolean).join(", ")} over the rendered frames${backdrop ? `, on a ${backdrop} backdrop` : ""}.` : backdrop ? `Texture: a ${backdrop} backdrop.` : null,
    transitions?.length ? `Transitions: ${transitions.join(", ")} and cut only.` : null
  ].filter(Boolean);
  return parts.length ? parts.join(" ") : null;
}

const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));
const readDirJson = async (dir) => Promise.all((await readdir(dir).catch(() => [])).filter((name) => name.endsWith(".json")).sort().map((name) => readJson(path.join(dir, name)).catch(() => null))).then((list) => list.filter(Boolean));
const recipeIds = async () => (await readdir(RECIPES_DIR, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isDirectory() && existsSync(path.join(RECIPES_DIR, entry.name, "recipe.json"))).map((entry) => entry.name).sort();

/**
 * The Formats tab: whole videos, one per starter recipe (kit/recipes), each
 * playing its example story live, then the editing styles not built yet.
 */
/**
 * An editing style's pace targets in words, from its edit spec (what used to
 * be its profile's numbers on the Profiles tab): the render bands, else the
 * plan's change rate. null when it has none.
 */
export function paceTargets(layout) {
  const render = layout?.edit?.render ?? {}, pace = layout?.edit?.pace ?? {};
  const parts = [
    render.still_share?.max != null && `at most ${Math.round(render.still_share.max * 1000) / 10}% still frames`,
    render.longest_still?.max != null && `no hold over ${render.longest_still.max} s`,
    render.camera_moves_per_min?.min != null && `${render.camera_moves_per_min.min}+ camera moves a minute`,
    render.big_changes_per_second?.min != null && `${render.big_changes_per_second.min}+ big changes a second`,
    !Object.keys(render).length && pace.per_min?.target != null && `about ${pace.per_min.target} changes a minute`
  ].filter(Boolean);
  return parts.length ? `Checked against: ${parts.join(", ")}.` : null;
}

async function formatItems() {
  const [layouts, names] = await Promise.all([readDirJson(LAYOUTS_DIR), readJson(FORMAT_NAMES).catch(() => ({ formats: [] }))]);
  const layoutOf = new Map(layouts.map((entry) => [entry.id, entry]));
  const formatOf = new Map(names.formats.map((entry) => [entry.id, entry]));
  const items = [];
  for (const id of await recipeIds()) {
    let recipe, story;
    try { recipe = await readJson(path.join(RECIPES_DIR, id, "recipe.json")); story = await readJson(path.join(RECIPES_DIR, id, recipe.example?.story ?? "story.json")); } catch { continue; }
    const format = formatOf.get(recipe.format), layout = layoutOf.get(recipe.layout);
    const hook = recipe.hook ?? {};
    // A card is named the way you would ask for it: the editing style, then the format. The example is one topic in it.
    // The example video is a local render or a published file the studio fetches on first view (src/studio/examples.js).
    const video = hasExample(id);
    // An editing style filmed on a person: with a presenter of your own it plays live with you in it, and the example's sound.
    const presenter = layout?.needs?.includes("recording") ? frame("recipe", { key: id, t: 1.2, duration: story.format?.duration ?? 20, native: "p" }, { fixed: true, presenter: true, sound: video }) : null;
    items.push({
      id, title: [layout?.title, format?.title].filter(Boolean).join(" · ") || recipe.title,
      description: `Example: ${recipe.title} ${recipe.pitch ?? ""}`.trim(),
      detail: [layout && `${layout.title}: ${layout.definition}`, format && `${format.title}: ${format.definition}`, hook.visual && `Opens on ${HOOK_WORDS[hook.visual] ?? hook.visual}, says ${HOOK_WORDS[hook.spoken] ?? hook.spoken}, and shows ${HOOK_WORDS[hook.text] ?? hook.text}.`].filter(Boolean).join(" "),
      targets: paceTargets(layout),
      tags: [format && `format: ${format.title}`, layout && `editing style: ${layout.title}`].filter(Boolean),
      aliases: [recipe.title, ...(format?.aliases ?? []), ...(layout?.aliases ?? [])],
      // The format itself, not the example: paste it, add a topic after "About: ".
      prompt: formatPrompt({ ...recipe, id }, layout, format),
      // A rendered example has its sound; without one the example story plays live and silent, in the page's style.
      // A rendered example has its sound; without one (or offline) the example story plays live and silent, in the page's style.
      sample: video ? { type: "video", url: `/recipe/${id}/example.mp4`, native: "p", duration: story.format?.duration ?? 20, fallback: frame("recipe", { key: id, t: 1.2, duration: story.format?.duration ?? 20, native: "p" }, { fixed: true, tune: true }) } : frame("recipe", { key: id, t: 1.2, duration: story.format?.duration ?? 20, native: "p" }, { fixed: true, tune: true }),
      ...(presenter ? { presenterSample: presenter } : {})
    });
  }
  for (const layout of layouts.filter((entry) => entry.status === "planned")) {
    items.push({ id: `layout-${layout.id}`, title: layout.title, description: layout.definition, tags: [`editing style: ${layout.title}`, "coming"], aliases: layout.aliases ?? [], planned: true, sample: missing(`Coming: the ${layout.title} editing style is not built yet.`) });
  }
  return items;
}

/**
 * "Your formats": the cards saved from references (src/format_library.js),
 * the most proven first. No example video: the source is the reference's own link.
 */
export async function yourFormatItems(env = process.env) {
  const { listFormats } = await import("../format_library.js");
  return (await listFormats(env)).map((card) => {
    const { account, outlier, url } = card.provenance ?? {};
    const from = `From ${account ? `${account}'s` : "a saved"} video${outlier ? `, ${Math.round(outlier * 10) / 10}× its account's normal` : ""}.`;
    return {
      id: `yours-${card.id}`, section: "Your formats", title: card.title,
      description: `${card.format} · ${card.layout}. Beats: ${card.beats.map((beat) => beat.role).join(" → ")}.`,
      detail: `${from} Beats: ${card.beats.map((beat) => `${beat.role}: ${beat.does.replace(/\.$/, "")}`).join("; ")}.`,
      tags: ["your format", `format: ${card.format}`, `editing style: ${card.layout}`],
      aliases: [card.id],
      prompt: card.prompt,
      // Only a web link is shown: a card is a file the person can edit.
      ...(/^https?:\/\//i.test(url ?? "") ? { source: url } : {}),
      sample: missing(from)
    };
  });
}

let built = null;
/** Everything the gallery lists: {groups: [{id, title, blurb, items}], controls}. Built once; your formats are read on every call. */
export async function catalogue() {
  built ??= build();
  const all = await built, yours = await yourFormatItems().catch(() => []);
  if (!yours.length) return all;
  return { ...all, groups: all.groups.map((group) => (group.id === "formats" ? { ...group, items: [...yours, ...group.items.map((item) => ({ ...item, section: "Starters" }))] } : group)) };
}

async function build() {
  const { pieceTheme } = await core("themes/index.mjs");
  const [{ listModuleSchemas }, { catalogModules }, captions, look, transitions, vfx, sound, families, backgrounds, text, endCard, grade, finish, fonts, cast] = await Promise.all([
    core("module-schemas.mjs"), core("modules.mjs"), core("captions.mjs"), core("look.mjs"), core("transitions.mjs"), core("vfx/catalog.mjs"), core("sound/options.mjs"), core("sound/families.mjs"),
    core("backgrounds.mjs"), core("catalog-h-text.mjs"), core("catalog-b-end-card.mjs"), core("grade.mjs"), core("finish.mjs"), core("fonts.mjs"), core("characters/cast.mjs")
  ]);
  const samples = await moduleSamples();
  const definitions = catalogModules();
  const styles = await builtinStyles();
  const haveScripts = existsSync(path.join(PACKAGE_ROOT, "scripts", "vfx-sheet.mjs"));
  const haveFfmpeg = await promisify(execFile)("ffmpeg", ["-version"]).then(() => true, () => false);
  const tuned = { tune: true };

  const modules = listModuleSchemas().map(({ id, schema }) => {
    const info = schema["x-launchclip-module"] ?? {};
    const own = samples[id] ?? [];
    const variants = info.variants ?? [];
    // The default variant first; the page asks for the aspect of its grid.
    const first = [...own].sort((a, b) => Number(Boolean(a.variant && a.variant !== variants[0])) - Number(Boolean(b.variant && b.variant !== variants[0])) || (a.native === "p" ? 0 : 1) - (b.native === "p" ? 0 : 1))[0];
    const of = (sample) => frame(sample.kind, sample, sample.footage ? { fixed: true, footage: true } : tuned);
    const theme = pieceTheme(id);
    return {
      id, title: id, description: schema.description ?? "", ...(theme ? { theme } : {}),
      tags: [theme ? `${theme} theme` : info.kind === "editorial" ? "editorial panel" : first?.footage ? "over footage" : "module", ...(definitions[id]?.aspects ?? []), ...(definitions[id]?.mood ?? [])],
      params: paramsOf(schema), variants, events: info.events ?? [],
      sample: first ? of(first) : missing(existsSync(PARITY_DIR) ? "No sample story draws this module yet." : SOURCE_ONLY),
      variantSamples: Object.fromEntries(variants.map((name, index) => {
        const match = own.filter((sample) => sample.variant === name || (index === 0 && !sample.variant)).sort((a, b) => (a.native === "p" ? 0 : 1) - (b.native === "p" ? 0 : 1))[0];
        return [name, match ? of(match) : null];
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

  const template = (kind, id, t, duration, extra = tuned) => frame(kind, { key: id, t, duration }, extra);
  const transitionItems = transitions.TRANSITION_TYPES.map((id) => ({
    id, title: id, description: "",
    tags: [transitions.VFX_COVER_TRANSITIONS.includes(id) ? "pixel cover" : transitions.CAMERA_TRANSITION_TYPES.includes(id) ? "camera" : transitions.CARRY_TRANSITIONS.includes(id) ? "carries the card" : "transition"],
    sample: id === "cut" ? missing("A cut has nothing to show: one frame is the old scene, the next is the new one.")
      : id === "overview" ? missing("An overview pulls the camera back over a world story; there is no short sample of one yet.") : template("transition", id, TRANSITION_STORY.cut + 0.22, TRANSITION_STORY.duration)
  }));

  const captionItems = Object.entries(captions.CAPTION_PRESETS).map(([id, preset]) => ({
    id, title: id, description: preset.description ?? "", tags: ["captions"],
    sample: haveScripts ? template("captions", id, 2.1, 6, { tune: true, fixed: true, native: "p", focus: 0.68 }) : missing(SOURCE_ONLY)
  }));

  const lookItems = Object.entries(look.LOOK_INFO).map(([id, info]) => ({
    id, title: id, description: info.describe ?? "", detail: info.honest ?? "", tags: ["look", ...(info.step ? [`${info.step} fps steps`] : [])],
    sample: haveScripts ? template("looks", id, 2, 6, {}) : missing(SOURCE_ONLY)
  }));

  const styleItems = styles.map((pack) => ({
    id: pack.name, title: pack.name, description: pack.description ?? "", detail: themeDetail(pack), tags: ["style", pack.brand?.fonts?.display, pack.captions?.preset].filter(Boolean),
    colors: pack.brand?.colors ?? null, sample: template("style", pack.name, 3.2, 10, {})
  }));

  const glKinds = new Set(await core("gl-backgrounds.mjs").then((gl) => gl.GL_BACKGROUND_KINDS));
  const backgroundItems = backgrounds.BACKGROUND_KINDS.map((id) => ({
    id, title: id, description: "", tags: [glKinds.has(id) ? "WebGL" : "background", ...Object.keys(backgrounds.BACKGROUND_PARAMS[id] ?? {}).slice(0, 3)],
    sample: id === "logo-pattern" ? missing("Repeats the brand's logo; it needs a logo to draw.") : template("background", id, 2, 5, { tune: true, noBackground: true })
  }));

  const textItems = Object.entries(text.TEXT_EFFECTS).flatMap(([unit, names]) => names.map((id) => ({ id, title: id, description: `A motion-title variant that animates by ${unit}.`, tags: ["text effect", `by ${unit}`], sample: template("text", id, 0.55, 4) })));
  const endCardItems = endCard.END_CARD_LAYOUTS.map((layout) => ({
    id: layout.id, title: layout.id, description: `An end-card layout of the ${layout.family} family, for ${layout.actions.join(", ")}.`, tags: ["end card", layout.family, ...(layout.tags ?? [])],
    sample: layout.grounds?.every((ground) => ground === "footage") ? missing("This layout sits over footage; there is no short sample of one yet.") : template("endcard", layout.id, 3.2, 4.5)
  }));

  // A grade or pass is shown on one still, before and after (passSample); it needs the source checkout's sample story and ffmpeg.
  const canPreviewPass = haveFfmpeg && existsSync(path.join(PACKAGE_ROOT, "examples", "story", "explainer-9x16", "storyboard.json"));
  const passImage = (kind, id) => (canPreviewPass ? { type: "image", url: `/sample/${kind}/${encodeURIComponent(id)}.png`, before: `/sample/${kind}/${encodeURIComponent(id)}-before.png`, native: "p" } : missing(haveFfmpeg ? SOURCE_ONLY : "ffmpeg is not installed, so this cannot be drawn. Install it (brew install ffmpeg) and restart the studio."));
  const finishItems = [
    ...grade.GRADE_PRESET_NAMES.map((id) => ({ id, title: id, description: "A colour grade: the story's grade.preset.", tags: ["grade"], sample: passImage("grade", id) })),
    ...finish.FINISH_PASS_NAMES.filter((id) => id !== "grade").map((id) => ({ id, title: id, description: "A finish pass: an entry of the story's finish list.", tags: ["finish pass"], sample: passImage("finish", id) }))
  ];

  const characterItems = cast.STARTER_CAST.map((entry) => ({ id: entry.id, title: entry.id, description: entry.description ?? entry.params?.kind ?? "", tags: ["character", entry.params?.kind].filter(Boolean), sample: template("character", entry.id, 1.5, 4, {}) }));
  const fontItems = Object.keys(fonts.FONT_REGISTRY).map((name) => ({ id: fonts.fontSlug(name), title: name, description: `${fonts.FONT_REGISTRY[name].generic ?? ""} · ${fonts.FONT_LICENSE}`.replace(/^ · /, ""), tags: ["font"], sample: template("font", fonts.fontSlug(name), 2.6, 4) }));

  const audio = (kind, name) => (haveFfmpeg ? { type: "audio", url: `/sample/${kind}/${encodeURIComponent(name)}.wav` } : missing("ffmpeg is not installed, so this sound cannot be made. Install it (brew install ffmpeg) and restart the studio."));
  // An effect family's own text says when to use it, not what it sounds like; the card says so, and shows the measured sound beside it.
  const soundItems = [
    ...sound.SFX_FAMILY_NAMES.map((id) => ({ id, title: id, description: `Use for: ${families.FAMILY_BUILDERS[id]?.intent ?? ""}`, tags: ["effect family"], sample: audio("sfx", id) })),
    ...sound.SOUND_PALETTES.map((id) => ({ id, title: id, description: `${sound.SOUND_PALETTE_NOTES[id] ?? ""}. Plays ${PALETTE_PHRASE.join(", ")} in this palette.`, tags: ["palette"], sample: audio("palette", id) })),
    ...sound.AMBIENCE_BEDS.map((id) => ({ id, title: id, description: sound.AMBIENCE_NOTES[id] ?? "", tags: ["ambience bed"], sample: audio("ambience", id) })),
    ...sound.MUSIC_GENRES.map((id) => ({ id, title: id, description: `${sound.GENRE_SPECS[id]?.note ?? ""} (${MUSIC_PREVIEW_SECONDS} s of the built-in bed)`, tags: ["music genre"], sample: audio("music", id) }))
  ];


  return {
    groups: [
      { id: "formats", title: "Formats", blurb: "Whole videos, named the way you would ask for one: the editing style (what is on screen), then the format (how the story runs). Say the editing style in your prompt, \"a cutout presenter video about…\", and LaunchClip picks the rest.", items: await formatItems() },
      { id: "modules", title: "Modules", blurb: "What a scene draws. A scene names one in its module field and fills its params.", items: modules },
      { id: "styles", title: "Styles", blurb: "A whole look in one name: colours, fonts, motion, captions and sound. Pick one above to see every other piece drawn in it.", items: styleItems },
      { id: "text", title: "Text effects", blurb: "How a title arrives: the variants of the motion-title module.", items: textItems },
      { id: "transitions", title: "Transitions", blurb: "How one scene hands over to the next: a scene's in.type.", items: transitionItems },
      { id: "captions", title: "Captions", blurb: "How the spoken words are set: the captions overlay's preset.", items: captionItems },
      { id: "backgrounds", title: "Backgrounds", blurb: "What sits behind the cards: the story's background.kind. The WebGL ones are drawn by a shader.", items: backgroundItems },
      { id: "endcards", title: "End cards", blurb: "The layouts of the end-card module.", items: endCardItems },
      { id: "looks", title: "Looks", blurb: "One treatment over the whole video: the story's look.", items: lookItems },
      { id: "effects", title: "Effects", blurb: "Canvas effects cued on a moment, and weather loops behind a scene.", items: effects },
      { id: "characters", title: "Characters", blurb: "The starter cast: a cast-scene names them by id.", items: characterItems },
      { id: "fonts", title: "Fonts", blurb: "The bundled faces a brand can name for display, body and meta.", items: fontItems },
      { id: "finish", title: "Grades and finish", blurb: "Colour grades and the passes run over the rendered frames, each shown on one still: the left half before, the right half after. Hover or tap to see all of it.", items: finishItems },
      { id: "sound", title: "Sound", blurb: "Effect families, the palettes that voice them, ambience beds and music genres.", items: soundItems }
    ],
    controls: {
      styles: styles.map((pack) => ({ id: pack.name, description: pack.description ?? "", colors: pack.brand?.colors ?? null, transitions: pack.theme?.transitions ?? null })),
      backgrounds: backgrounds.BACKGROUND_KINDS.filter((id) => id !== "logo-pattern"),
      drawings: (await core("characters/styles.mjs")).DRAWING_STYLES,
      roles: COLOR_ROLES
    }
  };
}

export const MUSIC_PREVIEW_SECONDS = 8;
// A palette is a timbre for every family, so it is heard on a few of them in a row, not on one.
export const PALETTE_PHRASE = Object.freeze(["tick", "pop", "chime", "whoosh", "impact"]);
const SOUND_KINDS = Object.freeze(["sfx", "palette", "ambience", "music"]);

/**
 * How a sound preview is made: the kit script's arguments and the file or
 * files it writes that are the preview, for one kind and id. One place, so
 * the id on a card and the audio behind it cannot drift apart.
 */
export function soundCommand(kind, id) {
  if (kind === "sfx") return { args: ["--only", id], files: [`sfx/${id}.wav`] };
  if (kind === "palette") return { args: ["--only", PALETTE_PHRASE.join(","), "--palette", id], files: PALETTE_PHRASE.map((family) => `sfx/${family}.wav`) };
  if (kind === "ambience") return { args: ["--only", "click", "--ambience", id], files: [`ambience/${id}.wav`] };
  if (kind === "music") return { args: ["--only", "click", "--bed", String(MUSIC_PREVIEW_SECONDS), "--genre", id], files: ["music/bed.wav"] };
  throw gone("no such sound");
}
const TRANSITION_STORY = Object.freeze({ cut: 2.2, duration: 5 });
const card = (id, start, end, textValue, icon, tone, extra = {}) => ({ id, module: "concept-card", start, end, params: { text: textValue, icon, tone }, ...extra });
const story = (title, aspect, duration, rest) => ({ schema: "launchclip.story.v1", title, lane: "motion", format: { ...FORMATS[aspect], fps: 30, duration }, brand: structuredClone(BRAND), ...rest });

/** The stories the gallery writes itself, where the kit has a list but no fixture per entry. */
const TEMPLATES = {
  // Two cards and the transition between them; the tile rests part-way through it.
  transition: (type, aspect) => story(`Transition: ${type}`, aspect, TRANSITION_STORY.duration, {
    // pixel-dissolve belongs to the retro look.
    ...(type === "pixel-dissolve" ? { look: "pixel-arcade" } : {}),
    scenes: [card("before", 0, TRANSITION_STORY.cut, "Before", "clock", "accent"), card("after", TRANSITION_STORY.cut, TRANSITION_STORY.duration, "After", "rocket", "primary", { in: { type, dur: 0.6 } })]
  }),
  background: (kind, aspect) => story(`Background: ${kind}`, aspect, 5, { background: { kind }, scenes: [{ id: "title", module: "motion-title", start: 0, end: 5, params: { kicker: "Background", text: kind.replace(/-/g, " ") } }] }),
  text: (variant, aspect) => story(`Text effect: ${variant}`, aspect, 4, { scenes: [{ id: "title", module: "motion-title", start: 0, end: 4, params: { kicker: "Launch week", text: "Ship the video with the feature", highlight: "video", sub: "One prompt, every format", variant } }] }),
  endcard: (layout, aspect) => story(`End card: ${layout}`, aspect, 4.5, { scenes: [{ id: "end", module: "end-card", start: 0, end: 4.5, params: { layout, headline: "Ship the video with the feature", url: "example.com/start", handle: "@example", keyword: "DECK", offer: "the launch checklist", slot: "New video every Friday", logo: { src: "assets/brand/mark.svg", ratio: 1, tone: "light", clear: true } } }] }),
  font: (slug, aspect) => story(`Font: ${slug}`, aspect, 4, { brand: { ...structuredClone(BRAND), fonts: { ...BRAND.fonts, display: slug } }, scenes: [{ id: "title", module: "motion-title", start: 0, end: 4, params: { kicker: "Display face", text: "Sphinx of black quartz, judge my vow", sub: "0123456789 & ? !", variant: "micro-scale-fade" } }] }),
  character: (id, aspect, drawing = "flat") => story(`Character: ${id}`, aspect, 4, { world: { kind: "office" }, cast: { style: drawing, characters: [{ id, position: "center" }] }, scenes: [{ id: "room", module: "world", start: 0, end: 4, params: { camera: "drift" } }, { id: "who", module: "cast-scene", track: 1, start: 0, end: 4, params: { set: "standing", cast: [{ id, pose: "wave", expression: "happy", cues: [{ at: 2.2, pose: "point" }] }] } }] })
};
const TEMPLATE_KEYS = {
  transition: async () => (await core("transitions.mjs")).TRANSITION_TYPES,
  background: async () => (await core("backgrounds.mjs")).BACKGROUND_KINDS,
  text: async () => Object.values((await core("catalog-h-text.mjs")).TEXT_EFFECTS).flat(),
  endcard: async () => (await core("catalog-b-end-card.mjs")).END_CARD_LAYOUTS.map((layout) => layout.id),
  font: async () => { const fonts = await core("fonts.mjs"); return Object.keys(fonts.FONT_REGISTRY).map(fonts.fontSlug); },
  character: async () => (await core("characters/cast.mjs")).STARTER_IDS
};

/**
 * What a page may ask of a frame sample, from its query: {aspect: "p" | "l",
 * style, colors: {bg, primary, accent, ink, paper}, background}. Anything
 * that is not a known style, a hex colour or a background kind is dropped.
 */
export async function sampleOptions(query) {
  const get = (name) => (typeof query?.get === "function" ? query.get(name) : query?.[name]) ?? null;
  const out = { aspect: get("a") === "l" ? "l" : "p" };
  const style = get("style");
  if (style && (await builtinStyles()).some((pack) => pack.name === style)) out.style = style;
  const colors = String(get("c") ?? "").split(",");
  if (colors.length === COLOR_ROLES.length && colors.every((value) => /^[0-9a-f]{6}$/i.test(value))) out.colors = Object.fromEntries(COLOR_ROLES.map((role, index) => [role, `#${colors[index].toLowerCase()}`]));
  // How the cast is drawn (flat, stick, chibi…): only the characters take it.
  const drawing = get("drawing");
  if (drawing && (await core("characters/styles.mjs")).DRAWING_STYLES.includes(drawing)) out.drawing = drawing;
  const background = get("bg");
  if (background && background !== "logo-pattern" && (await core("backgrounds.mjs")).BACKGROUND_KINDS.includes(background)) out.background = background;
  return out;
}
const optionsKey = (options) => createHash("sha256").update(JSON.stringify([options.aspect, options.style ?? null, options.colors ?? null, options.background ?? null, options.drawing ?? null])).digest("hex").slice(0, 10);

/** The story with the page's style, colours and background put over its own. */
async function tune(source, options) {
  let out = structuredClone(source);
  if (options.style) {
    const pack = (await builtinStyles()).find((entry) => entry.name === options.style);
    const { applyStyle } = await core("style.mjs");
    // A style fills only what a story leaves open, so the sample's own colours, fonts and background step aside.
    if (out.brand) { delete out.brand.colors; delete out.brand.fonts; }
    delete out.background; delete out.meta;
    out = applyStyle(out, pack).story;
    // The style's brand frame labels a whole video with its title; on a one-scene sample it is only clutter.
    delete out.frame;
  }
  if (options.colors) out.brand = { ...(out.brand ?? {}), colors: { ...(out.brand?.colors ?? {}), ...options.colors } };
  if (options.background) out.background = { kind: options.background };
  return out;
}

/** The story a frame sample plays: {story (resolved), sourceDir}. */
async function sampleStory(kind, key, options) {
  const { resolveStory } = await core("story.mjs");
  const plain = /^[a-z0-9][a-z0-9-]*$/.test(key);
  // Drawn as asked; if the sample does not hold together that way (a style it cannot take, an aspect its params do not fit), as designed.
  const finish = async (source, { fixed = false, styled = true } = {}) => {
    const shaped = fixed || !source.format ? source : { ...source, format: { ...source.format, ...FORMATS[options.aspect] } };
    const tries = [() => tune(shaped, styled ? options : {}), () => tune(source, styled ? options : {}), () => shaped, () => source];
    let failure;
    for (const attempt of tries) { try { return resolveStory(await attempt()); } catch (error) { failure ??= error; } }
    throw failure;
  };
  if (kind === "parity") {
    if (!plain) throw gone("no such sample");
    const fixture = JSON.parse(await readFile(path.join(PARITY_DIR, `${key}.json`), "utf8").catch(() => { throw gone("no such sample"); }));
    // A fixture that names narration it does not carry is drawn as a silent motion story: the picture is the same.
    const silent = fixture.story.lane === "voiceover-motion" ? { ...fixture.story, lane: "motion", audio: undefined } : fixture.story;
    return { story: await finish(silent), sourceDir: PARITY_DIR, retry: () => resolveStory(silent) };
  }
  if (kind === "footage") {
    if (!plain) throw gone("no such sample");
    const fixture = JSON.parse(await readFile(path.join(FOOTAGE_DIR, `${key}.json`), "utf8").catch(() => { throw gone("no such sample"); }));
    const project = path.resolve(PACKAGE_ROOT, fixture.project);
    return { story: (await (await import("../story_loader.js")).readProjectStory(project)).resolved, sourceDir: project, footage: true };
  }
  if (kind === "captions") {
    const { CAPTION_PRESET_NAMES } = await core("captions.mjs");
    if (!CAPTION_PRESET_NAMES.includes(key)) throw gone("no such caption preset");
    const { captionStory } = await script("parity-captions.mjs");
    const base = (await captionStory({ preset: key })).story;
    // The caption sample is a resolved story; only its colours follow the page.
    if (options.colors) base.brand = { ...base.brand, colors: { ...base.brand.colors, ...options.colors } };
    return { story: base, sourceDir: CAPTION_BASE };
  }
  if (kind === "looks") {
    const { LOOK_NAMES } = await core("look.mjs");
    if (!LOOK_NAMES.includes(key)) throw gone("no such look");
    const { lookTestStory } = await script("look-sheet.mjs");
    return { story: resolveStory(lookTestStory(key, { landscape: options.aspect === "l" })), sourceDir: null };
  }
  if (kind === "style") {
    const pack = (await builtinStyles()).find((entry) => entry.name === key);
    if (!pack) throw gone("no such style");
    const { stylePreviewStory } = await core("style-preview.mjs");
    const { applyStyle } = await core("style.mjs");
    // The reel names its style; a project would merge the pack in as it loads, so that is done here.
    return { story: resolveStory(applyStyle(stylePreviewStory(pack, { aspect: options.aspect === "l" ? "16:9" : "9:16" }), pack).story), sourceDir: null };
  }
  if (kind === "recipe") {
    if (!plain || !(await recipeIds()).includes(key)) throw gone("no such recipe");
    const dir = path.join(RECIPES_DIR, key);
    const recipe = await readJson(path.join(dir, "recipe.json"));
    const needs = (await readJson(path.join(LAYOUTS_DIR, `${recipe.layout}.json`)).catch(() => ({}))).needs ?? [];
    const sound = await exampleVideo(key);
    return { story: await finish(await readJson(path.join(dir, recipe.example?.story ?? "story.json")), { fixed: true }), sourceDir: dir, presenter: needs.includes("recording"), sound };
  }
  if (Object.hasOwn(TEMPLATES, kind)) {
    if (!(await TEMPLATE_KEYS[kind]()).includes(key)) throw gone(`no such ${kind}`);
    const source = TEMPLATES[kind](key, options.aspect, ...(kind === "character" && options.drawing ? [options.drawing] : []));
    const own = kind === "background" ? { ...options, background: undefined } : options;
    // A style replaces the story's background; on a background's own tile that background stays, in the style's colours.
    const shaped = async (opts) => { const out = await tune(source, opts); if (kind === "background") out.background = { ...(out.background ?? {}), ...source.background }; return resolveStory(out); };
    try { return { story: await shaped(own), sourceDir: kind === "endcard" ? PARITY_DIR : null, retry: () => resolveStory(source) }; } catch { return { story: resolveStory(source), sourceDir: kind === "endcard" ? PARITY_DIR : null }; }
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

/** How many sample pages one server keeps; the oldest are dropped past it (each is small, but every style and palette makes its own). */
export const SAMPLE_PAGE_LIMIT = 1500;

/**
 * The sample cache of one server: file(kind, name, options) → the path of the
 * sample, made if it is not there yet. name carries its extension
 * ("stat-card.html"); options are sampleOptions() for a page. A kind's pages
 * share one fonts/ and assets/ folder beside them. made counts the builds.
 */
export async function createSamples({ pageLimit = SAMPLE_PAGE_LIMIT, env = process.env } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "launchclip-studio-"));
  const making = new Map();
  const pages = new Set(); // sample pages, oldest first
  const stats = { made: 0, dropped: 0 };
  // One page is built at a time: pages of a kind copy the same fonts into one folder.
  let line = Promise.resolve();
  const inTurn = (fn) => (line = line.then(fn, fn));

  // A presenter clip of the user's own, cut to the sample's length, in place of the drawn stand-in.
  // matte: its cut-out instead, from `start` (a matte's in-point), so it lines up with the looped recording.
  async function presenterClip(shared, aspect, duration, { matte = false, start = 0 } = {}) {
    const source = matte ? presenterMatte(aspect, env) : presenterFile(aspect, env);
    if (!existsSync(source)) return null;
    const stamp = Math.round((await stat(source)).mtimeMs);
    const name = `assets/presenter-${aspect}${matte ? "-matte" : ""}-${Math.round(start * 10)}-${Math.round(duration * 10)}-${stamp}.${matte ? "webm" : "mp4"}`;
    if (!existsSync(path.join(shared, name))) {
      await mkdir(path.join(shared, "assets"), { recursive: true });
      const side = aspect === "p" ? "scale=-2:'min(1280,ih)'" : "scale='min(1280,iw)':-2";
      // A presenter the studio made is already the right size: looped as it is, in a moment. A matte from part-way in is cut anew.
      const copy = existsSync(presenterMatte(aspect, env)) && !start;
      // ffmpeg's own VP9 decoder drops the alpha; libvpx keeps it.
      const codec = copy ? ["-c", "copy"] : [...(matte ? MATTE_CODEC : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p"]), "-vf", `${side},fps=30`, "-g", "15"];
      await promisify(execFile)("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-stream_loop", "-1", ...(matte && !copy ? ["-c:v", "libvpx-vp9"] : []), "-i", source, ...(start ? ["-ss", String(start)] : []), "-t", String(duration), "-an", ...codec, ...(matte ? [] : ["-movflags", "+faststart"]), path.join(shared, name)], { maxBuffer: 1 << 24 });
    }
    return name;
  }

  // A rendered example's sound, for the live page to play under you.
  async function soundtrack(shared, key, source) {
    const name = `assets/${key}-sound.m4a`;
    if (!existsSync(path.join(shared, name))) {
      await mkdir(path.join(shared, "assets"), { recursive: true });
      await promisify(execFile)("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", source, "-vn", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", path.join(shared, name)], { maxBuffer: 1 << 24 });
    }
    return name;
  }

  async function frameSample(kind, key, file, options) {
    const sample = await sampleStory(kind, key, options);
    const [{ compileStoryToHyperFrames }, { playerPage, gsapFile }] = await Promise.all([import("../../kit/hyperframes/story-compiler.mjs"), import("../preview.js")]);
    const shared = path.dirname(file);
    const work = await mkdtemp(path.join(root, ".build-"));
    try {
      const build = (story) => compileStoryToHyperFrames(story, { projectDir: work, ...(sample.sourceDir ? { sourceDir: sample.sourceDir } : {}) });
      let story = sample.story, compiled;
      // A sample that resolves in the page's style but does not compile in it is drawn as designed.
      try { compiled = await build(story); } catch (error) { if (!sample.retry) throw error; story = await sample.retry(); compiled = await build(story); }
      let html = compiled.html;
      const cdn = html.match(/<script src="(https:\/\/[^"]*gsap[^"]*)"><\/script>/);
      if (cdn && gsapFile()) html = html.replace(cdn[0], '<script src="/vendor/gsap.min.js"></script>');
      const { width, height } = story.format;
      const duration = Number(story.resolved?.duration ?? story.format.duration);
      // The stand-in recording gives way to the user's presenter clip. A scene that uses the stand-in's cut-out
      // takes the user's cut-out too; without one the stand-in stays (a matte of the drawn figure would sit over the real one).
      const aspect = height > width ? "p" : "l";
      const mattes = story.base?.subject?.mattes ?? [];
      const cutout = existsSync(presenterMatte(aspect, env));
      const recording = (sample.footage || sample.presenter) && typeof story.base?.src === "string" && (!story.base.subject || cutout || sample.presenter) ? story.base.src : null;
      if (recording && html.includes(recording)) {
        const length = Math.max(duration, ...mattes.map((entry) => Number(entry.out) || 0));
        const clip = await presenterClip(shared, aspect, length).catch(() => null);
        if (clip) {
          html = html.replaceAll(recording, clip);
          for (const entry of cutout ? mattes : []) {
            const own = await presenterClip(shared, aspect, Math.max(0.1, Number(entry.out) - Number(entry.in)), { matte: true, start: Number(entry.in) || 0 }).catch(() => null);
            if (own) html = html.replaceAll(entry.src, own);
          }
          // The example's own sound (voice, music, effects) under the live page, in place of the recording's.
          const sound = sample.sound ? await soundtrack(shared, key, sample.sound).catch(() => null) : null;
          if (sound) {
            let first = null;
            html = html.replace(/<audio\b[^>]*><\/audio>/g, (tag) => { if (first) return ""; first = tag; return `<audio id="lc-example-sound" class="clip" src="${sound}" data-start="0" data-duration="${duration}" data-media-start="0" data-volume="1" data-track-index="${tag.match(/data-track-index="(\d+)"/)?.[1] ?? 2}"></audio>`; });
          }
        }
      }
      // What the page loads goes beside the kind's pages, once; of the copied assets only the ones this page names.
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
      await writeFile(file, playerPage({ title: story.title ?? key, composition_id: compiled.compositionId, format: { width, height, duration }, plan: "full" }, html));
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  }

  // Grades and finish passes: one Remotion still of a sample story, made once,
  // then that still through the grade or pass (src/finish_previews.js), at half
  // size. "<name>-before.png" is the untouched still the card compares with.
  let base = null;
  const PREVIEW_STORY = path.join(PACKAGE_ROOT, "examples", "story", "explainer-9x16");
  const PREVIEW_AT = 3.2, PREVIEW_SCALE = 0.5;
  function previewBase() {
    base ??= (async () => {
      const work = await mkdtemp(path.join(root, ".finish-base-"));
      const project = path.join(work, "project");
      await cp(PREVIEW_STORY, project, { recursive: true });
      const [{ readProjectStory }, { storyFinishProtect, storyFrames }, { getRenderer }] = await Promise.all([import("../story_loader.js"), import("../render_segments.js"), import("../renderers/index.js")]);
      const { resolved: story } = await readProjectStory(project);
      const frames = storyFrames(story);
      const frame = Math.round(PREVIEW_AT * frames.fps);
      const still = path.join(work, "still.png");
      await getRenderer("remotion").still(project, frame / frames.fps, still);
      const width = Math.round(frames.width * PREVIEW_SCALE / 2) * 2, height = Math.round(frames.height * PREVIEW_SCALE / 2) * 2;
      const rects = (await storyFinishProtect(project, story)).map((rect) => Object.fromEntries(Object.entries(rect).map(([key, value]) => [key, typeof value === "number" ? Math.round(value * PREVIEW_SCALE) : value])));
      return { project, story, still, width, height, fps: frames.fps, frame, rects };
    })();
    base.catch(() => { base = null; });
    return base;
  }

  async function passSample(kind, name, file) {
    const [{ GRADE_PRESET_NAMES }, { FINISH_PASS_NAMES, resolveFinish }] = await Promise.all([core("grade.mjs"), core("finish.mjs")]);
    const before = name.endsWith("-before");
    const id = before ? name.slice(0, -"-before".length) : name;
    if (!(kind === "grade" ? GRADE_PRESET_NAMES : FINISH_PASS_NAMES).includes(id)) throw gone(`no such ${kind}`);
    const b = await previewBase();
    if (before) {
      await promisify(execFile)("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", b.still, "-vf", `scale=${b.width}:${b.height}`, "-frames:v", "1", file]);
      return;
    }
    const { previewFinish } = await import("../finish_previews.js");
    const { finishChain, runFinishPass } = await import("../finish_pass.js");
    const { finish, offset } = previewFinish(kind, id);
    const chain = resolveFinish({ ...b.story, grade: undefined, finish: finish.map((entry) => (entry.at === "here" ? { ...entry, at: [(b.frame - offset) / b.fps] } : entry)) });
    if (!chain) throw gone(`${kind} ${id} has nothing to show on a still`);
    await runFinishPass({ input: b.still, output: file, ...(await finishChain(b.project, b.story, chain)), width: b.width, height: b.height, fps: b.fps, frameStart: b.frame, rects: b.rects, kind: "image" });
  }

  async function stripSample(kind, name, file) {
    const vfx = await core("vfx/catalog.mjs");
    const table = kind === "vfx" ? vfx.VFX_MODULES : kind === "weather" ? vfx.VFX_WEATHER : null;
    if (!table || !Object.hasOwn(table, name)) throw gone("no such effect");
    const { sheetPixels } = await script("vfx-sheet.mjs");
    await writeFile(file, png(sheetPixels(null, { [name]: table[name] }, kind === "vfx" ? FX_TILE.effect : FX_TILE.wide)));
  }

  // The kit script renders the preview (soundCommand); several files (a palette's phrase) are joined with a short gap.
  async function audioSample(kind, name, file) {
    const sound = await core("sound/options.mjs");
    const lists = { sfx: sound.SFX_FAMILY_NAMES, palette: sound.SOUND_PALETTES, music: sound.MUSIC_GENRES, ambience: sound.AMBIENCE_BEDS };
    if (!lists[kind].includes(name)) throw gone("no such sound");
    const command = soundCommand(kind, name);
    const work = await mkdtemp(path.join(root, ".build-"));
    try {
      await promisify(execFile)(process.execPath, [SYNTH_SCRIPT, work, ...command.args], { maxBuffer: 1 << 26 });
      if (command.files.length === 1) { await rename(path.join(work, command.files[0]), file); return; }
      const { decodeAudio, writeWavFile } = await import("../sfx/process.js");
      const parts = [];
      for (const part of command.files) { const { channels } = await decodeAudio(path.join(work, part)); parts.push(channels.length === 2 ? channels : [channels[0], channels[0]]); }
      const gap = Math.round(0.28 * 48000), total = parts.reduce((sum, part) => sum + part[0].length + gap, 0);
      const out = [new Float32Array(total), new Float32Array(total)];
      let at = 0;
      for (const part of parts) { out[0].set(part[0], at); out[1].set(part[1], at); at += part[0].length + gap; }
      await writeWavFile(file, out, 48000);
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  }

  // What a sound measures as, and whether that fits its label; kept per sound for the life of the server.
  const facts = new Map();
  let measuring = Promise.resolve();
  function soundFacts(kind, id) {
    const key = `${kind}/${id}`;
    if (!SOUND_KINDS.includes(kind) || !/^[a-z0-9][a-z0-9-]*$/.test(id)) return Promise.reject(gone("no such sound"));
    if (!facts.has(key)) {
      // One at a time: a screenful of rows must not start a dozen ffmpeg runs at once.
      const made = (measuring = measuring.catch(() => {}).then(async () => {
        const file = await api.file(kind, `${id}.wav`);
        const [{ decodeAudio }, { checkSound, describeShape, soundShape, toMono }] = await Promise.all([import("../sfx/process.js"), import("./sound_facts.js")]);
        const shape = soundShape(toMono((await decodeAudio(file)).channels));
        return { kind, id, says: describeShape(shape, kind), problems: kind === "palette" ? [] : checkSound(kind, id, shape).problems, shape };
      }));
      facts.set(key, made);
      made.catch(() => facts.delete(key));
    }
    return facts.get(key);
  }

  const page = [".html", frameSample];
  const MAKERS = { grade: [".png", passSample], finish: [".png", passSample], parity: page, footage: page, captions: page, looks: page, style: page, recipe: page, ...Object.fromEntries(Object.keys(TEMPLATES).map((kind) => [kind, page])), vfx: [".png", stripSample], weather: [".png", stripSample], sfx: [".wav", audioSample], palette: [".wav", audioSample], music: [".wav", audioSample], ambience: [".wav", audioSample] };

  const api = {
    root, stats,
    /** → {kind, id, says, problems, shape} for a sound, measured from the preview itself. */
    facts: soundFacts,
    /** → the file, or throws (no such sample, or it could not be made). */
    async file(kind, name, options = { aspect: "p" }) {
      const maker = Object.hasOwn(MAKERS, kind) ? MAKERS[kind] : null;
      if (!maker || !name.endsWith(maker[0]) || !/^[a-z0-9][a-z0-9-]*\.[a-z]+$/.test(name)) throw gone("no such sample");
      const key = name.slice(0, -maker[0].length);
      // A page is kept per way of drawing it; a footage page also per presenter clip, so a new clip shows at once.
      const clip = kind === "footage" || kind === "recipe" ? (await Promise.all(["p", "l"].flatMap((aspect) => [presenterFile(aspect, env), presenterMatte(aspect, env)]).map((source) => stat(source).then((info) => info.mtimeMs, () => 0)))).reduce((sum, value) => sum + value, 0) : 0;
      const file = maker === page ? path.join(root, kind, `${key}~${optionsKey(options)}${clip ? `-${Math.round(clip)}` : ""}.html`) : path.join(root, kind, name);
      if (existsSync(file)) return file;
      if (!making.has(file)) {
        making.set(file, (async () => {
          await mkdir(path.dirname(file), { recursive: true });
          await (maker === page ? inTurn(() => frameSample(kind, key, file, options)) : maker[1](kind, key, file));
          stats.made += 1;
          if (maker === page) {
            pages.add(file);
            for (const old of pages) { if (pages.size <= pageLimit) break; pages.delete(old); stats.dropped += 1; await rm(old, { force: true }); }
          }
          return file;
        })().finally(() => making.delete(file)));
      }
      return making.get(file);
    },
    close: () => rm(root, { recursive: true, force: true })
  };
  return api;
}
