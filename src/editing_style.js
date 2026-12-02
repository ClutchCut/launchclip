// Editing styles (docs/FORMATS_CATALOGUE_RFC.md §4.2): read kit/layouts/<id>.json
// and apply its edit spec to a story (kit/core/edit-spec.mjs). A project may
// carry its own at .launchclip/layouts/<id>.json, which wins.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { applyEditingStyle } from "@launchclip/core/edit-spec.mjs";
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
