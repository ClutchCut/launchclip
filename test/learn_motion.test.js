// The motion layer of a learned style (src/learn/motion.js, docs/LEARNED_STYLES_RFC.md
// §4.3, §4.4, §4.6, §4.7): the camera path, construction classes, the
// learned section and its template, its calibration clips, and a round trip
// through two short renders whose camera grammar is known.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { cameraGrammarErrors } from "@launchclip/core/grammar.mjs";
import { cameraPathAccumulator, cameraPathEvents, constructionFeatures, constructionOf, driftAmplitude, frameClass, learnMotion, learnMotionFromRecords, MOTION_CALIBRATION_CLIPS, MOTION_MEASURES } from "../src/learn/motion.js";
import { CALIBRATION_CLIPS, calibrateMeasures, paintedScene, UNCALIBRATED } from "../src/style_calibrate.js";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// A calibration report where every measure with a clip passes (blink and lead have none).
const ALL_PASS = { measures: [...new Set(Object.values(MOTION_MEASURES).flat())].map((measure) => ({ measure, status: UNCALIBRATED.includes(measure) ? "unreliable" : "pass" })) };

// Grey 144 × 256 frames of the painted scene, viewed from (x, y) px at 1080.
function greyFrame(x, y) {
  const scene = paintedScene(1), w = 144, h = 256, s = 360 / 144, out = Buffer.alloc(w * h);
  for (let py = 0; py < h; py += 1) for (let px = 0; px < w; px += 1) {
    const [r, g, b] = scene((px + 0.5) * s + x / 3, (py + 0.5) * s + y / 3);
    out[py * w + px] = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
  }
  return out;
}

test("the camera path finds a glide's length, travel and shape, with the hold around it still", () => {
  const acc = cameraPathAccumulator(144, 256, 30);
  const ease = (p) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, p)));
  for (let n = 0; n < 60; n += 1) acc.push(greyFrame(300 * ease((n - 15) / 20), 0));
  const path = acc.finish();
  assert.equal(path.glides.length, 1, JSON.stringify(path.glides));
  assert.ok(Math.abs(path.glides[0].frames - 20) <= 2, JSON.stringify(path.glides[0]));
  assert.ok(Math.abs(path.glides[0].travel - 300 / 1080) <= 0.03);
  assert.ok(Math.abs(path.glides[0].peak - 0.5) <= 0.06);
  assert.equal(path.kicks.length, 0);
  assert.ok(path.float.px_a_frame <= 0.03, JSON.stringify(path.float));
  assert.equal(path.idle.share, 0);
});

test("camera path events: a kick flips every frame, a cut ends a run, a slow float stays in the hold", () => {
  const still = () => ({ dx: 0, dy: 0, tracked: true });
  const kick = [12, -10, 8, -6, 4, -2, 1].map((v) => ({ dx: v, dy: -0.6 * v, roll: v / 10, tracked: true }));
  const pairs = [...Array.from({ length: 20 }, still), ...kick, ...Array.from({ length: 20 }, still), { blocked: true }, ...Array.from({ length: 10 }, () => ({ dx: 8, dy: 0, tracked: true })), ...Array.from({ length: 10 }, still)];
  const windows = Array.from({ length: pairs.length }, (_, end) => ({ end, dx: 1.5, dy: 0, idle: 0 })).filter((w) => w.end >= 15);
  const events = cameraPathEvents(pairs, windows);
  assert.deepEqual(events.kicks.map((k) => k.frames), [7]);
  assert.equal(events.glides.length, 1);
  assert.equal(events.glides[0].frames, 10);
  // Windows over the kick or the glide are not held; the rest float at 0.1 px a frame.
  assert.ok(Math.abs(events.float.px_a_frame - 0.1) < 1e-9);
});

test("drift amplitude inverts the world camera's wave", () => {
  // camera-world.mjs: x = A sin(ωx t), y = 0.7 A sin(ωy t), whole cycles in the video.
  const A = 14, duration = 14, period = 11, wx = 2 * Math.PI / 14, wy = 2 * Math.PI / 7;
  let sum = 0;
  const frames = duration * 30;
  for (let n = 0; n < frames; n += 1) {
    const t = n / 30;
    sum += (A * wx * Math.cos(wx * t) / 30) ** 2 + (0.7 * A * wy * Math.cos(wy * t) / 30) ** 2;
  }
  assert.ok(Math.abs(driftAmplitude(Math.sqrt(sum / frames), { period, duration }) - A) < 0.2);
});

test("construction features tell flat drawing, footage and a screen apart", () => {
  const frame = (fill) => { const width = 120, height = 200, data = Buffer.alloc(width * height * 3); for (let i = 0; i < width * height; i += 1) data.set(fill(i % width, Math.floor(i / width)), i * 3); return { width, height, data }; };
  const drawn = constructionFeatures(frame((x, y) => (Math.hypot(x - 60, y - 100) < 40 ? [214, 120, 88] : [232, 220, 196])));
  assert.ok(drawn.flat > 0.8 && drawn.colours <= 3);
  assert.equal(frameClass({ ...drawn, lines: 0 }), "drawn");
  let seed = 7;
  const noise = () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };
  const footage = constructionFeatures(frame((x, y) => [80 + 60 * Math.sin(x / 9) + 40 * noise(), 90 + 50 * Math.cos(y / 7) + 40 * noise(), 70 + 40 * noise()]));
  assert.ok(footage.flat < 0.05 && footage.colours >= 80, JSON.stringify(footage));
  assert.equal(frameClass({ ...footage, lines: 0 }), "footage");
  assert.equal(frameClass({ flat: 0.6, shaded: 0.03, detail: 0.2, colours: 14, lines: 8 }), "screen");
  // A video whose frames split is mixed, with how sure.
  const split = constructionOf([...Array(5).fill({ ...footage, lines: 0 }), ...Array(5).fill({ ...drawn, lines: 0 })]);
  assert.equal(split.class, "mixed");
});

const record = (id, over = {}) => ({
  id, duration_seconds: 30,
  cuts: { count: 6, per_minute: 12, shots: [4, 5, 6, 5, 4, 3, 3], detected: 6 },
  transitions: { per_minute: 14, kinds: { cut: 6, whip: 1 }, seconds: [0.3] },
  camera: { tracker_moving_share: 0.6, push_ins: [{ rate: 0.2, seconds: 3 }], zoom_kicks: 1, path_moving_share: 0.62, tracked_share: 0.9, glides: [{ frames: 24, travel: 0.4, peak: 0.5 }, { frames: 30, travel: 0.6, peak: 0.48 }], kicks: [{ frames: 7, roll: 1.2, amplitude: 20 }], pans: 0, float: { px_a_frame: 0.005, windows: 300 } },
  acting: { idle_share: 0.05, windows: 300 },
  construction: { class: "drawn", confidence: 0.95, frames: { drawn: 19, footage: 1 }, features: {} },
  ...over
});

test("a set's rules, habits and splits, and a template in the shape a story sets", () => {
  const records = [...Array.from({ length: 9 }, (_, i) => record(`v${i}`)), record("v9", { camera: { ...record("v9").camera, float: { px_a_frame: 0.4, windows: 300 }, kicks: [] } })];
  // Half the set uses dissolves: dropped and listed.
  for (const r of records.slice(0, 5)) r.transitions.kinds.dissolve = 1;
  const out = learnMotionFromRecords(records, { calibration: ALL_PASS });
  assert.equal(out.schema, "launchclip.motion-layer.v1");
  const rule = (id) => out.rules.find((entry) => entry.id === id);
  assert.deepEqual(rule("float"), { id: "float", says: "no hand-held float", count: 9, of: 10, rule: "rule" });
  assert.equal(rule("kicks").rule, "rule");
  assert.equal(rule("construction").says, "built as drawn");
  assert.ok(!rule("transition.dissolve"));
  assert.ok(out.contradictions.some((entry) => entry.id === "transition.dissolve" && entry.kind === "split" && entry.dropped));
  const { camera } = out.template.motion.grammar;
  assert.deepEqual(camera, { drift: "none", creep: 0.002, glide: { min: 24, max: 30 }, cut: { frame: 0.6 }, kick: { frames: 7, roll: 1.2 } });
  assert.deepEqual(cameraGrammarErrors(camera), []);
  assert.deepEqual(out.template.motion.acting, { profile: "still" });
  // Blink and lead have no clip: always unreliable, never a rule.
  assert.ok(out.unreliable.includes("blink") && out.unreliable.includes("lead"));
  assert.ok(!out.thin);
});

test("a measure calibration marks unreliable stays out of the rules and the template", () => {
  const calibration = { measures: ALL_PASS.measures.map((m) => (m.measure === "motion.glides" ? { ...m, status: "unreliable" } : m)) };
  const out = learnMotionFromRecords([record("a"), record("b"), record("c")], { calibration });
  assert.ok(out.unreliable.includes("glide_frames"));
  assert.ok(!out.rules.some((entry) => entry.id === "glides"));
  assert.equal(out.template.motion.grammar.camera.glide, undefined);
  assert.equal(out.ranges.glide_frames, undefined);
  assert.equal(out.thin, true);
  // No calibration report: nothing is trusted.
  const blind = learnMotionFromRecords([record("a")]);
  assert.deepEqual(blind.rules, []);
  assert.deepEqual(blind.template.motion.grammar.camera, {});
});

test("a rule named for an unreliable measure is not learned: motion.cuts unreliable, no cuts rule and no cut in the template", () => {
  const calibration = { measures: [...ALL_PASS.measures, { measure: "motion.cuts", status: "unreliable" }] };
  // Every video one continuous shot: without the guard this became "plays as one continuous shot (no hard cuts)".
  const still = (id) => record(id, { cuts: { count: 0, per_minute: 0, shots: [30], detected: 0 } });
  const out = learnMotionFromRecords(Array.from({ length: 10 }, (_, i) => still(`v${i}`)), { calibration });
  assert.ok(!out.rules.some((entry) => entry.id === "cuts"));
  assert.equal(out.template.motion.grammar.camera.cut, undefined);
  // The same set with motion.cuts passing keeps the rule.
  const trusted = learnMotionFromRecords(Array.from({ length: 10 }, (_, i) => still(`v${i}`)), { calibration: { measures: [...ALL_PASS.measures, { measure: "motion.cuts", status: "pass" }] } });
  assert.equal(trusted.rules.find((entry) => entry.id === "cuts")?.says, "plays as one continuous shot (no hard cuts)");
});

test("every clip the motion layer calibrates on exists", () => {
  const names = new Set(CALIBRATION_CLIPS.map((clip) => clip.name));
  assert.deepEqual(MOTION_CALIBRATION_CLIPS.filter((name) => !names.has(name)), []);
});

test("calibration: glides, a kick, a float, an idle figure and the construction clips", { skip: mediaSkip(ffmpegMissing()), timeout: 300_000 }, async () => {
  const report = await calibrateMeasures({ clips: ["still-grain", "glide-23", "glide-23-early", "shake-7", "float", "breathe", "construction-drawn", "construction-footage", "construction-screen"] });
  const status = Object.fromEntries(report.measures.map((entry) => [entry.measure, entry.status]));
  for (const measure of ["motion.glides", "motion.kicks", "motion.kick_roll", "motion.float", "acting.idle", "construction"]) assert.equal(status[measure], "pass", `${measure}: ${JSON.stringify(report.measures.find((entry) => entry.measure === measure))}`);
});

// Two short world-camera stories from the camera-grammar example: A with no
// float at all (drift "none", and the scenes' hold drift off) and 72-frame
// glides, B with a 14 px float and 90-frame glides. Rendered with
// HyperFrames at 540 × 960, learned back, and compared with what was set.
const browser = process.env.HYPERFRAMES_BROWSER_PATH || existsSync(path.join(os.homedir(), ".cache", "hyperframes")) ? false : "no HyperFrames browser";
test("round trip: a story's camera grammar is learned back from its render", { skip: mediaSkip(ffmpegMissing() || browser), timeout: 600_000 }, async () => {
  const work = mkdtempSync(path.join(os.tmpdir(), "launchclip-learn-motion-"));
  try {
    const source = JSON.parse(readFileSync(path.join(ROOT, "examples/story/camera-grammar-9x16/storyboard.json"), "utf8"));
    const story = (camera, bounds, holdDrift) => {
      const scenes = source.scenes.slice(0, 3).map((scene, i) => {
        const { hits, ...rest } = scene;
        return { ...rest, start: bounds[i], end: bounds[i + 1], ...(i ? { in: { type: "pan", dur: 0.75, direction: "right" } } : {}), ...(holdDrift ? {} : { ambient: { drift: false } }) };
      });
      const { overlays, ending, audio, ...rest } = source;
      return { ...rest, format: { ...source.format, width: 540, height: 960, duration: bounds.at(-1) }, motion: { grammar: { base: "editorial", camera } }, scenes };
    };
    const runs = { a: story({ drift: "none", glide: { min: 72, max: 72 } }, [0, 3, 6.5, 10], false), b: story({ drift: 14, glide: { min: 90, max: 90 } }, [0, 4, 9, 14], true) };
    const learned = {};
    for (const [id, storyboard] of Object.entries(runs)) {
      const dir = path.join(work, id);
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, "storyboard.json"), JSON.stringify(storyboard));
      const out = path.join(dir, `${id}.mp4`);
      const run = spawnSync(process.execPath, [path.join(ROOT, "bin/launchclip.js"), "finish", dir, "--renderer", "hyperframes", "--quality", "draft", "--music", "none", "--sfx", "off", "--out", out], { encoding: "utf8" });
      assert.ok(existsSync(out), run.stderr.slice(-2000));
      learned[id] = await learnMotion({ dir, videos: [{ id, path: `${id}.mp4` }] }, { calibration: ALL_PASS });
    }
    const a = learned.a.template.motion.grammar.camera, b = learned.b.template.motion.grammar.camera;
    assert.equal(a.drift, "none", JSON.stringify(learned.a.ranges.drift));
    // The kit's camera eases power3.inOut: its slowest first and last frames
    // fall under the path's 0.3 px floor, so a glide reads up to 20% short.
    for (const [glide, frames] of [[a.glide, 72], [b.glide, 90]]) {
      assert.ok(glide.min >= frames * 0.8 && glide.max <= frames * 1.1, JSON.stringify(glide));
    }
    assert.ok(Math.abs(b.drift - 14) <= 14 * 0.25, JSON.stringify(b));
    for (const id of ["a", "b"]) assert.equal(learned[id].construction.class, "drawn");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
