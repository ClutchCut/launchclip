// style learn (docs/LEARNED_STYLES_RFC.md §6, phase 7): the layers joined
// into a kit, unreliable measures kept out of its template, and the kit found
// by name: project, the person's own, community, built-in.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promptCard, promptSettings } from "../src/format_card.js";
import { GENERIC_TRAPS, kitFiles, sectionsOf, templatePack } from "../src/learn/index.js";
import { resolveStyleV2 } from "../src/style_store.js";

const draft = async () => ({
  ...JSON.parse(await readFile(new URL("../kit/styles/neon-explainer.json", import.meta.url), "utf8")),
  name: "draft",
  motion: { grammar: { base: "snappy", stagger: 0.8 } },
  layouts: { panel: { radius: 12 } },
  references: [{ name: "a.mp4" }, { name: "b.mp4" }],
  reference_stats: { palette: ["#111111"], layout_mix: { full: 1 }, sound: { sfx_per_min: 4 } }
});
const layers = {
  motion: { template: { motion: { grammar: { base: "snappy", camera: { drift: "none", creep: 0 } }, acting: { profile: "still" } } } },
  look: { classes: { all: { grade: { file: "grade-all.cube" } } } },
  sound: { settings: { music: { bpm_range: [90, 110] }, ducking: {} } }
};

test("sectionsOf: the motion layer's shots are the sound layer's sections", () => {
  assert.deepEqual(sectionsOf({ cuts: { shots: [2, 1.5, 3] } }), [{ id: "shot-1", from: 0, to: 2 }, { id: "shot-2", from: 2, to: 3.5 }, { id: "shot-3", from: 3.5, to: 6.5 }]);
  assert.deepEqual(sectionsOf({}), []);
});

test("templatePack: learned camera, acting, grade and sound in; what rests on an unreliable measure out", async () => {
  const { pack, dropped } = templatePack(await draft(), layers, ["reference.layouts", "reference.sound", "motion.entrances"], { id: "neon-kit" });
  assert.equal(pack.name, "neon-kit");
  assert.deepEqual(pack.motion.grammar, { base: "snappy", camera: { drift: "none", creep: 0 } }, "entrance overrides dropped, camera learned");
  assert.deepEqual(pack.motion.acting, { profile: "still" });
  assert.deepEqual(pack.grade, { cube: "grade-all.cube" });
  assert.equal(pack.layouts, undefined);
  assert.equal(pack.reference_stats.layout_mix, undefined);
  assert.equal(pack.reference_stats.sound, undefined);
  assert.deepEqual(pack.reference_stats.palette, ["#111111"], "a reliable measure stays");
  assert.deepEqual(pack.sound, { music: { bpm_range: [90, 110] } }, "only the trusted sound settings");
  assert.ok(dropped.includes("layouts (reference.layouts)"));
});

test("kitFiles: card, profile, targets with the unreliable list, template, traps and provenance", async () => {
  const script = { schema: "launchclip.script-layer.v1", videos: 2, rules: [], unreliable: [], notes: [], beats: [], moves: [], mode: [], ending: [], hook: [], ranges: Object.fromEntries(["duration_seconds", "words_per_second", "first_word_seconds"].map((key) => [key, { p10: 1, p50: 2, p90: 3, n: 2 }])) };
  const learned = { layers: { ...layers, script, motion: { ...layers.motion, schema: "m", rules: [], unreliable: ["acting.blink"], construction: { class: "drawn" }, per_video: [{ id: "a" }] } }, draft: { pack: await draft(), references: [{ name: "a.mp4", width: 1080, height: 1920, duration_seconds: 6, sha256: "abc" }] }, unreliable: ["acting.blink", "reference.sound"], notes: ["look: thin"] };
  const files = kitFiles(learned, { id: "neon-kit", format: "breakdown", layout: "motion-graphics", rights: "own", now: new Date("2026-12-07T00:00:00Z") });
  for (const name of ["PROVENANCE.md", "card.json", "fixes.md", "kit.json", "look.json", "template/style.json"]) assert.ok(files[name], name);
  assert.equal(files["kit.json"].layers.motion.status, "learned");
  assert.equal(files["kit.json"].layers.cast.status, "gap", "a layer not learned is a named gap");
  assert.equal(files["card.json"].id, "neon-kit");
  assert.equal(files["card.json"].aspect, "9:16");
  assert.deepEqual(files["look.json"].unreliable, ["acting.blink", "reference.sound"]);
  assert.equal(files["look.json"].motion.per_video, undefined, "per-video rows stay out of the kit");
  assert.equal(files["look.json"].construction.class, "drawn");
  assert.ok(GENERIC_TRAPS.every((trap) => files["fixes.md"].includes(trap)));
  assert.match(files["PROVENANCE.md"], /Measurements only/);
  assert.match(files["PROVENANCE.md"], /Rights: own/);
  assert.match(files["PROVENANCE.md"], /- reference\.sound/);
});

test("a kit is found by name: project, then your own, then community, then built-in; its card and style come together", async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "kit-home-"));
  const project = await mkdtemp(path.join(os.tmpdir(), "kit-project-"));
  const env = { ...process.env, LAUNCHCLIP_HOME: home };
  const saved = process.env.LAUNCHCLIP_HOME;
  process.env.LAUNCHCLIP_HOME = home;
  try {
    const kit = path.join(home, "formats", "neon-kit");
    await mkdir(path.join(kit, "template"), { recursive: true });
    const { pack } = templatePack(await draft(), layers, [], { id: "neon-kit" });
    await writeFile(path.join(kit, "template", "style.json"), JSON.stringify(pack));
    await writeFile(path.join(kit, "template", "grade-all.cube"), "LUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n");
    await writeFile(path.join(kit, "card.json"), JSON.stringify({ schema: "launchclip.format-card.v1", id: "neon-kit", title: "t", format: "breakdown", layout: "motion-graphics", aspect: "9:16", beats: [] }));

    const own = await resolveStyleV2("neon-kit", { projectDir: project, home });
    assert.equal(own.source, "home");
    assert.equal(own.pack.motion.grammar.camera.drift, "none");
    assert.equal(own.pack.grade.cube, path.join(kit, "template", "grade-all.cube"), "the kit's cube is read beside its pack");

    assert.equal(promptCard("A video (format card: neon-kit) About: tides", { env }).id, "neon-kit");
    assert.equal(promptCard("A video about tides", { env, style: "neon-kit" }).id, "neon-kit", "--style <kit> brings the kit's card");
    assert.equal(promptCard("A video about tides", { env, style: "neon-explainer" }), null, "a plain style pack has no card");
    const pinned = promptSettings("A video (format card: neon-kit) About: tides", { env });
    assert.equal(pinned.settings.style, "neon-kit", "naming the kit names its style");
    assert.equal(pinned.settings.aspect, "9:16");

    // A kit copied into the project wins over the person's own.
    const copied = path.join(project, ".launchclip", "styles", "neon-kit", "template");
    await mkdir(copied, { recursive: true });
    await writeFile(path.join(copied, "style.json"), JSON.stringify({ ...pack, description: "pinned by the project" }));
    const pinnedKit = await resolveStyleV2("neon-kit", { projectDir: project, home });
    assert.equal(pinnedKit.source, "project");
    assert.equal(pinnedKit.pack.description, "pinned by the project");
    // A built-in name still resolves when no kit has it.
    assert.equal((await resolveStyleV2("neon-explainer", { projectDir: project, home })).source, "builtin");
  } finally {
    if (saved === undefined) delete process.env.LAUNCHCLIP_HOME; else process.env.LAUNCHCLIP_HOME = saved;
    await rm(home, { recursive: true, force: true });
    await rm(project, { recursive: true, force: true });
  }
});
