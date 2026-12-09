// Shot measures of a learned style (src/learn/shots.js): shot types from
// pixels, the planned types of our own stories, mix, runs and lead-ins, the
// kit checks, and the calibration clip with known types.
import assert from "node:assert/strict";
import test from "node:test";
import { learnMotionFromRecords } from "../src/learn/motion.js";
import { phraseStarts } from "../src/learn/script.js";
import { leadInRange, leadIns, longestRun, plannedShotTypes, scoreShotTypes, shotChecks, shotFeatures, shotMix, shotRanges, shotTypeOf } from "../src/learn/shots.js";
import { styleAdherence } from "../src/style_adherence.js";
import { calibrateMeasures } from "../src/style_calibrate.js";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";

const W = 90, H = 160;
// A flat ground with a filled block `share` of the height tall, shifted `dy` rows.
function figure(share, dy = 0) {
  const data = Buffer.alloc(W * H * 3, 230);
  const h = Math.round(share * H), top = Math.round((H - h) / 2) + dy;
  for (let y = top; y < top + h; y += 1) for (let x = 40; x < 50; x += 1) data.fill(60, (y * W + x) * 3, (y * W + x) * 3 + 3);
  return { width: W, height: H, data };
}

test("shot types from pixels: size by the subject's extent, a freeze when nothing moves, unknown off a flat ground", () => {
  const type = (frames, opts) => shotTypeOf(shotFeatures(frames), opts);
  assert.equal(type([figure(0.2), figure(0.2, 2), figure(0.2)]), "wide");
  assert.equal(type([figure(0.5), figure(0.5, 2), figure(0.5)]), "medium");
  assert.equal(type([figure(0.9), figure(0.9, 2), figure(0.9)]), "close");
  assert.equal(type([figure(0.5), figure(0.5), figure(0.5)], { seconds: 1 }), "freeze");
  assert.equal(type([figure(0.5), figure(0.5), figure(0.5)], { seconds: 0.3 }), "medium", "too short to call a freeze");
  // A busy ground (a set, footage): the size cannot be told.
  const busy = (dy) => { const f = figure(0.5, dy); for (let o = 0; o < f.data.length; o += 3) f.data[o] = (o / 3) % 7 * 30; return f; };
  assert.equal(type([busy(0), busy(3)]), null);
  // Text decides first; a title or data card last is an end.
  assert.equal(shotTypeOf({ lines: 2, tall: 0.05, subject: 0, change: 0 }), "title");
  assert.equal(shotTypeOf({ lines: 6, tall: 0.02, subject: 1, change: 0 }), "data");
  assert.equal(shotTypeOf({ lines: 2, tall: 0.05, subject: 0, change: 0 }, { last: true }), "end");
});

test("planned types: modules and framing; the last card is the end; footage says nothing", () => {
  const scenes = [
    { id: "a", module: "hook-title", start: 0, end: 2 },
    { id: "b", module: "cast-scene", start: 2, end: 4, params: { shot: "close" } },
    { id: "o", module: "kinetic-words", start: 2, end: 3, track: 1 },
    { id: "c", module: "bar-chart", start: 4, end: 6 },
    { id: "d", module: "clip", start: 6, end: 8 },
    { id: "e", module: "end-card", start: 8, end: 10 }
  ];
  assert.deepEqual(plannedShotTypes({ scenes }).map((s) => s.type), ["title", "close", "data", null, "end"]);
  assert.equal(plannedShotTypes({ scenes: scenes.slice(0, 4) }).at(-1).type, "end");
});

test("mix, runs, lead-ins and the classifier's score", () => {
  assert.deepEqual(shotMix(["close", "close", "wide", null]), { wide: 0.333, medium: 0, close: 0.667, title: 0, data: 0, freeze: 0, end: 0 });
  assert.equal(longestRun(["close", "close", "close", null, "close", "wide"]), 3);
  assert.equal(longestRun([null, null]), 0);
  // Cuts 0.15 s before two phrases; a cut with no phrase within 1 s is left out.
  assert.deepEqual(leadIns([1.85, 4.05, 9], [0, 2, 4.2]), [0.15, 0.15]);
  const words = [["So", 0], ["here,", 0.3], ["it", 0.9], ["works.", 1.1], ["Then", 2.2]].map(([word, start]) => ({ word, start, end: start + 0.25 }));
  assert.deepEqual(phraseStarts(words), [0, 0.9, 2.2]);
  const score = scoreShotTypes([{ start: 0, end: 2, type: "title" }, { start: 2, end: 4, type: "close" }, { start: 4, end: 6, type: "close" }, { start: 6, end: 8, type: null }],
    [{ start: 0, end: 2, type: "title" }, { start: 2, end: 4, type: "close" }, { start: 4, end: 6, type: null }]);
  assert.deepEqual(score.types, { title: { n: 1, right: 1, unknown: 0, accuracy: 1 }, close: { n: 2, right: 1, unknown: 1, accuracy: 0.5 } });
  assert.deepEqual(leadInRange([{ id: "v", cuts: { shots: [1.85, 2.2, 3] } }], [{ id: "v", phrase_starts: [0, 2, 4.2] }]).n, 2);
});

test("the motion layer learns shot ranges only for calibrated types", () => {
  const record = (id, types) => ({ id, duration_seconds: 20, cuts: { count: 3, per_minute: 9, shots: [5, 5, 5, 5], detected: 3 }, transitions: { per_minute: 9, kinds: { cut: 3 }, seconds: [] }, camera: { tracker_moving_share: 0, push_ins: [], zoom_kicks: 0, path_moving_share: 0, tracked_share: 1, glides: [], kicks: [], pans: 0, float: { px_a_frame: 0 } }, acting: { idle_share: 0.8 }, construction: { class: "drawn", confidence: 1 }, shots: { types } });
  const pass = (types) => ({ measures: types.map((type) => ({ measure: `motion.shot_type.${type}`, status: "pass" })) });
  const layer = learnMotionFromRecords([record("a", ["title", "close", "close", "end"]), record("b", ["title", "medium", "close", "end"])], { calibration: pass(["title", "close", "medium", "end"]) });
  assert.equal(layer.ranges["shot_mix.title"].p50, 0.25);
  assert.equal(layer.ranges.longest_run.p90 <= 2, true);
  assert.ok(layer.unreliable.includes("shot_mix.wide") && layer.unreliable.includes("shot_mix.orbit") && layer.unreliable.includes("numbers_on_screen"));
  assert.equal(layer.ranges["shot_mix.wide"], undefined);
  // An uncalibrated type breaks runs instead of counting.
  assert.equal(shotRanges([{ shots: { types: ["wide", "wide", "close"] } }], (type) => type !== "wide").ranges.longest_run.p50, 1);
  assert.equal(shotRanges([{ shots: { types: [null, null] } }], () => true).ranges.longest_run, undefined);
});

const targets = (extra = {}) => ({ motion: { ranges: { "shot_mix.close": { p10: 0.2, p50: 0.4, p90: 0.6 }, longest_run: { p10: 1, p50: 2, p90: 2 }, shot_lead: { p10: 0.05, p50: 0.15, p90: 0.25 } }, unreliable: [], rules: [], ...extra } });
const story = (shots) => ({ format: { width: 1080, height: 1920 }, scenes: shots.map((shot, i) => ({ id: `s${i}`, module: "cast-scene", start: i * 2, end: i * 2 + 2, params: { shot } })) });

test("kit checks: a run longer than the kit's fails, the mix and lead-in warn, figures on screen when the kit rules it", () => {
  const words = [{ word: "It", start: 1.85, end: 2 }, { word: "costs", start: 2.1, end: 2.4 }, { word: "forty", start: 2.5, end: 2.8 }, { word: "dollars.", start: 2.9, end: 3.2 }];
  const checks = shotChecks({ story: story(["close", "close", "close", "medium"]), words, targets: targets() });
  const by = Object.fromEntries(checks.map((c) => [c.check, c]));
  assert.equal(by["shot run"].ok, false);
  assert.equal(by["shot run"].severity, "error");
  assert.equal(by["shot mix: close"].ok, false);
  assert.equal(by["shot mix: close"].severity, "warning");
  assert.equal(by["shot lead-in"].measured, -0.15);
  assert.equal(by["numbers on screen"], undefined);
  const ruled = shotChecks({ story: story(["close", "medium"]), words, targets: targets({ rules: [{ id: "numbers.on_screen", rule: "rule" }] }) });
  assert.equal(ruled.find((c) => c.check === "numbers on screen").ok, false);
  assert.deepEqual(shotChecks({ story: story(["close"]), words, targets: null }), []);
  // Through style adherence: the run error fails it.
  assert.equal(styleAdherence({ story: story(["close", "close", "close"]), pack: {}, measured: null, profile: null, cadence: null, targets: targets(), words }).status, "failed");
});

test("calibration: the shot-types clip reads each drawn shot's type", { skip: mediaSkip(ffmpegMissing()), timeout: 120_000 }, async () => {
  const report = await calibrateMeasures({ clips: ["shot-types"] });
  for (const entry of report.measures) assert.equal(entry.status, "pass", JSON.stringify(entry));
  assert.equal(report.measures.length, 7);
});

test("a set whose shots are mostly untyped learns no shot mix", async () => {
  const { shotRanges } = await import("../src/learn/shots.js");
  const records = [{ shots: { types: ["end", null, null, null, null] } }, { shots: { types: ["title", null, null] } }];
  const out = shotRanges(records, () => true);
  assert.deepEqual(out.ranges, {});
  assert.ok(out.unreliable.includes("shot_mix.medium") && out.unreliable.includes("longest_run"));
});

test("plannedShotTypes: each shot a toon world's camera lands on is a shot of its own, framed by its distance", () => {
  const scenes = [
    { id: "w", module: "toon-world", start: 0, end: 10, params: { cast: [{ id: "kid" }], camera: [{ at: 0, on: "kid", distance: "mid" }, { at: 2, on: "kid", distance: "close" }, { at: 5, on: "both" }, { at: 7, distance: "wide" }, { at: 12, on: "kid" }] } },
    { id: "e", module: "end-card", start: 10, end: 12 }
  ];
  const shots = plannedShotTypes({ scenes });
  assert.deepEqual(shots.map((s) => s.type), ["medium", "close", "medium", "wide", "end"]);
  assert.deepEqual(shots.map((s) => [s.start, s.end]), [[0, 2], [2, 5], [5, 7], [7, 10], [10, 12]]);
  assert.equal(longestRun(shots.map((s) => s.type)), 1);
});
