// A learned style's kit (docs/LEARNED_STYLES_RFC.md §6, "The complete kit"):
// the layers of src/learn/ joined over one set, and the files a kit keeps.
//
//   learnStyle(set, options, adapters) → {layers: {script, look, motion, sound, <each registered KIT_LAYERS learner>}, draft, calibration, unreliable, notes}
//   kitFiles(learned, {id, format, layout, rights, now}) → {"kit.json": manifest, "card.json": card, "profile.json", "look.json", "template/style.json", "fixes.md", "PROVENANCE.md", <each learned layer's file>}
//   kitGaps(dir, {story, allow}) → {gaps: [message], warnings: [message]}: the layers a build with the kit would fill with defaults
//   sectionsOf(record)       → the motion layer's shots as the sound layer's sections
//   templatePack(draft, layers, unreliable) → {pack, dropped}: the style pack the kit's template holds
//
// One calibration report is shared by every layer, so a measure marked
// unreliable is unreliable everywhere, and no unreliable measure reaches the
// template (each layer keeps its own out; the reference draft is stripped
// here by UNRELIABLE_DROPS). Only measurements leave this file.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { validateStylePack } from "@launchclip/core/style.mjs";
import { analyzeRenderMotion, analyzeTransitionsFile } from "../render_motion_analysis.js";
import { analyzeReference, draftStyleFromReferences } from "../style_reference.js";
import { learnLook } from "./look.js";
import { learnMotionFromRecords, measureMotion } from "./motion.js";
import { cardFromScript, learnScript } from "./script.js";
import { learnSound } from "./sound.js";
import { restsOn } from "./shares.js";
import { leadInRange } from "./shots.js";

export const KIT_SCHEMA = "launchclip.kit.v1";
export const KIT_FILE = "kit.json";
// Every layer a kit needs to replicate a channel, the file holding it, and what is missing without it.
// A layer's learner is registered on its own line, one line a layer:
//   <layer>: { file: "<file>", missing: "<…>", learn: (...args) => import("./<layer>.js").then((m) => m.learn<Layer>(...args)) },
// learn(set, {calibration, records(), layers, draft, options}, adapters) → {data, files?, notes?, unreliable?: [measure]}
// (data is written to `file`, files are other {path: content} of the kit), or {status: "gap" | "unreliable", reason}.
// A layer without `learn` is a gap, "not learned yet". script, look, motion and sound are learned in learnStyle.
export const KIT_LAYERS = Object.freeze({
  // The script formula: beats, hook, words a second (card.json).
  script: { file: "card.json", missing: "no script formula learned" },
  // Lightness, colour and grade per light class (look.json).
  look: { file: "look.json", missing: "no look learned" },
  // Cuts, camera and acting (look.json).
  motion: { file: "look.json", missing: "no camera or pacing learned" },
  // Music, ducking and sound density (look.json).
  sound: { file: "look.json", missing: "no sound learned" },
  // The story pattern: what happens, in what order, and how it turns.
  story: { file: "story.json", missing: "no story pattern learned", with: "script", learn: (...args) => import("./story.js").then((m) => m.learnStory(...args)) },
  // The shot-by-shot staging: shot sizes, framing and who is where.
  shots: { file: "shots.json", missing: "no shot-by-shot staging learned", with: "script", learn: (...args) => import("./shots.js").then((m) => m.learnShots(...args)) },
  // The characters: drawing style, proportions, palette, how they act.
  cast: { file: "cast/cast.json", missing: "no character style learned", learn: (...args) => import("./cast.js").then((m) => m.learnCastLayer(...args)) },
  // The sets: places, their build, props and light.
  sets: { file: "sets.json", missing: "no sets learned", learn: (...args) => import("./sets.js").then((m) => m.learnSets(...args)) },
  // The sound effects: which, how often, on what.
  sfx: { file: "sfx.json", missing: "no sound effects learned", learn: (...args) => import("./sfx.js").then((m) => m.learnSfx(...args)) }
});
export const LAYERS = Object.freeze(Object.keys(KIT_LAYERS));
const FIRST_LAYERS = ["script", "look", "motion", "sound"];
export const LOOK_TARGETS_SCHEMA = "launchclip.look-targets.v1";
// A construction class (motion layer) → the cadence profile format it is checked as.
const PROFILE_FORMAT = Object.freeze({ drawn: "motion", "3d": "motion", footage: "footage-led", screen: "demo-led" });

// What of the reference draft (src/style_reference.js) rests on each calibrated measure: dropped from the template when it is unreliable.
export const UNRELIABLE_DROPS = Object.freeze({
  "reference.palette": ["reference_stats.palette"],
  "reference.captions": ["captions", "reference_stats.captions"],
  "reference.layouts": ["layouts", "reference_stats.layout_mix", "profile.measures.layout_changes_per_min"],
  "reference.sound": ["sound", "reference_stats.sound"],
  "motion.entrances": ["motion.grammar.duration", "motion.grammar.ease", "motion.grammar.stagger"],
  "motion.bursts": ["ambient", "reference_stats.energy.bursts_per_minute"],
  "drawing.outline": ["cast", "background", "reference_stats.drawing"],
  "drawing.shape": ["cast", "background", "reference_stats.drawing"],
  "cadence.coverage": ["profile.measures.coverage"],
  "cadence.face_time": ["profile.measures.face_time"]
});

// Every kit starts with these (RFC §6), written generally; fixes and corrected beliefs come from its gap rounds.
export const GENERIC_TRAPS = Object.freeze([
  "A single rope or line behind a figure reads as a hanging: give it a second anchor or move it.",
  "A cut-off foreground shape (a bush, a lamp) reads as a ball: show enough of it to name it, or lose it.",
  "A sign lit from the side goes unreadable: light text from the front, or put it on a plate.",
  "Props within about 2 m of the lens become blobs: keep them back or keep them out.",
  "Captions over a busy area lose words: check every caption against what is behind it.",
  "A measure that cannot see a thing reads as its absence: a slow push-in once measured as a still camera. Check the measure before the belief.",
  "Copying a reference's words, frames, characters or shots is not the style: keep counts and ranges, make the content new."
]);

const get = (object, keys) => keys.reduce((value, key) => value?.[key], object);
function drop(object, dotted) {
  const keys = dotted.split("."), last = keys.pop(), parent = get(object, keys);
  if (parent && typeof parent === "object" && last in parent) { delete parent[last]; return true; }
  return false;
}

/** The motion layer's shots (cut to cut) as sections [{id, from, to}] for the sound layer. */
export function sectionsOf(record) {
  const out = [];
  let from = 0;
  for (const [index, length] of (record?.cuts?.shots ?? []).entries()) {
    out.push({ id: `shot-${index + 1}`, from: Math.round(from * 1000) / 1000, to: Math.round((from + length) * 1000) / 1000 });
    from += length;
  }
  return out;
}

/**
 * The template's style pack: the reference draft (palette, captions, profile)
 * with what rests on an unreliable measure dropped, then the learned camera
 * and acting (motion layer), grade (look layer) and sound settings (sound
 * layer), each already free of unreliable measures. → {pack, dropped: [paths]}
 */
export function templatePack(draft, layers, unreliable, { id } = {}) {
  const pack = structuredClone(draft);
  const dropped = [];
  for (const measure of unreliable) for (const at of UNRELIABLE_DROPS[measure] ?? []) if (drop(pack, at)) dropped.push(`${at} (${measure})`);
  pack.name = id ?? pack.name;
  pack.description = `Learned from ${pack.references?.length ?? "a set of"} videos (launchclip style learn). Targets and counts are in the kit's look.json; traps in fixes.md.`;
  if (pack.profile) pack.profile.id = `${pack.name}-learned`;
  const motion = layers.motion?.template?.motion;
  if (motion) {
    const grammar = pack.motion?.grammar;
    pack.motion = { ...pack.motion, grammar: { ...(typeof grammar === "string" ? {} : grammar ?? {}), base: motion.grammar.base, camera: motion.grammar.camera } };
    if (motion.acting) pack.motion.acting = motion.acting; else delete pack.motion.acting;
  }
  // The grade: the whole set's cube, else the day class's (the night cube is kept for a scene graded by class).
  const classes = layers.look?.classes ?? {};
  const graded = [classes.all, classes.day, ...Object.values(classes)].find((section) => section?.grade?.file);
  if (graded) pack.grade = { cube: graded.grade.file };
  // The cast layer's own cast (measured at full resolution) replaces the draft's nearest drawing style.
  const cast = layers.cast?.cast;
  if (cast) pack.cast = { ...(pack.cast?.rim ? { rim: pack.cast.rim } : {}), drawing_style: cast.style, set: cast.set, members: cast.members };
  const sound = layers.sound?.settings;
  if (sound) {
    pack.sound = { ...(pack.sound ?? {}) };
    if (sound.sfx_density !== undefined) pack.sound.sfx_density = sound.sfx_density;
    if (sound.music?.bpm_range) pack.sound.music = { ...(pack.sound.music ?? {}), bpm_range: sound.music.bpm_range };
  }
  const check = validateStylePack(pack);
  if (!check.ok) throw new Error(`the learned style pack is invalid:\n- ${check.errors.join("\n- ")}`);
  return { pack, dropped };
}

/**
 * Learn every layer of a set (or `options.only`). set: {dir, videos: [{id,
 * path, transcript?, breakdown?}]}. options: {only, calibration (a `style
 * calibrate` report; run once here when left out), base (a look-layer section
 * of renders the grade starts from), out (the template folder the grade cubes
 * are written to), rights, language, previous (under --only, the kit's files:
 * {story, …}, for a layer that reads one it does not learn)}. adapters: {calibrate(),
 * script, look, sound (each layer's adapters), motion (measureMotion's),
 * reference (analyzeReference's)}.
 */
export async function learnStyle(set, options = {}, adapters = {}) {
  if (!set?.videos?.length) throw new Error("style learn needs a set with at least one video");
  if (options.only && !LAYERS.includes(options.only)) throw new Error(`--only ${options.only}: use ${LAYERS.join(", ")}`);
  if (options.only && !FIRST_LAYERS.includes(options.only) && !KIT_LAYERS[options.only].learn) throw new Error(`--only ${options.only}: the ${options.only} layer has no learner yet (${KIT_LAYERS[options.only].missing})`);
  // A layer registered `with` another (story and shots read the script layer's labels) is learned with it.
  const want = (layer) => !options.only || options.only === layer || KIT_LAYERS[layer]?.with === options.only;
  const notes = [];
  const calibration = options.calibration ?? await (adapters.calibrate ?? (async () => (await import("../style_calibrate.js")).calibrateMeasures({ log: (line) => process.stderr.write(`${line}\n`) })))();
  const resolved = { ...set, videos: set.videos.map((video) => ({ ...video, path: path.resolve(set.dir ?? ".", video.path), ...(video.transcript ? { transcript: path.resolve(set.dir ?? ".", video.transcript) } : {}) })) };
  // The motion and transition passes are the slow ones: run once a video, read by the draft and the motion layer.
  const memo = (fn) => { const seen = new Map(); return (file) => { if (!seen.has(file)) seen.set(file, fn(file)); return seen.get(file); }; };
  const motionPass = memo(adapters.motion?.motion ?? analyzeRenderMotion), transitionPass = memo(adapters.motion?.transitions ?? analyzeTransitionsFile);
  const layers = {};
  let draft = null;
  if (!options.only) {
    const references = [];
    for (const video of resolved.videos) references.push(await analyzeReference(video.path, {}, { motion: motionPass, transitions: transitionPass, ...adapters.reference }));
    draft = { ...draftStyleFromReferences(options.id ?? "learned", references, options.rights ? { rights: options.rights } : {}), references };
  }
  let records = null;
  const recordsOf = async () => {
    if (!records) {
      records = [];
      for (const video of resolved.videos) records.push(await measureMotion(video.path, { id: video.id }, { ...adapters.motion, motion: motionPass, transitions: transitionPass }));
    }
    return records;
  };
  if (want("motion") || want("sound")) {
    await recordsOf();
    const base = typeof draft?.pack.motion?.grammar === "string" ? draft.pack.motion.grammar : draft?.pack.motion?.grammar?.base;
    if (want("motion")) layers.motion = learnMotionFromRecords(records, { calibration, ...(base ? { base } : {}) });
    // The cadence profile's format is how the set is built (§4.6), when that is sure.
    const built = layers.motion?.construction;
    if (draft?.pack.profile && built?.reliable && PROFILE_FORMAT[built.class]) draft.pack.profile.format = PROFILE_FORMAT[built.class];
  }
  // The sound layer reads the motion layer's cuts as its sections.
  if (want("sound")) layers.sound = await learnSound({ videos: resolved.videos.map((video, i) => ({ ...video, sections: sectionsOf(records[i]) })) }, { calibration }, adapters.sound);
  if (want("script")) layers.script = await learnScript(resolved, { ...(options.language ? { language: options.language } : {}) }, adapters.script);
  if (layers.motion && layers.script) { const lead = leadInRange(records, layers.script.per_video); if (lead) layers.motion.ranges.shot_lead = lead; } // where cuts fall against phrase starts (src/learn/shots.js)
  if (want("look")) layers.look = await learnLook(resolved, { calibration, ...(options.base ? { base: options.base } : {}), ...(options.out ? { out: options.out } : {}) }, adapters.look);
  // The registered layers (KIT_LAYERS), after the first four, which they may read.
  for (const [name, spec] of Object.entries(KIT_LAYERS)) {
    if (FIRST_LAYERS.includes(name) || !spec.learn || !want(name)) continue;
    layers[name] = await spec.learn(resolved, { calibration, records: recordsOf, layers, draft, options }, adapters[name]);
  }
  const unreliable = [...new Set([
    ...(calibration?.measures ?? []).filter((entry) => entry.status === "unreliable").map((entry) => entry.measure),
    ...Object.values(layers).flatMap((layer) => layer.unreliable ?? [])
  ])].sort();
  for (const [name, layer] of Object.entries(layers)) {
    // A measure marked unreliable never becomes a rule or a habit, whichever layer or calibration clip marked it.
    const dropped = (layer.rules ?? []).filter((rule) => restsOn(unreliable, rule.id.startsWith(`${name}.`) ? rule.id : `${name}.${rule.id}`));
    if (dropped.length) { layer.rules = layer.rules.filter((rule) => !dropped.includes(rule)); layer.notes = [...(layer.notes ?? []), `not learned, as they rest on unreliable measures: ${dropped.map((rule) => rule.id).join(", ")}`]; }
    for (const note of layer.notes ?? []) notes.push(`${name}: ${note}`);
  }
  return { layers, draft, calibration, unreliable, notes };
}

const aspectOf = (refs) => {
  const sides = refs.map((ref) => (ref.height > ref.width ? "9:16" : ref.width > ref.height ? "16:9" : "1:1"));
  return sides.sort((a, b) => sides.filter((x) => x === b).length - sides.filter((x) => x === a).length)[0] ?? null;
};

/**
 * The kit's files as {name: content}: JSON as objects, Markdown as text. A
 * partial `learned` (--only) gives only the files its layers own. `previous`
 * (the kit's look.json, style.json) keeps the sections not learned again.
 */
export function kitFiles(learned, { id, format, layout, rights = null, now = new Date(), previous = {} } = {}) {
  const { layers, draft, unreliable } = learned;
  const files = {};
  if (layers.script) {
    const card = cardFromScript(layers.script, { id, format, layout, title: `Learned style ${id}`, now });
    const aspect = draft ? aspectOf(draft.references) : previous.card?.aspect;
    files["card.json"] = { ...card, ...(aspect ? { aspect } : {}), provenance: { ...card.provenance, kit: id, rights } };
  }
  const targets = previous.look ?? { schema: LOOK_TARGETS_SCHEMA, id };
  for (const name of ["look", "motion", "sound"]) {
    if (!layers[name]) continue;
    const { per_video, ...section } = layers[name];
    targets[name] = section;
  }
  if (layers.motion) targets.construction = layers.motion.construction;
  for (const [name, spec] of Object.entries(KIT_LAYERS)) {
    if (FIRST_LAYERS.includes(name) || !layers[name]) continue;
    if (layers[name].data) files[spec.file] = layers[name].data;
    Object.assign(files, layers[name].files ?? {});
  }
  // A layer learned again replaces what it marked unreliable before (a script layer first learned without labels marked its beats).
  const kept = (previous.look?.unreliable ?? []).filter((measure) => !Object.keys(layers).some((name) => measure.startsWith(`${name}.`)));
  targets.unreliable = [...new Set([...kept, ...unreliable])].sort();
  targets.learned_at = now.toISOString();
  if (layers.look || layers.motion || layers.sound || (layers.script && previous.look)) files["look.json"] = targets;
  if (draft) {
    const { pack, dropped } = templatePack(draft.pack, layers, unreliable, { id });
    files["template/style.json"] = pack;
    if (pack.profile) files["profile.json"] = pack.profile;
    files["fixes.md"] = fixesMarkdown(id);
    files["PROVENANCE.md"] = provenanceMarkdown(id, { references: draft.references, rights, unreliable, dropped, now, notes: learned.notes });
  } else if (previous.pack) {
    // --only: the layer's part of the template is learned again, the rest kept.
    files["template/style.json"] = templatePack(previous.pack, layers, unreliable, { id }).pack;
  }
  files[KIT_FILE] = kitManifest(layers, { id, now, previous: previous.kit ?? (previous.look ? legacyManifest(id) : null) });
  return files;
}

/** kit.json: every layer's status (learned | gap | unreliable), its file, and the reason for a gap. A layer not learned this run keeps its previous entry. */
export function kitManifest(layers, { id, now = new Date(), previous = null } = {}) {
  const entries = Object.entries(KIT_LAYERS).map(([name, spec]) => {
    const layer = layers[name];
    if (!layer) return [name, previous?.layers?.[name] ?? { status: "gap", file: spec.file, reason: spec.learn ? spec.missing : "not learned yet" }];
    const status = layer.status ?? (FIRST_LAYERS.includes(name) || layer.data ? "learned" : "gap");
    return [name, { status, file: spec.file, ...(status === "learned" ? {} : { reason: layer.reason ?? spec.missing }) }];
  });
  return { schema: KIT_SCHEMA, id, learned_at: now.toISOString(), layers: Object.fromEntries(entries) };
}

/** An older kit's manifest (no kit.json): the first four layers learned, every later one a gap. */
export function legacyManifest(id) {
  return { schema: KIT_SCHEMA, id, legacy: true, layers: Object.fromEntries(Object.entries(KIT_LAYERS).map(([name, spec]) => [name, FIRST_LAYERS.includes(name) ? { status: "learned", file: spec.file } : { status: "gap", file: spec.file, reason: "learned before this layer existed" }])) };
}

/** A gap's line: the layer, what is missing, and the two ways on. */
export function gapMessage(name, entry, id) {
  const missing = KIT_LAYERS[name]?.missing ?? `no ${name} learned`;
  const reason = entry.reason && entry.reason !== missing ? ` (${entry.status === "unreliable" ? "unreliable: " : ""}${entry.reason})` : "";
  return `${name}: ${missing}${reason}; run launchclip style learn <set folder> --only ${name} --id ${id}, or pass --allow-gap ${name}`;
}

// shortcut: a story uses cast or sets when it names characters or a set/world; read per scene module when the layers land.
function usedLayers(story) {
  if (!story) return LAYERS;
  const scenes = story.scenes ?? [];
  const cast = Boolean(story.cast?.characters?.length) || scenes.some((scene) => scene.params?.cast?.length || scene.params?.characters?.length);
  const sets = story.camera?.mode === "world" || scenes.some((scene) => scene.module === "world" || scene.params?.set || scene.params?.world || scene.camera?.mode === "world");
  return LAYERS.filter((name) => (name !== "cast" || cast) && (name !== "sets" || sets));
}

/**
 * The layers of the kit in `dir` a build would fill with defaults: those the
 * story uses (every layer when there is no story yet) that are a gap or
 * unreliable, less those `allow`ed (--allow-gap). An older kit (no kit.json)
 * only warns. → {id, gaps: [message], warnings: [message]}
 */
export async function kitGaps(dir, { story = null, allow = [] } = {}) {
  const read = async (name) => JSON.parse(await readFile(path.join(dir, name), "utf8"));
  const id = existsSync(path.join(dir, "look.json")) ? (await read("look.json")).id ?? path.basename(dir) : path.basename(dir);
  const allowed = new Set([allow].flat().filter((value) => value != null && value !== true).flatMap((value) => String(value).split(",")).map((value) => value.trim()));
  for (const name of allowed) if (!LAYERS.includes(name)) throw new Error(`--allow-gap ${name}: use ${LAYERS.join(", ")}`);
  const open = (manifest) => usedLayers(story).filter((name) => manifest.layers[name] && manifest.layers[name].status !== "learned" && !allowed.has(name));
  if (!existsSync(path.join(dir, KIT_FILE))) {
    const manifest = legacyManifest(id), names = open(manifest);
    return { id, gaps: [], warnings: names.length ? [`kit ${id} has no ${KIT_FILE} (learned before the complete kit): ${names.join(", ")} are gaps filled with LaunchClip's defaults; learn it again (launchclip style learn <set folder> --id ${id} --force) to get them, or pass --allow-gap ${names.join(",")}`] : [] };
  }
  const manifest = await read(KIT_FILE);
  return { id, gaps: open(manifest).map((name) => gapMessage(name, manifest.layers[name], id)), warnings: [] };
}

/** Stop a build on the kit's gaps (kitGaps), naming each; warnings go to `warn`. */
export async function stopOnGaps(dir, { story = null, allow = [], warn = () => {} } = {}) {
  const { id, gaps, warnings } = await kitGaps(dir, { story, allow });
  for (const line of warnings) warn(`warning: ${line}`);
  if (gaps.length) throw new Error(`the kit ${id} has gaps this video needs; a build would fill them with defaults:\n- ${gaps.join("\n- ")}`);
}

function fixesMarkdown(id) {
  return [
    `# ${id}: traps, fixes and corrected beliefs`,
    "",
    "Newest first. The skill reads this before building with the kit; the critic checks it (docs/LEARNED_STYLES_RFC.md §6).",
    "",
    "## Traps",
    "",
    ...GENERIC_TRAPS.map((trap) => `- ${trap}`),
    "",
    "## Fixes",
    "",
    "None yet: each gap round adds the fix and the measure that proved it.",
    "",
    "## Corrected beliefs",
    "",
    "None yet: a note a measure overturned goes here, with the measure.",
    ""
  ].join("\n");
}

function provenanceMarkdown(id, { references, rights, unreliable, dropped, now, notes }) {
  return [
    `# ${id}: provenance`,
    "",
    `Learned by \`launchclip style learn\` on ${now.toISOString().slice(0, 10)} from ${references.length} video${references.length === 1 ? "" : "s"}. Rights: ${rights ?? "not stated"}.`,
    "",
    "Measurements only: no frame, audio, transcript, word, character or shot of a reference is kept in this kit.",
    "",
    "| Source | Duration | Size | SHA-256 |",
    "| --- | --- | --- | --- |",
    ...references.map((ref) => `| ${ref.name} | ${ref.duration_seconds ?? "—"} s | ${ref.width ?? "?"}×${ref.height ?? "?"} | \`${String(ref.sha256 ?? "").slice(0, 12)}\` |`),
    "",
    "## Measures unreliable when learned",
    "",
    "Marked by `launchclip style calibrate` or the layer itself; none of them reached the template.",
    "",
    ...(unreliable.length ? unreliable.map((measure) => `- ${measure}`) : ["- none"]),
    ...(dropped.length ? ["", "Left out of the template for that reason:", "", ...dropped.map((entry) => `- ${entry}`)] : []),
    ...(notes.length ? ["", "## Notes", "", ...notes.map((note) => `- ${note}`)] : []),
    ""
  ].join("\n");
}
