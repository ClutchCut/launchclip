// The Formats tab's example videos (kit/recipes/examples.json): they live as
// files on a GitHub release, not in git or the npm package. The studio takes
// one the first time its card asks for it and keeps it under
// <LAUNCHCLIP_HOME>/examples/<release>/. A video rendered into the recipe's
// own folder (example.mp4, ignored by git) wins, so an author sees a new
// render before it is published. Without a network a card plays its live
// preview instead.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PACKAGE_ROOT } from "../runtime_paths.js";

export const RECIPES_DIR = path.join(PACKAGE_ROOT, "kit", "recipes");
const MANIFEST = path.join(RECIPES_DIR, "examples.json");
const ID = /^[a-z0-9][a-z0-9-]*$/;

export function readExamples(file = MANIFEST) {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return { videos: {} }; }
}

export const examplesDir = (release, env = process.env) => path.join(path.resolve(env.LAUNCHCLIP_HOME ?? path.join(os.homedir(), ".launchclip")), "examples", release);

/** Whether a recipe has an example video at all (local render or published). */
export function hasExample(id, { manifest = readExamples() } = {}) {
  return ID.test(id) && (existsSync(path.join(RECIPES_DIR, id, "example.mp4")) || Boolean(manifest.videos?.[id]));
}

const pending = new Map();

/**
 * The example video's path on disk, fetching it once if it is not here yet;
 * null when there is none or it cannot be had. A download is checked against
 * the manifest's sha256 and size before it is kept.
 */
export async function exampleVideo(id, { env = process.env, manifest = readExamples(), fetchImpl = globalThis.fetch } = {}) {
  if (!ID.test(id)) return null;
  const local = path.join(RECIPES_DIR, id, "example.mp4");
  if (existsSync(local)) return local;
  const entry = manifest.videos?.[id];
  if (!entry || !manifest.release || !manifest.base) return null;
  const target = path.join(examplesDir(manifest.release, env), entry.file);
  const have = await stat(target).catch(() => null);
  if (have?.size === entry.bytes) return target;
  if (!pending.has(target)) {
    const job = (async () => {
      const response = await fetchImpl(new URL(entry.file, manifest.base));
      if (!response.ok) throw new Error(`example ${id}: HTTP ${response.status}`);
      const body = Buffer.from(await response.arrayBuffer());
      const sha = createHash("sha256").update(body).digest("hex");
      if (body.length !== entry.bytes || sha !== entry.sha256) throw new Error(`example ${id}: the download does not match examples.json`);
      await mkdir(path.dirname(target), { recursive: true });
      const part = `${target}.${process.pid}.part`;
      await writeFile(part, body);
      await rename(part, target);
      return target;
    })().catch(async (error) => {
      await rm(`${target}.${process.pid}.part`, { force: true });
      process.stderr.write(`studio: ${error.message}; the card plays its live preview\n`);
      return null;
    }).finally(() => pending.delete(target));
    pending.set(target, job);
  }
  return pending.get(target);
}
