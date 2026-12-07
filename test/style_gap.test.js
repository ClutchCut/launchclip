import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { applyFixes, compareGap, finished, finishWithGap, gapRound, gapRounds, measureDistance, planFixes, planNeedsRender, shrinks } from "../src/style_gap.js";

const r = (p10, p50, p90, n = 5) => ({ p10, p50, p90, n });
const KIT = {
  id: "dark-kit",
  look: {
    unreliable: ["look.local_contrast"],
    look: { classes: { all: { ranges: { value_p50: r(0.12, 0.25, 0.33), saturation_p50: r(0.35, 0.47, 0.77), local_contrast: r(0.02, 0.04, 0.05), outline_weight: r(4.4, 4.4, 4.4, 1) } } } },
    motion: { ranges: { drift: r(10, 12.7, 15.6), transitions_per_minute: r(0.8, 4.6, 11.3), glide_frames: r(16, 44, 68, 7) } },
    sound: { ranges: { integrated_lufs: r(-15.8, -14.6, -14.3) } }
  },
  card: { ranges: { words_per_second: r(2.0, 2.26, 2.43) } },
  pack: { name: "dark-kit", brand: { colors: { bg: "#151a34" } }, motion: { grammar: { base: "editorial", camera: { drift: 12.7 } }, transition_preference: ["fade", "cut"] } }
};

test("a measure inside its range scores 10; outside, it loses points by spans", () => {
  assert.deepEqual(measureDistance(0.2, r(0.1, 0.2, 0.3)), { far: 0, score: 10, in: true });
  const off = measureDistance(0.5, r(0.1, 0.2, 0.3));
  assert.equal(off.in, false);
  assert.equal(off.far, 1);
  assert.equal(off.score, 5);
});

test("compareGap scores each area and says why a measure is not checked", () => {
  const gap = compareGap({ look: { value_p50: 0.8, saturation_p50: 0.5, local_contrast: 0.03 }, motion: { drift: 0.4, transitions_per_minute: 6 }, script: { words_per_second: 2.2 } }, KIT, { needsRender: planNeedsRender(null), source: "plan" });
  assert.equal(gap.schema, "launchclip.style-gap.v1");
  assert.equal(gap.areas.look.measures.value_p50.status, "out");
  assert.equal(gap.areas.look.measures.saturation_p50.status, "in");
  assert.equal(gap.areas.look.measures.local_contrast.status, "not-checked");
  assert.equal(gap.areas.look.measures.outline_weight.status, "too-few");
  assert.equal(gap.areas.motion.measures.glide_frames.status, "none");
  assert.equal(gap.areas.sound.measures.integrated_lufs.status, "needs-render");
  assert.deepEqual(gap.needs_render, ["sound.integrated_lufs"]);
  assert.equal(gap.areas.sound.score, null);
  assert.equal(gap.areas.script.score, 10);
  assert.equal(gap.areas.look.owner, "look");
  assert.equal(gap.areas.motion.owner, "camera");
  assert.equal(gap.areas.look.in_share, 0.5);
  assert.equal(gap.areas.look.in_range, false, "an area is in range when 80% of its measures are");
  assert.equal(gap.done, false);
  assert.ok(gap.distance > 0);
  assert.equal(compareGap({ look: { value_p50: 0.2, saturation_p50: 0.5 }, motion: { drift: 12, transitions_per_minute: 5 }, script: { words_per_second: 2.2 } }, KIT, { needsRender: planNeedsRender(null) }).done, true);
});

test("a plan with a grade or a finish pass leaves the look to the render", () => {
  assert.ok(planNeedsRender({ grade: { cube: "x.cube" } }).look);
  assert.equal(planNeedsRender({ grade: "off" }).look, undefined);
});

test("shrinks compares the measures both gaps checked", () => {
  const before = compareGap({ motion: { drift: 1, transitions_per_minute: 5 } }, KIT, { needsRender: { look: "x", sound: "x" } });
  const after = compareGap({ look: { value_p50: 0.9, saturation_p50: 0.5 }, motion: { drift: 8, transitions_per_minute: 5 } }, KIT, { needsRender: { sound: "x" } });
  assert.ok(after.distance > before.distance, "the look is newly read and out");
  assert.equal(shrinks(before, after), true, "the drift both read moved closer");
  assert.equal(shrinks(after, before), false);
});

test("planFixes: the kit as the style and the story's own fields first, then nudges, the words to the brief", () => {
  const ours = { look: { value_p50: 0.8, saturation_p50: 0.5 }, motion: { drift: 0.5, transitions_per_minute: 0 }, script: { words_per_second: 3.1 } };
  const gap = compareGap(ours, KIT, { needsRender: { sound: "x" } });
  const story = { style: "minimal-tech", brand: { colors: { bg: "#f4f5f7" }, name: "Bakery" }, motion: { grammar: "snappy" }, format: { duration: 30 }, scenes: [{ id: "s1" }, { id: "s2" }, { id: "s3", in: { type: "cut" } }] };
  const first = planFixes(story, gap, KIT, { resolved: story });
  assert.deepEqual(first.fixes.map((fix) => fix.field), ["style", "brand.colors", "motion"]);
  assert.equal(first.fixes[0].to, "dark-kit");
  const fixed = applyFixes(story, first.fixes);
  assert.equal(fixed.style, "dark-kit");
  assert.equal(fixed.brand.name, "Bakery", "only the colours are the look's");
  assert.equal(fixed.brand.colors, undefined);
  assert.equal(fixed.motion, undefined);
  assert.deepEqual(first.brief.map((item) => [item.owner, item.measure]), [["script", "words_per_second"]], "no voice to set: the words are the script owner's");
  assert.equal(planFixes({ ...story, audio: { narration: { text: "Hi." } } }, gap, KIT).fixes.find((fix) => fix.field === "audio.narration.speed").to, 0.73, "2.26 / 3.1");
  assert.ok(gap.areas.look.fixes.some((fix) => fix.mechanical), "the gap lists the mechanical fixes per area");
  // Once the fields are the kit's, the motion owner scales drift and adds transitions.
  const second = planFixes(fixed, gap, KIT, { resolved: { ...fixed, camera: { mode: "world" }, motion: { grammar: { base: "editorial", camera: { drift: 12.7 } } } } });
  const drift = second.fixes.find((fix) => fix.field === "motion.grammar");
  assert.equal(drift.to.camera.drift, 40, "12.7 × 12.7 / 0.5, capped at 40");
  const ins = second.fixes.filter((fix) => fix.field.endsWith(".in"));
  assert.deepEqual(ins.map((fix) => [fix.field, fix.to.type]), [["scenes[s2].in", "fade"], ["scenes[s3].in", "fade"]]);
  assert.deepEqual(applyFixes(fixed, ins).scenes[1].in, { type: "fade", dur: 0.4 });
  // Off a world camera the float is the hold drift: one ambient level up.
  assert.deepEqual(planFixes(fixed, gap, KIT, { resolved: { ...fixed, ambient: { level: "standard" } } }).fixes.find((fix) => fix.field === "ambient.level").to, "lively");
  // A field a kept round set is not removed as the story's own.
  assert.equal(planFixes({ ...fixed, motion: drift.to }, gap, KIT, { settled: ["motion.grammar"] }).fixes.some((fix) => fix.field === "motion"), false);
  // The look, its fields already the kit's, goes to the brief with its owner.
  assert.ok(second.brief.some((item) => item.owner === "look" && item.measure === "value_p50"));
  // A fix a round undid is not tried again; the nudges come next.
  assert.deepEqual(planFixes(story, gap, KIT, { tried: first.fixes.map((fix) => fix.key) }).fixes.map((fix) => fix.field), ["ambient.level", "scenes[s2].in", "scenes[s3].in"]);
});

async function fixture() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "style-gap-"));
  const project = path.join(dir, "project"), kitDir = path.join(dir, "kit");
  await mkdir(path.join(project, "qa", "style-gap"), { recursive: true });
  await mkdir(kitDir, { recursive: true });
  await writeFile(path.join(kitDir, "fixes.md"), "# dark-kit\n\n## Traps\n\n- one\n\n## Fixes\n\nNone yet: each gap round adds the fix and the measure that proved it.\n");
  await writeFile(path.join(project, "storyboard.json"), JSON.stringify({ style: "minimal-tech", brand: { colors: { bg: "#fff" } }, scenes: [{ id: "s1" }] }));
  return { project, kit: { ...KIT, dir: kitDir } };
}

test("a round keeps a change that shrinks the gap and records it in the kit's fixes.md", async () => {
  const { project, kit } = await fixture();
  const far = compareGap({ look: { value_p50: 0.8, saturation_p50: 0.5 } }, kit, { needsRender: { sound: "x" } });
  const near = compareGap({ look: { value_p50: 0.3, saturation_p50: 0.5 } }, kit, { needsRender: { sound: "x" } });
  await writeFile(path.join(project, "qa", "style-gap", "gap.json"), JSON.stringify({ ...far, rounds: [] }));
  let plans = 0;
  const result = await gapRound(project, kit, { fromPlan: true, plan: async () => { plans += 1; } }, { measure: async () => ({ ...near, round: 1 }) });
  assert.equal(result.record.kept, true);
  assert.equal(plans, 1);
  const story = JSON.parse(await readFile(path.join(project, "storyboard.json"), "utf8"));
  assert.equal(story.style, "dark-kit");
  assert.equal(story.brand.colors, undefined);
  const saved = JSON.parse(await readFile(path.join(project, "qa", "style-gap", "gap.json"), "utf8"));
  assert.equal(saved.rounds.length, 1);
  assert.equal(saved.done, true);
  assert.equal(result.stop, "within range");
  const fixes = await readFile(path.join(kit.dir, "fixes.md"), "utf8");
  assert.match(fixes, /## Fixes\n\n- .*round 1 \(plan\): style → "dark-kit"; brand.colors removed moved the gap/);
  assert.doesNotMatch(fixes, /None yet/);
  for (const name of ["summary.md", "brief.md", "sheet.html"]) assert.ok((await readFile(path.join(project, "qa", "style-gap", name), "utf8")).length > 0);
});

test("a failed plan is an error, so a round never measures a stale plan", () => {
  assert.throws(() => finished({ status: "failed", stages: [{ name: "validate", status: "failed", error: "storyboard is invalid:\n- scenes[1].in.dur must be a positive number" }] }), /validate: storyboard is invalid: - scenes\[1\]/);
  assert.equal(finished({ status: "planned" }).status, "planned");
});

test("a round that does not shrink the gap is undone and stops the rounds", async () => {
  const { project, kit } = await fixture();
  const before = await readFile(path.join(project, "storyboard.json"), "utf8");
  const far = compareGap({ look: { value_p50: 0.8, saturation_p50: 0.5 } }, kit, { needsRender: { sound: "x" } });
  let plans = 0;
  const { gap, stop } = await gapRounds(project, kit, { fromPlan: true, plan: async () => { plans += 1; } }, { measure: async () => ({ ...far }) });
  assert.equal(stop, "no progress");
  assert.equal(plans, 2, "planned with the change, then again after the undo");
  assert.equal(await readFile(path.join(project, "storyboard.json"), "utf8"), before);
  assert.equal(gap.rounds.length, 1);
  assert.equal(gap.rounds[0].kept, false);
  assert.match(await readFile(path.join(kit.dir, "fixes.md"), "utf8"), /## Traps\n\n- .*did not shrink the gap .*undone/);
});

test("a kept round takes back the fixes of an area it left worse, when the rest alone is closer", async () => {
  const { project, kit } = await fixture();
  await writeFile(path.join(project, "storyboard.json"), JSON.stringify({ style: "dark-kit", brand: { colors: { bg: "#fff" } }, format: { duration: 60 }, scenes: [{ id: "s1" }, { id: "s2" }] }));
  const at = (value, drift) => compareGap({ look: { value_p50: value, saturation_p50: 0.5 }, motion: { drift, transitions_per_minute: 0 } }, kit, { needsRender: { sound: "x" } });
  await writeFile(path.join(project, "qa", "style-gap", "gap.json"), JSON.stringify({ ...at(0.8, 12), rounds: [] }));
  // The look fix helps; the transition the motion owner adds makes its drift worse.
  const measure = async () => {
    const story = JSON.parse(await readFile(path.join(project, "storyboard.json"), "utf8"));
    return at(story.brand?.colors ? 0.8 : 0.3, story.scenes[1].in ? 18 : 12);
  };
  const { record } = await gapRound(project, kit, { fromPlan: true, plan: async () => {} }, { measure });
  assert.equal(record.kept, true);
  assert.deepEqual(record.applied.map((fix) => fix.field), ["brand.colors"]);
  assert.deepEqual(record.undone.map((fix) => fix.field), ["scenes[s2].in"]);
  const story = JSON.parse(await readFile(path.join(project, "storyboard.json"), "utf8"));
  assert.equal(story.scenes[1].in, undefined);
  assert.equal(story.brand.colors, undefined);
});

test("finish with a kit: plan rounds, one render, the render measured; without one, finish as it was", async () => {
  const { project, kit } = await fixture();
  const calls = [];
  const once = async (_, options) => { calls.push(options.planOnly ? "plan" : "render"); return options.planOnly ? { status: "planned" } : { status: "done", final: path.join(project, "renders", "draft.mp4"), warnings: [] }; };
  assert.equal((await finishWithGap(project, {}, {}, once)).status, "done");
  assert.deepEqual(calls, ["render"], "minimal-tech is no learned kit");
  await mkdir(path.join(project, ".launchclip", "styles", "dark-kit"), { recursive: true });
  await writeFile(path.join(project, ".launchclip", "styles", "dark-kit", "look.json"), JSON.stringify({ id: "dark-kit", ...KIT.look }));
  await writeFile(path.join(project, "storyboard.json"), JSON.stringify({ style: "dark-kit", brand: { colors: { bg: "#fff" } }, scenes: [{ id: "s1" }] }));
  calls.length = 0;
  const measure = async (_, __, { fromPlan, round: n }) => {
    const story = JSON.parse(await readFile(path.join(project, "storyboard.json"), "utf8"));
    return { ...compareGap({ look: { value_p50: story.brand?.colors ? 0.8 : 0.3, saturation_p50: 0.5 }, ...(fromPlan ? {} : { sound: { integrated_lufs: -16 } }) }, kit, { needsRender: fromPlan ? { sound: "x" } : {}, round: n, source: fromPlan ? "plan" : "render" }), seconds: 0 };
  };
  const report = await finishWithGap(project, {}, { styleGap: { measure } }, once);
  assert.deepEqual(calls, ["plan", "plan", "render"], "planned, one round re-planned, one render");
  assert.equal(report.style_gap.kit, "dark-kit");
  assert.deepEqual(report.style_gap.rounds.map((r) => [r.source, r.kept]), [["plan", true], ["render", true]]);
  assert.ok(report.warnings.some((line) => line.startsWith("style gap (sound)")), "the sound left out of range is reported, not hidden");
});
