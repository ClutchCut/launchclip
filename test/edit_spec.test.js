import assert from "node:assert/strict";
import { mkdir, mkdtemp, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { applyEditingStyle, chooseLook, editFindings, editSpec } from "@launchclip/core/edit-spec.mjs";
import { feelErrors } from "@launchclip/core/feel.mjs";
import { GRAMMAR_NAMES } from "@launchclip/core/grammar.mjs";
import { STORY_CAMERA_MODES } from "@launchclip/core/story.mjs";
import { TRANSITION_TYPES } from "@launchclip/core/transitions.mjs";
import { BACKGROUND_KINDS } from "@launchclip/core/backgrounds.mjs";
import { MUSIC_GENRES, SOUND_PALETTES } from "@launchclip/core/sound/options.mjs";
import { TEXT_EFFECTS } from "@launchclip/core/catalog-h-text.mjs";
import { CADENCE_TARGETS } from "@launchclip/core/cadence.mjs";
import { listEditingStyles, loadEditingStyle, recentLooks } from "../src/editing_style.js";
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

test("the editing style's motion wins over a style pack's slow camera and feel, never over the story's own", () => {
  // A seeded calm look filled a world camera and a slow feel; the short-form spec's cuts and kinetic feel replace them.
  const seeded = story({ motion: { grammar: "documentary", feel: "calm" }, camera: { mode: "world", layout: "grid" }, meta: { style: { name: "seed-1", applied: ["motion.grammar", "motion.feel", "camera.mode", "camera.layout"] } } });
  const { story: out, applied } = applyEditingStyle(seeded, LAYOUT);
  assert.equal(out.camera.mode, "cuts");
  assert.equal(out.motion.feel, "kinetic");
  assert.ok(applied.includes("camera.mode (over the style's)") && applied.includes("motion.feel (over the style's)"));
  // The story's own choice (not in meta.style.applied) is kept.
  const own = applyEditingStyle({ ...seeded, meta: { style: { name: "seed-1", applied: ["motion.grammar"] } } }, LAYOUT).story;
  assert.equal(own.camera.mode, "world");
  assert.equal(own.motion.feel, "calm");
});

test("a style that lists backgrounds and camera treatments picks one of each per video, skips recent ones and keeps a pinned one", () => {
  const treatments = [{ name: "drift", feel: "kinetic" }, { name: "snap", feel: "snap" }, { name: "world", feel: "steady", camera: "world" }];
  const layout = { ...LAYOUT, edit: { ...LAYOUT.edit, busyness: { background: ["plasma", "rings", "cells"] }, motion: { ...LAYOUT.edit.motion, feel: undefined, camera: "cuts", treatments } } };
  const titles = Array.from({ length: 12 }, (_, i) => `Video ${i}`);
  const looks = titles.map((title) => chooseLook(layout, story({ title })));
  assert.deepEqual(chooseLook(layout, story({ title: "Video 3" })), looks[3], "the same story always gets the same look");
  assert.ok(new Set(looks.map((look) => look.background)).size > 1 && new Set(looks.map((look) => look.treatment.name)).size > 1, "different stories get different looks");
  const fresh = chooseLook(layout, story({ title: "Video 3" }), { background: ["plasma", "rings"], treatment: ["drift", "snap"] });
  assert.deepEqual([fresh.background, fresh.treatment.name], ["cells", "world"]);
  const { story: out } = applyEditingStyle(story({ title: "Video 3" }), layout, { recent: { background: ["plasma", "rings"], treatment: ["drift", "snap"] } });
  assert.deepEqual(out.background, { kind: "cells" });
  assert.equal(out.motion.feel, "steady");
  assert.equal(out.camera.mode, "world");
  assert.deepEqual(out.meta.look, { background: "cells", treatment: "world", music: "house" });
  // A pinned look wins over the pick; a story's own background is kept and recorded.
  const pinned = applyEditingStyle(story({ title: "Video 3", meta: { look: { background: "rings", treatment: "snap" } } }), layout).story;
  assert.deepEqual([pinned.background.kind, pinned.motion.feel, pinned.camera.mode], ["rings", "snap", "cuts"]);
  assert.deepEqual(applyEditingStyle(story({ background: { kind: "mesh" } }), layout).story.meta.look.background, "mesh");
  // Every recent one used: the pick falls back to the whole list.
  assert.ok(["plasma", "rings", "cells"].includes(chooseLook(layout, story(), { background: ["plasma", "rings", "cells"] }).background));
});

test("a style's music list gives videos different genres, and the genre reaches the synth bed's settings", async () => {
  const { soundSettings } = await import("../src/finish.js");
  const { musicChoice } = await import("@launchclip/core/sound/music.mjs");
  const layout = { ...LAYOUT, edit: { ...LAYOUT.edit, sound: { sfx: "every-hit", music: ["house", "synthwave", "chiptune"] } } };
  const outs = Array.from({ length: 9 }, (_, i) => applyEditingStyle(story({ title: `Video ${i}` }), layout).story);
  assert.ok(new Set(outs.map((out) => out.audio.sound.music.genre)).size > 1);
  for (const out of outs) {
    assert.equal(soundSettings(null, out).genre, out.audio.sound.music.genre, "finish reads the style's genre");
    assert.equal(out.meta.look.music, out.audio.sound.music.genre);
  }
  assert.equal(applyEditingStyle(story({ title: "Video 1" }), layout, { recent: { music: ["house", "synthwave"] } }).story.audio.sound.music.genre, "chiptune");
  // finish seeds the bed with the style's seed and the video's id: tempo, key or progression differ by video.
  const beds = ["a", "b", "c", "d"].map((id) => JSON.stringify(musicChoice({ genre: "house" }, `launchclip|${id}`)));
  assert.ok(new Set(beds).size > 1);
});

test("make's batch skips the looks the videos beside it used last", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "looks-"));
  for (const [index, name, look] of [[1, "a", { background: "plasma", treatment: "drift" }], [2, "b", { background: "rings" }]]) {
    await mkdir(path.join(root, name));
    await writeFile(path.join(root, name, "storyboard.json"), JSON.stringify({ meta: { look } }));
    await utimes(path.join(root, name, "storyboard.json"), index * 1000, index * 1000);
  }
  assert.deepEqual(await recentLooks(path.join(root, "c")), { background: ["rings", "plasma"], treatment: ["drift"], music: [] });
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
    for (const treatment of [{ name: "spec", feel: motion.feel, camera: motion.camera }, ...(motion.treatments ?? [])]) {
      if (treatment.feel) assert.deepEqual(feelErrors(treatment.feel), [], where(`motion.feel ${treatment.name}`));
      if (treatment.camera) assert.ok(STORY_CAMERA_MODES.includes(treatment.camera), where(treatment.camera));
    }
    assert.equal(new Set((motion.treatments ?? []).map((treatment) => treatment.name)).size, (motion.treatments ?? []).length, where("treatment names"));
    for (const type of motion.transitions ?? []) assert.ok(TRANSITION_TYPES.includes(type), where(type));
    for (const name of motion.entrances ?? []) assert.ok(entrances.has(name), where(name));
    for (const kind of [busyness.background ?? []].flat()) assert.ok(BACKGROUND_KINDS.includes(kind), where(kind));
    for (const genre of [sound.music ?? []].flat()) assert.ok(MUSIC_GENRES.includes(genre), where(genre));
    if (sound.palette) assert.ok(SOUND_PALETTES.includes(sound.palette), where(sound.palette));
    if (sound.sfx) assert.ok(["every-hit", "accents", "none"].includes(sound.sfx), where(sound.sfx));
  }
});

test("a long-form story keeps the style's look but takes the long-form cadence", async () => {
  const layout = await loadEditingStyle("talking-head-edit");
  const long = story({ lane: "footage-led", format: { width: 1920, height: 1080, fps: 30, duration: 1200 } });
  const { story: out } = applyEditingStyle(long, layout);
  const spec = out.meta.edit;
  assert.equal(spec.long_form, true);
  assert.deepEqual(spec.pace, {}, "no short-form pace: the gates fall back to CADENCE_TARGETS['long-form']");
  assert.deepEqual(spec.render, {}, "no short-form render bands: the long-form profile holds the render");
  assert.equal(spec.motion.grammar, "snappy");
  assert.equal(out.motion.feel.kicks, false, "no automatic zoom kicks over minutes");
  assert.ok(spec.motion.treatments.every((treatment) => treatment.feel.kicks === false));
  assert.equal(out.audio.sound.sfx_density, "normal", "sound on accents, not every hit");
  // A short of the same style keeps its numbers.
  assert.equal(applyEditingStyle(story({ lane: "footage-led" }), layout).story.meta.edit.render.camera_moves_per_min.min, 10);
  assert.equal(editSpec(layout, null, { longForm: true }).pace.gap_fail, undefined);
  assert.equal(CADENCE_TARGETS["long-form"].pace.gap_fail, 14);
});
