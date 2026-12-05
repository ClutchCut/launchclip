import test from "node:test";
import assert from "node:assert/strict";
import { NARRATOR_VOICES, identitySound, identityVoice, newProjectSeed } from "../src/project_identity.js";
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
