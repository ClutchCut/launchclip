import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { chooseScriptPlan, scriptRuleLines } from "@launchclip/core/script-formats.mjs";
import { applySequenceDefaults, directionJson, validateDirection } from "@launchclip/core/direction.mjs";
import { runCli } from "../src/cli.js";
import { ensureCallToAction, scriptInstructions, scriptSchema } from "../src/make/script.js";
import { fakeInventory, PROMPT } from "./helpers/make_fakes.js";
import { animaticAdapters } from "./helpers/finish_offline.js";
import { recordedRun } from "./helpers/make_recorded_run.js";

const plan = (prompt, overrides) => chooseScriptPlan({ prompt, duration: 30, aspect: "9:16", ...overrides });
const potter = "A quiet portrait of a potter trimming a bowl";
const ferry = "A slow observational film of the last ferry crossing";

test("the experience determines the structure before a portrait aspect supplies a list", () => {
  for (const [prompt, skeleton, wpm] of [
    [potter, "observation", 135], [ferry, "observation", 135],
    ["Calm food recipe in the kitchen", "demonstration", 135],
    ["Why does bread rise? A 30-second lesson", "misconception-first", 150],
    ["A quiet science lesson on the moon", "misconception-first", 135],
    ["Launch our app for invoice approvals", "launch", 150],
    ["A deadpan comedy about cancelling a meeting", "reversal", 135]
  ]) {
    const result = plan(prompt);
    assert.deepEqual([result.skeleton, result.wpm], [skeleton, wpm], prompt);
    if (result.creative.skeleton) {
      assert.doesNotMatch(scriptRuleLines(result).join(" "), /Exactly one call to action|Share line:/);
      assert.doesNotMatch(scriptInstructions(result), /sharp call-out|Save this/);
      assert.doesNotMatch(scriptSchema(result).properties.post_caption.description, /Save this/);
      assert.equal(ensureCallToAction({ narration: "The wheel stops." }, result).added, null);
    }
  }
  const pinned = plan(potter, { format: "short-form", skeleton: "call-out-pas", pace: "fast" });
  assert.deepEqual([pinned.format, pinned.skeleton, pinned.pace], ["short-form", "call-out-pas", "fast"]);
  assert.equal(pinned.creative.pace, "fast");
  const science = scriptInstructions(plan("Why does bread rise? For food science students"));
  assert.match(science, /Viewer: food science students/);
  assert.doesNotMatch(science, /16-year-old/);
  assert.equal(plan("A recipe for beginner bakers").creative.audience, "beginner bakers");
  assert.equal(ensureCallToAction({ narration: "The wheel stops." }, plan(potter, { goal: "convert" })).added, "Try it today.");
});

test("make CLI takes a judged concept through the playable plan offline", async (t) => {
  const sequence = {
    subject: "ledger", place: "one desk", entry: "payout", change: "match the invoice", exit: "closed ledger",
    camera: "hold", edit: "cut after the match", type: "amount first", sound: "one click", mix: { music: "out" }
  };
  const direction = { schema: "launchclip.direction-map.v1", sections: [{ id: "desk", sequence, lines: [
    { words: [0, 4], intent: "hook", treatment: "insert", scenes: ["s1"] },
    { words: [5, 11], intent: "claim", treatment: "insert", scenes: ["s2"] },
    { words: [12, 14], intent: "cta", treatment: "insert", scenes: ["s3"] }
  ] }] };
  const fixture = await recordedRun({ screenshots: [], direction });
  t.after(fixture.cleanup);
  const make = { env: {}, client: fixture.model, inventory: fakeInventory,
    finishAdapters: { ...animaticAdapters(), renderer() { assert.fail("unexpected render"); } } };
  const args = ["make", PROMPT, "--assets", fixture.assets, "--voice", "test", "--music", "synth", "--sfx", "kit",
    "--reference", "none", "--research", "off", "--stop-after", "storyboard", "--out", fixture.project, "--json"];
  await assert.rejects(runCli(args, { stdout: { write() {} }, stderr: { write() {} }, productionAdapters: { make } }), { exitCode: 3 });
  const read = async (name) => readFile(path.join(fixture.project, name), "utf8");
  const report = JSON.parse(await read("MAKE.json"));
  assert.equal(report.status, "awaiting-approval");
  assert.equal(report.creative.approach, "promotion");
  assert.equal(report.concept.status, "done");
  assert.match(await read("BRIEF.md"), /Paper and a soft click/);
  const story = JSON.parse(await read("storyboard.json"));
  assert.equal(story.camera.mode, "cuts");
  assert.equal(story.scenes[0].sound.music, "out");
  assert.equal(JSON.parse(await read("DIRECTION.json")).sections[0].sequence.place, "one desk");
  assert.ok(JSON.parse(await read("PLAYER-MANIFEST.json")).files.length);
});

test("make CLI chooses a restrained treatment for a ferry without overriding a named look or pace", async (t) => {
  for (const named of [false, true]) {
    const fixture = await recordedRun({ screenshots: [] });
    t.after(fixture.cleanup);
    const inventory = async (dir) => {
      const files = await fakeInventory(dir);
      files.entries = files.entries.filter((entry) => entry.role === "screen-recording");
      return files;
    };
    const make = { env: {}, client: fixture.model, inventory, finishAdapters: animaticAdapters() };
    const args = ["make", ferry, "--assets", fixture.assets, "--voice", "test", "--music", "synth", "--sfx", "kit",
      "--concepts", "off", "--reference", "none", "--research", "off", "--stop-after", "storyboard", "--out", fixture.project, "--json"];
    if (named) args.push("--style", "bold-creator", "--pace", "fast");
    await assert.rejects(runCli(args, { stdout: { write() {} }, stderr: { write() {} }, productionAdapters: { make } }), { exitCode: 3 });
    const report = JSON.parse(await readFile(path.join(fixture.project, "MAKE.json"), "utf8"));
    assert.equal(report.script.plan.skeleton, "observation");
    assert.equal(report.script.plan.pace, named ? "fast" : "calm");
    assert.equal(report.style.name, named ? "bold-creator" : "warm-documentary");
    if (!named) assert.equal(report.editing_style.id, null);
  }
});

test("sequence direction survives serialization and fills only open choices", () => {
  const sequence = {
    subject: "the bowl", place: "rim left, side light", entry: "a rough foot", change: "the blade lifts a ribbon",
    exit: "a smooth foot", camera: "hold", edit: "stay until the ribbon breaks", type: "maker credit",
    sound: "scrape", mix: { space: "room", focus: "fx" }
  };
  const lines = [{ words: [0, 1], intent: "hook", treatment: "dress", scenes: ["bowl"] }];
  const map = { schema: "launchclip.direction-map.v1", sections: [{ id: "s1", lines }] };
  const story = { lane: "motion", scenes: [{ id: "bowl", sound: { focus: "voice" } }] };
  const original = structuredClone(story);
  applySequenceDefaults(story, map);
  assert.deepEqual(story, original);
  map.sections[0].sequence = sequence;
  const copy = JSON.parse(directionJson(map));
  assert.deepEqual(validateDirection(copy).errors, []);
  applySequenceDefaults(story, copy);
  assert.deepEqual(story.camera, { mode: "cuts" });
  assert.equal(story.motion.feel, false);
  assert.deepEqual(story.scenes[0].sound, { focus: "voice", space: "room" });
  story.camera.mode = "world";
  story.motion.feel = "steady";
  story.scenes[0].in = { type: "push", dur: 0.4 };
  const explicit = structuredClone(story);
  applySequenceDefaults(story, copy);
  assert.deepEqual(story, explicit);
  sequence.mix.prelap = 0.5;
  sequence.camera = "spin";
  assert.match(validateDirection(map).errors.join(" "), /sequence.camera.*sequence.mix.prelap/);
});
