// The story and shots layers (src/learn/story.js, src/learn/staging.js): the
// set's story pattern and clause-by-clause staging from labelled breakdowns,
// and the plan check that holds a storyboard to the kit's shots.json. Fixture
// transcripts and hand-written labels only.
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { clausesOf, grammarOf, learnShots, measureStaging, planStaging, stagingChecks, withCuts } from "../src/learn/staging.js";
import { learnStory, storySkeleton } from "../src/learn/story.js";

// Words at `step` s a word, punctuation kept on the word.
const timed = (text, step = 0.4) => text.split(/\s+/).map((word, i) => ({ word, start: i * step, end: i * step + step * 0.75 }));
// Four clauses in 10 s: 0–2.4, 2.4–4.8, 4.8–7.5, 7.5–9.6.
const NARRATION = "A robot rolls into the lab, beeping softly. The whole city hums with machines around it. It carries a brain in a jar, still thinking. The friends stare at it, saying nothing.";

test("clauses: split at clause marks, a clause under three words joins the one before", () => {
  const clauses = clausesOf(timed("Dale fixed the roof, then the rain came. Why? Water finds every gap."));
  assert.deepEqual(clauses.map((c) => c.words), [4, 5, 4]);
  assert.deepEqual([clauses[1].start, clauses[1].end], [1.6, 3.5], "\"Why?\" joins the clause before");
  assert.equal(clauses[0].mid, 0.75);
});

// A close on the protagonist, a pull-out to the world, a travel to the next place, then beats there.
const reading = (start, place, framing, camera, shows, action, extra = {}) => ({ start, end: start + 2, place, framing, camera, shows, action, transition: "continuous", new_place: false, literal: true, ...extra });
const PATTERN = [
  reading(0, "kitchen", "close", "push-in", ["protagonist", "toaster"], "pokes toaster", { new_place: true }),
  reading(2, "kitchen", "wide", "pull-out", ["protagonist", "toaster", "house"], ""),
  reading(4, "street", "wide", "travel", ["neighbour"], "", { new_place: true }),
  reading(6, "street", "close", "hold", ["neighbour", "ladder"], "climbs"),
  reading(8, "street", "close", "hold", ["neighbour", "ladder"], "climbs", { literal: false })
];

test("one video's staging: staged ideas, literalness, places, the longest hold and the camera sequence", () => {
  const measured = measureStaging(PATTERN, 10);
  assert.equal(measured.ideas_per_minute, 24, "four of the five clauses stage something new");
  assert.equal(measured.literalness, 0.8);
  assert.equal(measured.locations, 2);
  assert.equal(measured.longest_hold_seconds, 4, "the last two clauses hold the same close with nothing new");
  assert.deepEqual(measured.sequence, ["close", "pull-out", "travel", "close"]);
  assert.deepEqual(grammarOf([measured.sequence, measured.sequence, ["wide", "pan", "wide"]])[0], { pattern: ["close", "pull-out", "travel"], count: 2, videos: 2, of: 3 });
});

test("transitions are held to the pixels: a labelled cut with no hard cut between the clause middles is continuous, and a new place reached that way is a travel", () => {
  const clauses = PATTERN.map((r) => ({ start: r.start, end: r.end, mid: r.start + 1 }));
  const labelled = PATTERN.map((r, i) => ({ ...r, transition: i ? "cut" : "continuous" }));
  const held = withCuts(labelled, clauses, [6.5]);
  assert.deepEqual(held.map((r) => r.transition), ["continuous", "continuous", "continuous", "cut", "continuous"]);
  assert.equal(held[2].camera, "travel", "the street is reached with no hard cut");
  assert.equal(held[3].camera, "hold", "a real cut keeps the labelled camera");
});

const STORY = { protagonist: "named", setup: 0, conflict: 3, stakes: 6, reversal: 8, explanation: "payoff", moves: ["comic-ladder"], ending: "payoff" };
async function fixtureSet(count = 3) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "story-shots-"));
  const words = timed(NARRATION);
  const clauses = clausesOf(words);
  const videos = [];
  for (let i = 0; i < count; i += 1) {
    const id = `v${i}`;
    await writeFile(path.join(dir, `${id}.json`), JSON.stringify({ duration_seconds: 10, words }));
    const staging = clauses.map((_, c) => ({ ...PATTERN[c % PATTERN.length], start: undefined, end: undefined }));
    await writeFile(path.join(dir, `${id}.breakdown.json`), JSON.stringify({ schema: "launchclip.breakdown.v1", measured: { duration_seconds: 10 }, analysis: { story: { ...STORY, moves: i ? STORY.moves : [] }, staging } }));
    videos.push({ id, transcript: `${id}.json`, breakdown: `${id}.breakdown.json` });
  }
  return { dir, videos };
}

test("the story layer: protagonist, beats in order, where the explanation lands, moves and ending as counts", async () => {
  const layer = (await learnStory(await fixtureSet())).data;
  assert.equal(layer.labelled, 3);
  assert.deepEqual(layer.pattern, ["setup", "conflict", "stakes", "reversal"]);
  assert.deepEqual(layer.protagonist[0], { value: "named", count: 3, of: 3 });
  assert.deepEqual(layer.explanation[0], { value: "payoff", count: 3, of: 3 });
  assert.deepEqual(layer.moves, [{ move: "comic-ladder", count: 2, of: 3 }]);
  assert.ok(layer.rules.some((rule) => rule.id === "explanation.payoff" && rule.rule === "rule"));
  assert.ok(layer.rules.some((rule) => rule.id === "moves.comic-ladder" && rule.rule === "habit"));
  assert.ok(!JSON.stringify(layer).includes("robot"), "no word of the narration is kept");
  // Unlabelled: only the protagonist, from the words.
  const set = await fixtureSet(1);
  const bare = (await learnStory({ dir: set.dir, videos: [{ id: "v0", transcript: "v0.json" }] })).data;
  assert.deepEqual([bare.labelled, bare.protagonist[0].value, bare.pattern], [0, "none", []]);
});

test("the shots layer rolls the staging up, and the skeleton follows the story with the explanation as the payoff", async () => {
  const set = await fixtureSet();
  const story = await learnStory(set), learned = await learnShots(set, { layers: { story } }), shots = learned.data;
  assert.equal(shots.labelled, 3);
  assert.deepEqual(shots.grammar[0].pattern, ["close", "pull-out", "travel"]);
  assert.equal(shots.grammar[0].videos, 3);
  assert.equal(shots.ranges.literalness.p50, 1);
  assert.ok(!JSON.stringify(shots).includes("robot"), "no word of the narration is kept");
  const skeleton = learned.files["template/storyboard-skeleton.json"];
  assert.deepEqual(skeleton, storySkeleton(story.data, shots));
  assert.deepEqual(skeleton.sections.map((s) => s.beat), ["setup", "conflict", "stakes", "reversal", "explanation", "ending"]);
  assert.deepEqual(skeleton.staging.camera_grammar, ["close", "pull-out", "travel"]);
});

test("--only shots keeps the kit's story in the skeleton: the story layer is read from story.json when not learned this run", async () => {
  const { learnStyle } = await import("../src/learn/index.js");
  const set = await fixtureSet();
  const story = (await learnStory(set)).data;
  const learned = await learnStyle({ ...set, videos: set.videos.map((video) => ({ ...video, path: `${video.id}.mp4` })) }, { id: "kit", only: "shots", calibration: { measures: [] }, previous: { story } });
  assert.equal(learned.layers.story, undefined, "the story layer is not learned again");
  const skeleton = learned.layers.shots.files["template/storyboard-skeleton.json"];
  assert.deepEqual(skeleton, storySkeleton(story, learned.layers.shots.data));
  assert.deepEqual(skeleton.sections.map((s) => s.beat), ["setup", "conflict", "stakes", "reversal", "explanation", "ending"]);
  // With no story.json (an older kit) the skeleton still has its staging.
  const bare = (await learnShots(set, { layers: {}, options: {} })).files["template/storyboard-skeleton.json"];
  assert.deepEqual([bare.sections, bare.staging.camera_grammar], [[], ["close", "pull-out", "travel"]]);
});

// The kit: a new idea on nearly every clause, nothing held past 4 s, the named thing shown.
const SHOTS = { schema: "launchclip.shots-layer.v1", videos: 13, labelled: 13, unreliable: [],
  ranges: { ideas_per_minute: { p10: 18, p50: 24, p90: 30 }, literalness: { p10: 0.9, p50: 1, p90: 1 }, longest_hold_seconds: { p10: 2, p50: 3, p90: 4 } },
  grammar: [{ pattern: ["close", "pull-out", "travel"], count: 20, videos: 12, of: 13 }] };
const story = (scenes) => ({ format: { duration: 10 }, scenes });

test("plan check: two characters held 10 s while the narration names a robot and a brain fails, naming the lines", () => {
  const held = story([{ id: "talk", module: "toon-world", start: 0, end: 10, params: { cast: [{ id: "maya" }, { id: "theo" }] } }]);
  const checks = stagingChecks({ story: held, words: timed(NARRATION, 0.3), shots: SHOTS });
  const by = Object.fromEntries(checks.map((c) => [c.check, c]));
  assert.equal(by["staged ideas per minute"].ok, false);
  assert.equal(by.literalness.ok, false);
  assert.match(by.literalness.detail, /0 s "A robot rolls into the lab, beeping softly\." \(robot, rolls, beeping, softly\)/);
  assert.match(by.literalness.detail, /4\.8 s "It carries a brain in a jar, still thinking\." \(carries, brain, thinking\)/);
  assert.equal(by["longest hold"].ok, false);
  assert.match(by["longest hold"].detail, /on one place and framing with nothing new.*Lines held: 0 s "A robot/);
  assert.equal(by["camera grammar"].ok, false);
  assert.equal(by["camera grammar"].severity, "warning");
});

test("plan check: a clause-by-clause staging that shows what it names passes", () => {
  const staged = story([
    // Close on the robot, pull out to the city it rolls through, then travel, without a cut, to the jar it carries.
    { id: "robot", module: "toon-world", start: 0, end: 7.5, params: { set: "lab", props: ["city", "machines", "brain", "jar"], cast: [{ id: "robot", cues: [{ at: 0.2, pose: "roll" }, { at: 2.8, pose: "point" }, { at: 4.9, pose: "carry" }] }], camera: [{ at: 0, on: "robot", distance: "close" }, { at: 2.6, on: "robot", distance: "wide" }, { at: 5.1, on: "jar", distance: "wide" }] } },
    { id: "friends", module: "toon-world", start: 7.5, end: 10, params: { set: "hall", cast: [{ id: "friends", cues: [{ at: 0.1, pose: "stare" }] }], camera: [{ at: 0, on: "friends", distance: "mid" }] } }
  ]);
  const checks = stagingChecks({ story: staged, words: timed(NARRATION, 0.3), shots: SHOTS });
  for (const check of checks.filter((c) => c.severity === "error")) assert.equal(check.ok, true, `${check.check}: ${check.detail}`);
  assert.equal(checks.find((c) => c.check === "camera grammar").ok, true, checks.find((c) => c.check === "camera grammar").measured);
});

test("plan check: no kit, no narration or an unreliable kit checks nothing", () => {
  assert.deepEqual(stagingChecks({ story: story([]), words: timed(NARRATION), shots: null }), []);
  assert.deepEqual(stagingChecks({ story: story([]), words: [], shots: SHOTS }), []);
  assert.deepEqual(stagingChecks({ story: story([]), words: timed(NARRATION), shots: { ...SHOTS, unreliable: ["shots.staging"] } }), []);
});

test("plan staging reads a toon-world set object by its place and spot, and a reveal as a pull-out", () => {
  // Close on the kid in her room, pull out to the town, travel along the street, arrive at the lab.
  const world = story([{ id: "one-world", module: "toon-world", start: 0, end: 10, params: {
    set: { place: "street", spots: 3, inside: [0, 2] },
    cast: [{ id: "kid", spot: 0 }, { id: "scientist", spot: 2 }], props: [{ id: "robot-foam", spot: 2 }],
    camera: [{ at: 0, on: "kid", distance: "close" }, { at: 2.6, on: "kid", distance: "reveal" }, { at: 5, spot: 1, distance: "reveal" }, { at: 7.6, on: "robot-foam" }] } }]);
  const { readings, sequence, locations } = planStaging(world, timed(NARRATION, 0.3));
  assert.deepEqual(readings.map((r) => r.place), ["street#0", "street#0", "street#1", "street#2"]);
  assert.deepEqual(readings.map((r) => r.camera), ["hold", "pull-out", "travel", "travel"]);
  assert.equal(locations, 3, "each spot of the world is a place");
  assert.deepEqual(sequence.slice(0, 3), ["close", "pull-out", "travel"], "the kit's signature move");
  assert.ok(!readings.some((r) => /object/.test(r.place)));
});
