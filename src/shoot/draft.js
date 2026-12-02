// A filmed video, planned before it is filmed (docs/guide/shoot-block.md).
// draftVideo() lays out the project an agent writes storyboard.json in:
// NARRATION.json holds the script's words at the plan's pace (estimated, not
// heard), and assets/recording.mp4 is a stand-in for the presenter, the
// person's own presenter clip or the drawn one, as long as the script. The
// storyboard then plays live on the studio's storyboard page with nothing
// rendered. retimeVideo() is the other end: once the real take is cut and
// NARRATION.json holds the words as said, every time in storyboard.json is
// moved onto them, so the scenes and the notes on them carry over.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { writeFileAtomic } from "../atomic_write.js";
import { composeScreenCamera } from "../screen_camera.js";
import { PACKAGE_ROOT } from "../runtime_paths.js";
import { presenterFile } from "../studio/catalogue.js";
import { VIDEOS_DIR, readPlan } from "./block.js";
import { ESTIMATE, spokenWords } from "./plan.js";

export const DRAFT_SCHEMA = "launchclip.shoot-draft.v1";
export const DRAFT_FILE = "shoot/draft.json";
// The drawn presenter the gallery shows over-footage modules on.
export const STAND_IN = path.join(PACKAGE_ROOT, "examples", "story", "footage", "assets", "recording.mp4");
// A screen-camera video's stand-in screen: a short recorded product flow, looped, under the presenter's bubble.
export const SCREEN_STAND_IN = path.join(PACKAGE_ROOT, "examples", "story", "demo-autopilot-16x9", "assets", "demo", "create-project.mp4");
// A breath after each sentence, a little lead-in, and a tail so the last word is not cut.
const SENTENCE_PAUSE = 0.35, LEAD = 0.3, TAIL = 0.5;
const round = (seconds) => Math.round(seconds * 100) / 100;

/** The script's words as they would be said at the plan's pace: [{text, start, end}]. A word's length follows its letters. */
export function estimateWords(script) {
  const tokens = String(script ?? "").split(/\s+/).filter((token) => spokenWords(token).length);
  const letters = tokens.reduce((sum, token) => sum + spokenWords(token).join("").length, 0) || 1;
  const spoken = tokens.length / ESTIMATE.WORDS_PER_SECOND;
  let at = LEAD;
  return tokens.map((text) => {
    const start = at, end = start + spoken * (spokenWords(text).join("").length / letters);
    at = end + (/[.!?…]["”’)]*$/.test(text) ? SENTENCE_PAUSE : 0.04);
    return { text, start: round(start), end: round(end) };
  });
}

/**
 * A screen + camera video's words: each scene takes the seconds the plan gives it (a demo pauses while things run),
 * the time beyond its words shared out as pauses after its sentences. Other videos are said straight through.
 */
export function plannedWords(video) {
  if (video.style !== "screen-camera" || !video.scenes?.length) return estimateWords(video.script);
  const out = [];
  let clock = 0;
  for (const scene of video.scenes) {
    const words = estimateWords(scene.lines), said = words.at(-1)?.end ?? 0;
    const ends = words.filter((word) => /[.!?…]["”’)]*$/.test(word.text)).length || 1;
    const pause = Math.max(0, (scene.seconds ?? 0) - said) / ends;
    let shift = clock;
    for (const word of words) {
      out.push({ text: word.text, start: round(word.start + shift), end: round(word.end + shift) });
      if (/[.!?…]["”’)]*$/.test(word.text)) shift += pause;
    }
    clock += Math.max(said, scene.seconds ?? 0);
  }
  return out;
}

/** The stand-in clip, looped to the length. */
async function loopClip(source, outFile, seconds) {
  const partial = `${outFile}.part.mp4`;
  try {
    await promisify(execFile)("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-stream_loop", "-1", "-i", source, "-t", String(seconds), "-an", "-vf", "fps=30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p", "-movflags", "+faststart", partial], { maxBuffer: 1 << 24 });
    await rename(partial, outFile);
  } finally { await rm(partial, { force: true }); }
}

/**
 * Lay out a filmed video's project for a plan made before filming.
 * Refuses a project whose recording is real (one `shoot make --prepare` joined from takes), so nothing filmed is ever replaced.
 * adapters: {loop(source, outFile, seconds), env}. → {id, project, duration, words, stand_in}
 */
export async function draftVideo(blockPath, videoId, adapters = {}) {
  const block = path.resolve(blockPath);
  const plan = await readPlan(block);
  const video = plan.videos.find((entry) => entry.id === videoId);
  if (!video) throw new Error(`no video ${videoId} in this plan`);
  if (video.kind !== "filmed") throw new Error(`video ${videoId} is faceless: plan it with launchclip shoot make --prepare, which voices its script`);
  const project = path.join(block, VIDEOS_DIR, video.id), recording = path.join(project, "assets", "recording.mp4");
  // The stand-in is known by its size: anything else in its place was joined from takes.
  const before = await readFile(path.join(project, DRAFT_FILE), "utf8").then(JSON.parse, () => null);
  const size = await stat(recording).then((info) => info.size, () => null);
  if (size !== null && size !== before?.recording_bytes) throw new Error(`${path.relative(block, recording)} is a real recording: plan this video on it instead`);
  const words = plannedWords(video);
  const duration = round((words.at(-1)?.end ?? 0) + TAIL);
  const aspect = plan.aspect === "16:9" ? "l" : "p";
  const own = presenterFile(aspect, adapters.env ?? process.env), source = existsSync(own) ? own : STAND_IN;
  await mkdir(path.join(project, "assets"), { recursive: true });
  // Screen + camera: the stand-in is the whole look (a looped product flow in the window, the presenter in the bubble), so the plan is seen as it will be.
  if (video.style === "screen-camera") await (adapters.compose ?? composeScreenCamera)({ screen: SCREEN_STAND_IN, camera: source, out: recording, aspect: plan.aspect === "9:16" ? "9:16" : "16:9", loop: true, duration, draft: true });
  else await (adapters.loop ?? loopClip)(source, recording, duration);
  await writeFileAtomic(path.join(project, "NARRATION.json"), `${JSON.stringify({ schema_version: "launchclip.narration.v1", provider: "estimate", words }, null, 2)}\n`);
  const broll = video.scenes.flatMap((scene) => scene.broll ?? []).filter((request) => request.source === "film");
  await writeFileAtomic(path.join(project, "assets", "brief.md"), [`# ${video.title}`, "", video.hook ? `Hook: ${video.hook}` : null, `Format: ${video.format}.`, "",
    "Planned before filming. assets/recording.mp4 is a stand-in for the presenter and NARRATION.json holds the script's words at an estimated pace: plan the scenes on them; they are re-timed to the real take once it is cut (launchclip shoot retime).",
    video.style === "screen-camera" ? "Editing style: screen-camera (set editing_style \"screen-camera\" in storyboard.json). The stand-in is already the whole look: a screen in a rounded window, the presenter in a bubble bottom right, zooms in the footage. Add no camera moves; captions, chapter cards and the odd insert go on top, clear of the bubble. Each scene's shows says what will be on the screen." : null,
    ...video.scenes.filter((scene) => scene.shows).map((scene) => `- Scene ${scene.id}, on the screen: ${scene.shows}`),
    ...broll.map((request) => `- Under "${request.under}", B-roll to film: ${request.what}. Until it is filmed, show it as a labelled card (scene id broll-${request.id}).`), ""].filter((line) => line !== null).join("\n"));
  const recording_bytes = (await stat(recording)).size;
  await writeFileAtomic(path.join(project, DRAFT_FILE), `${JSON.stringify({ schema: DRAFT_SCHEMA, video: video.id, stand_in: path.basename(source), recording_bytes, estimated: words, duration }, null, 2)}\n`);
  return { id: video.id, project, duration, words: words.length, stand_in: source === STAND_IN ? "drawn" : "yours" };
}

/** Whether a project's plan was made before filming and is not re-timed to a take yet. */
export const isDraft = (project) => existsSync(path.join(project, DRAFT_FILE));

/**
 * Pairs of times [estimated, real], matching the script's words in order: a word missing from either side is skipped,
 * so a word said differently or a dropped "so" moves nothing else.
 */
export function wordAnchors(estimated, real) {
  const norm = (word) => spokenWords(word.text).join("");
  const anchors = [];
  let j = 0;
  for (const word of estimated) {
    const at = real.slice(j, j + 6).findIndex((heard) => norm(heard) === norm(word));
    if (at < 0) continue;
    anchors.push([word.start, real[j + at].start], [word.end, real[j + at].end]);
    j += at + 1;
  }
  return anchors;
}

/** A time on the estimated timeline, on the real one: straight lines between the matched words. */
export function retimer(estimated, real) {
  const end = [estimated.at(-1)?.end ?? 0, real.at(-1)?.end ?? 0];
  const points = [...wordAnchors(estimated, real), end].filter((point, i, all) => i === 0 || (point[0] > all[i - 1][0] && point[1] >= all[i - 1][1]));
  return (t) => {
    // Before the first word and after the last, time runs at its own pace.
    if (t <= points[0][0]) return round(Math.max(0, points[0][1] + (t - points[0][0])));
    if (t >= points.at(-1)[0]) return round(points.at(-1)[1] + (t - points.at(-1)[0]));
    const k = points.findIndex((point) => point[0] > t);
    const [a, b] = [points[Math.max(0, k - 1)], points[k]];
    return round(a[1] + ((t - a[0]) / (b[0] - a[0])) * (b[1] - a[1]));
  };
}

/** storyboard.json moved onto the real words: scenes, sections, hidden caption stretches and the length. */
export function retimeStory(story, estimated, real, { edl = null } = {}) {
  const at = retimer(estimated, real);
  const span = (item) => (typeof item?.start === "number" && typeof item?.end === "number" ? { ...item, start: at(item.start), end: Math.max(at(item.start) + 0.1, at(item.end)) } : item);
  const out = { ...story, scenes: (story.scenes ?? []).map(span) };
  if (Array.isArray(story.sections)) out.sections = story.sections.map(span);
  if (Array.isArray(story.overlays)) out.overlays = story.overlays.map((overlay) => (Array.isArray(overlay.hide) ? { ...overlay, hide: overlay.hide.map(([from, to]) => [at(from), at(to)]) } : overlay));
  if (story.format) out.format = { ...story.format, duration: round((real.at(-1)?.end ?? story.format.duration) + TAIL) };
  if (edl && story.base) out.base = { ...story.base, edl };
  return out;
}

/**
 * Re-time a video planned before filming to its cut take: NARRATION.json must already hold the words as said.
 * storyboard.json keeps every scene and its id (so the notes on a scene stay on it); the draft marker is kept as shoot/draft-retimed.json.
 * → {id, project, scenes, duration}
 */
export async function retimeVideo(blockPath, videoId) {
  const project = path.join(path.resolve(blockPath), VIDEOS_DIR, videoId);
  const read = (name) => readFile(path.join(project, name), "utf8").then(JSON.parse);
  const draft = await read(DRAFT_FILE).catch(() => null);
  if (draft?.schema !== DRAFT_SCHEMA) throw new Error(`video ${videoId} was not planned before filming (no ${DRAFT_FILE})`);
  const narration = await read("NARRATION.json");
  if (narration.provider === "estimate") throw new Error(`NARRATION.json of ${videoId} is still the estimate: cut the take (launchclip edit-recording) and write its words first`);
  const real = (narration.words ?? []).filter((word) => typeof word.start === "number" && typeof word.end === "number");
  if (!real.length) throw new Error(`NARRATION.json of ${videoId} has no timed words`);
  const story = await read("storyboard.json");
  const edl = existsSync(path.join(project, "recording", "edit-plan.json")) ? "recording/edit-plan.json" : null;
  const timed = retimeStory(story, draft.estimated, real, { edl });
  await writeFileAtomic(path.join(project, "storyboard.json"), `${JSON.stringify(timed, null, 2)}\n`);
  await writeFileAtomic(path.join(project, "shoot", "draft-retimed.json"), `${JSON.stringify({ ...draft, retimed: new Date().toISOString() }, null, 2)}\n`);
  await rm(path.join(project, DRAFT_FILE), { force: true });
  return { id: videoId, project, scenes: timed.scenes.length, duration: timed.format?.duration ?? null };
}
