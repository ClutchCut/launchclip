// A video made outside a shoot block (an agent's .launchclip/agent-<slug>,
// or any project with a storyboard.json) is shown on the same Storyboard
// page as a block's videos: as a block of one. Its planned scenes are its
// cards; each can take the person's own file or recording, filed in the
// project's takes/ like a block's takes, and named in a note on that scene
// so the agent puts it in.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { plannedStory } from "./storyboard.js";

/** The one video's id, in addresses and takes.json. */
export const ONE = "video";
/** What a scene's own file may be besides a recording: a screenshot or a photo, kept as it is. */
export const STILL = /\.(png|jpe?g|webp)$/i;

const readJson = (file) => readFile(file, "utf8").then((text) => JSON.parse(text));
const timed = (scene) => typeof scene.start === "number" && typeof scene.end === "number";
const label = (scene) => {
  const params = scene.params ?? {};
  const text = [params.headline, params.title, params.text, params.caption, params.label].find((value) => typeof value === "string" && value.trim());
  return text ? text.trim().slice(0, 80) : "";
};

/**
 * The video of a project as a block of one: its title, shape and planned scenes with what is said in each.
 * → {title, format, aspect, planned, scenes: [{id, module, label, lines, start, end}]}
 */
export async function videoOfItsOwn(dir) {
  const story = await plannedStory(dir);
  const authored = await readJson(path.join(dir, "storyboard.json")).catch(() => null);
  const words = await readJson(path.join(dir, "NARRATION.json")).then((narration) => narration.words ?? [], () => []);
  const format = story?.format ?? authored?.format ?? null;
  const said = (scene) => words.filter((word) => word.start >= scene.start - 0.05 && word.start < scene.end - 0.05).map((word) => word.text).join(" ");
  const scenes = (story?.scenes ?? []).filter(timed).sort((a, b) => a.start - b.start || (a.track ?? 0) - (b.track ?? 0))
    .map((scene) => ({ id: scene.id, module: scene.module ?? "", label: label(scene), lines: said(scene) || label(scene) || `Whatever shows ${scene.module || "this scene"}`, start: scene.start, end: scene.end }));
  const aspect = !format?.width || !format?.height ? "9:16" : format.width > format.height ? "16:9" : format.width === format.height ? "1:1" : "9:16";
  return { title: story?.title ?? authored?.title ?? path.basename(dir).replace(/^agent-/, ""), format, aspect, planned: Boolean(story), scenes };
}

/** Its shot list, in the shape shootSheet gives: one setup, a scene a line, so the teleprompter films any scene of it. */
export function singleSheet(one) {
  const items = one.scenes.map((scene, index) => ({
    key: `${ONE}/${scene.id}`, video: 1, video_id: ONE, title: one.title, scene: index + 1, scene_id: scene.id, slate: `Scene ${index + 1}`,
    lines: scene.lines, seconds: Math.max(1, Math.round(scene.end - scene.start)), shot: "you or what you show", framing: "as the scene needs", cue: "Optional: this replaces the scene's picture", broll: []
  }));
  return {
    title: one.title, aspect: one.aspect, single: true,
    videos: [{ n: 1, id: ONE, title: one.title, kind: "faceless", scenes: items.length, seconds: items.reduce((sum, item) => sum + item.seconds, 0) }],
    setups: [{ id: "here", where: "Wherever you are", lighting: "Whatever light you have", camera: "This computer's camera, or your phone's", audio: "Its microphone", items, seconds: items.reduce((sum, item) => sum + item.seconds, 0) }],
    broll: [], estimate: { scenes: items.length, speaking_seconds: 0, broll_to_film: 0, minutes: 0 }
  };
}

/** The plan saveStudioTake files a take against: every scene is one the person may film or add a file to. */
export const singleTakesPlan = (one) => ({ videos: [{ id: ONE, kind: "filmed", title: one.title, scenes: one.scenes.map(({ id, lines }) => ({ id, lines })) }] });

/**
 * The cards: a planned scene each, made for the person, with Capture and Add file on it.
 * Nothing is required, so nothing counts as still to film. A scene's newest file is its take.
 */
export function singleCards(one, takes = []) {
  const cards = one.scenes.map((scene, index) => {
    const mine = takes.filter((take) => take.status === "assigned" && take.video === ONE && take.scenes?.includes(scene.id)).at(-1);
    const take = mine ? { id: mine.id, file: mine.file, start: mine.start, seconds: Math.round((mine.end - mine.start) * 100) / 100, source: mine.source, still: STILL.test(mine.file) } : null;
    return {
      id: scene.id, n: index + 1, source: "graphic", state: take ? "yours" : "made for you", says: scene.lines, shows: scene.label ? `${scene.label} (${scene.module})` : scene.module,
      how: null, setup: null, slate: null, start: scene.start, end: scene.end, seconds: Math.round((scene.end - scene.start) * 100) / 100, take, scene: scene.id, planned: true, under: null,
      capture: { scene: scene.id, optional: true }
    };
  });
  return { stage: one.planned ? "planned" : "plan", cards, to_film: { total: 0, done: 0 } };
}

/** The note that tells the agent a scene has the person's own file. */
export const fileNote = (take) => `I added my own ${STILL.test(take.file) ? "picture" : "clip"} for this scene: ${take.file}. Use it as this scene's picture in place of what is there.`;
