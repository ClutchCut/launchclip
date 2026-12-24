// --plan-repairs: a planned story whose checks fail goes back to the planner before anyone sees it.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runFinish } from "../src/finish.js";
import { makeOptionsFromFlags, validateMakeOptions } from "../src/make/options.js";
import { DEFAULT_PLAN_REPAIRS, planImproved, planProblems, planRepairBudget, planScore } from "../src/make/plan_repair.js";
import { recordedRun } from "./helpers/make_recorded_run.js";

const PLAN = { stopAfter: "storyboard", critic: false, candidates: "off" };
// Headlines the script supports, so the planner keeps them; one per repair asked for.
const HEADLINES = ["Every payout, matched", "Every payout, reconciled"];
const story = async (fixture) => JSON.parse(await readFile(path.join(fixture.project, "storyboard.json"), "utf8"));

/**
 * A run whose planner answers a repair with a new s2 headline, and whose
 * plan-only finish fails the checks `failing(headline)` names ({gate: [problems]}).
 */
async function run(t, failing, options = {}) {
  const asked = [];
  const seen = [];
  const fixture = await recordedRun({ screenshots: [] });
  t.after(() => fixture.cleanup());
  const inner = fixture.model.client.runStructured;
  fixture.model.client.runStructured = async (request) => {
    const result = await inner(request);
    if (request.schemaName !== "launchclip_storyboard" || !/check \(/.test(request.input)) return result;
    asked.push(request.input);
    const board = JSON.parse(result.value.storyboard_json);
    board.scenes[1].params.headline = HEADLINES[asked.length - 1];
    return { ...result, value: { storyboard_json: JSON.stringify(board), direction_json: "" } };
  };
  const finish = async (project, finishOptions) => {
    assert.equal(finishOptions.planOnly, true, "nothing renders");
    const headline = JSON.parse(await readFile(path.join(project, "storyboard.json"), "utf8")).scenes[1].params.headline;
    seen.push(headline);
    const failed = failing(headline);
    const gates = { layout: { status: "passed" }, ...Object.fromEntries(Object.entries(failed).map(([name, problems]) => [name, { status: "failed", findings: problems.map((detail) => ({ rule: name, severity: "error", detail, at: 2 })) }])) };
    return { status: "planned", warnings: [], stages: [], plan: { story: "story.json", files: 1, bytes: 1, missing: [], audio: {}, checks: { gates, needs_render: [] } } };
  };
  const { report, lines } = await fixture.run({ ...PLAN, ...options }, { adapters: { finish } });
  return { fixture, report, lines, asked, seen };
}

test("a plan that fails its checks is repaired before it is shown, and nothing renders", async (t) => {
  const { fixture, report, asked, seen } = await run(t, (headline) => (HEADLINES.includes(headline) ? {} : { hook: ["the opening shows no number"], pace: ["s1 holds for 6 s"] }));
  assert.equal(report.status, "awaiting-approval", JSON.stringify(report.stages));
  assert.equal(asked.length, 1);
  assert.match(asked[0], /check \(hook\): the opening shows no number \(at 2 s\)/);
  assert.match(asked[0], /check \(pace\): s1 holds for 6 s/);
  assert.equal(seen.length, 2);
  assert.equal((await story(fixture)).scenes[1].params.headline, HEADLINES[0]);
  const [round] = report.plan_repairs;
  assert.deepEqual([round.kept, round.failed_before, round.failed_after], [true, ["hook", "pace"], []]);
  assert.equal(report.plan.checks.status, "passed");
  assert.equal(report.options.plan_repairs, DEFAULT_PLAN_REPAIRS);
  assert.ok(report.costs.items.some((item) => item.stage.startsWith("plan-1-storyboard-repair")), "the round's calls are filed as the plan's");
  assert.ok(!report.warnings.some((line) => /check fails on the planned story/.test(line)));
  assert.ok(!existsSync(path.join(fixture.project, ".launchclip", "critic-repair")));
  // A rerun keeps the repaired plan, and spends nothing on it again.
  assert.equal((await fixture.run(PLAN, { adapters: { finish: async () => ({ status: "planned", stages: [], plan: { story: "story.json", files: 1, bytes: 1, missing: [], audio: {}, checks: { gates: {} } } }) } })).report.stages.storyboard.status, "cached");
});

test("a repair that is no better is undone, and the player's files are made again from the first plan", async (t) => {
  const { fixture, report, asked, seen } = await run(t, () => ({ hook: ["the opening shows no number"] }), { planRepairs: 3 });
  const headline = (await story(fixture)).scenes[1].params.headline;
  assert.ok(!HEADLINES.includes(headline));
  assert.equal(asked.length, 1, "the rounds stop at one that did not help");
  assert.deepEqual(seen, [headline, HEADLINES[0], headline]);
  assert.equal(report.plan_repairs[0].kept, false);
  assert.deepEqual(report.plan.checks.failed, ["hook"]);
  const again = await fixture.run({ ...PLAN, planRepairs: 3 }, { adapters: { finish: async () => ({ status: "planned", stages: [], plan: { story: "story.json", files: 1, bytes: 1, missing: [], audio: {}, checks: { gates: { hook: { status: "failed" } } } } }) } });
  assert.equal(asked.length, 1, "a rerun does not pay for the round again");
  assert.deepEqual(again.report.plan_repairs, report.plan_repairs);
  assert.match(report.warnings.join("\n"), /plan repair 1: undone, the first plan is kept \(no better \(hook still fail\)\)/);
});

test("rounds go on while each one helps", async (t) => {
  const { report, asked } = await run(t, (headline) => (headline === HEADLINES[1] ? { hook: ["one"] } : HEADLINES.includes(headline) ? { hook: ["one", "two"] } : { hook: ["one"], pace: ["slow"] }), { planRepairs: 2 });
  assert.equal(asked.length, 2);
  assert.deepEqual(report.plan_repairs.map((round) => [round.kept, round.score_after]), [[true, { checks: 1, problems: 2 }], [true, { checks: 1, problems: 1 }]]);
  assert.deepEqual(report.plan.checks.failed, ["hook"]);
});

test("a plan that passes and --plan-repairs 0 ask the planner nothing more", async (t) => {
  assert.equal((await run(t, () => ({}))).report.plan_repairs, undefined);
  const off = await run(t, () => ({ hook: ["no number"] }), { planRepairs: 0 });
  assert.equal(off.asked.length, 0);
  assert.equal(off.report.plan_repairs, undefined);
  assert.deepEqual(off.report.plan.checks.failed, ["hook"]);
});

test("--plan-repairs: the flag and its range", () => {
  assert.equal(makeOptionsFromFlags({ "plan-repairs": "2" }).planRepairs, 2);
  assert.equal(planRepairBudget(undefined), 1);
  assert.equal(planRepairBudget(0), 0);
  for (const value of [4, -1, 1.5, "many"]) assert.throws(() => validateMakeOptions({ planRepairs: value }), /--plan-repairs must be a whole number from 0 to 3/);
});

test("problems name their check, leave out warnings, and a plan is better with fewer failed checks, then fewer problems", () => {
  const gates = {
    hook: { status: "failed", errors: ["no number"], findings: [{ severity: "warning", detail: "could be shorter" }, { severity: "error", detail: "two  \n lines", at: 0, ids: ["s1"] }] },
    layout: { status: "failed", error: "s3 leaves the frame" },
    density: { status: "failed", findings: Array.from({ length: 6 }, (_, at) => ({ detail: `empty ${at}`, at })) }
  };
  assert.deepEqual(planProblems(gates, ["hook", "layout"]), ["check (hook): no number", "check (hook): two lines (at 0 s) [s1]", "check (layout): s3 leaves the frame"]);
  // Most gates count their errors and put what they found in findings; the style gate writes its findings as lines.
  const counted = { layout: { status: "failed", errors: 1, findings: [{ rule: "overlap", severity: "error", at: 2, ids: ["s2"], detail: "the title sits on the chart" }] }, style: { status: "failed", findings: ["error: palette: off brand", "warning: type: close"] } };
  assert.deepEqual(planProblems(counted, ["layout", "style"]), ["check (layout): the title sits on the chart (at 2 s) [s2]", "check (style): error: palette: off brand"]);
  assert.equal(planProblems(gates, ["density"]).length, 4, "one check does not fill the list");
  assert.deepEqual(planScore(gates, ["hook", "density"]), { checks: 2, problems: 8 });
  assert.equal(planImproved({ checks: 2, problems: 2 }, { checks: 1, problems: 9 }), true);
  assert.equal(planImproved({ checks: 1, problems: 3 }, { checks: 1, problems: 2 }), true);
  assert.equal(planImproved({ checks: 1, problems: 3 }, { checks: 1, problems: 3 }), false);
});

test("every gate a real plan is checked by can be read as problems", async (t) => {
  const project = path.join(await mkdtemp(path.join(os.tmpdir(), "launchclip-plan-gates-")), "minimal");
  t.after(() => rm(path.dirname(project), { recursive: true, force: true }));
  await cp(path.join(import.meta.dirname, "..", "examples", "story", "minimal"), project, { recursive: true });
  const { plan } = await runFinish(project, { renderer: "remotion", voice: "test", music: "none", sfx: "none", planOnly: true }, {});
  const { gates } = plan.checks;
  assert.ok(Object.keys(gates).length > 10);
  for (const name of Object.keys(gates)) assert.ok(planProblems(gates, [name]).every((line) => /^check \(\w[\w-]*\): \S/.test(line)), name);
  assert.equal(planScore(gates, Object.keys(gates)).checks, Object.keys(gates).length);
});
