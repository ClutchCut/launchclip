import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { chooseScriptPlan, scriptRuleLines } from "@launchclip/core/script-formats.mjs";
import { runCli } from "../src/cli.js";
import { ensureCallToAction } from "../src/make/script.js";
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
    ["Why does bread rise?", "misconception-first", 150],
    ["A quiet science lesson on the moon", "misconception-first", 135],
    ["Launch our app for invoice approvals", "launch", 150],
    ["A deadpan comedy about cancelling a meeting", "reversal", 135]
  ]) {
    const result = plan(prompt);
    assert.deepEqual([result.skeleton, result.wpm], [skeleton, wpm], prompt);
    if (result.creative.skeleton) {
      assert.doesNotMatch(scriptRuleLines(result).join(" "), /Exactly one call to action|Share line:/);
      assert.equal(ensureCallToAction({ narration: "The wheel stops." }, result).added, null);
    }
  }
  const pinned = plan(potter, { format: "short-form", skeleton: "call-out-pas", pace: "fast" });
  assert.deepEqual([pinned.format, pinned.skeleton, pinned.pace], ["short-form", "call-out-pas", "fast"]);
  assert.equal(plan("A recipe for beginner bakers").creative.audience, "beginner bakers");
  assert.equal(ensureCallToAction({ narration: "The wheel stops." }, plan(potter, { goal: "convert" })).added, "Try it today.");
});

test("make CLI takes a judged concept through the playable plan offline", async (t) => {
  const fixture = await recordedRun({ screenshots: [] });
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
  assert.ok(JSON.parse(await read("PLAYER-MANIFEST.json")).files.length);
});
