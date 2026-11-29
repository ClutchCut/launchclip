import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { bestAttempt, sceneRuns, sceneSpan, sortTake } from "../src/shoot/match.js";
import { PLAN_FILE, SHOOT_PLAN_SCHEMA, checkPlan } from "../src/shoot/plan.js";
import { REPORT_FILE, ingestFootage, readTakes } from "../src/shoot/takes.js";

const scene = (id, lines) => ({ id, setup: "desk", lines, cue: "Plain", framing: "Centre", shot: "medium" });
const PLAN = checkPlan({
  schema: SHOOT_PLAN_SCHEMA, title: "Ten in forty",
  setups: [{ id: "desk", where: "Desk", lighting: "Window", camera: "Tripod", audio: "Clip-on" }],
  videos: [
    { id: "sheet", title: "One shoot sheet", kind: "filmed", format: "short-form",
      script: "I film ten videos in forty minutes. The trick is one shoot sheet. Everything at the desk first, then everything on the sofa. A slate before each take sorts the footage, and it fixes only the first one.",
      scenes: [scene("s1", "I film ten videos in forty minutes."), scene("s2", "The trick is one shoot sheet. Everything at the desk first, then everything on the sofa."), scene("s3", "A slate before each take sorts the footage, and it fixes only the first one.")] },
    { id: "light", title: "One light", kind: "filmed", format: "short-form", script: "Face the window and turn the lamp off.", scenes: [scene("s1", "Face the window and turn the lamp off.")] }
  ]
});
const [SHEET] = PLAN.videos;

// "…|2|…" is a pause of that many seconds; each word takes 0.3 s with 0.1 s after it.
function said(text, from = 0) {
  const out = [];
  let at = from;
  for (const part of text.split(/\s+/).filter(Boolean)) {
    const pause = /^\|(\d+(?:\.\d+)?)\|$/.exec(part);
    if (pause) { at += Number(pause[1]); continue; }
    out.push({ text: part, start: Math.round(at * 100) / 100, end: Math.round((at + 0.3) * 100) / 100 });
    at += 0.4;
  }
  return out;
}
const piece = (text, slate = null) => { const words = said(text); return { start: 0, end: words.at(-1).end + 1, words, slate, name: "CAM_001.mp4" }; };
const r = (value) => Math.round(value * 100) / 100;
const brief = (takes) => takes.map((take) => [take.status, take.by, take.scenes.join("+"), take.score]);

test("a take that runs straight on into the next scene, with no slate, is cut in the pause between them", () => {
  // As a transcriber writes it: digits for the numbers, its own punctuation.
  const run = piece("I film 10 videos in 40 minutes. |2| The trick is one shoot sheet. Everything at the desk first, then everything on the sofa.");
  const takes = sortTake(run, PLAN);
  assert.deepEqual(brief(takes), [["assigned", "words", "s1", 1], ["assigned", "words", "s2", 1]]);
  const pause = [run.words[6].end, run.words[7].start];
  // The first take stops just after its last word and the second starts just before its first, both inside the pause.
  assert.deepEqual([takes[0].start, takes[0].end, takes[1].start, takes[1].end], [0, r(pause[0] + 0.3), r(pause[1] - 0.2), run.end]);
  assert.deepEqual(takes.map((take) => take.heard), ["I film 10 videos in 40 minutes.", "The trick is one shoot sheet. Everything at the desk first, then everything on …"]);

  // Three scenes in one go, and two said in the other order: each still goes to its own scene.
  assert.deepEqual(brief(sortTake(piece("I film ten videos in forty minutes. The trick is one shoot sheet. Everything at the desk first, then everything on the sofa. |1| A slate before each take sorts the footage, and it fixes only the first one."), PLAN)).map((row) => row[2]), ["s1", "s2", "s3"]);
  assert.deepEqual(brief(sortTake(piece("The trick is one shoot sheet. Everything at the desk first, then everything on the sofa. |1| I film ten videos in forty minutes."), PLAN)).map((row) => row[2]), ["s2", "s1"]);
});

test("a run-on take that cannot be cut with confidence is a decision for a person, not an assignment", () => {
  // Scene one in full, then scene two trailing off after its first sentence.
  const [take, ...rest] = sortTake(piece("I film ten videos in forty minutes. |2| The trick is one shoot sheet. Everything at um the desk."), PLAN);
  assert.equal(rest.length, 0);
  assert.deepEqual([take.status, take.by, take.scenes, take.score], ["ambiguous", null, [], 0]);
  assert.match(take.why, /^it runs through 2 scenes \(sheet\/s1, sheet\/s2\) and could not be cut cleanly between them; assign it to sheet\/s1\+s2 to use it for all of them, or to one$/);
  assert.deepEqual(take.candidates.map((entry) => [entry.scene, entry.score >= 0.6]), [["s1", true], ["s2", false]]);
});

test("a slated take that runs on is cut too: the slate's scene by slate, what follows by its words", () => {
  const takes = sortTake(piece("I film ten videos in forty minutes. |1.5| The trick is one shoot sheet. Everything at the desk first, then everything on the sofa.", { video: 1, kind: "scene", n: 1 }), PLAN);
  assert.deepEqual(brief(takes), [["assigned", "slate", "s1", 1], ["assigned", "words", "s2", 1]]);
  assert.deepEqual(takes.map((take) => take.slate), [{ video: 1, kind: "scene", n: 1 }, null]);
  // A slate for scene two on a take that starts with scene one is not believed, and not overruled either.
  const wrong = sortTake(piece("I film ten videos in forty minutes. |1.5| The trick is one shoot sheet. Everything at the desk first, then everything on the sofa.", { video: 1, kind: "scene", n: 2 }), PLAN);
  assert.equal(wrong.length, 1);
  assert.match(wrong[0].why, /the slate names sheet\/s2, but the take starts with the words of sheet\/s1 and runs through 2 scenes/);
});

test("a scene started again inside one take keeps the attempt that says it best, and says what was dropped", () => {
  const flubbed = piece("A slate before each take sorts the footage, and it fixes only them. No. |2| A slate before each take sorts the footage, and it fixes only the first one.", { video: 1, kind: "scene", n: 3 });
  const [take, ...rest] = sortTake(flubbed, PLAN);
  assert.equal(rest.length, 0);
  assert.deepEqual([take.status, take.by, take.scenes], ["assigned", "slate", ["s3"]]);
  // The take is the second attempt alone; its quote is the right wording.
  const second = flubbed.words.findLastIndex((word) => word.text === "A");
  assert.deepEqual([take.start, take.end], [r(flubbed.words[second].start - 0.2), flubbed.end]);
  assert.equal(take.heard, "A slate before each take sorts the footage, and it fixes only the first …");
  assert.deepEqual(take.attempts, { count: 2, kept: 2, dropped: [{ start: 0, end: r(flubbed.words[second - 1].end + 0.3), heard: "A slate before each take sorts the footage, and it fixes only them. No." }] });

  // The better attempt wins even when it came first; of two equal ones, the later.
  const s3 = SHEET.scenes[2];
  assert.equal(bestAttempt(said("A slate before each take sorts the footage, and it fixes only the first one. A slate before each take um"), s3).kept, 0);
  assert.equal(bestAttempt(said("A slate before each take sorts the footage, and it fixes only the first one. A slate before each take sorts the footage, and it fixes only the first one."), s3).kept, 1);
  assert.deepEqual(bestAttempt(said("A slate before each take sorts the footage, and it fixes only the first one."), s3).attempts, []);
});

test("words that are not the scene's are cut off the ends of a take: talk before it, a sentence begun after it", () => {
  const take = piece("Okay, going again. |1| The trick is one shoot sheet. Everything at the desk first, then everything on the sofa. |0.6| The people who");
  const [got, ...rest] = sortTake(take, PLAN);
  assert.equal(rest.length, 0);
  assert.deepEqual([got.status, got.scenes, got.score], ["assigned", ["s2"], 1]);
  assert.deepEqual(got.trimmed, { before: "Okay, going again.", after: "The people who" });
  const first = take.words.findIndex((word) => word.text === "The"), last = take.words.findIndex((word) => word.text === "sofa.");
  assert.deepEqual([got.start, got.end], [r(take.words[first].start - 0.2), r(take.words[last].end + 0.3)]);
  assert.equal(got.heard, "The trick is one shoot sheet. Everything at the desk first, then everything on …");

  const s2 = SHEET.scenes[1];
  // One stray word at an end may be a mishearing: it stays. So does everything when the scene's own last words were not heard.
  for (const text of ["Right. The trick is one shoot sheet. Everything at the desk first, then everything on the sofa. Yes.", "The trick is one shoot sheet. Everything at the desk first, then everything on the couch you know"]) {
    const words = said(text);
    assert.deepEqual(sceneSpan(words, s2), { from: 0, to: words.length }, text);
  }
  // A slated take is trimmed the same way.
  const slated = sortTake(piece("I film ten videos in forty minutes. |1| Was that okay", { video: 1, kind: "scene", n: 1 }), PLAN)[0];
  assert.deepEqual([slated.by, slated.trimmed], ["slate", { before: null, after: "Was that okay" }]);
});

test("a cut never falls inside the take's last word, even when the transcriber's times for the next word run into it", () => {
  const words = said("I film ten videos in forty minutes. The people who");
  // As a transcriber gives them: "minutes." runs to 3.0 s and "The" is said to start at 2.92.
  words[6].end = 3.0;
  words[7].start = 2.92;
  const [take] = sortTake({ start: 0, end: 6, words, slate: null, name: "x.mp4" }, PLAN);
  assert.deepEqual([take.scenes, take.trimmed.after, take.end], [["s1"], "The people who", 3.12]);
});

test("two scenes said with no pause between them are cut at one point, so no sound is used twice", () => {
  const words = said("I film ten videos in forty minutes. The trick is one shoot sheet. Everything at the desk first, then everything on the sofa.");
  // The transcriber's times for the two words at the cut run into each other.
  words[6].end = 2.9;
  words[7].start = 2.84;
  const takes = sortTake({ start: 0, end: 12, words, slate: null, name: "x.mp4" }, PLAN);
  assert.deepEqual(takes.map((take) => take.scenes[0]), ["s1", "s2"]);
  assert.equal(takes[0].end, takes[1].start);
  assert.ok(takes[0].end > 2.8 && takes[0].end < 2.95, String(takes[0].end));
});

test("a phrase two scenes share is not a change of scene", () => {
  // "the footage" and "at the desk" echo other scenes; one stray pair does not start a run.
  const words = said("The trick is one shoot sheet. Everything at the desk first, then everything on the sofa. It fixes only that.");
  assert.deepEqual(sceneRuns(words, SHEET).map((run) => run.scene), ["s2"]);
  assert.deepEqual(sceneRuns(said("Right, lunch is at one."), SHEET), []);
});

test("ingest: one unslated clip of two scenes fills both, and a flubbed take is reported with what was dropped", async () => {
  const block = path.join(await mkdtemp(path.join(os.tmpdir(), "launchclip-cut-test-")), "block");
  await mkdir(path.join(block, "footage"), { recursive: true });
  await writeFile(path.join(block, PLAN_FILE), JSON.stringify(PLAN));
  const clips = {
    "CAM_001.mp4": "I film 10 videos in 40 minutes. |2| The trick is one shoot sheet. Everything at the desk first, then everything on the sofa.",
    "CAM_002.mp4": "Video one, scene three. |1| A slate before each take sorts the footage, and it fixes only them. |2| A slate before each take sorts the footage, and it fixes only the first one."
  };
  for (const name of Object.keys(clips)) await writeFile(path.join(block, "footage", name), name);
  const adapters = { transcribe: async (file) => ({ segments: [{ words: said(clips[path.basename(file)]).map(({ text, start, end }) => ({ word: text, start, end })) }] }), duration: async () => 30 };
  const report = await ingestFootage(block, {}, adapters);
  assert.deepEqual([report.missing, report.ambiguous, report.unmatched, report.ready], [["light/s1"], [], [], ["sheet"]]);
  const { takes } = await readTakes(block);
  assert.deepEqual(takes.map((take) => [take.id, take.file, take.by, take.scenes.join("+"), take.score]), [["t1", "footage/CAM_001.mp4", "words", "s1", 1], ["t2", "footage/CAM_001.mp4", "words", "s2", 1], ["t3", "footage/CAM_002.mp4", "slate", "s3", 1]]);
  assert.ok(takes[0].end < takes[1].start && takes[1].start > 2);
  const text = await readFile(path.join(block, REPORT_FILE), "utf8");
  assert.match(text, /## Started again inside a take \(1\): the attempt that says the scene best is kept\n\n- t3 {2}footage\/CAM_002\.mp4 0:\d\d–0:30 {2}attempt 2 of 2 kept\n {2}dropped 0:\d\d–0:\d\d {2}"A slate before each take sorts the footage, and it fixes only them\."/);
  // Run again: the same three takes, the same ids.
  await ingestFootage(block, {}, adapters);
  assert.deepEqual((await readTakes(block)).takes.map((take) => [take.id, take.start]), takes.map((take) => [take.id, take.start]));
});
