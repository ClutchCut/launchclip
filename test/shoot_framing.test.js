import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { cropFit, framingNote, shownSize } from "../src/shoot/framing.js";
import { makeBlock, formatMake } from "../src/shoot/make.js";
import { PLAN_FILE, checkPlan, sheetMarkdown, shootSheet, validatePlan } from "../src/shoot/plan.js";
import { TAKES_FILE, TAKES_SCHEMA } from "../src/shoot/takes.js";
import { samplePlan } from "./helpers/shoot.js";

const LANDSCAPE = { width: 1920, height: 1080 }, UPRIGHT = { width: 1080, height: 1920 };

test("a plan can say the shape of its videos, and the sheet then says how to hold the camera", () => {
  const tall = shootSheet(checkPlan({ ...samplePlan(), aspect: "9:16" }));
  assert.equal(tall.aspect, "9:16");
  assert.match(sheetMarkdown(tall), /\nFilm upright: these videos are tall \(9:16\)\. A camera held sideways loses two thirds of its picture\.\n\nBefore each take/);
  assert.match(sheetMarkdown(shootSheet(checkPlan({ ...samplePlan(), aspect: "16:9" }))), /\nFilm sideways: these videos are wide \(16:9\)\./);
  // A plan that does not say is told nothing, and a shape that is not one is refused.
  assert.equal(shootSheet(checkPlan(samplePlan())).hold, undefined);
  assert.match(validatePlan({ ...samplePlan(), aspect: "4:3" }).errors.join("\n"), /aspect must be one of 9:16, 16:9, 1:1/);
});

test("a recording's shown size follows its rotation tag", () => {
  const stream = { codec_type: "video", width: 1920, height: 1080 };
  assert.deepEqual(shownSize({ streams: [{ codec_type: "audio" }, stream] }), LANDSCAPE);
  assert.deepEqual(shownSize({ streams: [{ ...stream, side_data_list: [{ rotation: -90 }] }] }), UPRIGHT);
  assert.deepEqual(shownSize({ streams: [{ ...stream, tags: { rotate: "90" } }] }), UPRIGHT);
  assert.equal(shownSize({ streams: [{ codec_type: "audio" }] }), null);
});

test("a sideways recording in a tall video: how much a crop keeps, where to centre it, and when not to crop", () => {
  // A close-up: the head is a quarter of the wide frame, so four fifths of the tall crop.
  const close = cropFit(LANDSCAPE, "9:16", { x: 0.5, y: 0.35, w: 0.2556, h: 0.5 });
  assert.deepEqual(close, { held: "sideways", fits: false, kept: 0.32, head_share: 0.81, tight: true, focus: { x: 0.5, y: 0.35 } });
  assert.match(framingNote("recording.mp4", LANDSCAPE, "9:16", close), /^recording\.mp4 was filmed sideways \(1920×1080\) for a 9:16 video: a 9:16 crop keeps 32% of the picture, and the head would fill 81% of its width, with no room for anything beside it\. Keep the whole recording in view/);
  // A wider shot, the person off to one side: crop, centred on the head and kept inside the picture.
  const wide = cropFit(LANDSCAPE, "9:16", { x: 0.9, y: 0.4, w: 0.1, h: 0.2 });
  assert.deepEqual([wide.tight, wide.head_share, wide.focus], [false, 0.32, { x: 0.84, y: 0.4 }]);
  assert.match(framingNote("recording.mp4", LANDSCAPE, "9:16", wide), /centre the crop on the head, at x 0\.84, y 0\.4 \(base\.focus\)\.$/);
  // No head found: said without one, and never called tight.
  assert.deepEqual([cropFit(LANDSCAPE, "9:16").tight, cropFit(LANDSCAPE, "9:16").head_share], [false, null]);
  // Filmed in the video's own shape: nothing to say.
  assert.equal(framingNote("recording.mp4", UPRIGHT, "9:16", cropFit(UPRIGHT, "9:16", { x: 0.5, y: 0.3, w: 0.5, h: 0.3 })), null);
  assert.equal(cropFit(UPRIGHT, "16:9").held, "upright");
});

test("shoot make gives every video the plan's shape, and says when a sideways close-up should not be cropped", async () => {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), "launchclip-framing-test-")), "week");
  await mkdir(path.join(dir, "footage"), { recursive: true });
  await writeFile(path.join(dir, PLAN_FILE), JSON.stringify({ ...samplePlan(), aspect: "9:16" }));
  const take = (id, video, scenes) => ({ id, file: `footage/${id}.mov`, start: 0, end: 4, source: "footage", slate: null, heard: "", mark: null, status: "assigned", by: "slate", video, scenes, broll: null, score: 1, why: null, candidates: [] });
  const takes = [take("t1", "gate", ["s1", "s2"])];
  for (const entry of takes) await writeFile(path.join(dir, entry.file), "x");
  await writeFile(path.join(dir, TAKES_FILE), JSON.stringify({ schema: TAKES_SCHEMA, takes }));
  const calls = [];
  const adapters = (head) => ({
    freeBytes: async () => 100e9,
    join: async (segments, out) => { await writeFile(out, "joined"); return { file: out, video: true }; },
    probe: async () => ({ streams: [{ codec_type: "video", width: 1920, height: 1080 }] }),
    subjectHead: async () => head,
    exec: async (command, args) => { calls.push(args.slice(1)); if (args[1] === "voice") { const out = args[args.indexOf("--out") + 1]; await writeFile(out, "{}"); await writeFile(out.replace(/\.json$/, ".wav"), "v"); } return 0; }
  });
  const report = await makeBlock(dir, { only: ["gate"], prepare: true }, adapters({ x: 0.5, y: 0.35, w: 0.26, h: 0.5 }));
  assert.match(report.prepared[0].framing, /filmed sideways \(1920×1080\) for a 9:16 video/);
  assert.match(formatMake(report), /\n {9}recording\.mp4 was filmed sideways/);
  assert.match(await readFile(path.join(dir, "videos", "gate", "assets", "brief.md"), "utf8"), /Keep the whole recording in view instead of cropping into the face: the stacked layout with the footage contained/);
  assert.deepEqual(JSON.parse(await readFile(path.join(dir, "videos", "gate", "shoot", "framing.json"), "utf8")).tight, true);

  // Making it: every make gets the plan's shape; the framing is said, and make's own layout is left to make and the person.
  const fake = adapters({ x: 0.5, y: 0.35, w: 0.26, h: 0.5 });
  await makeBlock(dir, { only: ["gate"] }, fake);
  const made = calls.find((args) => args[0] === "make");
  assert.deepEqual([made.slice(-2), made.includes("--layout")], [["--aspect", "9:16"], false]);
  // A shape the person chose on the command line is theirs, and a recording that has it needs no note.
  calls.length = 0;
  await makeBlock(dir, { only: ["gate"], again: true, makeFlags: ["--aspect", "16:9"] }, fake);
  const chosen = calls.find((args) => args[0] === "make");
  assert.equal(chosen.filter((arg) => arg === "--aspect").length, 1);
  assert.doesNotMatch(await readFile(path.join(dir, "videos", "gate", "assets", "brief.md"), "utf8"), /filmed sideways/);
});
