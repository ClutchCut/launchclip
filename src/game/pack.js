// Out of the project and into the game. `game pack` writes what somebody's
// game can load: every line as text and a sound file, how open the mouth is on
// each frame, the player's choices, and the film itself when there is one.
// `game join` puts finished scenes one after another into a longer story.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { mouthCurve } from "./voice.js";

const execute = promisify(execFile);
export const PACK_SCHEMA = "launchclip.game-pack.v1";
const MOUTH_FPS = 30;
const round3 = (value) => Math.round(value * 1000) / 1000;
const slug = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "scene";

/** The finished film of a project, best first, or null. */
export const finishedFilm = (project) => ["renders/final.mp4", "renders/draft.mp4"].map((name) => path.join(project, name)).find((file) => existsSync(file)) ?? null;

const stamp = (seconds) => { const ms = Math.round(seconds * 1000); const two = (n) => String(n).padStart(2, "0"); return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)}.${String(ms % 1000).padStart(3, "0")}`; };

/** Subtitles for a cutscene, so the game can show or translate them. lines: NARRATION.json's. */
export const subtitles = (lines, names = {}) => `WEBVTT\n\n${lines.map((line) => `${stamp(line.start)} --> ${stamp(line.end)}\n<v ${names[line.speaker] ?? line.speaker}>${line.text}`).join("\n\n")}\n`;

/** What the game reads. takes: TAKES.json; files: {lineId: name of its sound file}; mouths: {lineId: [0..1]} */
export function packOf(script, { takes, files, mouths, video = null, captions = null }) {
  const names = Object.fromEntries((script.characters ?? []).map((entry) => [entry.id, entry.name ?? entry.id]));
  return {
    schema: PACK_SCHEMA, id: slug(script.film ?? script.title), title: script.title, kind: script.kind ?? "short",
    speakers: Object.entries(names).map(([id, name]) => ({ id, name })),
    mouth_fps: MOUTH_FPS,
    lines: script.beats.flatMap((beat) => beat.lines).map((line) => (line.speaker
      ? { id: line.id, speaker: line.speaker, text: line.text, ...(line.playing ? { playing: line.playing } : {}), sound: files[line.id], seconds: takes[line.id].seconds, words: takes[line.id].words, mouth: mouths[line.id], ...(line.choices ? { choices: line.choices } : {}) }
      : { id: line.id, action: line.action, seconds: line.seconds })),
    ...(script.leads_to ? { leads_to: script.leads_to } : {}),
    ...(video ? { video } : {}), ...(captions ? { captions } : {})
  };
}

/** Write a pack into a folder. → {pack, files} */
export async function packGame(project, { script, takes, narration = null, out }) {
  const spoken = script.beats.flatMap((beat) => beat.lines).filter((line) => line.speaker);
  const missing = spoken.filter((line) => !takes[line.id] || !existsSync(path.join(project, takes[line.id].file))).map((line) => line.id);
  if (missing.length) throw new Error(`no voice yet for ${missing.join(", ")}; run launchclip game voice ${project}`);
  const id = slug(script.film ?? script.title);
  await mkdir(path.join(out, id), { recursive: true });
  const files = {};
  const mouths = {};
  for (const line of spoken) {
    const from = path.join(project, takes[line.id].file);
    files[line.id] = `${id}/${line.id}.mp3`;
    await execute("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", from, "-c:a", "libmp3lame", "-q:a", "4", path.join(out, files[line.id])]);
    mouths[line.id] = await mouthCurve(from, MOUTH_FPS);
  }
  let video = null;
  let captions = null;
  const film = finishedFilm(project);
  if (film && script.kind !== "dialogue") {
    video = `${id}/${id}.mp4`;
    await copyFile(film, path.join(out, video));
    if (narration?.lines?.length) { captions = `${id}/${id}.vtt`; await writeFile(path.join(out, captions), subtitles(narration.lines, Object.fromEntries((script.characters ?? []).map((entry) => [entry.id, entry.name ?? entry.id])))); }
  }
  const pack = packOf(script, { takes, files, mouths, video, captions });
  const file = path.join(out, `${id}.json`);
  await writeFile(file, `${JSON.stringify(pack, null, 1)}\n`);
  return { file, pack };
}

/** Chapter lines for a joined story: [{title, start}] → "0:00 One More" */
export const chapterText = (chapters) => `${chapters.map(({ title, start }) => `${Math.floor(start / 60)}:${String(Math.floor(start % 60)).padStart(2, "0")} ${title}`).join("\n")}\n`;

/**
 * Join finished films, in order, into <project>/renders/story.mp4. They must be
 * the same shape. films: [{dir, title}] → {file, chapters, seconds}
 */
export async function joinFilms(project, films) {
  if (films.length < 2) throw new Error("name two or more films to join: --films first,second");
  const parts = [];
  for (const { dir, title } of films) {
    const file = finishedFilm(dir);
    if (!file) throw new Error(`${dir} has no finished film yet; run launchclip finish ${dir}`);
    const { stdout } = await execute("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate:format=duration", "-of", "json", file]);
    const { streams: [stream], format } = JSON.parse(stdout);
    parts.push({ file, title, size: `${stream.width}x${stream.height}`, rate: stream.r_frame_rate, seconds: Number(format.duration) });
  }
  const odd = parts.find((part) => part.size !== parts[0].size || part.rate !== parts[0].rate);
  if (odd) throw new Error(`${odd.file} is ${odd.size} at ${odd.rate}, and the first film is ${parts[0].size} at ${parts[0].rate}; film them in the same format`);
  const file = path.join(project, "renders", "story.mp4");
  await mkdir(path.dirname(file), { recursive: true });
  const inputs = parts.flatMap((part) => ["-i", part.file]);
  await execute("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...inputs, "-filter_complex", `${parts.map((_, i) => `[${i}:v][${i}:a]`).join("")}concat=n=${parts.length}:v=1:a=1[v][a]`, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", file]);
  let start = 0;
  const chapters = parts.map(({ title, seconds }) => { const chapter = { title, start: round3(start), seconds: round3(seconds) }; start += seconds; return chapter; });
  await writeFile(path.join(project, "renders", "story-chapters.txt"), chapterText(chapters));
  return { file, chapters, seconds: round3(start) };
}
