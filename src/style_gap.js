// launchclip style gap <project> --against <kit> (docs/LEARNED_STYLES_RFC.md §8,
// phase 8): how far a project sits from a learned kit, area by area, and the
// rounds that close it.
//
// The project is measured with the code that learned the kit (src/learn/: the
// script, look, motion and sound layers run on our one video), and each
// measure is set against the kit's p10–p90 range. --from-plan measures the
// plan's live page (src/feedback.js) with no render; what only a render shows
// (LIVE_PAGE_TRUST: audio, the finish pass) is listed as needing one, never
// guessed. Writes <out>/gap.json (launchclip.style-gap.v1), summary.md,
// brief.md (the fixes that need judgement, by owner) and sheet.html (our
// frames with the measures over them; no reference frame is ever written).
//
// A round reads the last gap.json, applies the fixes the owner map makes
// mechanical (storyboard fields an area owns), re-plans, measures again and
// keeps the change only when the gap shrinks (an area it left worse has its
// own fixes taken back); it is undone otherwise. Every round is recorded in
// gap.json and the kit's fixes.md. Rounds stop when every area is in range
// (IN_SHARE of its measures), when a round makes no progress or has nothing
// mechanical left, or after MAX_ROUNDS. `finish` (and so `make --style <kit>`)
// runs them from the plan before its one delivery render (finishWithGap).
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { storyStyleRequest } from "@launchclip/core/style.mjs";
import { contactSheet, LIVE_PAGE_TRUST, measureFeedback } from "./feedback.js";
import { kitDir } from "./format_card.js";
import { rangeMeasure, learnLook } from "./learn/look.js";
import { learnMotionFromRecords, measureMotion, MOTION_MEASURES } from "./learn/motion.js";
import { stopOnGaps } from "./learn/index.js";
import { learnScript } from "./learn/script.js";
import { learnSfx, readKitSfx } from "./learn/sfx.js";
import { learnSound, soundMeasureOf } from "./learn/sound.js";
import { analyzeRenderMotion } from "./render_motion_analysis.js";
import { projectRender } from "./style_commands.js";
import { kitStandIns } from "./kit_modules.js";

export const GAP_SCHEMA = "launchclip.style-gap.v1";
export const MAX_ROUNDS = 4;
export const GAP_DIR = "qa/style-gap";
// A measure this far outside its range (in spans) still counts as in: the measures' own noise.
export const TOLERANCE = 0.05;
// An area is in range when this share of its measures is. A kit's p10–p90 from 5 videos leaves its own
// extremes out: three of the fixture kit's own planned stories read 70%, 79% and 86% of their motion measures in.
// shortcut: one share for every n; when kits keep per-video values, set it from the kit's own leave-one-out shares.
export const IN_SHARE = 0.7;
// A range from fewer samples than this is no range.
const MIN_SAMPLES = 3;
// RFC §8 order: materials and light first, the grade last; the words are the script owner's.
export const AREA_ORDER = Object.freeze(["look", "motion", "sound", "script"]);

/**
 * Each area: its owner, the contracts it reads, and the storyboard fields it
 * sets (a story's own value beats the kit's pack, so removing it lets the kit's
 * apply). Fields hold levels and settings only, never a brand's name or a
 * supplied track. `hint` is the judgement brief's starting point.
 */
export const OWNERS = Object.freeze({
  look: { owner: "look", reads: ["style", "brand.colors", "background", "finish", "grade", "light", "medium"], fields: ["brand.colors", "background", "finish", "grade", "look", "light", "medium"], hint: "backgrounds, module colours and light toward the kit's palette" },
  // The story's camera (its world, its moves) is content, not the kit's: only the grammar and ambient are.
  motion: { owner: "camera", reads: ["style", "motion.grammar", "camera.mode", "ambient", "scenes[].in", "scene lengths"], fields: ["motion", "ambient"], hint: "camera moves, transitions and scene lengths (scene lengths follow the narration: split or merge scenes)" },
  sound: { owner: "sound", reads: ["style", "audio.sound", "audio.music.volume", "audio.music.duck", "master"], fields: ["audio.sound", "audio.music.volume", "audio.music.duck"], hint: "the bed's level and ducking, effects; the master is fixed at -14 LUFS" },
  script: { owner: "script", reads: ["audio.narration", "audio.narration.speed", "NARRATION.json", "the kit's card"], fields: [], hint: "the words: length, rate, hook and sentences inside the card's ranges" }
});

const round = (value, digits = 3) => (Number.isFinite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : null);
const readJson = async (file) => (existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : null);
const mean = (list) => (list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : null);

// Paths: "a.b.c" and "scenes[s2].in".
const steps = (field) => field.split(".").flatMap((part) => { const m = /^(\w+)\[([^\]]+)\]$/.exec(part); return m ? [m[1], { id: m[2] }] : [part]; });
const child = (node, step) => (typeof step === "object" ? (Array.isArray(node) ? node.find((entry) => entry?.id === step.id) : undefined) : node?.[step]);
export const getField = (object, field) => steps(field).reduce((node, step) => child(node, step), object);
export function setField(object, field, value) {
  const path_ = steps(field), last = path_.pop();
  let node = object;
  for (const step of path_) {
    let next = child(node, step);
    if (next === undefined || next === null || typeof next !== "object") { if (typeof step === "object") return false; next = node[step] = {}; }
    node = next;
  }
  if (typeof last === "object") return false;
  if (value === undefined) delete node[last]; else node[last] = structuredClone(value);
  return true;
}

// ---------------------------------------------------------------------------
// The kit

/** A kit by name (the project's .launchclip/styles/<id>, yours, then kit/community) or folder. → {id, dir, look, card, pack, sfx} | null */
export async function findKit(request, { project = null, env = process.env } = {}) {
  const value = String(request ?? "").trim();
  if (!value) return null;
  const dirs = value.includes("/") || value.startsWith(".") ? [path.resolve(value)] : [project && path.join(project, ".launchclip", "styles", value), kitDir(value, "look.json", { env })];
  const dir = dirs.find((candidate) => candidate && existsSync(path.join(candidate, "look.json")));
  if (!dir) return null;
  const look = await readJson(path.join(dir, "look.json"));
  return { id: look.id ?? path.basename(dir), dir, look, card: await readJson(path.join(dir, "card.json")), pack: (await readJson(path.join(dir, "template", "style.json"))) ?? {}, sfx: await readKitSfx(dir) };
}

/** Stop a build whose storyboard names a learned kit with a gap the story uses (kit.json); allow: --allow-gap layers. */
export async function stopOnKitGaps(project, { allow = [], warn = (line) => process.stderr.write(`${line}\n`) } = {}) {
  const story = await readJson(path.join(project, "storyboard.json"));
  const name = storyStyleRequest(story ?? {})?.name;
  const kit = name ? await findKit(name, { project }) : null;
  if (kit) await stopOnGaps(kit.dir, { story, allow, warn });
}

/** The kit's ranges per area: the card's (script), look.json's (look over every light class, motion, sound) and sfx.json's (effects, in sound). */
export function kitRanges(kit) {
  return {
    look: kit.look?.look?.classes?.all?.ranges ?? kit.look?.look?.ranges ?? {},
    motion: kit.look?.motion?.ranges ?? {},
    sound: { ...(kit.look?.sound?.ranges ?? {}), ...(kit.sfx?.ranges ?? {}) },
    script: kit.card?.ranges ?? {}
  };
}

/** Whether the kit marked a range's measure unreliable (calibration or the layer itself). */
export function kitUnreliable(kit, area, key) {
  const list = new Set([...(kit.look?.unreliable ?? []), ...(kit.look?.[area]?.unreliable ?? []), ...(kit.sfx?.unreliable ?? [])]);
  const ids = area === "look" ? [rangeMeasure(key)] : area === "motion" ? [key, ...(MOTION_MEASURES[key] ?? [])] : area === "sound" ? [soundMeasureOf(key)] : [];
  return ids.some((id) => id && [...list].some((entry) => id === entry || id.startsWith(`${entry}.`)));
}

// ---------------------------------------------------------------------------
// Comparing

/** One measure against its range → {far (spans outside), score 0–10, in}. */
export function measureDistance(ours, { p10, p50, p90 }) {
  const span = Math.max(p90 - p10, Math.abs(p50 ?? 0) * 0.2, 1e-3);
  const far = (ours < p10 ? p10 - ours : ours > p90 ? ours - p90 : 0) / span;
  return { far: round(far), score: round(10 * Math.max(0, 1 - far / 2), 1), in: far <= TOLERANCE };
}

/**
 * Our measures ({area: {key: value}}) against the kit → the gap (pure).
 * needsRender: {area: reason} for areas the source cannot read.
 */
export function compareGap(ours, kit, { needsRender = {}, round: n = 0, source = "render" } = {}) {
  const all = kitRanges(kit);
  const areas = {};
  for (const area of AREA_ORDER) {
    const measures = {};
    for (const [key, range] of Object.entries(all[area] ?? {})) {
      const entry = { range: [range.p10, range.p90], p50: range.p50 };
      if (!(range.n >= MIN_SAMPLES)) measures[key] = { ...entry, status: "too-few", reason: `the kit's range rests on ${range.n ?? 0} sample${range.n === 1 ? "" : "s"}` };
      else if (kitUnreliable(kit, area, key)) measures[key] = { ...entry, status: "not-checked", reason: "unreliable in the kit (style calibrate)" };
      else if (needsRender[area]) measures[key] = { ...entry, status: "needs-render", reason: needsRender[area] };
      else if (!Number.isFinite(ours?.[area]?.[key])) measures[key] = { ...entry, status: "none", reason: "ours has none of this (no such event)" };
      else {
        const d = measureDistance(ours[area][key], range);
        measures[key] = { ours: round(ours[area][key]), ...entry, far: d.far, score: d.score, status: d.in ? "in" : "out" };
      }
    }
    const checked = Object.values(measures).filter((m) => m.status === "in" || m.status === "out");
    const share = checked.length ? round(checked.filter((m) => m.status === "in").length / checked.length) : null;
    areas[area] = { score: checked.length ? round(mean(checked.map((m) => m.score)), 1) : null, in_share: share, in_range: share === null ? null : share >= IN_SHARE, owner: OWNERS[area].owner, reads: OWNERS[area].reads, measures, fixes: [] };
  }
  const checked = Object.values(areas).flatMap((a) => Object.values(a.measures)).filter((m) => m.status === "in" || m.status === "out");
  const scored = Object.values(areas).filter((a) => a.score !== null);
  return {
    schema: GAP_SCHEMA, kit: kit.id, round: n, source,
    score: scored.length ? round(mean(scored.map((a) => a.score)), 1) : null,
    // The sum of how far every checked measure sits outside its range (spans, each capped at 4): what a round must shrink.
    distance: round(checked.reduce((sum, m) => sum + Math.min(4, m.far), 0)),
    areas,
    needs_render: Object.entries(areas).flatMap(([area, a]) => Object.entries(a.measures).filter(([, m]) => m.status === "needs-render").map(([key]) => `${area}.${key}`)),
    unreliable: Object.entries(areas).flatMap(([area, a]) => Object.entries(a.measures).filter(([, m]) => m.status === "not-checked").map(([key]) => `${area}.${key}`)),
    done: scored.length > 0 && scored.every((a) => a.in_range)
  };
}

/**
 * Whether `after` is closer than `before`: the distance over the measures both
 * checked (a fix that lets the plan read an area it could not is not a loss), else the whole distance.
 */
export function shrinks(before, after) {
  const d = sharedDistance(before, after);
  return d.after < d.before - 1e-9;
}

/** The two gaps' distances over the measures both checked (all of each when they share none). → {before, after, measures} */
export function sharedDistance(before, after, only = null) {
  // "none" (no such event in ours) counts as nothing to close: an event a fix brings in out of range is a loss.
  const checked = (gap) => new Map(Object.entries(gap?.areas ?? {}).filter(([area]) => !only || area === only).flatMap(([area, a]) => Object.entries(a.measures).filter(([, m]) => ["in", "out", "none"].includes(m.status)).map(([key, m]) => [`${area}.${key}`, Math.min(4, m.far ?? 0)])));
  const a = checked(before), b = checked(after);
  const shared = [...a.keys()].filter((key) => b.has(key));
  if (!shared.length) return only ? { before: 0, after: 0, measures: 0 } : { before: Number(before?.distance), after: Number(after?.distance), measures: 0 };
  const sum = (map) => round(shared.reduce((total, key) => total + map.get(key), 0));
  return { before: sum(a), after: sum(b), measures: shared.length };
}

// ---------------------------------------------------------------------------
// Fixes

const out = (gap, area) => Object.entries(gap.areas[area]?.measures ?? {}).filter(([, m]) => m.status === "out").sort((a, b) => b[1].far - a[1].far);

/**
 * The fixes for a gap (pure). Mechanical: the kit named as the story's style;
 * a story's own value of a field an out-of-range area owns, removed so the
 * kit's applies; and, when the fields are the kit's already, a setting scaled
 * by target over measured (drift) or a count moved to the kit's (transitions).
 * Everything else is judgement: a brief line with its owner.
 * story: storyboard.json; resolved: the plan's resolved story (for current values);
 * tried: fix keys a round already undid. → {fixes, brief}
 */
export function planFixes(story, gap, kit, { resolved = null, tried = [], settled = [], areas = AREA_ORDER } = {}) {
  const fixes = [], brief = [], seen = new Set(tried);
  const add = (fix) => {
    const key = `${fix.field}=${JSON.stringify(fix.to ?? null)}`;
    if (seen.has(key)) return false;
    seen.add(key); fixes.push({ ...fix, key }); return true;
  };
  const offAreas = areas.filter((area) => out(gap, area).length);
  const request = storyStyleRequest(story);
  if (offAreas.some((area) => area !== "script") && request?.name !== kit.id) {
    add({ area: "all", owner: "style", field: typeof story.style === "object" && story.style ? "style.name" : "style", from: request?.name ?? null, to: kit.id, basis: "measured", why: `the story names ${request?.name ?? "no style"}; the kit's pack sets the look, camera and sound` });
  }
  for (const area of offAreas) {
    const missed = out(gap, area);
    const covered = new Set();
    let overrides = 0;
    for (const field of OWNERS[area].fields) {
      const own = getField(story, field);
      // A field a kept round set is the rounds' own, not the story's.
      if (own === undefined || JSON.stringify(own) === JSON.stringify(getField(kit.pack, field)) || settled.some((done) => done === field || done.startsWith(`${field}.`) || done.startsWith(`${field}[`))) continue;
      if (add({ area, owner: OWNERS[area].owner, field, from: own, to: undefined, basis: "measured", why: `the story's own ${field} beats the kit's (${missed.map(([key]) => key).slice(0, 3).join(", ")} out of range); removed so the kit's applies` })) overrides += 1;
    }
    // Nudges only once the area's fields are the kit's: one cause at a time.
    if (!overrides && area === "motion") {
      const drift = gap.areas.motion.measures.drift, current = Number(getField(resolved ?? {}, "motion.grammar.camera.drift"));
      if (drift?.status === "out" && drift.ours > 0 && resolved?.camera?.mode === "world" && current > 0) {
        // The grammar's drift moves only a world camera (kit/core/camera-world.mjs).
        const grammar = story.motion?.grammar;
        const to = { ...(typeof grammar === "string" ? { base: grammar } : grammar ?? {}) };
        to.camera = { ...(to.camera ?? {}), drift: round(Math.min(40, current * drift.p50 / drift.ours), 1) };
        if (add({ area, owner: "camera", field: "motion.grammar", from: grammar ?? null, to, basis: "measured", why: `drift ${drift.ours} against ${drift.range.join("–")}: the setting ${current} scaled by target over measured` })) covered.add("drift");
      } else if (drift?.status === "out") {
        // Off a world camera the float is the modules' hold drift: one ambient level up or down (kit/core/ambient.mjs).
        const levels = ["subtle", "standard", "lively"], now = typeof resolved?.ambient === "string" ? resolved.ambient : resolved?.ambient?.level ?? "standard";
        const to = levels[levels.indexOf(now) + (drift.ours < drift.range[0] ? 1 : -1)];
        if (to && add({ area, owner: "camera", field: "ambient.level", from: now, to, basis: "measured", why: `drift ${drift.ours} against ${drift.range.join("–")}: the hold drift one level ${drift.ours < drift.range[0] ? "up" : "down"}` })) covered.add("drift");
      }
      const rate = gap.areas.motion.measures.transitions_per_minute, minutes = Number(getField(resolved ?? story, "format.duration")) / 60;
      if (rate?.status === "out" && minutes > 0) {
        const delta = Math.round((rate.p50 - rate.ours) * minutes) || Math.sign(rate.p50 - rate.ours);
        const type = (kit.pack.motion?.transition_preference ?? []).find((t) => t !== "cut") ?? "fade";
        const scenes = (story.scenes ?? []).slice(1).filter((scene) => (delta > 0 ? !scene.in || scene.in.type === "cut" : scene.in && scene.in.type !== "cut"));
        // Evenly over the story: every k-th candidate.
        const step = Math.max(1, Math.floor(scenes.length / Math.abs(delta)));
        const picked = scenes.filter((_, i) => i % step === 0).slice(0, Math.abs(delta));
        // shortcut: the 0.4 s most stories author; the classifier's transition_seconds is not a dur (a 0.4 s fade in a set read 0.1 s), so no back-solve until calibration maps one to the other.
        const dur = 0.4;
        for (const scene of picked) add({ area, owner: "camera", field: `scenes[${scene.id}].in`, from: scene.in ?? null, to: delta > 0 ? { type, dur } : { type: "cut" }, basis: "measured", why: `${rate.ours} transitions a minute against ${rate.range.join("–")}` });
        if (picked.length) covered.add("transitions_per_minute");
      }
    }
    // The pace: the voice's speed scaled by target over measured (the words stay the script owner's).
    const pace = area === "script" ? gap.areas.script.measures.words_per_second : null, narration = story.audio?.narration;
    if (pace?.status === "out" && pace.ours > 0 && narration && typeof narration === "object" && (narration.text || narration.lines)) {
      const speed = Math.min(2, Math.max(0.5, round((Number(narration.speed) || 1) * pace.p50 / pace.ours, 2)));
      if (add({ area, owner: "script", field: "audio.narration.speed", from: narration.speed ?? null, to: speed, basis: "measured", why: `${pace.ours} words a second against ${pace.range.join("–")}: the voice's speed scaled by target over measured` })) covered.add("words_per_second");
    }
    for (const [key, m] of missed) {
      if (overrides || covered.has(key)) continue;
      brief.push({ area, owner: OWNERS[area].owner, measure: key, ours: m.ours, range: m.range, target: m.p50, value: `${m.ours < m.range[0] ? "raise" : "lower"} ${key} from ${m.ours} into ${round(m.range[0])}–${round(m.range[1])} (about ${round(m.p50)}): ${OWNERS[area].hint}`, basis: "judgement" });
    }
  }
  // Each area's list in gap.json: mechanical first, by how far its measures are out (RFC §8 rank).
  let rank = 0;
  for (const area of AREA_ORDER) {
    if (!gap.areas[area]) continue;
    gap.areas[area].fixes = [
      ...fixes.filter((fix) => fix.area === area || (fix.area === "all" && area === offAreas.find((name) => name !== "script"))).map((fix) => ({ rank: ++rank, value: `${fix.field} ${fix.to === undefined ? "removed (the kit's applies)" : `→ ${JSON.stringify(fix.to)}`}`, target: fix.why, basis: fix.basis, mechanical: true })),
      ...brief.filter((item) => item.area === area).map((item) => ({ rank: ++rank, value: item.value, target: `${round(item.range[0])}–${round(item.range[1])}`, basis: item.basis, mechanical: false }))
    ];
  }
  return { fixes, brief };
}

/** The story with the fixes applied (pure). */
export function applyFixes(story, fixes) {
  const next = structuredClone(story);
  for (const fix of fixes) setField(next, fix.field, fix.to);
  return next;
}

// ---------------------------------------------------------------------------
// Measuring

// The learners' measures are taken as they read; the kit says which of its ranges to trust.
const TRUST_MOTION = { measures: [...new Set(Object.values(MOTION_MEASURES).flat())].map((measure) => ({ measure, status: "pass" })) };
const p50s = (ranges) => Object.fromEntries(Object.entries(ranges ?? {}).map(([key, range]) => [key, range?.p50]).filter(([, v]) => Number.isFinite(v)));

/**
 * One video's measures per area with the learners of src/learn/ (a set of one:
 * each range's p50 is our value). skip: areas not to measure. adapters:
 * {motion, script, look, sound} (each layer's adapters), metrics (a motion
 * pass already run on this file).
 */
export async function measureLayers(video, { transcript = null, skip = [], metrics = null } = {}, adapters = {}) {
  const set = { dir: path.dirname(video), videos: [{ id: "ours", path: path.resolve(video), ...(transcript ? { transcript } : {}) }] };
  const ours = {};
  if (!skip.includes("motion")) {
    const record = await measureMotion(video, { id: "ours" }, { pace: null, ...(metrics ? { motion: async () => metrics } : {}), ...adapters.motion });
    ours.motion = p50s(learnMotionFromRecords([record], { calibration: TRUST_MOTION }).ranges);
  }
  if (!skip.includes("look")) ours.look = p50s((await learnLook(set, {}, adapters.look)).ranges);
  if (!skip.includes("script") && transcript) ours.script = p50s((await learnScript(set, {}, adapters.script)).ranges);
  if (!skip.includes("sound")) ours.sound = { ...p50s((await learnSound(set, {}, adapters.sound)).ranges), ...p50s((await learnSfx(set, {}, adapters.sfx)).data.ranges) };
  return ours;
}

/** What the plan's live page cannot read for this story (LIVE_PAGE_TRUST) → {area: reason}. */
export function planNeedsRender(resolved) {
  const needs = { sound: `audio needs a render (${LIVE_PAGE_TRUST.needs_render.find((line) => line.startsWith("audio"))})` };
  if (resolved?.grade !== undefined && resolved.grade !== "off" || resolved?.finish != null) needs.look = "the finish pass (grade, shader looks) needs a render";
  return needs;
}

/**
 * Measure a project against a kit. fromPlan: the plan's live page (no render);
 * else the render (`video`, or the project's). → the gap, with `video`, `sheet`.
 */
export async function measureGap(project, kit, { fromPlan = false, video = null, out = path.join(project, GAP_DIR), round: n = 0 } = {}, adapters = {}) {
  const started = performance.now();
  const resolved = await readJson(path.join(project, ".launchclip", "finish", "storyboard.json"));
  const transcript = existsSync(path.join(project, "NARRATION.json")) ? path.join(project, "NARRATION.json") : null;
  await mkdir(out, { recursive: true });
  let metrics = null, measured, needsRender = {}, sheet = path.join(out, "frames.jpg");
  if (fromPlan) {
    needsRender = planNeedsRender(resolved);
    // The style check is ours to make here; the live page's motion pass is kept for the motion layer.
    const feedback = await (adapters.feedback ?? measureFeedback)(project, { out: path.relative(project, path.join(out, "plan")) }, { style: async () => ({ status: "not-checked" }), motion: async (file) => (metrics = await analyzeRenderMotion(file)), ...adapters.feedbackAdapters });
    measured = path.join(out, "plan", "strip.mkv");
    sheet = path.join(out, "plan", "sheet.jpg");
    if (feedback?.seconds) adapters.say?.(`style gap: live page measured in ${feedback.seconds} s`);
  } else {
    measured = path.resolve(video ?? projectRender(project));
    const duration = Number(resolved?.format?.duration) || 10;
    await (adapters.sheet ?? contactSheet)(measured, sheet, duration, Number(resolved?.format?.height) > Number(resolved?.format?.width), adapters);
  }
  const ours = await (adapters.layers ?? measureLayers)(measured, { transcript, skip: Object.keys(needsRender), metrics }, adapters);
  const gap = compareGap(ours, kit, { needsRender, round: n, source: fromPlan ? "plan" : "render" });
  // Parts drawn by a catalogue stand-in are labelled: the gap is measured on a draft of the style.
  const standIns = kitStandIns(resolved);
  return { ...gap, ...(standIns.length ? { stand_ins: standIns } : {}), project, video: path.relative(project, measured), sheet: path.relative(out, sheet), seconds: round((performance.now() - started) / 1000, 1) };
}

// ---------------------------------------------------------------------------
// Writing

/** summary.md: score per area, what is out, what needs a render, the rounds. */
export function gapSummary(gap) {
  const lines = [`# Style gap against ${gap.kit}: round ${gap.round}`, "", `Measured from the ${gap.source === "plan" ? "plan's live page (no render)" : `render ${gap.video}`}. Score ${gap.score ?? "—"}/10, distance ${gap.distance}; ${gap.done ? `every area is in range (${IN_SHARE * 100}% of its measures or more)` : "not yet in range"}.`, ""];
  lines.push("| Area | Owner | Score | In range | Out |", "| --- | --- | --- | --- | --- |");
  for (const area of AREA_ORDER) {
    const a = gap.areas[area];
    if (!a) continue;
    lines.push(`| ${area} | ${a.owner} | ${a.score ?? "—"} | ${a.in_share === null ? "—" : `${Math.round(a.in_share * 100)}%${a.in_range ? "" : " (no)"}`} | ${out(gap, area).map(([key, m]) => `${key} ${m.ours} (${round(m.range[0])}–${round(m.range[1])})`).join("; ") || "none"} |`);
  }
  if (gap.needs_render.length) lines.push("", `Needs a render: ${gap.needs_render.join(", ")}.`);
  if (gap.stand_ins?.length) lines.push("", "Draft: stand-ins for the kit's parts:", ...gap.stand_ins.map((entry) => `- ${entry.reason}`));
  if (gap.unreliable.length) lines.push("", `Not checked (unreliable in the kit): ${gap.unreliable.join(", ")}.`);
  if (gap.rounds?.length) {
    lines.push("", "## Rounds", "", "| Round | From | Score | Distance | Applied | Kept | Seconds |", "| --- | --- | --- | --- | --- | --- | --- |");
    for (const r of gap.rounds) lines.push(`| ${r.round} | ${r.source} | ${r.score_before} → ${r.score_after ?? "—"} | ${r.distance_before} → ${r.distance_after ?? "—"} | ${r.applied.map((fix) => fix.field).join(", ") || r.reason || "—"} | ${r.kept ? "yes" : "no"} | ${r.seconds} |`);
  }
  lines.push("", "Brief (judgement): brief.md. Sheet: sheet.html.", "");
  return lines.join("\n");
}

/** brief.md: the fixes that need judgement, by owner, for the agent or the model. */
export function gapBrief(gap, brief) {
  const owners = [...new Set(brief.map((item) => item.owner))];
  return [`# Style gap brief: ${gap.kit}, round ${gap.round}`, "", brief.length ? "These need judgement; the mechanical fixes are the rounds'. Each owner changes only its own fields, then the gap is measured again." : "Nothing needs judgement.", "",
    ...owners.flatMap((owner) => [`## ${owner} (reads ${OWNERS[brief.find((item) => item.owner === owner).area].reads.join(", ")})`, "", ...brief.filter((item) => item.owner === owner).map((item) => `- ${item.value}`), ""])].join("\n");
}

/** sheet.html: our frames, and each measure as a bar: the kit's range, our value. No reference frame. */
export function gapSheet(gap) {
  const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const bar = (key, m) => {
    const lo = Math.min(m.range[0], m.ours), hi = Math.max(m.range[1], m.ours), w = (hi - lo) || 1, x = (v) => round(10 + 280 * (v - lo) / w, 1);
    return `<tr><td>${esc(key)}</td><td><svg width="300" height="14"><rect x="${x(m.range[0])}" y="3" width="${Math.max(2, x(m.range[1]) - x(m.range[0]))}" height="8" fill="#9aa4b2"/><circle cx="${x(m.ours)}" cy="7" r="5" fill="${m.status === "in" ? "#2e9d5b" : "#d9480f"}"/></svg></td><td>${m.ours} (${round(m.range[0])}–${round(m.range[1])})</td></tr>`;
  };
  const areas = AREA_ORDER.filter((area) => gap.areas[area]).map((area) => {
    const a = gap.areas[area], rows = Object.entries(a.measures).filter(([, m]) => m.status === "in" || m.status === "out");
    const other = Object.entries(a.measures).filter(([, m]) => !(m.status === "in" || m.status === "out")).map(([key, m]) => `${key}: ${m.status}`);
    return `<section><h2>${area} · ${a.owner} · ${a.score ?? "—"}/10</h2><table>${rows.map(([key, m]) => bar(key, m)).join("")}</table>${other.length ? `<p class="dim">${esc(other.join("; "))}</p>` : ""}</section>`;
  }).join("");
  return `<!doctype html><meta charset="utf-8"><title>Style gap ${esc(gap.kit)} round ${gap.round}</title><style>body{font:13px system-ui;margin:16px;display:grid;grid-template-columns:minmax(200px,40%) 1fr;gap:16px}img{width:100%}td{padding:1px 6px}.dim{color:#777}h2{font-size:14px;margin:12px 0 4px}</style><div><h1>${esc(gap.kit)}: round ${gap.round}, ${gap.score ?? "—"}/10</h1><p>Our frames (${gap.source === "plan" ? "live page" : "render"}). Bars: grey the kit's p10–p90, the dot ours.</p><img src="${esc(gap.sheet)}" alt="our frames"></div><div>${areas}</div>`;
}

async function writeGap(out, gap, brief) {
  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, "gap.json"), `${JSON.stringify(gap, null, 2)}\n`);
  await writeFile(path.join(out, "summary.md"), gapSummary(gap));
  await writeFile(path.join(out, "brief.md"), gapBrief(gap, brief));
  await writeFile(path.join(out, "sheet.html"), gapSheet(gap));
}

/** Append a round to the kit's fixes.md (RFC §6): kept fixes under Fixes, undone ones under Traps, the owner map with each. */
export async function recordInKit(kit, record, { project = "" } = {}) {
  const file = path.join(kit.dir, "fixes.md");
  if (!existsSync(file) || !record.applied.length) return false;
  let text = await readFile(file, "utf8");
  const day = new Date().toISOString().slice(0, 10);
  const owners = [...new Set(record.applied.map((fix) => `${fix.area} → ${fix.owner}`))].join(", ");
  const what = record.applied.map((fix) => `${fix.field} ${fix.to === undefined ? "removed" : `→ ${JSON.stringify(fix.to)}`}`).join("; ");
  const line = record.kept
    ? `- ${day}, ${path.basename(project)} round ${record.round} (${record.source}): ${what} moved the gap ${record.distance_before} → ${record.distance_after} (score ${record.score_before} → ${record.score_after}). Owners: ${owners}.`
    : `- ${day}, ${path.basename(project)} round ${record.round} (${record.source}): ${what} did not shrink the gap (${record.distance_before} → ${record.distance_after}); undone. Owners: ${owners}.`;
  const heading = record.kept ? "## Fixes" : "## Traps";
  text = text.replace(/\nNone yet: each gap round adds the fix and the measure that proved it\.\n/, "\n");
  text = text.includes(`${heading}\n\n`) ? text.replace(`${heading}\n\n`, `${heading}\n\n${line}\n`) : `${text.trimEnd()}\n\n${heading}\n\n${line}\n`;
  await writeFile(file, text);
  return true;
}

// ---------------------------------------------------------------------------
// Rounds

/**
 * One round (RFC §8): from the last gap.json, apply the mechanical fixes, plan
 * again (`plan`: finish --plan-only, or the render), measure, keep when the
 * distance shrinks, else put storyboard.json back (`undo`, else plan again).
 * options: {round, fromPlan, out, plan, undo, video (after plan), areas, say}.
 * → {gap, brief, record, stop: null | reason}
 */
export async function gapRound(project, kit, options = {}, adapters = {}) {
  const started = performance.now();
  const out = options.out ?? path.join(project, GAP_DIR);
  const storyFile = path.join(project, "storyboard.json");
  let last = await readJson(path.join(out, "gap.json"));
  if (!last || last.kit !== kit.id) throw new Error(`style gap --round needs the last gap.json against ${kit.id} in ${out}: run launchclip style gap ${project} --against ${kit.id}${options.fromPlan ? " --from-plan" : ""} first`);
  const n = Number(options.round) || (last.round ?? 0) + 1;
  const text = await readFile(storyFile, "utf8");
  const story = JSON.parse(text);
  const resolved = await readJson(path.join(project, ".launchclip", "finish", "storyboard.json"));
  const tried = (last.rounds ?? []).flatMap((r) => [...(r.kept ? [] : r.applied), ...(r.undone ?? [])].map((fix) => fix.key));
  const settled = (last.rounds ?? []).filter((r) => r.kept).flatMap((r) => r.applied.map((fix) => fix.field));
  const { fixes } = planFixes(story, last, kit, { resolved, tried, settled, ...(options.areas ? { areas: options.areas } : {}) });
  const base = { round: n, source: options.fromPlan ? "plan" : "render", score_before: last.score, distance_before: last.distance };
  let gap = last, record, stop = null;
  if (last.done) stop = "within range";
  else if (!fixes.length) stop = "no mechanical fix left";
  if (stop) record = { ...base, applied: [], kept: false, reason: stop };
  else {
    options.say?.(`style gap round ${n}: ${fixes.map((fix) => fix.field).join(", ")}`);
    let error = null;
    const put = async (subset) => {
      await writeFile(storyFile, `${JSON.stringify(applyFixes(story, subset), null, 2)}\n`);
      return options.plan?.();
    };
    const attempt = async (subset) => {
      try {
        const planned = await put(subset);
        return await (adapters.measure ?? measureGap)(project, kit, { fromPlan: options.fromPlan, out, round: n, video: options.videoOf?.(planned) ?? null }, adapters);
      } catch (caught) { error = String(caught?.message ?? caught).split("\n")[0]; return null; }
    };
    let next = await attempt(fixes), applied = fixes, undone = [];
    let kept = Boolean(next) && shrinks(last, next);
    // Per owner: an area the batch left worse has its own fixes taken back and the rest measured again.
    const worse = next ? AREA_ORDER.filter((area) => { const d = sharedDistance(last, next, area); return d.measures && d.after > d.before + 1e-9; }) : [];
    const back = fixes.filter((fix) => worse.includes(fix.area));
    if (back.length && back.length < fixes.length) {
      const rest = fixes.filter((fix) => !back.includes(fix));
      const trial = await attempt(rest);
      if (trial && shrinks(last, trial) && (!kept || sharedDistance(last, trial).after < sharedDistance(last, next).after)) { next = trial; applied = rest; undone = back; kept = true; }
      else if (kept) await put(fixes);
    }
    // The distances over the measures both rounds read: a fix that lets the plan read an area is not a loss.
    const shared = next ? sharedDistance(last, next) : null;
    const slim = (list) => list.map(({ area, owner, field, from, to, key, why }) => ({ area, owner, field, from, ...(to === undefined ? {} : { to }), key, why }));
    record = { ...base, ...(shared ? { distance_before: shared.before } : {}), score_after: next?.score ?? null, distance_after: shared?.after ?? null, measures: shared?.measures ?? null, applied: slim(applied), ...(undone.length ? { undone: slim(undone) } : {}), kept, ...(error ? { error } : {}) };
    if (kept) gap = next;
    else {
      await writeFile(storyFile, text);
      await (options.undo ?? options.plan)?.();
      stop = "no progress";
    }
  }
  record.seconds = round((performance.now() - started) / 1000, 1);
  gap = { ...gap, round: n, rounds: [...(last.rounds ?? []), record] };
  if (gap.done && !stop) stop = "within range";
  // The brief for what is left, against the story as it now stands.
  const { brief } = planFixes(JSON.parse(await readFile(storyFile, "utf8")), gap, kit, { resolved: await readJson(path.join(project, ".launchclip", "finish", "storyboard.json")), tried: [...tried, ...(record.kept ? [] : record.applied), ...(record.undone ?? [])].map((fix) => fix.key ?? fix), settled: [...settled, ...(record.kept ? record.applied.map((fix) => fix.field) : [])] });
  gap.brief = brief;
  await writeGap(out, gap, brief);
  await recordInKit(kit, record, { project }).catch(() => false);
  return { gap, brief, record, stop };
}

/** Measure afresh (round 0) and write the report. → {gap, brief} */
export async function gapReport(project, kit, options = {}, adapters = {}) {
  const out = options.out ?? path.join(project, GAP_DIR);
  const gap = { ...await (adapters.measure ?? measureGap)(project, kit, { fromPlan: options.fromPlan, out, round: 0, video: options.video ?? null }, adapters), rounds: [] };
  const story = await readJson(path.join(project, "storyboard.json")) ?? {};
  const { brief } = planFixes(story, gap, kit, { resolved: await readJson(path.join(project, ".launchclip", "finish", "storyboard.json")) });
  gap.brief = brief;
  await writeGap(out, gap, brief);
  return { gap, brief };
}

/** Round 0, then rounds until a stop rule: within range, no progress, nothing mechanical left, or maxRounds. */
export async function gapRounds(project, kit, options = {}, adapters = {}) {
  const max = Number(options.maxRounds ?? MAX_ROUNDS);
  let { gap, brief } = await gapReport(project, kit, options, adapters);
  options.say?.(`style gap round 0 (${gap.source}): score ${gap.score}, distance ${gap.distance}`);
  let stop = gap.done ? "within range" : null;
  for (let n = 1; !stop && n <= max; n += 1) {
    ({ gap, brief, stop } = await gapRound(project, kit, { ...options, round: n }, adapters));
    options.say?.(`style gap round ${n} (${gap.source}): score ${gap.score}, distance ${gap.distance}${stop ? `; stop: ${stop}` : ""}`);
  }
  return { gap, brief, stop: stop ?? `${max} rounds` };
}

// ---------------------------------------------------------------------------
// Entry points

/** A finish report, or the error of the step that failed: a round never measures a stale plan. */
export function finished(report) {
  if (report?.status !== "failed") return report;
  const step = (report.stages ?? []).find((stage) => stage.status === "failed");
  throw new Error(`the plan failed at ${step?.name ?? "a step"}: ${String(step?.error ?? "").split("\n").slice(0, 2).join(" ")}`);
}

/** launchclip style gap <project> --against <kit> [--round <n>] [--from-plan] [--out qa/style-gap] [--allow-gap <layer>] */
export async function styleGapCommand(projectPath, flags = {}, adapters = {}) {
  if (!projectPath) throw new Error("usage: launchclip style gap <project> --against <kit> [--round <n>] [--from-plan] [--out qa/style-gap]");
  const project = path.resolve(projectPath);
  const request = flags.against && flags.against !== true ? String(flags.against) : storyStyleRequest(await readJson(path.join(project, "storyboard.json")) ?? {})?.name;
  const kit = await findKit(request, { project });
  if (!kit) throw new Error(`style gap needs --against <kit>: a learned kit (launchclip style learn) with a look.json; ${request ? `${request} has none` : "none was named"}`);
  await stopOnGaps(kit.dir, { story: await readJson(path.join(project, "storyboard.json")), allow: flags["allow-gap"], warn: adapters.warn });
  const fromPlan = Boolean(flags["from-plan"]);
  const out = path.resolve(project, flags.out && flags.out !== true ? String(flags.out) : GAP_DIR);
  const { runFinish } = await import("./finish.js");
  // A round plans again from the storyboard (no render) or, without --from-plan, renders again.
  const plan = adapters.plan ?? (async () => finished(await runFinish(project, fromPlan ? { planOnly: true, styleGap: false } : { styleGap: false }, { progress: () => {} })));
  if (fromPlan && !existsSync(path.join(project, "PLAYER-MANIFEST.json"))) await plan();
  const result = flags.round != null && flags.round !== true
    ? await gapRound(project, kit, { round: Number(flags.round), fromPlan, out, plan, videoOf: (report) => report?.final ?? null }, adapters)
    : await gapReport(project, kit, { fromPlan, out }, adapters);
  const { gap } = result;
  return {
    stage: "style", action: "gap", status: gap.done ? "within-range" : "gap", kit: kit.id, round: gap.round, source: gap.source,
    score: gap.score, distance: gap.distance, areas: Object.fromEntries(AREA_ORDER.map((area) => [area, gap.areas[area]?.score ?? null])),
    needs_render: gap.needs_render, ...(gap.stand_ins?.length ? { stand_ins: gap.stand_ins.map((entry) => entry.reason) } : {}), ...(result.record ? { applied: result.record.applied.map((fix) => fix.field), kept: result.record.kept, stop: result.stop } : {}),
    brief: result.brief.length, out, files: ["gap.json", "summary.md", "brief.md", "sheet.html"]
  };
}

/**
 * finish's delivery render with a learned kit (RFC §1.1: the person sees the
 * closed result): gap rounds from the plan, one render, then a render-based
 * round only for the measures the plan could not read. Any failure in the
 * rounds leaves the render as it would have been. once: finish's own run.
 */
export async function finishWithGap(project, options, adapters, once) {
  const say = adapters.notice ?? ((line) => adapters.progress?.({ step: "style gap", note: line }));
  const story = await readJson(path.join(project, "storyboard.json"));
  const name = storyStyleRequest(story ?? {})?.name;
  const kit = name ? await findKit(name, { project }).catch(() => null) : null;
  if (!kit) return once(project, options, adapters);
  const plan = async () => finished(await once(project, { ...options, planOnly: true }, adapters));
  let gap = null, brief = [], stop = null;
  try {
    await plan();
    ({ gap, brief, stop } = await gapRounds(project, kit, { fromPlan: true, plan, say }, adapters.styleGap));
  } catch (error) {
    say(`style gap: the rounds did not run (${String(error?.message ?? error).split("\n")[0]}); rendering as planned`);
  }
  let report = await once(project, options, adapters);
  if (gap && report.status !== "failed" && report.final) {
    try {
      const out = path.join(project, GAP_DIR);
      const previous = await readJson(path.join(out, "gap.json"));
      const rendered = await (adapters.styleGap?.measure ?? measureGap)(project, kit, { fromPlan: false, out, round: (previous?.round ?? 0) + 1, video: report.final }, adapters.styleGap);
      gap = { ...rendered, rounds: [...(previous?.rounds ?? []), { round: rendered.round, source: "render", score_before: previous?.score ?? null, distance_before: previous?.distance ?? null, score_after: rendered.score, distance_after: rendered.distance, applied: [], kept: true, reason: "measured the delivery render", seconds: rendered.seconds }] };
      ({ brief } = planFixes(JSON.parse(await readFile(path.join(project, "storyboard.json"), "utf8")), gap, kit));
      await writeGap(out, { ...gap, brief }, brief);
      // The render-based round: only the areas the plan could not read, and only with a mechanical fix.
      const needed = AREA_ORDER.filter((area) => Object.values(gap.areas[area]?.measures ?? {}).some((m) => m.status === "out") && previous?.areas?.[area] && Object.values(previous.areas[area].measures).some((m) => m.status === "needs-render"));
      if (needed.length && planFixes(JSON.parse(await readFile(path.join(project, "storyboard.json"), "utf8")), gap, kit, { areas: needed }).fixes.length) {
        const kept = `${report.final}.before-gap`;
        await copyFile(report.final, kept);
        let last = report;
        const result = await gapRound(project, kit, { fromPlan: false, areas: needed, say, plan: async () => (last = await once(project, options, adapters)), videoOf: (r) => r?.final ?? null, undo: async () => copyFile(kept, report.final) }, adapters.styleGap);
        if (result.record.kept) report = last;
        ({ gap, brief, stop } = result);
      }
    } catch (error) {
      say(`style gap: the render was not measured (${String(error?.message ?? error).split("\n")[0]})`);
    }
  }
  if (gap) {
    report.style_gap = { kit: kit.id, file: path.join(GAP_DIR, "gap.json"), score: gap.score, distance: gap.distance, done: gap.done, stop, rounds: (gap.rounds ?? []).map(({ round: r, source, score_after, distance_after, kept }) => ({ round: r, source, score: score_after, distance: distance_after, kept })), remaining: brief.map((item) => `${item.owner}: ${item.value}`) };
    // What is left goes into the report as remaining gaps, never hidden (RFC §8).
    for (const item of brief) (report.warnings ??= []).push(`style gap (${item.owner}): ${item.value}`);
    const file = path.join(project, "finish.json"), written = await readJson(file).catch(() => null);
    if (written) await writeFile(file, `${JSON.stringify({ ...written, style_gap: report.style_gap, warnings: report.warnings }, null, 2)}\n`);
  }
  return report;
}
