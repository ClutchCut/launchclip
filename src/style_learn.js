// launchclip style learn <folder> (docs/LEARNED_STYLES_RFC.md §4, §6, phase 7):
// measure a set of 5–20 videos of one style and write a kit to
// $LAUNCHCLIP_HOME/formats/<id>/, which a prompt then names like a format
// card: "(format card: <id>)" or --style <id>.
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { REFERENCE_RIGHTS } from "@launchclip/core/profiles.mjs";
import { REFERENCE_VIDEO } from "./cadence_measures.js";
import { editingStyles } from "./editing_style.js";
import { formatNames, formatsDir, RECIPES_DIR } from "./format_card.js";
import { gapMessage, KIT_FILE, kitFiles, learnStyle } from "./learn/index.js";
import { learnLook } from "./learn/look.js";

const ID = /^[a-z0-9][a-z0-9-]*$/;
const slug = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
const flag = (value) => (value === undefined || value === true ? null : String(value));
const readJson = async (file) => (existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : null);

/** The videos of a folder as a set; a video's word-timed transcript is <transcripts>/<name>.json and its checked breakdown <folder>/<name>.breakdown.json when there are. */
export async function folderSet(folder, { transcripts = null } = {}) {
  const dir = path.resolve(folder);
  if (!existsSync(dir)) throw new Error(`style learn needs a folder of videos; ${folder} does not exist`);
  const files = (await readdir(dir)).filter((name) => REFERENCE_VIDEO.test(name)).sort();
  if (!files.length) throw new Error(`${folder} has no videos (.mp4, .mov, .m4v, .webm, .mkv)`);
  const words = path.resolve(transcripts ?? dir);
  return {
    dir,
    videos: files.map((name) => {
      const stem = name.replace(/\.[^.]+$/, "");
      const transcript = path.join(words, `${stem}.json`);
      const breakdown = path.join(dir, `${stem}.breakdown.json`);
      return { id: stem, path: name, ...(existsSync(transcript) ? { transcript } : {}), ...(existsSync(breakdown) ? { breakdown } : {}) };
    })
  };
}

/**
 * launchclip style learn <folder> --rights own|licensed|public-statistics --format <id> --layout <id>
 *   [--id <id>] [--only <layer>] [--transcripts <dir>] [--calibration <report.json>] [--base <folder>] [--force]
 */
/** cast/cast-sheet.png: the learned cast in its style, posed and with its expressions, through `cast sheet`. */
export async function learnedCastSheet(folder) {
  const dir = path.resolve(folder); // castSheet resolves `out` against the storyboard's folder
  const { castSheet } = await import("./cast.js");
  const cast = JSON.parse(await readFile(path.join(dir, "cast.json"), "utf8"));
  const work = path.join(dir, ".sheet");
  await mkdir(work, { recursive: true });
  try {
    const story = { schema: "launchclip.story.v1", title: `Learned cast: ${cast.id}`, format: { width: 1080, height: 1920, fps: 30, duration: 4 }, cast: { style: cast.style, characters: cast.characters }, scenes: [] };
    await writeFile(path.join(work, "storyboard.json"), JSON.stringify(story));
    await castSheet(path.join(work, "storyboard.json"), { out: path.join(dir, "cast-sheet.png"), report: path.join(work, "cast-sheet.json"), ids: cast.characters.map((member) => member.id).join(",") });
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export async function styleLearnCommand(folder, flags = {}, env = process.env, adapters = {}) {
  if (!folder) throw new Error("usage: launchclip style learn <folder> --rights own|licensed|public-statistics --format <id> --layout <id> [--id <id>] [--only <layer>]");
  const id = flag(flags.id)?.toLowerCase() ?? slug(path.basename(path.resolve(folder)));
  if (!ID.test(id)) throw new Error(`--id ${id}: use letters, numbers and dashes`);
  if (existsSync(path.join(RECIPES_DIR, id))) throw new Error(`${id} is a starter card's id: choose another with --id`);
  const only = flag(flags.only);
  const kit = path.join(formatsDir(env), id);
  const rights = flag(flags.rights);
  if (!only) {
    if (!REFERENCE_RIGHTS.includes(rights)) throw new Error(`style learn needs --rights ${REFERENCE_RIGHTS.join(" | ")}: only videos you have the right to analyse are measured, and only their statistics are kept`);
    if (existsSync(kit) && !flags.force) throw new Error(`a kit ${id} exists in ${kit}: pass --force to learn it again, or --only <layer> to learn one layer again`);
  } else if (!existsSync(path.join(kit, "template", "style.json"))) throw new Error(`--only ${only} learns one layer of an existing kit; ${id} has none yet in ${kit}`);
  const previous = only ? { card: await readJson(path.join(kit, "card.json")), look: await readJson(path.join(kit, "look.json")), pack: await readJson(path.join(kit, "template", "style.json")), kit: await readJson(path.join(kit, KIT_FILE)), story: await readJson(path.join(kit, "story.json")) } : {};
  const format = flag(flags.format) ?? previous.card?.format ?? null, layout = flag(flags.layout) ?? previous.card?.layout ?? null;
  if (!only || only === "script") {
    if (!formatNames().some((entry) => entry.id === format)) throw new Error(`style learn needs --format <id> (the set's format): ${formatNames().map((entry) => entry.id).join(", ")}`);
    if (!editingStyles().some((entry) => entry.id === layout)) throw new Error(`style learn needs --layout <id> (the set's editing style): ${editingStyles().map((entry) => entry.id).join(", ")}`);
  }
  const set = await folderSet(folder, { transcripts: flag(flags.transcripts) });
  const calibrationFile = flag(flags.calibration);
  const calibration = calibrationFile ? JSON.parse(await readFile(path.resolve(calibrationFile), "utf8")) : null;
  // The grade starts from a base look: renders of the look the template would draw without it.
  const base = flag(flags.base) ? await learnLook(await folderSet(flag(flags.base)), { calibration: calibration ?? undefined }, adapters.look) : null;
  const staging = path.join(formatsDir(env), `.${id}-learning`);
  await rm(staging, { recursive: true, force: true });
  await mkdir(path.join(staging, "template"), { recursive: true });
  try {
    const learned = await learnStyle(set, { id, only, calibration, base, out: path.join(staging, "template"), rights, previous }, adapters);
    const files = kitFiles(learned, { id, format, layout, rights, previous });
    if (!only) await rm(kit, { recursive: true, force: true });
    await mkdir(path.join(kit, "template"), { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(kit, name)), { recursive: true });
      await writeFile(path.join(kit, name), typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`);
    }
    // The learned cast on one sheet, for review (cast sheet: Playwright's Chromium).
    if (files["cast/cast.json"]?.characters?.length) {
      try { files["cast/cast-sheet.png"] = "png"; await (adapters.castSheet ?? learnedCastSheet)(path.join(kit, "cast")); }
      catch (error) { delete files["cast/cast-sheet.png"]; learned.notes.push(`cast: no cast sheet (${String(error.message).split("\n")[0]})`); }
    }
    for (const cube of (await readdir(path.join(staging, "template"))).filter((name) => name.endsWith(".cube"))) {
      await writeFile(path.join(kit, "template", cube), await readFile(path.join(staging, "template", cube)));
      files[`template/${cube}`] = "cube";
    }
    return {
      stage: "style", action: "learn", status: set.videos.length < 5 ? "thin" : "learned", id, kit,
      videos: set.videos.length, layers: Object.keys(learned.layers), files: Object.keys(files).sort(),
      unreliable: learned.unreliable, notes: learned.notes,
      use: [`launchclip make "<prompt> (format card: ${id})"`, `launchclip make "<prompt>" --style ${id}`, `"style": "${id}" in a storyboard`, `launchclip style check <project> --against ${id}`],
      // Last, so it is what the person reads: a build with the kit stops on each of these (kit.json).
      gaps: Object.entries(files[KIT_FILE].layers).filter(([, entry]) => entry.status !== "learned").map(([name, entry]) => gapMessage(name, entry, id))
    };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
