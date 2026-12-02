// launchclip stills: frames of a planned video from its live page, with no render.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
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
