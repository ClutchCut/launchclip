// A footage-led plan stays a valid story after tooling takes a scene out of
// it. From a real run: the planner kept a plan with a scene left out, and
// make then failed it on "scenes[0].sound.into: the first scene has no cut
// into it" and "direction.moments: … is not a scene id", findings about the
// scene that was gone.
import assert from "node:assert/strict";
import test from "node:test";
import { validateStory } from "@launchclip/core/story.mjs";
import { checkStoryboard, tidyAfterDrop } from "../src/storyboard_planner.js";

const brand = { colors: { bg: "#0b1020", primary: "#ff7a59", accent: "#7ce7ff", ink: "#0b1020", paper: "#f5f1ea" }, fonts: { display: "inter", body: "inter", meta: "jetbrains-mono" } };
// "bad" cannot be drawn (its steps are too close), so over a recording it is left out.
const bad = (id, start) => ({ id, module: "punch-in", track: 0, insert: true, start, end: start + 3, energy: 1, params: { steps: [{ at: 0.2, scale: 1.1 }, { at: 0.3, scale: 1.2 }] } });
const ok = (id, start, sound) => ({ id, module: "punch-in", track: 0, insert: true, start, end: start + 3, energy: 1, params: {}, ...(sound ? { sound } : {}) });
const story = (scenes, moments) => ({ schema: "launchclip.story.v1", lane: "footage-led", format: { width: 1080, height: 1920, fps: 30, duration: 20 }, brand, base: { src: "assets/recording.mp4" }, ...(moments ? { direction: { moments } } : {}), scenes });

test("checkStoryboard: a first scene left out takes the cut into the next one with it, and its place in the moments", () => {
  const plan = story([bad("opener", 1), ok("middle", 6, { into: "riser" }), ok("closer", 11)], ["opener", "middle"]);
  assert.deepEqual(validateStory(plan).errors, [], "the plan is a valid story before anything is left out");
  const checked = checkStoryboard(plan, { tier: "tooling" });
  assert.equal(checked.ok, true, checked.errors.join("\n"));
  assert.deepEqual(checked.storyboard.scenes.map((scene) => [scene.id, scene.sound]), [["middle", undefined], ["closer", undefined]]);
  assert.deepEqual(checked.storyboard.direction.moments, ["middle"]);
  assert.deepEqual(validateStory(checked.storyboard).errors, [], "and still one after");
  for (const expected of [/^params: tooling left opener \(punch-in\) out/, /^sound: tooling took into off middle \(it is now the first scene\)$/, /^direction: tooling took opener off direction\.moments/]) assert.ok(checked.warnings.some((line) => expected.test(line)), `${expected}\n${checked.warnings.join("\n")}`);
});

test("checkStoryboard: a last scene left out takes the tail of the one before, and moments left empty are removed", () => {
  const checked = checkStoryboard(story([ok("opener", 1), ok("middle", 6, { tail: 0.4 }), bad("closer", 11)], ["closer"]), { tier: "tooling" });
  assert.equal(checked.ok, true, checked.errors.join("\n"));
  assert.deepEqual(checked.storyboard.scenes.map((scene) => [scene.id, scene.sound]), [["opener", undefined], ["middle", undefined]]);
  assert.equal(checked.storyboard.direction.moments, undefined);
  assert.deepEqual(validateStory(checked.storyboard).errors, []);
});

test("tidyAfterDrop: two scenes that now share a cut keep one lead, and a storyboard nothing was taken from is untouched", () => {
  // A middle scene is gone: "a" rings past the cut and "c" arrives before it.
  const joined = story([ok("a", 1, { tail: 0.4 }), ok("c", 11, { prelap: 0.3, into: "silence" }), ok("d", 15)]);
  assert.deepEqual(tidyAfterDrop(joined), ["sound: tooling took prelap off c (a now rings over the same cut)", "sound: tooling took into off c (a now rings over the same cut)"]);
  assert.deepEqual(validateStory(joined).errors, []);
  const whole = story([ok("a", 1), ok("b", 6, { into: "hit", prelap: 0.2 }), ok("c", 11)], ["b"]);
  const before = JSON.stringify(whole);
  assert.deepEqual(tidyAfterDrop(whole), []);
  assert.equal(JSON.stringify(whole), before);
});

test("finish's layout repair: a card dropped for covering the presenter leaves no reference behind", async () => {
  const { repairLayout } = await import("../src/finish.js");
  // The layout check says "on-face" covers the face; the repair has no room to move it, so it comes out.
  const plan = story([ok("opener", 1), { id: "on-face", module: "emphasis-caption", track: 1, start: 6, end: 9, energy: 1, params: { text: "Already here" }, sound: { tail: 0.3 } }], ["on-face", "opener"]);
  const layout = { status: "failed", findings: [{ severity: "error", rule: "subject-face", ids: ["on-face"], message: "on-face covers the presenter's face" }] };
  const ctx = { copy: plan, warnings: [] };
  const repaired = await repairLayout(ctx, layout, { resolveOptions: () => ({ words: [] }) });
  if (repaired.storyboard.scenes.some((scene) => scene.id === "on-face")) {
    // First pass leaves an untouched card in; the second takes it out, as finish's loop does.
    ctx.copy = repaired.storyboard;
    Object.assign(repaired, await repairLayout(ctx, layout, { resolveOptions: () => ({ words: [] }) }));
  }
  assert.deepEqual(repaired.storyboard.scenes.map((scene) => scene.id), ["opener"]);
  assert.deepEqual(repaired.storyboard.direction.moments, ["opener"]);
  assert.deepEqual(validateStory(repaired.storyboard).errors, []);
  assert.ok(repaired.changes.some((line) => /^direction: tooling took on-face off direction\.moments/.test(line)), repaired.changes.join("\n"));
});
