// From filmed shots to a LaunchClip project: storyboard.json with a full-frame
// clip per shot, the voices laid where the timeline put them, word times for
// the captions, and a sound on every cue that asked for one. `launchclip
// finish` then draws the captions, writes the music and effects, masters and
// checks it like any other video.
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { CHARACTER_CAPTIONS } from "@launchclip/core/character-story.mjs";
import { DEFAULT_BRAND } from "@launchclip/core/default-brand.mjs";
import { classifyIntent, directionJson } from "@launchclip/core/direction.mjs";
import { readWav, writeWav } from "../voice/words.js";
import { VOICE_RATE } from "./voice.js";

const round3 = (value) => Math.round(value * 1000) / 1000;

/** A timeline with the sounds that shots written by hand said landed while they were filmed (qa/game/FILM.json). */
export function withHits(solved, filmed = []) {
  const hits = new Map(filmed.map((shot) => [shot.id, shot.hits ?? []]));
  return { ...solved, shots: solved.shots.map((shot) => ({ ...shot, cues: [...shot.cues, ...(hits.get(shot.id) ?? []).filter(({ t }) => t < shot.seconds)].sort((a, b) => a.t - b.t) })) };
}

/** Captions over a busy picture on a phone: this much bigger than over a drawing. */
const PHONE_CAPTIONS = 1.4;

/** The storyboard of a solved timeline. script gives the title; doc is GAME-SHOTS.json. */
export function gameStory(doc, solved, script, { brand = null } = {}) {
  const { width, height } = doc.format;
  const portrait = height > width;
  const spoken = solved.shots.some((shot) => shot.lines.length);
  return {
    schema: "launchclip.story.v1",
    title: script.title,
    lane: spoken ? "voiceover-motion" : "motion",
    format: { width, height, fps: solved.fps, duration: solved.duration, ...(portrait ? { platform: "youtube-shorts" } : {}) },
    brand: doc.brand ?? brand ?? DEFAULT_BRAND,
    motion: { feel: "kinetic" },
    audio: { ...(spoken ? { voice: "assets/voice.wav", words: "NARRATION.json" } : {}), ...(doc.music !== undefined ? { music: doc.music } : {}), ...(doc.sound ? { sound: doc.sound } : {}), sfx: "auto" },
    base: null,
    // A cutscene leaves its words to the game, which may show, hide or translate them (game pack writes them).
    overlays: [spoken && !(script.kind === "cutscene" && doc.captions === undefined) ? { type: "captions", ...CHARACTER_CAPTIONS, ...(portrait ? { position: "lower-third", size: PHONE_CAPTIONS } : {}), ...(doc.captions ?? {}) } : { type: "captions", style: "none" }],
    scenes: solved.shots.map((shot) => {
      // Every cue is something that happens on purpose: eyes that snap open are not a broken frame. Those with a sound name it.
      const hits = shot.cues.filter((cue) => cue.sound || cue.do).map((cue) => ({ at: round3(shot.start + Math.min(cue.t, shot.seconds - 0.06)), event: cue.sound ? "hit" : cue.do, cue: cue.sound ?? "none" }));
      return {
        id: shot.id, module: "clip", start: shot.start, end: shot.end, energy: shot.energy ?? 1,
        // The game's camera already moves; the frame around it stays still.
        params: { media: { src: `assets/game/${shot.id}.mp4` }, move: "none", enter: "cut", ...(shot.title ? { callouts: [{ text: shot.title }], position: shot.lines.length ? "top" : "bottom" } : {}) },
        ...(shot.mix ? { sound: shot.mix } : {}),
        ...(hits.length ? { hits } : {})
      };
    })
  };
}

/** Every spoken line where the timeline put it, on one track; lines may overlap. */
export function layVoices(solved, samplesOf, rate = VOICE_RATE) {
  const track = new Float32Array(Math.ceil(solved.duration * rate));
  for (const shot of solved.shots) for (const line of shot.lines) {
    const samples = samplesOf(line.id);
    const at = Math.round((shot.start + line.start) * rate);
    for (let i = 0; i < samples.length && at + i < track.length; i += 1) track[at + i] = Math.max(-1, Math.min(1, track[at + i] + samples[i]));
  }
  return track;
}

/** NARRATION.json: every word at its time in the film, with who says it. */
export function gameNarration(solved, takes, script) {
  const lines = solved.shots.flatMap((shot) => shot.lines.map((line) => ({ shot, line })));
  const text = new Map(script.beats.flatMap((beat) => beat.lines).filter((line) => line.speaker).map((line) => [line.id, line.text]));
  return {
    schema_version: "launchclip.narration.v1", provider: "game", voice: null, speed: 1,
    text: lines.map(({ line }) => text.get(line.id)).join(" "),
    sample_rate: VOICE_RATE, duration_seconds: solved.duration,
    words: lines.flatMap(({ shot, line }) => line.words.map((word) => ({ text: word.text, start: round3(shot.start + word.start), end: round3(shot.start + word.end), speaker: takes[line.id].speaker }))),
    lines: lines.map(({ shot, line }) => ({ id: line.id, speaker: takes[line.id].speaker, text: text.get(line.id), start: round3(shot.start + line.start), end: round3(shot.start + line.end) }))
  };
}

/** The cadence profile an acted film is measured against (kit/profiles/game-film.json). */
export const GAME_PROFILE = "game-film";

/** DIRECTION.json: which shot plays which words, a section for each beat of the script. */
export function gameDirection(solved, script) {
  const beatOf = new Map(script.beats.flatMap((beat, index) => beat.lines.map((line) => [line.id, { index, beat, text: line.text }])));
  const sections = [];
  let word = 0;
  for (const shot of solved.shots) for (const line of shot.lines) {
    const { index, beat, text } = beatOf.get(line.id);
    if (sections.at(-1)?.index !== index) sections.push({ index, id: `b${index + 1}`, title: beat.beat, lines: [] });
    const last = word + line.words.length - 1;
    sections.at(-1).lines.push({ words: [word, last], line: line.id, intent: classifyIntent(text, { index: word === 0 ? 0 : null }), treatment: "insert", scenes: [shot.id], why: "acted in the game; who is in the picture is checked when it is filmed (qa/game/FILM.json)" });
    word = last + 1;
  }
  return { schema: "launchclip.direction-map.v1", profile: GAME_PROFILE, sections: sections.map(({ index: _index, ...section }) => section) };
}

export async function cutGame(project, { doc, solved, script, takes, brand = null, force = false }) {
  const missing = solved.shots.filter((shot) => !existsSync(path.join(project, "assets", "game", `${shot.id}.mp4`))).map((shot) => shot.id);
  if (missing.length) throw new Error(`not filmed yet: ${missing.join(", ")}; run launchclip game film ${project}${missing.length < solved.shots.length ? ` --shot ${missing.join(",")}` : ""}`);
  const story = gameStory(doc, solved, script, { brand });
  const file = path.join(project, "storyboard.json");
  if (existsSync(file) && !force) await copyFile(file, path.join(project, "storyboard.before-cut.json"));
  if (story.audio.voice) {
    const samples = new Map();
    for (const [id, take] of Object.entries(takes)) samples.set(id, (await readWav(path.join(project, take.file))).samples);
    await mkdir(path.join(project, "assets"), { recursive: true });
    await writeWav(path.join(project, "assets", "voice.wav"), layVoices(solved, (id) => samples.get(id)), VOICE_RATE);
    await writeFile(path.join(project, "NARRATION.json"), `${JSON.stringify(gameNarration(solved, takes, script), null, 2)}\n`);
    await writeFile(path.join(project, "DIRECTION.json"), directionJson(gameDirection(solved, script)));
  }
  await writeFile(file, `${JSON.stringify(story, null, 2)}\n`);
  return { story, file };
}
