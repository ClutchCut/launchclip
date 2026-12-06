import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { STORY_EXPORT_PRESETS, validateStory } from "@launchclip/core/story.mjs";
import { EXPORT_PRESET_NAMES, exportArgs, exportPath, exportPreset, exportSize, writeExport } from "../src/export_preset.js";
import { validateMakeOptions } from "../src/make/options.js";

test("the 2k preset is 4/3 of the format, in even pixels", () => {
  assert.deepEqual(exportSize("2k", { width: 1080, height: 1920 }), { width: 1440, height: 2560 });
  assert.deepEqual(exportSize("2k", { width: 1920, height: 1080 }), { width: 2560, height: 1440 });
  assert.deepEqual(exportSize("2k", { width: 1080, height: 1350 }), { width: 1440, height: 1800 });
  assert.equal(exportPath("renders/final.mp4", "2k"), path.join("renders", "final-2k.mp4"));
  assert.match(exportArgs("in.mp4", "out.mp4", { width: 1440, height: 2560 }).join(" "), /scale=1440:2560:flags=lanczos/);
});

test("--export over story.format.export; unknown names are refused on both paths", () => {
  assert.deepEqual(STORY_EXPORT_PRESETS, [...EXPORT_PRESET_NAMES, "none"]);
  assert.equal(exportPreset(undefined, { format: { export: "2k" } }), "2k");
  assert.equal(exportPreset("none", { format: { export: "2k" } }), null);
  assert.equal(exportPreset(undefined, {}), null);
  assert.throws(() => exportPreset("4k"), /--export must be 2k/);
  assert.throws(() => validateMakeOptions({ export: "8k" }), /--export/);
  const story = (exported) => ({ schema: "launchclip.story.v1", lane: "motion", format: { width: 1080, height: 1920, fps: 30, duration: 2, export: exported }, brand: { colors: { bg: "#101014", paper: "#f2eee6" }, fonts: { display: "anton" } }, scenes: [{ id: "a", module: "hook-title", start: 0, end: 2, params: { headline: "Hi" } }] });
  assert.deepEqual(validateStory(story("2k")).errors.filter((message) => message.startsWith("format")), []);
  assert.ok(validateStory(story("4k")).errors.some((message) => message.startsWith("format.export")));
});

test("writeExport writes the copy beside the master", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "export-"));
  try {
    const master = path.join(dir, "final.mp4");
    await writeFile(master, "master");
    const calls = [];
    const result = await writeExport(master, "2k", { width: 1080, height: 1920 }, { ffmpeg: async (args) => { calls.push(args); await writeFile(args.at(-1), "scaled"); } });
    assert.deepEqual(result, { preset: "2k", file: path.join(dir, "final-2k.mp4"), width: 1440, height: 2560 });
    assert.equal(await readFile(result.file, "utf8"), "scaled");
    assert.equal(calls[0][calls[0].indexOf("-i") + 1], master);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
