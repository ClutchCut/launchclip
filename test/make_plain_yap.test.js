import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { MODULES } from "@launchclip/core/catalog-c.mjs";
import { applyEditingStyle } from "@launchclip/core/edit-spec.mjs";
import { chooseEditingStyle, loadEditingStyle } from "../src/editing_style.js";
import { densityGate } from "../src/direction_guardrails.js";
import { needsNoModel, plainYapStory, quotedLabel, wordsWithTime, wordsWithoutPauses, writeLabel } from "../src/make/plain_yap.js";
import { coverageGate, directionGate, gateProfile, paceGate, renderPaceGate } from "../src/quality_gates.js";
import { checkStoryboard } from "../src/storyboard_planner.js";

const words = Array.from({ length: 40 }, (_, i) => ({ text: i % 8 === 7 ? "idea." : "one", start: i * 0.3, end: i * 0.3 + 0.28 }));
const story = () => plainYapStory({ label: "film one idea", words, format: { width: 1080, height: 1920, fps: 30, duration: 12 }, base: { src: "assets/take.mp4", fit: "cover" }, audio: { words: "NARRATION.json" } });

test("a yap, one-take, plain or raw request is a plain yap; a talking head and raw source footage are not", () => {
  const style = (prompt) => chooseEditingStyle(prompt, { lane: "footage-led" }).layout.id;
  for (const prompt of ["a yap about tax", "a one-take video", "make a raw video about tax", "a plain video of me"]) assert.equal(style(prompt), "plain-yap", prompt);
  assert.equal(style("a talking head about tax"), "talking-head");
  assert.equal(style("cut this raw footage into something"), "talking-head-edit");
  assert.equal(chooseEditingStyle("tax tips", { lane: "footage-led", reference: "plain-yap" }).layout.id, "plain-yap");
});

test("the label is the short quoted words, else the model's; only a quoted one needs no model", async () => {
  assert.equal(quotedLabel('plain yap, "this whole sentence is too long", "film one idea"'), "film one idea");
  assert.equal(needsNoModel('yap, "film one idea"'), true);
  assert.equal(needsNoModel("yap about tax"), false);
  assert.equal(needsNoModel('motion graphics, "film one idea"'), false);
  const client = (label) => ({ runStructured: async () => ({ value: { label } }) });
  assert.equal((await writeLabel({ client: client("start small."), prompt: "yap", text: "" })).label, "start small");
  await assert.rejects(writeLabel({ client: client("far too many words here"), prompt: "yap", text: "" }), /in quotes/);
});

test("a word Whisper gave no time shares its neighbour's, so it is captioned", () => {
  const w = (word, start, end) => ({ word, start, end });
  const timed = wordsWithTime({ segments: [{ words: [w(" um", 0, 0), w(" here.", 0, 1), w(" So", 2, 2), w(" my", 2, 2.4), w(" tip", 2.4, 3), w(" it", 3, 3), w(" ghost", 9, 9)] }] });
  assert.deepEqual(timed.map((word) => word.word), ["here.", "So", "my", "tip", "it"]);
  assert.deepEqual(timed.slice(1, 3), [w("So", 2, 2.2), w("my", 2.2, 2.4)]);
  assert.ok(timed.every((word, i) => word.end > word.start && (!i || word.start >= timed[i - 1].end)));
});

test("a word stretched over a pause ends where the silence starts", () => {
  const word = (start, end) => ({ word: "really", start, end });
  const quiet = [{ start_seconds: 6, end_seconds: 8 }];
  assert.deepEqual(wordsWithoutPauses([word(5.7, 8.1), word(5.9, 8.5), word(8.5, 9)], quiet), [word(5.7, 6), word(8, 8.5), word(8.5, 9)]);
});

test("the storyboard is the take, a still label and captions, and no gate asks it to move", async () => {
  const made = story();
  const checked = checkStoryboard(made, { words, tier: "guided" });
  assert.ok(checked.ok, checked.errors.join("\n"));
  const { story: styled } = applyEditingStyle(made, await loadEditingStyle("plain-yap"));
  assert.equal(styled.motion.feel, undefined);
  assert.equal(styled.audio.sound.sfx_density, 0);
  assert.equal(styled.audio.music, "none");
  assert.equal(made.scenes.length, 1);
  const model = MODULES["emphasis-caption"].resolve(made.scenes[0].params, { id: "label", start: 0, duration: 2.6, format: made.format, brand: made.brand });
  assert.equal(model.hidesCaptions, true);
  assert.deepEqual(model.events, []);

  const { profile } = gateProfile(styled);
  assert.equal(profile.id, "plain-yap");
  assert.equal(coverageGate({ resolved: checked.resolved ?? styled, words, map: null, profile, face: [[0, 12]] }).status, "passed");
  assert.equal((await directionGate({ project: ".", resolved: styled, words })).status, "skipped");
  assert.equal(densityGate(styled, { rects: [{}] }).status, "skipped");
  assert.equal(paceGate({ resolved: styled }).status, "skipped");
  assert.equal(renderPaceGate({ resolved: styled, motion: { duration_seconds: 12 } }).status, "skipped");
});

test("the talking head style keeps its own spec", async () => {
  const layout = JSON.parse(await readFile(new URL("../kit/layouts/talking-head.json", import.meta.url), "utf8"));
  assert.equal(layout.edit.motion.feel.kicks.auto, true);
  assert.equal(layout.edit.sound.music, "house");
});
