// `launchclip script variations` from the topic to a chosen SCRIPT.json, with
// no key (the agent writes and a second reader reads) and with a model.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runCli } from "../src/cli.js";
import { makeOptionsFromFlags, validateMakeOptions } from "../src/make/options.js";
import { checkScriptVariations, pickScriptVariation, planScriptVariations, writeScriptVariations } from "../src/script_variations.js";
import { dialogueWithoutFfmpeg } from "./helpers/make_animation.js";
import { recordedRun } from "./helpers/make_recorded_run.js";

const fixture = async (name) => JSON.parse(await readFile(new URL(`./fixtures/script-variations/${name}.json`, import.meta.url), "utf8"));
const popcorn = await fixture("popcorn");
const tent = await fixture("tent");
const TOPIC = "Why popcorn pops";
// This seed deals the shapes popcorn.json was written to: a, c and d.
const DEAL = { duration: 35, seed: "pop52" };
const json = async (...parts) => JSON.parse(await readFile(path.join(...parts), "utf8"));
const save = (project, name, value) => writeFile(path.join(project, "scripts", name), JSON.stringify(value));

async function workspace(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "launchclip-script-set-"));
  const home = process.env.LAUNCHCLIP_HOME;
  process.env.LAUNCHCLIP_HOME = path.join(root, "home");
  t.after(async () => {
    if (home === undefined) delete process.env.LAUNCHCLIP_HOME; else process.env.LAUNCHCLIP_HOME = home;
    await rm(root, { recursive: true, force: true });
  });
  return { root, project: path.join(root, "set"), history: path.join(root, "home", "scripts", "history.json") };
}

async function cli(...args) {
  let out = "";
  await runCli(args, { stdout: { write: (text) => { out += text; } }, stderr: { write() {} } });
  return out;
}

// What a reader answers for a packet: `favourite` is a line from the script they liked best.
function readingOf(packet, { favourite, would = "maybe" } = {}) {
  const parts = packet.split(/^## Script /m).slice(1).map((part) => ({ number: part.match(/^\d+/)[0], text: part }));
  const liked = parts.find((part) => favourite && part.text.includes(favourite)) ?? parts[0];
  return {
    scripts: parts.map(({ number }) => ({ script: number, wants: "to eat it", lost_at: 0, knew_subject_at: 1, guessed_at: 0, silent_beat: 5, only_this_topic: "a seventh is water", laughs: [{ beat: 1, words: "lunch" }], confusing: "", weakest: { beat: 2, why: "slower" }, learned: "Its own water cooks it.", send: { would: number === liked.number ? "yes" : would, to: "my sister", line: "pumice you can eat" } })),
    best_first: [liked.number, ...parts.map((part) => part.number).filter((number) => number !== liked.number)],
    why: "It is odd."
  };
}

test("from a topic to a chosen script with no key: deal, write, check, read, pick", async (t) => {
  const { project, history } = await workspace(t);
  assert.match(await cli("script", "variations", TOPIC, "--out", project, "--duration", "35", "--seed", "pop52"), /3 scripts to write for "Why popcorn pops".*pitch all 6, write the best 3/s);
  const brief = await readFile(path.join(project, "scripts/WRITE.md"), "utf8");
  for (const wanted of ["scripts/VARIATIONS.json", "Invent no study", "One comparison", "no plot"]) assert.ok(brief.toLowerCase().includes(wanted.toLowerCase()), wanted);

  await save(project, "VARIATIONS.json", popcorn);
  assert.match(await cli("script", "variations", "check", project), /to-read.*Heard, with no pictures: Popcorn is a baby plant's packed lunch/s);
  assert.deepEqual((await json(project, "scripts/PLAN.json")).slots.map((slot) => slot.id), ["a", "c", "d"]);
  await assert.rejects(pickScriptVariation(project, "c"), /has not passed/);

  const packet = await readFile(path.join(project, "scripts/READER.md"), "utf8");
  const read = packet.match(/"read": "([0-9a-f]+)"/)[1];
  await save(project, "READER.json", { ...readingOf(packet, { favourite: "pumice you can eat" }), read });
  const report = JSON.parse(await cli("script", "variations", "check", project, "--json"));
  assert.equal(report.status, "ready");
  assert.equal(report.best_first[0], "c");
  const sheet = await readFile(path.join(project, "scripts/SCRIPTS.md"), "utf8");
  assert.ok(sheet.indexOf("There is a volcano") < sheet.indexOf("What you are really eating"));
  assert.match(sheet, /one opinion on the page, not audience data/);

  assert.match(await cli("script", "variations", "pick", project, "c"), /picked c: There is a volcano in your kitchen/);
  const script = await json(project, "SCRIPT.json");
  assert.equal(script.plan.skeleton, "one-comparison");
  assert.equal(script.narration, script.narration_lines.map((line) => line.text).join(" "));
  assert.equal(script.variation.beats.at(-1).say, "");
  assert.ok(!script.narration.includes("bath"));
  assert.equal((await json(project, "ANGLE.json")).angles.length, 3);

  // The next set knows what this one used, and moves on.
  assert.equal((await json(history)).scripts.length, 3);
  const next = await planScriptVariations(TOPIC, { out: `${project}-2`, duration: 35 });
  assert.ok(next.plan.avoid.names.includes("Mei"));
  assert.ok(next.plan.slots.filter((slot) => ["said-straight", "one-comparison", "really-is"].includes(slot.shape)).length <= 1);
});

test("a changed script has to be read again, and an old reading is not taken for it", async (t) => {
  const { project } = await workspace(t);
  await planScriptVariations(TOPIC, { out: project, ...DEAL });
  await save(project, "VARIATIONS.json", popcorn);
  await checkScriptVariations(project);
  const packet = await readFile(path.join(project, "scripts/READER.md"), "utf8");
  await save(project, "READER.json", { ...readingOf(packet), read: packet.match(/"read": "([0-9a-f]+)"/)[1] });
  assert.equal((await checkScriptVariations(project)).status, "ready");
  const changed = structuredClone(popcorn);
  changed.scripts[0].beats[0].see += " It is not pleased.";
  await save(project, "VARIATIONS.json", changed);
  assert.equal((await checkScriptVariations(project)).status, "to-read");
});

test("a script that keeps failing is dropped with the reason, and another kind is dealt in its place", async (t) => {
  const { project } = await workspace(t);
  await planScriptVariations(TOPIC, { out: project, ...DEAL });
  const lecture = (say) => { const set = structuredClone(popcorn); set.scripts.find((script) => script.id === "c").beats[1].say = say; return set; };
  const lines = ["Here's how it works. Rock traps water.", "Most people think rock is dry. It traps water.", "Let's break it down. Rock traps water."];
  const reports = [];
  for (const line of lines) {
    await save(project, "VARIATIONS.json", lecture(line));
    reports.push(await checkScriptVariations(project));
    // Asking again about the same words costs nothing.
    if (reports.length === 1) assert.equal((await checkScriptVariations(project)).scripts.find((entry) => entry.id === "c").rewrites_left, 2);
  }
  assert.deepEqual(reports.map((report) => report.status), ["rewrite", "rewrite", "to-write"]);
  const [dropped] = reports[2].dropped;
  assert.equal(dropped.shape, "one-comparison");
  assert.ok(dropped.reason);
  assert.equal(reports[2].dealt.length, 1);
  assert.deepEqual(reports[2].missing, reports[2].dealt);
  assert.match(await readFile(path.join(project, "scripts/WRITE.md"), "utf8"), new RegExp(`Script ${reports[2].dealt[0]}`, "i"));
});

test("with a model it writes, sends back what fails, and has a reader of its own judge", async (t) => {
  const { project } = await workspace(t);
  const calls = [];
  const broken = structuredClone(popcorn);
  broken.scripts[0].beats[0].say = "Did you know popcorn is a baby plant's packed lunch?";
  const writer = { provider: "openai", model: "writer", async runStructured(request) { calls.push(["writer", request]); return { model: "writer", usage: {}, value: calls.length === 1 ? broken : { ...popcorn, scripts: [popcorn.scripts[0]] } }; } };
  const reader = { provider: "openai", model: "reader", async runStructured(request) { calls.push(["reader", request]); return { model: "reader", usage: {}, value: readingOf(request.input, { favourite: "pumice you can eat" }) }; } };
  const notices = [];
  const report = await writeScriptVariations(TOPIC, { out: project, ...DEAL, client: writer, reader, say: (line) => notices.push(line) });
  assert.equal(report.status, "ready");
  assert.deepEqual(calls.map(([who, request]) => `${who} ${request.schemaName}`), ["writer launchclip_script_variations", "writer launchclip_script_variations", "reader launchclip_script_reader"]);
  assert.match(calls[1][1].input, /## Sent back/);
  assert.ok(notices.every((line) => /PAID call/.test(line)));
  // The reader is told neither what each script means nor what the writer was asked for.
  assert.ok(!calls[2][1].input.includes(popcorn.scripts[0].truth.fact) && !calls[2][1].input.includes("Your answer"));
});

test("a writer that hands back the same words runs out of tries instead of going round for ever", async (t) => {
  const { project } = await workspace(t);
  const broken = structuredClone(popcorn);
  for (const script of broken.scripts) script.beats[0].say = "Did you know this?";
  let calls = 0;
  const client = { async runStructured() { calls += 1; return { usage: {}, value: broken }; } };
  const report = await writeScriptVariations(TOPIC, { out: project, ...DEAL, client });
  assert.notEqual(report.status, "ready");
  assert.equal(report.dropped.length >= 3, true);
  assert.ok(calls <= 14, String(calls));
});

test("make says a chosen script as it is written: no concept or script call, and its pictures reach the planner", async (t) => {
  const { root, project } = await workspace(t);
  await planScriptVariations(TOPIC, { out: project, ...DEAL });
  await save(project, "VARIATIONS.json", popcorn);
  await pickScriptVariation(project, "c", { force: true });
  const inputs = [];
  const fixtureRun = await recordedRun({ screenshots: [], answers: { launchclip_direction: (request) => { inputs.push(request.input); return { direction_json: "" }; } } });
  t.after(() => fixtureRun.cleanup());
  const { report, calls } = await fixtureRun.run({ scriptFile: path.join(project, "SCRIPT.json"), cwd: root, stopAfter: "storyboard" }, { adapters: { synthesizeDialogue: dialogueWithoutFfmpeg([]) } });
  assert.equal(report.script.source, "given");
  assert.equal(report.script.variation.shape, "one-comparison");
  assert.ok(!calls.includes("launchclip_make_script") && !calls.some((name) => /concept/.test(name)), calls.join(", "));
  const script = await json(root, "video/SCRIPT.json");
  assert.equal(script.narration, (await json(project, "SCRIPT.json")).narration);
  assert.ok(inputs.join("\n").includes("so close that the golden kernels stand up like a mountain range"));
});

test("make --script-variations writes the set itself and makes the reader's favourite", async (t) => {
  const { root } = await workspace(t);
  const dealt = path.join(root, "video/scripts/PLAN.json");
  const answers = {
    // tent.json is a "bad plan" story about a tent, so that is what this set deals.
    launchclip_script_variations: async () => {
      const plan = await json(dealt);
      await writeFile(dealt, JSON.stringify({ ...plan, topic: "Packing up a tent", kind: "general", slots: [{ ...plan.slots[0], shape: "bad-plan", tone: "funny" }] }));
      return { crowded: "A tent, folded fast.", inventory: ["Tents hold air."], scripts: [{ ...tent, id: "a" }] };
    },
    launchclip_script_reader: (request) => readingOf(request.input)
  };
  const fixtureRun = await recordedRun({ screenshots: [], answers });
  t.after(() => fixtureRun.cleanup());
  const make = () => fixtureRun.run({ scriptVariations: 1, duration: 30, cwd: root, out: "video", stopAfter: "storyboard" }, { adapters: { synthesizeDialogue: dialogueWithoutFfmpeg([]), env: { LAUNCHCLIP_HOME: process.env.LAUNCHCLIP_HOME } } });
  const { report, lines } = await make();
  assert.equal(report.script.source, "variations");
  assert.equal(report.script.variation.shape, "bad-plan");
  assert.ok(lines.some((line) => /PAID call/.test(line)));
  assert.ok((await readFile(path.join(root, "video/scripts/SCRIPTS.md"), "utf8")).includes(tent.title));
  // The set is paid for once: the same make again keeps the script.
  const again = await make();
  assert.equal(again.report.script.set.reused, true);
  assert.equal(again.calls.filter((name) => name === "launchclip_script_variations").length, 1);
});

test("the script options are refused where they make no sense", () => {
  const refused = (options, pattern) => assert.throws(() => validateMakeOptions(options), pattern);
  refused({ scriptFile: "SCRIPT.json", scriptVariations: "3" }, /not both/);
  refused({ scriptVariations: "9" }, /from 1 to 5/);
  refused({ tone: "funny" }, /add --script-variations 3/);
  refused({ scriptFile: "SCRIPT.json", animation: true }, /ordinary video/);
  assert.equal(makeOptionsFromFlags({ script: "SCRIPT.json" }).scriptFile, "SCRIPT.json");
});
