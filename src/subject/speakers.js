// Speaker turns for a conversation (docs/FORMATS_CATALOGUE_RFC.md §11): who
// says each transcript word, found on the laptop with no model and no paid
// call. The transcript's words are split into stretches at pauses and
// sentence ends; each stretch is described by its voice (the mean of 12
// MFCCs over its louder frames, so loudness does not count); the stretches
// of a second or more are clustered into `speakers` voices (k-means, best of
// 20 seeded starts, weighted by duration) and every stretch takes the
// nearest; a short stretch between two of the same voice
// takes theirs. Speakers are named S1, S2, … in the order they are first heard.
//
// shortcut: plain voice features separate speakers on their own microphones
// well and two similar voices on one microphone badly; when that matters,
// swap describe() for a speaker-embedding model on onnxruntime (already a
// dependency for the matte) and keep the rest.

import { spawn } from "node:child_process";

export const SPEAKERS_SCHEMA = "launchclip.speaker-turns.v1";
const RATE = 16000;
const FRAME = 512; // 32 ms
const HOP = 256;
const MELS = 26;
const CEPS = 12; // c1–c12; c0 is loudness
const PAUSE = 0.25; // a pause this long (s) starts a new stretch
const SHORT = 0.6; // a stretch shorter than this (s) between two of one voice takes theirs

/** Mono 16 kHz samples of a media file's audio → Float32Array. */
export function readAudio(src, { ffmpeg = "ffmpeg" } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, ["-v", "error", "-i", src, "-vn", "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], { stdio: ["ignore", "pipe", "pipe"] });
    const chunks = [];
    let err = "";
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => { err += chunk; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg could not read the audio of ${src}: ${err.trim()}`));
      const buffer = Buffer.concat(chunks);
      resolve(new Float32Array(buffer.buffer, buffer.byteOffset, Math.floor(buffer.length / 4)));
    });
  });
}

/** Transcript words split at pauses and sentence ends: [{start, end, from, to}] (to exclusive). */
export function stretches(words, { pause = PAUSE } = {}) {
  const out = [];
  let open = null;
  words.forEach((word, index) => {
    if (open && word.start - words[index - 1].end >= pause) { out.push(open); open = null; }
    if (!open) open = { start: word.start, end: word.end, from: index, to: index + 1 };
    else { open.end = word.end; open.to = index + 1; }
    if (/[.?!]["”']?$/.test(String(word.text ?? word.word ?? "").trim())) { out.push(open); open = null; }
  });
  if (open) out.push(open);
  return out;
}

/**
 * Who says each word. words: [{text|word, start, end}] (source seconds).
 * audio: Float32Array at 16 kHz (readAudio). → {words: [... with speaker],
 * turns: [{speaker, start, end}], speakers: ["S1", ...]}
 */
export function assignSpeakers(words, audio, { speakers = 2 } = {}) {
  const list = words.map((word) => ({ ...word, text: String(word.text ?? word.word ?? "").trim(), start: Number(word.start), end: Number(word.end) })).filter((word) => word.text && word.end > word.start);
  const parts = stretches(list);
  const features = parts.map((part) => describe(audio, part.start, part.end));
  const labels = cluster(features, parts.map((part) => part.end - part.start), Math.max(1, Math.min(speakers, parts.length)));
  // A short stretch between two of one voice is that voice (a "yeah" mid-answer is rarely a turn).
  for (let i = 1; i < parts.length - 1; i += 1) if (parts[i].end - parts[i].start < SHORT && labels[i - 1] === labels[i + 1]) labels[i] = labels[i - 1];
  // Name voices in the order they are first heard.
  const names = new Map();
  for (const label of labels) if (!names.has(label)) names.set(label, `S${names.size + 1}`);
  parts.forEach((part, i) => { for (let w = part.from; w < part.to; w += 1) list[w].speaker = names.get(labels[i]); });
  return { words: list, turns: turnsOf(list), speakers: [...names.values()] };
}

/** Runs of one speaker: [{speaker, start, end}]. */
export function turnsOf(words) {
  const turns = [];
  for (const word of words) {
    const last = turns.at(-1);
    if (last && last.speaker === word.speaker) last.end = word.end;
    else turns.push({ speaker: word.speaker, start: word.start, end: word.end });
  }
  return turns;
}

/** launchclip subject speakers: the turns document for a recording and its words. */
export async function runSpeakerTurns(src, words, { speakers = 2, ffmpeg } = {}) {
  const audio = await readAudio(src, { ffmpeg });
  const result = assignSpeakers(words, audio, { speakers });
  return { schema: SPEAKERS_SCHEMA, method: "transcript stretches + MFCC voice features, k-means", ...result };
}

// The voice of [start, end]: the mean of c1–c12 over the louder half of its frames.
function describe(audio, start, end) {
  const a = Math.max(0, Math.floor(start * RATE)), b = Math.min(audio.length, Math.ceil(end * RATE));
  const frames = [];
  for (let at = a; at + FRAME <= b; at += HOP) frames.push(mfcc(audio, at));
  const mean = new Array(CEPS).fill(0);
  if (!frames.length) return mean;
  const loud = [...frames].sort((x, y) => y.energy - x.energy).slice(0, Math.max(1, Math.ceil(frames.length / 2)));
  for (const frame of loud) frame.c.forEach((value, k) => { mean[k] += value / loud.length; });
  return mean;
}

const WINDOW = Float32Array.from({ length: FRAME }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (FRAME - 1)));
const FILTERS = melFilters();

function mfcc(audio, at) {
  const re = new Float64Array(FRAME), im = new Float64Array(FRAME);
  for (let n = 0; n < FRAME; n += 1) re[n] = (audio[at + n] - (n ? 0.97 * audio[at + n - 1] : 0)) * WINDOW[n];
  fft(re, im);
  const power = new Float64Array(FRAME / 2 + 1);
  let energy = 0;
  for (let k = 0; k <= FRAME / 2; k += 1) { power[k] = re[k] * re[k] + im[k] * im[k]; energy += power[k]; }
  const logMel = FILTERS.map((filter) => Math.log(1e-10 + filter.reduce((sum, [k, w]) => sum + power[k] * w, 0)));
  const c = [];
  for (let q = 1; q <= CEPS; q += 1) c.push(logMel.reduce((sum, value, m) => sum + value * Math.cos((Math.PI * q * (m + 0.5)) / MELS), 0));
  return { c, energy };
}

function melFilters() {
  const mel = (hz) => 2595 * Math.log10(1 + hz / 700), hz = (m) => 700 * (10 ** (m / 2595) - 1);
  const lo = mel(60), hi = mel(RATE / 2 - 200);
  const bins = Array.from({ length: MELS + 2 }, (_, i) => Math.floor(((FRAME + 1) * hz(lo + ((hi - lo) * i) / (MELS + 1))) / RATE));
  return Array.from({ length: MELS }, (_, m) => {
    const out = [];
    for (let k = bins[m]; k <= bins[m + 2]; k += 1) {
      const w = k <= bins[m + 1] ? (k - bins[m]) / Math.max(1, bins[m + 1] - bins[m]) : (bins[m + 2] - k) / Math.max(1, bins[m + 2] - bins[m + 1]);
      if (w > 0) out.push([k, w]);
    }
    return out;
  });
}

// In-place radix-2 FFT.
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k += 1) {
        const wr = Math.cos(angle * k), wi = Math.sin(angle * k);
        const xr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi, xi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
        re[i + k + len / 2] = re[i + k] - xr; im[i + k + len / 2] = im[i + k] - xi;
        re[i + k] += xr; im[i + k] += xi;
      }
    }
  }
}

// k-means on z-scored features, fitted on the stretches of FIT seconds or more
// (short ones are too noisy to place a voice) and weighted by duration; the
// best of STARTS seeded k-means++ runs; every stretch takes its nearest voice.
const FIT = 1;
const STARTS = 20;
function cluster(features, weights, k) {
  let fit = features.map((_, i) => i).filter((i) => weights[i] >= FIT);
  if (fit.length < k) fit = features.map((_, i) => i);
  const dims = features[0]?.length ?? 0;
  const mean = new Array(dims).fill(0), sd = new Array(dims).fill(0);
  for (const i of fit) features[i].forEach((v, d) => { mean[d] += v / fit.length; });
  for (const i of fit) features[i].forEach((v, d) => { sd[d] += (v - mean[d]) ** 2 / fit.length; });
  const z = features.map((f) => f.map((v, d) => (v - mean[d]) / (Math.sqrt(sd[d]) || 1)));
  const dist = (a, b) => a.reduce((sum, v, d) => sum + (v - b[d]) ** 2, 0);
  const nearest = (point, centres) => centres.reduce((best, c, j) => (dist(point, c) < dist(point, centres[best]) ? j : best), 0);
  let best = null;
  for (let start = 1; start <= STARTS; start += 1) {
    let seed = start;
    const random = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    let centres = [z[fit[Math.floor(random() * fit.length)]]];
    while (centres.length < k) {
      const far = fit.map((i) => Math.min(...centres.map((c) => dist(z[i], c))));
      let pick = random() * far.reduce((a, b) => a + b, 0), j = 0;
      for (; j < far.length - 1 && pick > far[j]; j += 1) pick -= far[j];
      centres.push(z[fit[j]]);
    }
    let labels = [];
    for (let round = 0; round < 50; round += 1) {
      labels = fit.map((i) => nearest(z[i], centres));
      centres = centres.map((c, j) => {
        let total = 0;
        const sum = new Array(dims).fill(0);
        fit.forEach((i, n) => { if (labels[n] === j) { total += weights[i]; z[i].forEach((v, d) => { sum[d] += v * weights[i]; }); } });
        return total > 0 ? sum.map((v) => v / total) : c;
      });
    }
    const inertia = fit.reduce((sum, i, n) => sum + weights[i] * dist(z[i], centres[labels[n]]), 0);
    if (!best || inertia < best.inertia) best = { inertia, centres };
  }
  return z.map((point) => nearest(point, best.centres));
}
