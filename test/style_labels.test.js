// Labels by the agent (docs/LEARNED_STYLES_RFC.md open question 7): with no
// model key the agent running the skill writes each video's breakdown, `style
// labels check` holds it to the paid breakdown's schema, and the finish step
// learns the script layer from it. The make path's breakdown and the agent's
// give the same script layer. Fixture transcripts and breakdowns only.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { learnScript } from "../src/learn/script.js";
import { clausesOf } from "../src/learn/staging.js";
import { normalizeRecordingTranscript } from "../src/recording_edit.js";
import { templatePack } from "../src/learn/index.js";
import { checkLabels, prepareSet, styleFinishLabels } from "../src/style_from_link.js";
import { folderSet, styleLearnCommand } from "../src/style_learn.js";

const STORIES = path.resolve(import.meta.dirname, "../examples/story");
// Three of our own explainers, with beats placed by hand on their scene starts.
const SET = [
  { id: "rule-of-72", transcript: "explainer-9x16/NARRATION.json", hook: "contrast", beats: [["hook", 0], ["proof", 4.4], ["mechanism", 11.2], ["payoff", 21.2]] },
  { id: "cache", transcript: "camera-grammar-9x16/NARRATION.json", hook: "curiosity-gap", beats: [["hook", 0], ["proof", 2.7], ["payoff", 9.1], ["mechanism", 15.5]] },
  { id: "spf", transcript: "presenter-9x16/NARRATION.json", hook: "contrast", beats: [["hook", 0], ["proof", 4.415], ["payoff", 11.295]] }
];
const said = (what) => `${what}, said in the labeller's own words.`;
const analysisOf = (entry) => ({
  summary: said("A short explainer"), format: "breakdown", editing_style: "animated-explainer",
  hook: { visual: null, spoken: { kind: entry.hook, line: "a number, then a turn" }, text: null, agree: "the surprise", formula: "[small thing] becomes [big thing]" },
  script: { strategy: said("Each beat answers the question the last one raised"), beats: entry.beats.map(([role, start]) => ({ role, start, does: `the ${role}` })) },
  visuals: said("Flat shapes"), motion: said("Quick pushes"), captions: said("Word by word"), voice: said("Calm"), music: "not heard", effects: "not heard",
  why_it_may_work: [said("The turn at the start")], borrow: [said("The order of beats")], leave: [said("The subject")],
  story: { protagonist: "none", setup: 0, conflict: null, stakes: null, reversal: null, explanation: "up-front", moves: [], ending: "payoff" },
  // One staging entry a clause of the video's own narration.
  staging: entry.clauses.map((_, i) => ({ place: "flat card", framing: "mid", shows: [`shape ${i}`], action: "", camera: "push-in", transition: i ? "cut" : "continuous", new_place: !i, literal: true }))
});
const withClauses = async (entry) => ({ ...entry, clauses: clausesOf(normalizeRecordingTranscript(JSON.parse(await readFile(path.join(STORIES, entry.transcript), "utf8")))) });
const sheets = async (video, clauses, folder) => [path.join(folder, "clauses-001.jpg")];
// What breakDown writes before anyone analyses the video: measures, transcript lines, analysis null.
const skeleton = async (entry) => ({ schema: "launchclip.breakdown.v1", id: entry.id, source: { file: `${entry.id}.mp4` }, measured: { duration_seconds: JSON.parse(await readFile(path.join(STORIES, entry.transcript), "utf8")).duration_seconds }, notes: [], transcript: [], analysis: null });

async function fixtureSet() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "labels-set-"));
  for (const entry of SET) {
    await writeFile(path.join(dir, `${entry.id}.mp4`), "x");
    await copyFile(path.join(STORIES, entry.transcript), path.join(dir, `${entry.id}.json`));
  }
  return dir;
}
const agentBreakDown = async (video) => {
  const entry = SET.find((item) => item.id === path.parse(video).name);
  const folder = path.join(path.dirname(video), ".breakdowns", entry.id);
  return { status: "needs-analysis", problems: ["analysis is empty"], folder, doc: await skeleton(entry) };
};
// The agent's step: fill in analysis in each waiting breakdown, the rest of the file as it is.
async function label(dir, change = (analysis) => analysis) {
  for (const entry of SET) {
    const file = path.join(dir, `${entry.id}.breakdown.json`);
    const doc = JSON.parse(await readFile(file, "utf8"));
    await writeFile(file, JSON.stringify({ ...doc, analysis: change(analysisOf(await withClauses(entry)), entry) }));
  }
}

test("no key: each video waits with its empty breakdown and frame strips; good labels pass the check", async () => {
  const dir = await fixtureSet();
  const prepared = await prepareSet(dir, null, { agent: true, breakDown: agentBreakDown, sheets });
  assert.equal(prepared.breakdowns, 0);
  assert.deepEqual(prepared.waiting.map((entry) => entry.id), ["cache", "rule-of-72", "spf"]);
  assert.deepEqual(prepared.waiting[0].strips.map((file) => path.basename(file)), ["hook.jpg", "sheet.jpg"]);
  assert.equal(prepared.waiting[0].duration, 22.255, "the measured duration, for the beat times");
  assert.ok(prepared.waiting[0].clauses.length > 3 && prepared.waiting[0].clause_sheets.length === 1, "each clause's times and its frame sheet, for the staging labels");
  assert.equal((await checkLabels(dir)).status, "refused", "an empty analysis is refused");
  await label(dir);
  const check = await checkLabels(dir);
  assert.equal(check.status, "passed", JSON.stringify(check.videos));
  // A breakdown the agent has written is kept on a re-run, and counted.
  const again = await prepareSet(dir, null, { agent: true, breakDown: agentBreakDown, sheets });
  assert.equal(again.breakdowns, 3);
  assert.equal(again.waiting.length, 0);
});

test("labels check refuses a missing, malformed or out-of-time breakdown, and one that copies the transcript, with the reason", async () => {
  const dir = await fixtureSet();
  await prepareSet(dir, null, { agent: true, breakDown: agentBreakDown, sheets });
  const narration = JSON.parse(await readFile(path.join(STORIES, SET[0].transcript), "utf8")).text;
  await label(dir, (analysis, entry) => entry.id === "rule-of-72" ? { ...analysis, summary: narration.split(/\s+/).slice(4, 16).join(" "), script: { ...analysis.script, beats: [...analysis.script.beats, { role: "cta_or_loop", start: 99, does: "asks" }] } } : analysis);
  await writeFile(path.join(dir, "cache.breakdown.json"), "{ not json");
  await writeFile(path.join(dir, "late.mp4"), "x");
  const check = await checkLabels(dir);
  assert.equal(check.status, "refused");
  const of = (id) => check.videos.find((entry) => entry.id === id);
  assert.match(of("late").problems[0], /late\.breakdown\.json is missing/);
  assert.match(of("cache").problems[0], /not JSON/);
  assert.ok(of("rule-of-72").problems.some((problem) => /beats\[4\] \(cta_or_loop\) starts at 99 s, outside the video \(0 to 26 s\)/.test(problem)), of("rule-of-72").problems.join("; "));
  assert.ok(of("rule-of-72").problems.some((problem) => /analysis\.summary copies 8 or more of the transcript's words/.test(problem)));
  assert.equal(of("spf").status, "passed");
  // Story and staging are held to their kinds and to one staging entry a clause.
  const spfFile = path.join(dir, "spf.breakdown.json"), doc = JSON.parse(await readFile(spfFile, "utf8"));
  await writeFile(spfFile, JSON.stringify({ ...doc, analysis: { ...doc.analysis, story: { ...doc.analysis.story, protagonist: "hero" }, staging: doc.analysis.staging.slice(1) } }));
  const spf = (await checkLabels(dir)).videos.find((entry) => entry.id === "spf").problems;
  assert.ok(spf.some((problem) => /analysis\.story\.protagonist must be one of named, typed, you, none/.test(problem)), spf.join("; "));
  assert.ok(spf.some((problem) => /analysis\.staging has \d+ entries; the narration has \d+ clauses/.test(problem)), spf.join("; "));
});

test("finish: the script layer is learned again from the labels, the card gains a hook and beats, and the media goes", async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "labels-home-"));
  const env = { LAUNCHCLIP_HOME: home };
  const dir = await fixtureSet();
  await prepareSet(dir, null, { agent: true, breakDown: agentBreakDown, sheets });
  // The kit as --from left it: every layer, a card without beats, and the script layer's unlabelled beats marked unreliable.
  const kit = path.join(home, "formats", "fixture-kit");
  await mkdir(path.join(kit, "template"), { recursive: true });
  const draft = { ...JSON.parse(await readFile(new URL("../kit/styles/neon-explainer.json", import.meta.url), "utf8")), name: "draft" };
  await writeFile(path.join(kit, "template", "style.json"), JSON.stringify(templatePack(draft, {}, [], { id: "fixture-kit" }).pack));
  await writeFile(path.join(kit, "card.json"), JSON.stringify({ schema: "launchclip.format-card.v1", id: "fixture-kit", format: "breakdown", layout: "animated-explainer", aspect: "9:16", hook: { visual: null, spoken: null, text: null }, beats: [] }));
  await writeFile(path.join(kit, "look.json"), JSON.stringify({ schema: "launchclip.look-targets.v1", id: "fixture-kit", unreliable: ["reference.palette", "script.beat"] }));
  await writeFile(path.join(kit, "PROVENANCE.md"), "# fixture-kit: provenance\n");
  await writeFile(path.join(dir, "set.json"), JSON.stringify({ link: "https://example.com/@channel", platform: "youtube", account: "channel", count: 10, listed: 30, listed_at: "2026-12-07T00:00:00.000Z", videos: SET.map((entry) => ({ id: entry.id, url: `https://example.com/${entry.id}`, views: 1000, outlier: 3 })), labels: { status: "waiting", id: "fixture-kit", format: "breakdown", layout: "animated-explainer", failed: [], keep_media: false, make: "why kettles sing" } }));
  const learn = (where, options) => styleLearnCommand(where, options, env, { calibrate: async () => ({ measures: [] }) });

  await assert.rejects(styleFinishLabels(dir, { id: "fixture-kit" }, env, { learn }), /the labels are not ready[\s\S]*analysis is empty/);
  await label(dir);
  const result = await styleFinishLabels(dir, { id: "fixture-kit" }, env, { learn });
  const card = JSON.parse(await readFile(path.join(kit, "card.json"), "utf8"));
  assert.equal(card.hook.spoken, "contrast");
  assert.deepEqual(card.beats.map((beat) => beat.role), ["hook", "proof", "mechanism", "payoff"]);
  assert.equal(card.aspect, "9:16", "the card keeps what the script layer does not learn");
  // The story and shots layers come with the script layer, from the same labels.
  const story = JSON.parse(await readFile(path.join(kit, "story.json"), "utf8")), shots = JSON.parse(await readFile(path.join(kit, "shots.json"), "utf8"));
  assert.deepEqual([story.labelled, shots.labelled, story.explanation[0].value], [3, 3, "up-front"]);
  assert.equal(JSON.parse(await readFile(path.join(kit, "template", "storyboard-skeleton.json"), "utf8")).sections[1].beat, "explanation", "an up-front explanation comes right after the setup");
  const look = JSON.parse(await readFile(path.join(kit, "look.json"), "utf8"));
  assert.ok(look.unreliable.includes("reference.palette") && !look.unreliable.includes("script.beat"), look.unreliable.join(", "));
  assert.match(await readFile(path.join(kit, "PROVENANCE.md"), "utf8"), /## Sources[\s\S]*labelled by the agent running the skill \(3 breakdowns/);
  assert.equal(existsSync(dir), false, "the media is deleted");
  assert.deepEqual(result.beats, { status: "learned", breakdowns: 3, of: 3, by: "agent" });
  assert.match(result.make.message, /the agent makes the video.*--style fixture-kit/);
});

test("parity: the make path's breakdown and the agent's give the same script layer", async () => {
  const model = await fixtureSet(), agent = await fixtureSet();
  // The make path: a model fills in the same analysis the agent writes.
  const modelBreakDown = async (video, options) => {
    assert.ok(options.client);
    const entry = SET.find((item) => item.id === path.parse(video).name);
    return { status: "ready", problems: [], folder: "", doc: { ...await skeleton(entry), analysis: analysisOf(await withClauses(entry)) } };
  };
  assert.equal((await prepareSet(model, { runStructured: async () => ({}) }, { breakDown: modelBreakDown })).breakdowns, 3);
  await prepareSet(agent, null, { agent: true, breakDown: agentBreakDown, sheets });
  await label(agent);
  assert.equal((await checkLabels(agent)).status, "passed");
  const layer = async (dir) => learnScript(await folderSet(dir), {}, { probe: async () => { throw new Error("durations come from the transcripts"); } });
  const [made, labelled] = [await layer(model), await layer(agent)];
  assert.deepEqual(labelled, made);
  assert.deepEqual(made.hook.map((entry) => entry.value), ["contrast", "curiosity-gap"]);
  assert.ok(made.beats.length >= 4);
});
