import assert from "node:assert/strict";
import test from "node:test";
import { resolveModule } from "@launchclip/core/modules.mjs";
import { validateStory } from "@launchclip/core/story.mjs";

const story = (scene) => ({
  schema: "launchclip.story.v1", title: "t", lane: "motion", format: { width: 1080, height: 1920, fps: 30, duration: 4 },
  brand: { colors: { bg: "#06070d", primary: "#fdb022", accent: "#46d4ff", ink: "#06070d", paper: "#f2eee6" }, fonts: { display: "anton", body: "space-grotesk", meta: "jetbrains-mono" } },
  scenes: [scene]
});
const scene = { id: "a", module: "stat-card", start: 0, end: 4, params: { value: "42%", label: "One", source: "Test data" } };

test("a scene with captions: false hides the captions while it plays; any other value is refused", () => {
  assert.equal(resolveModule(scene, story(scene)).hidesCaptions, false);
  const off = { ...scene, captions: false };
  assert.equal(resolveModule(off, story(off)).hidesCaptions, true);
  assert.deepEqual(validateStory(story(off)).errors, []);
  assert.match(validateStory(story({ ...scene, captions: true })).errors.join("\n"), /captions can only be false/);
});
