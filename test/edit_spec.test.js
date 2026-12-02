import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { applyEditingStyle, editFindings, editSpec } from "@launchclip/core/edit-spec.mjs";
import { GRAMMAR_NAMES } from "@launchclip/core/grammar.mjs";
import { STORY_CAMERA_MODES } from "@launchclip/core/story.mjs";
import { TRANSITION_TYPES } from "@launchclip/core/transitions.mjs";
import { BACKGROUND_KINDS } from "@launchclip/core/backgrounds.mjs";
import { MUSIC_GENRES, SOUND_PALETTES } from "@launchclip/core/sound/options.mjs";
import { TEXT_EFFECTS } from "@launchclip/core/catalog-h-text.mjs";
import { CADENCE_TARGETS } from "@launchclip/core/cadence.mjs";
import { listEditingStyles, loadEditingStyle } from "../src/editing_style.js";
import { checkEditProject } from "../src/edit_check.js";
import { readProjectStory } from "../src/story_loader.js";
import { stopDecision } from "../hooks/edit-check.mjs";

const LAYOUT = { id: "punchy", edit: { energy: "high", pace: { per_min: { min: 30, target: 40, max: 80 }, hook_window: 3, hook_events: 4, gap_warn: 1, gap_fail: 2, max_still: 0.4 }, busyness: { background: "mesh" }, motion: { grammar: "snappy", grammars: ["snappy", "playful"], feel: "kinetic", camera: "cuts", transitions: ["whip"] }, sound: { sfx: "every-hit", music: "house" } } };
const story = (extra = {}) => ({
  schema: "launchclip.story.v1", title: "t", lane: "motion", format: { width: 1080, height: 1920, fps: 30, duration: 8 },
  brand: { colors: { bg: "#06070d", primary: "#fdb022", accent: "#46d4ff", ink: "#06070d", paper: "#f2eee6" }, fonts: { display: "anton", body: "space-grotesk", meta: "jetbrains-mono" } },
  scenes: [{ id: "a", module: "motion-title", start: 0, end: 4, params: { text: "One" } }, { id: "b", module: "motion-title", start: 4, end: 8, in: { type: "fade", dur: 0.4 }, params: { text: "Two" } }],
  ...extra
});

test("an editing style's spec loosens with energy", () => {
  const high = editSpec(LAYOUT), calm = editSpec(LAYOUT, "calm");
  assert.equal(high.energy, "high");
  assert.equal(calm.pace.per_min.target, 20);
  assert.equal(calm.pace.gap_fail, 3.6);
  assert.equal(calm.pace.hook_events, 2);
  assert.equal(editSpec({ id: "x" }), null);
});

test("applying an editing style fills what the story leaves open and replaces a grammar it does not allow", () => {
  const { story: out, applied } = applyEditingStyle(story({ motion: { grammar: "documentary" }, camera: { mode: "world" } }), LAYOUT);
  assert.equal(out.motion.grammar, "snappy");
  assert.equal(out.motion.feel, "kinetic");
  assert.equal(out.camera.mode, "world", "a set camera is kept");
  assert.deepEqual(out.background, { kind: "mesh" });
  assert.deepEqual(out.audio.sound, { sfx_density: "high", music: { genre: "house" } });
  assert.equal(out.meta.edit.id, "punchy");
  assert.ok(applied.some((entry) => entry.startsWith("motion.grammar (documentary")));
  // Allowed choices are kept.
  assert.equal(applyEditingStyle(story({ motion: { grammar: "playful" } }), LAYOUT).story.motion.grammar, "playful");
});

test("the edit gate names drift from the spec", () => {
  const { story: out } = applyEditingStyle(story(), LAYOUT);
  const findings = editFindings({ ...out, motion: { grammar: "cinematic" }, audio: { sound: { sfx_density: 0 } } });
  assert.deepEqual(findings.map((entry) => [entry.rule, entry.severity]), [["grammar", "error"], ["transition", "warning"], ["sound", "warning"]]);
});

test("a project's editing style is merged on load, its pace is the one checked, and an unknown one is an error", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "edit-spec-"));
  await writeFile(path.join(dir, "storyboard.json"), JSON.stringify(story({ editing_style: "faceless-footage" })));
  const read = await readProjectStory(dir);
  assert.equal(read.resolved.meta.edit.id, "faceless-footage");
  assert.equal(read.resolved.motion.grammar, "snappy");
  const report = await checkEditProject(dir);
  assert.equal(report.editing_style, "faceless-footage");
  // A 4 s hold is past faceless footage's 3 s gap: an error on the plan.
  assert.equal(report.status, "failed");
  assert.ok(report.pace.findings.some((entry) => entry.rule === "event-gap" && entry.severity === "error"));
  await writeFile(path.join(dir, "storyboard.json"), JSON.stringify(story({ editing_style: "nope" })));
  await assert.rejects(readProjectStory(dir), /editing_style "nope"/);
});

test("the Stop hook blocks once on a failing plan, and never twice", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "edit-hook-"));
  await writeFile(path.join(dir, "storyboard.json"), JSON.stringify(story({ editing_style: "faceless-footage" })));
  const decision = await stopDecision({ cwd: dir });
  assert.equal(decision.decision, "block");
  assert.match(decision.reason, /faceless-footage.*event-gap/s);
  assert.equal(await stopDecision({ cwd: dir, stop_hook_active: true }), null);
  // An old storyboard is left alone.
  assert.equal(await stopDecision({ cwd: dir }, { now: Date.now() + 4 * 60 * 60 * 1000 }), null);
});

test("every editing style's spec names only what the kit has", async () => {
  const entrances = new Set(Object.values(TEXT_EFFECTS).flat());
  const paceKeys = new Set([...Object.keys(CADENCE_TARGETS["short-form"].pace), "per_min"]);
  const styles = await listEditingStyles();
  assert.ok(styles.length >= 12 && styles.filter((style) => style.edit).length >= 6);
  for (const style of styles) {
    assert.deepEqual(await loadEditingStyle(style.id), style);
    const edit = style.edit;
    if (!edit) continue;
    const where = (key) => `${style.id}: ${key}`;
    for (const key of Object.keys(edit.pace ?? {})) assert.ok(paceKeys.has(key), where(`pace.${key}`));
    const { motion = {}, sound = {}, busyness = {} } = edit;
    for (const grammar of [motion.grammar, ...(motion.grammars ?? [])].filter(Boolean)) assert.ok(GRAMMAR_NAMES.includes(grammar), where(grammar));
    // A feel is a preset name or the story's object form ({preset, ambient?, kicks?}).
    const feel = typeof motion.feel === "object" ? motion.feel?.preset : motion.feel;
    if (motion.feel) assert.ok(["kinetic", "snap", "steady"].includes(feel), where(JSON.stringify(motion.feel)));
    if (motion.camera) assert.ok(STORY_CAMERA_MODES.includes(motion.camera), where(motion.camera));
    for (const type of motion.transitions ?? []) assert.ok(TRANSITION_TYPES.includes(type), where(type));
    for (const name of motion.entrances ?? []) assert.ok(entrances.has(name), where(name));
    if (busyness.background) assert.ok(BACKGROUND_KINDS.includes(busyness.background), where(busyness.background));
    if (sound.music) assert.ok(MUSIC_GENRES.includes(sound.music), where(sound.music));
    if (sound.palette) assert.ok(SOUND_PALETTES.includes(sound.palette), where(sound.palette));
    if (sound.sfx) assert.ok(["every-hit", "accents", "none"].includes(sound.sfx), where(sound.sfx));
  }
});
