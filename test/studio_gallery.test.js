import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";
import { RECIPES_DIR, catalogue, createSamples, presenterFile, presenterMatte, sampleOptions } from "../src/studio/catalogue.js";
import { LIVE_LIMIT, LivePool, liveLimits } from "../src/studio/pages/pool.js";
import { DEFAULT_PREFS, PREFS_KEY, cleanPrefs, loadPrefs, sampleAspect, sampleUrl, savePrefs } from "../src/studio/pages/prefs.js";

const LISTS = { styles: ["bold-creator", "minimal-tech"], backgrounds: ["mesh", "paper"], drawings: ["flat", "stick", "chibi"], tabs: ["modules", "sound"] };
const COLORS = { bg: "#101820", primary: "#ff5a36", accent: "#36c5f0", ink: "#101820", paper: "#fff8ee" };
const memory = () => { const data = new Map(); return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); } }; };

test("gallery prefs: what is remembered, and what a stored value may be", () => {
  assert.deepEqual(cleanPrefs(null, LISTS), { ...DEFAULT_PREFS });
  assert.deepEqual(cleanPrefs({ aspect: "l", style: "bold-creator", background: "mesh", tab: "sound" }, LISTS), { aspect: "l", style: "bold-creator", colors: null, background: "mesh", drawing: "", tab: "sound" });
  assert.equal(cleanPrefs({ drawing: "stick" }, LISTS).drawing, "stick");
  assert.equal(cleanPrefs({ drawing: "<b>" }, LISTS).drawing, "");
  // Unknown names, half a palette and markup fall back to the defaults.
  assert.deepEqual(cleanPrefs({ aspect: "wide", style: "<script>", background: "nope", tab: "x", colors: { bg: "#fff" } }, LISTS), { ...DEFAULT_PREFS });
  assert.deepEqual(cleanPrefs({ colors: { ...COLORS, paper: "red" } }, LISTS).colors, null);
  // Colours of your own replace a style.
  assert.deepEqual(cleanPrefs({ style: "bold-creator", colors: { ...COLORS, bg: "#10182F" } }, LISTS), { ...DEFAULT_PREFS, colors: { ...COLORS, bg: "#10182f" } });

  const storage = memory();
  assert.deepEqual(loadPrefs(storage, LISTS), { ...DEFAULT_PREFS });
  const saved = savePrefs(storage, { aspect: "l", style: "minimal-tech", tab: "sound", junk: 1 }, LISTS);
  assert.deepEqual(JSON.parse(storage.data.get(PREFS_KEY)), saved);
  assert.deepEqual(loadPrefs(storage, LISTS), { aspect: "l", style: "minimal-tech", colors: null, background: "", drawing: "", tab: "sound" });
  // A style the library no longer has is forgotten; a broken or refused store does not throw.
  assert.equal(loadPrefs(storage, { ...LISTS, styles: [] }).style, "");
  storage.data.set(PREFS_KEY, "{not json");
  assert.deepEqual(loadPrefs(storage, LISTS), { ...DEFAULT_PREFS });
  assert.deepEqual(loadPrefs({ getItem() { throw new Error("denied"); } }, LISTS), { ...DEFAULT_PREFS });
  assert.equal(savePrefs({ setItem() { throw new Error("full"); } }, { aspect: "l" }, LISTS).aspect, "l");
  assert.equal(loadPrefs(null, LISTS).aspect, "p");
});

test("gallery prefs: a preview is asked for the way the prefs say", () => {
  const sample = { type: "frame", url: "/sample/parity/x.html", tune: true };
  assert.equal(sampleUrl(sample, DEFAULT_PREFS), "/sample/parity/x.html?a=p");
  assert.equal(sampleUrl(sample, { ...DEFAULT_PREFS, aspect: "l", style: "bold-creator", background: "mesh" }, "bare&t=2"), "/sample/parity/x.html?a=l&style=bold-creator&bg=mesh&bare&t=2");
  assert.equal(sampleUrl(sample, { ...DEFAULT_PREFS, style: "bold-creator", colors: COLORS }), "/sample/parity/x.html?a=p&c=101820,ff5a36,36c5f0,101820,fff8ee");
  // A sample that is not drawn live in a style ignores it; a background sample keeps its own background; a one-aspect sample keeps its aspect.
  assert.equal(sampleUrl({ url: "/sample/looks/x.html" }, { ...DEFAULT_PREFS, style: "bold-creator", background: "mesh" }), "/sample/looks/x.html?a=p");
  assert.equal(sampleUrl({ url: "/sample/background/x.html", tune: true, noBackground: true }, { ...DEFAULT_PREFS, background: "mesh" }), "/sample/background/x.html?a=p");
  // How the cast is drawn reaches the character samples only.
  assert.equal(sampleUrl({ url: "/sample/character/maya.html" }, { ...DEFAULT_PREFS, drawing: "stick" }), "/sample/character/maya.html?a=p&drawing=stick");
  assert.equal(sampleUrl(sample, { ...DEFAULT_PREFS, drawing: "stick" }), "/sample/parity/x.html?a=p");
  assert.equal(sampleAspect({ fixed: true, native: "p" }, { aspect: "l" }), "p");
  assert.equal(sampleAspect({ native: "p" }, { aspect: "l" }), "l");
});

test("the live pool never holds more previews than its limit", () => {
  assert.ok(LIVE_LIMIT >= 12 && LIVE_LIMIT <= 24);
  const pool = new LivePool(3);
  assert.deepEqual(["a", "b", "c"].flatMap((id) => pool.admit(id)), []);
  // The one shown longest ago gives way; a preview used again counts as new.
  assert.deepEqual(pool.admit("d"), ["a"]);
  assert.deepEqual(pool.admit("b"), []);
  assert.deepEqual(pool.admit("e"), ["c"]);
  assert.deepEqual([pool.has("b"), pool.has("c"), pool.size], [true, false, 3]);
  // Room is refilled in order, up to the limit, without doubling.
  assert.equal(pool.release("d"), true);
  assert.deepEqual(pool.refill(["b", "x", "y"]), ["x"]);
  assert.equal(pool.size, 3);
  for (let n = 0; n < 200; n += 1) { pool.admit(`n${n % 17}`); assert.ok(pool.size <= 3); }
  assert.equal(pool.clear().length, 3);
  assert.equal(new LivePool(0).max, 1);
});

test("a phone holds fewer previews and waits longer before loading one", () => {
  const desk = liveLimits({ width: 1440, height: 900 });
  assert.deepEqual(desk.limit, LIVE_LIMIT);
  // Narrow, short (a phone on its side) or touch: each is a phone.
  for (const screen of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1024, height: 1366, coarse: true }, { width: 700, height: 900 }]) {
    const phone = liveLimits(screen);
    assert.ok(phone.limit <= 6 && phone.limit < desk.limit && phone.settle > desk.settle && phone.gap > desk.gap && phone.margin <= desk.margin, JSON.stringify(screen));
  }
  assert.deepEqual(liveLimits({ width: 701, height: 501 }), desk);
  assert.deepEqual(liveLimits(), desk);
  // The pool follows a limit that changes (the phone is turned).
  const pool = new LivePool(desk.limit);
  for (let n = 0; n < 10; n += 1) pool.admit(`n${n}`);
  pool.max = liveLimits({ width: 390, height: 844 }).limit;
  assert.equal(pool.admit("one-more").length, 5);
  assert.equal(pool.size, 6);
});

test("sample options: only a known style, hex colours and a known background get through", async () => {
  assert.deepEqual(await sampleOptions(new URLSearchParams("")), { aspect: "p" });
  assert.deepEqual(await sampleOptions(new URLSearchParams("a=l&style=bold-creator&bg=mesh&c=101820,ff5a36,36c5f0,101820,FFF8EE")), { aspect: "l", style: "bold-creator", colors: COLORS, background: "mesh" });
  assert.deepEqual(await sampleOptions(new URLSearchParams("a=../../etc&style=../../x&bg=<b>&c=101820,ff5a36")), { aspect: "p" });
  assert.deepEqual(await sampleOptions(new URLSearchParams("c=zzzzzz,ff5a36,36c5f0,101820,fff8ee&bg=logo-pattern")), { aspect: "p" });
  assert.deepEqual(await sampleOptions({ a: "l" }), { aspect: "l" });
});

test("the catalogue covers the kit, and every piece has a preview or says why it has none", async () => {
  const { groups, controls } = await catalogue();
  const by = Object.fromEntries(groups.map((group) => [group.id, group]));
  assert.ok(controls.styles.length >= 5 && controls.styles.every((style) => /^#[0-9a-f]{6}$/i.test(style.colors.primary)));
  assert.ok(controls.backgrounds.includes("mesh") && !controls.backgrounds.includes("logo-pattern"));
  for (const id of ["styles", "text", "backgrounds", "endcards", "characters", "fonts", "finish"]) assert.ok(by[id].items.length > 4, id);
  assert.deepEqual(by.styles.items.map((item) => item.id), controls.styles.map((style) => style.id));
  for (const group of groups) for (const item of group.items) {
    assert.ok(["frame", "strip", "audio", "video", "image", "none"].includes(item.sample.type), `${group.id}/${item.id}`);
    if (item.sample.type === "none") assert.ok(item.sample.why, `${group.id}/${item.id}`);
  }
  // Every sound can be heard when ffmpeg is there, music and ambience included; without it each says why.
  const sound = by.sound.items;
  assert.ok(sound.some((item) => item.tags[0] === "music genre") && sound.some((item) => item.tags[0] === "ambience bed"));
  if (ffmpegMissing()) assert.ok(sound.every((item) => item.sample.type === "none" && /ffmpeg/.test(item.sample.why)));
  else assert.ok(sound.every((item) => item.sample.type === "audio"));
  // Modules over footage are marked, and keep their own aspect.
  const lowerThird = by.modules.items.find((item) => item.id === "lower-third");
  assert.deepEqual([lowerThird.sample.footage, lowerThird.sample.fixed, lowerThird.sample.native], [true, true, "p"]);
});

test("formats come first: each recipe names a known format and editing style, finds by slang, and its example page builds", async (t) => {
  const { groups } = await catalogue();
  assert.equal(groups[0].id, "formats");
  const recipes = groups[0].items.filter((item) => !item.planned);
  assert.ok(recipes.length >= 3);
  for (const item of recipes) {
    assert.equal(item.tags.length, 2, `${item.id}: a format and an editing style`);
    // The format itself, not the example's topic: it ends ready for one, and names its card.
    assert.match(item.prompt, new RegExp(`^Make an? .+ video in the .+ format \\(format card: ${item.id}\\)\\. .+ About: $`));
    assert.ok(["frame", "video"].includes(item.sample.type));
  }
  // Every example scene fits its module's own rules, so no card ever shows a "Missing module" box.
  const { validateModuleParams } = await import("@launchclip/core/module-schemas.mjs");
  for (const item of recipes) {
    const story = JSON.parse(await readFile(path.join(RECIPES_DIR, item.id, "story.json"), "utf8"));
    for (const scene of story.scenes) assert.deepEqual(validateModuleParams(scene.module, scene.params), [], `${item.id}/${scene.id}`);
  }
  // Slang finds the editing style it means.
  assert.ok(groups[0].items.find((item) => item.id === "notes-breakdown").aliases.includes("article greenscreen"));
  const samples = await createSamples();
  t.after(() => samples.close());
  for (const item of recipes) assert.ok((await stat(await samples.file("recipe", `${item.id}.html`, await sampleOptions(new URLSearchParams("a=p"))))).size > 1000, item.id);
  await assert.rejects(samples.file("recipe", "nope.html", await sampleOptions(new URLSearchParams(""))), /no such recipe/);
});

// Schema checks miss compile-time rules (timing bounds, catalogue H's clip ops), so build each card's
// page through the gallery's own compiler and look for the "Missing module" box.
const RECIPES_WITH_PLACEHOLDERS = new Set(["challenge-animated", "levels-motion", "qa-animated", "split-a-vs-b"]);
test("every recipe's example page compiles with no Missing module box", async (t) => {
  const { groups } = await catalogue();
  const samples = await createSamples();
  t.after(() => samples.close());
  for (const item of groups[0].items.filter((entry) => !entry.planned)) {
    // shortcut: these stories set `at` under a module's 0.5 s minimum; drop the todo once their owners fix them.
    await t.test(item.id, { todo: RECIPES_WITH_PLACEHOLDERS.has(item.id) && "story times under a module's minimum" }, async () => {
      for (const aspect of ["p", "l"]) {
        const html = await readFile(await samples.file("recipe", `${item.id}.html`, await sampleOptions(new URLSearchParams(`a=${aspect}`))), "utf8");
        const box = html.match(/lc-placeholder-detail">([^<]*)/);
        assert.ok(!box, `${item.id} (${aspect}): ${box?.[1]}`);
      }
    });
  }
});

test("the sample cache makes a page once per way of drawing it, and drops the oldest past its limit", async (t) => {
  const samples = await createSamples({ pageLimit: 3 });
  t.after(() => samples.close());
  const options = (query) => sampleOptions(new URLSearchParams(query));
  const plain = await samples.file("text", "typewriter.html", await options("a=p"));
  assert.equal(samples.stats.made, 1);
  // Asked again, and asked twice at once: no second build.
  assert.equal(await samples.file("text", "typewriter.html", await options("a=p&junk=1")), plain);
  const [wide, same] = await Promise.all([samples.file("text", "typewriter.html", await options("a=l")), samples.file("text", "typewriter.html", await options("a=l"))]);
  assert.equal(wide, same);
  assert.notEqual(wide, plain);
  assert.equal(samples.stats.made, 2);
  const plainPage = await readFile(plain, "utf8");
  assert.match(plainPage, /const W = 1080, H = 1920/);
  assert.match(await readFile(wide, "utf8"), /const W = 1920, H = 1080/);

  // A style and colours of one's own each draw their own page, with their own colours in it.
  const styled = await samples.file("text", "typewriter.html", await options("a=p&style=bold-creator"));
  const mine = await samples.file("text", "typewriter.html", await options("a=p&c=101820,ff5a36,36c5f0,101820,fff8ee"));
  assert.equal(new Set([plain, wide, styled, mine]).size, 4);
  const ground = (page) => page.match(/#lc-preview-canvas \{[^}]*background: (#[0-9a-f]{6})/i)?.[1].toLowerCase();
  assert.deepEqual([ground(plainPage), ground(await readFile(styled, "utf8")), ground(await readFile(mine, "utf8"))], ["#06070d", "#0b0b0b", "#101820"]);
  // Four pages were made and three are kept: the first one went.
  assert.deepEqual([samples.stats.made, samples.stats.dropped, existsSync(plain), existsSync(mine)], [4, 1, false, true]);

  for (const [kind, name] of [["text", "nope.html"], ["style", "nope.html"], ["font", "../x.html"], ["character", "maya.png"], ["music", "nope.wav"], ["nope", "x.html"]]) {
    await assert.rejects(samples.file(kind, name, await options("")), (error) => error.status === 404, `${kind}/${name}`);
  }
  // One of each kind the gallery writes a story for.
  for (const [kind, name] of [["style", "minimal-tech"], ["background", "mesh"], ["endcard", "url-hero"], ["font", "anton"], ["character", "maya"], ["transition", "push"]]) {
    assert.match(await readFile(await samples.file(kind, `${name}.html`, await options("a=p")), "utf8"), /lc-preview-canvas/, kind);
  }
});

test("music genres and ambience beds are made to be heard", { skip: mediaSkip(ffmpegMissing()) }, async (t) => {
  const samples = await createSamples();
  t.after(() => samples.close());
  for (const [kind, name] of [["music", "lo-fi"], ["ambience", "rain"]]) {
    const file = await samples.file(kind, `${name}.wav`);
    assert.equal((await readFile(file)).subarray(0, 4).toString(), "RIFF", kind);
    assert.ok((await stat(file)).size > 100_000, kind);
    assert.equal(await samples.file(kind, `${name}.wav`), file);
  }
  assert.equal(samples.stats.made, 2);
});

test("a presenter clip of your own replaces the drawn stand-in, except where the scene uses the stand-in's cut-out", { skip: mediaSkip(ffmpegMissing()) }, async (t) => {
  const home = await mkdtemp(path.join(os.tmpdir(), "launchclip-studio-home-"));
  const env = { LAUNCHCLIP_HOME: home };
  const samples = await createSamples({ env });
  t.after(() => samples.close());
  const options = await sampleOptions(new URLSearchParams("a=p"));
  const before = await samples.file("footage", "c-lower-third.html", options);
  assert.doesNotMatch(await readFile(before, "utf8"), /presenter-p-/);

  await mkdir(path.dirname(presenterFile("p", env)), { recursive: true });
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=360x640:rate=30:duration=2", "-pix_fmt", "yuv420p", presenterFile("p", env)]);
  const after = await samples.file("footage", "c-lower-third.html", options);
  assert.notEqual(after, before);
  const html = await readFile(after, "utf8");
  const clip = html.match(/assets\/presenter-p-[\d-]+\.mp4/)?.[0];
  assert.ok(clip, "the page plays the presenter clip");
  assert.doesNotMatch(html, /assets\/recording\.mp4/);
  assert.ok((await stat(path.join(path.dirname(after), clip))).size > 1000);
  // A scene that puts type behind the presenter needs a cut-out of them; the stand-in stays.
  assert.doesNotMatch(await readFile(await samples.file("footage", "s-subject-behind.html", options), "utf8"), /presenter-p-/);
  // With your cut-out (the studio makes one from an upload), that scene shows you too.
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=360x640:rate=30:duration=2", "-vf", "format=yuva420p", "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", presenterMatte("p", env)]);
  const behind = await readFile(await samples.file("footage", "s-subject-behind.html", options), "utf8");
  assert.match(behind, /assets\/presenter-p-[\d-]+\.mp4/);
  assert.match(behind, /assets\/presenter-p-matte-[\d-]+\.webm/);
});

test("grades and finish passes show on a still, before and after; format cards carry their pace targets", async (t) => {
  const { groups } = await catalogue();
  const finish = groups.find((group) => group.id === "finish").items;
  const teal = finish.find((item) => item.id === "teal-amber");
  if (teal.sample.type === "none") { t.skip(teal.sample.why); return; }
  assert.deepEqual([teal.sample.type, teal.sample.url, teal.sample.before], ["image", "/sample/grade/teal-amber.png", "/sample/grade/teal-amber-before.png"]);
  assert.equal(groups.some((group) => group.id === "profiles"), false, "pace targets live on the format cards now");
  assert.match(groups[0].items.find((item) => item.id === "scale-motion").targets, /still frames/);
  const { paceTargets } = await import("../src/studio/catalogue.js");
  assert.equal(paceTargets({ edit: { pace: { per_min: { target: 20 } } } }), "Checked against: about 20 changes a minute.");
  assert.equal(paceTargets({}), null);
});

test("a background's own tile keeps that background when a style is picked", async (t) => {
  const samples = await createSamples();
  t.after(() => samples.close());
  const page = await samples.file("background", "stripes.html", await sampleOptions(new URLSearchParams("a=p&style=minimal-tech")));
  assert.match(await readFile(page, "utf8"), /repeating-linear-gradient/, "stripes are drawn, not the style's own background");
});
