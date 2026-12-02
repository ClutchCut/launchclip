// How long a video took, stage by stage: start (the prompt) → storyboard (the
// plan is playable) → approve (the person said render it) → video (the render).
// Each stage keeps the first time it was reached; a new start begins a new run.
// The studio shows "storyboard in 1m 52s" from it.
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { writeFileAtomic } from "./atomic_write.js";

export const TIMINGS_FILE = ".launchclip/timings.json";
export const TIMING_STAGES = Object.freeze(["start", "storyboard", "approve", "video"]);

/** → {schema, start, storyboard, approve, video} (ISO times or null) and seconds from start to each later stage. */
export async function readTimings(project) {
  const saved = await readFile(path.join(project, TIMINGS_FILE), "utf8").then(JSON.parse, () => ({}));
  const at = Object.fromEntries(TIMING_STAGES.map((stage) => [stage, typeof saved[stage] === "string" ? saved[stage] : null]));
  const from = at.start ? Date.parse(at.start) : NaN;
  const seconds = Object.fromEntries(TIMING_STAGES.slice(1).filter((stage) => at[stage] && Number.isFinite(from)).map((stage) => [stage, Math.round((Date.parse(at[stage]) - from) / 100) / 10]));
  return { schema: "launchclip.timings.v1", ...at, seconds };
}

/** Record a stage. start clears the later stages; any other stage keeps its first time. → the timings */
export async function markStage(project, stage, { now = new Date() } = {}) {
  if (!TIMING_STAGES.includes(stage)) throw new Error(`unknown stage "${stage}" (${TIMING_STAGES.join(", ")})`);
  const { schema, seconds: _seconds, ...at } = await readTimings(project);
  if (stage === "start") for (const later of TIMING_STAGES) at[later] = null;
  at[stage] ??= now.toISOString();
  await mkdir(path.join(project, path.dirname(TIMINGS_FILE)), { recursive: true });
  await writeFileAtomic(path.join(project, TIMINGS_FILE), `${JSON.stringify({ schema, ...at }, null, 2)}\n`);
  return readTimings(project);
}

/** 112.4 → "1m 52s" */
export const spoken = (seconds) => { const s = Math.round(seconds); return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`; };

/** One line: "storyboard in 1m 52s · approved after 3m 10s · video in 6m 2s", or "" when nothing was timed. */
export function formatTimings(timings) {
  const { storyboard, approve, video } = timings.seconds ?? {};
  return [storyboard != null && `storyboard in ${spoken(storyboard)}`, approve != null && `approved after ${spoken(approve)}`, video != null && `video in ${spoken(video)}`].filter(Boolean).join(" · ");
}
