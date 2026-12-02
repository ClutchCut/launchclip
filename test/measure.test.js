import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { formatMeasureReport, measureProject } from "../src/measure.js";
import { motionBlurOptions } from "../src/motion_blur.js";
import { getRenderer } from "../src/renderers/index.js";

const BRAND = { colors: { bg: "#06070d", primary: "#fdb022", accent: "#46d4ff", ink: "#06070d", paper: "#f2eee6" }, fonts: { display: "anton", body: "space-grotesk", meta: "jetbrains-mono" } };

test("a measure render is a third of the size and silent", () => {
  const args = getRenderer("remotion").renderArgs({ entry: "/e/index.ts", propsFile: "/p/props.json", project: "/p" }, "/p/qa/measure/measure.mp4", { quality: "measure" });
  assert.deepEqual(args.slice(args.indexOf("--scale"), args.indexOf("--scale") + 3), ["--scale", String(1 / 3), "--muted"]);
  assert.deepEqual(args.slice(args.indexOf("--crf"), args.indexOf("--crf") + 4), ["--crf", "28", "--x264-preset", "veryfast"], "encoded as the draft is");
  assert.equal(getRenderer("remotion").renderArgs({ entry: "/e/index.ts", propsFile: "/p/props.json", project: "/p" }, "/p/out.mp4", { quality: "draft" }).includes("--muted"), false);
});

test("measure checks the small render against the editing style's render bands", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "measure-"));
  await writeFile(path.join(dir, "storyboard.json"), JSON.stringify({
    schema: "launchclip.story.v1", title: "t", lane: "motion", editing_style: "motion-graphics", brand: BRAND,
    format: { width: 1080, height: 1920, fps: 30, duration: 4 },
    scenes: [{ id: "a", module: "motion-title", start: 0, end: 4, params: { text: "One" } }]
  }));
  let rendered = null, expected = null;
  const report = await measureProject(dir, {
    adapters: {
      render: async (out) => { rendered = out; },
      motion: async (_video, _out, options) => { expected = options.expected; return { duration_seconds: 4, motion: { still_share: 0.05, longest_still_seconds: 0.6, camera_moves: 1, still_spans: [] }, quality: { ok: false, findings: ["major still_share: 5% of frame pairs are near-still"] } }; }
    }
  });
  assert.equal(rendered, path.join(dir, "qa", "measure", "measure.mp4"));
  assert.deepEqual([expected.width, expected.height], [360, 640], "the small render's size is the one expected");
  assert.equal(report.status, "failed");
  assert.equal(report.editing_style, "motion-graphics");
  assert.match(formatMeasureReport(report), /still frames 0.05, longest still 0.6 s/);
});

test("measure renders what finish renders: its motion blur and its captions", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "measure-"));
  const story = (blur) => JSON.stringify({
    schema: "launchclip.story.v1", title: "t", lane: "motion", brand: BRAND, ...(blur ? { motion: { blur: { samples: 6, shutter: 1.5 } } } : {}),
    format: { width: 1080, height: 1920, fps: 30, duration: 4 },
    scenes: [{ id: "a", module: "motion-title", start: 0, end: 4, params: { text: "One" } }],
    overlays: [{ type: "captions", style: "word-highlight" }]
  });
  await writeFile(path.join(dir, "NARRATION.json"), JSON.stringify({ words: [{ text: "One", start: 0.2, end: 0.6 }, { text: "two.", start: 0.7, end: 1.1 }] }));
  const options = [];
  const adapters = {
    render: async (_out, opts) => { options.push(opts); },
    motion: async () => ({ duration_seconds: 4, motion: { still_share: 0, longest_still_seconds: 0, camera_moves: 1, still_spans: [] }, quality: { ok: true, findings: [] } })
  };
  await writeFile(path.join(dir, "storyboard.json"), story(true));
  await measureProject(dir, { adapters });
  await writeFile(path.join(dir, "storyboard.json"), story(false));
  await measureProject(dir, { adapters });
  assert.deepEqual(options[0].motionBlur, motionBlurOptions({ motion: { blur: { samples: 6, shutter: 1.5 } } }, 30), "the blur finish would render with");
  assert.equal(options[1].motionBlur, undefined, "no blur when the story has none");
  const captions = JSON.parse(await readFile(path.join(dir, "qa", "measure", "captions.json"), "utf8"));
  assert.deepEqual(captions.chunks.flatMap((chunk) => chunk.words.map((word) => word.text)), ["One", "two."], "the captions chunked from the narration, as finish's captions stage does");
});
