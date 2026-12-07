// The look layer (src/learn/look.js; docs/LEARNED_STYLES_RFC.md §4.2): frame
// measures on drawn frames, light classes, rule-or-habit counts, the grade
// fit and the section's shape. In-memory frames; no ffmpeg. The encoded
// calibration clips (look-chart, look-hues, look-key) run in the media test.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parseCube, sampleCube } from "@launchclip/core/grade.mjs";
import { channelKnots, compareLooks, countRules, fitGrade, frameLook, gradeCube, keyClass, learnLook, LOOK_LAYER_SCHEMA, lightClass, rangeMeasure, unreliableMeasures } from "../src/learn/look.js";
import { calibrateMeasures } from "../src/style_calibrate.js";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";

const W = 120, H = 200;
function frame(pixel) {
  const data = Buffer.alloc(W * H * 3);
  for (let y = 0, o = 0; y < H; y += 1) for (let x = 0; x < W; x += 1, o += 3) { const rgb = pixel(x, y); data[o] = rgb[0]; data[o + 1] = rgb[1]; data[o + 2] = rgb[2]; }
  return { width: W, height: H, data };
}
// A smooth field (red across, green down), optionally through a channel function.
const field = (grade = (v) => v, scale = 1) => frame((x, y) => grade([255 * x / (W - 1) * scale, 255 * y / (H - 1) * scale, 128 * scale]).map((v) => Math.max(0, Math.min(255, Math.round(v)))));

test("frameLook: value quantiles, ink left out, vignette and key light", () => {
  // Half black, half white: p25 near 0, p75 near 1.
  const split = frameLook(frame((x) => (x < W / 2 ? [0, 0, 0] : [255, 255, 255])));
  assert.ok(split.scalars.value_p25 < 0.01 && split.scalars.value_p75 > 0.99);
  // Thin dark lines on a light ground are ink: counted in ink_fraction, kept out of the values.
  const lined = frameLook(frame((x) => (x % 20 < 2 ? [20, 20, 20] : [220, 210, 200])));
  assert.ok(lined.scalars.ink_fraction > 0.08, `ink ${lined.scalars.ink_fraction}`);
  assert.ok(lined.scalars.value_p1 > 0.7, `non-ink p1 ${lined.scalars.value_p1}`);
  // Brighter towards the upper left: light from about 135°.
  const lit = frameLook(frame((x, y) => Array(3).fill(Math.round(200 - 0.4 * x - 0.3 * y))));
  assert.ok(Math.abs(lit.scalars.key_angle - 143) < 12, `angle ${lit.scalars.key_angle}`);
  assert.ok(lit.scalars.key_strength > 0.9);
  assert.equal(keyClass(lit.scalars.key_angle, lit.scalars.key_strength), "left");
  assert.equal(keyClass(90, 0.1), "even");
  // Darker corners.
  const vignetted = frameLook(frame((x, y) => Array(3).fill(Math.round(200 * (1 - 0.5 * (((x - W / 2) / (W / 2)) ** 2 + ((y - H / 2) / (H / 2)) ** 2) / 2)))));
  assert.ok(vignetted.scalars.vignette < 0.8, `vignette ${vignetted.scalars.vignette}`);
});

test("lightClass: day, night and blank frames by value", () => {
  assert.equal(lightClass(frameLook(field()).scalars), "day");
  assert.equal(lightClass(frameLook(field(undefined, 0.2)).scalars), "night");
  assert.equal(lightClass(frameLook(frame(() => [40, 40, 40])).scalars), "excluded");
});

test("fitGrade: recovers a separable grade from quantiles, and caps a wild one", () => {
  const s = (v) => { const x = v / 255; return 255 * (x - 0.06 * Math.sin(2 * Math.PI * x)); };
  const known = ([r, g, b]) => [10 + 0.96 * s(r), s(g), 0.9 * s(b)];
  const base = channelKnots(frameLook(field()).hist), target = channelKnots(frameLook(field(known)).hist);
  const fitted = fitGrade(base, target);
  assert.deepEqual(fitted.capped, []);
  const cube = gradeCube(fitted, 17);
  for (const rgb of [[40, 120, 128], [200, 60, 128], [128, 128, 128]]) {
    const out = sampleCube(cube, rgb.map((v) => v / 255)).map((v) => v * 255);
    known(rgb).slice(0, 2).forEach((v, c) => assert.ok(Math.abs(out[c] - v) < 6, `${rgb} channel ${c}: ${out[c]} vs ${v}`));
  }
  // Curves are monotone from 0 to 1.
  for (const curve of Object.values(fitted.curves)) { assert.equal(curve[0][0], 0); assert.equal(curve.at(-1)[0], 1); curve.slice(1).forEach(([, y], i) => assert.ok(y >= curve[i][1])); }
  // A huge shift is capped, and noted.
  const wild = fitGrade(base, { ...target, r: target.r.map((v) => Math.min(1, v + 0.5)) });
  assert.ok(wild.capped.some((note) => /capped/.test(note)));
  assert.equal(fitGrade({ ...base, pixels: 10 }, target), null);
});

test("countRules: a rule in nearly all videos, a habit in most, nothing below; unreliable measures make no rule", () => {
  const reading = (shading, grain) => ({ categories: { shading, grain } });
  const readings = [...Array(9)].map(() => reading("flat", "paper")).concat([reading("gradient", "none")]);
  const rules = countRules(readings);
  assert.deepEqual(rules.find((rule) => rule.id === "look.shading"), { id: "look.shading", value: "flat", says: "shading: flat in 9 of 10 videos", count: 9, of: 10, rule: "rule" });
  const habit = countRules([reading("flat"), reading("flat"), reading("cel-shaded")]).find((rule) => rule.id === "look.shading");
  assert.equal(habit.rule, "habit");
  assert.equal(countRules([reading("flat"), reading("gradient")]).length, 0);
  assert.ok(!countRules(readings, unreliableMeasures()).some((rule) => rule.id === "look.grain"));
});

test("learnLook: the section's shape, classes, ranges, unreliable from a calibration report, and the cube", async () => {
  const day = [field(), field((rgb) => rgb.map((v) => v * 0.95 + 10))];
  const night = [field(undefined, 0.2), field(undefined, 0.18)];
  const frames = { a: [...day, ...night], b: [...day, night[0]], c: day };
  const set = { dir: "/nowhere", videos: Object.keys(frames).map((id) => ({ id, path: `${id}.mp4` })) };
  const adapters = { frames: async (video) => frames[video.id] };
  const calibration = { measures: [{ measure: "look.vignette", status: "unreliable" }, { measure: "look.value", status: "pass" }] };
  const base = await learnLook(set, { captions: false, calibration }, adapters);
  assert.equal(base.schema, LOOK_LAYER_SCHEMA);
  assert.equal(base.videos, 3);
  assert.deepEqual(Object.keys(base.classes).sort(), ["all", "day", "night"]);
  assert.equal(base.classes.night.videos, 2);
  assert.equal(base.classes.day.frames, 6);
  assert.deepEqual(Object.keys(base.ranges.value_p50).sort(), ["n", "p10", "p50", "p90"]);
  assert.ok(base.unreliable.includes("look.vignette") && base.unreliable.includes("drawing.grain") && !base.unreliable.includes("look.value"));
  assert.ok(!base.rules.some((rule) => rule.id === "look.corners"), "an unreliable measure makes no rule");
  assert.ok(base.rules.every((rule) => rule.count <= rule.of && ["rule", "habit"].includes(rule.rule)));
  assert.equal(rangeMeasure("grain_amount"), "drawing.grain");
  assert.equal(rangeMeasure("value_p5"), "look.value");
  assert.ok(base.notes.some((note) => /thin/.test(note)));
  // Graded from the base: one cube per class, written and readable.
  const out = await mkdtemp(path.join(os.tmpdir(), "learn-look-"));
  try {
    const warm = Object.fromEntries(Object.entries(frames).map(([id, list]) => [id, list.map((f) => ({ ...f, data: Buffer.from(f.data.map((v, i) => (i % 3 === 0 ? Math.min(255, v + 20) : v))) }))]));
    const graded = await learnLook(set, { captions: false, base, out }, { frames: async (video) => warm[video.id] });
    assert.equal(graded.classes.all.grade, undefined, "per class when there are classes");
    assert.equal(graded.classes.day.grade.file, "grade-day.cube");
    const cube = parseCube(await readFile(path.join(out, "grade-day.cube"), "utf8"));
    const mid = sampleCube(cube, [0.5, 0.5, 0.5]);
    assert.ok(mid[0] - mid[2] > 0.04, `red lifted: ${mid}`);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
  assert.deepEqual(compareLooks(base, base).apart, []);
});

test("calibration: the look clips recover their known answers", { skip: mediaSkip(ffmpegMissing()), timeout: 120_000 }, async () => {
  const report = await calibrateMeasures({ clips: ["look-chart", "look-hues", "look-key"] });
  for (const measure of ["look.value", "look.colour", "look.grade", "look.hues", "look.key_direction", "look.vignette", "look.ink"]) {
    const entry = report.measures.find((item) => item.measure === measure);
    assert.equal(entry?.status, "pass", `${measure}: ${JSON.stringify(entry)}`);
  }
});
