// Motion strips for the headless critic (src/make/critic.js).
//
// The critic's sheets are stills, seconds apart, so it cannot tell whether an
// entrance lands or a transition is a blur of nothing. A strip is eight
// consecutive moments of the render in one row: the opening two seconds, and
// the busiest few transitions. One low-detail image each.
import { execFile } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

export const MOTION_STRIP_DIR = "qa/motion-strips";
export const STRIP_FRAMES = 8;
export const OPENING_SECONDS = 2;
export const TRANSITION_SECONDS = 0.8;
export const MAX_TRANSITION_STRIPS = 3;

const round = (value) => Math.round(value * 1000) / 1000;

/** The moments worth a strip in a resolved story → [{id, scenes, from, seconds, what}], in time order. */
export function motionMoments(story) {
  const scenes = (story?.scenes ?? []).filter((scene) => (scene.track ?? 0) === 0 && Number.isFinite(Number(scene.start)) && Number(scene.end) > Number(scene.start)).sort((a, b) => a.start - b.start);
  if (!scenes.length) return [];
  const end = Number(scenes.at(-1).end);
  const opening = { id: "opening", scenes: [scenes[0].id], from: round(Number(scenes[0].start)), seconds: round(Math.min(OPENING_SECONDS, end - Number(scenes[0].start))), what: "the opening" };
  // The most is going on where a scene arrives by a transition and leaves again soon; a hard cut has no movement to judge.
  const arrivals = scenes.slice(1).map((scene, index) => ({ scene, before: scenes[index], transition: scene.in?.type ?? "cut" }))
    .filter(({ scene, transition }) => transition !== "cut" && Number(scene.start) >= opening.from + opening.seconds)
    .sort((a, b) => (a.scene.end - a.scene.start) - (b.scene.end - b.scene.start) || a.scene.start - b.scene.start)
    .slice(0, MAX_TRANSITION_STRIPS)
    .sort((a, b) => a.scene.start - b.scene.start);
  return [opening, ...arrivals.map(({ scene, before, transition }) => {
    // A little of the scene before, then the arrival.
    const from = round(Math.max(0, Number(scene.start) - TRANSITION_SECONDS / 4));
    return { id: `into-${scene.id}`, scenes: [before.id, scene.id], from, seconds: round(Math.min(TRANSITION_SECONDS, end - from)), what: `${before.id} to ${scene.id} (${transition})` };
  })];
}

const ffmpeg = (args) => promisify(execFile)("ffmpeg", args, { maxBuffer: 1 << 24 });

/** Draw a render's strips → [{id, file (project-relative), from, to, step, scenes, what}]; a strip that cannot be cut is left out. */
export async function motionStrips({ project, video, story, run = ffmpeg }) {
  const dir = path.join(project, MOTION_STRIP_DIR);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const strips = [];
  for (const [index, moment] of motionMoments(story).entries()) {
    const file = path.join(MOTION_STRIP_DIR, `${String(index + 1).padStart(2, "0")}.jpg`);
    try {
      await run(["-v", "error", "-nostdin", "-y", "-ss", String(moment.from), "-t", String(moment.seconds), "-i", video, "-vf", `fps=${round(STRIP_FRAMES / moment.seconds)},scale=-2:480,tile=${STRIP_FRAMES}x1`, "-frames:v", "1", "-q:v", "4", path.join(project, file)]);
      strips.push({ id: moment.id, file, from: moment.from, to: round(moment.from + moment.seconds), step: round(moment.seconds / STRIP_FRAMES), scenes: moment.scenes, what: moment.what });
    } catch { /* a strip is a bonus: the sheets are the evidence */ }
  }
  return strips;
}
