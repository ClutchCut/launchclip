// The sound layer of `style learn` (docs/LEARNED_STYLES_RFC.md §4.5, phase 6):
// from each video's soundtrack, its loudness, the voice-over-bed margin per
// section, how the bed ducks around words, music presence and dropouts per
// section, effects per minute by type and family, the floor between words, and
// the beat. Measurements only: the audio is decoded into memory and dropped;
// no samples, words or text are kept (RFC §3 non-goals).
//
// References have no stems, so the margin is estimated from the mix and the
// word times: the bed is read in the pauses between words (local, within a few
// seconds) and taken away from the mix under each word. A local separator, when
// one is given (adapters.separate), replaces the estimate with
// voiceMargins over its stems. Measured against the true stems of our own
// renders, the estimate is off by more than 1 LU (MARGIN_ESTIMATE below), so
// an estimated margin is `unreliable` and never becomes a rule or a setting.
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { LEVELS, levelAt, loudnessMeter, voiceMargins, wordDuck } from "@launchclip/core/sound/levels.mjs";
import { decodeMono } from "../scripts/build-mix.mjs";
import { analyzeRhythm, AUDIO_RHYTHM } from "../render_audio_analysis.js";
import { TYPE_FAMILIES } from "../sfx/classify.js";
import { soundFromAudio } from "../style_reference.js";
import { HABIT_SHARE, RULE_SHARE, restsOn } from "./shares.js";

export const SOUND_LAYER_SCHEMA = "launchclip.sound-layer.v1";

export const SOUND_LEARN = Object.freeze({
  rate: 24000,
  // A pause between words is read from `after` s past a word's end to `before` s ahead of the next; shorter than `minGap`, skipped.
  after: 0.05, before: 0.03, minGap: 0.08,
  // The bed under a word is the pauses within `near` s of it (the section's or the video's when none are that close).
  near: 3,
  // A pause this long shows the bed unducked: its level `settle` s after the phrase and `lead` s before the next is the open bed.
  longGap: 1.2, settle: 0.6, lead: 0.4,
  frame: 0.04, step: 0.02, // the duck-timing envelope
  // A section's bed this far under the video's median section (or under `floorLufs`) is a music dropout.
  dropoutLu: 15, floorLufs: -50,
  rule: RULE_SHARE, habit: HABIT_SHARE
});

// The margin estimate against the true stems of 7 of our own plan-only renders
// (examples/story: cinematic-16x9, demo-autopilot-16x9, hardware-explainer-9x16,
// presenter-9x16, dialogue-9x16, stickman-help-rig-9x16, characters-16x9; 31
// sections): |error| median 2.0 LU, p90 4.9 LU, worst 9.1 LU, 10 of 31 within
// 1 LU, biased low by 2.4 LU (the duck releases in the pauses, so the bed reads
// louder there than under the words). Whole videos: median 2.0 LU, worst
// 5.5 LU, 1 of 7 within 1 LU.
// shortcut: no separator ships (no downloads); use adapters.separate for a local one when it exists.
export const MARGIN_ESTIMATE = Object.freeze({ sections: 31, median_lu: 2.0, p90_lu: 4.9, max_lu: 9.1, bias_lu: -2.4, within_1_lu: 10 });

// Unreliable measures: the floor and tempo-follows-action have no known-answer
// clip; effects under a voice are mostly missed (analyzeRhythm keeps no hit
// inside speech: on the same 7 renders it found 9 hits for 49 planned cues,
// 2 of them on a cue). The margin joins them when it is estimated. The duck
// timing and dropouts have their known-answer clips in test/learn_sound.test.js.
export const SOUND_UNRELIABLE = Object.freeze(["sound.ambience_floor", "sound.tempo_follows_action", "sound.effects"]);

const round = (value, places = 3) => (Number.isFinite(value) ? Math.round(value * 10 ** places) / 10 ** places : null);
const lufs = (ms) => (ms > 1e-12 ? -0.691 + 10 * Math.log10(ms) : -120);
const quantile = (values, q) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1) + 0.5)))] : null;
};
const range = (values) => {
  const list = values.filter(Number.isFinite);
  return list.length ? { p10: round(quantile(list, 0.1)), p50: round(quantile(list, 0.5)), p90: round(quantile(list, 0.9)), n: list.length } : null;
};
const spoken = (words) => (words ?? []).map((word) => ({ start: Number(word.start), end: Number(word.end) })).filter((word) => Number.isFinite(word.start) && word.end > word.start).sort((a, b) => a.start - b.start);
const midOf = (word) => (word.start + word.end) / 2;

/** The pauses between words: [{from, to, gap}] read windows, gap the whole pause (s). */
function pauses(words, duration) {
  const L = SOUND_LEARN, out = [];
  const edges = [{ end: -Infinity }, ...words, { start: duration }];
  for (let i = 0; i + 1 < edges.length; i += 1) {
    const from = Math.max(0, edges[i].end + L.after), to = Math.min(duration, edges[i + 1].start - L.before);
    if (to - from >= L.minGap) out.push({ from, to, gap: edges[i + 1].start - Math.max(0, edges[i].end), before: edges[i + 1].start, after: edges[i].end });
  }
  return out;
}

/**
 * The voice-over-bed margin per section estimated from the mix alone: the bed
 * under a word is the mean level of the pauses near it (only those inside
 * words, so the open bed of long silences does not count), the voice is the
 * mix minus that. Same rows as voiceMargins (integrated, median and p10 of the
 * words' 400 ms margins).
 */
export function estimateMargins({ mix, rate, words, sections }) {
  const L = SOUND_LEARN, m = loudnessMeter(mix, rate), half = LEVELS.window / 2;
  const list = spoken(words);
  const duration = mix.length / rate;
  const reads = pauses(list, duration).filter((pause) => Number.isFinite(pause.after) && pause.before < duration && pause.gap < L.longGap).map((pause) => ({ at: (pause.from + pause.to) / 2, ms: m.meanSquare(pause.from, pause.to) }));
  if (!reads.length) return [];
  const mean = (items) => items.reduce((sum, item) => sum + item.ms, 0) / items.length;
  const all = mean(reads);
  return sections.flatMap((section) => {
    const inside = list.filter((word) => midOf(word) >= section.from && midOf(word) < section.to);
    if (!inside.length) return [];
    const rows = inside.map((word) => {
      const at = midOf(word);
      const near = reads.filter((read) => Math.abs(read.at - at) <= L.near);
      const bed = near.length ? mean(near) : all;
      const total = m.meanSquare(at - half, at + half);
      const voice = Math.max(total - bed, total * 1e-6);
      return { voice, bed, margin: Math.min(LEVELS.clearLu, lufs(voice) - lufs(bed)) };
    });
    const margins = rows.map((row) => row.margin);
    const integrated = lufs(rows.reduce((sum, row) => sum + row.voice, 0) / rows.length) - lufs(rows.reduce((sum, row) => sum + row.bed, 0) / rows.length);
    return [{ id: section.id, from: section.from, to: section.to, words: rows.length, integrated_lu: round(integrated), median_lu: round(quantile(margins, 0.5)), p10_lu: round(quantile(margins, 0.1)) }];
  });
}

/**
 * The duck around words: in each long pause, the open bed (`settle` s after a
 * phrase to `lead` s before the next) against the bed under the words (the
 * short pauses near it), and when the level crosses half way between them
 * (in gain). pre and post are in the shape LEVELS takes: the crossing less half
 * the attack (before a phrase) or half the release (after one).
 * → {depth_db, pre, post, n} (nulls when no pause is long enough)
 */
export function measureDucking({ mix, rate, words }) {
  const L = SOUND_LEARN, m = loudnessMeter(mix, rate), duration = mix.length / rate;
  const list = spoken(words);
  const all = pauses(list, duration);
  const short = all.filter((pause) => pause.gap < L.longGap && Number.isFinite(pause.after) && pause.before < duration);
  const env = (t) => m.meanSquare(t - L.frame / 2, t + L.frame / 2);
  const depth = [], leads = [], tails = [];
  for (const pause of all.filter((entry) => entry.gap >= L.longGap && Number.isFinite(entry.after) && entry.before < duration)) {
    const near = short.filter((entry) => Math.abs(entry.from - pause.from) <= L.near * 2);
    if (!near.length) continue;
    const down = near.reduce((sum, entry) => sum + m.meanSquare(entry.from, entry.to), 0) / near.length;
    const up = m.meanSquare(pause.after + L.settle, pause.before - L.lead);
    if (!(up > down * 1.26)) { depth.push(10 * Math.log10(Math.max(up, 1e-12) / Math.max(down, 1e-12))); continue; } // under 1 dB: no duck to time
    depth.push(10 * Math.log10(up / down));
    const mid = ((Math.sqrt(up) + Math.sqrt(down)) / 2) ** 2;
    let t = pause.before - L.step;
    while (t > pause.after + L.settle && env(t) < mid) t -= L.step;
    leads.push(pause.before - t);
    t = pause.after + L.step;
    while (t < pause.before - L.lead && env(t) < mid) t += L.step;
    tails.push(t - pause.after);
  }
  const lead = quantile(leads, 0.5), tail = quantile(tails, 0.5);
  return {
    depth_db: round(quantile(depth, 0.5), 2),
    pre: lead === null ? null : round(Math.max(0, lead - LEVELS.attack / 2), 2),
    post: tail === null ? null : round(Math.max(0, tail - LEVELS.release / 2), 2),
    n: leads.length
  };
}

/**
 * The bed per section, read in the pauses (median of 100 ms frames, so a hit
 * does not lift it): {id, from, to, bed_lufs, music: "in"|"out"|null}. A
 * section's bed `dropoutLu` under the median section's, or under `floorLufs`,
 * is out; one with under 0.3 s of pauses is unknown.
 */
export function sectionBeds({ mix, rate, words, sections }) {
  const L = SOUND_LEARN, m = loudnessMeter(mix, rate), duration = mix.length / rate;
  const quiet = pauses(spoken(words), duration);
  const rows = sections.map((section) => {
    const frames = [];
    for (const pause of quiet) for (let t = Math.max(pause.from, section.from); t + 0.1 <= Math.min(pause.to, section.to); t += 0.1) frames.push(m.meanSquare(t, t + 0.1));
    return { id: section.id, from: section.from, to: section.to, bed_lufs: frames.length >= 3 ? round(lufs(quantile(frames, 0.5)), 2) : null };
  });
  const median = quantile(rows.map((row) => row.bed_lufs), 0.5);
  return rows.map((row) => ({ ...row, music: row.bed_lufs === null ? null : row.bed_lufs < L.floorLufs || (sections.length > 1 && row.bed_lufs < median - L.dropoutLu) ? "out" : "in" }));
}

/** Momentary (400 ms) and short-term (3 s) loudness every 100 ms, above the −70 LUFS gate: p10/p50/p90 each. */
export function loudnessRanges(samples, rate) {
  const m = loudnessMeter(samples, rate), duration = samples.length / rate;
  const series = (window) => { const out = []; for (let t = window / 2; t <= duration - window / 2; t += 0.1) { const value = m.lufs(m.meanSquare(t - window / 2, t + window / 2)); if (value > -70) out.push(value); } return out; };
  const pick = (values) => (values.length ? { p10: round(quantile(values, 0.1), 2), p50: round(quantile(values, 0.5), 2), p90: round(quantile(values, 0.9), 2) } : null);
  return { momentary: pick(series(0.4)), short_term: pick(series(3)) };
}

/** Integrated loudness, loudness range and true peak by FFmpeg's EBU R128 meter. */
export function ebur128(file) {
  const run = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-filter_complex", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 28 });
  const text = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;
  const last = (re) => { const hit = [...text.matchAll(re)].at(-1)?.[1]; const value = Number(hit); return hit && Number.isFinite(value) ? value : null; };
  return { integrated_lufs: last(/\bI:\s*(-?[\d.]+)\s+LUFS/g), lra_lu: last(/\bLRA:\s*(-?[\d.]+)\s+LU\b/g), true_peak_dbtp: last(/\bPeak:\s*(-?[\d.]+)\s+dBFS/g) };
}

/**
 * Every sound measure of one soundtrack from samples. mix: mono floats at
 * `rate`; words: [{start, end}] (a transcript's, or speech spans); sections:
 * [{id, from, to}]; rhythm: analyzeRhythm's result (effects, beat, silences);
 * stems: {voice, bed} at `rate` from a separator, when there is one.
 */
export function measureSoundSamples({ mix, rate, words, sections, rhythm = null, stems = null }) {
  const duration = mix.length / rate;
  const margin = stems ? { source: "stems", sections: voiceMargins({ voice: stems.voice, bed: stems.bed, rate, words, sections }).sections.map(({ id, from, to, words: n, integrated_lu, median_lu, p10_lu }) => ({ id, from, to, words: n, integrated_lu, median_lu, p10_lu })) } : { source: "estimated", sections: estimateMargins({ mix, rate, words, sections }) };
  const beds = sectionBeds({ mix, rate, words, sections });
  const m = loudnessMeter(mix, rate);
  const list = spoken(words);
  const voiceLufs = list.length ? lufs(list.reduce((sum, word) => sum + m.meanSquare(word.start, word.end), 0) / list.length) : null;
  const quietFrames = [];
  for (const pause of pauses(list, duration)) for (let t = pause.from; t + 0.1 <= pause.to; t += 0.1) quietFrames.push(m.meanSquare(t, t + 0.1));
  const minutes = duration / 60;
  const types = {};
  for (const hit of rhythm?.sfx ?? []) types[hit.type] = (types[hit.type] ?? 0) + 1;
  return {
    duration_seconds: round(duration, 2),
    loudness: loudnessRanges(mix, rate),
    margin,
    sections: beds,
    ducking: list.length ? measureDucking({ mix, rate, words: list }) : null,
    ambience_floor_lu: voiceLufs !== null && quietFrames.length ? round(voiceLufs - lufs(quantile(quietFrames, 0.1)), 2) : null,
    effects: rhythm ? { per_minute: round((rhythm.sfx.length) / minutes, 2), types } : null,
    beat: rhythm ? { tempo_bpm: rhythm.tempo_bpm, beat_strength: rhythm.beat_strength } : null,
    silences: rhythm ? { per_minute: round(rhythm.near_silences.length / minutes, 2), p50_seconds: round(quantile(rhythm.near_silences.map(([a, b]) => b - a), 0.5), 2) } : null
  };
}

/** NARRATION.json's words: {words}, {segments: [{words}]} or a bare list. */
function transcriptWords(doc) {
  const list = Array.isArray(doc) ? doc : Array.isArray(doc?.words) ? doc.words : (doc?.segments ?? []).flatMap((segment) => segment.words ?? []);
  return spoken(list);
}

/**
 * One video: {id, audio, words: "transcript"|"detected", loudness, margin, sections, ...}.
 * video: {id, path, transcript?, sections?}; adapters.decode(file, rate) → Float32Array,
 * adapters.loudness(file) → ebur128's numbers, adapters.separate(file, rate) → {voice, bed} | null.
 */
export async function measureSoundVideo(video, adapters = {}) {
  const decode = adapters.decode ?? decodeMono;
  const R = SOUND_LEARN.rate;
  let mix;
  try { mix = decode(video.path, R); } catch { mix = null; }
  if (!mix?.length) return { id: video.id, audio: false };
  const duration = mix.length / R;
  let words = video.transcript ? transcriptWords(JSON.parse(await readFile(video.transcript, "utf8"))) : [];
  const source = words.length ? "transcript" : "detected";
  // A transcript's words are the speech no hit is looked for in (detection finds too few phrases under a dense bed).
  const rhythm = analyzeRhythm(await decode(video.path, AUDIO_RHYTHM.rate), words.length ? { speech: words.map((word) => [word.start - SOUND_LEARN.after, word.end + SOUND_LEARN.after]) } : {});
  // shortcut: with no transcript each detected speech phrase stands for one word, so the margin has fewer, longer windows; pass transcripts for per-word margins.
  if (!words.length) words = rhythm.speech.map(([start, end]) => ({ start, end }));
  const sections = video.sections?.length ? video.sections : [{ id: "all", from: 0, to: duration }];
  const stems = adapters.separate ? await adapters.separate(video.path, R) : null;
  const measured = measureSoundSamples({ mix, rate: R, words, sections, rhythm, stems });
  const loudness = (adapters.loudness ?? ebur128)(video.path);
  return { id: video.id, audio: true, words: source, ...measured, loudness: { ...loudness, ...measured.loudness } };
}

/**
 * The sound layer of a set: per-video measures, ranges, rule-or-habit counts
 * and the settings a kit's sound block takes. set: {dir, videos: [{id, path,
 * transcript?, sections?}]}. options.calibration: a `style calibrate` report
 * (its unreliable sound.* measures join ours).
 */
export async function learnSound(set, options = {}, adapters = {}) {
  const videos = [];
  for (const video of set.videos ?? []) videos.push(await measureSoundVideo(video, adapters));
  return soundLayer(videos, options);
}

/** A sound range's measure id (what calibration marks unreliable); effects_* are the sfx layer's (src/learn/sfx.js). */
export const soundMeasureOf = (key) => (/^effects_/.test(key) ? "sfx.effects" : /^margin_/.test(key) ? "sound.margin" : /lufs|_lu$|dbtp/.test(key) && !/^(ambience|duck)/.test(key) ? "sound.loudness" : { duck_depth_db: "sound.ducking", duck_pre: "sound.duck_timing", duck_post: "sound.duck_timing", sfx_per_min: "sound.effects", tempo_bpm: "sound.beat", silences_per_min: "sound.silences", ambience_floor_lu: "sound.ambience_floor", dropout: "sound.dropout" }[key]);

/** The layer section from per-video measures (pure). */
export function soundLayer(videos, { calibration = null } = {}) {
  const L = SOUND_LEARN;
  const heard = videos.filter((video) => video.audio);
  const of = heard.length;
  const estimated = heard.some((video) => video.margin?.source !== "stems");
  const unreliable = [...new Set([
    ...SOUND_UNRELIABLE,
    ...(estimated ? ["sound.margin"] : []),
    ...(calibration?.measures ?? []).filter((entry) => entry.status === "unreliable" && String(entry.measure).startsWith("sound.")).map((entry) => entry.measure)
  ])];
  const sections = heard.flatMap((video) => video.margin.sections);
  const ranges = {
    integrated_lufs: range(heard.map((video) => video.loudness.integrated_lufs)),
    lra_lu: range(heard.map((video) => video.loudness.lra_lu)),
    true_peak_dbtp: range(heard.map((video) => video.loudness.true_peak_dbtp)),
    momentary_p90_lufs: range(heard.map((video) => video.loudness.momentary?.p90)),
    short_term_spread_lu: range(heard.map((video) => (video.loudness.short_term ? video.loudness.short_term.p90 - video.loudness.short_term.p10 : null))),
    margin_integrated_lu: range(sections.map((row) => row.integrated_lu)),
    margin_median_lu: range(sections.map((row) => row.median_lu)),
    margin_p10_lu: range(sections.map((row) => row.p10_lu)),
    duck_depth_db: range(heard.map((video) => video.ducking?.depth_db)),
    duck_pre: range(heard.map((video) => video.ducking?.pre)),
    duck_post: range(heard.map((video) => video.ducking?.post)),
    sfx_per_min: range(heard.map((video) => video.effects?.per_minute)),
    tempo_bpm: range(heard.map((video) => video.beat?.tempo_bpm)),
    silences_per_min: range(heard.map((video) => video.silences?.per_minute)),
    ambience_floor_lu: range(heard.map((video) => video.ambience_floor_lu))
  };
  for (const key of Object.keys(ranges)) if (!ranges[key]) delete ranges[key];
  const measureOf = soundMeasureOf;
  const doubtful = (id) => restsOn(unreliable, id);
  const trusted = (key) => !doubtful(measureOf(key));

  const rules = [];
  const add = (id, says, count) => { if (of && count / of >= L.habit && !doubtful(id)) rules.push({ id, says, count, of, rule: count / of >= L.rule ? "rule" : "habit" }); };
  const loud = ranges.integrated_lufs?.p50;
  if (Number.isFinite(loud)) add("sound.loudness", `mastered within 2 LU of ${loud} LUFS`, heard.filter((video) => Math.abs(video.loudness.integrated_lufs - loud) <= 2).length);
  add("sound.bed", "a bed plays under the voice", heard.filter((video) => video.sections.some((row) => row.music === "in")).length);
  add("sound.dropout", "the music drops out for a whole section", heard.filter((video) => video.sections.some((row) => row.music === "out")).length);
  add("sound.ducking", "the bed ducks at least 3 dB under speech", heard.filter((video) => video.ducking?.depth_db >= 3).length);
  if (ranges.margin_integrated_lu) add("sound.margin", `the voice sits ${ranges.margin_integrated_lu.p10}–${ranges.margin_integrated_lu.p90} LU over the bed`, heard.filter((video) => video.margin.sections.every((row) => row.integrated_lu >= ranges.margin_integrated_lu.p10 - 1 && row.integrated_lu <= ranges.margin_integrated_lu.p90 + 1)).length);
  add("sound.beat", "a steady beat", heard.filter((video) => Number.isFinite(video.beat?.tempo_bpm)).length);
  for (const type of Object.keys(TYPE_FAMILIES).concat("typing")) add(`sound.effects.${type}`, `${type} effects`, heard.filter((video) => video.effects?.types?.[type]).length);

  // Settings in the shape the kit's sound block and the mix take (kit/core/sound/options.mjs, LEVELS, sound.music "out").
  const typeTotals = {};
  for (const video of heard) for (const [type, n] of Object.entries(video.effects?.types ?? {})) typeTotals[type] = (typeTotals[type] ?? 0) + n;
  const hits = Object.values(typeTotals).reduce((a, b) => a + b, 0);
  const hinted = soundFromAudio(heard.map((video) => ({ audio: true, integrated_lufs: video.loudness.integrated_lufs, sfx_per_min: video.effects?.per_minute, tempo_bpm: video.beat?.tempo_bpm })));
  const outs = heard.flatMap((video) => video.sections.filter((row) => row.music === "out").map((row) => round(((row.from + row.to) / 2) / video.duration_seconds, 2)));
  const settings = {
    loudness: { integrated_lufs: loud ?? null, true_peak_dbtp: ranges.true_peak_dbtp?.p90 ?? null },
    // Effects only when their measure is trusted: under a voice most hits are missed.
    ...(trusted("sfx_per_min") ? {
      sfx_density: hinted.sfx_density,
      // Families of the types that make up at least a tenth of the hits, most used first (typing plays as keystrokes).
      sfx_families: Object.entries(typeTotals).filter(([, n]) => n / hits >= 0.1).sort((a, b) => b[1] - a[1]).flatMap(([type]) => (type === "typing" ? ["keystroke"] : TYPE_FAMILIES[type] ?? []))
    } : {}),
    music: {
      ...(trusted("margin_integrated_lu") && ranges.margin_integrated_lu ? { target_lu: ranges.margin_integrated_lu.p50 } : {}),
      ...(trusted("tempo_bpm") && hinted.music?.bpm_range ? { bpm_range: hinted.music.bpm_range } : {})
    },
    ducking: Object.fromEntries([["pre", ranges.duck_pre?.p50], ["post", ranges.duck_post?.p50]].filter(([key, value]) => Number.isFinite(value) && trusted(`duck_${key}`))),
    // Where the set drops the music (`sound.music: "out"` on the scene there), as shares of the video's length.
    ...(trusted("dropout") ? { music_out: outs.sort((a, b) => a - b) } : {})
  };
  const notes = [
    estimated ? `margin estimated from the mix and word times (no stems): against our renders' true stems it is off by ${MARGIN_ESTIMATE.median_lu} LU (median), ${MARGIN_ESTIMATE.p90_lu} LU (p90), so it is unreliable` : "margin measured from separated stems",
    "the bed is music, ambience and effects together: a dropout means the whole bed went quiet",
    "whether the tempo follows on-screen action needs the picture (motion layer); not measured here"
  ];
  if (heard.some((video) => video.words === "detected")) notes.push("some videos had no transcript: speech phrases stood in for words");
  if (of < videos.length) notes.push(`${videos.length - of} of ${videos.length} videos have no audio`);
  return { schema: SOUND_LAYER_SCHEMA, videos: of, rules, ranges, unreliable, notes, settings, per_video: heard.map(({ id, words, duration_seconds, loudness, margin, sections, ducking, effects, beat, silences, ambience_floor_lu }) => ({ id, words, duration_seconds, loudness, margin, sections, ducking, effects, beat, silences, ambience_floor_lu })) };
}

// ---------------------------------------------------------------------------
// The known-stems mix (RFC §5.2): drawn in code, used by test/learn_sound.test.js
// and `style calibrate`. A pitched "voice" on word times over a noise bed
// ducked from the word times; 24 s in three 8 s sections.

export const DRAWN_MIX = (() => {
  const duration = 24, sections = [{ id: "s1", from: 0, to: 8 }, { id: "s2", from: 8, to: 16 }, { id: "s3", from: 16, to: 24 }], words = [];
  // Phrases of six 0.3 s words 0.2 s apart, a 1.6 s pause between phrases.
  for (let t = 0.4; t < duration - 3; t += 6 * 0.5 + 1.4) for (let i = 0; i < 6; i += 1) words.push({ text: `w${words.length}`, start: t + i * 0.5, end: t + i * 0.5 + 0.3 });
  return Object.freeze({ duration, sections, words });
})();

/** {voice, bed, mix} at `rate`: the bed ducked to `level` around words (LEVELS pre/post), and out over the `out` sections. */
export function drawnMix(rate, { level = 0.3, out = [] } = {}) {
  const { duration, sections, words } = DRAWN_MIX;
  const db = (value) => 10 ** (value / 20);
  const n = Math.round(duration * rate);
  const duck = wordDuck(words, { sections, depth: level, duration });
  let state = 7;
  const rand = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32 * 2 - 1; };
  const voice = new Float32Array(n), bed = new Float32Array(n), mix = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const t = i / rate;
    const word = words.find((entry) => t >= entry.start && t < entry.end);
    const shape = word ? Math.sin(Math.PI * (t - word.start) / (word.end - word.start)) : 0;
    voice[i] = db(-18) * shape * (Math.sin(2 * Math.PI * 180 * t) + 0.5 * Math.sin(2 * Math.PI * 360 * t) + 0.3 * Math.sin(2 * Math.PI * 900 * t));
    const silent = out.some((id) => { const s = sections.find((entry) => entry.id === id); return t >= s.from && t < s.to; });
    bed[i] = silent ? 0 : db(-24) * rand() * levelAt(duck, t);
    mix[i] = voice[i] + bed[i];
  }
  return { voice, bed, mix };
}

/** The sound measures on the drawn mix, as `style calibrate` checks: margin, ducking depth and timing, dropouts. */
export function soundCalibrationChecks(check, clip = "drawn-mix") {
  const R = SOUND_LEARN.rate, level = 0.3, { words, sections } = DRAWN_MIX;
  const { voice, bed, mix } = drawnMix(R, { level });
  const truth = voiceMargins({ voice, bed, rate: R, words, sections }).sections;
  const estimate = estimateMargins({ mix, rate: R, words, sections });
  const gaps = estimate.map((row) => round(Math.abs(row.integrated_lu - truth.find((entry) => entry.id === row.id).integrated_lu), 2));
  const duck = measureDucking({ mix, rate: R, words });
  const depth = -20 * Math.log10(level);
  const beds = sectionBeds({ mix: drawnMix(R, { out: ["s2"] }).mix, rate: R, words, sections }).map((row) => row.music);
  return [
    check("sound.margin", clip, "margin per section within 1 LU of the stems", gaps, gaps.length === truth.length && gaps.every((gap) => gap <= 1)),
    check("sound.ducking", clip, `duck depth within 1 dB of ${round(depth, 2)} dB`, duck.depth_db, Math.abs(duck.depth_db - depth) <= 1),
    check("sound.duck_timing", clip, `pre ${LEVELS.pre} s ± 0.05, post ${LEVELS.post} s ± 0.06`, { pre: duck.pre, post: duck.post }, Math.abs(duck.pre - LEVELS.pre) <= 0.05 && Math.abs(duck.post - LEVELS.post) <= 0.06),
    check("sound.dropout", clip, "the silent section out, the others in", beds, beds.join() === "in,out,in")
  ];
}
