// launchclip style calibrate (docs/LEARNED_STYLES_RFC.md §5.2): clips drawn
// and encoded here, every measure marked pass or unreliable against a known
// answer. A subset runs here; the CLI runs them all.
import assert from "node:assert/strict";
import test from "node:test";
import { calibrateMeasures, UNCALIBRATED } from "../src/style_calibrate.js";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";

test("calibration: decode, a slow push-in, grain on a still, a 4-frame flash, ink width and palette", { skip: mediaSkip(ffmpegMissing()), timeout: 300_000 }, async () => {
  const report = await calibrateMeasures({ clips: ["patches", "still-grain", "push-in-0.15", "flash-4", "ink-5"] });
  const status = Object.fromEntries(report.measures.map((entry) => [entry.measure, entry.status]));
  for (const measure of ["decode", "motion.camera_track", "motion.transitions", "motion.zoom_kicks", "drawing.outline", "drawing.palette", "reference.palette", "drawing.fill"]) assert.equal(status[measure], "pass", `${measure}: ${JSON.stringify(report.measures.find((entry) => entry.measure === measure))}`);
  const push = report.measures.find((entry) => entry.measure === "motion.camera_track").checks.find((entry) => entry.clip === "push-in-0.15").measured;
  assert.equal(push.move.kind, "push-in");
  assert.ok(Math.abs(push.move.rate - 0.15) <= 0.03);
  // Mean-difference stillness reads moving grain as motion: marked unreliable, with the miss.
  const still = report.measures.find((entry) => entry.measure === "motion.stillness");
  assert.equal(still.status, "unreliable");
  assert.deepEqual(still.misses.map((entry) => entry.clip), ["still-grain"]);
  // A subset run lists only what it checked.
  assert.ok(!report.measures.some((entry) => UNCALIBRATED.includes(entry.measure)));
});

test("calibration: a hard cut between two framings of one toon-shaded 3D set is found by both cut detectors; a flash is not a cut", { skip: mediaSkip(ffmpegMissing()), timeout: 300_000 }, async () => {
  const report = await calibrateMeasures({ clips: ["cut-3d", "flash-4"] });
  for (const measure of ["motion.transitions", "motion.cuts"]) {
    const entry = report.measures.find((m) => m.measure === measure);
    assert.equal(entry.status, "pass", `${measure}: ${JSON.stringify(entry.misses)}`);
    assert.deepEqual(entry.checks.map((check) => check.clip).sort(), ["cut-3d", "flash-4"]);
  }
});

test("calibration: the script detectors and the drawn known-stems mix need no video", async () => {
  const report = await calibrateMeasures({ clips: ["script", "drawn-mix"] });
  const status = Object.fromEntries(report.measures.map((entry) => [entry.measure, entry.status]));
  for (const measure of ["script.mode", "script.ending", "script.moves.pivot", "sound.margin", "sound.ducking", "sound.duck_timing", "sound.dropout"]) assert.equal(status[measure], "pass", measure);
});
