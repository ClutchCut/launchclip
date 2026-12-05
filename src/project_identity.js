// A project's own voice and sound. Without it every project on a designed
// theme narrated in one Kokoro voice over one music bed and one SFX kit, so
// videos from different people sounded the same. A new project draws a seed
// once (kept in its make state); the seed picks a narrator voice from a
// shortlist and a sound palette and music genre that fit the tone, and seeds
// the bed's tempo, key and progression. Anything the theme, editing style,
// story or person sets wins.
import { createHash, randomInt } from "node:crypto";
import { toneFromText } from "@launchclip/core/style-seed.mjs";
import { MUSIC_GENRES, SOUND_PALETTES, TONE_SOUND } from "@launchclip/core/sound/options.mjs";
import { themeTone } from "./theme_pick.js";

// Kokoro voices that hold up as a narrator (clear, natural, not a novelty voice).
export const NARRATOR_VOICES = Object.freeze(["af_heart", "af_bella", "bf_emma", "af_kore", "af_sarah", "am_michael", "am_fenrir", "am_puck"]);

/** A fresh 8-hex project seed. */
export function newProjectSeed() {
  return randomInt(0, 0x100000000).toString(16).padStart(8, "0");
}

const choose = (list, seed, name) => list[createHash("sha256").update(`${seed}|${name}`).digest().readUInt32BE(0) % list.length];

/** The project's narrator voice (Kokoro ids). */
export function identityVoice(seed) {
  return choose(NARRATOR_VOICES, seed, "voice");
}

/**
 * The story's audio.sound with the project's sound filled in where nothing
 * else sets it. pack: the style pack; layout: the editing style (kit/layouts),
 * whose own music pool wins over a drawn genre.
 */
export function identitySound(seed, { sound = {}, pack = null, layout = null, text = "" } = {}) {
  const tone = toneFromText(text) ?? themeTone(pack?.name);
  const fits = TONE_SOUND[tone] ?? { palettes: SOUND_PALETTES, genres: MUSIC_GENRES };
  const out = { ...sound };
  if (out.seed == null && pack?.sound?.seed == null) out.seed = seed;
  if (out.palette == null && pack?.sound?.palette == null && layout?.edit?.sound?.palette == null) out.palette = choose(fits.palettes, seed, "palette");
  if (out.music?.genre == null && pack?.sound?.music?.genre == null && layout?.edit?.sound?.music == null) out.music = { ...(out.music ?? {}), genre: choose(fits.genres, seed, "genre") };
  return out;
}
