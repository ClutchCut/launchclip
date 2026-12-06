import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promptSettings } from "../src/format_card.js";
import { listFormats, runFormatCommand, saveFormat } from "../src/format_library.js";
import { referenceRules, runReferenceCommand } from "../src/reference.js";
import { yourFormatItems } from "../src/studio/catalogue.js";
import { runMake } from "../src/make/index.js";
import { PROMPT, assetsDir, fakeFinish, fakeInventory, fakeModel } from "./helpers/make_fakes.js";

// A made-up reference: every one of its own words is marked SECRET so a leak is easy to see.
const ANALYSIS = {
  summary: "SECRET summary of a cooking short.", format: "listicle", editing_style: "motion-graphics",
  hook: { visual: { kind: "the-thing-itself", describe: "SECRET pan close-up" }, spoken: { kind: "bold-claim", line: "SECRET nobody salts pasta right." }, text: null, agree: "SECRET agree", formula: "SECRET nobody [does the thing] right" },
  script: { strategy: "SECRET strategy.", beats: [{ role: "hook", start: 0, does: "states the mistake" }, { role: "point", start: 6, does: "names the first cause" }, { role: "payoff", start: 24, does: "shows the fix working" }] },
  visuals: "SECRET visuals.", motion: "SECRET motion.", captions: "SECRET captions.", voice: "SECRET voice.", music: "Not heard.", effects: "SECRET effects.",
  why_it_may_work: ["SECRET guess."], borrow: ["One object a point"], leave: ["SECRET catchphrase"]
};
const MEASURED = { duration_seconds: 30, width: 1080, height: 1920, words_per_minute: 190, shot_seconds: 1.2, still_share: 0.05, camera_moves_per_min: 20, hook_events: 5 };
const breakdown = (analysis = ANALYSIS) => ({ schema: "launchclip.breakdown.v1", id: "pan-cook-123", source: { url: "https://example.com/v/123", platform: "tiktok", account: "pan-cook", caption: "SECRET caption", metrics: { views: 9 }, outlier: 7.4 }, measured: MEASURED, notes: [], transcript: [{ start: 0, end: 2, text: "SECRET nobody salts pasta right." }], analysis });

async function setUp(t, analysis) {
  const root = await mkdtemp(path.join(os.tmpdir(), "launchclip-formats-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = path.join(root, "niches", "cooking", "references", "pan-cook-123");
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, "BREAKDOWN.json"), JSON.stringify(breakdown(analysis)));
  return { root, folder, env: { LAUNCHCLIP_HOME: path.join(root, "home") }, flags: { dir: path.join(root, "niches") } };
}

test("format save keeps a checked reference's structure and measures, and none of its words", async (t) => {
  const { folder, env, flags } = await setUp(t);
  const { id, file, card, prompt } = await saveFormat(folder, flags, env);
  assert.equal(id, "listicle-motion-graphics-cooking");
  assert.equal(file, path.join(env.LAUNCHCLIP_HOME, "formats", id, "card.json"));
  const saved = await readFile(file, "utf8");
  assert.doesNotMatch(saved, /SECRET/);
  assert.deepEqual(card.hook, { visual: "the-thing-itself", spoken: "bold-claim", text: null });
  assert.deepEqual(card.beats, [{ role: "hook", does: "states the mistake", at: 0 }, { role: "point", does: "names the first cause", at: 0.2 }, { role: "payoff", does: "shows the fix working", at: 0.8 }]);
  assert.deepEqual([card.aspect, card.duration, card.pace], ["9:16", 30, "fast"]);
  assert.deepEqual(card.provenance, { reference: "pan-cook-123", url: "https://example.com/v/123", account: "pan-cook", outlier: 7.4, subject: "cooking", saved_at: card.provenance.saved_at });
  assert.match(prompt, /\(format card: listicle-motion-graphics-cooking\)\..* About: $/);
  // By id as well as by folder; the same reference saved again keeps its card.
  assert.equal((await saveFormat("pan-cook-123", flags, env)).id, id);
  assert.deepEqual((await runFormatCommand("list", null, flags, env)).formats.map((entry) => entry.id), [id]);
});

test("format save refuses a reference whose analysis is not checked", async (t) => {
  const { folder, env, flags } = await setUp(t, null);
  await assert.rejects(saveFormat(folder, flags, env), /not ready/);
  await assert.rejects(saveFormat("no-such-reference", flags, env), /not a breakdown folder/);
});

test("a prompt naming a saved card pins its settings and carries its beats, as --reference does", async (t) => {
  const { folder, env, flags } = await setUp(t);
  const { prompt } = await saveFormat(folder, flags, env);
  const pinned = promptSettings(`${prompt}why we get hiccups`, { env });
  assert.equal(pinned.card.id, "listicle-motion-graphics-cooking");
  assert.deepEqual(pinned.settings, { skeleton: "countdown", aspect: "9:16", duration: 30, pace: "fast" });
  assert.match(pinned.text, /Open on the thing itself, close up, and say a strong claim\. About: why we get hiccups$/);
  const rules = referenceRules(pinned.reference);
  assert.match(rules, /hook \(states the mistake\); point \(names the first cause\); payoff \(shows the fix working\)/);
  assert.match(rules, /Repeat: One object a point/);
  assert.doesNotMatch(rules, /Script strategy|Visuals:|SECRET/);
});

test("reference auto builds on the saved card a prompt names, with no creators followed", async (t) => {
  const { root, folder, env, flags } = await setUp(t);
  const { prompt } = await saveFormat(folder, flags, env);
  await rm(path.join(root, "niches"), { recursive: true });
  const auto = await runReferenceCommand("auto", null, { ...flags, prompt: `${prompt}why we get hiccups` }, { env });
  assert.match(auto.next, /^Build on this reference/);
  assert.equal(auto.reference.id, "pan-cook-123");
  assert.equal(auto.reference.settings.pace, "fast");
  assert.doesNotMatch(JSON.stringify(auto), /SECRET/);
});

test("make builds on a saved card's beats without the reference folder", async (t) => {
  const { root, folder, env, flags } = await setUp(t);
  const { prompt } = await saveFormat(folder, flags, env);
  await rm(path.join(root, "niches"), { recursive: true });
  const assets = await assetsDir();
  t.after(() => rm(assets, { recursive: true, force: true }));
  const { calls, model } = fakeModel({ vision: true });
  const report = await runMake(`${prompt}${PROMPT}`, { assets, skeleton: "none", voice: "test", music: "synth", candidates: "off", cwd: root, out: "video" }, { env, client: model, inventory: fakeInventory, finish: fakeFinish([]), critic: async () => ({ status: "written", verdict: "ship", findings: 0, reviewed: [], unreviewed: [], warnings: [], model: "m" }), measureReference: async () => ({ measures: {} }), notice() {} });
  assert.notEqual(report.status, "failed", JSON.stringify(report.stages));
  assert.equal(report.reference.id, "pan-cook-123");
  assert.equal(report.options.pace, "fast");
  assert.equal(report.options.reference, undefined);
  assert.match(calls.find((call) => call.schemaName === "launchclip_make_script").input, /names the first cause/);
});

test("the studio lists your formats, most proven first, with their source and prompt", async (t) => {
  const { folder, env, flags } = await setUp(t);
  await saveFormat(folder, flags, env);
  const low = path.join(path.dirname(folder), "other-1");
  await mkdir(low);
  await writeFile(path.join(low, "BREAKDOWN.json"), JSON.stringify({ ...breakdown(), id: "other-1", source: { account: "slow-cook", outlier: 2, metrics: {} } }));
  await saveFormat(low, flags, env);
  assert.deepEqual((await listFormats(env)).map((card) => card.id), ["listicle-motion-graphics-cooking", "listicle-motion-graphics-cooking-2"]);
  const [first, second] = await yourFormatItems(env);
  assert.equal(first.section, "Your formats");
  assert.equal(first.source, "https://example.com/v/123");
  assert.equal(second.source, undefined);
  assert.match(first.sample.why, /pan-cook's video, 7\.4× its account's normal/);
  assert.match(first.description, /hook → point → payoff/);
  assert.match(first.prompt, /\(format card: listicle-motion-graphics-cooking\)/);
});
