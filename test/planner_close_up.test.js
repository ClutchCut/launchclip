// A talking head filmed close, in a tall video: the head fills the frame, so
// nothing fits beside it. From a real run: the planner wrote a list and a
// title as cards over the presenter, tooling dropped both for covering the
// face, and the draft was a bare face with captions that failed the coverage
// and face-time bands. The planner is now told the head fills the frame, and
// a card that draws itself whole takes the frame instead of being dropped.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { storyboardMeasures } from "@launchclip/core/cadence.mjs";
import { DEFAULT_BRAND, HEAD_FILLS_FRAME, directionPrompt, headShareOfFrame, planningPrompt, subjectLines } from "@launchclip/core/planning-prompt.mjs";
import { resolveStory } from "@launchclip/core/story.mjs";
import { fitFaceClear } from "../src/face_clear_fit.js";
import { planStoryboard } from "../src/storyboard_planner.js";

const TALL = { width: 1080, height: 1920, fps: 30, duration: 10 };
const PROFILE = JSON.parse(await readFile(new URL("../kit/profiles/short-talking-head.json", import.meta.url), "utf8"));
// As the subject probe reports a 1920×1080 close-up: the head a quarter of the recording's width.
const CLOSE = { usable: true, reasons: [], framing: "close-up", headroom: 0.1, head: { x: 0.5, y: 0.35, w: 0.2542, h: 0.5 }, source: { width: 1920, height: 1080 } };
// The same head on the 1080×1920 video frame, once the recording fills it: four fifths of the width.
const track = { source: { width: 1080, height: 1920 }, fps: 10, frames: Array.from({ length: 101 }, (_, i) => ({ t: i / 10, head: { x: 0.5, y: 0.45, w: 0.8, h: 0.5 }, body: { x: 0.5, y: 0.6, w: 1, h: 0.8 } })) };
const words = "You are already competing with AI here . It is moving into bloodstock racing breeding training and veterinary work too".split(" ").filter((word) => word !== ".").map((text, i) => ({ text, start: 0.2 + i * 0.5, end: 0.6 + i * 0.5 }));

const list = { id: "roles", module: "icon-row", track: 1, start: 4.6, end: 9, params: { title: "AI is moving into", items: [{ label: "Bloodstock" }, { label: "Racing" }, { label: "Breeding" }] } };
const callout = { id: "note", module: "footage-callout", track: 1, start: 0.5, end: 3, params: { text: "Already here", point: { x: 0.5, y: 0.45 } } };
const board = (scenes) => ({ schema: "launchclip.story.v1", lane: "footage-led", format: TALL, base: { src: "assets/recording.mp4" }, brand: DEFAULT_BRAND, audio: { words: "NARRATION.json" }, overlays: [{ type: "captions", style: "word-highlight" }], scenes });

test("the planner is told when the presenter's head fills the video's frame, and to cut away instead of covering it", () => {
  assert.ok(Math.abs(headShareOfFrame(CLOSE, TALL) - 0.8037) < 0.001);
  // The same recording in a wide video, or a wider shot in a tall one, has room beside the head.
  assert.ok(headShareOfFrame(CLOSE, { width: 1920, height: 1080 }) < HEAD_FILLS_FRAME);
  assert.ok(headShareOfFrame({ ...CLOSE, head: { ...CLOSE.head, w: 0.1 } }, TALL) < HEAD_FILLS_FRAME);
  assert.equal(headShareOfFrame({ ...CLOSE, source: undefined }, TALL), null);

  const told = subjectLines(CLOSE, { profile: PROFILE, format: TALL }).at(-1);
  assert.match(told, /^In this video's frame the presenter's head fills about 80% of the width \(a 1920×1080 recording in a 1080×1920 frame\): nothing fits beside it\. Plan no card over the presenter: a list, a figure, a title, a quote or an illustration is a full-frame insert/);
  assert.match(told, /Cut away for at least 15% of the runtime/);
  for (const roomy of [subjectLines(CLOSE, { profile: PROFILE, format: { width: 1920, height: 1080 } }), subjectLines({ ...CLOSE, source: undefined }, { profile: PROFILE, format: TALL }), subjectLines(CLOSE, { profile: PROFILE })]) assert.ok(!roomy.some((line) => line.includes("nothing fits beside it")));
  // Both model calls carry it: the direction map decides the treatments, the storyboard the scenes.
  const base = { lane: "footage-led", format: TALL, profile: PROFILE, words, subject: CLOSE };
  assert.match(directionPrompt(base), /nothing fits beside it/);
  assert.match(planningPrompt({ ...base, tier: "structured", brand: DEFAULT_BRAND }), /nothing fits beside it/);
});

test("a card that draws itself whole takes the frame when there is no room beside the head; one drawn for the recording does not", () => {
  // The list as the model placed it, over the face.
  const over = { ...list, params: { ...list.params, rect: { x: 140, y: 620, width: 800, height: 520 } } };
  const plan = board([callout, over]);
  // Without the option nothing becomes an insert: the list is dropped, as before.
  const before = fitFaceClear(plan, { words, track, drop: true });
  assert.deepEqual([before.inserted, before.storyboard.scenes.map((scene) => scene.id).includes("roles")], [[], false]);

  const cleared = fitFaceClear(plan, { words, track, drop: true, insert: true });
  const roles = cleared.storyboard.scenes.find((scene) => scene.id === "roles");
  assert.deepEqual([roles.insert, roles.track, roles.params.rect], [true, undefined, undefined]);
  assert.match(cleared.inserted[0], /^roles \(icon-row\) became a full-frame insert: it covered the presenter's face at 4\.6–9 s/);
  // A callout points into the picture: it is not a card on its own, so it is not made one.
  assert.ok(!cleared.inserted.some((entry) => entry.startsWith("note")));
  // The result is a valid story, and a second card over the same seconds does not also take the frame.
  resolveStory(structuredClone(cleared.storyboard), { words, track });
  const twice = fitFaceClear(board([over, { ...over, id: "again", track: 2 }]), { words, track, drop: true, insert: true });
  assert.deepEqual([twice.inserted.length, twice.dropped.length], [1, 1]);
});

test("planning a close-up: the list the model put over the face becomes the cut away the profile needs", async () => {
  // The model's plan, as the real one came back: a list as a card over the presenter.
  const client = { provider: "openai", async runStructured() { return { model: "stub", value: { storyboard_json: JSON.stringify(board([list])) }, usage: { input_tokens: 1, output_tokens: 1 } }; } };
  const report = await planStoryboard({ brief: "AI is moving into the thoroughbred industry.", words, lane: "footage-led", format: TALL, base: "assets/recording.mp4", audio: { words: "NARRATION.json" }, tier: "guided", model: "openai:stub", client, direction: false, maxRepairs: 0, subject: CLOSE, subjectTrack: track, profile: PROFILE });
  assert.ok(report.storyboard, JSON.stringify(report.errors));
  const roles = report.storyboard.scenes.find((scene) => scene.id === "roles");
  assert.equal(roles?.insert, true, report.warnings.join("\n"));
  assert.ok(report.warnings.some((line) => /^face: tooling roles \(icon-row\) became a full-frame insert/.test(line)), report.warnings.join("\n"));
  // The plan as kept: off the face for the list's 4.4 s of 10, inside the short talking-head band, where the dropped card left 100%.
  const measures = storyboardMeasures(resolveStory(structuredClone(report.storyboard), { words, track }));
  const band = PROFILE.measures.face_time;
  assert.ok(measures.face_time >= band.p10 && measures.face_time <= band.p90, `face time ${measures.face_time} outside ${band.p10}–${band.p90}`);
  assert.ok(measures.coverage >= PROFILE.measures.coverage.p10, `coverage ${measures.coverage}`);
});
