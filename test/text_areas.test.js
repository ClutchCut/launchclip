import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { PATTERN_KINDS, PATTERN_TEXT_LIMIT, backgroundPlan, calmAlphaAt, calmBackground, fieldStyle, patternStrength } from "@launchclip/core/backgrounds.mjs";
import { hashSegments, planSegments } from "@launchclip/core/render-segments.mjs";
import { applyStyle } from "@launchclip/core/style.mjs";
import { resolveStory } from "@launchclip/core/story.mjs";
import { calmBackdrops, patternTextFindings, sceneTextArea } from "@launchclip/core/text-areas.mjs";
import { compileStoryToHyperFrames } from "../kit/hyperframes/story-compiler.mjs";
import { checkLayoutProject } from "../src/layout_check.js";
import { designedThemes } from "../src/theme_pick.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const EXAMPLE = path.join(ROOT, "examples/story/explainer-9x16");
const example = () => JSON.parse(readFileSync(path.join(EXAMPLE, "storyboard.json"), "utf8"));
const words = JSON.parse(readFileSync(path.join(EXAMPLE, "NARRATION.json"), "utf8")).words;
// One step of an 8-bit channel near black.
const STEP = 0.5;
const CANVAS = { width: 1080, height: 1920 };
const themed = (name, extra = {}) => resolveStory(applyStyle({ ...example(), ...extra }, designedThemes().get(name)).story, { words });
const corners = ({ x, y, width, height }) => [[x, y], [x + width, y], [x, y + height], [x + width, y + height], [x + width / 2, y + height / 2]];

test("in every designed theme, a background's marks are quiet behind text and whole away from it", async () => {
  let patterned = 0;
  for (const name of designedThemes().keys()) {
    const story = themed(name);
    const plan = backgroundPlan(story), drops = calmBackdrops(story);
    for (const scene of story.scenes) {
      const drawn = drops.scene(scene.id), area = sceneTextArea(story, scene, scene.end);
      assert.ok(area, `${name} ${scene.id} shows text`);
      for (const [x, y] of corners(area)) assert.ok(patternStrength(drawn, calmAlphaAt(drawn, x, y)) <= PATTERN_TEXT_LIMIT + STEP, `${name} ${scene.id} at ${x}, ${y}`);
      if (patternStrength(plan) > PATTERN_TEXT_LIMIT) assert.equal(calmAlphaAt(drawn, 540, 1900), 1, `${name} ${scene.id} keeps its look under the text`);
      else assert.deepEqual(drawn, plan, `${name} has nothing to quieten`);
    }
    if (patternStrength(plan) > PATTERN_TEXT_LIMIT) patterned += 1;
    const report = await checkLayoutProject(EXAMPLE, { story: applyStyle(example(), designedThemes().get(name)).story, words });
    assert.deepEqual(report.findings.filter((finding) => finding.rule === "pattern-behind-text"), [], name);
  }
  assert.ok(patterned >= 4, "bold-creator, comic-print, paper-collage and signal-ui draw marks");
});

test("the pattern-behind-text rule catches bold-creator's dots drawn straight behind a chart's labels", () => {
  const story = themed("bold-creator");
  const plan = backgroundPlan(story);
  const elements = story.scenes.map((scene) => ({ id: scene.id, role: "text", rect: sceneTextArea(story, scene, scene.end), start: scene.start, end: scene.end }));
  const before = patternTextFindings(story, elements, { world: plan, scene: () => plan });
  assert.deepEqual(before.map((finding) => finding.ids[0]), story.scenes.map((scene) => scene.id));
  assert.ok(before.every((finding) => finding.rule === "pattern-behind-text" && finding.severity === "error"));
  assert.match(before[0].detail, /halftone/);
  assert.deepEqual(patternTextFindings(story, elements), []);
  // Text over a picture is not over the background.
  const picture = { id: "shot", role: "media", rect: { x: 0, y: 0, ...CANVAS }, start: 0, end: 60 };
  assert.deepEqual(patternTextFindings(story, [...elements, picture], { world: plan, scene: () => plan }), []);
});

test("every kind that draws marks takes a calm area; soft kinds are left alone", () => {
  const story = (background) => ({ format: { ...CANVAS, fps: 30, duration: 6 }, brand: { colors: { bg: "#101014", paper: "#f2eee6", primary: "#ffd166", accent: "#06d6a0" }, fonts: {} }, background, scenes: [] });
  const rect = { x: 80, y: 600, width: 860, height: 500 };
  for (const kind of PATTERN_KINDS) {
    const plan = backgroundPlan(story({ kind }));
    const calm = calmBackground(plan, rect, CANVAS);
    if (patternStrength(plan) <= PATTERN_TEXT_LIMIT) { assert.equal(calm, plan, kind); continue; }
    assert.ok(patternStrength(calm, calm.calm.alpha) <= PATTERN_TEXT_LIMIT + STEP, kind);
    assert.equal(calmBackground(plan, null, CANVAS), plan, "no text, nothing to quieten");
  }
  for (const kind of ["gradient", "paper", "mesh", "bokeh", "texture"]) {
    const plan = backgroundPlan(story({ kind }));
    assert.equal(calmBackground(plan, rect, CANVAS), plan, kind);
  }
});

test("the calm area is a soft box, and a fade still cuts into it", () => {
  const plan = calmBackground(backgroundPlan(themed("bold-creator")), { x: 80, y: 600, width: 860, height: 500 }, CANVAS);
  const style = fieldStyle(plan);
  assert.equal(style.maskImage.match(/linear-gradient/g).length, 2);
  assert.equal(style.maskComposite, "add");
  assert.ok(calmAlphaAt(plan, 500, 1150) > plan.calm.alpha && calmAlphaAt(plan, 500, 1150) < 1, "the edge ramps");
  const faded = fieldStyle({ ...plan, mask: "linear-gradient(to top, #00000000 0%, #000000 75%)" });
  assert.equal(faded.maskImage.match(/linear-gradient/g).length, 3);
  assert.equal(faded.maskComposite, "intersect, add, add");
  assert.deepEqual(fieldStyle({ mask: "m" }), { maskImage: "m", WebkitMaskImage: "m" });
  assert.deepEqual(fieldStyle({}), {});
});

test("an overlay's text quietens the plate under it, and only a plate it shares the screen with", () => {
  const scene = (id, start, end, extra = {}) => ({ id, module: "hook-title", start, end, params: { headline: "One" }, ...extra });
  const base = { format: { ...CANVAS, fps: 30, duration: 9 }, brand: example().brand, background: { kind: "halftone" } };
  const plates = [scene("a", 0, 3), scene("b", 3, 6), scene("c", 6, 9)];
  const alone = calmBackdrops(resolveStory({ ...base, scenes: plates }));
  const overlay = { id: "note", module: "custom", track: 1, start: 3.5, end: 5, params: {} };
  const story = resolveStory({ ...base, scenes: plates });
  story.scenes.push(overlay);
  const shared = calmBackdrops(story);
  assert.deepEqual(shared.scene("a").calm, alone.scene("a").calm);
  assert.notDeepEqual(shared.scene("b").calm, alone.scene("b").calm);
  assert.deepEqual(shared.scene("c").calm, alone.scene("c").calm);
});

test("both renderers draw the calm background, and a segment's hash follows it", async () => {
  const story = themed("bold-creator");
  const { html } = await compileStoryToHyperFrames(story, { write: false, sourceDir: EXAMPLE });
  const drops = calmBackdrops(story);
  for (const scene of story.scenes) {
    const field = html.match(new RegExp(`<div id="lc-bg-field-${scene.id}"[^>]*>`))?.[0];
    assert.ok(field?.includes("-webkit-mask-composite:source-over") && field.includes(`mask-image:${fieldStyle(drops.scene(scene.id)).maskImage}`), scene.id);
  }
  const composition = readFileSync(path.join(ROOT, "kit/remotion/StoryComposition.tsx"), "utf8");
  assert.match(composition, /calm\.scene\(scene\.id\)/);
  assert.equal(composition.match(/<BackgroundField plan=\{calm\.world\}/g).length, 2, "the world camera's and a cutout's fixed background");

  // A label moved outside a segment moves the calm area the segment draws.
  const hashes = (changed) => hashSegments(changed, planSegments(changed), { renderer: "r", kit: "k", fonts: "f", captions: [], assets: {} }).map((segment) => segment.parts.layers);
  const long = { ...story, scenes: story.scenes.slice(0, 1) };
  const over = (rect) => ({ ...long, scenes: [...long.scenes, { id: "note", module: "custom", track: 1, start: 3, end: 4, params: { rect } }] });
  assert.ok(!planSegments(over({ x: 0, y: 0, width: 9, height: 9 })).segments[0].layers.some((key) => key.includes("note")));
  const [low, high] = [{ x: 100, y: 1300, width: 400, height: 60 }, { x: 100, y: 1500, width: 400, height: 60 }].map((rect) => hashes(over(rect))[0]);
  assert.notEqual(low, high, "the opening segment, before the label arrives");
});
