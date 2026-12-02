// A filmed video planned before it is filmed (src/shoot/draft.js): the
// script's words at the plan's pace, a stand-in presenter, and the plan moved
// onto the real words once the take is cut.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { DRAFT_FILE, SCREEN_STAND_IN, estimateWords, plannedWords, isDraft, draftVideo, retimeStory, retimeVideo, retimer } from "../src/shoot/draft.js";
import { ESTIMATE, PLAN_FILE } from "../src/shoot/plan.js";
import { samplePlan } from "./helpers/shoot.js";

async function block() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-draft-"));
  await writeFile(path.join(dir, PLAN_FILE), JSON.stringify(samplePlan()));
  return dir;
}
// No ffmpeg in a test: the stand-in is a small file of its own.
const loop = async (_source, out) => { await writeFile(out, "stand-in"); };
const env = { LAUNCHCLIP_HOME: path.join(os.tmpdir(), "launchclip-draft-no-home") };

test("the estimate says the script at the plan's pace, in order, with a breath after each sentence", () => {
  const script = "Most people overfeed in winter. Weigh the hay, don't guess it.";
  const words = estimateWords(script);
  assert.deepEqual(words.map((word) => word.text), script.split(" "));
  for (const [i, word] of words.entries()) {
    assert.ok(word.end > word.start, word.text);
    if (i) assert.ok(word.start >= words[i - 1].end, `${word.text} starts after ${words[i - 1].text}`);
  }
  // Ten words at 2.5 a second is four seconds of speech, plus a lead-in and the pauses.
  const speech = words.reduce((sum, word) => sum + word.end - word.start, 0);
  assert.ok(Math.abs(speech - words.length / ESTIMATE.WORDS_PER_SECOND) < 0.1, `${speech}`);
  const pause = words[5].start - words[4].end;
  assert.ok(pause > 0.3 && pause > words[1].start - words[0].end, `a sentence ends with a pause: ${pause}`);
  assert.deepEqual(estimateWords(""), []);
});

test("draft lays out a filmed video for planning before filming, and never over a real recording", async () => {
  const dir = await block();
  const made = await draftVideo(dir, "feed", { loop, env });
  const project = path.join(dir, "videos", "feed");
  assert.deepEqual([made.id, made.stand_in, made.words], ["feed", "drawn", 21]);
  const narration = JSON.parse(await readFile(path.join(project, "NARRATION.json"), "utf8"));
  assert.deepEqual([narration.provider, narration.words[0].text, narration.words.at(-1).text], ["estimate", "Most", "it."]);
  assert.ok(made.duration > narration.words.at(-1).end);
  assert.match(await readFile(path.join(project, "assets", "brief.md"), "utf8"), /Under "the scales told us", B-roll to film: Hay net on the hanging scales\. .*scene id broll-b1/);
  assert.equal(isDraft(project), true);
  // Drafting again replaces its own stand-in.
  await draftVideo(dir, "feed", { loop, env });
  // A recording joined from takes is never replaced by a stand-in.
  await writeFile(path.join(project, "assets", "recording.mp4"), "the real take, joined");
  await assert.rejects(draftVideo(dir, "feed", { loop, env }), /is a real recording/);
  await mkdir(path.join(dir, "videos", "gate", "assets"), { recursive: true });
  await writeFile(path.join(dir, "videos", "gate", "assets", "recording.mp4"), "filmed");
  await assert.rejects(draftVideo(dir, "gate", { loop, env }), /is a real recording/);
  await assert.rejects(draftVideo(dir, "numbers", { loop, env }), /is faceless/);
  await assert.rejects(draftVideo(dir, "nope", { loop, env }), /no video nope/);
});

test("a time on the estimate lands on the same words as said, whatever the pace and a word said differently", () => {
  const estimated = [{ text: "Most", start: 0, end: 0.4 }, { text: "people", start: 0.4, end: 0.8 }, { text: "overfeed.", start: 0.8, end: 1.2 }, { text: "Weigh", start: 1.6, end: 2 }, { text: "it.", start: 2, end: 2.4 }];
  // Said slower, with a long pause, "people" heard as "folk".
  const real = [{ text: "Most", start: 1, end: 1.5 }, { text: "folk", start: 1.5, end: 2 }, { text: "overfeed", start: 2, end: 2.8 }, { text: "weigh", start: 4, end: 4.4 }, { text: "it", start: 4.4, end: 5 }];
  const at = retimer(estimated, real);
  assert.deepEqual([at(0), at(0.8), at(1.2), at(1.6), at(2.4), at(3)], [1, 2, 2.8, 4, 5, 5.6]);
  // Inside a word the time moves on a straight line, and never backwards.
  let last = -1;
  for (let t = 0; t <= 3; t += 0.05) { const moved = at(t); assert.ok(moved >= last, `${t} → ${moved}`); last = moved; }
});

test("retime moves the plan onto the cut take: scenes keep their ids and choices, notes stay on them", async () => {
  const dir = await block();
  await draftVideo(dir, "feed", { loop, env });
  const project = path.join(dir, "videos", "feed");
  const narration = JSON.parse(await readFile(path.join(project, "NARRATION.json"), "utf8"));
  const word = (text) => narration.words.find((entry) => entry.text === text);
  const story = {
    schema: "launchclip.story.v1", lane: "footage-led", format: { width: 1080, height: 1920, fps: 30, duration: 10 },
    audio: { words: "NARRATION.json" }, base: { src: "assets/recording.mp4", fit: "cover" },
    overlays: [{ type: "captions", style: "word-highlight", hide: [[word("Most").start, word("winter.").end]] }],
    scenes: [
      { id: "hook", module: "emphasis-caption", track: 1, start: word("Most").start, end: word("winter.").end, params: { text: "Overfeeding" } },
      { id: "broll-b1", module: "callout", insert: true, start: word("scales").start, end: word("us").end, params: { title: "B-roll to film", body: "Hay net on the scales" } }
    ]
  };
  await writeFile(path.join(project, "storyboard.json"), JSON.stringify(story));
  await assert.rejects(retimeVideo(dir, "feed"), /still the estimate/);
  // The real take, cut: every word half a second later and said 1.5 times slower.
  const real = narration.words.map((entry) => ({ text: entry.text.replace(/[.,]/g, ""), start: 0.5 + entry.start * 1.5, end: 0.5 + entry.end * 1.5 }));
  await writeFile(path.join(project, "NARRATION.json"), JSON.stringify({ schema_version: "launchclip.narration.v1", provider: "recording", words: real }));
  await mkdir(path.join(project, "recording"));
  await writeFile(path.join(project, "recording", "edit-plan.json"), "{}");
  const done = await retimeVideo(dir, "feed");
  assert.equal(done.scenes, 2);
  const timed = JSON.parse(await readFile(path.join(project, "storyboard.json"), "utf8"));
  const near = (a, b) => Math.abs(a - b) < 0.02;
  const hook = timed.scenes[0], broll = timed.scenes[1];
  assert.deepEqual([hook.id, hook.module, hook.params, broll.id, broll.params.body], ["hook", "emphasis-caption", { text: "Overfeeding" }, "broll-b1", "Hay net on the scales"]);
  assert.ok(near(hook.start, real[0].start) && near(hook.end, real[4].end), JSON.stringify(hook));
  assert.ok(near(broll.start, real.find((entry) => entry.text === "scales").start), JSON.stringify(broll));
  assert.ok(near(timed.overlays[0].hide[0][1], real[4].end));
  assert.deepEqual([timed.base.edl, timed.format.duration > real.at(-1).end], ["recording/edit-plan.json", true]);
  // The plan is no longer a draft; doing it again is refused.
  assert.equal(isDraft(project), false);
  assert.ok(existsSync(path.join(project, "shoot", "draft-retimed.json")));
  await assert.rejects(retimeVideo(dir, "feed"), new RegExp(`no ${DRAFT_FILE.replace(".", "\\.")}`));
});

test("retimeStory leaves what has no time alone", () => {
  const words = [{ text: "a", start: 0, end: 1 }];
  const story = { scenes: [{ id: "x", module: "m" }], format: { duration: 2 } };
  assert.deepEqual(retimeStory(story, words, [{ text: "a", start: 1, end: 3 }]), { scenes: [{ id: "x", module: "m" }], format: { duration: 3.5 } });
});

test("a screen-camera video's stand-in is the whole look, and its brief says what each scene shows", async () => {
  const dir = await block();
  const plan = samplePlan();
  const feed = plan.videos.find((video) => video.id === "feed");
  feed.style = "screen-camera";
  feed.scenes[0].shows = "The feed calculator, typing in a weight";
  await writeFile(path.join(dir, PLAN_FILE), JSON.stringify(plan));
  const composed = [];
  const compose = async (options) => { composed.push(options); await writeFile(options.out, "composed stand-in"); };
  await draftVideo(dir, "feed", { loop: () => assert.fail("a screen-camera stand-in is composed, not looped"), compose, env });
  assert.equal(composed.length, 1);
  assert.equal(composed[0].screen, SCREEN_STAND_IN);
  assert.deepEqual([composed[0].loop, composed[0].draft, composed[0].out], [true, true, path.join(dir, "videos", "feed", "assets", "recording.mp4")]);
  const brief = await readFile(path.join(dir, "videos", "feed", "assets", "brief.md"), "utf8");
  assert.match(brief, /editing_style "screen-camera"/);
  assert.match(brief, /on the screen: The feed calculator, typing in a weight/);
});

test("a screen-camera video's scenes keep their planned seconds, the time beyond the words spent as pauses after sentences", () => {
  const video = { style: "screen-camera", script: "One two. Three four.", scenes: [{ lines: "One two.", seconds: 10 }, { lines: "Three four.", seconds: 1 }] };
  const words = plannedWords(video);
  assert.deepEqual(words.map((word) => word.text), ["One", "two.", "Three", "four."]);
  const straight = estimateWords("Three four.");
  // The first scene takes its 10 s; the second starts there, said at the plan's pace.
  assert.ok(Math.abs(words[2].start - (10 + straight[0].start)) < 0.02, JSON.stringify(words));
  assert.ok(words[1].end < 3);
  assert.deepEqual(plannedWords({ script: "One two. Three four.", scenes: video.scenes }), estimateWords("One two. Three four."));
});
