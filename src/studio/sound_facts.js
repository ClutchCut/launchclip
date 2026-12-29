// What a sound is, measured: how long, how it starts and dies, how many hits,
// where its energy sits, whether it has a pitch and where that goes. And what
// each sound's own description claims in those terms, so a sound that does
// not do what its label says can be found without anyone listening.
//
// soundShape() works on decoded samples (pure, no ffmpeg). The level, crest
// and band numbers of scripts/sound-analysis.mjs are for "is it harsh or
// broken"; these are for "is it the sound it says it is".
const HOP = 0.005; // envelope step, seconds
const FFT = 1024;

const db = (value) => (value > 0 ? 20 * Math.log10(value) : -120);
const round = (value, digits = 0) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);
const mean = (list) => (list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null);
const median = (list) => (list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] : null);

function spectrum(frame) {
  const n = frame.length, re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i += 1) re[i] = frame[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) for (let k = 0; k < size / 2; k += 1) {
      const wr = Math.cos(step * k), wi = Math.sin(step * k), a = start + k, b = a + size / 2;
      const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
  const power = new Float64Array(n / 2 + 1);
  for (let k = 0; k <= n / 2; k += 1) power[k] = re[k] * re[k] + im[k] * im[k];
  return power;
}

// The pitch of a frame by autocorrelation (60 Hz to 2 kHz), or null when nothing repeats clearly.
function pitchOf(frame, rate) {
  let energy = 0;
  for (const value of frame) energy += value * value;
  if (!energy) return null;
  const min = Math.floor(rate / 2000), max = Math.min(Math.floor(rate / 60), frame.length - 1);
  let best = 0, lag = 0;
  for (let l = min; l <= max; l += 1) {
    let sum = 0;
    for (let i = 0; i + l < frame.length; i += 1) sum += frame[i] * frame[i + l];
    const score = sum / energy;
    if (score > best) { best = score; lag = l; }
  }
  return best > 0.7 && lag ? rate / lag : null;
}

/** One channel to measure: the two mixed, unless mixing cancels them (a widened sound has parts in opposite phase left and right), then the left. */
export function toMono(channels) {
  if (channels.length < 2) return channels[0];
  const [left, right] = channels, mid = new Float32Array(left.length);
  let midEnergy = 0, leftEnergy = 0;
  for (let i = 0; i < left.length; i += 1) { mid[i] = (left[i] + right[i]) / 2; midEnergy += mid[i] * mid[i]; leftEnergy += left[i] * left[i]; }
  return midEnergy < leftEnergy * 0.5 ? left : mid;
}

/**
 * The shape of a sound. samples: mono Float32Array; rate: Hz.
 * → {duration, active (seconds above the gate), attack_ms (first sound to the
 * loudest moment), decay_ms (loudest moment to 20 dB under it), peak_at (0–1
 * through the sound), ends_loud (the last fifth is within 6 dB of the peak),
 * onsets, onset_gap_ms (median), onset_evenness (0 even – 1 ragged; null
 * under three onsets), continuous (share of the sound above the gate),
 * centroid_hz, centroid_start_hz, centroid_end_hz, centroid_change (end over
 * start), low / mid / high (energy share under 200 Hz, to 2 kHz, above),
 * noisy (0 a pure tone – 1 noise), pitched (share of frames with a clear
 * pitch), pitch_start_hz, pitch_end_hz, pitch_change, tempo_bpm (music-length
 * sounds only)}
 */
export function soundShape(samples, rate = 48000) {
  const n = samples.length, hop = Math.max(1, Math.round(HOP * rate));
  const env = [];
  let peak = 0;
  for (let start = 0; start < n; start += hop) {
    let sum = 0, count = 0;
    for (let i = start; i < Math.min(n, start + hop); i += 1) { sum += samples[i] * samples[i]; count += 1; }
    const level = Math.sqrt(sum / Math.max(1, count));
    env.push(level);
    if (level > peak) peak = level;
  }
  if (peak < 1e-5) return { duration: round(n / rate, 3), active: 0, onsets: 0, silent: true };
  // A 15 ms running level: a low note's own cycles must not read as separate hits.
  const raw = env.slice();
  for (let i = 0; i < env.length; i += 1) { let sum = 0, count = 0; for (let j = Math.max(0, i - 1); j <= Math.min(raw.length - 1, i + 1); j += 1) { sum += raw[j] * raw[j]; count += 1; } env[i] = Math.sqrt(sum / count); }
  peak = Math.max(...env);
  const gate = peak * 0.02; // 34 dB under the loudest moment
  const first = env.findIndex((level) => level > gate), last = env.findLastIndex((level) => level > gate);
  const loudest = env.indexOf(peak);
  let down = env.findIndex((level, index) => index > loudest && level < peak * 0.1);
  if (down < 0) down = env.length;
  const tail = env.slice(Math.floor(first + (last - first) * 0.8), last + 1);
  // An onset: the level rises by half again within 20 ms, to something clearly audible, at least 40 ms after the last one.
  const onsets = [];
  for (let i = first; i <= last; i += 1) {
    const before = Math.max(i >= 4 ? env[i - 4] : 0, gate * 0.5);
    if (env[i] > peak * 0.15 && env[i] > before * 1.5 && (!onsets.length || (i - onsets.at(-1)) * HOP >= 0.04)) onsets.push(i);
  }
  const gaps = onsets.slice(1).map((at, index) => (at - onsets[index]) * HOP * 1000);
  // Clicks: sharp hits counted on the sound's edge (its sample-to-sample change) in 2.5 ms steps, so two clacks 50 ms apart are two.
  const fine = Math.max(1, Math.round(0.0025 * rate)), edge = [];
  for (let start = 1; start < n; start += fine) { let sum = 0; for (let i = start; i < Math.min(n, start + fine); i += 1) { const d = samples[i] - samples[i - 1]; sum += d * d; } edge.push(Math.sqrt(sum / fine)); }
  const edgePeak = Math.max(...edge);
  let clicks = 0, lastClick = -1e9;
  for (let i = 0; i < edge.length; i += 1) {
    const before = Math.max(i >= 2 ? edge[i - 2] : 0, i >= 4 ? edge[i - 4] : 0, edgePeak * 0.02);
    if (edge[i] > edgePeak * 0.3 && edge[i] > before * 2.5 && (i - lastClick) * 0.0025 >= 0.03) { clicks += 1; lastClick = i; }
  }

  let low = 0, mid = 0, high = 0, total = 0, flat = [], pitched = 0, frames = 0;
  const centroids = [], pitches = [];
  const hz = (k) => (k * rate) / FFT;
  for (let start = 0; start + FFT <= n; start += FFT / 2) {
    const frame = samples.subarray(start, start + FFT);
    let energy = 0;
    for (const value of frame) energy += value * value;
    if (Math.sqrt(energy / FFT) < gate) continue;
    frames += 1;
    const power = spectrum(frame);
    let sum = 0, weighted = 0, logSum = 0, bins = 0;
    for (let k = 1; k < power.length; k += 1) {
      sum += power[k]; weighted += power[k] * hz(k);
      if (hz(k) < 200) low += power[k]; else if (hz(k) < 2000) mid += power[k]; else high += power[k];
      if (hz(k) > 100 && hz(k) < 12000) { logSum += Math.log(power[k] + 1e-20); bins += 1; }
    }
    total += sum;
    if (sum) {
      centroids.push({ at: start / n, hz: weighted / sum, weight: sum });
      const band = power.subarray(Math.ceil((100 * FFT) / rate), Math.floor((12000 * FFT) / rate));
      const arithmetic = mean([...band]);
      flat.push(arithmetic ? Math.exp(logSum / bins) / arithmetic : 0);
    }
    // Pitch is read only where the sound is strong: a reverb tail has none worth trusting.
    const pitch = Math.sqrt(energy / FFT) >= peak * 0.2 ? pitchOf(frame, rate) : null;
    if (pitch) { pitched += 1; pitches.push({ at: start / n, hz: pitch }); }
  }
  // A sound shorter than one analysis frame: one frame, padded.
  if (!frames) {
    const frame = new Float32Array(FFT);
    frame.set(samples.subarray(0, Math.min(n, FFT)));
    const power = spectrum(frame);
    let sum = 0, weighted = 0;
    for (let k = 1; k < power.length; k += 1) { sum += power[k]; weighted += power[k] * hz(k); if (hz(k) < 200) low += power[k]; else if (hz(k) < 2000) mid += power[k]; else high += power[k]; }
    total = sum; frames = 1;
    if (sum) centroids.push({ at: 0, hz: weighted / sum, weight: sum });
  }
  const weightedCentroid = (list) => { const weight = list.reduce((sum, entry) => sum + entry.weight, 0); return weight ? list.reduce((sum, entry) => sum + entry.hz * entry.weight, 0) / weight : null; };
  const third = (list, from, to) => list.filter((entry) => entry.at >= from && entry.at < to);
  const span = centroids.length ? [centroids[0].at, centroids.at(-1).at + 1e-9] : [0, 1];
  const cut = (share) => span[0] + (span[1] - span[0]) * share;
  const startHz = weightedCentroid(third(centroids, cut(0), cut(1 / 3)) ) ?? weightedCentroid(centroids);
  const endHz = weightedCentroid(third(centroids, cut(2 / 3), cut(1) + 1)) ?? weightedCentroid(centroids);
  const pitchStart = median(pitches.slice(0, Math.max(1, Math.ceil(pitches.length / 4))).map((entry) => entry.hz));
  const pitchEnd = median(pitches.slice(-Math.max(1, Math.ceil(pitches.length / 4))).map((entry) => entry.hz));

  // Tempo, for something long enough to have one: the lag at which the onset pattern best repeats, 55–180 bpm.
  let tempo = null;
  if (n / rate >= 4) {
    const flux = env.map((level, index) => Math.max(0, level - (env[index - 1] ?? 0)));
    let best = 0;
    for (let bpm = 55; bpm <= 180; bpm += 0.5) {
      const lag = 60 / bpm / HOP;
      let score = 0;
      for (let i = 0; i + Math.round(lag * 2) < flux.length; i += 1) score += flux[i] * (flux[i + Math.round(lag)] + 0.5 * flux[i + Math.round(lag * 2)]);
      if (score > best) { best = score; tempo = bpm; }
    }
  }
  return {
    duration: round(n / rate, 3),
    active: round((last - first + 1) * HOP, 3),
    attack_ms: round((loudest - first) * HOP * 1000),
    decay_ms: round((down - loudest) * HOP * 1000),
    peak_at: round((loudest - first) / Math.max(1, last - first), 2),
    ends_loud: Math.max(...tail) >= peak * 0.5,
    onsets: onsets.length, clicks,
    onset_gap_ms: round(median(gaps)),
    onset_evenness: gaps.length >= 2 ? round(Math.sqrt(mean(gaps.map((gap) => (gap - mean(gaps)) ** 2))) / mean(gaps), 2) : null,
    continuous: round(env.slice(first, last + 1).filter((level) => level > gate).length / Math.max(1, last - first + 1), 2),
    centroid_hz: round(weightedCentroid(centroids)),
    centroid_start_hz: round(startHz), centroid_end_hz: round(endHz),
    centroid_change: startHz && endHz ? round(endHz / startHz, 2) : null,
    low: round(low / total, 2), mid: round(mid / total, 2), high: round(high / total, 2),
    noisy: round(mean(flat) ?? 0, 2),
    pitched: round(pitched / frames, 2),
    pitch_start_hz: round(pitchStart), pitch_end_hz: round(pitchEnd),
    pitch_change: pitches.length >= 3 && pitchStart && pitchEnd ? round(pitchEnd / pitchStart, 2) : null,
    // Notes: how many times the pitch steps to a new one (more than a semitone and a half) and holds.
    notes: pitches.length ? 1 + pitches.slice(1).filter((entry, index) => Math.abs(Math.log2(entry.hz / pitches[index].hz)) > 0.11).length : 0,
    tempo_bpm: tempo,
    level_db: round(db(peak), 1)
  };
}

/** The shape in a few plain words for a card: "0.62 s · one hit · noisy · mostly mid". */
export function describeShape(shape, kind = "sfx") {
  if (!shape || shape.silent) return "silent";
  const length = shape.duration >= 10 ? `${Math.round(shape.duration)} s` : shape.duration >= 1 ? `${shape.duration.toFixed(1)} s` : `${Math.round(shape.duration * 1000)} ms`;
  const count = Math.max(shape.onsets, shape.clicks ?? 0);
  const hits = kind === "ambience" ? (shape.continuous >= 0.97 ? "continuous" : "broken") : kind === "music" || shape.duration >= 4 ? null : count <= 1 ? (shape.attack_ms > 150 ? "swells" : "one hit") : `${count} hits`;
  const register = shape.low >= 0.5 ? "low" : shape.high >= 0.5 ? "bright" : shape.mid >= 0.6 ? "mid" : shape.low > shape.high ? "low to mid" : "mid to bright";
  const texture = shape.noisy >= 0.2 ? "noise" : shape.noisy <= 0.03 && shape.pitched >= 0.3 ? "tonal" : "mixed";
  const move = shape.pitch_change && shape.pitched >= 0.5 ? (shape.pitch_change >= 1.25 ? "pitch rises" : shape.pitch_change <= 0.8 ? "pitch falls" : null) : shape.centroid_change >= 1.4 ? "gets brighter" : shape.centroid_change <= 0.7 ? "gets darker" : null;
  return [length, hits, register, texture, move].filter(Boolean).join(" · ");
}

const ms = (value) => `${Math.round(value)} ms`;
// What a description claims, as checks on the shape. Each: [the claim in words, the test, what was measured instead].
const short = (limit) => ["is short", (s) => s.active <= limit, (s) => `sounds for ${s.active.toFixed(2)} s`];
const oneHit = ["is a single hit", (s) => s.onsets <= 1, (s) => `has ${s.onsets} separate hits`];
const fastAttack = (limit = 30) => ["starts at once", (s) => s.attack_ms <= limit, (s) => `takes ${ms(s.attack_ms)} to reach full level`];
const bright = (share = 0.35) => ["is bright", (s) => s.high >= share || s.centroid_hz >= 1800, (s) => `only ${Math.round(s.high * 100)}% of its energy is above 2 kHz (centre ${s.centroid_hz} Hz)`];
const lowHeavy = (share = 0.4) => ["is low and heavy", (s) => s.low >= share || s.centroid_hz <= 350, (s) => `only ${Math.round(s.low * 100)}% of its energy is under 200 Hz (centre ${s.centroid_hz} Hz)`];
const notBoomy = ["is not a low thump", (s) => s.low < 0.5, (s) => `${Math.round(s.low * 100)}% of its energy is under 200 Hz`];
const tonal = ["has a clear pitch", (s) => s.pitched >= 0.25 && s.noisy < 0.15, (s) => `a pitch shows in ${Math.round(s.pitched * 100)}% of it (noise ${s.noisy})`];
const noise = ["is noise, not a note", (s) => s.noisy >= 0.05 || s.pitched < 0.3, (s) => `it is tonal (a pitch shows in ${Math.round(s.pitched * 100)}% of it, noise ${s.noisy})`];
const several = (count) => [`has at least ${count} separate hits`, (s) => s.onsets >= count, (s) => `has ${s.onsets}`];
const oneHitOrTwo = ["is still an impact (a hit, not a run of them)", (s) => s.onsets <= 3, (s) => `has ${s.onsets} hits`];
const rings = (limit = 250) => ["rings on", (s) => s.decay_ms >= limit || s.active >= 0.6, (s) => `dies in ${ms(s.decay_ms)}`];

export const FAMILY_CLAIMS = Object.freeze({
  whoosh: [noise, ["moves (its tone shifts as it passes)", (s) => Math.abs(Math.log2(s.centroid_change ?? 1)) >= 0.3, (s) => `its tone barely moves (${s.centroid_change}x from start to end)`], ["swells and fades, with no hard hit", (s) => s.attack_ms >= 60, (s) => `it hits full level in ${ms(s.attack_ms)}`], short(1.2)],
  impact: [fastAttack(40), lowHeavy(0.3), ["has weight (a body that lasts)", (s) => s.active >= 0.3, (s) => `it is over in ${s.active.toFixed(2)} s`]],
  riser: [["rises", (s) => (s.pitch_change ?? 0) >= 1.2 || (s.centroid_change ?? 0) >= 1.25, (s) => `pitch changes ${s.pitch_change ?? "n/a"}x and brightness ${s.centroid_change}x from start to end`], ["ends at its loudest", (s) => s.peak_at >= 0.7 && s.ends_loud, (s) => `its loudest moment is ${Math.round(s.peak_at * 100)}% of the way through${s.ends_loud ? "" : ", and it fades before the end"}`], ["builds for a while", (s) => s.active >= 0.7, (s) => `lasts ${s.active.toFixed(2)} s`]],
  tick: [short(0.15), fastAttack(15), bright(), oneHit],
  pop: [short(0.3), fastAttack(25), oneHit, notBoomy],
  shimmer: [bright(0.3), rings(300), ["is gentle (no hard low hit)", (s) => s.low < 0.3, (s) => `${Math.round(s.low * 100)}% of its energy is under 200 Hz`]],
  subdrop: [lowHeavy(0.6), ["falls in pitch", (s) => (s.pitch_change ?? 1) <= 0.85 || (s.centroid_change ?? 1) <= 0.85, (s) => `pitch changes ${s.pitch_change ?? "n/a"}x and brightness ${s.centroid_change}x`], ["has a long body", (s) => s.active >= 0.5, (s) => `lasts ${s.active.toFixed(2)} s`]],
  click: [short(0.1), fastAttack(10), bright(), oneHit],
  keystroke: [short(0.15), fastAttack(15), ["is a click with a little body", (s) => s.high >= 0.15, (s) => `only ${Math.round(s.high * 100)}% above 2 kHz`]],
  "keystroke-space": [short(0.3), fastAttack(20)],
  "keystroke-enter": [short(0.3), fastAttack(20)],
  tally: [several(3), ["its hits are evenly spaced", (s) => s.onset_evenness !== null && s.onset_evenness <= 0.45, (s) => `spacing varies by ${s.onset_evenness === null ? "n/a" : Math.round(s.onset_evenness * 100) + "%"}`], tonal],
  swipe: [noise, short(0.6), ["is quick", (s) => s.active <= 0.45, (s) => `lasts ${s.active.toFixed(2)} s`], ["has no hard hit", (s) => s.attack_ms >= 25, (s) => `hits full level in ${ms(s.attack_ms)}`]],
  slide: [noise, ["is longer than a swipe", (s) => s.active >= 0.2, (s) => `lasts ${s.active.toFixed(2)} s`], ["has no hard hit at the start", (s) => s.attack_ms >= 25, (s) => `hits full level in ${ms(s.attack_ms)}`]],
  snap: [short(0.2), fastAttack(12), bright(0.3), oneHit],
  thud: [lowHeavy(0.4), oneHit, short(0.7), ["is soft (not a sharp crack)", (s) => s.high <= 0.2, (s) => `${Math.round(s.high * 100)}% of its energy is above 2 kHz`]],
  chime: [tonal, ["is several notes (an arpeggio)", (s) => s.notes >= 2 || s.onsets >= 2, (s) => `one note, ${s.onsets} hit(s)`], rings(250)],
  ding: [tonal, oneHit, fastAttack(25), rings(300)],
  ping: [tonal, bright(0.3), fastAttack(20), short(0.9)],
  glitch: [several(2), ["is harsh and broken up", (s) => s.noisy >= 0.05 || s.continuous < 0.9 || s.onsets >= 3, (s) => `it is smooth and tonal (noise ${s.noisy}, ${s.onsets} hits)`], short(0.8)],
  "tape-stop": [["falls in pitch as it slows", (s) => (s.pitch_change ?? 1) <= 0.75 || (s.centroid_change ?? 1) <= 0.7, (s) => `pitch changes ${s.pitch_change ?? "n/a"}x and brightness ${s.centroid_change}x`], ["takes a moment to stop", (s) => s.active >= 0.35, (s) => `lasts ${s.active.toFixed(2)} s`]],
  "page-turn": [noise, ["is papery (mid to bright, not low)", (s) => s.low < 0.25 && s.centroid_hz >= 900, (s) => `centre ${s.centroid_hz} Hz, ${Math.round(s.low * 100)}% under 200 Hz`], short(0.9)],
  "pen-scribble": [noise, ["has several strokes", (s) => s.onsets >= 2 || s.continuous < 0.9, (s) => `one unbroken sound (${s.onsets} hits)`], ["is scratchy (bright)", (s) => s.centroid_hz >= 1200, (s) => `centre ${s.centroid_hz} Hz`]],
  "camera-shutter": [short(0.4), fastAttack(15), ["is a mechanical click-clack (two close hits)", (s) => Math.max(s.onsets, s.clicks) >= 2, (s) => `has ${Math.max(s.onsets, s.clicks)} hit`], bright(0.25)],
  cash: [["rings like coins or a till bell", (s) => s.high >= 0.3 || s.centroid_hz >= 1800, (s) => `centre ${s.centroid_hz} Hz, ${Math.round(s.high * 100)}% above 2 kHz`], ["has more than one sound (coins, or a ka-ching)", (s) => s.onsets >= 2 || s.notes >= 2, (s) => `${s.onsets} hit(s), ${s.notes} pitch(es)`]],
  notification: [tonal, ["is more than one note", (s) => Math.max(s.onsets, s.clicks) >= 2, (s) => `${Math.max(s.onsets, s.clicks)} hit`], short(1.2), ["is not a low sound", (s) => s.centroid_hz >= 500, (s) => `centre ${s.centroid_hz} Hz`]],
  "error-buzz": [["is a low, rough buzz", (s) => s.centroid_hz <= 1500 && (s.pitch_start_hz === null || s.pitch_start_hz <= 400), (s) => `centre ${s.centroid_hz} Hz, pitch ${s.pitch_start_hz ?? "n/a"} Hz`], ["lasts long enough to read as a buzz", (s) => s.active >= 0.15, (s) => `lasts ${s.active.toFixed(2)} s`], ["is more than one pulse", (s) => Math.max(s.onsets, s.clicks) >= 2, (s) => `${Math.max(s.onsets, s.clicks)} pulse`]],
  success: [tonal, ["rises", (s) => (s.pitch_change ?? 1) >= 1.1 || (s.centroid_change ?? 1) >= 1.1, (s) => `pitch changes ${s.pitch_change ?? "n/a"}x, brightness ${s.centroid_change}x`], ["is more than one note", (s) => s.onsets >= 2 || s.notes >= 2, (s) => `${s.onsets} hit(s), ${s.notes} pitch(es)`]],
  boing: [tonal, short(1.2)],
  sparkle: [bright(0.5), ["is several small sounds", (s) => s.onsets >= 3 || s.notes >= 3, (s) => `${s.onsets} hit(s), ${s.notes} pitch(es)`], ["is light (nothing low)", (s) => s.low < 0.1, (s) => `${Math.round(s.low * 100)}% under 200 Hz`]],
  footstep: [short(0.4), fastAttack(25), ["is a dull knock (low to mid)", (s) => s.centroid_hz <= 1500, (s) => `centre ${s.centroid_hz} Hz`], oneHit],
  door: [lowHeavy(0.25), fastAttack(40), ["has a body or a latch after the hit", (s) => s.active >= 0.25, (s) => `over in ${s.active.toFixed(2)} s`]],
  creak: [["lasts (a rub, not a tap)", (s) => s.active >= 0.2, (s) => `sounds for ${s.active.toFixed(2)} s`], ["has no hard hit at the start", (s) => s.attack_ms >= 60, (s) => `hits full level in ${ms(s.attack_ms)}`]],
  water: [["is bubbly, not noise", (s) => s.noisy < 0.05, (s) => `noise ${s.noisy}`], ["is not low", (s) => s.low < 0.2, (s) => `${Math.round(s.low * 100)}% of its energy is under 200 Hz`]],
  break: [["is a crack and pieces (several hits)", (s) => s.onsets >= 2, (s) => `has ${s.onsets} hit`], ["lasts while the pieces settle", (s) => s.active >= 0.4, (s) => `over in ${s.active.toFixed(2)} s`]],
  crowd: [["lasts like a crowd", (s) => s.active >= 0.8, (s) => `sounds for ${s.active.toFixed(2)} s`], ["sits where voices do", (s) => s.centroid_hz >= 300 && s.centroid_hz <= 1500, (s) => `centre ${s.centroid_hz} Hz`]],
  reaction: [["sits where a voice does", (s) => s.centroid_hz >= 250 && s.centroid_hz <= 1200, (s) => `centre ${s.centroid_hz} Hz`], ["swells in (no hard hit)", (s) => s.attack_ms >= 60, (s) => `hits full level in ${ms(s.attack_ms)}`], short(1.6)],
  whip: [noise, ["swings in (no hard hit)", (s) => s.attack_ms >= 25, (s) => `hits full level in ${ms(s.attack_ms)}`], short(1.2)],
  footsteps: [several(3), ["is a walk (steps over time)", (s) => s.active >= 0.8, (s) => `over in ${s.active.toFixed(2)} s`], ["sits low to mid (feet, not hiss)", (s) => s.centroid_hz <= 2600, (s) => `centre ${s.centroid_hz} Hz`]],
  hover: [tonal, short(0.2), oneHit, ["is light (nothing low)", (s) => s.low < 0.1, (s) => `${Math.round(s.low * 100)}% under 200 Hz`]],
  toggle: [short(0.2), ["is two clicks (the flip and its catch)", (s) => Math.max(s.onsets, s.clicks) >= 2, (s) => `${Math.max(s.onsets, s.clicks)} hit`], notBoomy],
  knock: [fastAttack(30), ["is a knock (one or two hits)", (s) => s.onsets <= 2, (s) => `has ${s.onsets} hits`], short(2)],
  "slide-whistle": [tonal, ["slides (its pitch moves)", (s) => Math.abs(Math.log2(s.pitch_change ?? 1)) >= 0.15 || Math.abs(Math.log2(s.centroid_change ?? 1)) >= 0.3, (s) => `pitch changes ${s.pitch_change ?? "n/a"}x, brightness ${s.centroid_change}x`], short(2)],
  zip: [["rises", (s) => (s.pitch_change ?? 1) >= 1.25 || (s.centroid_change ?? 1) >= 1.25, (s) => `pitch changes ${s.pitch_change ?? "n/a"}x, brightness ${s.centroid_change}x`], short(1.2)]
});

/** Every sound of one kind shares these. */
export const KIND_CLAIMS = Object.freeze({
  ambience: [["is continuous (no gaps)", (s) => s.continuous >= 0.97, (s) => `silent for ${Math.round((1 - s.continuous) * 100)}% of it`], ["is long enough to loop", (s) => s.duration >= 4, (s) => `lasts ${s.duration} s`], ["starts without a hard hit", (s) => s.attack_ms >= 20 || s.peak_at > 0.02, (s) => `its loudest moment is the first ${ms(s.attack_ms)}`]],
  music: [["runs the whole preview", (s) => s.continuous >= 0.8, (s) => `silent for ${Math.round((1 - s.continuous) * 100)}% of it`], ["has a beat or a pulse", (s) => s.onsets >= 4, (s) => `only ${s.onsets} onsets in ${s.duration} s`]]
});

/** Per ambience bed and music genre: what its own note says, as checks. */
export const NAMED_CLAIMS = Object.freeze({
  ambience: {
    rain: [["is broadband hiss", (s) => s.noisy >= 0.1 && s.high >= 0.1, (s) => `noise ${s.noisy}, ${Math.round(s.high * 100)}% above 2 kHz`]],
    wind: [["is low to mid rushing noise", (s) => s.noisy >= 0.03 && s.centroid_hz <= 2500, (s) => `noise ${s.noisy}, centre ${s.centroid_hz} Hz`]],
    waves: [["swells and falls", (s) => s.onsets >= 1 || s.peak_at > 0.05, (s) => "level is flat"], ["is noise", (s) => s.noisy >= 0.05, (s) => `noise ${s.noisy}`]],
    crickets: [["is high and chirping", (s) => s.centroid_hz >= 2000, (s) => `centre ${s.centroid_hz} Hz`]],
    birds: [["is high and chirping", (s) => s.centroid_hz >= 1500, (s) => `centre ${s.centroid_hz} Hz`]],
    "server-room": [["is a steady low-mid hum", (s) => s.centroid_hz <= 2500, (s) => `centre ${s.centroid_hz} Hz`]],
    "space-hum": [["is a deep hum", (s) => s.centroid_hz <= 600 || s.low >= 0.4, (s) => `centre ${s.centroid_hz} Hz, ${Math.round(s.low * 100)}% under 200 Hz`]],
    "far-battle": [["is low rumbling", (s) => s.centroid_hz <= 900 || s.low >= 0.4, (s) => `centre ${s.centroid_hz} Hz, ${Math.round(s.low * 100)}% under 200 Hz`]],
    "room-tone": [["is low and dull", (s) => s.centroid_hz <= 2500, (s) => `centre ${s.centroid_hz} Hz`]]
  },
  music: {},
  // A palette is heard here on the impact family: what its own note says that impact should become.
  palette: {
    cinematic: [["is deep with a long tail", (s) => s.low >= 0.4 && s.active >= 1.2, (s) => `${Math.round(s.low * 100)}% under 200 Hz, ${s.active.toFixed(2)} s`]],
    minimal: [["is short with almost no tail", (s) => s.active <= 0.5, (s) => `sounds for ${s.active.toFixed(2)} s`]],
    glassy: [["is brighter than a plain impact", (s) => s.centroid_hz >= 300, (s) => `centre ${s.centroid_hz} Hz`]],
    "retro-8bit": [["is dry (a short tail)", (s) => s.active <= 1.2, (s) => `sounds for ${s.active.toFixed(2)} s`]],
    soft: [["has a slow, rounded start", (s) => s.attack_ms >= 8 || s.high <= 0.05, (s) => `hits in ${ms(s.attack_ms)} with ${Math.round(s.high * 100)}% above 2 kHz`]]
  }
});

/**
 * Check a sound against what it is called. kind: sfx | palette | ambience |
 * music; id: the family, palette, bed or genre.
 * → {claims: number checked, problems: ["should … but …"]}
 */
export function checkSound(kind, id, shape) {
  if (!shape || shape.silent) return { claims: 1, problems: ["is silent"] };
  const claims = [...(kind === "sfx" ? FAMILY_CLAIMS[id] ?? [] : kind === "palette" ? [fastAttack(60), oneHitOrTwo] : KIND_CLAIMS[kind] ?? []), ...(NAMED_CLAIMS[kind]?.[id] ?? [])];
  const problems = claims.filter(([, test]) => !test(shape)).map(([claim, , instead]) => `should ${claim.replace(/^(is|has|starts|rings|moves|rises|falls|ends|builds|swells|takes|lasts|runs|does|holds|its)\b/, (word) => ({ is: "be", has: "have", starts: "start", rings: "ring", moves: "move", rises: "rise", falls: "fall", ends: "end", builds: "build", swells: "swell", takes: "take", lasts: "last", runs: "run", does: "do", holds: "hold", its: "have its" })[word])}, but ${instead(shape)}`);
  return { claims: claims.length, problems };
}
