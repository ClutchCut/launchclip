// The fixed test set (eval/briefs.mjs): what it would make, how runs are scored, and what a report compares.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { makeOptionsFromFlags } from "../src/make/options.js";
import { parseFlags } from "../src/cli.js";
import { BRIEFS_FILE, briefRuns, compareReports, formatReport, makeRuns, modelSlug, scoreFolder, scoreRun, summarize } from "../eval/briefs.mjs";

import { recordedRun } from "./helpers/make_recorded_run.js";

const { briefs } = JSON.parse(await readFile(BRIEFS_FILE, "utf8"));
const good = (extra = {}) => ({ status: "ready", model: { provider: "openai", model: "gpt-5.6" }, repairs: { used: 0, valid_first_attempt: true, fallbacks: [] }, gates: { layout: { status: "passed" }, critic: { status: "passed" } }, critic: { verdict: "ship" }, style: { name: "ink" }, costs: { estimated_usd: 0.4 }, timings: { total: 300 }, ...extra });
const entry = (brief, run = 1, model = "m") => ({ key: `${model}/${brief}/${run}`, model, brief, run });

test("the briefs are distinct, and make takes every command the set would run", () => {
  assert.equal(briefs.length, 10);
  assert.equal(new Set(briefs.map((brief) => brief.id)).size, briefs.length);
  assert.ok(briefs.some((brief) => brief.aspect === "16:9"));
  const runs = briefRuns(briefs, { models: ["openai:gpt-5.6", null], runs: 2, out: "x", planOnly: true, extra: ["--max-repairs", "1"] });
  assert.equal(runs.length, 40);
  assert.equal(new Set(runs.map((run) => run.dir)).size, 40);
  assert.ok(runs.slice(0, 20).every((run) => run.run === 1), "every brief once before any twice");
  for (const run of runs) {
    const options = makeOptionsFromFlags(parseFlags(run.args.slice(2)));
    assert.deepEqual([options.stopAfter, options.maxRepairs, Boolean(options.model)], ["storyboard", 1, run.model !== "default"]);
  }
  assert.equal(modelSlug("openrouter:a/b-1.2"), "openrouter-a-b-1.2");
});

test("usable means it could be shown as it came out", () => {
  const story = { format: { duration: 30 }, scenes: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "sticker", track: 2 }] };
  const ok = scoreRun(entry("a"), good(), story, 4);
  assert.deepEqual([ok.usable, ok.made_with, ok.look, ok.changes_per_minute, ok.cost_usd, ok.human], [true, "openai:gpt-5.6", "ink", 6, 0.4, 4]);
  const bad = (extra) => scoreRun(entry("a"), good(extra));
  assert.deepEqual(bad({ status: "needs-repair", gates: { layout: { status: "failed" }, critic: { status: "failed" } }, critic: { verdict: "repair" } }).problems, ["check failed: layout", "critic: repair"]);
  // Passes its checks, and is still not the video that was planned.
  assert.deepEqual([bad({ repairs: { used: 2, valid_first_attempt: false, fallbacks: ["tooling replaced s3 (…) with a text card"] } }).usable, bad({ repairs: { fallbacks: ["x"] } }).fallbacks], [false, 1]);
  assert.deepEqual(bad({ status: "failed", gates: null, stages: { plan: { error: "the storyboard failed\n- more" } } }).problems, ["failed: the storyboard failed"]);
  assert.equal(scoreRun(entry("a"), null).usable, false);
  const planned = { status: "awaiting-approval", gates: null, plan: { checks: { failed: ["hook"], gates: {} } } };
  assert.deepEqual(scoreRun(entry("a"), planned).failed_checks, ["hook"]);
  assert.equal(scoreRun(entry("a"), { ...planned, plan: { checks: { failed: [] } } }).usable, true);
});

test("a model is judged on how often a brief comes out right, and two reports say what moved", () => {
  const failed = good({ status: "needs-repair", gates: { layout: { status: "failed" } }, critic: null, style: { name: "neon" }, costs: { estimated_usd: 0.8 } });
  const row = summarize([scoreRun(entry("a", 1), good()), scoreRun(entry("a", 2), good()), scoreRun(entry("b", 1), good()), scoreRun(entry("b", 2), failed)])[0];
  assert.deepEqual([row.usable, row.every_time, row.critic_ship, row.looks, row.cost_usd], [0.75, 0.5, 1, 2, 0.4]);
  assert.deepEqual([row.failed_checks, row.weakest], [{ layout: 1 }, [{ brief: "b", usable: 0.5 }]]);
  const before = { models: [row, { ...row, model: "gone" }] };
  const after = { models: [{ ...row, usable: 1, cost_usd: 0.6 }, { ...row, model: "new" }] };
  const compared = compareReports(before, after);
  assert.deepEqual(compared, [{ model: "m", runs: [4, 4], moved: [{ measure: "usable", before: 0.75, after: 1, better: true }, { measure: "cost_usd", before: 0.4, after: 0.6, better: false }] }]);
  const text = formatReport({ ...after, compared });
  assert.match(text, /^model +runs +usable/);
  assert.match(text, /m: usable 0\.75 -> 1 \(better\)/);
  assert.match(text, /weakest briefs: b 50%/);
});

test("a set stops at its cost, carries on where it stopped, and scores what is there", async (t) => {
  const out = await mkdtemp(path.join(os.tmpdir(), "launchclip-brief-eval-"));
  t.after(() => rm(out, { recursive: true, force: true }));
  const runs = briefRuns(briefs.slice(0, 3), { runs: 1, out });
  const asked = [];
  // The second run leaves nothing: it counts as the dearest so far.
  const make = async (args) => { asked.push(args); if (asked.length !== 2) await writeFile(path.join(args[3], "MAKE.json"), JSON.stringify(good({ costs: { estimated_usd: 1 } }))); };
  const first = await makeRuns(runs, { maxCost: 2, make, say: () => {} });
  assert.deepEqual(first, { made: 2, kept: 0, cost: 2, stopped: true });
  const second = await makeRuns(runs, { maxCost: 2, make, say: () => {} });
  assert.deepEqual([second.kept, second.made, second.stopped], [1, 2, false]);
  await writeFile(path.join(out, "scores.json"), JSON.stringify({ [`default/${briefs[0].id}/1`]: 5 }));
  await mkdir(path.join(out, "default", briefs[0].id, "2"), { recursive: true });
  const report = await scoreFolder(out);
  assert.deepEqual([report.runs.length, report.models[0].usable, report.models[0].human], [4, 0.75, 5]);
  assert.equal(report.runs.find((run) => run.status === "missing").usable, false);
  await assert.rejects(scoreFolder(path.join(out, "nothing")), /No runs in/);
});

test("MAKE.json says which scenes tooling replaced or dropped, and a cached plan still does", async (t) => {
  const fixture = await recordedRun({ screenshots: [] });
  t.after(() => fixture.cleanup());
  const inner = fixture.model.client.runStructured;
  fixture.model.client.runStructured = async (request) => {
    const result = await inner(request);
    if (request.schemaName !== "launchclip_storyboard") return result;
    const board = JSON.parse(result.value.storyboard_json);
    // The model never gets this scene right.
    board.scenes[1] = { ...board.scenes[1], module: "illustration", params: { subject: { object: "mug" } } };
    return { ...result, value: { ...result.value, storyboard_json: JSON.stringify(board) } };
  };
  const options = { stopAfter: "storyboard", critic: false, candidates: "off" };
  const { report } = await fixture.run(options);
  assert.equal(report.repairs.fallbacks.length, 1, JSON.stringify([report.status, report.stages, report.repairs]));
  assert.match(report.repairs.fallbacks[0], /^tooling .*s2.*illustration: params\.change is required/);
  assert.deepEqual((await fixture.run(options)).report.repairs.fallbacks, report.repairs.fallbacks);
});
