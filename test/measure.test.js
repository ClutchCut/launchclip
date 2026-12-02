import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { formatMeasureReport, measureProject } from "../src/measure.js";
import { getRenderer } from "../src/renderers/index.js";

const BRAND = { colors: { bg: "#06070d", primary: "#fdb022", accent: "#46d4ff", ink: "#06070d", paper: "#f2eee6" }, fonts: { display: "anton", body: "space-grotesk", meta: "jetbrains-mono" } };

test("a measure render is a fifth of the size and silent", () => {
  const args = getRenderer("remotion").renderArgs({ entry: "/e/index.ts", propsFile: "/p/props.json", project: "/p" }, "/p/qa/measure/measure.mp4", { quality: "measure" });
  assert.deepEqual(args.slice(args.indexOf("--scale"), args.indexOf("--scale") + 3), ["--scale", "0.2", "--muted"]);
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
  assert.deepEqual([expected.width, expected.height], [216, 384], "the small render's size is the one expected");
  assert.equal(report.status, "failed");
  assert.equal(report.editing_style, "motion-graphics");
  assert.match(formatMeasureReport(report), /still frames 0.05, longest still 0.6 s/);
});
