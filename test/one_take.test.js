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

test("Screen + camera on a computer: step 1 the screens, step 2 the voice over them, then the scenes to camera; on a phone, one take of the camera", async () => {
  const { aimState, captureSteps, screenLabel, screenStep, stepCards } = await import("../src/studio/pages/storyboard-steps.js");
  const card = (scene, more = {}, steps = { screen: null, voice: false }) => ({ source: "film", take: null, capture: { scene, screen: true, ...more }, steps });
  const recorded = { take: "t4", start: 0, seconds: 17.5 };
  const cards = [card("a"), card("b", { voice: "t4" }, { screen: recorded, voice: false }), { source: "film", take: { id: "t1" }, capture: { scene: "c", screen: true }, steps: { screen: recorded, voice: true } }, { source: "film", take: null, capture: { scene: "d" } }];
  assert.deepEqual(captureSteps(cards), [
    { id: "screens", n: 1, label: "Record the screens", done: 2, total: 3 },
    { id: "voices", n: 2, label: "Add your voice", done: 1, total: 3 },
    { id: "camera", n: 3, label: "Film to camera", done: 0, total: 1 }]);
  assert.deepEqual(captureSteps([cards[3]]), []);
  // A planned scene that is part of a longer one names the same scene: it counts once.
  assert.equal(captureSteps([...cards, { source: "film", take: { id: "t2" }, capture: { scene: "d" } }, { ...cards[3] }])[2].total, 1);
  // The steps in order: the screens still to record first, then the voices whose screen is there, then the camera.
  assert.deepEqual(screenStep(cards, { computer: true }), { action: "screens", cards: [cards[0]], label: "1 · Record the screens (1 scene)" });
  assert.deepEqual(screenStep(cards.slice(1), { computer: true }), { action: "voices", cards: [cards[1]], label: "2 · Add your voice (1 scene)" });
  assert.deepEqual(screenStep(cards.slice(2), { computer: true }), { action: "camera", cards: [cards[3]], label: "3 · Film to camera (1 scene)" });
  assert.equal(screenStep(cards.slice(2, 3), { computer: true }), null);
  // A phone adds the voices over screens recorded on the computer first, then records the rest in one take of the camera.
  assert.deepEqual(screenStep(cards, { computer: false }), { action: "voices", cards: [cards[1]], label: "2 · Add your voice (1 scene)" });
  assert.equal(screenStep([cards[0], cards[2], cards[3]], { computer: false }).label, "Record the video (1 scene)");
  assert.deepEqual(stepCards(cards, "voices"), [cards[1]]);
  assert.deepEqual([screenLabel(cards[0], true), screenLabel(cards[1], true), screenLabel(cards[0], false)], ["Record the screen", "Add your voice", "Record on a computer, or tap to add the recording"]);
  // The clock against the aim: a fifth either way is about right.
  assert.deepEqual([aimState(10, 17), aimState(15, 17), aimState(20, 17), aimState(30, 17), aimState(5, 0)], ["under", "about right", "about right", "long", null]);
});

test("a recording is sent again when the studio cannot be reached or is busy, and the reason is said in words when it gives up", async () => {
  const { sendUntilSaved } = await import("../src/studio/pages/one-take-logic.js");
  const { uploadRetryDelay } = await import("../src/studio/pages/teleprompter-logic.js");
  const waits = [], wait = async (ms) => { waits.push(ms); };
  const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
  let n = 0;
  assert.deepEqual(await sendUntilSaved(async () => { n += 1; if (n === 1) throw new TypeError("Failed to fetch"); return n === 2 ? reply(503, {}) : reply(201, { id: "t9" }); }, uploadRetryDelay, wait), { id: "t9" });
  assert.deepEqual(waits, [2000, 5000]);
  await assert.rejects(sendUntilSaved(async () => { throw new TypeError("Failed to fetch"); }, uploadRetryDelay, wait), /the studio could not be reached/);
  // A refusal is not tried again.
  waits.length = 0;
  await assert.rejects(sendUntilSaved(async () => reply(400, { error: "no such scene" }), uploadRetryDelay, wait), /no such scene/);
  assert.deepEqual(waits, []);
});

test("Add your voice on the teleprompter talks over the scene's last screen recording not marked redo, voiced already or not", async () => {
  const { screenPassFor } = await import("../src/studio/pages/teleprompter-logic.js");
  const pass = (id, more = {}) => ({ id, pass: "screen", status: "assigned", video: "v", scenes: ["s"], ...more });
  const takes = [pass("t1"), pass("t2", { camera: { file: "x.cam.mp4", offset: 0 } }), pass("t3", { mark: "redo" }), pass("t4", { scenes: ["other"] }), { id: "t5", status: "assigned", video: "v", scenes: ["s"] }];
  assert.equal(screenPassFor(takes, "v", "s").id, "t2");
  assert.equal(screenPassFor(takes, "v", "nothing"), null);
  assert.equal(screenPassFor([pass("t9", { status: "unmatched" })], "v", "s"), null);
});

test("a Screen + camera scene is named in a few words, not its whole script", async () => {
  const { shortLabel } = await import("../src/studio/pages/storyboard-steps.js");
  assert.equal(shortLabel("LaunchClip is two things Claude Code uses. Skills, so Claude knows how to write the script."), "LaunchClip is two things Claude Code…");
  assert.equal(shortLabel("Open the studio.  Then\nwatch it."), "Open the studio");
  assert.equal(shortLabel(""), "");
});
