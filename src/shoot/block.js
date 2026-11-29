// A shoot block is one folder (docs/guide/shoot-block.md): shoot-plan.json,
// the footage and takes of the sitting, and a project per video under videos/.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PLAN_FILE, checkPlan } from "./plan.js";

export const SHEET_FILE = "SHOT-LIST.md";
/** What the shot list was written as before it was called that. */
export const OLD_SHEET_FILE = "SHOOT-SHEET.md";
export const VIDEOS_DIR = "videos";

// A block is a folder with a plan, or with the ideas a plan will be written from.
export const isBlock = (dir) => existsSync(path.join(dir, PLAN_FILE)) || existsSync(path.join(dir, "ideas.json"));

/** The block's checked plan. Throws naming the file when it is missing, not JSON, or cannot be filmed. */
export async function readPlan(block) {
  const file = path.join(block, PLAN_FILE);
  let raw;
  try { raw = await readFile(file, "utf8"); } catch { throw new Error(`${block} is not a shoot block: it has no ${PLAN_FILE}`); }
  let json;
  try { json = JSON.parse(raw); } catch (error) { throw new Error(`${file} is not JSON (${error.message})`); }
  return checkPlan(json, { file });
}
