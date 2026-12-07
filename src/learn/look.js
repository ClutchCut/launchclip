// The look layer of a learned style (docs/LEARNED_STYLES_RFC.md §4.2, §4.0):
// how a set of videos looks, as ranges per light class with rule-or-habit
// counts, and a fitted colour grade per class written as grade-<class>.cube
// (applied by scene.grade / story.grade, src/grade.js).
//
// Frames come from the shared reader (src/frame_read.js through
// sampleDrawingFrames: Rec.709 decode, every LOOK_STEP-th frame, at most 960
// px wide, never upscaled); the caption band is cut out first and colour
// statistics skip ink (inkMask). Line, shading and grain reuse
// src/drawing_traits.js; the palette reuses src/style_reference.js.
//
// Light classes: each frame is "day" or "night" by its non-ink median Y'
// (NIGHT_BELOW); near-uniform frames (blanks, fades) are excluded. Golden
// hour and interior are not told apart and are listed as unreliable.
//
// Only numbers leave this file: no frame, pixel list or word is kept.
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { buildCube, cubeText } from "@launchclip/core/grade.mjs";
import { rgbToHex } from "@launchclip/core/style.mjs";
import { drawingNumbers, drawingTraits, frameInk, lumaPlane, sampleDrawingFrames } from "../drawing_traits.js";
import { framesWithoutBand } from "../frame_read.js";
import { detectCaptions, paletteClusters } from "../style_reference.js";
import { HABIT_SHARE, RULE_SHARE } from "./shares.js";

export const LOOK_LAYER_SCHEMA = "launchclip.look-layer.v1";
// A frame whose non-ink median Y' is under this is "night".
export const NIGHT_BELOW = 0.22;
// A frame whose Y' spread is under this (0–1) is a blank or a fade: excluded.
const BLANK_SPREAD = 0.012;
// The grade's knots: these non-ink quantiles of each channel.
export const GRADE_KNOTS = Object.freeze([0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99]);
// Grade caps: a knot moves at most SHIFT, a channel leaves the mean of the three at most TINT, a segment's slope stays in SLOPE.
const GRADE_CAPS = Object.freeze({ shift: 0.25, tint: 0.1, slope: [0.25, 4], minPixels: 2000 });
// A rule holds in nearly all videos of a class, a habit in most.
const HUE_BINS = 12;

// Which calibration measure (src/style_calibrate.js) vouches for each range.
const MEASURE_OF = {
  value: "look.value", colour: "look.colour", ink_fraction: "look.ink", vignette: "look.vignette", local_contrast: "look.local_contrast",
  key: "look.key_direction", hues: "look.hues", outline: "drawing.outline", shading: "drawing.fill", grain: "drawing.grain", grade: "look.grade"
};
// Measures with no calibration clip: unreliable whatever the report says.
export const LOOK_UNCALIBRATED = Object.freeze(["look.local_contrast", "drawing.grain", "look.light_class.golden", "look.light_class.interior"]);

const round = (value, places = 4) => (Number.isFinite(value) ? Math.round(value * 10 ** places) / 10 ** places : null);
const quantile = (sorted, p) => { if (!sorted.length) return null; const at = (sorted.length - 1) * p; const lo = Math.floor(at), hi = Math.ceil(at); return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo); };

/** p10/p50/p90 and n of numbers (nulls dropped), or null when none. */
export function range(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? { p10: round(quantile(sorted, 0.1)), p50: round(quantile(sorted, 0.5)), p90: round(quantile(sorted, 0.9)), n: sorted.length } : null;
}

/** The value (0–1) at quantile p of a 256-bin histogram, interpolated inside the bin. */
export function histQuantile(hist, p) {
  let total = 0;
  for (const count of hist) total += count;
  if (!total) return null;
  const target = p * total;
  let seen = 0;
  for (let v = 0; v < 256; v += 1) {
    // Bin v holds values that rounded to v: spread it over v ± 0.5.
    if (seen + hist[v] >= target && hist[v]) return Math.max(0, Math.min(1, (v - 0.5 + (target - seen) / hist[v]) / 255));
    seen += hist[v];
  }
  return 1;
}

// ---------------------------------------------------------------------------
// One frame

/**
 * The look of one rgb24 frame ({width, height, data}, caption band already
 * removed). Scalars are 0–1 unless named. → {scalars, hist: {y, r, g, b}
 * (non-ink, 256 bins), hues: Uint8Array of [hue bin, r, g, b] per saturated
 * non-ink sample (every 4th pixel)}
 */
export function frameLook(frame) {
  const { width, height, data } = frame;
  const luma = lumaPlane(frame);
  const ink = frameInk(frame, luma);
  const hist = { y: new Float64Array(256), r: new Float64Array(256), g: new Float64Array(256), b: new Float64Array(256) };
  const sats = [], hues = new Uint8Array(4 * Math.ceil(luma.length / 4));
  let sampled = 0;
  let inkCount = 0, n = 0, sum = 0, sq = 0, rg = 0, rg2 = 0, yb = 0, yb2 = 0;
  for (let i = 0, p = 0; i < luma.length; i += 1, p += 3) {
    if (ink[i]) { inkCount += 1; continue; }
    const r = data[p], g = data[p + 1], b = data[p + 2], y = luma[i];
    hist.y[Math.min(255, Math.round(y))] += 1; hist.r[r] += 1; hist.g[g] += 1; hist.b[b] += 1;
    n += 1; sum += y; sq += y * y;
    const a = r - g, c = 0.5 * (r + g) - b;
    rg += a; rg2 += a * a; yb += c; yb2 += c * c;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max > 0.15 * 255) {
      const s = (max - min) / max;
      sats.push(s);
      if (s > 0.25 && (i & 3) === 0) { hues[sampled] = Math.floor(hueOf(r, g, b, max, min) / (360 / HUE_BINS)) % HUE_BINS; hues[sampled + 1] = r; hues[sampled + 2] = g; hues[sampled + 3] = b; sampled += 4; }
    }
  }
  const mean = n ? sum / n : 0;
  const spread = n ? Math.sqrt(Math.max(0, sq / n - mean * mean)) : 0;
  sats.sort((a, b) => a - b);
  const sr = n ? Math.sqrt(Math.max(0, rg2 / n - (rg / n) ** 2)) : 0, sy = n ? Math.sqrt(Math.max(0, yb2 / n - (yb / n) ** 2)) : 0;
  const yq = (p) => histQuantile(hist.y, p);
  const [black, white] = extremes(frame, luma, ink, hist.y, n);
  const scalars = {
    value_p1: yq(0.01), value_p5: yq(0.05), value_p25: yq(0.25), value_p50: yq(0.5), value_p75: yq(0.75), value_p95: yq(0.95), value_p99: yq(0.99), value_peak: yq(0.999),
    value_mean: n ? mean / 255 : null, value_spread: spread / 255,
    saturation_p50: quantile(sats, 0.5), saturation_p90: quantile(sats, 0.9),
    // Hasler–Süsstrunk colourfulness, on 0–255 values.
    colourfulness: n ? Math.hypot(sr, sy) + 0.3 * Math.hypot(rg / n, yb / n) : null,
    black_point: black, white_point: white,
    local_contrast: localContrast(luma, ink, width, height),
    vignette: vignette(luma, width, height),
    ink_fraction: inkCount / luma.length,
    ...keyLight(luma, ink, width, height)
  };
  return { scalars, hist, hues: hues.subarray(0, sampled), pixels: n };
}

function hueOf(r, g, b, max, min) {
  const d = max - min;
  return ((max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60) % 360;
}

// Mean colour of the darkest and brightest 0.5% of non-ink pixels. → [[r,g,b], [r,g,b]] (0–255)
function extremes(frame, luma, ink, hy, n) {
  if (!n) return [null, null];
  let lo = 0, hi = 255, seen = 0;
  for (; lo < 255 && seen + hy[lo] < n * 0.005; lo += 1) seen += hy[lo];
  seen = 0;
  for (; hi > 0 && seen + hy[hi] < n * 0.005; hi -= 1) seen += hy[hi];
  const dark = [0, 0, 0, 0], bright = [0, 0, 0, 0];
  for (let i = 0, p = 0; i < luma.length; i += 1, p += 3) {
    if (ink[i]) continue;
    const y = Math.round(luma[i]);
    const into = y <= lo ? dark : y >= hi ? bright : null;
    if (into) { into[0] += frame.data[p]; into[1] += frame.data[p + 1]; into[2] += frame.data[p + 2]; into[3] += 1; }
  }
  return [dark, bright].map((acc) => (acc[3] ? [acc[0] / acc[3], acc[1] / acc[3], acc[2] / acc[3]] : null));
}

// Std of Y' minus its 9×9 mean over non-ink pixels (0–1), from an integral image.
function localContrast(luma, ink, width, height) {
  const w1 = width + 1, integral = new Float64Array(w1 * (height + 1));
  for (let y = 0; y < height; y += 1) { let row = 0; for (let x = 0; x < width; x += 1) { row += luma[y * width + x]; integral[(y + 1) * w1 + x + 1] = integral[y * w1 + x + 1] + row; } }
  let n = 0, sq = 0;
  for (let y = 4; y < height - 4; y += 2) for (let x = 4; x < width - 4; x += 2) {
    if (ink[y * width + x]) continue;
    const box = integral[(y + 5) * w1 + x + 5] - integral[(y - 4) * w1 + x + 5] - integral[(y + 5) * w1 + x - 4] + integral[(y - 4) * w1 + x - 4];
    const d = luma[y * width + x] - box / 81;
    sq += d * d; n += 1;
  }
  return n ? Math.sqrt(sq / n) / 255 : null;
}

// Corner over centre mean Y': four corner squares (15% of the short side) against the centre box (30%).
function vignette(luma, width, height) {
  const s = Math.max(2, Math.round(0.15 * Math.min(width, height))), c = Math.max(2, Math.round(0.15 * Math.min(width, height)));
  const mean = (x0, y0, w, h) => { let sum = 0; for (let y = y0; y < y0 + h; y += 1) for (let x = x0; x < x0 + w; x += 1) sum += luma[y * width + x]; return sum / (w * h); };
  const corners = (mean(0, 0, s, s) + mean(width - s, 0, s, s) + mean(0, height - s, s, s) + mean(width - s, height - s, s, s)) / 4;
  const centre = mean(Math.round(width / 2 - c), Math.round(height / 2 - c), 2 * c, 2 * c);
  return centre > 1 ? corners / centre : null;
}

/**
 * Where the light comes from on screen: a plane fitted to linear luminance in
 * each 8 px block with no edge or ink in it; the slopes' mean direction
 * (towards brighter), weighted by slope. angle: degrees, 0 = from the right,
 * 90 = from above; strength 0–1 (how much the blocks agree). Background
 * gradients count too: this is the frame's light, not a figure's.
 */
function keyLight(luma, ink, width, height) {
  const B = 8, mid = (B - 1) / 2;
  let sxx = 0;
  for (let k = 0; k < B; k += 1) sxx += (k - mid) ** 2;
  sxx *= B;
  let vx = 0, vy = 0, weight = 0, blocks = 0;
  for (let by = 0; by + B <= height; by += B) for (let bx = 0; bx + B <= width; bx += B) {
    let lo = 255, hi = 0, sx = 0, sy = 0, inked = false;
    for (let y = 0; y < B && !inked; y += 1) for (let x = 0; x < B; x += 1) {
      const i = (by + y) * width + bx + x;
      if (ink[i]) { inked = true; break; }
      const v = luma[i];
      if (v < lo) lo = v; if (v > hi) hi = v;
      const linear = (v / 255) ** 2.2;
      sx += (x - mid) * linear; sy += (y - mid) * linear;
    }
    if (inked || hi - lo >= 24) continue;
    const gx = sx / sxx, gy = sy / sxx, slope = Math.hypot(gx, gy);
    // At least 1 level of Y' across the block at mid-grey: a shade, not encoding noise.
    if (slope * B < 0.004) continue;
    // Weighted by slope: a lit form's shading outweighs a faint background gradient.
    vx += gx; vy += gy; weight += slope; blocks += 1;
  }
  if (blocks < 12) return { key_angle: null, key_strength: null };
  const strength = Math.hypot(vx, vy) / weight;
  return { key_angle: (Math.atan2(-vy, vx) * 180 / Math.PI + 360) % 360, key_strength: strength };
}

/** Screen side of the key light from an angle (degrees) and strength. */
export function keyClass(angle, strength) {
  if (!Number.isFinite(angle) || !(strength >= 0.3)) return "even";
  return ["right", "top", "left", "bottom"][Math.round(angle / 90) % 4];
}

/** The light class of a frame from its scalars: "excluded" (blank or fade), "night" or "day". */
export function lightClass(scalars) {
  if (!(scalars.value_spread >= BLANK_SPREAD)) return "excluded";
  return scalars.value_p50 < NIGHT_BELOW ? "night" : "day";
}

// ---------------------------------------------------------------------------
// The grade

/** Non-ink channel quantiles at GRADE_KNOTS from pooled histograms. → {r, g, b: [0–1 × 7], pixels} */
export function channelKnots(hist) {
  const pixels = hist.r.reduce((a, b) => a + b, 0);
  return { r: GRADE_KNOTS.map((p) => round(histQuantile(hist.r, p))), g: GRADE_KNOTS.map((p) => round(histQuantile(hist.g, p))), b: GRADE_KNOTS.map((p) => round(histQuantile(hist.b, p))), pixels };
}

/**
 * The grade from a base look to a target look: per channel, a monotone curve
 * through the knots (base quantile → target quantile), capped (GRADE_CAPS) so
 * a thin or odd sample cannot write a wild cube. base/target: channelKnots.
 * → {curves: {r, g, b: [[x, y] …]}, capped: [notes]} or null when either side is too small.
 * shortcut: separable curves carry tone and tints only; saturation by zone
 * and vignette (spatial, not a LUT's) are measured but not fitted; fit them
 * when a kit's gap report shows the curves leave a colour miss.
 */
export function fitGrade(base, target) {
  if (!base || !target || base.pixels < GRADE_CAPS.minPixels || target.pixels < GRADE_CAPS.minPixels) return null;
  const capped = [];
  const raw = Object.fromEntries(["r", "g", "b"].map((c) => [c, base[c].map((x, i) => {
    const y = target[c][i];
    const moved = Math.max(-GRADE_CAPS.shift, Math.min(GRADE_CAPS.shift, y - x));
    if (moved !== y - x) capped.push(`${c} knot ${GRADE_KNOTS[i]}: shift ${round(y - x, 3)} capped at ${GRADE_CAPS.shift}`);
    return [x, x + moved];
  })]));
  // Tint cap: no channel leaves the mean of the three by more than TINT at a knot.
  for (let i = 0; i < GRADE_KNOTS.length; i += 1) {
    const shifts = ["r", "g", "b"].map((c) => raw[c][i][1] - raw[c][i][0]);
    const mean = (shifts[0] + shifts[1] + shifts[2]) / 3;
    ["r", "g", "b"].forEach((c, k) => {
      const off = shifts[k] - mean;
      if (Math.abs(off) > GRADE_CAPS.tint) { raw[c][i][1] -= off - Math.sign(off) * GRADE_CAPS.tint; capped.push(`${c} tint at knot ${GRADE_KNOTS[i]} capped at ${GRADE_CAPS.tint}`); }
    });
  }
  const curves = Object.fromEntries(Object.entries(raw).map(([c, knots]) => [c, monotone(knots)]));
  return { curves, capped };
}

// Knots → a monotone curve from 0 to 1: knots closer than 0.01 merge, slopes stay in GRADE_CAPS.slope, ends extend the outer slopes.
function monotone(knots) {
  const [lo, hi] = GRADE_CAPS.slope;
  const merged = [];
  for (const [x, y] of knots) if (!merged.length || x - merged.at(-1)[0] >= 0.01) merged.push([x, y]); else merged.at(-1)[1] = (merged.at(-1)[1] + y) / 2;
  if (merged.length < 2) return [[0, 0], [1, 1]];
  for (let i = 1; i < merged.length; i += 1) {
    const dx = merged[i][0] - merged[i - 1][0];
    merged[i][1] = merged[i - 1][1] + Math.max(lo, Math.min(hi, (merged[i][1] - merged[i - 1][1]) / dx)) * dx;
  }
  const first = (merged[1][1] - merged[0][1]) / (merged[1][0] - merged[0][0]), last = (merged.at(-1)[1] - merged.at(-2)[1]) / (merged.at(-1)[0] - merged.at(-2)[0]);
  const ends = [[0, merged[0][1] - first * merged[0][0]], ...merged, [1, merged.at(-1)[1] + last * (1 - merged.at(-1)[0])]];
  return ends.map(([x, y]) => [round(x), round(Math.max(0, Math.min(1, y)))]);
}

const curveAt = (curve, x) => { let i = 1; while (i < curve.length - 1 && curve[i][0] < x) i += 1; const [x0, y0] = curve[i - 1], [x1, y1] = curve[i]; return x1 > x0 ? y0 + (y1 - y0) * (x - x0) / (x1 - x0) : y1; };

/** A fitted grade's curves as a cube ({size, data}, kit/core/grade.mjs). */
export function gradeCube(grade, size) {
  return buildCube(([r, g, b]) => [curveAt(grade.curves.r, r), curveAt(grade.curves.g, g), curveAt(grade.curves.b, b)], size);
}

// ---------------------------------------------------------------------------
// The set

const emptyHist = () => ({ y: new Float64Array(256), r: new Float64Array(256), g: new Float64Array(256), b: new Float64Array(256) });
const addHist = (into, from) => { for (const c of ["y", "r", "g", "b"]) for (let v = 0; v < 256; v += 1) into[c][v] += from[c][v]; };
const hex = (rgb) => (rgb ? rgbToHex(rgb.map(Math.round)) : null);
const median = (values) => quantile(values.filter(Number.isFinite).sort((a, b) => a - b), 0.5);
const meanRgb = (list) => { const found = list.filter(Boolean); return found.length ? [0, 1, 2].map((c) => found.reduce((s, rgb) => s + rgb[c], 0) / found.length) : null; };
// Warm, cool or neutral from an RGB (red over blue by more than 3 levels).
const lean = (rgb) => (!rgb ? null : rgb[0] - rgb[2] > 3 ? "warm" : rgb[2] - rgb[0] > 3 ? "cool" : "neutral");

/** Per-video readings of one class's frames: the categorical values rules count, and the video-level numbers. */
function videoReading(looks, frames) {
  const s = (key) => median(looks.map((look) => look.scalars[key]));
  const { traits } = drawingTraits(drawingNumbers(frames));
  const black = meanRgb(looks.map((look) => look.scalars.black_point)), white = meanRgb(looks.map((look) => look.scalars.white_point));
  const vx = looks.reduce((sum, look) => sum + (Number.isFinite(look.scalars.key_angle) ? look.scalars.key_strength * Math.cos(look.scalars.key_angle * Math.PI / 180) : 0), 0) / looks.length;
  const vy = looks.reduce((sum, look) => sum + (Number.isFinite(look.scalars.key_angle) ? look.scalars.key_strength * Math.sin(look.scalars.key_angle * Math.PI / 180) : 0), 0) / looks.length;
  return {
    categories: {
      theme: Number.isFinite(s("value_p50")) ? (s("value_p50") >= 0.5 ? "light" : "dark") : null,
      blacks: Number.isFinite(s("value_p5")) ? (s("value_p5") < 0.06 ? "true blacks" : "no true blacks") : null,
      darks: lean(black), highlights: lean(white),
      corners: Number.isFinite(s("vignette")) ? (s("vignette") < 0.92 ? "darker corners" : "even corners") : null,
      key: keyClass((Math.atan2(vy, vx) * 180 / Math.PI + 360) % 360, Math.hypot(vx, vy)),
      outline: traits.outline?.label ?? null, shading: traits.fill?.type ?? null, grain: traits.grain?.label ?? null
    },
    numbers: {
      outline_weight: traits.outline?.weight ?? null, outline_presence: traits.outline?.presence ?? null, outline_color: traits.outline?.color ?? null,
      shading_cel: traits.fill?.cel ?? null, shading_gradient: traits.fill?.gradient ?? null, shading_flat: traits.fill?.flat ?? null,
      grain_amount: traits.grain?.amount ?? null, black_point: hex(black), white_point: hex(white)
    }
  };
}

// What each category says, and which measure vouches for it.
const CATEGORY = {
  theme: ["value", (v) => `${v} theme`], blacks: ["value", (v) => v], darks: ["colour", (v) => `darks lean ${v}`], highlights: ["colour", (v) => `highlights lean ${v}`],
  corners: ["vignette", (v) => v], key: ["key", (v) => (v === "even" ? "light even across the frame" : `light from the ${v}`)],
  outline: ["outline", (v) => `lines: ${v}`], shading: ["shading", (v) => `shading: ${v}`], grain: ["grain", (v) => `grain: ${v}`]
};

/** Rule-or-habit counts of per-video categories: the majority value of each, kept when it holds in most videos. */
export function countRules(readings, unreliable = new Set()) {
  const rules = [];
  for (const [id, [measure, says]] of Object.entries(CATEGORY)) {
    if (unreliable.has(MEASURE_OF[measure])) continue;
    const values = readings.map((reading) => reading.categories[id]).filter((value) => value != null);
    if (!values.length) continue;
    const counts = new Map();
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
    const [value, count] = [...counts].sort((a, b) => b[1] - a[1])[0];
    const share = count / values.length;
    if (share >= HABIT_SHARE) rules.push({ id: `look.${id}`, value, says: `${says(value)} in ${count} of ${values.length} videos`, count, of: values.length, rule: share >= RULE_SHARE ? "rule" : "habit" });
  }
  return rules;
}

const FRAME_RANGES = ["value_p1", "value_p5", "value_p25", "value_p50", "value_p75", "value_p95", "value_p99", "value_peak", "value_mean", "value_spread", "saturation_p50", "saturation_p90", "colourfulness", "local_contrast", "vignette", "ink_fraction", "key_strength"];
const VIDEO_RANGES = ["outline_weight", "outline_presence", "shading_cel", "shading_gradient", "shading_flat", "grain_amount"];
/** The calibration measure that vouches for a range key (e.g. grain_amount → drawing.grain). */
export const rangeMeasure = (key) => MEASURE_OF[key.startsWith("value_") ? "value" : key.startsWith("saturation") || key === "colourfulness" ? "colour" : key.startsWith("outline") ? "outline" : key.startsWith("shading") ? "shading" : key.startsWith("grain") ? "grain" : key.startsWith("key") ? "key" : key];

// A class's saturated samples counted by hue bin, brightness (the top channel) and channel value:
// counts[((bin × 256 + v) × 3 + channel) × 256 + value]. A fixed 9 MB, so the hues of 20 videos cost what 1 does.
const hueCounts = () => new Uint32Array(HUE_BINS * 256 * 3 * 256);
function addHues(counts, hues) {
  for (let i = 0; i < hues.length; i += 4) {
    const r = hues[i + 1], g = hues[i + 2], b = hues[i + 3], at = (hues[i] * 256 + Math.max(r, g, b)) * 768;
    counts[at + r] += 1; counts[at + 256 + g] += 1; counts[at + 512 + b] += 1;
  }
}

/**
 * Per-hue colour from hueCounts: share of saturated non-ink samples in each
 * 30° bin, and the lit colour (per-channel median of its brightest 30%; the
 * brightness level the 30% ends in counts by share, so samples tied on
 * brightness are kept alike rather than by order).
 */
function hueSections(counts) {
  const byLevel = Array.from({ length: HUE_BINS }, (_, bin) => Array.from({ length: 256 }, (_, v) => {
    let n = 0;
    for (let x = 0, at = (bin * 256 + v) * 768; x < 256; x += 1) n += counts[at + x];
    return n;
  }));
  const sizes = byLevel.map((levels) => levels.reduce((a, b) => a + b, 0)), sampled = sizes.reduce((a, b) => a + b, 0);
  return byLevel.map((levels, bin) => {
    const n = sizes[bin];
    if (!n) return { hue: bin * 30, share: 0, lit: null };
    const m = Math.max(1, Math.round(n * 0.3)), weights = new Float64Array(256);
    for (let v = 255, left = m; v >= 0 && left > 0; v -= 1) if (levels[v]) { const take = Math.min(left, levels[v]); weights[v] = take / levels[v]; left -= take; }
    const middle = (channel) => {
      const hist = new Float64Array(256);
      for (let v = 0; v < 256; v += 1) if (weights[v]) for (let x = 0, at = (bin * 256 + v) * 768 + channel * 256; x < 256; x += 1) hist[x] += weights[v] * counts[at + x];
      const valueAt = (rank) => { let seen = 0; for (let x = 0; x < 256; x += 1) { seen += hist[x]; if (seen > rank + 1e-9) return x; } return 255; };
      const at = (m - 1) * 0.5, lo = valueAt(Math.floor(at)), hi = valueAt(Math.ceil(at));
      return lo + (hi - lo) * (at - Math.floor(at));
    };
    return { hue: bin * 30, share: round(n / sampled), lit: hex([0, 1, 2].map(middle)) };
  });
}

/** One class's section: ranges, rules, palette, hues (hueCounts), outline, key and channel knots. */
function classSection(entries, unreliable, counts) {
  const looks = entries.flatMap((entry) => entry.looks);
  const hist = emptyHist();
  for (const look of looks) addHist(hist, look.hist);
  const ranges = {};
  for (const key of FRAME_RANGES) { const r = range(looks.map((look) => look.scalars[key])); if (r) ranges[key] = r; }
  const readings = entries.map((entry) => entry.reading);
  for (const key of VIDEO_RANGES) { const r = range(readings.map((reading) => reading.numbers[key])); if (r) ranges[key] = r; }
  // Per-channel median, so the few blended pixels at a patch's edge (4:2:0 chroma) do not pull the lit colour.
  const hues = hueSections(counts);
  const angles = looks.filter((look) => Number.isFinite(look.scalars.key_angle));
  const vx = angles.reduce((sum, look) => sum + look.scalars.key_strength * Math.cos(look.scalars.key_angle * Math.PI / 180), 0) / Math.max(1, looks.length);
  const vy = angles.reduce((sum, look) => sum + look.scalars.key_strength * Math.sin(look.scalars.key_angle * Math.PI / 180), 0) / Math.max(1, looks.length);
  const outlineColors = readings.map((reading) => reading.numbers.outline_color).filter(Boolean);
  return {
    frames: looks.length, videos: entries.length,
    ranges, rules: countRules(readings, unreliable),
    palette: entries.flatMap((entry) => entry.palette).length ? mergePalettes(entries.map((entry) => entry.palette)) : [],
    hues,
    outline: { color: outlineColors.length ? outlineColors.sort()[outlineColors.length >> 1] : null },
    key: { angle: round((Math.atan2(vy, vx) * 180 / Math.PI + 360) % 360, 1), strength: round(Math.hypot(vx, vy)), side: keyClass((Math.atan2(vy, vx) * 180 / Math.PI + 360) % 360, Math.hypot(vx, vy)) },
    black_point: hex(meanRgb(looks.map((look) => look.scalars.black_point))), white_point: hex(meanRgb(looks.map((look) => look.scalars.white_point))),
    channels: channelKnots(hist)
  };
}

// Palettes of several videos as one: each video's clusters weighted equally, near-twins merged, top 8.
function mergePalettes(lists) {
  const out = [];
  for (const list of lists) for (const entry of list) {
    const twin = out.find((other) => Math.hypot(...other.rgb.map((v, i) => v - entry.rgb[i])) < 18);
    if (twin) twin.weight += entry.weight / lists.length; else out.push({ rgb: entry.rgb, weight: entry.weight / lists.length });
  }
  return out.sort((a, b) => b.weight - a.weight).slice(0, 8).map((entry) => ({ hex: hex(entry.rgb), weight: round(entry.weight) }));
}

/**
 * The unreliable look measures: those with no clip (LOOK_UNCALIBRATED), plus
 * every measure a `style calibrate` report marks unreliable.
 */
export function unreliableMeasures(calibration = null) {
  const out = new Set(LOOK_UNCALIBRATED);
  for (const entry of calibration?.measures ?? []) if (entry.status === "unreliable") out.add(entry.measure);
  return out;
}

/**
 * Learn the look layer of a set (launchclip.look-layer.v1).
 * set: {dir, videos: [{id, path}]}. options: {count (frames a video; default
 * every LOOK_STEP-th, 10–30), calibration (a `style calibrate` report), base
 * (a look-layer section of renders to grade from: the cube takes the base's
 * look to this set's, per class), out (folder for grade-<class>.cube),
 * captions (false: no caption masking)}. adapters: {frames(video) → rgb24
 * frames, run (ffmpeg runner)}.
 */
export async function learnLook(set, options = {}, adapters = {}) {
  const videos = set?.videos ?? [];
  if (!videos.length) throw new Error("learnLook needs a set with at least one video");
  const unreliable = unreliableMeasures(options.calibration);
  const sample = adapters.frames ?? ((video) => sampleDrawingFrames(path.resolve(set.dir ?? ".", video.path), { image: /\.(png|jpe?g|webp)$/i.test(video.path), count: options.count ?? null }, adapters.run));
  const byClass = { all: [], day: [], night: [] }, counts = {};
  let excluded = 0;
  for (const video of videos) {
    let frames = await sample(video);
    if (options.captions !== false && frames.length >= 4) {
      const captions = detectCaptions(frames);
      if (captions?.position) frames = framesWithoutBand(frames, captions);
    }
    const looks = frames.map((frame) => ({ frame, look: frameLook(frame) }));
    const groups = { all: [], day: [], night: [] };
    for (const item of looks) {
      const cls = lightClass(item.look.scalars);
      if (cls === "excluded") { excluded += 1; continue; }
      groups.all.push(item); groups[cls].push(item);
    }
    for (const [cls, items] of Object.entries(groups)) {
      if (!items.length) continue;
      const kept = items.map((item) => item.frame);
      for (const item of items) addHues(counts[cls] ??= hueCounts(), item.look.hues);
      // A class holding all of a video's kept frames reads as "all" does: reuse that rather than measure the frames again.
      if (cls !== "all" && items.length === groups.all.length) { byClass[cls].push(byClass.all.at(-1)); continue; }
      byClass[cls].push({
        id: video.id, looks: items.map((item) => item.look), reading: videoReading(items.map((item) => item.look), kept),
        palette: paletteClusters(samplePixels(kept), { k: 8 }).slice(0, 8)
      });
    }
    // Only the counts of a video's samples are kept across the set.
    for (const item of looks) item.look.hues = null;
  }
  const classes = {};
  for (const [cls, entries] of Object.entries(byClass)) if (entries.length) classes[cls] = classSection(entries, unreliable, counts[cls]);
  const notes = [`light classes by value: night under non-ink median Y' ${NIGHT_BELOW}; ${excluded} blank or fade frames excluded; golden hour and interior are not told apart`];
  if (videos.length < 5) notes.push(`thin: ${videos.length} videos; a rule needs about 20 to be told from a habit`);
  if (!options.calibration) notes.push("no calibration report given: only measures with no clip are marked unreliable");
  // The grade per class, fitted from the base's look (its same class, else its whole set).
  if (options.base) {
    for (const [cls, section] of Object.entries(classes)) {
      if (cls === "all" && Object.keys(classes).length > 1) continue;
      const from = options.base.classes?.[cls]?.channels ?? options.base.classes?.all?.channels;
      const fitted = unreliable.has(MEASURE_OF.grade) ? null : fitGrade(from, section.channels);
      if (!fitted) continue;
      section.grade = { file: `grade-${cls}.cube`, curves: fitted.curves, capped: fitted.capped };
      if (options.out) {
        await mkdir(options.out, { recursive: true });
        await writeFile(path.join(options.out, section.grade.file), cubeText(gradeCube(fitted), `launchclip learned grade ${cls}`));
      }
    }
  } else notes.push("no base look given: no grade fitted (the cube takes a base render's look to the set's)");
  const flagged = [...unreliable].filter((measure) => measure.startsWith("look.") || Object.values(MEASURE_OF).includes(measure));
  const top = classes.all ?? Object.values(classes)[0];
  return {
    schema: LOOK_LAYER_SCHEMA, videos: videos.length,
    rules: top?.rules ?? [], ranges: top?.ranges ?? {},
    unreliable: [...new Set(flagged)].sort(), notes,
    light_classes: { method: "value", night_below: NIGHT_BELOW, excluded_frames: excluded, unreliable: ["golden", "interior"] },
    classes
  };
}

// Every 4th pixel of frames, for the palette (k-means over all would be slow at 960 px).
// One shared [r, g, b] per colour: k-means only reads them, and 12M fresh arrays a class took ~700 MB.
function samplePixels(frames) {
  const pixels = [], seen = new Map();
  for (const frame of frames) for (let i = 0; i + 2 < frame.data.length; i += 12) {
    const r = frame.data[i], g = frame.data[i + 1], b = frame.data[i + 2], key = (r << 16) | (g << 8) | b;
    let rgb = seen.get(key);
    if (!rgb) seen.set(key, rgb = [r, g, b]);
    pixels.push(rgb);
  }
  return pixels;
}

/**
 * Compare two look sections measure by measure (top-level ranges): a measure
 * overlaps when the p10–p90 spans meet. → {overlap: [ids], apart: [ids]}
 * Stable sets overlap; distinct styles stand apart on some measures.
 */
export function compareLooks(a, b) {
  const overlap = [], apart = [];
  for (const [key, ra] of Object.entries(a?.ranges ?? {})) {
    const rb = b?.ranges?.[key];
    if (!rb) continue;
    (ra.p10 <= rb.p90 && rb.p10 <= ra.p90 ? overlap : apart).push(key);
  }
  return { overlap, apart };
}
