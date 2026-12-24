// --plan-review: a planned story is looked at, from rendered stills, before anyone sees it.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { makeOptionsFromFlags } from "../src/make/options.js";
import { planImproved } from "../src/make/plan_repair.js";
import { MAX_REVIEW_STILLS, PLAN_REVIEW_FILE, reviewPlan, reviewProblems, reviewStills } from "../src/make/plan_review.js";
import { runFinish } from "../src/finish.js";
import { rendererStill } from "../src/make/candidates.js";
import { recordedRun } from "./helpers/make_recorded_run.js";
import { mediaSkip } from "./helpers/media.js";

const HEADLINE = "Every payout, matched";
const usage = { input_tokens: 3000, output_tokens: 200, total_tokens: 3200 };
const finding = (scene, severity = "major", extra = {}) => ({ scene, severity, category: "composition", message: "The headline sits on the chart; move it up.", ...extra });
const json = async (file) => JSON.parse(await readFile(file, "utf8"));

/** A plan-only run whose review answers what `look(headline of s2)` returns; the planner answers a repair with HEADLINE. */
async function run(t, look, { options = {}, gates = () => ({ layout: { status: "passed" } }), vision = true } = {}) {
  const fixture = await recordedRun({ screenshots: [] });
  t.after(() => fixture.cleanup());
  fixture.model.vision = vision;
  const reviews = [];
  const asked = [];
  const headline = async () => (await json(path.join(fixture.project, "storyboard.json"))).scenes[1].params.headline;
  const inner = fixture.model.client.runStructured;
  fixture.model.client.runStructured = async (request) => {
    if (request.schemaName === "launchclip_make_plan_review") {
      reviews.push(request);
      const findings = look(await headline());
      if (findings instanceof Error) throw findings;
      return { model: "gpt-5.6-luna", usage, value: { summary: "Looked.", findings } };
    }
    const result = await inner(request);
    if (request.schemaName !== "launchclip_storyboard" || !/review \(|check \(/.test(request.input)) return result;
    asked.push(request.input);
    const board = JSON.parse(result.value.storyboard_json);
    board.scenes[1].params.headline = HEADLINE;
    return { ...result, value: { storyboard_json: JSON.stringify(board), direction_json: "" } };
  };
  // The plan's resolved story, as finish leaves it.
  const finish = async (project) => {
    const story = await json(path.join(project, "storyboard.json"));
    story.scenes = story.scenes.map((scene, index) => ({ ...scene, start: index * 4, end: index * 4 + 4 }));
    await writeFile(path.join(project, "resolved.json"), JSON.stringify(story));
    return { status: "planned", warnings: [], stages: [], plan: { story: "resolved.json", files: 1, bytes: 1, missing: [], audio: {}, checks: { gates: gates(story.scenes[1].params.headline), needs_render: [] } } };
  };
  const go = () => fixture.run({ stopAfter: "storyboard", critic: false, candidates: "off", planReview: true, ...options }, { adapters: { finish } });
  return { fixture, reviews, asked, headline, go, ...await go() };
}

test("the plan is looked at, what a viewer would notice is fixed, and the new plan is looked at again", async (t) => {
  const { fixture, report, reviews, asked, headline, go } = await run(t, (text) => (text === HEADLINE ? [finding("s2", "minor")] : [finding("s2"), finding("s1", "minor", { message: "A touch more space." })]));
  assert.equal(report.status, "awaiting-approval", JSON.stringify(report.stages));
  assert.equal(await headline(), HEADLINE);
  assert.equal(reviews.length, 2);
  assert.equal(asked.length, 1);
  assert.match(asked[0], /review \(major composition, scene s2\): The headline sits on the chart; move it up\./);
  assert.doesNotMatch(asked[0], /A touch more space/, "polish is not worth a repair");
  assert.deepEqual(report.plan_repairs.map((round) => [round.kept, round.score_before.review, round.score_after.review]), [[true, 1, 0]]);
  assert.deepEqual(report.plan.review.findings, [finding("s2", "minor")]);
  assert.deepEqual((await json(path.join(fixture.project, PLAN_REVIEW_FILE))).findings, report.plan.review.findings);
  // One image per scene after the viewer's first look, all told to the model by id.
  const scenes = (await json(path.join(fixture.project, "resolved.json"))).scenes.filter((scene) => (scene.track ?? 0) === 0);
  assert.equal(reviews[0].images.length, scenes.length + 1);
  assert.match(reviews[0].input, /Image 1: scene s1 .* the viewer's first look/);
  assert.ok(report.costs.items.some((item) => item.stage === "plan-review") && report.costs.items.some((item) => item.stage === "plan-1-review"));
  assert.ok(!existsSync(path.join(fixture.project, "renders")), "no video is rendered");
  // The same plan again: nothing is paid for twice.
  const again = await go();
  assert.equal(again.report.stages.storyboard.status, "cached");
  assert.equal(reviews.length, 2);
  assert.deepEqual(again.report.plan.review, report.plan.review);
});

test("what the layout check measured about the frame is given to the reviewer, and to a repair that happens anyway", async (t) => {
  const layout = { status: "passed", errors: 0, findings: [{ rule: "lower-third-empty", severity: "warning", at: 0, ids: [], detail: "nothing but captions or decor below y 865 for 8s (0s–8s)" }, { rule: "hero-fill", severity: "warning", detail: "hero fills 100%" }] };
  const { reviews, asked } = await run(t, (text) => (text === HEADLINE ? [] : [finding("s2")]), { gates: () => ({ layout }) });
  assert.match(reviews[0].input, /The layout check measured this[\s\S]*nothing but captions or decor below y 865 for 8s/);
  assert.doesNotMatch(reviews[0].input, /hero fills/);
  assert.match(asked[0], /while you are there \(layout\): nothing but captions or decor below y 865/);
  // The measurement alone is no reason to spend a round.
  const calm = await run(t, () => [], { gates: () => ({ layout }) });
  assert.equal(calm.asked.length, 0);
  assert.equal(calm.report.plan_repairs, undefined);
});

test("a repair the review likes no better is undone, and the first plan's review stands", async (t) => {
  const { fixture, report, headline } = await run(t, (text) => (text === HEADLINE ? [finding("s2"), finding("s3")] : [finding("s2")]));
  assert.notEqual(await headline(), HEADLINE);
  assert.equal(report.plan_repairs[0].kept, false);
  assert.match(report.warnings.join("\n"), /plan repair 1: undone, the first plan is kept \(no better \(2 review findings\)\)/);
  assert.equal(report.plan.review.findings.length, 1);
  assert.equal((await json(path.join(fixture.project, PLAN_REVIEW_FILE))).findings.length, 1);
});

test("a plan is never lost to its review: a failed call or a model that cannot see leaves the checks alone", async (t) => {
  const failed = await run(t, () => new Error("429 too many"));
  assert.equal(failed.report.status, "awaiting-approval");
  assert.match(failed.report.warnings.join("\n"), /plan review: not done \(429 too many\)/);
  assert.equal(failed.report.plan.review, undefined);
  const blind = await run(t, () => [finding("s2")], { vision: false });
  assert.equal(blind.reviews.length, 0);
  assert.match(blind.report.warnings.join("\n"), /plan review skipped: .* cannot take images/);
});

test("without --plan-review nothing is drawn or looked at", async (t) => {
  const { report, reviews } = await run(t, () => [finding("s2")], { options: { planReview: false } });
  assert.equal(reviews.length, 0);
  assert.equal(report.plan.review, undefined);
  assert.equal(makeOptionsFromFlags({ "plan-review": true }).planReview, true);
  assert.equal(makeOptionsFromFlags({}).planReview, false);
});

test("--plan-review lets the second opening be compared before the stop", async (t) => {
  const on = await run(t, () => [], { options: { candidates: "on" } });
  assert.equal(on.report.stages.candidates.status, "done", JSON.stringify(on.report.candidates));
  assert.equal(on.report.candidates.comparisons[0].id, "opening");
  const off = await run(t, () => [], { options: { candidates: "on", planReview: false } });
  assert.equal(off.report.stages.candidates.status, "skipped");
});

test("reviewStills: the first look, then each scene once settled; a long story is sampled to the limit, first and last kept", () => {
  const scenes = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, module: "stat", start: i * 2, end: i * 2 + 2 }));
  const short = reviewStills({ scenes: [...scenes.slice(0, 2), { id: "sticker", track: 2, start: 0, end: 4 }] });
  assert.deepEqual(short.map((entry) => [entry.scene, entry.at, Boolean(entry.first)]), [["s0", 0.5, true], ["s0", 1.2, false], ["s1", 3.2, false]]);
  const long = reviewStills({ scenes });
  assert.equal(long.length, MAX_REVIEW_STILLS);
  assert.deepEqual([long[1].scene, long.at(-1).scene], ["s0", "s29"]);
  assert.equal(new Set(long.slice(1).map((entry) => entry.scene)).size, MAX_REVIEW_STILLS - 1);
  assert.equal(reviewStills({ scenes: [{ id: "a", start: 0, end: 0.4 }] })[0].at, 0.35, "a very short opening is still seen");
  assert.deepEqual(reviewStills({}), []);
});

test("reviewPlan keeps only findings it can act on", async (t) => {
  const project = await mkdtemp(path.join(os.tmpdir(), "launchclip-plan-review-"));
  t.after(() => rm(project, { recursive: true, force: true }));
  const client = { provider: "openai", runStructured: async () => ({ usage, value: { summary: "", findings: [finding("s1", "minor"), finding("s1", "blocking"), finding("nope"), finding("s1", "huge"), finding("s1", "major", { category: "audio" }), finding("s1", "major", { message: " " })] } }) };
  const review = await reviewPlan({ project, story: { scenes: [{ id: "s1", start: 0, end: 3 }] }, still: async (_story, _at, out) => writeFile(out, "png"), client });
  assert.deepEqual([review.findings.length, review.dropped], [2, 4]);
  assert.deepEqual(reviewProblems(review), ["review (blocking composition, scene s1): The headline sits on the chart; move it up."]);
  assert.deepEqual(reviewProblems(null), []);
  await assert.rejects(reviewPlan({ project, story: {}, still: async () => {}, client }), /no scene to look at/);
});

test("a plan that was looked at is not beaten by one that was not", () => {
  assert.equal(planImproved({ checks: 1, problems: 1, review: 2 }, { checks: 1, problems: 0 }), false);
  assert.equal(planImproved({ checks: 1, problems: 1, review: 2 }, { checks: 0, problems: 0 }), true);
  assert.equal(planImproved({ checks: 1, problems: 1, review: 2 }, { checks: 2, problems: 2, review: 0 }), true);
  assert.equal(planImproved({ checks: 0, problems: 0, review: 1 }, { checks: 1, problems: 1, review: 0 }), false);
});

test("real stills: the review sees the planned story drawn by Remotion, captions and all", { skip: mediaSkip(), timeout: 900_000 }, async (t) => {
  const project = path.join(await mkdtemp(path.join(os.tmpdir(), "launchclip-plan-review-real-")), "minimal");
  t.after(() => rm(path.dirname(project), { recursive: true, force: true }));
  await cp(path.join(import.meta.dirname, "..", "examples", "story", "minimal"), project, { recursive: true });
  const planned = await runFinish(project, { renderer: "remotion", voice: "test", music: "synth", sfx: "kit", planOnly: true }, {});
  assert.equal(planned.status, "planned", JSON.stringify(planned.stages));
  let images = [];
  const client = { provider: "openai", runStructured: async (request) => { images = request.images; return { usage, value: { summary: "", findings: [] } }; } };
  const review = await reviewPlan({ project, story: await json(path.join(project, planned.plan.story)), still: await rendererStill({ project, renderer: "remotion" }), client });
  assert.equal(images.length, review.stills.length);
  for (const { url } of images) {
    const png = Buffer.from(url.slice("data:image/png;base64,".length), "base64");
    assert.ok(png.length > 5000, "a drawn frame, not a blank one");
  }
  assert.equal(new Set(review.stills.map((entry) => entry.sha256)).size, review.stills.length, "every scene looks different");
});
