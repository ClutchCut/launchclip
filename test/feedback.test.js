// launchclip stills --measure: the fast feedback loop on a plan or a video, with no render.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { FEEDBACK_SCHEMA, feedbackWindow, frameIndices, measureFeedback, placeFindings, sceneFindings, sceneKeys, windowExpectations } from "../src/feedback.js";

const scenes = [{ id: "a", start: 0, end: 2 }, { id: "b", start: 2, end: 3.5 }, { id: "c", start: 3.5, end: 5 }];

test("the window: the whole video, start-end seconds or one scene, and bad values refused", () => {
  assert.deepEqual(feedbackWindow(5, scenes), { start: 0, end: 5 });
  assert.deepEqual(feedbackWindow(5, scenes, { window: "1.5-9" }), { start: 1.5, end: 5 });
  assert.deepEqual(feedbackWindow(5, scenes, { scene: "b" }), { start: 2, end: 3.5, scene: "b" });
  assert.throws(() => feedbackWindow(5, scenes, { scene: "z" }), /no scene z; the scenes are a, b, c/);
  assert.throws(() => feedbackWindow(5, scenes, { window: "3-2" }), /--window takes start-end/);
  assert.throws(() => feedbackWindow(5, scenes, { window: "1-2", scene: "a" }), /not both/);
});

test("a scene's key changes with it, its neighbours and the story around it, and with nothing else", () => {
  const story = { format: { width: 1080 }, scenes: [...scenes, { id: "d", start: 5, end: 6 }] };
  const before = Object.fromEntries(sceneKeys(story).map((key) => [key.id, key.hash]));
  const edited = structuredClone(story);
  edited.scenes[0].params = { title: "new" };
  const after = Object.fromEntries(sceneKeys(edited).map((key) => [key.id, key.hash]));
  assert.notEqual(after.a, before.a);
  assert.notEqual(after.b, before.b, "a transition draws across the boundary");
  assert.deepEqual([after.c, after.d], [before.c, before.d]);
  const restyled = { ...story, brand: { color: "#f00" } };
  assert.ok(sceneKeys(restyled).every((key) => key.hash !== before[key.id]));
  assert.notEqual(sceneKeys(story, { width: 270 })[0].hash, before.a, "the capture size is in the key");
});

test("frames on the 30 fps grid, contiguous across scenes", () => {
  assert.deepEqual(frameIndices(0, 0.1), [0, 1, 2]);
  assert.deepEqual(frameIndices(2, 2.1), [60, 61, 62]);
  assert.deepEqual([...frameIndices(0, 2), ...frameIndices(2, 3.5)], frameIndices(0, 3.5));
});

test("a later window keeps the profile's bands but drops the hook, the size and the duration", () => {
  const opening = windowExpectations(null, { width: 1080, height: 1920 }, { start: 0, end: 4 });
  assert.equal(opening.duration_seconds, undefined);
  assert.equal(opening.width, undefined);
  assert.ok(opening.maximum_first_motion_seconds > 0);
  const later = windowExpectations(null, { width: 1080, height: 1920 }, { start: 2, end: 6 });
  assert.equal(later.maximum_first_motion_seconds, undefined);
  assert.equal(later.minimum_hook_events, undefined);
  assert.equal(later.maximum_still_share, opening.maximum_still_share);
});

test("findings are put on the video's clock and named by scene", () => {
  const placed = placeFindings([
    { category: "stillness", severity: "major", message: "Still from 0:00.50 to 0:01.00 (0.50 s): push.", start_seconds: 0.5, end_seconds: 1 },
    { category: "motion", severity: "major", message: "Only 0.0 camera moves." }
  ], { start: 2, end: 5 }, scenes);
  assert.deepEqual(placed[0], { category: "stillness", severity: "major", at: [2.5, 3], scene: "b", message: "Still from 0:02.50 to 0:03.00 (0.50 s): push." });
  assert.deepEqual(placed[1].at, [2, 5]);
  assert.equal(placed[1].scene, null);
});

// A planned project with a stand-in preview, browser, ffmpeg and measures.
async function planned(t) {
  const project = await mkdtemp(path.join(os.tmpdir(), "launchclip-feedback-"));
  t.after(() => rm(project, { recursive: true, force: true }));
  await mkdir(path.join(project, ".launchclip/finish"), { recursive: true });
  const story = { format: { width: 1080, height: 1920, fps: 30, duration: 0.5 }, scenes: [{ id: "a", start: 0, end: 0.2 }, { id: "b", start: 0.2, end: 0.5 }] };
  await writeFile(path.join(project, ".launchclip/finish/story.resolved.json"), JSON.stringify(story));
  await writeFile(path.join(project, "PLAYER-MANIFEST.json"), JSON.stringify({ story: ".launchclip/finish/story.resolved.json", format: story.format }));
  const captured = [];
  const commands = [];
  const adapters = {
    buildPreview: async (dir) => {
      const text = await readFile(path.join(dir, ".launchclip/finish/story.resolved.json"), "utf8");
      await mkdir(path.join(dir, ".launchclip/preview"), { recursive: true });
      await writeFile(path.join(dir, ".launchclip/preview/composition.html"), "");
      await writeFile(path.join(dir, ".launchclip/preview/preview.json"), JSON.stringify({ story_sha256: createHash("sha256").update(text).digest("hex") }));
    },
    capture: async ({ times, width }) => { captured.push(...times); assert.equal(width, 360); return { frames: times.map((at) => ({ t: at, png: Buffer.from(`png ${at}`) })) }; },
    run: async (command, args) => { commands.push([command, ...args]); await writeFile(args.at(-1), "made"); return { stdout: "" }; },
    motion: async () => ({ cuts: [], motion: { still_share: 0.6, longest_still_seconds: 0.4, hold_ratio: 0.9, camera_moves: 0, camera_moves_per_minute: 0, still_spans: [{ start: 0.1, end: 0.4, seconds: 0.3 }], change_energy: { p50: 0.1 } }, motion_bursts_per_minute: 0, frame_count: 15, optical_flow: { velocity_pixels_per_second: { p90: 1 } }, look: {} })
  };
  return { project, story, captured, commands, adapters };
}

test("a plan's report: frames from the live page cached by scene, measured, written as JSON, a summary and a sheet", async (t) => {
  const { project, story, captured, commands, adapters } = await planned(t);
  const first = await measureFeedback(project, {}, adapters);
  assert.equal(first.schema, FEEDBACK_SCHEMA);
  assert.equal(first.source, "live-page");
  assert.equal(captured.length, 15, "0.5 s at 30 fps");
  assert.deepEqual(first.scenes.map((scene) => [scene.id, scene.cached]), [["a", false], ["b", false]]);
  assert.ok(first.findings.some((entry) => entry.category === "stillness" && entry.scene === "a"), "the still span from 0.1 s is in scene a");
  assert.equal(first.ok, false);
  assert.ok(first.trust.needs_render.some((entry) => /motion blur/.test(entry)));
  assert.ok(first.trust.needs_render.some((entry) => /frame faults/.test(entry)), "the live page is not checked for frame faults");
  assert.ok(!first.findings.some((entry) => entry.category === "frame-fault"));
  for (const file of ["feedback.json", "summary.md"]) assert.ok(existsSync(path.join(project, "qa/feedback", file)));
  assert.match(await readFile(path.join(project, "qa/feedback/summary.md"), "utf8"), /## What is off[\s\S]*\(a\), stillness/);
  // Packed losslessly at 30 fps; the sheet tiles the strip.
  assert.ok(commands.some((command) => command.includes("-framerate") && command.includes("30") && command.includes("libx264rgb") && command.includes("0")));
  assert.ok(commands.some((command) => command.some((arg) => /tile=6x/.test(String(arg)))));

  // Nothing changed: no capture. Scene b changed: only its frames (and its neighbour a's) again.
  captured.length = 0;
  const again = await measureFeedback(project, {}, adapters);
  assert.equal(captured.length, 0);
  assert.deepEqual(again.scenes.map((scene) => scene.cached), [true, true]);
  story.scenes.push({ id: "c", start: 0.5, end: 0.5 });
  story.scenes[1].params = { title: "changed" };
  await writeFile(path.join(project, ".launchclip/finish/story.resolved.json"), JSON.stringify(story));
  const changed = await measureFeedback(project, { scene: "a" }, adapters);
  assert.deepEqual(captured.length, 6, "scene a only, re-keyed by its changed neighbour");
  assert.deepEqual(changed.window, { start: 0, end: 0.2, scene: "a" });
});

test("a video file: a window is cut losslessly and measured; the whole video is measured as it is", async (t) => {
  const { project, commands, adapters } = await planned(t);
  const video = path.join(project, "clip.mp4");
  await writeFile(video, "");
  const probe = { ...adapters, run: async (command, args) => (command === "ffprobe" ? { stdout: JSON.stringify({ streams: [{ width: 1080, height: 1920 }], format: { duration: "8" } }) } : adapters.run(command, args)) };
  let faultsAsked = 0;
  probe.faults = async (file, { shots }) => { faultsAsked += 1; assert.equal(shots, null); return { faults: [{ kind: "frozen", start: 0.5, end: 1, detail: "no change for 15 frames (0.5 s)" }] }; };
  const cut = await measureFeedback(video, { window: "2-4" }, probe);
  const frozen = cut.findings.find((entry) => entry.category === "frame-fault");
  assert.deepEqual([frozen.at, frozen.message], [[2.5, 3], "frozen: no change for 15 frames (0.5 s)"], "on the video's clock");
  assert.equal(cut.ok, false);
  assert.equal(faultsAsked, 1);
  assert.equal(cut.source, "video");
  assert.deepEqual(cut.window, { start: 2, end: 4 });
  assert.ok(commands.some((command) => command.includes("-ss") && command.includes("2") && command.includes("-t")));
  assert.match(cut.out, /clip\.feedback$/);
  commands.length = 0;
  await measureFeedback(video, {}, probe);
  assert.ok(!commands.some((command) => command.includes("-ss")), "the whole video needs no cut");
  await assert.rejects(measureFeedback(path.join(project, "notes.txt"), {}, probe), /neither a planned project/);
});

test("the retake check counts the findings that are not minor in the scenes named, and is null when it cannot run", async (t) => {
  const { project, adapters } = await planned(t);
  let plans = 0;
  const one = (await measureFeedback(project, { scene: "a" }, adapters)).findings.filter((entry) => entry.severity !== "minor").length;
  const two = (await measureFeedback(project, { scene: "b" }, adapters)).findings.filter((entry) => entry.severity !== "minor").length;
  assert.ok(one > 0);
  assert.equal(await sceneFindings(project, ["a", "b"], { plan: async () => { plans += 1; } }, adapters), one + two);
  assert.equal(plans, 1);
  assert.equal(await sceneFindings(project, ["z"], {}, adapters), null);
});

test("a long window is captured in short batches, each saved as it lands, so a stopped run resumes where it stopped", async (t) => {
  const { project, story, captured, adapters } = await planned(t);
  story.format.duration = 10;
  story.scenes[1].end = 10;
  await writeFile(path.join(project, ".launchclip/finish/story.resolved.json"), JSON.stringify(story));
  await writeFile(path.join(project, "PLAYER-MANIFEST.json"), JSON.stringify({ story: ".launchclip/finish/story.resolved.json", format: story.format }));
  const batches = [];
  const lines = [];
  const failing = {
    ...adapters,
    progress: (line) => lines.push(line),
    capture: async (options) => {
      batches.push(options.times.length);
      // The batch from 6 s fails after the others have landed.
      if (options.times[0] === 6) { await new Promise((resolve) => setTimeout(resolve, 50)); throw new Error("browser gone"); }
      // A batch still under way when another fails (a slow machine): it is saved before the run fails.
      if (options.times[0] === 9) await new Promise((resolve) => setTimeout(resolve, 200));
      return adapters.capture(options);
    }
  };
  await assert.rejects(measureFeedback(project, {}, failing), /browser gone/);
  assert.ok(Math.max(...batches) <= 90, "no batch over 3 s");
  assert.ok(lines.some((line) => /\/300 frames captured/.test(line)));
  captured.length = 0;
  await measureFeedback(project, {}, { ...adapters, progress: () => {} });
  assert.equal(captured.length, 90, "only the failed batch again");
  assert.ok(captured.every((at) => at >= 6 && at < 9));
});
