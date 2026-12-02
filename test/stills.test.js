// launchclip stills: frames of a planned video from its live page, with no render.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { stillTimes, takeStills } from "../src/stills.js";

test("the times: every 2 s by default, --at and --every together, inside the video, and bad values refused", () => {
  assert.deepEqual(stillTimes(5), [0, 2, 4]);
  assert.deepEqual(stillTimes(6), [0, 2, 4, 5.95]);
  assert.deepEqual(stillTimes(10, { at: "3.5, 1" }), [1, 3.5]);
  assert.deepEqual(stillTimes(10, { at: "1", every: 5 }), [0, 1, 5, 9.95]);
  assert.deepEqual(stillTimes(4, { at: "12" }), [3.95]);
  assert.throws(() => stillTimes(4, { at: "x" }), /--at takes seconds/);
  assert.throws(() => stillTimes(4, { every: 0 }), /--every takes seconds/);
  assert.throws(() => stillTimes(0), /no duration/);
});

async function plannedProject() {
  const project = await mkdtemp(path.join(os.tmpdir(), "launchclip-stills-"));
  await mkdir(path.join(project, ".launchclip/finish"), { recursive: true });
  await writeFile(path.join(project, ".launchclip/finish/story.resolved.json"), JSON.stringify({ scenes: [] }));
  await writeFile(path.join(project, "PLAYER-MANIFEST.json"), JSON.stringify({ story: ".launchclip/finish/story.resolved.json", format: { width: 1080, height: 1920, duration: 4.2 } }));
  return project;
}

test("a contact sheet or a folder of PNGs, from the preview rebuilt only when the plan changed", async (t) => {
  const project = await plannedProject();
  t.after(() => rm(project, { recursive: true, force: true }));
  let builds = 0;
  const buildPreview = async (dir) => { builds += 1; await mkdir(path.join(dir, ".launchclip/preview"), { recursive: true }); await writeFile(path.join(dir, ".launchclip/preview/composition.html"), ""); await writeFile(path.join(dir, ".launchclip/preview/preview.json"), JSON.stringify({ story_sha256: (await import("node:crypto")).createHash("sha256").update(await readFile(path.join(dir, ".launchclip/finish/story.resolved.json"), "utf8")).digest("hex") })); };
  const asked = [];
  const capture = async (request) => { asked.push(request); return { frames: request.times.map((t) => ({ t, png: Buffer.from(`png ${t}`) })), sheet: request.sheet ? Buffer.from("sheet") : undefined }; };

  const sheet = await takeStills(project, {}, { buildPreview, capture });
  assert.deepEqual([sheet.sheet, sheet.times, sheet.files], [true, [0, 2, 4], [path.join(project, "qa/stills.jpg")]]);
  assert.equal(await readFile(sheet.files[0], "utf8"), "sheet");
  assert.deepEqual([asked[0].width, asked[0].format.duration], [270, 4.2]);

  const folder = await takeStills(project, { at: "1.5", out: "qa/frames" }, { buildPreview, capture });
  assert.deepEqual((await readdir(folder.out)).sort(), ["still-1_50.png"]);
  assert.equal(builds, 1, "the same plan is not built twice");
  await writeFile(path.join(project, ".launchclip/finish/story.resolved.json"), JSON.stringify({ scenes: [{ id: "new" }] }));
  await takeStills(project, { at: "1" }, { buildPreview, capture });
  assert.equal(builds, 2, "a changed plan is built again");
  await assert.rejects(takeStills(project, { width: 5000 }, { buildPreview, capture }), /--width/);
  await assert.rejects(takeStills(os.tmpdir(), {}, { buildPreview, capture }), /not planned yet/);
});

test("on a real page: the sheet is an image (needs a Chromium; skipped without one)", async (t) => {
  const { chromiumSearch, loadPlaywright } = await import("../src/demo/record.js");
  const chromium = await loadPlaywright();
  let pinned = null; try { pinned = chromium?.executablePath(); } catch { /* none */ }
  if (!chromium || !(await chromiumSearch({ playwrightPath: pinned })).path) return t.skip("no Chromium here");
  const project = await plannedProject();
  t.after(() => rm(project, { recursive: true, force: true }));
  // A stand-in compiled page: one timeline that paints its time.
  const buildPreview = async (dir) => { await mkdir(path.join(dir, ".launchclip/preview"), { recursive: true }); await writeFile(path.join(dir, ".launchclip/preview/composition.html"), "<body style=\"margin:0;background:#234\"><h1 id=t style=\"color:#fff\">0</h1><script>window.__timelines={main:{time(at){document.getElementById('t').textContent=at}}}</script>"); };
  const made = await takeStills(project, { at: "0,2", out: "qa/sheet.png" }, { buildPreview });
  const bytes = await readFile(made.files[0]);
  assert.equal(bytes.subarray(1, 4).toString("ascii"), "PNG");
  assert.ok(existsSync(made.files[0]));
});

test("on a real page: a recording shows the frame the composition plays at t, not its first one (needs a Chromium and ffmpeg)", async (t) => {
  const run = promisify(execFile);
  const { chromiumSearch, loadPlaywright } = await import("../src/demo/record.js");
  const chromium = await loadPlaywright();
  let pinned = null; try { pinned = chromium?.executablePath(); } catch { /* none */ }
  if (!chromium || !(await chromiumSearch({ playwrightPath: pinned })).path) return t.skip("no Chromium here");
  try { await run("ffmpeg", ["-version"]); } catch { return t.skip("no ffmpeg here"); }
  const project = await mkdtemp(path.join(os.tmpdir(), "launchclip-stills-video-"));
  t.after(() => rm(project, { recursive: true, force: true }));
  await mkdir(path.join(project, ".launchclip/finish"), { recursive: true });
  await writeFile(path.join(project, ".launchclip/finish/story.resolved.json"), "{}");
  await writeFile(path.join(project, "PLAYER-MANIFEST.json"), JSON.stringify({ story: ".launchclip/finish/story.resolved.json", format: { width: 64, height: 64, duration: 4 } }));
  const preview = path.join(project, ".launchclip/preview");
  await mkdir(preview, { recursive: true });
  // The frame counter is the brightness: frame n of the 10 fps clip is grey level 16 + 7n, one keyframe, so a still needs a real seek.
  await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=black:size=64x64:rate=10:duration=3,geq=lum='16+N*7':cb=128:cr=128", "-c:v", "libx264", "-g", "30", "-crf", "4", "-pix_fmt", "yuv420p", path.join(preview, "clip.mp4")]);
  const grey = async (file) => [...(await run("ffmpeg", ["-v", "error", "-i", file, "-vf", "format=gray,crop=2:2:31:31,scale=1:1", "-f", "rawvideo", "-"], { encoding: "buffer" })).stdout];
  const levels = await grey(path.join(preview, "clip.mp4"));
  const frameOf = (level) => levels.reduce((best, value, n) => (Math.abs(value - level) < Math.abs(levels[best] - level) ? n : best), 0);
  // The scene starts at 1 s and plays the file from 0.5 s at double speed: at t it shows 0.5 + (t - 1) × 2 s.
  await writeFile(path.join(preview, "composition.html"), "<body style=\"margin:0;background:#fff\"><video src=\"clip.mp4\" class=\"clip\" data-start=\"1\" data-duration=\"2\" data-media-start=\"0.5\" data-playback-rate=\"2\" muted style=\"position:absolute;inset:0;width:64px;height:64px\"></video><script>window.__timelines={main:{time(){}}}</script>");
  await writeFile(path.join(preview, "preview.json"), JSON.stringify({ story_sha256: createHash("sha256").update("{}").digest("hex") }));
  // Mid-frame times (0.56, 1.56, 2.56 s into the file), so no frame boundary decides the answer.
  const made = await takeStills(project, { at: "0.5,1.03,1.53,2.03", out: "qa/frames", width: 64 });
  const shown = [];
  for (const file of made.files) shown.push((await grey(file))[0]);
  assert.equal(shown[0], 255, "before its scene the clip is not on screen");
  assert.deepEqual(shown.slice(1).map(frameOf), [5, 15, 25], `grey levels ${shown.join(", ")}`);
});
