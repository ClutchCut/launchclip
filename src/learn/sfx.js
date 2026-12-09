// The sfx layer of `style learn`: the sound effects of a set, what they are,
// what in our free library plays each, and where they land against the
// staging (cuts, camera moves, on-screen action, words), kept as the kit's
// sfx.json. Measurements only: the audio is decoded into memory and dropped.
//
//   detectEffects(samples, {words})        → {events, rhythm}: effects in and out of speech, typed
//   alignEffects(events, staging, {fps})   → each event's anchor (cut, move, action, word) and lead in frames
//   measureSfxVideo(video, adapters)       → one video's events, anchors and ambience beds
//   sfxLayer(videos)                       → families with rates, alignment rules with counts, ambience per place type
//   learnSfx(set, context, adapters)       → {data: the layer, notes, unreliable} (the kit contract)
//   placeLearnedEffects(cues, story, sfx)  → the build's cues with the kit's placement rules applied
//
// Separation: references have no stems and no local separation model ships,
// so effects are found twice: outside speech by analyzeRhythm (its onsets on
// the percussive part, off the beat), and inside speech on the residual after
// the voice band (SFX_LEARN.voiceBand) is taken out of the percussive part.
// A pitched effect inside the voice band under a word (a ding, a pop) is
// mostly missed there: the planted-effects test measures how much.
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { AMBIENCE_BEDS, SFX_FAMILY_NAMES } from "@launchclip/core/sound/options.mjs";
import { decodeMono } from "../scripts/build-mix.mjs";
import { percussiveSpectra } from "../scripts/audio-features.mjs";
import { AUDIO_RHYTHM, analyzeRhythm, stft } from "../render_audio_analysis.js";
import { sfxFeatures, sfxType } from "../sfx/classify.js";
import { unitHash } from "../sfx/library.js";
import { breakdownLabels } from "./script.js";
import { HABIT_SHARE, RULE_SHARE, restsOn } from "./shares.js";

export const SFX_LAYER_SCHEMA = "launchclip.sfx-layer.v1";

export const SFX_LEARN = Object.freeze({
  // Under a word, onsets are read outside this band (Hz): the voice's fundamentals and formants.
  voiceBand: [70, 5000],
  pad: 0.1, // a word's span grows this much each side (s)
  strength: 4, // in speech: onset ÷ local 90th percentile over ±1 s (analyzeRhythm takes 3 outside)
  floorDb: -30, // louder than the loudest frame minus this
  gap: 0.1, // effects at least this far apart (s)
  sibilant: 0.8, held: 0.15, // under a word, new energy with under 5% below the voice band that is this bright (share above 4 kHz) or this short (s) is a consonant
  lookBack: 0.14, // the bed an effect rises from: the median spectrum this long before it (s)
  glide: 4, // a tonal event whose pitch moves this many semitones in 0.3 s is a boing
  swellDb: 12, startDb: 30, swellMin: 0.25, riserMin: 0.5, riserMax: 2, riserRising: 0.7, // a swell: 12 dB over its sides, up 0.25 s; rising 0.5–2 s (most steps up), a riser
  // An effect is on a cut, move or action within `near` s, else on a word start within `onWord` s.
  near: 0.25, onWord: 0.1,
  fps: 30, // lead and lag are counted in frames of this rate
  ruleShare: 0.25, // a placement rule: at least this share of the anchors carries the family (and two of them)
  bedSilentLufs: -55, bedMusicLufs: -40, // a bed quieter than this is none; louder, or tonal, it is music
  rule: RULE_SHARE, habit: HABIT_SHARE
});

// How often the classifier's type is the right row on our own kit (test/fixtures/sfx-classify-baseline.json:
// of the sounds typed T whose family has a type, the share whose family is T). Typing borrows click's.
export const TYPE_PRECISION = Object.freeze({ whoosh: 0.97, ding: 0.91, click: 0.92, impact: 0.56, pop: 0.19, hit: 0, typing: 0.92 });
// A type → the library family that plays it; hit has no family (it is a gap with a recipe).
// The detector against known answers. quiet: the planted-effects soundtrack (test/fixtures/sfx-planted.mjs: voice
// over a low bed). music: 25 of our own renders with a synth bed, their planned cues (qa/sfx.json) as truth, ±0.15 s.
export const SFX_DETECTION = Object.freeze({ quiet: { planted: 11, found: 11, false: 0 }, music: { renders: 25, detections: 1064, precision: 0.09 } });
const TYPE_FAMILY = Object.freeze({ whoosh: "whoosh", ding: "ding", impact: "impact", click: "click", pop: "pop", typing: "keystroke", hit: null });
export const ANCHOR_KINDS = Object.freeze(["cut", "move", "action", "word"]);

const R = AUDIO_RHYTHM;
const HOP = R.hop / R.rate, BIN = R.rate / R.nFft;
const round = (value, places = 3) => (Number.isFinite(value) ? Math.round(value * 10 ** places) / 10 ** places : null);
const quantile = (values, q) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1) + 0.5)))] : null;
};
const range = (values) => {
  const list = values.filter(Number.isFinite);
  return list.length ? { p10: round(quantile(list, 0.1), 2), p50: round(quantile(list, 0.5), 2), p90: round(quantile(list, 0.9), 2), n: list.length } : null;
};
const median = (rows, k) => { const v = rows.map((row) => row[k]).sort((a, b) => a - b); return v[v.length >> 1] ?? 0; };

/** A synthesis sketch for an effect no library family plays (from its measures). */
function recipe({ type, decay_seconds: decay, centroid_hz: centroid, tonality }) {
  return tonality > 15 ? `a tone near ${centroid} Hz, ${decay} s decay` : `${type === "hit" ? "a" : "a " + type} noise burst band-passed at ${centroid} Hz, ${decay} s decay`;
}

/** The family of an event from its type and pitch glide → {family, confidence, source: "library"|"synthesis", recipe?}. */
function familyOf(event) {
  const family = event.glide >= SFX_LEARN.glide && event.tonality > 15 ? "boing" : event.type === "riser" ? "riser" : TYPE_FAMILY[event.type];
  const precision = event.type === "riser" ? 0.5 : TYPE_PRECISION[event.type] ?? 0;
  const confidence = round(precision * Math.min(1, (event.strength ?? 0) / (2 * SFX_LEARN.strength)), 2);
  if (family && SFX_FAMILY_NAMES.includes(family)) return { family, confidence, source: "library" };
  return { family: event.type, confidence, source: "synthesis", recipe: recipe(event), gap: true };
}

/** Semitones the dominant bin moves over the 0.3 s after frame f of spectra D (frames within 20 dB of their peak). */
function glideOf(D, f) {
  const end = Math.min(D.length, f + Math.round(0.3 / HOP));
  const rows = [];
  for (let g = f; g < end; g += 1) { let top = 1; for (let k = 2; k < D[g].length; k += 1) if (D[g][k] > D[g][top]) top = k; rows.push({ k: top, e: D[g][top] }); }
  const loud = Math.max(...rows.map((row) => row.e), 0);
  const ks = rows.filter((row) => row.e > loud * 0.1).map((row) => row.k * BIN).filter((hz) => hz > 80);
  return ks.length >= 3 ? round(12 * Math.log2(Math.max(...ks) / Math.min(...ks)), 1) : 0;
}

/**
 * The effects of mono samples at AUDIO_RHYTHM.rate. words: [{start, end}]
 * (a transcript's; else analyzeRhythm finds speech phrases). → {events:
 * [{at, type, family, confidence, source, recipe?, in_speech, strength, glide,
 * ...measures}], rhythm}
 */
export function detectEffects(samples, { words = [] } = {}) {
  const L = SFX_LEARN;
  const speechIn = words.length ? words.map((word) => [word.start - L.pad, word.end + L.pad]) : null;
  const rhythm = analyzeRhythm(samples, speechIn ? { speech: speechIn } : {});
  const spectra = stft(samples);
  const frames = spectra.length;
  if (frames < 8) return { events: [], rhythm };
  const speech = rhythm.speech;
  const inSpeech = (t) => speech.some(([a, b]) => t >= a && t <= b);
  const lo = Math.floor(L.voiceBand[0] / BIN), hi = Math.ceil(L.voiceBand[1] / BIN), hf = Math.round(4000 / BIN), low = lo;
  const percussive = percussiveSpectra(spectra);
  const level = percussive.map((s) => { let sum = 0; for (let k = 0; k < s.length; k += 1) if (k < lo || k > hi) sum += s[k]; return Math.log1p(sum); });
  const onset = level.map((value, f) => (f ? Math.max(0, value - level[f - 1]) : 0));
  const db = spectra.map((s) => 10 * Math.log10(s.reduce((sum, v) => sum + v * v, 0) + 1e-12));
  const outside = spectra.map((s) => { let sum = 0; for (let k = 0; k < s.length; k += 1) if (k < lo || k > hi) sum += s[k] * s[k]; return sum; });
  // How long the level outside the voice band stays within 10 dB of its peak from frame f (s): a consonant is short.
  const held = (f) => { const peak = Math.max(...outside.slice(f, f + 6)); let g = f; while (g < frames && outside[g] > peak / 10) g += 1; return (g - f) * HOP; };
  const loudest = Math.max(...db), radius = Math.round(1 / HOP), back = Math.max(2, Math.round(L.lookBack / HOP));
  const timeOf = (f) => f * HOP + R.onsetLead;
  // The new energy from frame f on: each bin less the median of the frames `lookBack` before it (the voice and bed carry on).
  // Under a word only the residual outside the voice band counts (the voice moves from syllable to syllable).
  const rising = (f, span, speaking = false) => {
    const base = Float64Array.from({ length: spectra[0].length }, (_, k) => median(spectra.slice(Math.max(0, f - back), Math.max(f - back + 1, f - 1)).map((s) => ({ v: s[k] })), "v"));
    return spectra.slice(f, Math.min(frames, f + span)).map((s) => s.map((v, k) => (speaking && k >= lo && k <= hi ? 0 : Math.max(0, v - base[k]))));
  };
  const typed = (D, extra) => {
    const dbD = D.map((s) => 10 * Math.log10(s.reduce((sum, v) => sum + v * v, 0) + 1e-12));
    const measures = sfxFeatures(D, dbD, 0, { binHz: BIN, hopSeconds: HOP, window: R.typeWindow, decayDb: R.decayDb });
    return { type: sfxType(measures), ...measures, glide: glideOf(D, 0), ...extra };
  };
  const events = [];
  // Outside speech: analyzeRhythm's effects, typed again on the rise from the bed (and their glide).
  for (const hit of rhythm.sfx) {
    const f = Math.max(0, Math.round((hit.at_seconds - R.onsetLead) / HOP));
    const again = typed(rising(f, 60), { at: hit.at_seconds, strength: hit.strength, in_speech: false });
    events.push({ ...again, type: hit.type === "typing" ? "typing" : again.type });
  }
  // Inside speech: onsets of the residual, with consonants (bright with no low end) left out.
  const candidates = [];
  for (let f = 1; f < frames - 1; f += 1) {
    const t = timeOf(f);
    if (!inSpeech(t) || !(onset[f] > 0 && onset[f] >= onset[f - 1] && onset[f] > onset[f + 1])) continue;
    const ratio = onset[f] / (quantile(onset.slice(Math.max(0, f - radius), f + radius + 1), 0.9) + 1e-9);
    if (ratio < L.strength || Math.max(...db.slice(f, f + 10)) < loudest + L.floorDb) continue;
    if (rhythm.beats.some((beat) => Math.abs(beat - t) < R.sfxBeatGap)) continue;
    candidates.push({ f, t, ratio });
  }
  const kept = [];
  for (const c of candidates.sort((a, b) => b.ratio - a.ratio)) if (!kept.some((o) => Math.abs(o.t - c.t) < L.gap) && !events.some((e) => Math.abs(e.at - c.t) < L.gap)) kept.push(c);
  for (const { f, t, ratio } of kept) {
    const D = rising(f, 60, true);
    let total = 0, high = 0, bottom = 0;
    for (const s of D.slice(0, Math.round(R.typeWindow / HOP))) for (let k = 1; k < s.length; k += 1) { const e = s[k] ** 2; total += e; if (k >= hf) high += e; if (k < low) bottom += e; }
    // A consonant: bright, no low end, and short. An effect under a word has a low end or lasts.
    if (total && bottom / total < 0.05 && (high / total > L.sibilant || held(f) < L.held)) continue;
    const event = typed(D, { at: round(t), strength: round(Math.min(ratio, 99), 2), in_speech: true });
    // With the voice band gone the residual's centroid sits between its two ends: mostly low end is an impact.
    events.push(bottom / total >= 0.5 ? { ...event, type: "impact" } : event);
  }
  // Swells: a whoosh or riser rises rather than strikes, so the onsets miss most of them. On the level (outside the
  // voice band under words; 50 ms frames), a peak `swellDb` over the frames either side that stays up `swellMin` s: rising
  // `riserMin` s or more it is a riser (at its top, where it lands), else an effect from where it starts to rise.
  const step = Math.max(1, Math.round(0.05 / HOP)), dt = step * HOP, out = [];
  // Outside speech the whole band counts (our own whooshes keep most of their energy under 5 kHz).
  const full = spectra.map((s) => s.reduce((sum, v) => sum + v * v, 0));
  for (let f = 0; f + step <= frames; f += step) out.push(10 * Math.log10((inSpeech(timeOf(f)) ? outside : full).slice(f, f + step).reduce((a, b) => a + b, 0) / step + 1e-12));
  const top = Math.max(...out), reach = Math.round(L.riserMax / dt);
  for (let e = 1; e + 1 < out.length; e += 1) {
    if (!(out[e] >= out[e - 1] && out[e] > out[e + 1]) || out[e] < top + L.floorDb) continue;
    let s = e, a = e;
    while (s > 0 && e - s <= reach && out[s] > out[e] - L.swellDb) s -= 1;
    while (a + 1 < out.length && out[a] > out[e] - L.swellDb) a += 1;
    if (out[s] > out[e] - L.swellDb || out[a] > out[e] - L.swellDb || (a - s) * dt < L.swellMin) continue;
    while (s > 0 && out[s - 1] < out[s] - 0.5 && out[s - 1] > out[e] - L.startDb) s -= 1; // back down the ramp, to startDb under the top
    const rise = (e - s) * dt, start = round((s + 1) * dt);
    const climbing = out.slice(s, e + 1).filter((v, i, all) => i && v > all[i - 1]).length >= L.riserRising * (e - s);
    if (rise >= L.riserMin && climbing) {
      const at = round((e + 1) * dt);
      if (!events.some((ev) => ev.type === "riser" && Math.abs(ev.at - at) < 0.3)) events.push({ type: "riser", at, rise_seconds: round(rise, 2), strength: round((out[e] - out[s]) / 3, 2), in_speech: inSpeech(at), glide: 0, tonality: 0 });
    } else if (!events.some((ev) => Math.abs(ev.at - start) < 0.3)) {
      const f = Math.round(start / HOP);
      events.push(typed(rising(f, 60, inSpeech(start)), { at: start, strength: round((out[e] - out[s]) / 3, 2), in_speech: inSpeech(start), swell: true }));
    }
  }
  events.sort((a, b) => a.at - b.at);
  return { events: events.map((event) => ({ ...event, ...familyOf(event) })), rhythm };
}

/**
 * Each event's anchor: the nearest cut, camera move or action within `near`
 * s (in that order on a tie), else a word start within `onWord` s. lead_frames
 * is how far the effect comes before its anchor (negative: after).
 * staging: {cut: [s], move: [s], action: [s], word: [s]}.
 */
export function alignEffects(events, staging, { fps = SFX_LEARN.fps } = {}) {
  const L = SFX_LEARN;
  return events.map((event) => {
    const at = event.at;
    let best = null;
    for (const kind of ANCHOR_KINDS) {
      const within = kind === "word" ? L.onWord : L.near;
      if (kind === "word" && best) break;
      for (const t of staging[kind] ?? []) {
        const d = Math.abs(t - at);
        if (d <= within && (!best || d < best.d - 1e-9)) best = { kind, t, d };
      }
    }
    return { ...event, on: best?.kind ?? null, ...(best ? { lead_frames: Math.round((best.t - at) * fps) } : {}) };
  });
}

/** shots.json (story and shots layer) as staging: shot starts are cuts, camera moves and actions their times, places per shot. */
export function stagingFromShots(doc) {
  const shots = Array.isArray(doc?.shots) ? doc.shots : [];
  const times = (list) => (Array.isArray(list) ? list : []).map((entry) => Number(entry?.at ?? entry?.start ?? entry)).filter(Number.isFinite);
  return {
    cut: shots.map((shot) => Number(shot.start)).filter((t) => t > 0),
    move: shots.flatMap((shot) => times(shot.camera_moves ?? shot.moves)),
    action: shots.flatMap((shot) => times(shot.actions ?? shot.cues)),
    places: shots.map((shot) => ({ from: Number(shot.start), to: Number(shot.end), type: shot.place_type ?? shot.place ?? shot.type ?? "shot" })).filter((p) => p.to > p.from)
  };
}

/** The motion record's events (src/learn/motion.js measureMotion) as staging; places are its shots by type. */
export function stagingFromRecord(record) {
  const cuts = record?.events?.cuts ?? [];
  const edges = [0, ...cuts, record?.duration_seconds ?? Infinity];
  const types = record?.shots?.types ?? [];
  const moves = record?.events?.moves ?? [];
  // A motion burst is action when no cut or camera move explains it.
  const action = (record?.events?.bursts ?? []).filter((t) => ![...cuts, ...moves].some((u) => Math.abs(u - t) <= SFX_LEARN.near));
  return { cut: cuts, move: moves, action, places: edges.slice(1).map((to, i) => ({ from: edges[i], to, type: types[i] ?? "shot" })) };
}

/**
 * The ambience bed per place: the level and spectrum in the stretches no word
 * or effect touches (100 ms frames) → [{type, bed, lufs}] with bed one of
 * AMBIENCE_BEDS (room-tone: lows; wind: broadband air), "music" when tonal,
 * "none" when silent.
 */
export function ambienceBeds(samples, rate, { places, words = [], events = [] }) {
  const L = SFX_LEARN, n = Math.round(0.1 * rate), busy = (t) => words.some((w) => t >= w.start - 0.1 && t <= w.end + 0.1) || events.some((e) => t >= e.at - 0.1 && t <= e.at + 0.6);
  return places.map((place) => {
    const frames = [];
    for (let t = place.from; t + 0.1 <= Math.min(place.to, samples.length / rate); t += 0.1) if (!busy(t)) frames.push(samples.subarray(Math.round(t * rate), Math.round(t * rate) + n));
    if (frames.length < 3) return { type: place.type, bed: null, lufs: null };
    const ms = frames.map((f) => f.reduce((sum, v) => sum + v * v, 0) / f.length);
    const lufs = -0.691 + 10 * Math.log10(quantile(ms, 0.5) + 1e-12);
    if (lufs < L.bedSilentLufs) return { type: place.type, bed: "none", lufs: round(lufs, 1) };
    const spectra = stft(Float32Array.from(frames.slice(0, 40).flatMap((f) => [...f])), { nFft: 1024, hop: 1024 });
    const sum = new Float64Array(513);
    for (const s of spectra) for (let k = 0; k < 513; k += 1) sum[k] += s[k] ** 2;
    const bin = rate / 1024, total = sum.reduce((a, b) => a + b, 0) || 1;
    const centroid = sum.reduce((a, v, k) => a + v * k * bin, 0) / total;
    const amp = [...sum].map(Math.sqrt), tonality = Math.max(...amp) / (amp.reduce((a, b) => a + b, 0) / amp.length);
    const bed = tonality > 25 || lufs > L.bedMusicLufs ? "music" : centroid < 500 ? "room-tone" : "wind";
    return { type: place.type, bed: bed === "music" || AMBIENCE_BEDS.includes(bed) ? bed : null, lufs: round(lufs, 1) };
  });
}

/** NARRATION.json's or Whisper's words → [{start, end}]. */
function wordsOf(doc) {
  const list = Array.isArray(doc) ? doc : Array.isArray(doc?.words) ? doc.words : (doc?.segments ?? []).flatMap((segment) => segment.words ?? []);
  return list.map((w) => ({ start: Number(w.start), end: Number(w.end) })).filter((w) => Number.isFinite(w.start) && w.end > w.start).sort((a, b) => a.start - b.start);
}

/**
 * One video: {id, audio, duration_seconds, events (aligned), anchors: {kind: n}, beats, beds}.
 * video: {id, path, transcript?, breakdown?, shots? (a shots.json), record? (measureMotion's)}.
 * adapters.decode(file, rate) → Float32Array; adapters.gate (sfxGate's shape) tags each onset.
 */
export async function measureSfxVideo(video, adapters = {}) {
  const decode = adapters.decode ?? decodeMono;
  let samples;
  try { samples = await decode(video.path, R.rate); } catch { samples = null; }
  if (!samples?.length) return { id: video.id, audio: false };
  const duration = samples.length / R.rate;
  const words = video.transcript ? wordsOf(JSON.parse(await readFile(video.transcript, "utf8"))) : [];
  const found = detectEffects(samples, { words }), rhythm = found.rhythm;
  // adapters.gate(samples, rate) → (event) → false (not an effect: a note, a voice), true, or fields to replace (its family, confidence).
  const gate = adapters.gate ? await adapters.gate(samples, R.rate) : null;
  const events = [];
  for (const event of found.events) { const verdict = gate ? await gate(event) : true; if (verdict) events.push(verdict === true ? event : { ...event, ...verdict }); }
  // The staging: shots.json when the story and shots layer wrote one, else the motion record's cuts, moves and bursts.
  const shots = video.shots && existsSync(video.shots) ? stagingFromShots(JSON.parse(await readFile(video.shots, "utf8"))) : null;
  const staging = { ...stagingFromRecord(video.record ?? { duration_seconds: duration }), ...(shots ?? {}) };
  staging.word = (words.length ? words.map((w) => w.start) : rhythm.speech.map(([a]) => a));
  const aligned = alignEffects(events, staging);
  const beats = video.breakdown && existsSync(video.breakdown) ? breakdownLabels(JSON.parse(await readFile(video.breakdown, "utf8"))).beats ?? [] : [];
  const beds = ambienceBeds(samples, R.rate, { places: staging.places?.length ? staging.places : [{ from: 0, to: duration, type: "all" }], words: words.length ? words : rhythm.speech.map(([start, end]) => ({ start, end })), events: aligned });
  return {
    id: video.id, audio: true, duration_seconds: round(duration, 2), staging: shots ? "shots.json" : video.record ? "motion" : "none",
    music: beds.some((b) => b.bed === "music"), events: aligned, anchors: Object.fromEntries(ANCHOR_KINDS.map((kind) => [kind, staging[kind]?.length ?? 0])),
    beats: beats.filter((beat) => Number.isFinite(beat.start)).sort((a, b) => a.start - b.start), beds
  };
}

/** Effects per minute in each beat (role) of one video → {role: per_minute}. */
function perBeat(video) {
  const out = {};
  video.beats.forEach((beat, i) => {
    const end = video.beats[i + 1]?.start ?? video.duration_seconds;
    if (!(end > beat.start)) return;
    const n = video.events.filter((e) => e.at >= beat.start && e.at < end).length;
    (out[beat.role] ??= []).push(n * 60 / (end - beat.start));
  });
  return Object.fromEntries(Object.entries(out).map(([role, list]) => [role, list.reduce((a, b) => a + b, 0) / list.length]));
}

/** The kit's sfx.json from per-video measures (pure). */
export function sfxLayer(videos, { calibration = null } = {}) {
  const L = SFX_LEARN;
  const heard = videos.filter((video) => video.audio);
  const of = heard.length;
  const unreliable = [...new Set([
    ...(heard.some((v) => v.music) ? ["sfx.effects"] : []),
    ...(calibration?.measures ?? []).filter((m) => m.status === "unreliable" && String(m.measure).startsWith("sfx.")).map((m) => m.measure)
  ])];
  const all = heard.flatMap((video) => video.events);
  const minutes = (video) => video.duration_seconds / 60;
  // Families: how many, how often, in how many videos, what plays them.
  const families = {};
  for (const name of [...new Set(all.map((e) => e.family))].sort()) {
    const list = all.filter((e) => e.family === name);
    const first = list[0];
    families[name] = {
      count: list.length, videos: heard.filter((v) => v.events.some((e) => e.family === name)).length,
      per_minute: range(heard.map((v) => v.events.filter((e) => e.family === name).length / minutes(v))),
      in_speech_share: round(list.filter((e) => e.in_speech).length / list.length, 2),
      confidence: round(list.reduce((sum, e) => sum + e.confidence, 0) / list.length, 2),
      source: first.source, ...(first.recipe ? { recipe: first.recipe, gap: true } : {})
    };
  }
  // Alignment rules: of the set's anchors of a kind, how many carry the family, and its lead.
  const rules = [], doubtful = [];
  for (const kind of ANCHOR_KINDS) {
    const anchors = heard.reduce((sum, v) => sum + (v.anchors[kind] ?? 0), 0);
    for (const name of Object.keys(families)) {
      const on = all.filter((e) => e.family === name && e.on === kind);
      if (on.length < 2) continue;
      // Anchors carrying it: one per anchor time (a cut with two whooshes counts once).
      const count = kind === "word" ? on.length : heard.reduce((sum, v) => sum + new Set(v.events.filter((e) => e.family === name && e.on === kind).map((e) => round(e.at + e.lead_frames / L.fps, 2))).size, 0);
      const coverage = anchors ? count / anchors : 0, share = on.length / families[name].count;
      if (count < 2 || (coverage < L.ruleShare && share < 0.5)) continue;
      const lead = quantile(on.map((e) => e.lead_frames), 0.5);
      const id = `sfx.effects.${name}.on_${kind}`;
      (restsOn(unreliable, id) ? doubtful : rules).push({
        id, family: name, on: kind, count, of: anchors, events: on.length, events_of: families[name].count,
        lead_frames: range(on.map((e) => e.lead_frames)),
        says: kind === "word" ? `${on.length} of ${families[name].count} ${name} effects land on a word start (${lead >= 0 ? "leading" : "lagging"} ${Math.abs(lead)} frame${Math.abs(lead) === 1 ? "" : "s"})` : `a ${name} on ${count}/${anchors} ${kind}s, ${lead >= 0 ? "leading" : "lagging"} ${Math.abs(lead)} frame${Math.abs(lead) === 1 ? "" : "s"}`
      });
    }
  }
  const byCover = (a, b) => b.count / Math.max(1, b.of) - a.count / Math.max(1, a.of);
  rules.sort(byCover); doubtful.sort(byCover);
  // Events per minute, over the whole video and by beat.
  const beatRows = heard.map(perBeat);
  const by_beat = Object.fromEntries([...new Set(beatRows.flatMap(Object.keys))].map((role) => [role, range(beatRows.map((row) => row[role]))]));
  // Ambience per place type: the most common bed and its level.
  const ambience = {};
  for (const bed of heard.flatMap((v) => v.beds).filter((b) => b.bed)) (ambience[bed.type] ??= []).push(bed);
  for (const [type, list] of Object.entries(ambience)) {
    const kinds = {};
    for (const b of list) kinds[b.bed] = (kinds[b.bed] ?? 0) + 1;
    const top = Object.entries(kinds).sort((a, b) => b[1] - a[1])[0];
    ambience[type] = { bed: top[0], count: top[1], of: list.length, lufs: range(list.map((b) => b.lufs)) };
  }
  // The gate's ranges (style gap's sound area): effects per minute, overall and per family in most of the set.
  const ranges = { effects_per_min: range(heard.map((v) => v.events.length / minutes(v))) };
  for (const [name, f] of Object.entries(families)) if (of && f.videos / of >= L.habit) ranges[`effects_${name}_per_min`] = f.per_minute;
  for (const key of Object.keys(ranges)) if (!ranges[key]) delete ranges[key];
  const staged = [...new Set(heard.map((v) => v.staging))];
  const notes = [
    "effects outside speech are analyzeRhythm's; inside speech they are onsets of the residual outside the voice band: pitched effects in the voice band under a word are mostly missed",
    `aligned against ${staged.join(" and ")} staging${staged.includes("shots.json") ? "" : " (no shots.json: cuts, camera moves and motion bursts from the motion layer, words from the transcript)"}`,
    "confidence is the classifier's precision for the type on our own kit, scaled by how far the onset clears the detector"
  ];
  if (!beatRows.some((row) => Object.keys(row).length)) notes.push("no labelled beats: events per minute by beat not measured");
  if (unreliable.includes("sfx.effects")) notes.push(`a music bed plays under ${heard.filter((v) => v.music).length} of ${of} videos: under music the detector's precision is ${SFX_DETECTION.music.precision} (${SFX_DETECTION.music.detections} detections on ${SFX_DETECTION.music.renders} of our renders), so sfx.effects is unreliable and its rules are kept as unreliable_rules, not used`);
  return {
    schema: SFX_LAYER_SCHEMA, videos: of, families, rules, unreliable_rules: doubtful, rates: { per_minute: ranges.effects_per_min ?? null, by_beat }, ambience, ranges, unreliable, notes,
    per_video: heard.map((v) => ({ id: v.id, duration_seconds: v.duration_seconds, music: v.music, events: v.events.length, anchors: v.anchors, families: Object.fromEntries(Object.keys(families).map((n) => [n, v.events.filter((e) => e.family === n).length]).filter(([, n]) => n)) }))
  };
}

/**
 * The sfx layer of a set, in the kit contract's shape (src/learn/index.js
 * KIT_LAYERS): context {calibration, records: async () => the motion layer's
 * records (staging), layers, options} → {data (sfx.json), notes, unreliable}, with
 * status "unreliable" and a reason when a music bed hides the effects.
 */
export async function learnSfx(set, { calibration = null, records = null } = {}, adapters = {}) {
  const motion = typeof records === "function" ? await records() : records;
  const where = (file) => (file ? path.resolve(set.dir ?? ".", file) : undefined);
  // A shots.json beside a video (<name>.shots.json) is the story and shots layer's staging.
  const shotsOf = (video) => where(video.shots) ?? [`${video.path.replace(/\.[^.]+$/, "")}.shots.json`].find(existsSync);
  const videos = [];
  for (const [i, video] of (set.videos ?? []).entries()) videos.push(await measureSfxVideo({ ...video, breakdown: where(video.breakdown), shots: shotsOf(video), record: video.record ?? motion?.[i] }, adapters));
  const data = sfxLayer(videos, { calibration });
  // Effects not told from music: kit.json marks the layer unreliable (a build stops unless --allow-gap sfx); sfx.json keeps the counts.
  const doubt = data.unreliable.includes("sfx.effects") ? { status: "unreliable", reason: "a music bed under the voice: effects are not told from notes" } : {};
  return { ...doubt, data, notes: data.notes, unreliable: data.unreliable };
}

/**
 * The build's sound pass with a learned kit: for each cut rule, the family
 * on that share of the story's cuts (picked by a hash of the story and the
 * cut, so a re-render keeps them), `lead_frames` p50 ahead of the cut; for
 * each action rule, the story's hits that name no cue take the family. Cues
 * of a family the kit never uses are kept (the story's own sounds).
 * cues: bindCues' cues; levels: CUE_LEVELS. → cues (sorted).
 */
export function placeLearnedEffects(cues, story, sfx, { storyId = "", fps = SFX_LEARN.fps, levels = {} } = {}) {
  const out = cues.map((cue) => ({ ...cue }));
  for (const rule of sfx?.rules ?? []) {
    if (!(rule.of > 0) || !Number.isFinite(levels[rule.family])) continue;
    const share = rule.count / rule.of, lead = (rule.lead_frames?.p50 ?? 0) / fps;
    if (rule.on === "cut") {
      for (const scene of (story?.scenes ?? []).filter((s) => Number(s.start) > 0)) {
        if (unitHash(`${storyId}|${rule.id}|${scene.id}`) >= share) continue;
        const at = round(Math.max(0, Number(scene.start) - lead));
        if (out.some((cue) => cue.cue === rule.family && Math.abs(cue.at - at) < 0.2)) continue;
        out.push({ cue: rule.family, at, volume: levels[rule.family], shot: scene.id, intent: `learned ${rule.says}`, source: "learned", event: "cut", optional: true });
      }
    } else if (rule.on === "action") {
      for (const cue of out) if (cue.source === "hit" && !cue.explicit && unitHash(`${storyId}|${rule.id}|${cue.at}`) < share) Object.assign(cue, { cue: rule.family, volume: levels[rule.family], at: round(Math.max(0, cue.at - lead)), intent: `learned ${rule.says}` });
    }
  }
  return out.sort((a, b) => a.at - b.at || a.cue.localeCompare(b.cue));
}

/** A kit's sfx.json beside its look.json (style gap's findKit dir), or null. */
export async function readKitSfx(dir) {
  const file = dir ? path.join(dir, "sfx.json") : null;
  return file && existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : null;
}
