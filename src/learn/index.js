// A learned style's kit (docs/LEARNED_STYLES_RFC.md §6, phase 7): the four
// layers of src/learn/ joined over one set, and the files a kit keeps.
//
//   learnStyle(set, options, adapters) → {layers: {script, look, motion, sound}, draft, calibration, unreliable, notes}
//   kitFiles(learned, {id, format, layout, rights, now}) → {"card.json": card, "profile.json", "look.json", "template/style.json", "fixes.md", "PROVENANCE.md"}
//   sectionsOf(record)       → the motion layer's shots as the sound layer's sections
//   templatePack(draft, layers, unreliable) → {pack, dropped}: the style pack the kit's template holds
//
// One calibration report is shared by every layer, so a measure marked
// unreliable is unreliable everywhere, and no unreliable measure reaches the
// template (each layer keeps its own out; the reference draft is stripped
// here by UNRELIABLE_DROPS). Only measurements leave this file.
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
import { learnShots } from "./staging.js";
import { learnStory, storySkeleton } from "./story.js";

export const LAYERS = Object.freeze(["script", "look", "motion", "sound"]);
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
 * are written to), rights, language}. adapters: {calibrate(),
 * script, look, sound (each layer's adapters), motion (measureMotion's),
 * reference (analyzeReference's)}.
 */
export async function learnStyle(set, options = {}, adapters = {}) {
  if (!set?.videos?.length) throw new Error("style learn needs a set with at least one video");
  if (options.only && !LAYERS.includes(options.only)) throw new Error(`--only ${options.only}: use ${LAYERS.join(", ")}`);
  const want = (layer) => !options.only || options.only === layer;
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
  if (want("motion") || want("sound")) {
    records = [];
    for (const video of resolved.videos) records.push(await measureMotion(video.path, { id: video.id }, { ...adapters.motion, motion: motionPass, transitions: transitionPass }));
    const base = typeof draft?.pack.motion?.grammar === "string" ? draft.pack.motion.grammar : draft?.pack.motion?.grammar?.base;
    if (want("motion")) layers.motion = learnMotionFromRecords(records, { calibration, ...(base ? { base } : {}) });
    // The cadence profile's format is how the set is built (§4.6), when that is sure.
    const built = layers.motion?.construction;
    if (draft?.pack.profile && built?.reliable && PROFILE_FORMAT[built.class]) draft.pack.profile.format = PROFILE_FORMAT[built.class];
  }
  // The sound layer reads the motion layer's cuts as its sections.
  if (want("sound")) layers.sound = await learnSound({ videos: resolved.videos.map((video, i) => ({ ...video, sections: sectionsOf(records[i]) })) }, { calibration }, adapters.sound);
  if (want("script")) layers.script = await learnScript(resolved, { ...(options.language ? { language: options.language } : {}) }, adapters.script);
  // The story and shots layers read the script layer's labels (each video's breakdown), so they are learned with it.
  if (want("script")) for (const [name, learn] of [["story", learnStory], ["shots", learnShots]]) { const layer = await learn(resolved); if (layer) layers[name] = layer; }
  if (layers.motion && layers.script) { const lead = leadInRange(records, layers.script.per_video); if (lead) layers.motion.ranges.shot_lead = lead; } // where cuts fall against phrase starts (src/learn/shots.js)
  if (want("look")) layers.look = await learnLook(resolved, { calibration, ...(options.base ? { base: options.base } : {}), ...(options.out ? { out: options.out } : {}) }, adapters.look);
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
  if (layers.story) files["story.json"] = layers.story;
  if (layers.shots) files["shots.json"] = layers.shots;
  if (layers.story || layers.shots) files["template/storyboard-skeleton.json"] = storySkeleton(layers.story, layers.shots, layers.script);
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
  return files;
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
