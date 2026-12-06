// Levels in the mix (docs/LEARNED_STYLES_RFC.md §4.5, §9, §10.5): the
// voice-over-bed margin per section measured from stems at mix gain, ducking
// keyed from word times with the music level per section solved against the
// voice, and the picture lock that ties a sound plan to the cut it was made
// for. Pure: samples in, numbers out; no files, no ffmpeg.
//
// Loudness is K-weighted (ITU-R BS.1770) over 400 ms windows (momentary), so
// margins are in LU. A word's margin is the voice's momentary loudness minus
// the bed's (music + ambience + effects) over the window centred on the word.

import { hash32 } from './dsp.mjs';
import { cutScenes } from './directing.mjs';

export const LEVELS = Object.freeze({
  // The momentary window (BS.1770).
  window: 0.4,
  // A section whose p10 word margin is under this is a buried line (the bed or a hit covers words).
  buriedLu: 4,
  // A margin over this reads as "no bed" (a music-out section measures the voice over silence).
  clearLu: 60,
  // Where a solved bed sits under the voice while it speaks: the tutorial's set ran 5–10 dB, today's duck about 12.
  targetLu: 10,
  // The solved duck never goes deeper than this share (−30 dB) nor above 1.
  floor: 0.03,
  // Word-keyed duck: down `pre` s before a word, back up `post` s after it,
  // ramping over `attack` and `release`; gaps shorter than `bridge` stay ducked, so the bed never pumps.
  pre: 0.08,
  post: 0.18,
  attack: 0.12,
  release: 0.45,
  bridge: 0.45
});

const round3 = (value) => Math.round(value * 1000) / 1000;
const quantile = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1) + 0.5)))] : null);

/** A biquad over a Float64Array in place. */
function biquad(x, [b0, b1, b2, a0, a1, a2]) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i += 1) {
    const y = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y; x[i] = y;
  }
  return x;
}

/** BS.1770 K-weighting (the +4 dB high shelf at 1.5 kHz, then the 38 Hz high-pass) at any rate. */
export function kWeight(samples, rate) {
  const out = Float64Array.from(samples);
  const shelf = (() => {
    const A = 10 ** (4 / 40), w = 2 * Math.PI * 1500 / rate, c = Math.cos(w), alpha = Math.sin(w) / (2 / Math.SQRT2), s = 2 * Math.sqrt(A) * alpha;
    return [A * ((A + 1) + (A - 1) * c + s), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - s), (A + 1) - (A - 1) * c + s, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - s];
  })();
  const highpass = (() => {
    const w = 2 * Math.PI * 38 / rate, c = Math.cos(w), alpha = Math.sin(w) / (2 * 0.5);
    return [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + alpha, -2 * c, 1 - alpha];
  })();
  return biquad(biquad(out, shelf), highpass);
}

/** A loudness meter over mono samples: loudness(from, to) in LUFS (−120 for silence). */
export function loudnessMeter(samples, rate) {
  const weighted = kWeight(samples, rate);
  const sums = new Float64Array(weighted.length + 1);
  for (let i = 0; i < weighted.length; i += 1) sums[i + 1] = sums[i] + weighted[i] * weighted[i];
  const meanSquare = (from, to) => {
    const a = Math.max(0, Math.min(weighted.length, Math.round(from * rate)));
    const b = Math.max(a + 1, Math.min(weighted.length, Math.round(to * rate)));
    return b > weighted.length ? 0 : (sums[b] - sums[a]) / (b - a);
  };
  const lufs = (ms) => (ms > 1e-12 ? -0.691 + 10 * Math.log10(ms) : -120);
  return {
    meanSquare,
    lufs,
    loudness: (from, to) => lufs(meanSquare(from, to)),
    /** Momentary loudness (400 ms) centred on t. */
    momentary: (t) => lufs(meanSquare(t - LEVELS.window / 2, t + LEVELS.window / 2))
  };
}

/** The sections a margin is measured in: the track-0 scenes, or the whole video as one. */
export function soundSections(story, duration) {
  const scenes = cutScenes(story);
  return scenes.length ? scenes.map((scene) => ({ id: scene.id, from: Number(scene.start), to: Number(scene.end) })) : [{ id: 'all', from: 0, to: duration }];
}

const spoken = (words) => (Array.isArray(words) ? words : []).filter((word) => Number.isFinite(Number(word?.start)) && Number.isFinite(Number(word?.end)) && Number(word.end) > Number(word.start));
const sectionOf = (sections, t) => sections.find((section) => t >= section.from && t < section.to) ?? sections.at(-1);

/**
 * The voice-over-bed margin per section from stems at mix gain. voice and bed
 * are mono sample arrays at `rate` (bed: music + ambience + effects summed).
 * Each section gets its integrated margin (energy over its word windows), the
 * median and p10 of its words' momentary margins, and its worst word. A
 * section whose p10 is under `buried` LU fails with the buried words' span.
 * Returns {sections, errors}.
 */
export function voiceMargins({ voice, bed, rate, words, sections, buried = LEVELS.buriedLu }) {
  const v = loudnessMeter(voice, rate);
  const b = loudnessMeter(bed, rate);
  const half = LEVELS.window / 2;
  const rows = [];
  const errors = [];
  for (const section of sections) {
    const inside = spoken(words).filter((word) => { const mid = (Number(word.start) + Number(word.end)) / 2; return mid >= section.from && mid < section.to; });
    if (!inside.length) continue;
    const margins = inside.map((word) => {
      const at = (Number(word.start) + Number(word.end)) / 2;
      return { at: round3(at), start: Number(word.start), end: Number(word.end), text: String(word.text ?? word.word ?? ''), margin: Math.min(LEVELS.clearLu, v.momentary(at) - b.momentary(at)), voice: v.meanSquare(at - half, at + half), bed: b.meanSquare(at - half, at + half) };
    });
    const sorted = margins.map((entry) => entry.margin).sort((x, y) => x - y);
    const p10 = quantile(sorted, 0.1);
    const integrated = v.lufs(margins.reduce((sum, entry) => sum + entry.voice, 0) / margins.length) - b.lufs(margins.reduce((sum, entry) => sum + entry.bed, 0) / margins.length);
    const worst = margins.reduce((low, entry) => (entry.margin < low.margin ? entry : low));
    const ok = p10 >= buried;
    // The buried line: the run of words under the threshold around the worst one.
    let first = margins.indexOf(worst), last = first;
    while (first > 0 && margins[first - 1].margin < buried) first -= 1;
    while (last < margins.length - 1 && margins[last + 1].margin < buried) last += 1;
    const line = { from: round3(margins[first].start), to: round3(margins[last].end), text: margins.slice(first, last + 1).map((entry) => entry.text).join(' ') };
    rows.push({ id: section.id, from: section.from, to: section.to, words: margins.length, integrated_lu: round3(integrated), median_lu: round3(quantile(sorted, 0.5)), p10_lu: round3(p10), worst: { at: worst.at, text: worst.text, margin_lu: round3(worst.margin) }, ...(ok ? {} : { buried: line }), ok });
    if (!ok) errors.push(`voice buried at ${line.from}–${line.to} s ("${line.text}") in ${section.id}: the voice is ${round3(worst.margin)} LU over the bed there (p10 ${round3(p10)} LU), wants ${buried} LU or more; lower the bed or the effect on it`);
  }
  return { sections: rows, errors };
}

/**
 * The music level per section, solved against the voice: the share of the
 * bed's level under speech that puts it `target` LU under the voice in that
 * section (clamped to [floor, 1]). voice and music are mono samples as they
 * enter the mix (music at its volume). A section without words keeps 1.
 * Returns [{id, level, voice_lufs, music_lufs}].
 */
export function solveSectionLevels({ voice, music, rate, words, sections, target = LEVELS.targetLu }) {
  const v = loudnessMeter(voice, rate);
  const m = loudnessMeter(music, rate);
  const half = LEVELS.window / 2;
  return sections.map((section) => {
    const inside = spoken(words).filter((word) => Number(word.start) >= section.from && Number(word.start) < section.to);
    if (!inside.length) return { id: section.id, level: 1, voice_lufs: null, music_lufs: null };
    const windows = inside.map((word) => (Number(word.start) + Number(word.end)) / 2);
    const voiceLufs = v.lufs(windows.reduce((sum, at) => sum + v.meanSquare(at - half, at + half), 0) / windows.length);
    const musicLufs = m.lufs(windows.reduce((sum, at) => sum + m.meanSquare(at - half, at + half), 0) / windows.length);
    const level = musicLufs <= -119 ? 1 : Math.min(1, Math.max(LEVELS.floor, 10 ** ((voiceLufs - target - musicLufs) / 20)));
    return { id: section.id, level: round3(level), voice_lufs: round3(voiceLufs), music_lufs: round3(musicLufs) };
  });
}

/**
 * The bed's duck as a level curve [[seconds, level]] keyed from the words:
 * down to its section's level `pre` s before a phrase, back up `post` s after
 * it; words closer than `bridge` share one phrase. levels: [{id, level}] per
 * section (solveSectionLevels), or depth: one level for every section.
 * Empty when nothing ducks.
 */
export function wordDuck(words, { sections, levels = null, depth = null, duration }) {
  const L = LEVELS;
  const levelOf = (t) => {
    if (depth !== null && depth !== undefined) return Math.min(1, Math.max(L.floor, Number(depth)));
    const section = sectionOf(sections, t);
    return levels?.find((entry) => entry.id === section?.id)?.level ?? 1;
  };
  const phrases = [];
  for (const word of spoken(words).sort((a, b) => Number(a.start) - Number(b.start))) {
    const start = Number(word.start), end = Number(word.end);
    const last = phrases.at(-1);
    if (last && start - last.end < L.bridge) last.end = Math.max(last.end, end);
    else phrases.push({ start, end });
  }
  const points = [[0, 1]];
  for (const { start, end } of phrases) {
    const level = round3(levelOf(start));
    if (level >= 1) continue;
    const down = Math.max(0, start - L.pre);
    const up = end + L.post;
    // A phrase at the very start begins ducked.
    if (down - L.attack <= 0) points[0] = [0, level];
    else points.push([round3(down - L.attack), 1]);
    points.push([round3(down), level], [round3(up), level], [round3(up + L.release), 1]);
  }
  // Time order strictly increasing: a short pause cuts the release short, so the bed only half blooms there.
  const out = [];
  for (const point of points) {
    while (out.length && out.at(-1)[0] >= point[0]) out.pop();
    out.push(point);
  }
  const end = round3(levelAt(out, duration));
  const clipped = [...out.filter(([t]) => t < duration), [round3(duration), end]];
  return clipped.every(([, level]) => level === 1) ? [] : clipped;
}

/** A [[t, level]] curve's level at t (straight lines between points, held at the ends). */
export function levelAt(points, t) {
  if (!points.length) return 1;
  if (t <= points[0][0]) return points[0][1];
  for (let i = 0; i < points.length - 1; i += 1) {
    const [a, la] = points[i], [b, lb] = points[i + 1];
    if (t <= b) return la + (lb - la) * (t - a) / (b - a || 1);
  }
  return points.at(-1)[1];
}

/**
 * The picture lock: a hash of the resolved story's cut (duration, fps and
 * every scene as resolved, audio aside). A sound plan records it; a plan
 * whose lock differs from the story's was made for another cut.
 */
export function pictureLock(story) {
  const picture = JSON.stringify({ duration: story?.resolved?.duration ?? story?.format?.duration ?? null, fps: story?.resolved?.fps ?? story?.format?.fps ?? null, scenes: story?.scenes ?? [] });
  return `${hash32(`a|${picture}`).toString(16).padStart(8, '0')}${hash32(`b|${picture}`).toString(16).padStart(8, '0')}`;
}

/** Throws when a recorded picture lock is not the story's. A plan with no lock (made before locks) passes. */
export function checkPictureLock(story, recorded, { what = 'the sound plan' } = {}) {
  if (!recorded) return;
  const now = pictureLock(story);
  if (recorded !== now) throw new Error(`${what} is stale: it was made for picture lock ${recorded}, and the story is now ${now} (the cut changed since); rebuild the sound for this cut`);
}
