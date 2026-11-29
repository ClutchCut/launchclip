// The storyboard of a planned video, for the studio's page that shows it
// before anything renders: the plan's fingerprint, a live preview built from
// it, and a short history so a change the agent made can be seen, accepted or
// undone. A change is noticed, not announced: each read compares the plan
// with the one seen last, keeps a copy of both, and names the scenes that
// differ. Undo puts the copy back; nothing is re-planned.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { writeFileAtomic } from "../atomic_write.js";
import { PREVIEW_DIR, buildPreview } from "../preview.js";

export const STORYBOARD_REVIEW_SCHEMA = "launchclip.storyboard-review.v1";
const MANIFEST = "PLAYER-MANIFEST.json";
const AUTHORED = "storyboard.json";
const HISTORY = ".launchclip/storyboard-history";
const REVIEW = `${HISTORY}/review.json`;
const KEPT = 12;

const sha = (text) => createHash("sha256").update(text).digest("hex");
const readJson = (file) => readFile(file, "utf8").then((text) => JSON.parse(text));

/** The files that are the plan: what a copy keeps and an undo puts back. */
async function planFiles(project) {
  const manifest = await readJson(path.join(project, MANIFEST));
  const listed = (manifest.files ?? []).map((file) => file.path).filter((file) => typeof file === "string" && file.endsWith(".json"));
  return { manifest, files: [...new Set([MANIFEST, AUTHORED, manifest.story, ...listed])].filter((file) => !path.isAbsolute(file) && !file.split(/[\\/]/).includes("..") && existsSync(path.join(project, file))) };
}

async function readReview(project) {
  const review = await readJson(path.join(project, REVIEW)).catch(() => null);
  return review?.schema === STORYBOARD_REVIEW_SCHEMA && Array.isArray(review.changes) ? review : { schema: STORYBOARD_REVIEW_SCHEMA, seen: null, changes: [] };
}
const writeReview = (project, review) => writeFileAtomic(path.join(project, REVIEW), `${JSON.stringify(review, null, 2)}\n`);

/** The ids of the scenes that are not the same in two resolved stories (added, removed or altered). */
export function changedScenes(before, after) {
  const was = new Map((before?.scenes ?? []).map((scene) => [scene.id, JSON.stringify(scene)]));
  const now = new Map((after?.scenes ?? []).map((scene) => [scene.id, JSON.stringify(scene)]));
  return [...new Set([...was.keys(), ...now.keys()])].filter((id) => was.get(id) !== now.get(id));
}

/**
 * Where a project's storyboard stands. Keeps a copy of the plan, and records a change when the plan is not the one seen last.
 * → {planned: false} | {planned: true, sha, duration, changes: [{id, at, scenes, status: "new" | "accepted" | "undone"}]}
 */
export async function storyboardState(project, { now = new Date() } = {}) {
  if (!existsSync(path.join(project, MANIFEST))) return { planned: false };
  const { manifest, files } = await planFiles(project);
  const storyText = await readFile(path.join(project, manifest.story), "utf8");
  const current = sha(storyText);
  const copy = path.join(project, HISTORY, current);
  if (!existsSync(copy)) {
    for (const file of files) { await mkdir(path.dirname(path.join(copy, file)), { recursive: true }); await cp(path.join(project, file), path.join(copy, file)); }
  }
  const review = await readReview(project);
  if (review.seen !== current) {
    if (review.seen) {
      const before = await readJson(path.join(project, HISTORY, review.seen, manifest.story)).catch(() => null);
      const n = Math.max(0, ...review.changes.map((change) => Number(/^c(\d+)$/.exec(change.id)?.[1] ?? 0))) + 1;
      review.changes.push({ id: `c${n}`, at: now.toISOString(), from: review.seen, to: current, scenes: changedScenes(before, JSON.parse(storyText)), status: "new" });
    }
    review.seen = current;
    // Old copies go, except the ones a change still points at.
    const wanted = new Set([current, ...review.changes.slice(-KEPT).flatMap((change) => [change.from, change.to])]);
    review.changes = review.changes.slice(-KEPT);
    await writeReview(project, review);
    for (const entry of await readdir(path.join(project, HISTORY), { withFileTypes: true })) if (entry.isDirectory() && !wanted.has(entry.name)) await rm(path.join(project, HISTORY, entry.name), { recursive: true, force: true });
  }
  const words = await readJson(path.join(project, "NARRATION.json")).then((narration) => (narration.words ?? []).map(({ text, start, end }) => ({ text, start, end })), () => []);
  // What lies under and over every scene: the recording the video is cut from, and its captions.
  const resolved = JSON.parse(storyText);
  const layers = { base: typeof resolved.base?.src === "string" ? resolved.base.src : null, captions: (resolved.overlays ?? []).filter((overlay) => overlay.type === "captions").map(({ style, position }) => ({ style: style ?? null, position: position ?? null })) };
  return { planned: true, sha: current, duration: Number(manifest.format?.duration) || null, words, layers, changes: review.changes.map(({ id, at, scenes, status }) => ({ id, at, scenes, status })) };
}

const findChange = (review, id) => {
  const change = review.changes.find((entry) => entry.id === id);
  if (!change) throw new Error(`no change ${id}`);
  return change;
};

/** "Looks right": the change stays, and stops asking. → the change */
export async function acceptChange(project, id) {
  const review = await readReview(project);
  const change = findChange(review, id);
  if (change.status === "new") change.status = "accepted";
  await writeReview(project, review);
  return change;
}

/**
 * Undo a change: the plan goes back to the copy kept from before it. Changes made after it are built on it, so they go too.
 * → {undone: [ids], sha}
 */
export async function undoChange(project, id) {
  const review = await readReview(project);
  const change = findChange(review, id);
  if (change.status === "undone") throw new Error(`change ${id} is already undone`);
  const copy = path.join(project, HISTORY, change.from);
  if (!existsSync(path.join(copy, MANIFEST))) throw new Error(`the plan from before change ${id} is no longer kept`);
  const { files } = await planFiles(copy);
  for (const file of files) { await mkdir(path.dirname(path.join(project, file)), { recursive: true }); await cp(path.join(copy, file), path.join(project, file)); }
  const undone = review.changes.slice(review.changes.indexOf(change)).filter((entry) => entry.status !== "undone");
  for (const entry of undone) entry.status = "undone";
  review.seen = change.from;
  await writeReview(project, review);
  return { undone: undone.map((entry) => entry.id), sha: change.from };
}

/** The planned video's resolved story, or null when the video is not planned (or its plan cannot be read). */
export async function plannedStory(project) {
  const manifest = await readJson(path.join(project, MANIFEST)).catch(() => null);
  if (!manifest || typeof manifest.story !== "string" || path.isAbsolute(manifest.story) || manifest.story.split(/[\\/]/).includes("..")) return null;
  return readJson(path.join(project, manifest.story)).catch(() => null);
}

const building = new Map();
/** The preview folder of the plan as it is now, built when the plan changed. One build at a time for a project. → the folder */
export async function storyboardPreview(project, wanted, adapters = {}) {
  const dir = path.join(project, PREVIEW_DIR);
  const built = await readJson(path.join(dir, "preview.json")).catch(() => null);
  if (built?.story_sha256 === wanted && existsSync(path.join(dir, "index.html"))) return dir;
  if (!building.has(project)) building.set(project, (adapters.buildPreview ?? buildPreview)(project, { poster: false }).finally(() => building.delete(project)));
  await building.get(project);
  return dir;
}
