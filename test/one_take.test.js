// Record the video (src/studio/pages/one-take-logic.js): one recording, the
// teleprompter stepping through the scenes; each scene's last attempt is kept.
import test from "node:test";
import assert from "node:assert/strict";
import { oneTakeKey, runMarks, startRun, stepRun } from "../src/studio/pages/one-take-logic.js";

test("→, space and Enter go on, R redoes, Esc stops; a key with a modifier does nothing", () => {
  assert.deepEqual(["ArrowRight", " ", "Enter", "r", "R", "Escape", "x"].map((key) => oneTakeKey({ key })), ["next", "next", "next", "redo", "redo", "stop", null]);
  assert.equal(oneTakeKey({ key: "r", metaKey: true }), null);
});

test("a run keeps each scene's last attempt, in scene order, and stops after the last scene", () => {
  let run = startRun(["hook", "what", "setup"], 0);
  run = stepRun(run, "next", 10);   // hook 0–10
  run = stepRun(run, "redo", 14);   // what fluffed at 10–14
  run = stepRun(run, "next", 30);   // what 14–30
  run = stepRun(run, "next", 50);   // setup 30–50, the last: stops
  assert.equal(run.done, true);
  assert.deepEqual(runMarks(run), [{ scene: "hook", start: 0, end: 10 }, { scene: "what", start: 14, end: 30 }, { scene: "setup", start: 30, end: 50 }]);
  // Stopped early: the scenes reached are kept; a redo stopped on keeps nothing for that scene.
  let early = stepRun(startRun(["a", "b", "c"], 0), "next", 5);
  early = stepRun(early, "stop", 9);
  assert.deepEqual(runMarks(early), [{ scene: "a", start: 0, end: 5 }, { scene: "b", start: 5, end: 9 }]);
  assert.deepEqual(stepRun(stepRun(startRun(["a"], 0), "redo", 3), "next", 3).attempts.length, 2);
  assert.deepEqual(runMarks(stepRun(stepRun(startRun(["a"], 0), "redo", 3), "next", 3)), []);
});
