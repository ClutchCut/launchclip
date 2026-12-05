// Themes, phase 1 (docs/THEMES_RFC.md §2): a style pack's theme.texture,
// theme.transitions and theme.pieces.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { applyStyle, moduleAllowedInTheme, stylePromptLines, themeTexture, validateStylePack } from "@launchclip/core/style.mjs";
import { stylePreviewStory } from "@launchclip/core/style-preview.mjs";
import { resolveStory } from "@launchclip/core/story.mjs";

const STARTERS = ["bold-creator", "comic-print", "editorial-dark", "glass-explainer", "minimal-tech", "neon-explainer", "object-explainer", "paper-collage", "signal-ui", "warm-documentary"];
const starter = (name) => JSON.parse(readFileSync(new URL(`../kit/styles/${name}.json`, import.meta.url), "utf8"));
const pack = (theme) => ({ schema: "launchclip.style.v3", name: "t", ...(theme === undefined ? {} : { theme }) });
const story = (extra = {}) => ({
  format: { width: 1080, height: 1920, fps: 30, duration: 9 },
  scenes: [
    { id: "a", module: "hook-title", start: 0, end: 3, params: { headline: "One" } },
    { id: "b", module: "hook-title", start: 3, end: 6, in: { type: "whip", dur: 0.3, direction: "up" }, params: { headline: "Two" } },
    { id: "c", module: "hook-title", start: 6, end: 9, in: { type: "fade", dur: 0.5 }, params: { headline: "Three" } }
  ],
  ...extra
});

test("theme fields validate, and bad ones are refused", () => {
  assert.deepEqual(validateStylePack(pack({ texture: { finish: "subtle-film", grain: 0.05, background: "paper" }, transitions: ["fade", "push"], pieces: ["comic-panels"] })).errors, []);
  const { errors, warnings } = validateStylePack(pack({ texture: { finish: "nope", grain: 1.5, background: { kind: "nope" }, paper: 1 }, transitions: ["fade", "spin"], pieces: ["Panel/Border"], extra: true }));
  for (const field of ["theme.texture.finish", "theme.texture.grain", "theme.texture.background", "theme.transitions", "theme.pieces"]) assert.ok(errors.some((message) => message.startsWith(field)), field);
  assert.ok(warnings.some((message) => message.includes("theme.extra")) && warnings.some((message) => message.includes("theme.texture.paper")));
  assert.ok(validateStylePack(pack({ transitions: [] })).errors.length);
  assert.ok(validateStylePack(pack([])).errors.length);
  assert.ok(validateStylePack(pack({ pieces: ["hook-title"] })).warnings.some((message) => message.includes('"hook-title" is not a theme piece')));
});

test("the starters carry a valid texture and transitions; only comic-print has pieces", () => {
  for (const name of STARTERS) {
    const style = starter(name);
    assert.deepEqual(validateStylePack(style).errors, [], name);
    assert.ok(style.theme.transitions.length >= 5, name);
    // A texture of its theme's, or the pack's own background (signal-ui keeps its dot grid and no finish pass: test/make_ui_scene.test.js renders it in CI).
    assert.ok(themeTexture(style).finish || themeTexture(style).background || style.background, name);
    assert.deepEqual(style.theme.pieces, name === "comic-print" ? ["comic-panels", "comic-burst", "comic-caption"] : [], name);
    // The style's own preview reel plays only its theme's transitions, and still resolves.
    const preview = stylePreviewStory(style, { aspect: "9:16" });
    for (const scene of preview.scenes) if (scene.in) assert.ok(style.theme.transitions.includes(scene.in.type), `${name} ${scene.in.type}`);
    assert.doesNotThrow(() => resolveStory(applyStyle(preview, style).story), name);
  }
});

test("a pack without a theme plans and merges exactly as before", () => {
  for (const name of STARTERS) {
    const { theme, ...plain } = starter(name);
    const merged = applyStyle(story(), plain);
    assert.deepEqual(merged.story.scenes.map((scene) => scene.in), [undefined, { type: "whip", dur: 0.3, direction: "up" }, { type: "fade", dur: 0.5 }], name);
    assert.equal(merged.story.finish, plain.finish, name);
    assert.deepEqual(merged.story.background, plain.background, name);
    assert.ok(!merged.applied.some((key) => key.includes("(theme)")), name);
    assert.ok(!stylePromptLines(plain).some((line) => /theme/i.test(line)), name);
  }
});

test("a theme restricts transitions: others play its first, with a warning, and the planner is told", () => {
  const themed = pack({ transitions: ["push", "fade"] });
  const merged = applyStyle(story({ ending: { loop_to: "a", in: { type: "iris", dur: 0.4 } } }), themed);
  assert.deepEqual(merged.story.scenes[1].in, { type: "push", dur: 0.3 });
  assert.deepEqual(merged.story.scenes[2].in, { type: "fade", dur: 0.5 });
  assert.deepEqual(merged.story.ending.in, { type: "push", dur: 0.4 });
  assert.equal(merged.warnings.length, 2);
  assert.ok(merged.warnings[0].includes("whip is not a t transition"));
  // A cut is always allowed.
  assert.deepEqual(applyStyle(story({ scenes: [{ ...story().scenes[0], in: { type: "cut" } }] }), themed).story.scenes[0].in, { type: "cut" });
  assert.ok(stylePromptLines(themed).some((line) => line.startsWith("Transitions in this theme: only push, fade")));
});

test("the texture fills every scene by default, and the story overrides it", () => {
  const themed = pack({ texture: { finish: "subtle-film", grain: 0.08, background: "paper" } });
  const merged = applyStyle(story(), themed).story;
  assert.deepEqual(merged.finish, [{ pass: "grade", preset: "warm-film", strength: 0.35 }, { pass: "grain", amount: 0.08, size: 1.2 }]);
  assert.deepEqual(merged.background, { kind: "paper" });
  // The story's own finish and background win; an empty finish turns the texture off.
  const own = applyStyle(story({ finish: [], background: { kind: "flat" } }), themed).story;
  assert.deepEqual(own.finish, []);
  assert.deepEqual(own.background, { kind: "flat" });
  // So do the pack's own top-level finish and background.
  const top = applyStyle(story(), { ...themed, finish: "soft-glow", background: { kind: "dot-grid" } }).story;
  assert.equal(top.finish, "soft-glow");
  assert.deepEqual(top.background, { kind: "dot-grid" });
  // grain 0 takes the finish's grain out; grain alone adds just the pass.
  assert.deepEqual(themeTexture(pack({ texture: { finish: "subtle-film", grain: 0 } })).finish, [{ pass: "grade", preset: "warm-film", strength: 0.35 }]);
  assert.deepEqual(themeTexture(pack({ texture: { grain: 0.03 } })).finish, [{ pass: "grain", amount: 0.03 }]);
  assert.doesNotThrow(() => resolveStory(merged));
});

test("a theme piece is offered only in its theme", () => {
  assert.ok(moduleAllowedInTheme("hook-title", pack()));
  assert.ok(!moduleAllowedInTheme("comic-burst", pack()));
  assert.ok(moduleAllowedInTheme("comic-burst", pack({ pieces: ["comic-burst"] })));
  const merged = applyStyle(story({ scenes: [{ id: "a", module: "comic-burst", start: 0, end: 9, params: { word: "zing" } }] }), pack({ pieces: [] }));
  assert.ok(merged.warnings.some((message) => message.includes("comic-burst is a piece of another theme")));
});

test("comic-print: its pieces are offered to the planner only with its theme, and panel-slide is a real transition", async () => {
  const { planningPrompt } = await import("@launchclip/core/planning-prompt.mjs");
  const { transitionTweens, PANEL_SLIDE } = await import("@launchclip/core/transitions.mjs");
  const comic = starter("comic-print");
  const format = { width: 1080, height: 1920, fps: 30, duration: 20 };
  const offers = (style) => /comic-burst/.test(planningPrompt({ lane: "motion", format, ...(style ? { style } : {}) }).split("## Modules")[1] ?? "");
  assert.equal(offers(comic), true);
  assert.equal(offers(starter("bold-creator")), false);
  assert.equal(offers(null), false);
  // The incoming panel slides in whole; the outgoing one sinks back the same way.
  const tweens = transitionTweens({ type: "panel-slide", dur: 0.5, direction: "left" }, { width: 1080, height: 1920 });
  assert.deepEqual(tweens.in.map((tw) => [tw.prop, tw.from, tw.to]), [["x", 1080, 0]]);
  assert.deepEqual(tweens.out.map((tw) => [tw.prop, tw.from, tw.to]), [["scale", 1, PANEL_SLIDE.sink], ["x", 0, -1080 * PANEL_SLIDE.drift]]);
  // The theme's own transitions keep it, and a story using it validates.
  assert.ok(comic.theme.transitions.includes("panel-slide"));
  const merged = applyStyle(story({ scenes: [story().scenes[0], { ...story().scenes[1], in: { type: "panel-slide", dur: 0.5 } }] }), comic).story;
  assert.equal(merged.scenes[1].in.type, "panel-slide");
  assert.doesNotThrow(() => resolveStory(merged));
});
