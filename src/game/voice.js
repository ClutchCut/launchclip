// The voices of a game film: a take per spoken line, so the shots can hold a
// line back, let it land or talk over it. A line the person recorded wins
// (voice/<line id>.wav, .mp3 or .m4a); the rest are spoken by the character's
// own voice (SCRIPT.json characters[].voice) through LaunchClip's voice
// providers, local Kokoro by default. A character's lines are spoken together
// in one go and then cut apart: a voice given five words at a time says each as
// if it had just walked in.
//
// Takes are levelled a character at a time, never a line at a time: one gain
// over everything a character says keeps a whisper quieter than a shout, and
// keeps one line from sounding as if it came from another room.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { getVoiceProvider } from "../voice/index.js";
import { KOKORO_WHOLE_CHARS } from "../voice/kokoro.js";
import { narrationRequest, synthesizeNarration, voiceCacheDir } from "../voice/narrate.js";
import { envelopeLevels, proportionalAlign, readWav, rmsEnvelope, tokenizeText, writeWav } from "../voice/words.js";

const execute = promisify(execFile);
export const VOICE_RATE = 24000;
export const TAKES_FILE = "qa/game/TAKES.json";
export const RECORDED_TYPES = Object.freeze(["wav", "mp3", "m4a"]);
/** The level every character's speech is brought to: RMS while they are speaking. */
export const SPEECH_RMS = 0.1;
const PEAK = 0.89;
const EDGE = 0.04;

const round3 = (value) => Math.round(value * 1000) / 1000;

/** A person's own recording of a line, or null. */
export function recordedTake(project, id) {
  for (const type of RECORDED_TYPES) { const file = path.join(project, "voice", `${id}.${type}`); if (existsSync(file)) return file; }
  return null;
}

/** Where the sound starts and ends in a take, with a hair of air each side: {from, to} in samples. */
export function soundSpan(samples, rate) {
  const envelope = rmsEnvelope(samples, rate);
  const levels = envelopeLevels(envelope);
  const floor = Math.max(-50, levels.speech - 32);
  const loud = envelope.db.map((db, index) => (db > floor ? index : -1)).filter((index) => index >= 0);
  if (!loud.length) return { from: 0, to: samples.length };
  const at = (index) => Math.round(index * envelope.hopSeconds * rate);
  return { from: Math.max(0, at(loud[0]) - Math.round(EDGE * rate)), to: Math.min(samples.length, at(loud.at(-1) + 2) + Math.round(EDGE * rate)) };
}

/** One gain for everything a character says, from the RMS of the parts where they are speaking. */
export function speakerGain(takes) {
  let sum = 0;
  let count = 0;
  for (const samples of takes) for (const value of samples) if (Math.abs(value) > 0.01) { sum += value * value; count += 1; }
  return count ? Math.min(12, SPEECH_RMS / Math.sqrt(sum / count)) : 1;
}

// Above the knee a peak bends instead of clipping, so a shout stays a shout.
const soft = (value) => { const size = Math.abs(value); const knee = 0.6; return size <= knee ? value : Math.sign(value) * (knee + (PEAK - knee) * Math.tanh((size - knee) / (PEAK - knee))); };

/**
 * What is said in one take: a character's lines one after another, in the
 * order they come, so the voice stays in one mood and one line leads into the
 * next. A take ends where the speed or the settings change, where a line was
 * recorded, and before it is too long for the voice.
 * lines: [{id, speaker, text, …}] → [[line, …], …]
 */
export function togetherTakes(lines, { same = () => "", apart = () => false, maxChars = KOKORO_WHOLE_CHARS } = {}) {
  const groups = [];
  const open = new Map();
  for (const line of lines) {
    if (apart(line)) { open.delete(line.speaker); continue; }
    const group = open.get(line.speaker);
    const size = group ? group.reduce((sum, entry) => sum + entry.text.length + 1, 0) : 0;
    if (group && same(group[0]) === same(line) && size + line.text.length <= maxChars) group.push(line);
    else { const started = [line]; groups.push(started); open.set(line.speaker, started); }
  }
  return groups;
}

/**
 * Where to cut a take between two lines: the middle of the longest quiet near
 * the place the word times give, or the quietest moment when nobody paused.
 * → samples from the take's start
 */
export function cutBetween(samples, rate, before, after) {
  const envelope = rmsEnvelope(samples, rate);
  const quiet = envelopeLevels(envelope).speech - 28;
  const from = Math.max(0, Math.floor((Math.min(before, after) - 0.12) / envelope.hopSeconds));
  const to = Math.min(envelope.db.length - 1, Math.ceil((Math.max(before, after) + 0.12) / envelope.hopSeconds));
  let best = null;
  let lowest = from;
  for (let i = from; i <= to; i += 1) {
    if (envelope.db[i] < envelope.db[lowest]) lowest = i;
    if (envelope.db[i] > quiet) continue;
    let end = i;
    while (end < to && envelope.db[end + 1] <= quiet) end += 1;
    if (!best || end - i > best.end - best.start) best = { start: i, end };
    i = end;
  }
  return Math.round((best ? (best.start + best.end) / 2 : lowest) * envelope.hopSeconds * rate);
}

/** Split a take of several lines. words: the take's, in order. → [{samples, words}] a line, words from the line's own start */
export function splitTake(samples, words, lines, rate) {
  const counts = lines.map((line) => tokenizeText(line.text).length);
  if (counts.reduce((sum, count) => sum + count, 0) !== words.length) return null;
  const cuts = [0];
  let word = 0;
  for (const count of counts.slice(0, -1)) { word += count; cuts.push(cutBetween(samples, rate, words[word - 1].end, words[word].start)); }
  cuts.push(samples.length);
  word = 0;
  return counts.map((count, index) => {
    const own = words.slice(word, word + count);
    word += count;
    const start = cuts[index] / rate;
    return { samples: samples.slice(cuts[index], cuts[index + 1]), words: own.map((entry) => ({ ...entry, start: Math.max(0, entry.start - start), end: Math.max(0, Math.min(cuts[index + 1] / rate, entry.end) - start) })) };
  });
}

/**
 * Voice every spoken line. options: {provider, log, voiceProvider}
 * → {id: {file, seconds, words, speaker, source}}
 */
export async function voiceLines(project, script, { provider = "kokoro", log = () => {}, voiceProvider = getVoiceProvider } = {}) {
  const lines = script.beats.flatMap((beat) => beat.lines).filter((line) => line.speaker);
  const cast = new Map((script.characters ?? []).map((entry) => [entry.id, entry]));
  const out = path.join(project, "assets", "voice");
  const work = path.join(project, ".launchclip", "game-voice");
  await mkdir(out, { recursive: true });
  await mkdir(work, { recursive: true });
  const mono = async (from, to) => {
    await execute("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", from, "-vn", "-ac", "1", "-ar", String(VOICE_RATE), "-c:a", "pcm_s16le", to]);
    return (await readWav(to)).samples;
  };
  const request = (group) => {
    const { speaker, speed } = group[0];
    const who = cast.get(speaker);
    return { ...narrationRequest({ text: group.map((line) => line.text.trim()).join(" "), provider, ...(who?.voice ? { voice: who.voice } : {}), speed: speed ?? who?.speed ?? 1, ...(who?.settings ? { settings: who.settings } : {}) }), whole: true };
  };
  const speak = async (group) => {
    const spoken = path.join(work, `${group[0].id}.raw.wav`);
    const take = await synthesizeNarration(request(group), { outFile: spoken, cacheDir: voiceCacheDir(project), voiceProvider });
    return { samples: await mono(spoken, path.join(work, `${group[0].id}.wav`)), words: take.words };
  };
  try {
    const said = new Map();
    for (const line of lines) {
      const recorded = recordedTake(project, line.id);
      if (recorded) said.set(line.id, { samples: await mono(recorded, path.join(work, `${line.id}.wav`)), words: null, source: "recorded" });
    }
    for (const group of togetherTakes(lines, { apart: (line) => said.has(line.id), same: (line) => String(line.speed ?? "") })) {
      const take = await speak(group);
      let parts = splitTake(take.samples, take.words, group, VOICE_RATE);
      // Word times that do not match the text cannot be cut by: say each line by itself.
      if (!parts) { parts = []; for (const line of group) parts.push(group.length > 1 ? await speak([line]) : take); }
      group.forEach((line, index) => said.set(line.id, { ...parts[index], source: provider }));
    }
    const raw = lines.map((line) => {
      const { samples, words, source } = said.get(line.id);
      const { from, to } = soundSpan(samples, VOICE_RATE);
      const kept = samples.slice(from, to);
      const seconds = kept.length / VOICE_RATE;
      const shift = from / VOICE_RATE;
      const tokens = tokenizeText(line.text);
      log(`${line.id} ${line.speaker}: ${seconds.toFixed(2)} s (${source})`);
      return {
        id: line.id, speaker: line.speaker, samples: kept, seconds, source,
        // A recording has no word times: share its length out by the letters. Good enough to caption by.
        words: words ? words.map((word) => ({ text: word.text, start: Math.max(0, word.start - shift), end: Math.min(seconds, Math.max(0, word.end - shift)) })) : proportionalAlign(tokens, tokens.map((word) => word.length), Math.min(EDGE, seconds / 4), Math.max(seconds - EDGE, seconds * 0.75))
      };
    });
    const takes = {};
    for (const speaker of new Set(raw.map((take) => take.speaker))) {
      const own = raw.filter((take) => take.speaker === speaker);
      const gain = speakerGain(own.map((take) => take.samples));
      for (const take of own) {
        const file = `assets/voice/${take.id}.wav`;
        await writeWav(path.join(project, file), take.samples.map((value) => soft(value * gain)), VOICE_RATE);
        takes[take.id] = { file, seconds: round3(take.seconds), speaker, source: take.source, words: take.words.map((word) => ({ text: word.text, start: round3(word.start), end: round3(word.end) })) };
      }
    }
    return takes;
  } finally { await rm(work, { recursive: true, force: true }); }
}

/** How open a mouth is on each frame of a take, 0 to 1, from how loud it is. */
export async function mouthCurve(file, fps) {
  const { samples, sampleRate } = await readWav(file);
  const size = Math.round(sampleRate / fps);
  const loud = [];
  for (let at = 0; at < samples.length; at += size) {
    let sum = 0;
    for (let i = at; i < Math.min(samples.length, at + size); i += 1) sum += samples[i] ** 2;
    loud.push(Math.sqrt(sum / size));
  }
  const top = [...loud].sort((a, b) => a - b)[Math.floor(loud.length * 0.92)] || 1;
  // A mouth opens fast and closes a little slower.
  let held = 0;
  return loud.map((value) => { const now = Math.min(1, Math.max(0, value / top - 0.08) * 1.08); held = Math.max(now, held * 0.45); return Math.round(held * 100) / 100; });
}
