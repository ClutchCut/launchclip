// The cast layer of a learned style (docs/LEARNED_STYLES_RFC.md §6): how a
// channel draws its people, measured from full-resolution frames, and an
// original cast drawn that way (cast/cast.json). Never the channel's own
// characters: counts and ranges only, and new people from generateCast.
//
//   figuresInFrame(frame)           → [figure]: each face found, measured (below)
//   measureCast(frames)             → {figures, frames, placement}: one video's figures
//   castTraits(records, labels)     → {traits, ranges, unreliable, notes}: a set's figures as traits
//   chooseCastStyle(traits)         → {style, fits, misses, ranked}: the drawing style that fits
//   learnCast(set, options, adapters) → {traits, ranges, style, cast, unreliable, notes, per_video}
//
// A face is a closed, near-even fill inside a dark outline, roughly round,
// with two dark eyes side by side in it: drawn people of every inked style
// have one, backgrounds and captions do not. From each face:
//   head       its height and width (px and share of the frame), its shape
//   eyes       dots (small and solid), large (big, with a gloss) or full (a
//              white with a pupil); the mouth: a line or open
//   outline    the run of ink outward from the face's edge: weight (share of
//              the head's width) and colour
//   fill       flat or gradient across the face; across faces, how much the
//              face's tone moves (the scene's light on it)
//   figure     the ink joined to the face's outline (an inked figure is one
//              piece of ink): its bottom gives the figure's height, in heads
//              (heads_tall) and as a share of the frame; a figure that runs
//              out of the frame or its window is not counted for height
//   limbs      across the lower legs, each ink run with the same colour both
//              sides is a stick limb; an ink edge between two colours is a
//              filled limb's outline. weight: the stick's width / the head's
// Per frame, how many faces share it and how even the background is (a lit
// 3D set has gradients and texture; a 2D set is flat fills).
// What the masks cannot read (hands, clothing detail, hats and glasses, how
// figures stand in the set) comes from the agent's labels (cast.labels.json,
// the skill path's agent-labels flow) or stays unmeasured.
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { DRAWING_STYLES, styleGeometry, styleHeight } from "@launchclip/core/characters/styles.mjs";
import { normalizeRigParams } from "@launchclip/core/characters/rig.mjs";
import { generateCast } from "@launchclip/core/characters/generate.mjs";
import { frameFills, lumaPlane } from "../drawing_traits.js";
import { bandRows, frameArgs } from "../frame_read.js";
import { detectCaptions } from "../style_reference.js";

export const CAST_SCHEMA = "launchclip.cast.v1";
export const CAST_LABELS_FILE = "cast.labels.json";
// The labels the agent gives for what the masks cannot read.
export const CAST_LABELS = Object.freeze({
  hands: ["none", "dots", "mittens", "fingers"],
  clothing: ["none", "simple", "detailed"],
  placement: ["cards-in-3d", "2d-on-2d", "mixed"],
  limbs: ["stick", "filled"],
  eyes: ["dots", "large", "full"]
});
// Frames read a video, spread over it, at full resolution.
export const CAST_FRAMES = 16;

const INK = 64; // luma below this is ink
const WALL = 40; // an outline's core: darker than the deepest skin tone (ebony, luma 50)
const TOLERANCE = 10; // neighbouring fill pixels differ by at most this (per channel)
const MIN_HEAD = 0.035; // a face at least this share of the frame's width (smaller ones are too few pixels to read)
const round = (value, places = 3) => (Number.isFinite(value) ? Math.round(value * 10 ** places) / 10 ** places : null);
const median = (list) => quantile(list, 0.5);
function quantile(list, p) {
  const sorted = list.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const at = (sorted.length - 1) * p, lo = Math.floor(at), hi = Math.ceil(at);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
}
const share = (list, test) => (list.length ? list.filter(test).length / list.length : null);
const mode = (list) => { const counts = {}; for (const value of list) if (value != null) counts[value] = (counts[value] ?? 0) + 1; return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; };
const hex = (rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;

// ---------------------------------------------------------------------------
// One frame

/** Regions of near-even colour (4-connected), walled by the darkest ink (an outline's core is darker than the deepest skin tone): → {label: Int32Array, regions: [{id, area, x0, y0, x1, y1, sum: [r,g,b]}]} */
function evenRegions(frame, luma) {
  const { width: W, height: H, data } = frame;
  const label = new Int32Array(W * H).fill(-1);
  const regions = [];
  const stack = new Int32Array(W * H);
  const close = (a, b) => Math.abs(data[a * 3] - data[b * 3]) <= TOLERANCE && Math.abs(data[a * 3 + 1] - data[b * 3 + 1]) <= TOLERANCE && Math.abs(data[a * 3 + 2] - data[b * 3 + 2]) <= TOLERANCE;
  for (let start = 0; start < W * H; start++) {
    if (label[start] !== -1 || luma[start] < WALL) continue;
    const id = regions.length, region = { id, area: 0, x0: W, y0: H, x1: 0, y1: 0, sum: [0, 0, 0] };
    let top = 0;
    stack[top++] = start; label[start] = id;
    while (top) {
      const i = stack[--top], x = i % W, y = (i - x) / W;
      region.area++; region.sum[0] += data[i * 3]; region.sum[1] += data[i * 3 + 1]; region.sum[2] += data[i * 3 + 2];
      if (x < region.x0) region.x0 = x; if (x > region.x1) region.x1 = x; if (y < region.y0) region.y0 = y; if (y > region.y1) region.y1 = y;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
        if (j >= 0 && label[j] === -1 && luma[j] >= WALL && close(i, j)) { label[j] = id; stack[top++] = j; }
      }
    }
    regions.push(region);
  }
  return { label, regions };
}

/**
 * Dark marks on a face (eyes, mouth, brows drawn in ink): 8-connected ink
 * inside the face's box, kept when most of what lies 2 px around it is the
 * face itself (hair or an outline joined to the face is not). light: the
 * share around it lighter than the face and not the face (an eye's white).
 * edge: it runs out of the face's box (glasses do; eyes and a mouth do not).
 * → [{area, x0, y0, x1, y1, cx, cy, skin, light, edge}]
 */
function marksOf(frame, luma, label, region, ink) {
  const { width: W } = frame;
  const { x0: bx0, y0: by0, x1: bx1, y1: by1, id } = region;
  const faceLuma = faceTone(region);
  const seen = new Set(), marks = [];
  for (let y = by0 + 1; y < by1; y++) for (let x = bx0 + 1; x < bx1; x++) {
    const i = y * W + x;
    if (luma[i] >= ink || seen.has(i)) continue;
    const mark = { area: 0, x0: x, y0: y, x1: x, y1: y, sx: 0, sy: 0, around: 0, skin: 0, light: 0, edge: false };
    const stack = [i]; seen.add(i);
    while (stack.length) {
      const k = stack.pop(), kx = k % W, ky = (k - kx) / W;
      mark.area++; mark.sx += kx; mark.sy += ky;
      if (kx < mark.x0) mark.x0 = kx; if (kx > mark.x1) mark.x1 = kx; if (ky < mark.y0) mark.y0 = ky; if (ky > mark.y1) mark.y1 = ky;
      if (kx <= bx0 || kx >= bx1 || ky <= by0 || ky >= by1) mark.edge = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const nx = kx + dx, ny = ky + dy, n = ny * W + nx;
        if (nx < bx0 || nx > bx1 || ny < by0 || ny > by1) { mark.edge = true; continue; }
        if (luma[n] < ink) { if (!seen.has(n)) { seen.add(n); stack.push(n); } continue; }
        if (dx && dy) continue;
        // 2 px out, past the anti-aliased edge.
        const fx = kx + dx * 2, fy = ky + dy * 2, f = fy * W + fx;
        if (fx < bx0 || fx > bx1 || fy < by0 || fy > by1 || luma[f] < ink) continue;
        mark.around++;
        if (label[f] === id) mark.skin++; else if (luma[f] > faceLuma + 12) mark.light++;
      }
    }
    if (!mark.around) continue;
    marks.push({ ...mark, cx: mark.sx / mark.area, cy: mark.sy / mark.area, skin: mark.skin / mark.around, light: mark.light / mark.around });
  }
  return marks;
}

const faceTone = (region) => (0.299 * region.sum[0] + 0.587 * region.sum[1] + 0.114 * region.sum[2]) / region.area;
// Ink on a face: darker than INK and than the face itself (a deep skin tone is near ink).
const inkOn = (region) => Math.min(INK, faceTone(region) - 14);

/** Two eyes side by side among a face's marks → [left, right] or null. */
function eyePair(marks, head) {
  const w = head.x1 - head.x0 + 1, h = head.y1 - head.y0 + 1, area = Math.PI * w * h / 4;
  const candidates = marks.filter((mark) => !mark.edge && mark.area >= area * 0.001 && mark.area <= area * 0.05 && mark.skin + mark.light >= 0.6 && mark.cy < head.y0 + h * 0.78);
  let best = null;
  for (let i = 0; i < candidates.length; i++) for (let j = i + 1; j < candidates.length; j++) {
    const [a, b] = [candidates[i], candidates[j]].sort((p, q) => p.cx - q.cx);
    const dx = b.cx - a.cx, dy = Math.abs(b.cy - a.cy), ratio = Math.max(a.area, b.area) / Math.min(a.area, b.area);
    if (dx < w * 0.15 || dx > w * 0.75 || dy > h * 0.12 || ratio > 2.5) continue;
    const score = a.area + b.area;
    if (!best || score > best.score) best = { score, pair: [a, b] };
  }
  return best?.pair ?? null;
}

// Eye size: the side of a square of the eye's ink over the head's width (a brow joined to the eye adds little).
const eyeSize = (eye, headWidth) => Math.sqrt(eye.area) / headWidth;
// An eye drawn as a white with an outline is a thin ring of ink in its box; a dot (with or without a gloss) fills it.
const eyeKind = (eye, headWidth) => (eye.area / ((eye.x1 - eye.x0 + 1) * (eye.y1 - eye.y0 + 1)) < 0.45 ? "full" : eyeSize(eye, headWidth) >= 0.11 ? "large" : "dots");

/** Below the face's widest row, its depth over its half width: 1 for a round chin (a circle), more for an egg, less for a flat one. */
function lowerCurve(frame, label, region) {
  const { width: W } = frame;
  let widest = region.y0, most = 0;
  for (let y = region.y0; y <= region.y1; y++) {
    let n = 0;
    for (let x = region.x0; x <= region.x1; x++) if (label[y * W + x] === region.id) n++;
    if (n > most) { most = n; widest = y; }
  }
  return (region.y1 - widest) / ((region.x1 - region.x0 + 1) / 2);
}

/** The ink run outward from the face's edge along `rays` directions → {weight (px), color} or null. */
function outlineOf(frame, luma, label, region, ellipse, ink, rays = 48) {
  const { width: W, height: H, data } = frame;
  const runs = [], colors = [];
  for (let k = 0; k < rays; k++) {
    const a = (k / rays) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
    let t = 0, x, y;
    // Out from the centre to the face's last pixel on this ray.
    for (let s = 0; s < 2 * Math.max(ellipse.rx, ellipse.ry); s++) {
      x = Math.round(ellipse.cx + dx * s); y = Math.round(ellipse.cy + dy * s);
      if (x < 0 || y < 0 || x >= W || y >= H) break;
      if (label[y * W + x] === region.id) t = s;
    }
    let run = 0, start = null;
    for (let s = t + 1; s < t + Math.max(ellipse.rx, ellipse.ry) * 0.5; s++) {
      x = Math.round(ellipse.cx + dx * s); y = Math.round(ellipse.cy + dy * s);
      if (x < 0 || y < 0 || x >= W || y >= H) break;
      const dark = luma[y * W + x] < ink;
      if (dark) { if (start === null) { if (s - t > 3) break; start = s; } run++; const i = (y * W + x) * 3; colors.push([data[i], data[i + 1], data[i + 2]]); } else if (start !== null) break;
    }
    if (run) runs.push(run);
  }
  if (runs.length < rays * 0.3) return null;
  const color = [0, 1, 2].map((c) => median(colors.map((rgb) => rgb[c])));
  return { weight: median(runs), presence: runs.length / rays, color };
}

/** How the face's tone runs: a plane fitted to its luma → {span (levels across the face), residual} */
function fillOf(frame, luma, label, region) {
  const { width: W } = frame;
  let n = 0, sx = 0, sy = 0, sv = 0, sxx = 0, syy = 0, sxv = 0, syv = 0, svv = 0;
  const cx = (region.x0 + region.x1) / 2, cy = (region.y0 + region.y1) / 2;
  for (let y = region.y0; y <= region.y1; y += 2) for (let x = region.x0; x <= region.x1; x += 2) {
    const i = y * W + x;
    if (label[i] !== region.id) continue;
    const u = x - cx, v = y - cy, l = luma[i];
    n++; sx += u; sy += v; sv += l; sxx += u * u; syy += v * v; sxv += u * l; syv += v * l; svv += l * l;
  }
  if (n < 8) return null;
  const mu = sx / n, mv = sy / n, ml = sv / n;
  const gx = (sxv / n - mu * ml) / Math.max(1e-9, sxx / n - mu * mu), gy = (syv / n - mv * ml) / Math.max(1e-9, syy / n - mv * mv);
  const span = Math.hypot(gx * (region.x1 - region.x0), gy * (region.y1 - region.y0));
  const variance = Math.max(0, svv / n - ml * ml);
  return { span, residual: Math.sqrt(variance), luma: ml };
}

/** Ink in a window that is a line: at most `max` px across, horizontally or vertically → Uint8Array over the window. */
function thinInk(luma, W, left, right, top, floor, max) {
  const w = right - left + 1, h = floor - top + 1, out = new Uint8Array(w * h);
  const hrun = new Uint16Array(w * h), vrun = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w;) {
    if (luma[(y + top) * W + x + left] >= INK) { x++; continue; }
    let e = x; while (e < w && luma[(y + top) * W + e + left] < INK) e++;
    for (let k = x; k < e; k++) hrun[y * w + k] = e - x;
    x = e;
  }
  for (let x = 0; x < w; x++) for (let y = 0; y < h;) {
    if (luma[(y + top) * W + x + left] >= INK) { y++; continue; }
    let e = y; while (e < h && luma[(e + top) * W + x + left] < INK) e++;
    for (let k = y; k < e; k++) vrun[k * w + x] = e - y;
    y = e;
  }
  for (let i = 0; i < w * h; i++) if (hrun[i] && Math.min(hrun[i], vrun[i]) <= max) out[i] = 1;
  return out;
}

/** The figure under a face: the ink joined to the face's outline, within a window of heads → {bottom, cut, legs: {stick, edge, widths}} */
function figureOf(frame, luma, region, ellipse, inkRing) {
  const { width: W, height: H, data } = frame;
  const hw = region.x1 - region.x0 + 1, hh = region.y1 - region.y0 + 1;
  const left = Math.max(0, Math.floor(ellipse.cx - hw * 2.2)), right = Math.min(W - 1, Math.ceil(ellipse.cx + hw * 2.2));
  const top = Math.max(0, region.y0 - hh), floor = Math.min(H - 1, region.y1 + hh * 9);
  const seen = new Uint8Array((right - left + 1) * (floor - top + 1));
  const at = (x, y) => (y - top) * (right - left + 1) + (x - left);
  const stack = [];
  for (const [x, y] of inkRing) if (x >= left && x <= right && y >= top && y <= floor && !seen[at(x, y)]) { seen[at(x, y)] = 1; stack.push(x, y); }
  // Only line ink is followed: a dark area (hair, a shadow, a dark floor) is wide both ways and stops the trace.
  const maxLine = Math.max(4, hw * 0.16);
  const line = thinInk(luma, W, left, right, top, floor, maxLine);
  let bottom = region.y1, touches = false;
  while (stack.length) {
    const y = stack.pop(), x = stack.pop();
    // The figure's own height is read under its head; furniture it touches to the side does not count.
    if (y > bottom && Math.abs(x - ellipse.cx) <= hw * 0.6) bottom = y;
    if (y >= floor || y >= H - 2) touches = true;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < left || nx > right || ny < top || ny > floor || seen[at(nx, ny)] || !line[at(nx, ny)]) continue;
      seen[at(nx, ny)] = 1; stack.push(nx, ny);
    }
  }
  // The lower legs: ink runs of this figure across rows from 70% to 92% of its height.
  const legs = { stick: 0, edge: 0, widths: [] };
  const height = bottom - region.y0;
  if (height > hh * 1.4) {
    for (let y = Math.round(region.y0 + height * 0.7); y <= region.y0 + height * 0.92; y += 2) {
      const bandRight = Math.min(right, Math.round(ellipse.cx + hw * 0.6));
      let x = Math.max(left, Math.round(ellipse.cx - hw * 0.6));
      while (x <= bandRight) {
        if (!seen[at(x, y)]) { x++; continue; }
        const x0 = x; while (x <= bandRight && seen[at(x, y)]) x++;
        const x1 = x - 1, pad = 3;
        if (x0 - pad < 0 || x1 + pad >= W) continue;
        const a = (y * W + x0 - pad) * 3, b = (y * W + x1 + pad) * 3;
        if (luma[y * W + x0 - pad] < INK || luma[y * W + x1 + pad] < INK) continue;
        // A lit set shades the ground either side of a stick a little; a filled limb's edge has its fill on one side.
        const same = Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2]) < 90;
        if (same) { legs.stick++; legs.widths.push(x1 - x0 + 1); } else legs.edge++;
      }
    }
  }
  return { bottom, cut: touches, legs };
}

/**
 * The faces of one rgb24 frame ({width, height, data}), each measured. →
 * [{head: {x, y, w, h, share_w, share_h, aspect}, eyes, mouth, outline, fill,
 *   figure: {heads_tall, share_h} | null, limbs: {kind, weight} | null}]
 */
export function figuresInFrame(frame, luma = lumaPlane(frame), { band = null } = {}) {
  const { width: W, height: H } = frame;
  const { label, regions } = evenRegions(frame, luma);
  const minSide = Math.max(12, W * MIN_HEAD);
  const out = [];
  for (const region of regions) {
    const w = region.x1 - region.x0 + 1, h = region.y1 - region.y0 + 1;
    if (w < minSide || h < minSide || w > W * 0.9 || h / w < 0.6 || h / w > 1.6) continue;
    const ellipse = { cx: (region.x0 + region.x1) / 2, cy: (region.y0 + region.y1) / 2, rx: w / 2, ry: h / 2 };
    // Caption words are white fills in a black outline too: nothing is read in their band.
    if (band && ellipse.cy >= band[0] && ellipse.cy <= band[1]) continue;
    // Much of the ellipse is the face (a beard or a fringe takes the rest).
    if (region.area < Math.PI * ellipse.rx * ellipse.ry * 0.4) continue;
    // A face has a chin: a shirt or a sign cut off flat below its widest row does not.
    const lower = lowerCurve(frame, label, region);
    if (lower < 0.45) continue;
    const ink = inkOn(region);
    if (ink < 16) continue;
    const marks = marksOf(frame, luma, label, region, ink);
    // Two eyes apart: a face behind glasses (the frames join the eyes) is not read; caption letters read like one.
    const eyes = eyePair(marks, region);
    if (!eyes) continue;
    const eyeLine = (eyes[0].cy + eyes[1].cy) / 2;
    const mouth = marks.filter((mark) => !mark.edge && !eyes.includes(mark) && mark.cy > eyeLine + h * 0.08 && mark.skin >= 0.5 && Math.abs(mark.cx - ellipse.cx) < w * 0.25).sort((a, b) => b.area - a.area)[0] ?? null;
    const outline = outlineOf(frame, luma, label, region, ellipse, ink);
    // A drawn face is inked most of the way round (hair counts: it is as dark): a patch of a lit set is not.
    if (!outline || outline.presence < 0.6) continue;
    const fill = fillOf(frame, luma, label, region);
    // The face's own outline: ink pixels just outside its edge, where the figure's ink starts.
    const ring = [];
    for (let k = 0; k < 96; k++) {
      const a = (k / 96) * Math.PI * 2;
      for (let s = 1.0; s < 1.25; s += 0.03) {
        const x = Math.round(ellipse.cx + Math.cos(a) * ellipse.rx * s), y = Math.round(ellipse.cy + Math.sin(a) * ellipse.ry * s);
        if (x >= 0 && y >= 0 && x < W && y < H && luma[y * W + x] < ink) { ring.push([x, y]); break; }
      }
    }
    const figure = figureOf(frame, luma, region, ellipse, ring);
    // Heads are counted in head widths from where a round head's top would be: hair and hats hide the top of the face, never its width.
    const headTop = Math.min(region.y0, region.y1 - w);
    const heads = (figure.bottom - headTop) / w;
    const legs = figure.legs, crossings = legs.stick + legs.edge;
    out.push({
      head: { x: Math.round(ellipse.cx), y: Math.round(ellipse.cy), w, h, share_w: round(w / W), share_h: round(Math.max(h, w) / H), aspect: round(h / w, 2), lower: round(lower, 2) },
      eyes: { kind: eyeKind(eyes[0], w), size: round((eyeSize(eyes[0], w) + eyeSize(eyes[1], w)) / 2), apart: round((eyes[1].cx - eyes[0].cx) / w) },
      mouth: mouth ? { kind: (mouth.y1 - mouth.y0 + 1) / (mouth.x1 - mouth.x0 + 1) < 0.45 ? "line" : "open" } : { kind: "none" },
      outline: outline ? { weight: round(outline.weight / w), px: round(outline.weight * 1080 / Math.min(W, H), 1), color: hex(outline.color) } : null,
      fill: fill ? { span: round(fill.span, 1), residual: round(fill.residual, 1), luma: round(fill.luma, 1), color: hex(region.sum.map((v) => v / region.area)) } : null,
      figure: !figure.cut && heads >= 1.4 ? { heads_tall: round(heads, 2), share_h: round((figure.bottom - headTop) / H), legs: crossings >= 4 } : null,
      limbs: crossings >= 4 ? { kind: legs.stick / crossings >= 0.6 ? "stick" : "filled", weight: legs.widths.length ? round(median(legs.widths) / w) : null } : null
    });
  }
  return out;
}

/** How even a frame's background is: the share of smooth blocks that are gradient or texture (a lit 3D set) rather than flat (frameFills). */
export function backgroundShading(frame, luma = lumaPlane(frame)) {
  const fills = frameFills(frame, luma);
  return fills.smooth ? round((fills.gradient + fills.textured) / fills.smooth) : null;
}

/**
 * One video's frames → {frames, figures: [figure + frame index], per_frame:
 * [{faces, shading}]}. captions: detectCaptions' result (its band is left
 * out); detected here when not given and there are enough frames.
 */
export function measureCast(frames, { captions } = {}) {
  const figures = [], perFrame = [];
  if (captions === undefined) captions = frames.length >= 4 ? detectCaptions(frames) : null;
  frames.forEach((frame, index) => {
    const luma = lumaPlane(frame);
    const found = figuresInFrame(frame, luma, { band: bandRows(captions, frame.height) });
    for (const figure of found) figures.push({ ...figure, frame: index });
    perFrame.push({ faces: found.length, shading: backgroundShading(frame, luma) });
  });
  return { frames: frames.length, figures, per_frame: perFrame };
}

// ---------------------------------------------------------------------------
// A set

const range = (list, places = 3) => (list.filter(Number.isFinite).length ? [round(quantile(list, 0.1), places), round(quantile(list, 0.9), places)] : null);
const sure = (count, enough) => round(Math.min(1, count / enough), 2);

/**
 * A set's measured figures (measureCast records) as traits, with ranges
 * (10th to 90th percentile) and how sure each is, and the agent's labels
 * where the masks cannot read. → {traits, ranges, unreliable: [measure], notes}
 */
export function castTraits(records, labels = null) {
  const figures = records.flatMap((record) => record.figures);
  const perFrame = records.flatMap((record) => record.per_frame);
  const notes = [], unreliable = [];
  const pick = (get) => figures.map(get).filter((value) => value != null);
  // Height only from figures whose legs were read (standing in view, not behind a desk or cut by the frame).
  const tall = pick((f) => (f.figure?.legs ? f.figure.heads_tall : null)), limbs = pick((f) => f.limbs?.kind), limbWeights = pick((f) => f.limbs?.weight);
  const eyes = pick((f) => f.eyes.kind), mouths = pick((f) => f.mouth.kind);
  const fills = figures.filter((f) => f.fill);
  const traits = {
    figures: figures.length,
    frames: perFrame.length,
    head: { aspect: round(median(pick((f) => f.head.aspect)), 2), lower: round(median(pick((f) => f.head.lower)), 2), shape: null, share_h: round(median(pick((f) => f.head.share_h))), confidence: sure(figures.length, 20) },
    // Sure when enough figures agree: on a lit set legs are often hidden or stand in shadow, and the reads spread.
    heads_tall: { value: round(median(tall), 2), confidence: round(sure(tall.length, 6) * agree(quantile(tall, 0.9) / quantile(tall, 0.1), 1.5, 2.2), 2) },
    eyes: { kind: mode(eyes), share: round(share(eyes, (kind) => kind === mode(eyes)), 2), size: round(median(pick((f) => f.eyes.size))), confidence: sure(eyes.length, 20) },
    mouth: { kind: mode(mouths.filter((kind) => kind !== "none")) ?? "none", confidence: sure(mouths.length, 20) },
    limbs: { kind: mode(limbs), share: round(share(limbs, (kind) => kind === mode(limbs)), 2), weight: round(median(limbWeights)), confidence: round(sure(limbs.length, 8) * Math.max(0, Math.min(1, (share(limbs, (kind) => kind === mode(limbs)) - 0.5) / 0.3)), 2) },
    outline: { weight: round(median(pick((f) => f.outline?.weight))), px: round(median(pick((f) => f.outline?.px)), 1), color: mode(pick((f) => f.outline?.color && quantize(f.outline.color))), confidence: sure(pick((f) => f.outline).length, 20) },
    fill: {
      shading: share(fills, (f) => f.fill.span >= 10) >= 0.5 ? "gradient" : "flat",
      lit: round(Math.sqrt(variance(fills.map((f) => f.fill.luma))), 1),
      color: mode(fills.map((f) => quantize(f.fill.color))),
      confidence: sure(fills.length, 20)
    },
    figure_share: { value: round(median(pick((f) => (f.figure?.legs ? f.figure.share_h : null)))), confidence: sure(tall.length, 10) },
    together: { median: round(median(perFrame.filter((frame) => frame.faces).map((frame) => frame.faces)), 1), max: Math.max(0, ...perFrame.map((frame) => frame.faces)), two_or_more: round(share(perFrame.filter((frame) => frame.faces), (frame) => frame.faces >= 2), 2), confidence: sure(perFrame.length, 30) },
    placement: { shading: round(median(perFrame.map((frame) => frame.shading))), kind: null, confidence: sure(perFrame.length, 30) },
    hands: null, clothing: null,
    accessories: null
  };
  traits.head.shape = traits.head.lower == null ? null : traits.head.lower < 0.8 ? "flat" : traits.head.lower <= 1.2 ? "round" : "egg";
  // Scene light on the figures: the faces' tone moves with the set while each face stays even.
  traits.fill.by_scene = traits.fill.lit >= 10;
  traits.placement.kind = traits.placement.shading == null ? null : traits.placement.shading >= 0.35 ? "cards-in-3d" : "2d-on-2d";
  // The agent's labels: what the masks cannot read, and a check on what they can.
  if (labels) {
    if (CAST_LABELS.hands.includes(labels.hands)) traits.hands = labels.hands;
    if (CAST_LABELS.clothing.includes(labels.clothing)) traits.clothing = labels.clothing;
    if (labels.accessories && typeof labels.accessories === "object") traits.accessories = { hats: clampRate(labels.accessories.hats), glasses: clampRate(labels.accessories.glasses), by: "agent" };
    if (CAST_LABELS.placement.includes(labels.placement)) {
      if (traits.placement.kind && labels.placement !== traits.placement.kind) notes.push(`placement: the agent labelled ${labels.placement}, the background measures ${traits.placement.kind} (${traits.placement.shading} of its even blocks shaded); the label is kept`);
      traits.placement.kind = labels.placement; traits.placement.by = "agent";
    }
    if (CAST_LABELS.limbs.includes(labels.limbs) && traits.limbs.confidence < 0.5) { traits.limbs.kind = labels.limbs; traits.limbs.by = "agent"; }
    if (Number.isFinite(labels.heads_tall) && traits.heads_tall.confidence < 0.5) { traits.heads_tall.value = round(labels.heads_tall, 2); traits.heads_tall.by = "agent"; }
    if (CAST_LABELS.eyes.includes(labels.eyes) && traits.eyes.confidence < 0.5) { traits.eyes.kind = labels.eyes; traits.eyes.by = "agent"; }
  } else notes.push(`hands, clothing and accessories were not labelled (no ${CAST_LABELS_FILE}): the cast keeps its set's defaults for them`);
  for (const [measure, trait] of Object.entries(traits)) if (trait && typeof trait === "object" && "confidence" in trait && trait.confidence < 0.5 && !trait.by) unreliable.push(`cast.${measure}`);
  if (!figures.length) notes.push("no drawn faces were found in the frames: the set's people are not drawn as inked figures, or too small to read");
  const ranges = {
    heads_tall: range(tall, 2), head_share: range(pick((f) => f.head.share_h)), head_lower: range(pick((f) => f.head.lower), 2),
    eye_size: range(pick((f) => f.eyes.size)), outline_weight: range(pick((f) => f.outline?.weight)), outline_px: range(pick((f) => f.outline?.px), 1),
    limb_weight: range(limbWeights), figure_share: range(pick((f) => (f.figure?.legs ? f.figure.share_h : null))),
    faces_per_frame: range(perFrame.filter((frame) => frame.faces).map((frame) => frame.faces), 1), background_shading: range(perFrame.map((frame) => frame.shading))
  };
  // A labelled height stands for the measured range: the style is held to within 15% of it.
  if (traits.heads_tall.by === "agent") ranges.heads_tall = [round(traits.heads_tall.value * 0.85, 2), round(traits.heads_tall.value * 1.15, 2)];
  return { traits, ranges, unreliable: unreliable.sort(), notes };
}

/** 1 while a spread (a p90 / p10 ratio) is at most `good`, falling to 0 at `bad`. */
const agree = (spread, good, bad) => (Number.isFinite(spread) ? Math.max(0, Math.min(1, (bad - spread) / (bad - good))) : 0);
const clampRate = (value) => (Number.isFinite(value) ? round(Math.max(0, Math.min(1, value)), 2) : null);
const variance = (list) => { if (!list.length) return 0; const m = list.reduce((a, b) => a + b, 0) / list.length; return list.reduce((a, b) => a + (b - m) ** 2, 0) / list.length; };
// Colours to 32 levels a channel, so near shades count as one.
const quantize = (value) => `#${value.slice(1).match(/../g).map((c) => (Math.round(parseInt(c, 16) / 32) * 32).toString(16).padStart(2, "0").replace("100", "ff")).join("")}`;

// ---------------------------------------------------------------------------
// The drawing style

// What each person-drawing style draws, as the measures read it. heads_tall
// comes from the style's own geometry (styleHeight over the head's height),
// so a redrawn style keeps its numbers. Styles left out (lifelike,
// cinematic) have no inked face for the measures to compare.
export const CAST_STYLE_TRAITS = Object.freeze({
  flat: { eyes: "dots", limbs: "filled", plain: false },
  line: { eyes: "dots", limbs: "filled", plain: false },
  outlined: { eyes: "dots", limbs: "filled", plain: false },
  "soft-shade": { eyes: "dots", limbs: "filled", plain: false },
  stick: { eyes: "dots", limbs: "stick", plain: false },
  "stick-classic": { eyes: "dots", limbs: "stick", plain: true },
  avatar: { eyes: "dots", limbs: "filled", plain: false },
  chibi: { eyes: "large", limbs: "filled", plain: false },
  "chibi-plain": { eyes: "large", limbs: "filled", plain: true },
  "round-stick": { eyes: "dots", limbs: "stick", plain: true }
});
const PERSON = normalizeRigParams({ skin: "tan", hair: { style: "short" } });

/** A style's figure in heads (drawn height over the head's width, as the measures count it). */
export function styleHeadsTall(style) {
  const g = styleGeometry(style, PERSON);
  return round(styleHeight(style, PERSON) / (2 * (g.headR ?? g.head.rx)), 2);
}

/**
 * The drawing style that fits a set's traits: its eyes and limbs the same
 * kind, its face plain (paper white) when the faces are near white, and its
 * height in heads inside the measured range. → {style, fits, misses: [why],
 * ranked: [{style, misses}]}; style null when none fits (build it).
 */
export function chooseCastStyle(traits, ranges, { styles = Object.keys(CAST_STYLE_TRAITS) } = {}) {
  const plain = traits.fill?.color ? lightness(traits.fill.color) >= 0.9 : null;
  // An unsure height (not labelled either) is not held against a style; eyes and limbs likewise.
  const sureOf = (trait) => trait && (trait.by || trait.confidence >= 0.5);
  const tall = sureOf(traits.heads_tall) ? ranges?.heads_tall : null;
  const ranked = styles.filter((style) => DRAWING_STYLES.includes(style)).map((style) => {
    const own = CAST_STYLE_TRAITS[style], misses = [];
    if (sureOf(traits.eyes) && traits.eyes.kind && own.eyes !== traits.eyes.kind) misses.push(`eyes: ${own.eyes}, measured ${traits.eyes.kind}`);
    if (sureOf(traits.limbs) && traits.limbs.kind && own.limbs !== traits.limbs.kind) misses.push(`limbs: ${own.limbs}, measured ${traits.limbs.kind}`);
    if (plain !== null && own.plain !== plain) misses.push(`faces: ${own.plain ? "paper white" : "skin tones"}, measured ${plain ? "near white" : "toned"} (${traits.fill.color})`);
    const heads = styleHeadsTall(style);
    // Within the measured range, give or take 10% (a range from a few figures is narrow).
    if (tall && (heads < tall[0] * 0.9 || heads > tall[1] * 1.1)) misses.push(`${heads} heads tall, measured ${tall[0]}–${tall[1]}`);
    return { style, heads_tall: heads, misses, off: traits.heads_tall?.value ? Math.abs(heads - traits.heads_tall.value) : 0 };
  }).sort((a, b) => a.misses.length - b.misses.length || a.off - b.off);
  const best = ranked[0];
  return { style: best && !best.misses.length ? best.style : null, fits: Boolean(best && !best.misses.length), misses: best?.misses ?? [], ranked };
}

function lightness(color) {
  const [r, g, b] = color.slice(1).match(/../g).map((c) => parseInt(c, 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * The original cast: 2–4 new people from generateCast (new names and
 * designs; never a reference's characters), dressed as the set dresses its
 * people: a hat rate from the labels picks a street wardrobe (hats, coats)
 * or an office one. → story cast entries
 */
export function originalCast(traits, { seed = "learned", count = null } = {}) {
  // Three people; four when the set often crowds four or more into a frame.
  const size = count ?? ((traits.together?.max ?? 0) >= 4 && (traits.together?.two_or_more ?? 0) >= 0.5 ? 4 : 3);
  const hats = traits.accessories?.hats;
  const set = Number.isFinite(hats) && hats >= 0.2 ? "city-crowd" : "office-team";
  return { set, members: generateCast({ seed, set, count: size }) };
}

// ---------------------------------------------------------------------------
// Reading a set

async function runBuffer(command, args) {
  const { execFile } = await import("node:child_process");
  return new Promise((resolve, reject) => execFile(command, args, { encoding: "buffer", maxBuffer: 1 << 28 }, (error, stdout) => (error ? reject(error) : resolve({ stdout }))));
}

/** `count` frames spread over a video, at its own resolution (the figures' faces need every pixel). */
export async function sampleCastFrames(file, { count = CAST_FRAMES } = {}, run = runBuffer) {
  const { stdout: probe } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "format=duration:stream=width,height", "-of", "json", file]);
  const data = JSON.parse(String(probe));
  const info = { duration: Number(data.format?.duration ?? 0), width: Number(data.streams?.[0]?.width ?? 0), height: Number(data.streams?.[0]?.height ?? 0) };
  if (!info.width || !info.height) throw new Error(`${file} has no video stream`);
  const width = Math.floor(info.width / 2) * 2, height = Math.floor(info.height / 2) * 2;
  const frames = [];
  for (let i = 0; i < count; i++) {
    const at = info.duration > 0 ? (info.duration * (i + 0.5)) / count : null;
    const { stdout } = await run("ffmpeg", frameArgs(file, { at, frames: 1, width, height }));
    if (stdout.length >= width * height * 3) frames.push({ at, width, height, data: stdout.subarray(0, width * height * 3) });
  }
  return frames;
}

/**
 * The cast layer of a set ({dir, videos: [{id, path}]}). options: {seed}.
 * adapters: {frames(file) → rgb24 frames, labels → the agent's labels or
 * null (default: <dir>/cast.labels.json)}. → {traits, ranges, style, cast:
 * {style, set, members}, unreliable, notes, per_video}
 */
export async function learnCast(set, options = {}, adapters = {}) {
  const sample = adapters.frames ?? ((file) => sampleCastFrames(file));
  const records = [];
  for (const video of set.videos) records.push({ id: video.id, ...measureCast(await sample(video.path)) });
  const labelsFile = path.join(set.dir ?? ".", CAST_LABELS_FILE);
  const labels = adapters.labels !== undefined ? adapters.labels : existsSync(labelsFile) ? JSON.parse(await readFile(labelsFile, "utf8")) : null;
  const { traits, ranges, unreliable, notes } = castTraits(records, labels);
  const choice = chooseCastStyle(traits, ranges);
  if (!choice.fits) notes.push(`no drawing style fits the measured figures (nearest ${choice.ranked[0]?.style}: ${choice.misses.join("; ")}): the cast keeps the default style until one is built`);
  const { set: wardrobe, members } = originalCast(traits, { seed: options.seed ?? options.id ?? "learned" });
  const per_video = records.map((record) => ({ id: record.id, frames: record.frames, figures: record.figures.length }));
  return { traits, ranges, style: choice, cast: choice.fits ? { style: choice.style, set: wardrobe, members } : null, unreliable, notes, per_video };
}

/** The kit's cast/cast.json from a learned cast layer. */
export function castFile(layer, { id, now = new Date() } = {}) {
  return {
    schema: CAST_SCHEMA,
    id,
    style: layer.cast?.style ?? null,
    set: layer.cast?.set ?? null,
    characters: layer.cast?.members ?? [],
    measured: layer.traits,
    ranges: layer.ranges,
    fits: layer.style.ranked.slice(0, 4).map(({ style, heads_tall, misses }) => ({ style, heads_tall, misses })),
    unreliable: layer.unreliable,
    learned_at: now.toISOString(),
    note: "Original characters drawn in the measured style: no reference character, frame or name is kept."
  };
}

/** The cast layer as kit.json registers it (src/learn/index.js KIT_LAYERS): unreliable when no drawing style fits. */
export async function learnCastLayer(set, { options = {} } = {}, adapters = {}) {
  const layer = await learnCast(set, { id: options.id }, adapters);
  const data = castFile(layer, { id: options.id });
  return layer.cast ? { ...layer, data } : { ...layer, data, status: "unreliable", reason: layer.notes.at(-1) };
}
