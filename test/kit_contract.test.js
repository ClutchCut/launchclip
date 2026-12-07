// The complete kit (docs/LEARNED_STYLES_RFC.md "The complete kit"): kit.json
// lists every layer as learned, a gap or unreliable, and a build stops on a
// gap the story uses unless --allow-gap names it; an older kit only warns.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { KIT_LAYERS, KIT_SCHEMA, kitGaps, kitManifest, LAYERS, stopOnGaps } from "../src/learn/index.js";
import { runMake } from "../src/make/index.js";
import { stopOnKitGaps } from "../src/style_gap.js";

const withCharacters = { scenes: [{ id: "s1", module: "cast-scene", params: { cast: [{ id: "maya" }] } }] };
const plain = { scenes: [{ id: "s1", module: "title" }] };

async function kit(dir, { manifest = true, layers = { script: {}, look: {}, motion: {}, sound: {} } } = {}) {
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "look.json"), JSON.stringify({ id: "drawn-kit" }));
  if (manifest) await writeFile(path.join(dir, "kit.json"), JSON.stringify(kitManifest(layers, { id: "drawn-kit" })));
  return dir;
}

test("kit.json: every layer with its file; a layer with no learner is a gap, not learned yet; a learner's data is learned", () => {
  assert.deepEqual(LAYERS, ["script", "look", "motion", "sound", "story", "shots", "cast", "sets", "sfx"]);
  const manifest = kitManifest({ script: {}, look: {}, motion: {}, sound: {}, cast: { data: { characters: [] } }, sets: { status: "unreliable", reason: "drawing measures unreliable at 360p" } }, { id: "k", now: new Date("2026-12-08T00:00:00Z") });
  assert.equal(manifest.schema, KIT_SCHEMA);
  assert.deepEqual(manifest.layers.script, { status: "learned", file: "card.json" });
  assert.deepEqual(manifest.layers.cast, { status: "learned", file: "cast/cast.json" });
  assert.deepEqual(manifest.layers.sets, { status: "unreliable", file: "sets.json", reason: "drawing measures unreliable at 360p" });
  for (const name of ["story", "shots", "sfx"]) assert.equal(manifest.layers[name].reason, KIT_LAYERS[name].learn ? KIT_LAYERS[name].missing : "not learned yet", name);
});

test("a kit missing a layer the story uses stops the build, naming the layer and the fix; --allow-gap passes", async (t) => {
  const dir = await kit(await mkdtemp(path.join(os.tmpdir(), "kit-gap-")));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await assert.rejects(stopOnGaps(dir, { story: withCharacters }), (error) => {
    assert.match(error.message, /cast: no character style learned.*; run launchclip style learn <set folder> --only cast --id drawn-kit, or pass --allow-gap cast/);
    return true;
  });
  // A story with no characters and no set does not need cast or sets.
  const { gaps } = await kitGaps(dir, { story: plain });
  assert.ok(!gaps.some((line) => /^(cast|sets):/.test(line)));
  assert.ok(gaps.some((line) => /^story:/.test(line)));
  await stopOnGaps(dir, { story: withCharacters, allow: ["story,shots", "cast", "sets", "sfx"] });
  await assert.rejects(stopOnGaps(dir, { allow: "casts" }), /--allow-gap casts: use script/);
});

test("an older kit with no kit.json warns that the later layers are gaps and builds on", async (t) => {
  const dir = await kit(await mkdtemp(path.join(os.tmpdir(), "kit-old-")), { manifest: false });
  t.after(() => rm(dir, { recursive: true, force: true }));
  const warned = [];
  await stopOnGaps(dir, { story: withCharacters, warn: (line) => warned.push(line) });
  assert.equal(warned.length, 1);
  assert.match(warned[0], /^warning: kit drawn-kit has no kit\.json .*story, shots, cast, sfx are gaps/);
});

test("finish and make stop on the gap: a storyboard naming the kit, and make --style before any model call", async (t) => {
  const home = await mkdtemp(path.join(os.tmpdir(), "kit-build-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const project = path.join(home, "project");
  await kit(path.join(project, ".launchclip", "styles", "drawn-kit"));
  await writeFile(path.join(project, "storyboard.json"), JSON.stringify({ style: "drawn-kit", ...withCharacters }));
  await assert.rejects(stopOnKitGaps(project), /cast: no character style learned/);
  await stopOnKitGaps(project, { allow: LAYERS });
  await kit(path.join(home, "formats", "drawn-kit"));
  await assert.rejects(runMake("A video about bridges", { style: "drawn-kit", cwd: home }, { env: { LAUNCHCLIP_HOME: home }, notice: () => {} }), /the kit drawn-kit has gaps[\s\S]*story: no story pattern learned/);
});
