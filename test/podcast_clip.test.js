import assert from "node:assert/strict";
import test from "node:test";
import { captionPlan, chunkWords } from "@launchclip/core/captions.mjs";
import { maskStats } from "@launchclip/core/subject.mjs";
import { validateStory } from "@launchclip/core/story.mjs";
import { followPlan, headFor, parseSeats, speakerAt } from "../src/subject/follow.js";
import { assignSpeakers, stretches } from "../src/subject/speakers.js";
import { loadEditingStyle } from "../src/editing_style.js";
import { checkLayoutProject } from "../src/layout_check.js";
import { RECIPES_DIR } from "../src/studio/catalogue.js";
import { readExamples } from "../src/studio/examples.js";
import path from "node:path";
import { readFile, stat } from "node:fs/promises";

const RATE = 16000;
// A voice: harmonics of f0 with the given roll-off, as a 16 kHz signal over [start, end].
function voice(audio, start, end, f0, rolloff) {
  for (let i = Math.floor(start * RATE); i < Math.floor(end * RATE); i += 1) {
    let v = 0;
    for (let h = 1; h * f0 < 7000; h += 1) v += Math.sin((2 * Math.PI * h * f0 * i) / RATE) / h ** rolloff;
    audio[i] = 0.2 * v * (0.8 + 0.2 * Math.sin((2 * Math.PI * 3 * i) / RATE));
  }
}

test("speaker turns: two voices are told apart, named in the order heard, and turns merge runs", () => {
  const audio = new Float32Array(RATE * 7);
  const lines = [[0, 1, "low"], [1.4, 2.4, "high"], [2.8, 3.8, "low"], [4.2, 5.2, "high"], [5.6, 6.6, "high"]];
  const words = [];
  for (const [start, end, who] of lines) {
    voice(audio, start, end, who === "low" ? 110 : 230, who === "low" ? 2 : 0.6);
    words.push({ word: "one", start, end: start + 0.45 }, { word: "two.", start: start + 0.5, end });
  }
  const result = assignSpeakers(words, audio, { speakers: 2 });
  assert.deepEqual(result.speakers, ["S1", "S2"]);
  assert.deepEqual(result.words.map((word) => word.speaker), ["S1", "S1", "S2", "S2", "S1", "S1", "S2", "S2", "S2", "S2"]);
  assert.deepEqual(result.turns.map((turn) => [turn.speaker, turn.start, turn.end]), [["S1", 0, 1], ["S2", 1.4, 2.4], ["S1", 2.8, 3.8], ["S2", 4.2, 6.6]]);
  assert.equal(stretches(words).length, 5, "a sentence end closes a stretch");
});

test("the face track keeps each person's head, left to right, when several are in view", () => {
  const width = 192, height = 108, alpha = new Uint8Array(width * height);
  const person = (cx) => { for (let y = 20; y < height; y += 1) for (let x = cx - (y < 45 ? 10 : 22); x < cx + (y < 45 ? 10 : 22); x += 1) alpha[y * width + x] = 255; };
  person(150); person(40);
  const stats = maskStats(alpha, width, height);
  assert.equal(stats.people, "several");
  assert.equal(stats.heads.length, 2);
  assert.ok(stats.heads[0].x < 0.3 && stats.heads[1].x > 0.7, JSON.stringify(stats.heads));
  person(40);
  assert.equal(maskStats(new Uint8Array(width * height), width, height).heads, undefined);
});

test("the follow crop cuts to the speaker's seat, follows a lone face and holds through small drift", () => {
  const two = { people: "several", head: { x: 0.25, y: 0.3, w: 0.1, h: 0.2 }, heads: [{ x: 0.25, y: 0.3, w: 0.1, h: 0.2 }, { x: 0.75, y: 0.3, w: 0.1, h: 0.2 }] };
  const one = (x) => ({ people: "one", head: { x, y: 0.3, w: 0.2, h: 0.3 } });
  const frames = [];
  for (let i = 0; i < 60; i += 1) {
    const t = i / 10;
    frames.push({ t, ...(t < 4 ? two : t < 5 ? one(0.5) : one(0.53)) });
  }
  const track = { source: { width: 1280, height: 720, duration: 6 }, frames };
  const words = [{ text: "a", start: 0, end: 1.9, speaker: "S1" }, { text: "b", start: 2, end: 6, speaker: "S2" }];
  assert.equal(speakerAt(words, 1.95), "S1", "a gap keeps the last speaker");
  assert.deepEqual(parseSeats("S1=left, S2=right"), { S1: "left", S2: "right" });
  assert.throws(() => parseSeats("S1=top"), /seat one of/);
  assert.equal(headFor(two, "centre").x, 0.25);
  const plan = followPlan(track, words, { seats: { S1: "left", S2: "right" } });
  // S1 left, cut to S2 right, the camera cuts to S2 alone (a jump), a 0.03 drift is held.
  assert.deepEqual(plan.map((segment) => [segment.start, segment.speaker, segment.x]), [[0, "S1", 0.25], [2, "S2", 0.75], [4, "S2", 0.5]]);
  assert.equal(plan.at(-1).end, 6);
  // Inside one crop, a phrase break at least a second on punches tight, the next one goes wide; a new speaker opens wide.
  const lines = [{ text: "One,", start: 0, end: 0.5, speaker: "S1" }, { text: "two.", start: 0.6, end: 1.0, speaker: "S1" }, { text: "Three,", start: 1.3, end: 1.9, speaker: "S1" }, { text: "four", start: 2.6, end: 3.4, speaker: "S1" }, { text: "five", start: 4, end: 6, speaker: "S2" }];
  const punched = followPlan(track, lines, { seats: { S1: "left", S2: "right" } });
  assert.deepEqual(punched.filter((segment) => segment.start < 4).map((segment) => [segment.start, segment.zoom]), [[0, 1], [1.3, 1.3], [2.6, 1]]);
  assert.equal(punched.find((segment) => segment.speaker === "S2").zoom, 1);
  assert.ok(followPlan(track, lines, { tight: 1 }).every((segment) => segment.zoom === 1));
  // The crop stays inside the frame.
  const edge = followPlan({ ...track, frames: frames.map((frame) => ({ ...frame, people: "one", heads: undefined, head: { x: 0.02, y: 0.3, w: 0.1, h: 0.2 } })) }, words);
  assert.ok(edge.every((segment) => segment.x >= 0.158 - 1e-3), JSON.stringify(edge));
});

test("captions break where the speaker changes and colour each line by its speaker", () => {
  const words = [{ text: "So", start: 0, end: 0.2, speaker: "S1" }, { text: "why?", start: 0.25, end: 0.5, speaker: "S1" }, { text: "Because", start: 0.55, end: 0.9, speaker: "S2" }];
  const chunks = chunkWords(words, { maxWords: 4 });
  assert.deepEqual(chunks.map((chunk) => chunk.words.map((word) => word.speaker)), [["S1", "S1"], ["S2"]]);
  const brand = { colors: { bg: "#06070d", primary: "#fdb022", accent: "#46d4ff", ink: "#06070d", paper: "#f2eee6" } };
  const plan = captionPlan(chunks, { type: "captions", style: "word-highlight", speakers: { S1: "primary", S2: "#46d4ff" } }, { brand, format: { width: 1080, height: 1920 } });
  const on = (id) => plan.tweens.find((tween) => tween.id === id && tween.from)?.to.color;
  assert.equal(on("cap-001-w0"), "#fdb022");
  assert.equal(on("cap-002-w0"), "#46d4ff");
  const errors = [];
  validateStory({ schema: "launchclip.story.v1", title: "t", lane: "motion", format: { width: 1080, height: 1920, fps: 30, duration: 2 }, scenes: [], overlays: [{ type: "captions", speakers: { S1: "#12345" } }] }).errors?.forEach((entry) => errors.push(entry));
  assert.ok(errors.some((entry) => /speakers must map/.test(entry)), errors.join("\n"));
});

test("Podcast clip is a ready editing style with a measured edit spec", async () => {
  const style = await loadEditingStyle("podcast-clip");
  assert.equal(style.status, "ready");
  for (const key of ["pace", "busyness", "motion", "sound", "render"]) assert.ok(style.edit[key], key);
  assert.ok(style.edit.render.still_share.max <= 0.05);
});

test("the Podcast clip starter recipe is a project that passes the layout check, with its example", async () => {
  const dir = path.join(RECIPES_DIR, "story-podcast");
  const recipe = JSON.parse(await readFile(path.join(dir, "recipe.json"), "utf8"));
  assert.equal(recipe.layout, "podcast-clip");
  const story = JSON.parse(await readFile(path.join(dir, recipe.example.story), "utf8"));
  assert.equal(story.editing_style, "podcast-clip");
  assert.ok(story.overlays.some((overlay) => overlay.type === "captions" && overlay.speakers));
  const report = await checkLayoutProject(dir, { story });
  assert.equal(report.status, "passed", JSON.stringify(report.findings.filter((finding) => finding.severity === "error")));
  // The example video is published on the examples release, not kept in git (kit/recipes/examples.json).
  const example = readExamples().videos["story-podcast"];
  assert.ok(example && example.bytes > 500_000 && example.bytes < 4.5 * 1024 * 1024, `story-podcast example: ${JSON.stringify(example)}`);
});
