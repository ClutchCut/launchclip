// The shots layer of a learned style: how a set stages its narration, clause
// by clause, and the plan check that holds a storyboard to it.
//
//   clausesOf(words)                  → [{start, end, mid, words}]: the narration's clauses (times only)
//   clauseSheets(video, clauses, dir) → [files]: a frame at each clause's mid-time, 12 a sheet, for the agent
//   stagingProblems(staging, clauses) → [] when a breakdown's analysis.staging is usable
//   measureStaging(staging, clauses, duration) → one video's ideas per minute, literalness, places, longest hold, camera sequence
//   learnShots(set, {layers}, {hardCuts}) → {data: launchclip.shots-layer.v1 (the kit's shots.json), files: {template/storyboard-skeleton.json}, notes, unreliable} | {status: "gap", reason}
//   hardCuts(file) / withCuts(readings, clauses, cuts) → the labels' transitions held to the pixels' hard cuts
//   planStaging(story, words)         → the same per-clause reading of a resolved storyboard
//   stagingChecks({story, words, shots}) → style-check entries: ideas per minute, literalness, longest hold, camera grammar
//   kitShots(styleDir)                → a kit's shots.json beside a style resolved from its template/, else null
//
// A cut detector reads a whip reframe or a dissolve as one long shot, so this
// counts staged ideas instead: a new place, a new thing on screen, or a new
// action. What a clause shows is judgement, so the set's staging comes from
// each video's checked breakdown (analysis.staging, one entry a clause, filled
// in by the agent from the clause frames). Only kinds, counts and times are
// kept: never a reference's words or frames.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { percentiles } from "@launchclip/core/profiles.mjs";
import { normalizeRecordingTranscript } from "../recording_edit.js";
import { HABIT_SHARE } from "./shares.js";
import { storySkeleton } from "./story.js";

const run = promisify(execFile);
export const SHOTS_LAYER_SCHEMA = "launchclip.shots-layer.v1";
export const STAGING_LABELS = Object.freeze({
  framing: Object.freeze(["close", "mid", "wide"]),
  // The camera during the clause.
  camera: Object.freeze({ hold: "still, or a slow creep", "push-in": "moves in on the subject", "pull-out": "pulls back to reveal the wider world", pan: "turns across the scene", orbit: "circles the subject", whip: "a fast swing to a new framing", travel: "flies, without a cut, to another place in the same world" }),
  // How the clause's picture arrived from the one before.
  transition: Object.freeze({ continuous: "the same shot goes on (the camera may move)", cut: "a hard cut", dissolve: "a dissolve", whip: "a whip or smear" })
});
// A clause of fewer words joins the one before it.
const MIN_CLAUSE_WORDS = 3;
const SHEET = { columns: 4, rows: 3, width: 320 };
// Camera moves that name the shot in the grammar; a hold or push-in is named by its framing.
const NAMED_MOVES = new Set(["pull-out", "pan", "orbit", "whip", "travel"]);
const CUTS = new Set(["cut", "dissolve", "whip"]);
// A hard cut: ffmpeg's scene score between one frame and the next above this (a whip or a travel spreads its change over frames).
const CUT_SCENE = 0.3;
// The plan's literalness reads names in the storyboard, not pictures: it fails only this far under the kit's p10.
// shortcut: names only (a drawn robot with an id "bot" is missed); upgrade to a stills read if it misfires.
const LITERAL_SLACK = 0.15;

const round = (value, places = 2) => Math.round(value * 10 ** places) / 10 ** places;
const ranges = (values) => ({ ...percentiles(values, ["p10", "p50", "p90"]), n: values.filter(Number.isFinite).length });
const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));
const wordOf = (w) => String(w.word ?? w.text ?? "");

/** Word-timed words → clauses: split after . ! ? … , ; : —, a clause of under MIN_CLAUSE_WORDS words joined to the one before. Times only. */
export function clausesOf(words) {
  const out = [];
  let open = null;
  for (const w of words) {
    if (!open) open = { start: Number(w.start), end: Number(w.end ?? w.start), words: 0 };
    open.end = Number(w.end ?? w.start);
    open.words += 1;
    if (/[.!?…,;:—]["”’')\]]*$/.test(wordOf(w))) { out.push(open); open = null; }
  }
  if (open) out.push(open);
  const merged = [];
  for (const clause of out) {
    const last = merged.at(-1);
    if (last && clause.words < MIN_CLAUSE_WORDS) { last.end = clause.end; last.words += clause.words; } else merged.push({ ...clause });
  }
  if (merged.length > 1 && merged[0].words < MIN_CLAUSE_WORDS) { merged[1].start = merged[0].start; merged[1].words += merged[0].words; merged.shift(); }
  return merged.map((c) => ({ start: round(c.start, 3), end: round(c.end, 3), mid: round((c.start + c.end) / 2, 3), words: c.words }));
}

/** A frame at each clause's mid-time, tiled 4×3 in clause order (left to right, top to bottom) → the sheet files. */
export async function clauseSheets(video, clauses, dir) {
  const frames = path.join(dir, ".frames");
  await mkdir(frames, { recursive: true });
  for (const [i, clause] of clauses.entries()) {
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(clause.mid), "-i", path.resolve(video), "-frames:v", "1", "-vf", `scale=${SHEET.width}:-2`, "-q:v", "5", path.join(frames, `c${String(i + 1).padStart(3, "0")}.jpg`)]);
  }
  const per = SHEET.columns * SHEET.rows, sheets = [];
  for (let from = 0; from < clauses.length; from += per) {
    const file = path.join(dir, `clauses-${String(from + 1).padStart(3, "0")}-${String(Math.min(from + per, clauses.length)).padStart(3, "0")}.jpg`);
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-start_number", String(from + 1), "-i", path.join(frames, "c%03d.jpg"), "-frames:v", String(Math.min(per, clauses.length - from)), "-vf", `tile=${SHEET.columns}x${SHEET.rows}`, "-frames:v", "1", "-q:v", "4", file]);
    sheets.push(file);
  }
  await rm(frames, { recursive: true, force: true });
  return sheets;
}

/** [] when analysis.staging is usable: one entry a clause, in order, each with known kinds. */
export function stagingProblems(staging, clauses) {
  if (!Array.isArray(staging)) return ["analysis.staging is missing: one entry a clause, as labels-needed.md says"];
  const problems = [];
  if (clauses && staging.length !== clauses.length) problems.push(`analysis.staging has ${staging.length} entries; the narration has ${clauses.length} clauses (labels-needed.md lists their times)`);
  staging.forEach((entry, i) => {
    const at = `analysis.staging[${i}]`;
    if (!entry || typeof entry !== "object") { problems.push(`${at} must be an object`); return; }
    if (typeof entry.place !== "string" || !entry.place.trim()) problems.push(`${at}.place must name the kind of place (a kitchen, a street, a lab)`);
    if (!STAGING_LABELS.framing.includes(entry.framing)) problems.push(`${at}.framing must be one of ${STAGING_LABELS.framing.join(", ")}`);
    if (!(entry.camera in STAGING_LABELS.camera)) problems.push(`${at}.camera must be one of ${Object.keys(STAGING_LABELS.camera).join(", ")}`);
    if (!(entry.transition in STAGING_LABELS.transition)) problems.push(`${at}.transition must be one of ${Object.keys(STAGING_LABELS.transition).join(", ")}`);
    if (!Array.isArray(entry.shows) || entry.shows.some((item) => typeof item !== "string" || !item.trim())) problems.push(`${at}.shows must list what is on screen (protagonist, other characters, the key prop)`);
    if (typeof entry.action !== "string") problems.push(`${at}.action must say what is done on screen ("" when nothing is)`);
    for (const key of ["new_place", "literal"]) if (typeof entry[key] !== "boolean") problems.push(`${at}.${key} must be true or false`);
  });
  return problems;
}

const lower = (items) => (items ?? []).map((item) => String(item).trim().toLowerCase());

/**
 * One video's staging, from one reading a clause ({place, framing, shows,
 * action, camera, new_place, literal}, the clause's start and end):
 * staged ideas per minute (a new place, a new thing on screen or a new
 * action), literalness, places, the longest hold on one place and framing
 * with no new idea, and the camera sequence (a hold or push-in named by
 * its framing, repeats collapsed, with the cut, dissolve or whip between clauses).
 */
export function measureStaging(readings, duration) {
  let ideas = 0, hold = 0, longest = 0;
  const sequence = [];
  readings.forEach((r, i) => {
    const last = readings[i - 1];
    const seen = new Set(lower(last?.shows));
    const idea = !last || r.new_place || r.place !== last.place || lower(r.shows).some((item) => !seen.has(item)) || (r.action && r.action !== last.action);
    if (idea) ideas += 1;
    hold = !idea && last && r.framing === last.framing ? hold + (r.end - last.end) : r.end - r.start;
    longest = Math.max(longest, hold);
    // A cut, dissolve or whip between clauses is part of the grammar: places are often reached by one.
    if (last && CUTS.has(r.transition)) sequence.push(r.transition);
    const token = NAMED_MOVES.has(r.camera) ? r.camera : r.framing;
    if (token && token !== sequence.at(-1)) sequence.push(token);
  });
  return {
    clauses: readings.length,
    ideas_per_minute: round(ideas / Math.max(duration, 1e-9) * 60, 1),
    literalness: readings.length ? round(readings.filter((r) => r.literal).length / readings.length) : null,
    locations: new Set(readings.map((r) => String(r.place).trim().toLowerCase())).size,
    longest_hold_seconds: round(longest, 1),
    sequence
  };
}

/** Every run of three in the sequences, with how often and in how many videos. */
export function grammarOf(sequences, top = 5) {
  const counts = new Map();
  sequences.forEach((sequence, video) => {
    for (let i = 0; i + 3 <= sequence.length; i += 1) {
      const key = sequence.slice(i, i + 3).join(" → ");
      const entry = counts.get(key) ?? { pattern: sequence.slice(i, i + 3), count: 0, videos: new Set() };
      entry.count += 1; entry.videos.add(video);
      counts.set(key, entry);
    }
  });
  return [...counts.values()].map((entry) => ({ pattern: entry.pattern, count: entry.count, videos: entry.videos.size, of: sequences.length }))
    .sort((a, b) => b.videos - a.videos || b.count - a.count).slice(0, top);
}

/** The times (s) of hard cuts in a video: one frame to the next changes by more than CUT_SCENE (ffmpeg's scene score, at 180 px). */
export async function hardCuts(file) {
  const { stderr } = await run("ffmpeg", ["-hide_banner", "-i", path.resolve(file), "-vf", `scale=180:-2,select='gt(scene,${CUT_SCENE})',metadata=print`, "-an", "-f", "null", "-"], { maxBuffer: 64 * 1024 * 1024 });
  return [...stderr.matchAll(/pts_time:([\d.]+)/g)].map((match) => Number(match[1]));
}

/**
 * The labels' transitions held to the pixels: a cut only where a hard cut
 * falls between the clause's middle and the one before (a labelled cut with
 * none there is continuous, a dissolve stays one), and a new place reached
 * with no hard cut is a travel.
 */
export function withCuts(readings, clauses, cuts) {
  return readings.map((r, i) => {
    if (!i) return r;
    const cut = cuts.some((t) => t > clauses[i - 1].mid && t <= clauses[i].mid);
    if (cut) return { ...r, transition: "cut" };
    const transition = r.transition === "cut" ? "continuous" : r.transition;
    const moved = transition === "continuous" && (r.new_place || r.place !== readings[i - 1].place) && (r.camera === "hold" || r.camera === "push-in");
    return { ...r, transition, ...(moved ? { camera: "travel" } : {}) };
  });
}

/** The shots layer as a kit layer (src/learn/index.js KIT_LAYERS), with the template's storyboard skeleton from it and the story layer learned before it (else the kit's story.json, options.previous.story). */
export async function learnShots(set, { layers = {}, options = {} } = {}, adapters = {}) {
  const data = await shotsLayer(set, adapters);
  if (!data) return { status: "gap", reason: "no video has staging labels (labels-needed.md)" };
  // --only shots learns no story this run: the skeleton keeps the kit's own story.json.
  const story = layers.story?.data ?? options.previous?.story ?? null;
  return { data, files: { "template/storyboard-skeleton.json": storySkeleton(story, data, layers.script ?? null) }, notes: data.notes, unreliable: data.unreliable };
}

/** The shots layer of a set: each labelled video's staging, rolled up. */
export async function shotsLayer(set, adapters = {}) {
  const per = [], notes = [];
  let fromPixels = 0;
  for (const video of set?.videos ?? []) {
    if (!video.breakdown || !video.transcript) continue;
    const where = (file) => path.resolve(set.dir ?? ".", file);
    const doc = await readJson(where(video.breakdown));
    const transcript = await readJson(where(video.transcript));
    const clauses = clausesOf(normalizeRecordingTranscript(transcript));
    const staging = doc?.analysis?.staging;
    if (stagingProblems(staging, clauses).length) { notes.push(`${video.id}: no usable staging labels (see labels-needed.md)`); continue; }
    const duration = Number(doc.measured?.duration_seconds ?? transcript.duration_seconds ?? clauses.at(-1)?.end);
    let readings = staging.map((entry, i) => ({ ...entry, start: clauses[i].start, end: clauses[i].end }));
    // One frame a clause cannot tell a hard cut from a whip or a travel: the pixels between the two clause middles can.
    const file = video.path ? where(video.path) : null;
    if (file && existsSync(file)) {
      try { readings = withCuts(readings, clauses, await (adapters.hardCuts ?? hardCuts)(file)); fromPixels += 1; } catch (error) { notes.push(`${video.id}: transitions from the labels, the cut pass failed (${String(error.message).split("\n")[0]})`); }
    }
    per.push({ id: video.id, ...measureStaging(readings, duration), cameras: readings.map((r) => r.camera), transitions: readings.map((r) => r.transition), clause_seconds: clauses.map((c) => round(c.end - c.start)) });
  }
  const of = set?.videos?.length ?? 0, n = per.length;
  if (!n) return null;
  const tally = (values) => Object.entries(values.reduce((counts, value) => ({ ...counts, [value]: (counts[value] ?? 0) + 1 }), {})).map(([value, count]) => ({ value, count, share: round(count / values.length) })).sort((a, b) => b.count - a.count);
  const grammar = grammarOf(per.map((entry) => entry.sequence));
  const unreliable = n / Math.max(of, 1) < HABIT_SHARE ? ["shots.staging"] : [];
  if (unreliable.length) notes.push(`staging labelled for ${n} of ${of} videos: under ${HABIT_SHARE * 100}%, so nothing is checked`);
  return {
    schema: SHOTS_LAYER_SCHEMA,
    videos: of, labelled: n,
    ranges: Object.fromEntries(["ideas_per_minute", "literalness", "locations", "longest_hold_seconds"].map((key) => [key, ranges(per.map((entry) => entry[key]))]).concat([["clause_seconds", ranges(per.flatMap((entry) => entry.clause_seconds))]])),
    grammar,
    cameras: tally(per.flatMap((entry) => entry.cameras)),
    transitions: tally(per.flatMap((entry) => entry.transitions)),
    transitions_from: fromPixels === n ? "pixels" : fromPixels ? `pixels for ${fromPixels} of ${n}, labels for the rest` : "labels",
    unreliable, notes,
    per_video: per.map(({ cameras, transitions, clause_seconds, ...entry }) => entry)
  };
}

// ---------------------------------------------------------------------------
// The plan: a resolved storyboard read clause by clause

const STOP = new Set(("that this with from what when then they them their there were been have just your about into than also only some more most every much very like does here it's that's " +
  "because really never always still even again after before over down back would could should might must will shall make made makes know knew think thought thing things time times " +
  "something everything nothing anything someone everyone people know being doing done goes going went come came comes takes took take give gave gets got said says tell told " +
  "where which while until each other another first last next same such these those what's there's isn't wasn't doesn't didn't can't won't don't you're they're we're he's she's").split(" "));
const stem = (word) => word.toLowerCase().replace(/[^a-z]/g, "").replace(/(?:ies)$/, "y").replace(/(?:ing|ed|es|s)$/, "");
const contentWords = (text) => [...new Set((String(text).toLowerCase().match(/[a-z][a-z'-]{3,}/g) ?? []).filter((word) => !STOP.has(word)))];
const shown = (word, tokens) => { const s = stem(word); return s.length >= 3 && [...tokens].some((t) => t === s || (Math.min(t.length, s.length) >= 5 && (t.startsWith(s) || s.startsWith(t)))); };

// The keys of a scene's params that hold spoken or caption words, not what is drawn.
const NOT_SHOWN = new Set(["says", "words", "captions", "narration"]);
function sceneTokens(scene) {
  const tokens = new Set([scene.id, scene.module].flatMap((value) => String(value ?? "").split(/[^a-z]+/i)).map(stem).filter((t) => t.length >= 3));
  const walk = (value, depth) => {
    if (depth > 6 || value === null || value === undefined) return;
    if (typeof value === "string") { if (!/^#[0-9a-f]{3,8}$/i.test(value)) for (const part of value.split(/[^a-z]+/i)) { const t = stem(part); if (t.length >= 3) tokens.add(t); } }
    else if (Array.isArray(value)) value.forEach((item) => walk(item, depth + 1));
    else if (typeof value === "object") for (const [key, item] of Object.entries(value)) if (!NOT_SHOWN.has(key)) walk(item, depth + 1);
  };
  walk(scene.params, 0);
  return tokens;
}
// The place a scene draws: its set, world or location param, else its module. A toon-world set is
// {place, spots}: the place is its kind and the spot the camera is at (a key's spot, or the spot of whom it frames).
function placeOf(scene, key = null) {
  const p = scene.params ?? {};
  const named = (value) => (value && typeof value === "object" ? value.place ?? value.kind ?? null : value);
  const base = String(named(p.set) ?? named(p.place) ?? p.location ?? named(p.world) ?? scene.module ?? scene.id);
  if (!p.set || typeof p.set !== "object" || !key) return base;
  const spot = key.spot ?? (Array.isArray(p.cast) ? p.cast : []).concat(Array.isArray(p.props) ? p.props : []).find((entry) => entry?.id === key.on)?.spot;
  return spot === undefined ? base : `${base}#${spot}`;
}
const cameraKeys = (scene) => (Array.isArray(scene.params?.camera) ? scene.params.camera : []).filter((key) => Number.isFinite(Number(key?.at))).sort((a, b) => a.at - b.at);
const DISTANCE = { close: 0, mid: 1, wide: 2, reveal: 3 };
// A key's framing: its distance, else the module default (a spot: wide; both: mid; one subject: close).
const framingOf = (key) => key.distance ?? (key.spot !== undefined ? "wide" : key.on === "both" || key.on === undefined ? "mid" : "close");
const subjectOf = (key) => (key.spot !== undefined ? `spot${key.spot}` : key.on ?? "both");
// Timed cues (an object with a numeric `at` in a list other than the camera's): a pose, a walk, an expression.
function cuesOf(scene) {
  const out = [];
  const walk = (value, key, depth) => {
    if (depth > 6 || !value || typeof value !== "object") return;
    if (Array.isArray(value)) { for (const item of value) { if (key !== "camera" && item && typeof item === "object" && Number.isFinite(Number(item.at))) out.push(Number(item.at)); walk(item, key, depth + 1); } return; }
    for (const [k, item] of Object.entries(value)) if (!NOT_SHOWN.has(k)) walk(item, k, depth + 1);
  };
  walk(scene.params, null, 0);
  return out;
}

/**
 * A resolved story read clause by clause, as the set's breakdowns are: what is
 * on screen at each clause's mid-time (its scenes' places, names, framing),
 * whether it stages a new idea, and which content words it shows.
 */
export function planStaging(story, words) {
  const scenes = (story?.scenes ?? []).filter((scene) => Number.isFinite(Number(scene.start)) && Number(scene.end) > Number(scene.start));
  const clauses = clausesOf(words);
  const text = (clause) => words.filter((w) => Number(w.start) >= clause.start - 1e-6 && Number(w.start) <= clause.end + 1e-6).map(wordOf).join(" ");
  let previous = null;
  const readings = clauses.map((clause) => {
    const on = scenes.filter((scene) => clause.mid >= scene.start && clause.mid < scene.end);
    const tokens = new Set(on.flatMap((scene) => [...sceneTokens(scene)]));
    // The camera: the main scene's last key landed by the clause's middle.
    const main = on.at(-1);
    const keys = main ? cameraKeys(main) : [];
    const landed = keys.filter((key) => main.start + Number(key.at) <= clause.mid);
    const key = landed.at(-1) ?? null, before = landed.at(-2) ?? null;
    const framing = key ? framingOf(key) : null;
    const movedHere = key && main.start + Number(key.at) >= clause.start - 0.4;
    let camera = "hold";
    if (movedHere && before) {
      const from = DISTANCE[framingOf(before)], to = DISTANCE[framing];
      // A move to another spot of the world is a travel, whatever its framing.
      const elsewhere = placeOf(main, key) !== placeOf(main, before);
      camera = elsewhere ? "travel" : to > from ? "pull-out" : to < from ? "push-in" : subjectOf(key) !== subjectOf(before) ? "travel" : "hold";
    }
    const acted = on.some((scene) => cuesOf(scene).some((at) => scene.start + at >= clause.start - 0.2 && scene.start + at <= clause.end));
    const said = contentWords(text(clause));
    const unseen = said.filter((word) => !shown(word, tokens));
    // A new main scene is a cut, or a dissolve when it says so.
    const transition = previous && main !== previous ? (/dissolve|fade/.test(String(main?.transition?.kind ?? main?.transition ?? "")) ? "dissolve" : "cut") : "continuous";
    previous = main;
    return { transition, start: clause.start, end: clause.end, text: text(clause), place: on.map((scene) => placeOf(scene, scene === main ? key : null)).join(" + ") || "nothing", framing: framing ? `${framing}:${subjectOf(key)}` : null, camera, shows: [...tokens].sort(), action: acted ? `cue@${clause.start}` : "", literal: !said.length || unseen.length < said.length, unseen, new_place: false };
  });
  const duration = Number(story?.resolved?.duration ?? story?.format?.duration ?? clauses.at(-1)?.end ?? 0);
  const measured = measureStaging(readings.map((r) => ({ ...r, framing: r.framing ?? r.place })), duration);
  // The grammar names framing without its subject.
  measured.sequence = measured.sequence.map((token) => token.split(":")[0]).filter((token, i, all) => token !== all[i - 1]);
  return { readings, ...measured };
}

/** The longest run of clauses that stage nothing new on one place and framing, as the lines it holds. */
function longestHold(readings) {
  let best = { seconds: 0, from: 0, to: 0 }, from = 0;
  readings.forEach((r, i) => {
    const last = readings[i - 1];
    const same = last && r.place === last.place && r.framing === last.framing && r.camera === "hold" && !r.action && r.shows.join() === last.shows.join();
    if (!same) from = i;
    const seconds = r.end - readings[from].start;
    if (seconds > best.seconds) best = { seconds: round(seconds, 1), from, to: i };
  });
  return best;
}

const line = (r) => `${round(r.start, 1)} s "${r.text}"`;

/**
 * The plan check against a kit's shots.json, in style adherence's shape
 * ({check, severity, ok, expected, measured, detail}): staged ideas per minute
 * at least the kit's p10 (error), literalness within LITERAL_SLACK of the
 * kit's p10 (error, naming the lines whose named things are not on screen),
 * no hold on one place and framing longer than the kit's longest (p90, error,
 * naming its lines), and the kit's commonest camera pattern somewhere in the
 * plan (warning). Nothing without a kit or narration.
 */
export function stagingChecks({ story, words = [], shots = null }) {
  if (!shots?.ranges || !story || (shots.unreliable ?? []).length) return [];
  const list = words.map((w) => ({ word: wordOf(w), start: Number(w.start), end: Number(w.end ?? w.start) })).filter((w) => Number.isFinite(w.start) && w.word);
  if (!list.length) return [];
  const plan = planStaging(story, list);
  const checks = [];
  const add = (check, severity, ok, expected, measured, detail) => checks.push({ check, severity, ok, expected, measured, detail });
  const r = shots.ranges;
  if (Number.isFinite(r.ideas_per_minute?.p10)) {
    const ok = plan.ideas_per_minute >= r.ideas_per_minute.p10 - 1e-9;
    add("staged ideas per minute", "error", ok, `≥ ${r.ideas_per_minute.p10} (kit ${r.ideas_per_minute.p10}–${r.ideas_per_minute.p90})`, plan.ideas_per_minute, ok ? `${plan.ideas_per_minute} new places, things or actions a minute, as the kit's videos stage` : `${plan.ideas_per_minute} new places, things or actions a minute; the kit's videos stage ${r.ideas_per_minute.p10}–${r.ideas_per_minute.p90}: give each clause its own place, prop or action`);
  }
  if (Number.isFinite(r.literalness?.p10)) {
    const floor = round(Math.max(0, r.literalness.p10 - LITERAL_SLACK)), missed = plan.readings.filter((x) => !x.literal);
    const ok = plan.literalness >= floor;
    add("literalness", "error", ok, `≥ ${floor} (kit p10 ${r.literalness.p10})`, plan.literalness, ok ? `${Math.round(plan.literalness * 100)}% of clauses show a thing they name` : `${Math.round(plan.literalness * 100)}% of clauses show a thing they name; the kit's show ${Math.round(r.literalness.p10 * 100)}% or more. Not on screen: ${missed.slice(0, 5).map((x) => `${line(x)} (${x.unseen.join(", ")})`).join("; ")}`);
  }
  if (Number.isFinite(r.longest_hold_seconds?.p90)) {
    const hold = longestHold(plan.readings), limit = Math.ceil(r.longest_hold_seconds.p90);
    const ok = hold.seconds <= limit;
    add("longest hold", "error", ok, `≤ ${limit} s`, hold.seconds, ok ? `no place and framing is held more than ${hold.seconds} s without a new idea` : `${hold.seconds} s on one place and framing with nothing new; the kit's videos hold at most ${limit} s. Lines held: ${plan.readings.slice(hold.from, hold.to + 1).map(line).join("; ")}`);
  }
  const habit = (shots.grammar ?? []).find((entry) => entry.videos / Math.max(entry.of, 1) >= HABIT_SHARE);
  if (habit) {
    const want = habit.pattern.join(" → ");
    const ok = plan.sequence.some((_, i) => plan.sequence.slice(i, i + 3).join(" → ") === want);
    add("camera grammar", "warning", ok, want, plan.sequence.join(" → "), ok ? `the plan moves ${want}, as ${habit.videos} of ${habit.of} of the kit's videos do` : `${habit.videos} of ${habit.of} of the kit's videos move ${want}; the plan never does`);
  }
  return checks;
}

/** A kit's shots.json beside a style resolved from its template/ folder, else null. */
export async function kitShots(styleDir) {
  if (!styleDir || path.basename(styleDir) !== "template") return null;
  const file = path.join(path.dirname(styleDir), "shots.json");
  return existsSync(file) ? readJson(file) : null;
}
