import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runCli } from "../src/cli.js";
import { IDEAS_FILE, pickIdeas, proposeIdeas, readIdeas, writePlan } from "../src/shoot/ideas.js";
import { PLAN_FILE, checkPlan } from "../src/shoot/plan.js";

const IDEAS = [
  { title: "Three feeding mistakes", hook: "Most people overfeed in winter.", angle: "Weigh the hay.", format: "short-form", kind: "filmed", reason: "experience" },
  { title: "What a vet bill hides", hook: "A vet bill has 4 parts.", angle: "Only one part is the vet.", format: "data-explainer", kind: "faceless", reason: "numbers" },
  { title: "The gate latch trick", hook: "This latch cost 4 dollars.", angle: "Hinge side.", format: "short-form", kind: "filmed", reason: "a demonstration" },
  { title: "Why we stopped rugging", hook: "We stopped rugging.", angle: "Coats.", format: "story", kind: "filmed", reason: "a story" }
];
const SCRIPTS = {
  "Three feeding mistakes": "Most people overfeed in winter. Here is what the scales told us after ninety days. Weigh the hay, don't guess it.",
  "What a vet bill hides": "A vet bill has 4 parts. Only one of them is the vet.",
  "The gate latch trick": "This latch cost 4 dollars. It has saved us twice. Fit it on the hinge side, not the latch side."
};
const SETUPS = [{ id: "Desk", where: "Desk by the window", lighting: "Window light", camera: "Phone on a tripod, upright", audio: "Clip-on microphone" }, { id: "spare", where: "Spare room", lighting: "Lamp", camera: "Handheld", audio: "Phone" }];
const sceneOf = (first, last, more = {}) => ({ setup: "Desk", first, last, cue: "Flat and certain", framing: "Centre", shot: "medium-close", broll: [], ...more });

// The model: ideas, then a script per idea, then the shoot plan. `plans` is what it answers to each plan request, in turn.
function model(plans) {
  const requests = [];
  return { requests, client: { provider: "test", async runStructured(request) {
    requests.push(request);
    if (request.schemaName === "launchclip_shoot_ideas") return { value: { ideas: IDEAS }, usage: {} };
    if (request.schemaName === "launchclip_shoot_plan") return { value: plans.shift(), usage: {} };
    const title = Object.keys(SCRIPTS).find((name) => request.input.includes(name));
    return { model: "test", value: { title, narration: SCRIPTS[title], title_options: [title, "B", "C"], beats: [{ beat: "hook", text: SCRIPTS[title] }] }, usage: {} };
  } } };
}
// The scorer: a hook with a digit in it passes every question, one without fails.
const scorer = () => async (url, init) => {
  const body = JSON.parse(init.body);
  return new Response(JSON.stringify({ answers: Object.fromEntries(Object.keys(body.questions).map((key) => [key, { type: "noul", noul: /\d/.test(body.state.text) ? 0.97 : 0.03 }])), model: "scorer", usage: { cost: 0 } }), { status: 200 });
};
const rubric = async (dir) => { const file = path.join(dir, "rubric.json"); await writeFile(file, JSON.stringify({ questions: { has_number: { type: "noul", instructions: "Does the hook state a number?", criteria: { true: "It states a number.", false: "It states none." } } } })); return file; };

test("ideas are scored by the scorer, ranked, and the best that did not fail are picked", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-ideas-test-"));
  const block = path.join(dir, "week"), { requests, client } = model([]);
  const doc = await proposeIdeas(block, "A week at the yard", { count: 4, pick: 3, brand: "A small livery yard", rubric: await rubric(dir) }, { client, fetch: scorer(), apiKey: "k" });
  assert.deepEqual(doc.ideas.map((idea) => [idea.id, idea.score.status, idea.picked]), [["what-a-vet-bill-hides", "passed", true], ["the-gate-latch-trick", "passed", true], ["three-feeding-mistakes", "failed", false], ["why-we-stopped-rugging", "failed", false]]);
  assert.equal(doc.note, "only 2 of 4 hooks did not fail the rubric, so 2 are picked, not 3");
  assert.deepEqual(doc.ideas[2].score.failed, ["has_number"]);
  // The rubric's own questions are the writing rules, and the brand reaches the writer.
  assert.match(requests[0].instructions, /Every hook must meet these rules, which it will be scored against:\n- Always: It states a number\./);
  assert.match(requests[0].input, /Theme: A week at the yard\n\nWho the videos are from and for:\nA small livery yard/);
  assert.deepEqual(await readIdeas(block), doc);

  // With no scorer key the ideas are written and say they are not scored: no score is made up.
  const plain = await proposeIdeas(path.join(dir, "plain"), "A week at the yard", { count: 4, pick: 2 }, { client: model([]).client, env: {} });
  assert.deepEqual([plain.scored, plain.ideas.map((idea) => idea.score), plain.ideas.map((idea) => idea.picked)], [false, [null, null, null, null], [true, true, false, false]]);
  assert.match(plain.note, /^not scored: the scorer needs its key/);

  const picked = await pickIdeas(block, ["three-feeding-mistakes", "what-a-vet-bill-hides", "the-gate-latch-trick"]);
  assert.deepEqual(picked.ideas.map((idea) => [idea.id, idea.picked]), [["three-feeding-mistakes", true], ["what-a-vet-bill-hides", true], ["the-gate-latch-trick", true], ["why-we-stopped-rugging", false]]);
  await assert.rejects(pickIdeas(block, ["nope"]), /no idea nope; the ideas are three-feeding-mistakes,/);
  await assert.rejects(proposeIdeas(block, "", {}, { client }), /what the block is about/);
});

test("the plan is written from the picked ideas: scripts from the script pass, scenes cut from the script by sentence number", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-ideas-test-"));
  const block = path.join(dir, "week");
  await proposeIdeas(block, "A week at the yard", { count: 4, pick: 2 }, { client: model([]).client, env: {} });
  await pickIdeas(block, ["three-feeding-mistakes", "what-a-vet-bill-hides", "the-gate-latch-trick"]);
  await assert.rejects(writePlan(block, {}, { client: model([]).client }), /say where you can film: --setups/);

  // The model's first plan names a setup that does not exist; its second is sound but sloppy at the edges.
  const sound = { setups: SETUPS, videos: [
    { id: "three-feeding-mistakes", scenes: [sceneOf(1, 1), sceneOf(2, 2, { broll: [{ what: "Hay net on the scales", why: "the proof", under: "the scales told us", source: "film" }, { what: "A calendar", why: "time", under: "three months later", source: "draw" }] })] },
    { id: "the-gate-latch-trick", scenes: [sceneOf(2, 9, { shot: "close" }), sceneOf(1, 1)] }
  ] };
  const broken = structuredClone(sound);
  broken.videos[0].scenes[0].setup = "the roof";
  const { requests, client } = model([broken, sound]);
  const written = await writePlan(block, { setups: "My desk by the window, phone on a tripod, clip-on microphone.", seconds: 30 }, { client });
  const plan = checkPlan(JSON.parse(await readFile(path.join(block, PLAN_FILE), "utf8")));
  assert.deepEqual(plan, written.plan);
  // The script pass closes each script with the format's call to action; the scenes are cut from the script as it was written.
  const CTA = " Save this for later.";
  assert.deepEqual(plan.videos.map((video) => [video.id, video.kind, video.script, video.scenes?.map((scene) => scene.lines)]), [
    // The last scene runs to the end of the script whatever number the model gave.
    ["three-feeding-mistakes", "filmed", SCRIPTS["Three feeding mistakes"] + CTA, ["Most people overfeed in winter.", `Here is what the scales told us after ninety days. Weigh the hay, don't guess it.${CTA}`]],
    ["what-a-vet-bill-hides", "faceless", SCRIPTS["What a vet bill hides"] + CTA, undefined],
    // Scenes given out of order are put in order.
    ["the-gate-latch-trick", "filmed", SCRIPTS["The gate latch trick"] + CTA, ["This latch cost 4 dollars.", `It has saved us twice. Fit it on the hinge side, not the latch side.${CTA}`]]
  ]);
  // A setup nobody films in is left out; ids are made plain.
  assert.deepEqual(plan.setups.map((setup) => setup.id), ["desk"]);
  assert.deepEqual(plan.videos[0].scenes[1].broll.map((request) => request.what), ["Hay net on the scales"]);
  assert.deepEqual(written.warnings, ['three-feeding-mistakes scene 2: a B-roll request was dropped because its phrase "three months later" is not a short phrase said in the scene (A calendar)']);
  const plans = requests.filter((request) => request.schemaName === "launchclip_shoot_plan");
  assert.match(plans[0].input, /Video three-feeding-mistakes: Three feeding mistakes \(short-form\)\n1\. Most people overfeed in winter\.\n2\. Here is what the scales told us after ninety days\.\n3\. Weigh the hay, don't guess it\.\n4\. Save this for later\./);
  assert.match(plans[1].input, /Your last plan had these problems; fix every one:\n- video three-feeding-mistakes scene s1: setup "the-roof" is not one of the plan's setups/);
  assert.match(requests.find((request) => request.input.includes("Three feeding mistakes") && !request.schemaName.startsWith("launchclip_shoot")).input, /Open on this hook, word for word: Most people overfeed in winter\./);

  // Run again: the plan is not overwritten unless asked, and scripts already written are kept.
  await assert.rejects(writePlan(block, { setups: "desk" }, { client }), /shoot-plan\.json is already written; --again cuts the scenes anew from the scripts in ideas\.json/);
  assert.equal((await readIdeas(block)).ideas[0].script, `${SCRIPTS["Three feeding mistakes"]} Save this for later.`);
});

test("a plan the model cannot get right is not written: the draft is kept for a person to fix", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-ideas-test-"));
  const block = path.join(dir, "week");
  await proposeIdeas(block, "A week at the yard", { count: 4, pick: 1 }, { client: model([]).client, env: {} });
  const bad = { setups: SETUPS, videos: [{ id: "three-feeding-mistakes", scenes: [sceneOf(1, 3, { setup: "nowhere" })] }] };
  await assert.rejects(writePlan(block, { setups: "desk" }, { client: model([bad, structuredClone(bad)]).client }), /the plan still has \d problem\(s\) after a repair pass; the draft is in .*shoot-plan\.draft\.json/);
  await assert.rejects(readFile(path.join(block, PLAN_FILE)), /ENOENT/);
});

test("shoot ideas, pick and plan --write from the command line", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-ideas-test-"));
  const block = path.join(dir, "week");
  const plan = { setups: SETUPS, videos: [{ id: "the-gate-latch-trick", scenes: [sceneOf(1, 3)] }] };
  let out = "";
  const io = { stdout: { write: (text) => { out += text; } }, stderr: { write: () => {} }, productionAdapters: { shoot: { ideas: { client: model([plan]).client, fetch: scorer(), apiKey: "k" } } } };
  await runCli(["shoot", "ideas", block, "A week at the yard", "--count", "4", "--pick", "2", "--rubric", await rubric(dir)], io);
  assert.match(out, /^A week at the yard: 4 ideas, 2 picked\n\n\[x\] what-a-vet-bill-hides {2}passed {2}faceless, data-explainer\n {4}What a vet bill hides\n {4}"A vet bill has 4 parts\."/);
  assert.match(out, /\[ \] three-feeding-mistakes {2}failed {2}filmed, short-form\n.*\n.*\n {4}fails has_number/);
  out = "";
  await runCli(["shoot", "pick", block, "the-gate-latch-trick,what-a-vet-bill-hides"], io);
  assert.match(out, /2 picked/);
  out = "";
  await runCli(["shoot", "plan", block, "--write", "--setups", "My desk by the window", "--duration", "30"], io);
  assert.match(out, /^written: .*shoot-plan\.json\n(note: the script of .*\n)*next: launchclip shoot sheet /);
  out = "";
  await runCli(["shoot", "plan", block], io);
  assert.match(out, /video 1 {2}filmed {3}short-form {5}The gate latch trick \(1 scenes\)\n {2}video 2 {2}faceless data-explainer What a vet bill hides/);
  assert.equal(JSON.parse(await readFile(path.join(block, IDEAS_FILE), "utf8")).ideas.filter((idea) => idea.script).length, 2);
});
