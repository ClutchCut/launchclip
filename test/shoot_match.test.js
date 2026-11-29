import assert from "node:assert/strict";
import test from "node:test";
import { chooseTakes, matchTake, saidShare, splitAtSlates } from "../src/shoot/match.js";
import { checkPlan } from "../src/shoot/plan.js";
import { findSlates } from "../src/shoot/slate.js";
import { samplePlan, words } from "./helpers/shoot.js";

test("slates are read as a transcriber writes them", () => {
  const read = (text) => findSlates(words(text)).map((slate) => `${slate.video}${slate.kind === "broll" ? "b" : "s"}${slate.n}`);
  assert.deepEqual(read("Video three, scene two. Most people overfeed."), ["3s2"]);
  assert.deepEqual(read("video 3 scene 2 hello video 3 scene 2 hello again Video twenty one, scene twelve."), ["3s2", "3s2", "21s12"]);
  assert.deepEqual(read("Okay. Video number two, and scene four. Go."), ["2s4"]);
  assert.deepEqual(read("video to scene for"), ["2s4"]);
  assert.deepEqual(read("Video one, B-roll two. video one be roll three video twenty-two b roll one"), ["1b2", "1b3", "22b1"]);
  // As Whisper wrote a synthetic voice saying "video three, b-roll two".
  assert.deepEqual(read("Video 3, v -roll 2 You"), ["3b2"]);
  // Talk about a video is not a slate.
  assert.deepEqual(read("In this video three things matter and the scene is set. Watch the video to the end, scene by scene."), []);
  const [slate] = findSlates(words("um Video three, scene two. Most people", 10));
  assert.deepEqual([slate.from, slate.to, slate.start], [1, 5, 10.4]);
  assert.ok(Math.abs(slate.end - 11.9) < 1e-9);
});

test("a long recording is cut at its slates", () => {
  const all = words("Testing testing is this on okay. Video one scene one. Most people overfeed in winter. Video one scene one. Most people overfeed in winter. Video three scene two. Fit it on the hinge side not the latch side.");
  const takes = splitAtSlates(all, 30);
  assert.deepEqual(takes.map((take) => take.slate && `${take.slate.video}/${take.slate.n}`), [null, "1/1", "1/1", "3/2"]);
  assert.equal(takes[1].words.map((word) => word.text).join(" "), "Most people overfeed in winter.");
  assert.equal(takes.at(-1).end, 30);
  assert.equal(splitAtSlates(words("Most people overfeed in winter."), 4).length, 1);
});

test("a take goes to its slate, then to its words; an unclear one is never guessed", () => {
  const plan = checkPlan(samplePlan());
  const take = (text, slate = null, name = "clip.mov") => matchTake({ words: words(text), slate, name }, plan);

  const slated = take("Most people over feed in winter", { video: 1, kind: "scene", n: 1 });
  assert.deepEqual([slated.status, slated.by, slated.video, slated.scenes], ["assigned", "slate", "feed", ["s1"]]);

  const byWords = take("So here is what the scales told us after ninety days. Sorry. Here is what the scales told us after ninety days.");
  assert.deepEqual([byWords.status, byWords.by, byWords.video, byWords.scenes], ["assigned", "words", "feed", ["s2"]]);

  // One take that runs through a whole video holds every scene it says.
  const through = take("This latch cost four dollars and it has saved us twice. Fit it on the hinge side, not the latch side.");
  assert.deepEqual([through.video, through.scenes], ["gate", ["s1", "s2"]]);

  // The slate names one scene, the words are plainly another.
  const wrong = take("Fit it on the hinge side, not the latch side.", { video: 1, kind: "scene", n: 1 });
  assert.equal(wrong.status, "ambiguous");
  assert.match(wrong.why, /the slate says "video 1, scene 1", but the words are those of gate\/s2/);

  // Half heard: nearest scene named, not assigned.
  const partial = take("what the scales told us last year was different");
  assert.equal(partial.status, "ambiguous");
  assert.deepEqual([partial.candidates[0].video, partial.candidates[0].scene], ["feed", "s2"]);

  assert.equal(take("Most people", { video: 2, kind: "scene", n: 1 }).status, "ambiguous", "video 2 is faceless");
  assert.match(take("anything at all here", { video: 3, kind: "scene", n: 5 }).why, /video 3 has 2 scenes/);

  const other = take("Right, lunch is at one and then we do the paddock.");
  assert.deepEqual([other.status, other.why], ["unmatched", "the words fit no scene of this block"]);

  assert.deepEqual([take("", { video: 1, kind: "broll", n: 1 }).broll, take("", null, "hay-net-scales.mov").broll], ["b1", "b1"]);
  // The second B-roll of a video is its own request, whichever scene asked for it.
  const two = samplePlan();
  two.videos[0].scenes[2].broll = [{ what: "Hands on the scales", why: "the habit", under: "Weigh the hay", source: "film" }];
  assert.equal(matchTake({ words: [], slate: { video: 1, kind: "broll", n: 2 }, name: "x.mov" }, checkPlan(two)).broll, "b2");
  assert.equal(take("", null, "IMG_0042.mov").status, "unmatched");
  assert.ok(saidShare("Weigh the hay, don't guess it.", "weigh the hay dont guess it weigh the hay dont guess it") === 1);
});

test("two videos that say the same line make an ambiguous take, not a coin toss", () => {
  const twin = samplePlan();
  twin.videos[2].script = "Most people overfeed in winter. Fit it on the hinge side, not the latch side.";
  twin.videos[2].scenes[0].lines = "Most people overfeed in winter.";
  const result = matchTake({ words: words("Most people overfeed in winter."), slate: null }, checkPlan(twin));
  assert.equal(result.status, "ambiguous");
  assert.match(result.why, /fit feed\/s1 and gate\/s1 equally/);
});

test("the last good take of a scene is used, pickups follow it, and a scene with none is missing", () => {
  const plan = checkPlan(samplePlan());
  const take = (id, video, scenes, mark = null, status = "assigned") => ({ id, video, scenes, mark, status });
  const { chosen, missing } = chooseTakes(plan, [
    take("t1", "feed", ["s1"]), take("t2", "feed", ["s1"], "good"), take("t3", "feed", ["s1"], "redo"),
    take("t4", "feed", ["s2"]), take("t5", "feed", ["s2"]), take("t6", "feed", ["s2"], "pickup"),
    take("t7", "gate", ["s1", "s2"]), take("t8", "gate", ["s2"], null, "ambiguous"), take("t9", "feed", ["s3"], "redo")
  ]);
  assert.deepEqual(chosen, { "feed/s1": ["t2"], "feed/s2": ["t5", "t6"], "gate/s1": ["t7"], "gate/s2": ["t7"] });
  assert.deepEqual(missing, ["feed/s3"]);
});
