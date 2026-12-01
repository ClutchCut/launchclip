import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { isBlock } from "../src/shoot/block.js";
import { IDEAS_FILE } from "../src/shoot/ideas.js";
import { blockOverview } from "../src/shoot/overview.js";
import { PLAN_FILE } from "../src/shoot/plan.js";
import { TAKES_FILE, TAKES_SCHEMA } from "../src/shoot/takes.js";
import { samplePlan } from "./helpers/shoot.js";

const folder = async () => { const block = path.join(await mkdtemp(path.join(os.tmpdir(), "launchclip-overview-")), "week"); await mkdir(block); return block; };
const take = (id, video, scene, more = {}) => ({ id, file: `footage/${id}.mov`, start: 0, end: 4, source: "footage", slate: null, heard: "words", mark: null, status: "assigned", by: "slate", video, scenes: [scene], broll: null, score: 1, why: "slate", candidates: [], ...more });
const states = (overview) => Object.fromEntries(overview.steps.map((step) => [step.id, step.done]));

test("a block with ideas only stops at the plan, and says what to ask for", async () => {
  const block = await folder();
  let overview = await blockOverview(block);
  assert.deepEqual([overview.next, overview.steps[0].state, overview.videos], ["ideas", "No ideas yet", []]);
  assert.match(overview.steps[0].action.command, /^launchclip shoot ideas week /);
  await writeFile(path.join(block, IDEAS_FILE), JSON.stringify({ theme: "Stable week", ideas: [{ title: "a", picked: true }, { title: "b" }] }));
  assert.equal(await isBlock(block), true);
  overview = await blockOverview(block, { key: "week" });
  assert.deepEqual([overview.key, overview.title, overview.next, overview.steps[0].state, overview.steps[0].done], ["week", "Stable week", "plan", "2 proposed, 1 picked", true]);
  assert.match(overview.steps[1].action.command, /^launchclip shoot plan week --write/);
  // A plan that is there but cannot be filmed says why on the plan step.
  await writeFile(path.join(block, PLAN_FILE), "{");
  assert.match((await blockOverview(block)).steps[1].problem, /is not JSON/);
});

test("a planned block walks film, sort and make as its takes arrive, with one next thing at a time", async () => {
  const block = await folder();
  const plan = samplePlan();
  await writeFile(path.join(block, PLAN_FILE), JSON.stringify(plan));
  const filmed = plan.videos.filter((video) => video.kind !== "faceless");
  let overview = await blockOverview(block, { freeBytes: async () => 50e9 });
  assert.deepEqual(states(overview), { ideas: true, plan: true, film: false, sort: false, make: false });
  assert.deepEqual([overview.next, overview.steps[2].action, overview.counts.filmed, overview.counts.scenes], ["film", { label: "Start filming", view: "storyboard" }, 0, 5]);
  // Capture counts every line to camera and every B-roll shot the person films: five scenes and one hay net.
  assert.deepEqual(overview.capture, { done: 0, total: 6 });
  assert.equal(overview.steps[0].state, "The plan was written directly");
  // The faceless video needs no footage: it can be made while the rest is filmed, but filming stays the next thing.
  assert.match(overview.steps[4].action.label, /^Make the faceless one$/);
  assert.deepEqual([overview.make.fits, /You have 50 GB/.test(overview.make.line)], [true, true]);

  // One scene filmed and one take nobody could place: settling it comes after carrying on filming.
  const first = filmed[0];
  await writeFile(path.join(block, TAKES_FILE), JSON.stringify({ schema: TAKES_SCHEMA, takes: [take("t1", first.id, first.scenes[0].id), take("t2", null, null, { status: "ambiguous", scenes: [], by: null })] }));
  overview = await blockOverview(block, { freeBytes: async () => 50e9 });
  assert.deepEqual([overview.next, overview.steps[2].action.label, overview.steps[3].action.label, overview.counts.filmed, overview.counts.ambiguous], ["film", "Carry on filming", "Settle 1 take", 1, 1]);
  assert.equal(overview.videos.find((video) => video.id === first.id).filmed, 1);
  assert.deepEqual([overview.steps[3].action.view, overview.capture], ["storyboard", { done: 1, total: 6 }]);

  // Every scene filmed: making is next, and a disk too full to make says so.
  const all = filmed.flatMap((video) => video.scenes.map((scene, index) => take(`${video.id}-${index}`, video.id, scene.id)));
  await writeFile(path.join(block, TAKES_FILE), JSON.stringify({ schema: TAKES_SCHEMA, takes: all }));
  overview = await blockOverview(block, { freeBytes: async () => 1e6 });
  assert.deepEqual(states(overview), { ideas: true, plan: true, film: true, sort: true, make: false });
  assert.deepEqual([overview.next, overview.steps[4].action.do, overview.steps[4].action.only.length, overview.make.fits], ["make", "make", 3, false]);
  assert.equal(overview.steps[3].action.quiet, true);
});
