// A channel's own voice and sound. Without it every project on a designed
// theme narrated in one Kokoro voice over one music bed and one SFX kit, so
// videos from different people sounded the same. The seed belongs to the
// channel: the user's ($LAUNCHCLIP_HOME/identity.json, drawn once), or inside
// a library that seed joined with the library's name, so each library is a
// channel of its own and nothing is written into it. A new project copies the
// seed into its make state, so its videos match each other and differ from
// everyone else's. The seed picks a narrator voice from a shortlist and a sound palette
// and music genre that fit the tone, and seeds the bed's tempo, key and
// progression. Anything the theme, editing style, story or person sets wins.
import { createHash, randomInt } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pinnedHome } from "./state_dirs.js";
import { toneFromText } from "@launchclip/core/style-seed.mjs";
import { MUSIC_GENRES, SOUND_PALETTES, TONE_SOUND } from "@launchclip/core/sound/options.mjs";
import { themeTone } from "./theme_pick.js";

// Kokoro voices that hold up as a narrator (clear, natural, not a novelty voice).
export const NARRATOR_VOICES = Object.freeze(["af_heart", "af_bella", "bf_emma", "af_kore", "af_sarah", "am_michael", "am_fenrir", "am_puck"]);

/** A fresh 8-hex project seed. */
export function newProjectSeed() {
  return randomInt(0, 0x100000000).toString(16).padStart(8, "0");
}

export const IDENTITY_SCHEMA = "launchclip.identity.v1";

/** Where the user's seed lives: an embedding app's home, else LAUNCHCLIP_IDENTITY_FILE, else $LAUNCHCLIP_HOME/identity.json. */
export function identityFile({ env = process.env } = {}) {
  const pinned = pinnedHome("identity.json");
  if (pinned) return pinned;
  const narrow = env.LAUNCHCLIP_IDENTITY_FILE ?? process.env.LAUNCHCLIP_IDENTITY_FILE;
  if (narrow) return path.resolve(narrow);
  return path.join(path.resolve(env.LAUNCHCLIP_HOME ?? path.join(os.homedir(), ".launchclip")), "identity.json");
}

/** The channel's seed, drawn and saved the first time. Parallel jobs agree: only the first write lands. */
export async function channelSeed(file) {
  const read = async () => {
    try { const seed = JSON.parse(await readFile(file, "utf8")).seed; return /^[0-9a-f]{8}$/.test(seed) ? seed : null; } catch { return null; }
  };
  const found = await read();
  if (found) return found;
  await mkdir(path.dirname(file), { recursive: true });
  try { await writeFile(file, `${JSON.stringify({ schema: IDENTITY_SCHEMA, seed: newProjectSeed() }, null, 2)}\n`, { flag: "wx" }); }
  catch (error) { if (error.code !== "EEXIST") throw error; }
  // Another job may be mid-write: give it a moment before calling the file broken.
  let seed = await read();
  for (let i = 0; !seed && i < 20; i += 1) { await new Promise((resolve) => setTimeout(resolve, 25)); seed = await read(); }
  if (!seed) throw new Error(`${file} must hold {"seed": "<8 hex characters>"}`);
  return seed;
}

/** A library's seed: the user's joined with the library's name (a renamed library sounds new). */
export function librarySeed(userSeed, library) {
  return createHash("sha256").update(`${userSeed}|library|${library.name}`).digest("hex").slice(0, 8);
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
