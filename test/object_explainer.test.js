import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { objectExplainerExample } from "@launchclip/core/object-explainer.mjs";
import { resolveModule } from "@launchclip/core/modules.mjs";
import { planningPrompt } from "@launchclip/core/planning-prompt.mjs";
import { resolveStory, validateStory } from "@launchclip/core/story.mjs";
import { UI_KINDS } from "@launchclip/core/ui-runtime.mjs";
import { runMake } from "../src/make/index.js";
import { referenceSettings } from "../src/reference.js";
import { applyProjectStyle } from "../src/story_style.js";
import { testVoiceTimings } from "../src/voice/index.js";
import { assetsDir, fakeFinish, fakeInventory, fakeModel } from "./helpers/make_fakes.js";

const story = objectExplainerExample();
const { words } = testVoiceTimings(story.audio.narration.text, { speed: 1.1 });

test("the worked example is a valid story whose every anchor is a word it says", () => {
  assert.deepEqual(validateStory(story).errors, []);
  assert.equal(resolveStory(story, { words }).scenes.length, 3);
});

// The example uses element kinds and moves that arrive with the ui-scene objects.
test("the worked example's scenes draw", { skip: !UI_KINDS.includes("token") && "needs the ui-scene objects" }, () => {
  const resolved = resolveStory(story, { words });
  for (const scene of resolved.scenes) assert.doesNotThrow(() => resolveModule(scene, resolved), scene.id);
});

test("the planner gets the rules and the example with the style, and only then", () => {
  const prompt = (name) => planningPrompt({ lane: "motion", format: story.format, style: { name } });
  assert.match(prompt("object-explainer"), /## Object explainer[\s\S]*SPF 50 or SPF 30/);
  assert.doesNotMatch(prompt("signal-ui"), /SPF 50 or SPF 30/);
});

test("one line, a reference or a story's editing style each bring the whole kind of video", async (t) => {
  const assets = await assetsDir(), cwd = await mkdtemp(path.join(os.tmpdir(), "launchclip-object-explainer-"));
  t.after(() => Promise.all([assets, cwd].map((dir) => rm(dir, { recursive: true, force: true }))));
  const { model } = fakeModel();
  const report = await runMake("an object explainer about how to read a sunscreen label", { assets, voice: "test", music: "synth", candidates: "off", cwd, out: "video" }, { env: {}, client: model, inventory: fakeInventory, finish: fakeFinish([]), notice() {} });
  assert.equal(report.editing_style.id, "object-explainer");
  assert.equal(report.skeleton.id, "wrong-guess");
  assert.match(report.routing.reasons.join(), /1080×1920.*duration 75s/);
  assert.equal(report.style.name, "object-explainer");

  const settings = referenceSettings({ measured: { words_per_minute: 200 }, analysis: { format: "explainer", editing_style: "object-explainer" } });
  assert.equal(settings.skeleton, "wrong-guess");

  const styled = await applyProjectStyle({ ...story, style: undefined, brand: undefined }, { projectDir: cwd });
  assert.equal((styled.story ?? styled).brand.colors.bg, "#000000");
});
