// Editing styles (kit/layouts/*.json, docs/FORMATS_CATALOGUE_RFC.md §4, §6):
// what is on screen. A prompt that names one by title or alias ("motion
// graphics", "faceless animation", "greenscreen") pins it; otherwise the
// rules of RFC §6 step 4 choose from what the person has. The story records
// it as story.editing_style; the style's `edit` block is merged from there.
//
//   editingStyles()                         → [layout]
//   namedEditingStyle(prompt)               → layout | null (longest title or alias in the prompt)
//   chooseEditingStyle(prompt, {lane, animation}) → {layout, pinned, reason, warning?}
//   editingStyleProfile(layout, story)      → profile id | null (the style's profile that fits the story)
import { readdirSync, readFileSync } from "node:fs";
import { aspectOf, selectProfile } from "@launchclip/core/profiles.mjs";
import { shippedProfiles } from "./profile_store.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const LAYOUTS_DIR = fileURLToPath(new URL("../kit/layouts/", import.meta.url));

let cache = null;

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
 * story → animated explainer; nothing to film → motion graphics.
 */
export function chooseEditingStyle(prompt, { lane, animation = false } = {}, layouts = editingStyles()) {
  const byId = (id) => layouts.find((layout) => layout.id === id) ?? null;
  const fallback = lane === "footage-led" ? "talking-head-edit" : animation ? "animated-explainer" : "motion-graphics";
  const named = namedEditingStyle(prompt, layouts);
  let warning;
  if (named) {
    if (named.status !== "ready") warning = `editing style ${named.title} ("${named.matched}") is not built yet; using ${byId(fallback)?.title}`;
    else if (lane && !named.lanes.includes(laneOf(lane))) warning = `editing style ${named.title} ("${named.matched}") needs ${named.lanes.join(" or ")}, and this video is ${lane}; using ${byId(fallback)?.title}`;
    else return { layout: named, pinned: true, reason: `named in the prompt ("${named.matched}")` };
  }
  return { layout: byId(fallback), pinned: false, reason: lane === "footage-led" ? "a recording to cut" : animation ? "a character story" : "nothing to film", ...(warning ? { warning } : {}) };
}

/** Of the style's own cadence profiles, the one that fits the story's lane, aspect and length. */
export function editingStyleProfile(layout, story) {
  const own = shippedProfiles().filter((profile) => layout?.profiles?.includes(profile.id));
  return selectProfile(own, { lane: story.lane, aspect: aspectOf(story.format), duration: Number(story.format?.duration) }).profile?.id ?? null;
}
