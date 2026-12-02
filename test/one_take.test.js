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

test("talking over it live reads prompts, not the script; doing it reads short steps", async () => {
  const { bullets, steps } = await import("../src/studio/pages/one-take-logic.js");
  assert.deepEqual(bullets("Open Claude Code in an empty folder and paste this one line. That's the whole setup."), ["Open Claude Code in an empty…", "That's the whole setup."]);
  assert.deepEqual(steps("Claude Code in an empty folder: type the setup line; the steps scroll by; click the studio link."), ["Claude Code in an empty folder: type the setup line", "the steps scroll by", "click the studio link"]);
  assert.deepEqual(steps(""), []);
});

test("Screen + camera on a computer: the screens first, then the voice over them; on a phone, one take of the camera", async () => {
  const { screenLabel, screenStep } = await import("../src/studio/pages/storyboard-steps.js");
  const card = (scene, more = {}) => ({ source: "film", take: null, capture: { scene, screen: true, ...more } });
  const cards = [card("a"), card("b", { voice: "t4" }), { source: "film", take: { id: "t1" }, capture: { scene: "c", screen: true } }, { source: "film", take: null, capture: { scene: "d" } }];
  // A voice waiting comes first, whatever screens are left; then the screens.
  assert.deepEqual(screenStep(cards, { computer: true }), { action: "voices", cards: [cards[1]], label: "Add your voice (1 scene)" });
  assert.deepEqual(screenStep([cards[0], cards[2]], { computer: true }), { action: "screens", cards: [cards[0]], label: "Record the screen (1 scene)" });
  assert.equal(screenStep(cards, { computer: false }).label, "Record the video (2 scenes)");
  assert.equal(screenStep([cards[2], cards[3]], { computer: true }), null);
  assert.deepEqual([screenLabel(cards[0], true), screenLabel(cards[1], true), screenLabel(cards[0], false)], ["Record the screen", "Add your voice", "Record on a computer, or tap to add the recording"]);
});
