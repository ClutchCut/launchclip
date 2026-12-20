import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { chooseEditingStyle } from "../src/editing_style.js";
import { breakdownProblems, evidenceOf, gapFindings, referenceGaps, referenceRules, referenceSettings, refreshStale, resolveReference, runReferenceCommand, speechFacts } from "../src/reference.js";
import { discover } from "../src/scoring/discover.js";
import { runMake } from "../src/make/index.js";
import { PROMPT, assetsDir, fakeFinish, fakeInventory, fakeModel } from "./helpers/make_fakes.js";

const ANALYSIS = {
  summary: "A creator shows why most hooks fail.", format: "listicle", editing_style: "motion-graphics",
  hook: { visual: { kind: "the-thing-itself", describe: "a phone in close-up" }, spoken: { kind: "bold-claim", line: "Nobody watches your videos." }, text: null, agree: "the phone nobody watches", formula: "Nobody [does the thing] to your [work]." },
  script: { strategy: "Each point costs more than the last.", beats: [{ role: "hook", start: 0, does: "states the loss" }, { role: "point", start: 3, does: "names the first cause" }] },
  visuals: "One object a point.", motion: "A push on each point.", captions: "Two words at a time.", voice: "Fast and flat.", music: "Not heard.", effects: "A click on each cut.",
  why_it_may_work: ["The loss is personal."], borrow: ["One object a point"], leave: ["The creator's catchphrase"]
};
const MEASURED = { duration_seconds: 30, words_per_minute: 190, shot_seconds: 1.2, still_share: 0.05, camera_moves_per_min: 20, hook_events: 5 };
const doc = (id = "one", outlier = 5) => ({ schema: "launchclip.breakdown.v1", id, source: { url: "https://example.com/v", metrics: {}, outlier }, measured: MEASURED, notes: [], transcript: [], analysis: ANALYSIS });
const temp = async (t) => { const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-reference-test-")); t.after(() => rm(dir, { recursive: true, force: true })); return dir; };
const adapters = () => ({
  info: async () => ({ id: "9", platform: "tiktok", account: "maker", caption: "hi", metrics: { views: 10 } }),
  download: async (row, folder) => { const file = path.join(folder, "video.mp4"); await writeFile(file, "x"); return file; },
  measure: async () => ({ duration_seconds: 30, width: 360, height: 640, measures: { shot_seconds: 1.2 }, notes: [] }),
  hookSheet: async (video, out) => writeFile(out, "h"), sheet: async (video, out) => writeFile(out, "s"),
  transcribe: async () => ({ segments: [{ start: 0, end: 2, text: " Nobody watches your videos." }] })
});

test("a breakdown is made, waits for its analysis, and a model can fill it in", async (t) => {
  const dir = await temp(t);
  const made = await runReferenceCommand("add", "https://example.com/v", { dir, niche: "hooks" }, { adapters: adapters() });
  assert.equal(made.status, "needs-analysis");
  for (const file of ["BREAKDOWN.json", "ANALYSE.md", "hook.jpg", "sheet.jpg"]) assert.ok(existsSync(path.join(made.folder, file)), file);
  await assert.rejects(runReferenceCommand("check", made.folder, {}), /analysis is empty/);
  const client = { runStructured: async ({ images }) => { assert.equal(images.length, 2); return { value: ANALYSIS }; } };
  const filled = await runReferenceCommand("add", "https://example.com/v", { dir, niche: "hooks" }, { adapters: adapters(), client });
  assert.equal(filled.status, "ready");
  const checked = await runReferenceCommand("check", made.folder, {});
  assert.equal(checked.settings.pace, "calm");
  // The reference's beats come first; the angle is chosen to fit them, and each sentence records its beat.
  assert.deepEqual(Object.keys(checked).slice(0, 4), ["action", "status", "id", "next"]);
  assert.match(checked.next, /^Read this reference's beats first.*reference beat each sentence fills.*ANGLE\.json.*\{angle, differs\}.*fit those beats/);
  assert.ok(checked.rules.some((line) => /^- Write the script on these beats, in this order/.test(line)));
});

test("problems name each wrong part", () => {
  assert.deepEqual(breakdownProblems(doc()), []);
  const bad = { ...doc(), analysis: { ...ANALYSIS, format: "nope", script: {}, hook: { ...ANALYSIS.hook, formula: "" } } };
  assert.deepEqual(breakdownProblems(bad).map((line) => line.split(" ")[0]), ["analysis.format", "analysis.hook.formula", "analysis.script.strategy", "analysis.script.beats"]);
});

test("make gets the reference's structure and never its words", () => {
  const rules = referenceRules(doc());
  assert.match(rules, /Nobody \[does the thing\]/);
  assert.doesNotMatch(rules, /Nobody watches your videos|a phone in close-up|Not heard/);
  assert.match(rules, /A push on each point/);
  assert.doesNotMatch(referenceRules(doc(), { sameStyle: false }), /A push on each point|new shot/);
  const { pace, ...structure } = referenceSettings(doc());
  assert.equal(pace, "fast");
  assert.equal(Object.keys(structure).length, 1);
});

test("a niche's name picks one of its finished breakdowns, the same one for the same prompt", async (t) => {
  const dir = await temp(t);
  await assert.rejects(resolveReference("hooks", { dir }), /no finished breakdown/);
  for (const entry of [doc("one"), doc("two"), { ...doc("raw"), analysis: null }]) {
    await mkdir(path.join(dir, "hooks", "references", entry.id), { recursive: true });
    await writeFile(path.join(dir, "hooks", "references", entry.id, "BREAKDOWN.json"), JSON.stringify(entry));
  }
  const ids = new Set();
  for (let i = 0; i < 12; i += 1) ids.add((await resolveReference("hooks", { dir, prompt: `video ${i}` })).id);
  assert.deepEqual([...ids].sort(), ["one", "two"]);
  assert.equal((await resolveReference("hooks", { dir, prompt: "a" })).id, (await resolveReference("hooks", { dir, prompt: "a" })).id);
});

test("gaps are the differences a viewer sees, and a steadier video than its reference is no fault", () => {
  const gaps = referenceGaps(doc(), { shot_seconds: 1.3, still_share: 0.46, camera_moves_per_min: 0, hook_events: 4 });
  assert.deepEqual(gaps.map((gap) => gap.measure), ["camera_moves_per_min", "still_share"]);
  assert.equal(gapFindings(gaps)[0].severity, "major");
  assert.deepEqual(referenceGaps(doc(), { still_share: 0 }), []);
});

test("watching keeps view history and reports a winner once", async (t) => {
  const dir = await temp(t);
  const now = new Date("2026-12-05T00:00:00Z");
  let hit = 1000;
  const rows = () => Array.from({ length: 8 }, (_, i) => ({ platform: "tiktok", id: String(i), account: "maker", url: `https://example.com/${i}`, caption: "c", posted_at: "2026-11-01T00:00:00Z", metrics: { views: i ? 100 : hit, likes: 50, comments: 1 } }));
  const io = { now, discover: async () => ({ rows: rows(), warnings: [] }), adapters: adapters() };
  const first = await runReferenceCommand("watch", "hooks", { dir, accounts: "@maker", free: true }, io);
  assert.deepEqual(first.winners.map((winner) => [winner.url, winner.outlier, winner.breakdown.status]), [["https://example.com/0", 10, "needs-analysis"]]);
  hit = 1500;
  const second = await runReferenceCommand("watch", "hooks", { dir, free: true }, io);
  assert.equal(second.new_winners, 0);
  assert.equal((await readFile(path.join(dir, "hooks", "views.jsonl"), "utf8")).trim().split("\n").length, 16);
  // A failed breakdown says why (a silent command's stderr is an empty Buffer) and leaves no folder.
  const broken = await temp(t);
  const measure = async () => { throw Object.assign(new Error("stdout maxBuffer length exceeded"), { stderr: Buffer.alloc(0) }); };
  const failed = await runReferenceCommand("watch", "hooks", { dir: broken, accounts: "@maker", free: true }, { ...io, adapters: { ...adapters(), measure } });
  assert.equal(failed.winners[0].error, "stdout maxBuffer length exceeded");
  assert.equal(existsSync(path.join(broken, "hooks", "references", "maker-0")), false);
});

test("each creator's best winner comes before anyone's second", async (t) => {
  const row = (account, id, views) => ({ platform: "tiktok", id: `${account}${id}`, account, url: `https://example.com/${account}${id}`, posted_at: "2026-11-01T00:00:00Z", metrics: { views } });
  const rows = ["spiky", "steady"].flatMap((account) => Array.from({ length: 8 }, (_, i) => row(account, i, i > 1 ? 100 : account === "spiky" ? 2000 - i : 300 - i)));
  const { winners } = await runReferenceCommand("watch", "hooks", { dir: await temp(t), accounts: "spiky,steady", top: 2 }, { discover: async () => ({ rows, warnings: [] }), adapters: adapters() });
  assert.deepEqual(winners.map((winner) => winner.account), ["spiky", "steady"]);
});

test("a YouTube channel's Shorts are listed free, and only by name", async () => {
  const exec = async (args) => { assert.match(args.at(-1), /youtube\.com\/@some-one\/shorts$/); return JSON.stringify({ entries: [{ id: "a", title: "One", view_count: 5, url: "https://www.youtube.com/shorts/a" }] }); };
  const found = await discover({ keywords: ["x"], platform: "youtube", accounts: ["@some-one"], free: true, exec });
  assert.equal(found.rows[0].metrics.views, 5);
  assert.equal(found.rows[0].account, "some-one");
  await assert.rejects(discover({ keywords: ["x"], platform: "youtube", free: true }), /supports tiktok and instagram/);
});

test("speech facts leave out sound captions; a video with no speech has no pace", () => {
  assert.deepEqual(speechFacts({ segments: [{ start: 0, end: 5, text: "[Music]" }] }), { lines: [] });
  assert.equal(speechFacts({ segments: [{ start: 0, end: 6, text: "one two three four five six" }] }).words_per_minute, 60);
  const words = ["Stop", "now.", "Then", "go"].map((word, i) => ({ word: ` ${word}`, start: i, end: i + 1 }));
  assert.deepEqual(speechFacts({ segments: [{ start: 0, end: 4, text: "Stop now. Then go", words }] }).lines.map((line) => line.text), ["Stop now.", "Then go"]);
});

test("the reference's editing style is used when the prompt names none and the video can carry it", () => {
  const layouts = [{ id: "motion-graphics", title: "Motion graphics", status: "ready", lanes: ["motion"] }, { id: "kinetic", title: "Kinetic type", status: "ready", lanes: ["motion"] }, { id: "greenscreen", title: "Greenscreen", status: "ready", lanes: ["footage"] }];
  assert.equal(chooseEditingStyle("a video", { lane: "motion", reference: "kinetic" }, layouts).layout.id, "kinetic");
  assert.equal(chooseEditingStyle("a motion graphics video", { lane: "motion", reference: "kinetic" }, layouts).layout.id, "motion-graphics");
  assert.match(chooseEditingStyle("a video", { lane: "motion", reference: "greenscreen" }, layouts).warning, /needs footage/);
});

test("make --reference steers the script, the storyboard and the critic, and a re-run keeps its reference", async (t) => {
  const assets = await assetsDir(), cwd = await temp(t);
  t.after(() => rm(assets, { recursive: true, force: true }));
  const file = path.join(cwd, "BREAKDOWN.json");
  await writeFile(file, JSON.stringify(doc()));
  await mkdir(path.join(cwd, "niches"));
  await writeFile(path.join(cwd, "niches", "TASTE.md"), "- never say seamless");
  const criticCalls = [];
  const run = async () => {
    const { calls, model } = fakeModel({ vision: true });
    const critic = async (args) => { criticCalls.push(args); return { status: "written", verdict: "ship", findings: 0, reviewed: [], unreviewed: [], warnings: [], model: "m" }; };
    const report = await runMake(PROMPT, { assets, reference: file, skeleton: "none", voice: "test", music: "synth", candidates: "off", cwd, out: "video" }, { env: {}, client: model, inventory: fakeInventory, finish: fakeFinish([]), critic, measureReference: async () => ({ measures: { still_share: 0.46 } }), notice() {} });
    assert.notEqual(report.status, "failed", JSON.stringify(report.stages));
    return { report, calls };
  };
  const { report, calls } = await run();
  for (const name of ["launchclip_make_script", "launchclip_storyboard"]) assert.match(calls.find((call) => call.schemaName === name).input, /Nobody \[does the thing\]/, name);
  assert.match(calls.find((call) => call.schemaName === "launchclip_make_script").input, /never say seamless/);
  assert.equal(report.options.pace, "fast");
  assert.equal(report.editing_style.id, "motion-graphics");
  assert.match(criticCalls[0].rules, /Build this video the way a proven one was built/);
  assert.match(criticCalls[0].quality.at(-1).message, /share of still frames: 0.46 here, 0.05 in the reference/);
  assert.equal(report.reference.gaps.length, 1);
  await rm(file);
  assert.equal((await run()).report.reference.id, "one");
});

test("auto: an agent is told to find creators, then analyse, then build; creators are listed again weekly", async (t) => {
  const dir = await temp(t);
  const started = [];
  const now = new Date("2026-12-05T00:00:00Z");
  const auto = (at = now) => runReferenceCommand("auto", null, { dir }, { now: at, start: (name) => started.push(name) });
  assert.match((await auto()).next, /Find 5 to 8/);
  const rows = Array.from({ length: 8 }, (_, i) => ({ platform: "tiktok", id: String(i), account: "me", url: `https://example.com/${i}`, posted_at: "2026-11-01T00:00:00Z", metrics: { views: i ? 100 : 1000 } }));
  const calls = [];
  await runReferenceCommand("watch", "hooks", { dir, mine: "@me", accounts: "youtube:other,instagram:paid", free: true }, { now, adapters: adapters(), discover: async (args) => { calls.push([args.platform, args.accounts, args.free]); return { rows: args.platform === "tiktok" ? rows : [], warnings: [] }; } });
  assert.deepEqual(calls.sort(), [["tiktok", ["me"], true], ["youtube", ["other"], true]]);
  const waiting = await auto();
  assert.match(waiting.next, /Fill in/);
  const file = path.join(waiting.waiting[0], "BREAKDOWN.json");
  const made = JSON.parse(await readFile(file, "utf8"));
  assert.equal(made.source.own, true);
  await writeFile(file, JSON.stringify({ ...made, analysis: ANALYSIS }));
  await writeFile(path.join(dir, "TASTE.md"), "- \"Unlock growth\" → \"Get more calls\"\n");
  const ready = await auto();
  assert.equal(ready.reference.format, "listicle");
  assert.match(ready.script_stop, /Stop at the script, unless told to just make it/);
  assert.deepEqual(ready.taste, ["- \"Unlock growth\" → \"Get more calls\""]);
  assert.deepEqual(started, []);
  const later = new Date("2026-12-13T00:00:00Z");
  await auto(later);
  await auto(later);
  assert.deepEqual(started, ["hooks"]);
  assert.deepEqual(await refreshStale(path.join(dir, "none")), []);
});

test("auto prefers what worked for your own account, and drawn videos when nothing is filmed", async (t) => {
  const dir = await temp(t);
  const save = async (entry) => { await mkdir(path.join(dir, "hooks", "references", entry.id), { recursive: true }); await writeFile(path.join(dir, "hooks", "references", entry.id, "BREAKDOWN.json"), JSON.stringify(entry)); };
  assert.equal(await resolveReference("auto", { dir }), null);
  const talking = { ...doc("talking", 50), analysis: { ...ANALYSIS, editing_style: "talking-head" } };
  for (const entry of [talking, doc("drawn", 2)]) await save(entry);
  for (let i = 0; i < 6; i += 1) assert.equal((await resolveReference("auto", { dir, prompt: `${i}`, footage: false })).id, "drawn");
  for (let i = 0; i < 5; i += 1) await save({ ...doc(`own${i}`, 30), source: { metrics: {}, outlier: 30, own: true } });
  for (let i = 0; i < 12; i += 1) assert.match((await resolveReference("auto", { dir, prompt: `${i}` })).id, /^own/);
});

test("automatic references need a relevant topic and structure, while named references remain authoritative", async (t) => {
  const dir = await temp(t);
  const save = async (entry) => {
    const folder = path.join(dir, "craft", "references", entry.id);
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, "BREAKDOWN.json"), JSON.stringify(entry));
  };
  const prompt = "A quiet portrait of a potter trimming a bowl";
  await save(doc("popular", 1000));
  assert.equal(await resolveReference("auto", { dir, prompt }), null);
  assert.equal((await resolveReference("craft", { dir, prompt })).id, "popular");
  const match = { ...doc("potter"), analysis: { ...ANALYSIS, format: "personal-story", summary: "A potter trims a bowl." } };
  await save(match);
  assert.equal(await resolveReference("auto", { dir, prompt }), null, "too fast");
  await save({ ...match, measured: { ...MEASURED, words_per_minute: 125 } });
  assert.equal((await resolveReference("auto", { dir, prompt })).id, "potter");
  assert.equal(await resolveReference("auto", { dir, prompt: "A quiet portrait of a ferry for potter students" }), null, "audience alone is insufficient");
});

test("evidence is how a post's numbers differ from its creator's others", () => {
  const post = (id, saves, duration) => ({ platform: "tiktok", account: "a", id, metrics: { views: 100, likes: 10, saves }, raw: { videoMeta: { duration } } });
  const library = ["1", "2", "3", "4", "5"].map((id) => post(id, 2, 60));
  assert.deepEqual(evidenceOf({ ...post("hit", 6, 20), outlier: 4 }, library), ["4.0 times this creator's usual views", "saves per view: 3.0 times usual", "20 s long; usually 60 s"]);
  assert.deepEqual(evidenceOf({ ...post("hit", 6, 20), outlier: null }, library.slice(2)), []);
});
