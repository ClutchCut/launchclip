import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NARRATOR_VOICES, channelSeed, identityFile, identitySound, identityVoice, librarySeed, newProjectSeed } from "../src/project_identity.js";
import { withStateDirs } from "../src/state_dirs.js";
import { KOKORO_VOICES } from "@launchclip/core/characters/cues.mjs";
import { TONE_SOUND } from "@launchclip/core/sound/options.mjs";
import { themeTone } from "../src/theme_pick.js";

const seeds = Array.from({ length: 64 }, (_, i) => (0x1000 * (i + 1) * 2654435761 >>> 0).toString(16).padStart(8, "0"));

test("a new project seed is 8 hex characters", () => {
  assert.match(newProjectSeed(), /^[0-9a-f]{8}$/);
});

test("the narrator voice is a shortlisted Kokoro voice, stable for a seed and spread across seeds", () => {
  for (const voice of NARRATOR_VOICES) assert.ok(KOKORO_VOICES.includes(voice), voice);
  assert.equal(identityVoice("7f3a91c2"), identityVoice("7f3a91c2"));
  const used = new Set(seeds.map(identityVoice));
  assert.ok(used.size >= 5, `only ${[...used].join(", ")}`);
});

test("on a bare theme the project draws a palette and genre that fit the tone, and seeds the bed", () => {
  const pack = { name: "signal-ui", sound: { sfx_density: "high" } };
  const sound = identitySound("7f3a91c2", { pack });
  const fits = TONE_SOUND[themeTone("signal-ui")];
  assert.equal(sound.seed, "7f3a91c2");
  assert.ok(fits.palettes.includes(sound.palette));
  assert.ok(fits.genres.includes(sound.music.genre));
  const sounds = new Set(seeds.map((seed) => JSON.stringify(identitySound(seed, { pack }))));
  assert.ok(sounds.size > 4);
});

test("the theme, editing style and story keep what they set", () => {
  const pack = { name: "comic-print", sound: { palette: "cartoon" } };
  const layout = { edit: { sound: { music: ["house", "chiptune"] } } };
  const sound = identitySound("7f3a91c2", { pack, layout, sound: { seed: "mine" } });
  assert.deepEqual(sound, { seed: "mine" });
  const own = identitySound("7f3a91c2", { pack: { name: "x", sound: { seed: "s", music: { genre: "ambient" } } }, sound: { palette: "lofi" } });
  assert.deepEqual(own, { palette: "lofi" });
});

test("each library is a channel of its own, stable for its name", () => {
  assert.equal(librarySeed("7f3a91c2", { name: "cooking" }), librarySeed("7f3a91c2", { name: "cooking" }));
  assert.notEqual(librarySeed("7f3a91c2", { name: "cooking" }), librarySeed("7f3a91c2", { name: "travel" }));
  assert.notEqual(librarySeed("7f3a91c2", { name: "cooking" }), librarySeed("0badcafe", { name: "cooking" }));
  assert.match(librarySeed("7f3a91c2", { name: "cooking" }), /^[0-9a-f]{8}$/);
});

test("the user's seed lives in an embedding app's home, else LAUNCHCLIP_IDENTITY_FILE", () => {
  assert.equal(withStateDirs({ home: "/app", cache: "/cache" }, () => identityFile({ env: { LAUNCHCLIP_IDENTITY_FILE: "/x.json" } })), path.join("/app", "identity.json"));
  assert.equal(identityFile({ env: { LAUNCHCLIP_IDENTITY_FILE: "/x.json" } }), path.resolve("/x.json"));
});

test("the channel seed is drawn once, and parallel jobs all get the same one", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-identity-"));
  try {
    const file = path.join(dir, "nested", "identity.json");
    const seeds = await Promise.all(Array.from({ length: 8 }, () => channelSeed(file)));
    assert.equal(new Set(seeds).size, 1);
    assert.match(seeds[0], /^[0-9a-f]{8}$/);
    assert.equal(JSON.parse(await readFile(file, "utf8")).seed, seeds[0]);
    assert.equal(await channelSeed(file), seeds[0]);
    await writeFile(file, "{}");
    await assert.rejects(channelSeed(file), /must hold/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
