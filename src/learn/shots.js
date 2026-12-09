// Shot measures of a learned style (docs/LEARNED_STYLES_RFC.md §4.3, §9):
// the mix of shot types, the longest run of one type, where cuts fall
// against the phrases they illustrate, and the checks a kit's ranges apply
// to a planned story.
//
//   measureShotTypes(file, {cuts, duration}) → [{start, end, type, features}]: a video's shots typed from pixels
//   shotTypeOf(features, {last, seconds})    → a type, or null when the pixels cannot tell
//   plannedShotTypes(resolved)               → [{id, module, start, end, type}]: our own story's shots, typed from its modules
//   shotMix(types) / longestRun(types)       → shares per type / the longest run of one type
//   leadIns(cuts, phrases)                   → how far each cut comes before the phrase it illustrates (s)
//   scoreShotTypes(planned, measured)        → the classifier against a plan: per type {n, right, accuracy}
//   shotChecks({story, words, targets})      → style-check entries from a kit's look.json
//
// Types: wide, medium, close (by how much of the frame the subject fills),
// title (one to three lines of large type), data (a card, chart, UI or
// diagram: four or more lines of text), freeze (a picture that does not
// change), end (a title or data card as the last shot). Over-the-shoulder,
// insert, 3D orbit and diagram-apart-from-data have no measure: they stay
// unreliable (UNMEASURED_SHOT_TYPES) and are never learned or checked.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { percentiles } from "@launchclip/core/profiles.mjs";
import { resolveModule } from "@launchclip/core/modules.mjs";
import { tellsGate } from "../direction_guardrails.js";
import { bandRows, frameArgs } from "../frame_read.js";
import { streamRawFrames } from "../render_look_analysis.js";
import { detectCaptions, textLines } from "../style_reference.js";
import { phraseStarts } from "./script.js";

export const SHOT_TYPES = Object.freeze(["wide", "medium", "close", "title", "data", "freeze", "end"]);
export const MIN_TYPED_SHARE = 0.6;
export const UNMEASURED_SHOT_TYPES = Object.freeze(["over-shoulder", "insert", "orbit", "diagram"]);
export const SHOTS = Object.freeze({
  fps: 10, width: 360,
  // A subject pixel differs from the background colour by more than `ink` levels; the border is flat when `flat` of it is the background.
  ink: 24, flat: 0.75, empty: 0.002,
  // Shot size by the subject's extent (the larger of its height and width share): close from `close`, medium from `medium`, else wide.
  close: 0.7, medium: 0.35,
  // Text: a title has 1–3 lines with one at least `tall` of the frame height; data has `lines` or more.
  tall: 0.03, lines: 4,
  // A freeze: at most `still` of the pixels move more than `step` levels between sampled frames, in a shot of at least `freeze` s.
  step: 12, still: 0.0005, freeze: 0.5,
  // A cut illustrates the phrase whose start is nearest to it within `window` s.
  window: 1
});

const round = (value, places = 3) => Math.round(value * 10 ** places) / 10 ** places;
const luma = (d, o) => 0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2];

// ---------------------------------------------------------------------------
// One shot's pixels

/**
 * Features of a shot from 1–3 rgb24 frames sampled across it: text lines
 * (outside the caption band rows), the tallest line, the subject's extent on
 * a flat background (null when the background is not flat), the subject's
 * area share, and the mean change between the frames.
 */
export function shotFeatures(frames, { band = null } = {}) {
  const per = frames.map((frame) => {
    const { width, height, data } = frame;
    const lines = textLines(frame).filter((line) => !band || line.y1 < band[0] || line.y0 > band[1]);
    // Background: the median colour of the border; flat when most of the border is within `ink` of it.
    const border = [];
    for (let x = 0; x < width; x += 2) border.push((0 * width + x) * 3, ((height - 1) * width + x) * 3);
    for (let y = 0; y < height; y += 2) border.push((y * width) * 3, (y * width + width - 1) * 3);
    const bg = [0, 1, 2].map((c) => border.map((o) => data[o + c]).sort((a, b) => a - b)[border.length >> 1]);
    const off = (o) => Math.max(Math.abs(data[o] - bg[0]), Math.abs(data[o + 1] - bg[1]), Math.abs(data[o + 2] - bg[2])) > SHOTS.ink;
    const flat = border.filter((o) => !off(o)).length / border.length >= SHOTS.flat;
    let subject = null, area = null;
    if (flat) {
      const skip = (y) => (band && y >= band[0] && y <= band[1]) || lines.some((line) => y >= line.y0 - 2 && y <= line.y1 + 2);
      const rows = new Uint32Array(height), cols = new Uint32Array(width);
      let count = 0, used = 0;
      for (let y = 0; y < height; y += 1) {
        if (skip(y)) continue;
        used += 1;
        for (let x = 0; x < width; x += 1) if (off((y * width + x) * 3)) { rows[y] += 1; cols[x] += 1; count += 1; }
      }
      area = used ? count / (used * width) : 0;
      const span = (counts, min) => { let a = -1, b = -1; counts.forEach((n, i) => { if (n >= min) { if (a < 0) a = i; b = i; } }); return a < 0 ? 0 : b - a + 1; };
      subject = area < SHOTS.empty ? 0 : Math.min(1, Math.max(span(rows, Math.max(2, width * 0.01)) / Math.max(1, used), span(cols, Math.max(2, used * 0.01)) / width));
    }
    return { lines: lines.length, tall: Math.max(0, ...lines.map((line) => (line.y1 - line.y0 + 1) / height)), subject, area };
  });
  // Change: the largest share of pixels whose luma moves more than `step` levels between sampled frames (grain and codec noise stay under it).
  let change = null;
  for (let i = 1; i < frames.length; i += 1) {
    const a = frames[i - 1].data, b = frames[i].data;
    if (a.length !== b.length) continue;
    let moved = 0;
    for (let o = 0; o < a.length; o += 3) if (Math.abs(luma(a, o) - luma(b, o)) > SHOTS.step) moved += 1;
    change = Math.max(change ?? 0, moved / (a.length / 3));
  }
  const mid = per[per.length >> 1] ?? { lines: 0, tall: 0, subject: null, area: null };
  return { lines: mid.lines, tall: round(mid.tall, 4), subject: mid.subject === null ? null : round(mid.subject, 3), area: mid.area === null ? null : round(mid.area, 4), change: change === null ? null : round(change, 5) };
}

/** A shot's type from its features, or null when the pixels cannot tell (a set or footage behind the subject). */
export function shotTypeOf(f, { last = false, seconds = Infinity } = {}) {
  let type = null;
  if (f.lines >= SHOTS.lines) type = "data";
  else if (f.lines >= 1 && f.tall >= SHOTS.tall) type = "title";
  else if (f.change !== null && f.change <= SHOTS.still && seconds >= SHOTS.freeze) type = "freeze";
  else if (f.subject !== null && f.subject > 0) type = f.subject >= SHOTS.close ? "close" : f.subject >= SHOTS.medium ? "medium" : "wide";
  return last && (type === "title" || type === "data") ? "end" : type;
}

/**
 * A video's shots typed from its pixels. cuts: the cut times (s); duration:
 * the video's length. Frames are read once at SHOTS.fps, SHOTS.width wide;
 * each shot keeps three (one when shorter than 0.3 s), and the caption band
 * (detectCaptions over up to 40 frames) is left out of the text and subject.
 * adapters: {frames(file, {fps, width}, onFrame(frame, t))}.
 */
export async function measureShotTypes(file, { cuts = [], duration, width: sourceWidth = 1080, height: sourceHeight = 1920 } = {}, adapters = {}) {
  const width = SHOTS.width, height = Math.max(2, Math.round(width * sourceHeight / sourceWidth / 2) * 2);
  const edges = [0, ...cuts.filter((t) => t > 0 && t < duration).sort((a, b) => a - b), duration];
  const shots = edges.slice(1).map((end, i) => ({ start: edges[i], end })).filter((s) => s.end - s.start > 1 / SHOTS.fps);
  const wanted = new Map();
  shots.forEach((s, i) => {
    const length = s.end - s.start;
    for (const share of length < 0.3 ? [0.5] : [0.25, 0.5, 0.75]) wanted.set(Math.round((s.start + share * length) * SHOTS.fps), i);
  });
  const kept = shots.map(() => []), sample = [];
  const every = Math.max(1, Math.ceil(duration * SHOTS.fps / 40));
  let n = 0;
  const onFrame = (data) => {
    const frame = { width, height, data: Buffer.from(data) };
    if (wanted.has(n)) kept[wanted.get(n)].push(frame);
    if (n % every === 0) sample.push(frame);
    n += 1;
  };
  if (adapters.frames) await adapters.frames(file, { fps: SHOTS.fps, width, height }, onFrame);
  else await streamRawFrames("ffmpeg", frameArgs(file, { fps: SHOTS.fps, width, height }), width * height * 3, onFrame);
  const captions = sample.length ? detectCaptions(sample) : null;
  const band = bandRows(captions?.position ? captions : null, height, 2);
  return shots.map((s, i) => {
    const features = shotFeatures(kept[i].length ? kept[i] : [sample.at(-1)].filter(Boolean), { band });
    return { start: round(s.start), end: round(s.end), type: shotTypeOf(features, { last: i === shots.length - 1, seconds: s.end - s.start }), features };
  });
}

// ---------------------------------------------------------------------------
// Our own story's shots: the modules say what each shot is

const PLANNED = [
  ["end", /^(end-card|cta|subscribe-cta|logo-sting|brand-lockup)$/],
  ["title", /^(hook-title|kinetic-words|motion-title|glass-word|bar-word|edge-type|column-word|particle-text|section-card|concept-card|quote-card|excerpt|equation-lockup|title-decompose|masthead|emphasis-caption|date-card|landscape-card)$/],
  ["data", /chart|graph|bars|plot|metric|stat|count-up|odometer|leaderboard|table|gauge|funnel|waterfall|sankey|heatmap|ticker|percent|progress|sparkline|ui-scene|app-stage|phone-stage|terminal|code|diff|social|commit|repo-pr|checklist|item-list|timeline|month-grid|calendar|tokenizer|flip-clock|countdown|slot-roll|unit-grid|number-line|diagram|flow|process|node-graph|lineage|map-highlight|evidence-chain|equation$/],
  ["orbit", /-3d$|planet|picture-ring|picture-hall|orbit|coin-stack|rack-shelf|device-box|paper-stack|hardware-world|exploded-view|layer-stack/]
];
const FRAMING = Object.freeze({ wide: "wide", medium: "medium", mid: "medium", close: "close" });

/**
 * The shots of a resolved story (the scenes on the base track, in order) with
 * the type their module plans: cards and titles by module, a cast or toon
 * shot by its framing (each shot a toon world's camera lands on is one), the last title or data card an end. null where the
 * module says nothing about the shot (footage, a photo, a drawn world).
 */
export function plannedShotTypes(resolved) {
  const scenes = (resolved?.scenes ?? []).filter((scene) => !(Number(scene.track) > 0) && Number.isFinite(Number(scene.start)) && Number.isFinite(Number(scene.end))).sort((a, b) => a.start - b.start);
  const shots = scenes.flatMap((scene) => {
    const start = Number(scene.start), end = Number(scene.end);
    // A toon world's camera lands on shot after shot without a cut: each is a shot of its own, framed by its distance.
    const keys = scene.module === "toon-world" && Array.isArray(scene.params?.camera) ? scene.params.camera.filter((key) => Number.isFinite(Number(key?.at)) && Number(key.at) < end - start).sort((a, b) => a.at - b.at) : [];
    if (keys.length > 1) {
      const toon = (key) => FRAMING[key.distance ?? (key.on && key.on !== "both" ? "close" : "mid")] ?? null;
      return keys.map((key, i) => ({ id: `${scene.id}#${i + 1}`, module: scene.module, start: start + Math.max(0, Number(key.at)), end: i + 1 < keys.length ? start + Number(keys[i + 1].at) : end, type: toon(key) }));
    }
    let type = PLANNED.find(([, test]) => test.test(scene.module))?.[0] ?? null;
    if (["cast-scene", "character-cameo", "toon-world"].includes(scene.module)) {
      let model = null;
      try { model = resolveModule(scene, resolved); } catch { model = null; }
      const camera = Array.isArray(scene.params?.camera) ? scene.params.camera[0] : null;
      type = FRAMING[model?.content?.shot?.name ?? scene.params?.shot ?? camera?.distance ?? (scene.module === "toon-world" ? (camera?.on && camera.on !== "both" ? "close" : "mid") : null)] ?? null;
    }
    return [{ id: scene.id, module: scene.module, start, end, type }];
  });
  const last = shots.at(-1);
  if (last && (last.type === "title" || last.type === "data")) last.type = "end";
  return shots;
}

// ---------------------------------------------------------------------------
// Measures over a video's shots

/** Share of each type among the typed shots (null types left out). */
export function shotMix(types) {
  const typed = types.filter(Boolean);
  return Object.fromEntries(SHOT_TYPES.map((type) => [type, typed.length ? round(typed.filter((t) => t === type).length / typed.length) : null]));
}

/** The longest run of consecutive shots of one type; an untyped shot breaks a run. */
export function longestRun(types) {
  let best = 0, run = 0;
  types.forEach((type, i) => { run = type && type === types[i - 1] ? run + 1 : type ? 1 : 0; best = Math.max(best, run); });
  return best;
}

/** For each cut, how far before the nearest phrase start (within SHOTS.window) it falls, in s; positive when the cut leads. */
export function leadIns(cuts, phrases, window = SHOTS.window) {
  return cuts.flatMap((cut) => {
    const near = phrases.filter((p) => Math.abs(p - cut) <= window).sort((a, b) => Math.abs(a - cut) - Math.abs(b - cut))[0];
    return near === undefined ? [] : [round(near - cut)];
  });
}

/** The classifier against a plan: each planned shot with a type, against the measured shot over its middle. → {types: {type: {n, right, accuracy}}, untyped} */
export function scoreShotTypes(planned, measured) {
  const types = {};
  let untyped = 0;
  for (const shot of planned.filter((s) => s.type)) {
    const middle = (shot.start + shot.end) / 2;
    const got = measured.find((m) => middle >= m.start && middle < m.end)?.type ?? null;
    const entry = types[shot.type] ??= { n: 0, right: 0, unknown: 0, accuracy: null };
    entry.n += 1;
    if (got === shot.type) entry.right += 1;
    if (got === null) { entry.unknown += 1; untyped += 1; }
  }
  for (const entry of Object.values(types)) entry.accuracy = round(entry.right / entry.n, 2);
  return { types, untyped };
}

// ---------------------------------------------------------------------------
// The motion layer's shot section, from per-video records

/**
 * Ranges for the shot section: shot_mix.<type> (share per video),
 * longest_run (per video) over the reliable types, and the types left out as
 * unreliable. records: [{shots: {types}}]; reliable(type) says whether a
 * type's calibration passed.
 */
export function shotRanges(records, reliable) {
  const unreliable = [...SHOT_TYPES.filter((type) => !reliable(type)), ...UNMEASURED_SHOT_TYPES].map((type) => `shot_mix.${type}`);
  // A video with no typed shot says nothing about runs or the mix.
  const typed = records.filter((r) => r.shots?.types?.length).map((r) => r.shots.types.map((t) => (t && reliable(t) ? t : null)));
  // Sizes read only on flat backgrounds: on drawn or moving sets most shots stay untyped, and a mix of the few typed ones would mislead.
  const raw = records.filter((r) => r.shots?.types?.length).flatMap((r) => r.shots.types);
  const coverage = raw.length ? raw.filter(Boolean).length / raw.length : null;
  if (coverage !== null && coverage < MIN_TYPED_SHARE) {
    return { ranges: {}, unreliable: [...new Set([...SHOT_TYPES, ...UNMEASURED_SHOT_TYPES].map((type) => `shot_mix.${type}`)), "longest_run"], notes: [`shot types: only ${Math.round(coverage * 100)}% of shots typed from pixels (under ${MIN_TYPED_SHARE * 100}%), so the mix is not learned`] };
  }
  const ranges = {};
  const range = (values) => { const clean = values.filter(Number.isFinite); return clean.length ? { ...percentiles(clean), n: clean.length } : null; };
  for (const type of SHOT_TYPES.filter(reliable)) {
    const r = range(typed.map((types) => shotMix(types)[type]));
    if (r) ranges[`shot_mix.${type}`] = r;
  }
  if (SHOT_TYPES.some(reliable)) { const r = range(typed.filter((types) => types.some(Boolean)).map(longestRun)); if (r) ranges.longest_run = r; }
  else unreliable.push("longest_run");
  const share = typed.length ? round(typed.flat().filter(Boolean).length / Math.max(1, typed.flat().length), 2) : null;
  return { ranges, unreliable, notes: share === null ? [] : [`shot types: ${Math.round(share * 100)}% of shots typed from pixels (sizes only on a flat background; over-shoulder, insert, orbit and diagram are not measured)`] };
}

/** The set's shot lead-in range from the motion records' cuts and the script layer's phrase starts, matched by video id. */
export function leadInRange(records, scriptVideos = []) {
  const phrases = new Map(scriptVideos.map((v) => [v.id, v.phrase_starts ?? []]));
  const leads = records.flatMap((r) => {
    if (!phrases.has(r.id)) return [];
    const cuts = [];
    let at = 0;
    for (const length of (r.cuts?.shots ?? []).slice(0, -1)) cuts.push(at += length);
    return leadIns(cuts, phrases.get(r.id));
  });
  return leads.length ? { ...percentiles(leads), n: leads.length } : null;
}

// ---------------------------------------------------------------------------
// Checks: a planned story against a kit

/** A kit's look.json beside a style resolved from its template/ folder, else null. */
export async function kitTargets(styleDir) {
  if (!styleDir || path.basename(styleDir) !== "template") return null;
  const file = path.join(path.dirname(styleDir), "look.json");
  return existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : null;
}

/**
 * The shot checks a kit's ranges apply to a resolved story, in style
 * adherence's shape ({check, severity, ok, expected, measured, detail}): the
 * planned shot mix within each type's p10–p90 (warning), no run of one type
 * longer than the kit's p90 (error), the median lead-in within the kit's
 * p10–p90 (warning), and, when the kit has the rule numbers.on_screen, every
 * spoken figure on screen (error). Nothing without a kit.
 */
export function shotChecks({ story, words = [], targets = null }) {
  const motion = targets?.motion;
  if (!motion || !story) return [];
  const checks = [];
  const add = (check, severity, ok, expected, measured, detail) => checks.push({ check, severity, ok, expected, measured, detail });
  const r = motion.ranges ?? {}, off = new Set(motion.unreliable ?? []);
  const planned = plannedShotTypes(story);
  const types = planned.map((s) => s.type);
  const mix = shotMix(types);
  if (types.some(Boolean)) {
    for (const type of SHOT_TYPES) {
      const range = r[`shot_mix.${type}`];
      if (!range || off.has(`shot_mix.${type}`)) continue;
      const share = mix[type] ?? 0;
      const ok = share >= range.p10 - 1e-9 && share <= range.p90 + 1e-9;
      add(`shot mix: ${type}`, "warning", ok, `${range.p10}–${range.p90}`, share, ok ? `${Math.round(share * 100)}% of the planned shots are ${type}, inside the kit's range` : `${Math.round(share * 100)}% of the planned shots are ${type}; the kit's videos run ${Math.round(range.p10 * 100)}–${Math.round(range.p90 * 100)}%`);
    }
  }
  if (r.longest_run && !off.has("longest_run")) {
    const run = longestRun(types), limit = Math.ceil(r.longest_run.p90);
    add("shot run", "error", run <= limit, `≤ ${limit}`, run, run <= limit ? `no more than ${run} shots of one type in a row` : `${run} shots of one type in a row; the kit's videos hold at most ${limit}: change the framing or the kind of shot`);
  }
  const leadRange = r.shot_lead;
  if (leadRange && !off.has("shot_lead") && words.length) {
    const list = words.map((w) => ({ word: String(w.word ?? w.text ?? ""), start: Number(w.start), end: Number(w.end ?? w.start) })).filter((w) => Number.isFinite(w.start));
    const leads = leadIns(planned.slice(1).map((s) => s.start), phraseStarts(list));
    const median = leads.length ? percentiles(leads).p50 : null;
    if (median !== null) {
      const ok = median >= leadRange.p10 - 0.05 && median <= leadRange.p90 + 0.05;
      add("shot lead-in", "warning", ok, `${leadRange.p10}–${leadRange.p90} s`, round(median), ok ? `cuts come ${round(median)} s before their phrases, as the kit's do` : `cuts come ${round(median)} s before their phrases (median); the kit's cut ${leadRange.p10}–${leadRange.p90} s ahead (negative: after the phrase starts)`);
    }
  }
  if ((motion.rules ?? []).some((rule) => rule.id === "numbers.on_screen")) {
    const unseen = tellsGate(story, { words }).findings.filter((f) => f.rule === "number-unseen");
    add("numbers on screen", "error", unseen.length === 0, "every spoken figure on screen", unseen.length, unseen.length ? unseen.map((f) => f.detail.split(";")[0]).slice(0, 3).join("; ") : "every figure the narrator says is shown");
  }
  return checks;
}

// The shots layer (shots.json): clause-by-clause staging, in src/learn/staging.js.
export { learnShots } from "./staging.js";
