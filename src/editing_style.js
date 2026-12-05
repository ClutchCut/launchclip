// Editing styles (docs/FORMATS_CATALOGUE_RFC.md §4.2): read kit/layouts/<id>.json
// and apply its edit spec to a story (kit/core/edit-spec.mjs). A project may
// carry its own at .launchclip/layouts/<id>.json, which wins.
//
// A prompt that names an editing style by title or alias ("motion graphics",
// "faceless animation", "greenscreen") pins it; otherwise the rules of RFC §6
// step 4 choose from what the person has. make records it as story.editing_style.
//
//   editingStyles()                                → [layout] (the built-in ones, sync)
//   namedEditingStyle(prompt)                      → layout | null (longest title or alias in the prompt)
//   chooseEditingStyle(prompt, {lane, animation})  → {layout, pinned, reason, warning?}
//   editingStyleProfile(layout, story)             → profile id | null
import { readdirSync, readFileSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { applyEditingStyle, chooseLook, isLongFormStory } from "@launchclip/core/edit-spec.mjs";
import { aspectOf, selectProfile } from "@launchclip/core/profiles.mjs";
import { shippedProfiles } from "./profile_store.js";
import { PACKAGE_ROOT } from "./runtime_paths.js";

export const LAYOUTS_DIR = path.join(PACKAGE_ROOT, "kit", "layouts");
const ID = /^[a-z0-9][a-z0-9-]*$/;

/** The editing style's file, or null when there is none by that id. */
export async function loadEditingStyle(id, { projectDir = null } = {}) {
  if (typeof id !== "string" || !ID.test(id)) return null;
  for (const dir of [projectDir && path.join(projectDir, ".launchclip", "layouts"), LAYOUTS_DIR].filter(Boolean)) {
    try { return JSON.parse(await readFile(path.join(dir, `${id}.json`), "utf8")); } catch { /* next */ }
  }
  return null;
}

/** {story, applied, style}: the story with its editing style merged in. An unknown id is an error, never a silent default. */
export async function applyProjectEditingStyle(story, { projectDir = null } = {}) {
  const id = story?.editing_style;
  if (id === undefined || id === null) return { story, applied: [], style: null };
  const style = await loadEditingStyle(id, { projectDir });
  if (!style) throw new Error(`storyboard.json names editing_style "${id}", which is not in kit/layouts. Run: launchclip layouts`);
  return { ...applyEditingStyle(story, style), style };
}

/** Every built-in editing style, by id. */
export async function listEditingStyles() {
  const names = (await readdir(LAYOUTS_DIR).catch(() => [])).filter((name) => name.endsWith(".json")).sort();
  return (await Promise.all(names.map((name) => loadEditingStyle(name.slice(0, -5))))).filter(Boolean);
}

/** The looks the last `count` videos beside this project used (sibling folders' storyboard.json meta.look, newest first), as chooseLook's recent. */
export async function recentLooks(projectDir, count = 3) {
  const own = path.resolve(projectDir);
  const parent = path.dirname(own);
  const dirs = (await readdir(parent, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isDirectory() && path.join(parent, entry.name) !== own);
  const looks = (await Promise.all(dirs.map(async (entry) => {
    const file = path.join(parent, entry.name, "storyboard.json");
    try { return { at: (await stat(file)).mtimeMs, look: JSON.parse(await readFile(file, "utf8")).meta?.look ?? {} }; } catch { return null; }
  }))).filter(Boolean).sort((a, b) => b.at - a.at).slice(0, count).map((entry) => entry.look);
  const names = (key) => looks.map((look) => look[key]).filter(Boolean);
  return { background: names("background"), treatment: names("treatment"), music: names("music") };
}

/** story.meta.look for a new video of this editing style: {background?, treatment?, music?} names, skipping the recent ones. */
export function lookNames(layout, story, recent) {
  const look = chooseLook(layout, story, recent);
  const background = story.background?.kind ?? look.background;
  const music = story.audio?.sound?.music?.genre ?? look.music;
  return { ...(background ? { background } : {}), ...(look.treatment ? { treatment: look.treatment.name } : {}), ...(music ? { music } : {}) };
}

let cache = null;

/** The built-in editing styles, read once (prompt resolution runs inside make's sync stages). */
export function editingStyles() {
  cache ??= readdirSync(LAYOUTS_DIR).filter((file) => file.endsWith(".json")).sort().map((file) => JSON.parse(readFileSync(path.join(LAYOUTS_DIR, file), "utf8")));
  return cache;
}

const words = (text) => ` ${String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/** The editing style the prompt names (its title or an alias, as whole words); the longest name wins. */
export function namedEditingStyle(prompt, layouts = editingStyles()) {
  const text = words(prompt);
  let best = null;
  for (const layout of layouts) {
    for (const name of [layout.title, layout.id, ...(layout.aliases ?? [])]) {
      const needle = words(name);
      if (needle.trim() && text.includes(needle) && (!best || needle.length > best.length)) best = { layout, length: needle.length, name: name };
    }
  }
  return best ? { ...best.layout, matched: best.name } : null;
}

// Layouts say "footage" where routing says "footage-led".
const laneOf = (lane) => (lane === "footage-led" ? "footage" : lane);

/**
 * The editing style for a routed video. A ready style named in the prompt is
 * pinned when the video's lane can carry it; a planned one, or one that needs
 * footage the video does not have, is reported and the default is used.
 * Defaults (RFC §6 step 4): a recording → talking head edit; a character
 * story → animated explainer; nothing to film → motion graphics. `reference`:
 * the editing style of the video this one is built on (make --reference).
 * `style`: the chosen style pack (make --style); one that shares its name with
 * an editing style brings that whole format, not only its look.
 */
export function chooseEditingStyle(prompt, { lane, animation = false, reference = null, style = null } = {}, layouts = editingStyles()) {
  const byId = (id) => layouts.find((layout) => layout.id === id) ?? null;
  const fallback = lane === "footage-led" ? "talking-head-edit" : animation ? "animated-explainer" : "motion-graphics";
  const named = namedEditingStyle(prompt, layouts);
  let warning;
  if (named) {
    if (named.status !== "ready") warning = `editing style ${named.title} ("${named.matched}") is not built yet; using ${byId(fallback)?.title}`;
    else if (lane && !named.lanes.includes(laneOf(lane))) warning = `editing style ${named.title} ("${named.matched}") needs ${named.lanes.join(" or ")}, and this video is ${lane}; using ${byId(fallback)?.title}`;
    else return { layout: named, pinned: true, reason: `named in the prompt ("${named.matched}")` };
  }
  const chosen = byId(style);
  if (chosen?.style === style && chosen?.status === "ready" && (!lane || chosen.lanes.includes(laneOf(lane)))) return { layout: chosen, pinned: true, reason: `the ${chosen.title} style was chosen` };
  // The style of the video this one is built on, when this one can carry it.
  const like = byId(reference);
  if (!named && like?.status === "ready" && (!lane || like.lanes.includes(laneOf(lane)))) return { layout: like, pinned: false, reason: "the reference's editing style" };
  if (!named && like && like.id !== fallback) warning = `the reference is a ${like.title}, which ${like.status === "ready" ? `needs ${like.lanes.join(" or ")}` : "is not built yet"}; using ${byId(fallback)?.title}`;
  return { layout: byId(fallback), pinned: false, reason: lane === "footage-led" ? "a recording to cut" : animation ? "a character story" : "nothing to film", ...(warning ? { warning } : {}) };
}

/** Of the style's own cadence profiles, the one that fits the story's lane, aspect and length. */
export function editingStyleProfile(layout, story) {
  // The styles' own profiles are short-form; a long video takes the long-form one.
  if (isLongFormStory(story)) return null;
  const own = shippedProfiles().filter((profile) => layout?.profiles?.includes(profile.id));
  return selectProfile(own, { lane: story.lane, aspect: aspectOf(story.format), duration: Number(story.format?.duration) }).profile?.id ?? null;
}
