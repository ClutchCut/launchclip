// The motion and acting layers of a learned style (docs/LEARNED_STYLES_RFC.md
// §4.3, §4.4), how the set is built (§4.6) and where its videos disagree
// (§4.7). learnMotion(set) measures every video at the full frame rate and
// writes one plain section: rules with counts, ranges, the measures
// `style calibrate` marks unreliable, and a template in the exact shape a
// story sets (story.motion.grammar.camera, story.motion.acting), so a kit can
// use it directly. Only numbers are kept: no frames, audio or words.
//
// It reuses the merged measures: the camera tracker and the cut, stillness
// and kick passes (analyzeRenderMotion), the transition classifier
// (analyzeTransitionsFile) and the pace measures of `profile measure`
// (measureReference). What they cannot see is the camera's path frame by
// frame: glides too fast for the tracker, kicks that flip every frame, the
// float under a hold and whether figures idle. cameraPathAccumulator reads it.
import { RULE_SHARE, HABIT_SHARE, restsOn } from "./shares.js";
import path from "node:path";
import { cameraGrammarErrors, DEFAULT_GRAMMAR, GRAMMARS } from "@launchclip/core/grammar.mjs";
import { percentiles } from "@launchclip/core/profiles.mjs";
import { measureReference } from "../cadence_measures.js";
import { bandRows, frameArgs, framesWithoutBand, LOOK_STEP } from "../frame_read.js";
import { analyzeRenderMotion, analyzeTransitionsFile, fitSimilarity } from "../render_motion_analysis.js";
import { streamRawFrames } from "../render_look_analysis.js";
import { detectCaptions, textLines } from "../style_reference.js";
import { measureShotTypes, shotRanges } from "./shots.js";

export const MOTION_LAYER_SCHEMA = "launchclip.motion-layer.v1";

// ---------------------------------------------------------------------------
// The camera's path, frame by frame

// Grey frames at 30 fps, 144 px on the short side, in a 4-level pyramid.
// Each frame pair gets a translation from coarse to fine (so a glide of
// 100 px a frame at 1080 is followed), refined on a 3×3 grid of tiles and
// fitted as a similarity (shift, zoom, roll; fitSimilarity, as the camera
// tracker). Each frame is also fitted against the frame `window` before it
// (0.5 s): over that baseline a float of 0.1 px a frame is a whole px, and
// the cells left changed once that fit is undone are figures moving.
export const CAMERA_PATH = Object.freeze({
  fps: 30, shortSide: 144, levels: 4, iterations: 10, tiles: 3, minTexture: 1, minTiles: 5, outlier: 0.5,
  window: 15,
  moveRate: 0.3, // px a frame at 1080 (CAMERA_TRACK.shiftRate): slower is a hold
  glidePeak: 2, // px a frame at 1080: a run that never reaches this is a slow pan, not a glide
  glideTravel: 0.05, // of the short side: a smaller reframe is an element sliding in, not the camera
  floatPeak: 1.5, // px a frame at 1080: a float never reaches this (40 px over 8 s peaks near 1)
  glideMin: 4, kickMin: 3, flipShare: 0.6, gap: 2,
  idleCell: 8, idleLevel: 1.5 // grey levels: a cell's mean change, the camera undone, that is a figure moving
});

/** The camera-path grid for a width × height video (CAMERA_PATH.shortSide on the short side, even sizes, the video's aspect). */
export function cameraPathGrid(width, height, shortSide = CAMERA_PATH.shortSide) {
  const w = Number(width) || 9, h = Number(height) || 16;
  const long = 2 * Math.round(shortSide * Math.max(w, h) / Math.min(w, h) / 2);
  return w >= h ? { width: long, height: shortSide } : { width: shortSide, height: long };
}

function pyramid(data, width, height, levels) {
  const out = [];
  let plane = Float32Array.from(data), w = width, h = height;
  for (let level = 0; level < levels; level += 1) {
    const gx = new Float32Array(w * h), gy = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y += 1) for (let x = 1; x < w - 1; x += 1) {
      const p = y * w + x;
      gx[p] = (plane[p + 1] - plane[p - 1]) / 2; gy[p] = (plane[p + w] - plane[p - w]) / 2;
    }
    out.push({ plane, gx, gy, w, h });
    if (level === levels - 1) break;
    const nw = w >> 1, nh = h >> 1, next = new Float32Array(nw * nh);
    for (let y = 0; y < nh; y += 1) for (let x = 0; x < nw; x += 1) {
      const p = 2 * y * w + 2 * x;
      next[y * nw + x] = (plane[p] + plane[p + 1] + plane[p + w] + plane[p + w + 1]) / 4;
    }
    plane = next; w = nw; h = nh;
  }
  return out;
}

const sample = (plane, w, x, y) => {
  const fx = Math.floor(x), fy = Math.floor(y), u = x - fx, v = y - fy, q = fy * w + fx;
  return (plane[q] * (1 - u) + plane[q + 1] * u) * (1 - v) + (plane[q + w] * (1 - u) + plane[q + w + 1] * u) * v;
};

// Lucas–Kanade translation of region [x0, x1) × [y0, y1) of level a onto b,
// from (dx, dy): b(p + d) ≈ a(p). → {dx, dy, x, y} (the region's
// gradient-weighted centre) or null when the region is flat or leaves frame.
function lkShift(a, b, x0, y0, x1, y1, dx, dy, C) {
  const { w, h } = a;
  let gxx = 0, gxy = 0, gyy = 0, cx = 0, cy = 0;
  for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
    const p = y * w + x, gx = a.gx[p], gy = a.gy[p];
    gxx += gx * gx; gxy += gx * gy; gyy += gy * gy;
    const e = gx * gx + gy * gy; cx += e * x; cy += e * y;
  }
  const n = (x1 - x0) * (y1 - y0), det = gxx * gyy - gxy * gxy;
  const minEig = (gxx + gyy - Math.sqrt((gxx - gyy) ** 2 + 4 * gxy * gxy)) / 2;
  if (!(det > 0) || minEig / n < C.minTexture) return null;
  for (let it = 0; it < C.iterations; it += 1) {
    let bx = 0, by = 0;
    for (let y = y0; y < y1; y += 1) {
      const sy = y + dy;
      if (sy < 0 || sy >= h - 1) continue;
      for (let x = x0; x < x1; x += 1) {
        const sx = x + dx;
        if (sx < 0 || sx >= w - 1) continue;
        const p = y * w + x, e = sample(b.plane, w, sx, sy) - a.plane[p];
        bx += a.gx[p] * e; by += a.gy[p] * e;
      }
    }
    const sx = -(gyy * bx - gxy * by) / det, sy = -(gxx * by - gxy * bx) / det;
    dx += sx; dy += sy;
    if (Math.abs(dx) > w / 2 || Math.abs(dy) > h / 2) return null;
    if (Math.hypot(sx, sy) < 0.002) break;
  }
  const energy = gxx + gyy;
  return { dx, dy, x: energy > 0 ? cx / energy : (x0 + x1) / 2, y: energy > 0 ? cy / energy : (y0 + y1) / 2 };
}

// Pyramid a → b: {shift: [dx, dy] (L0 px), fit (similarity from the tiles) or null}.
function fitPair(A, B, init, C) {
  let dx = 0, dy = 0;
  if (init) [dx, dy] = init;
  else {
    for (let level = C.levels - 1; level >= 0; level -= 1) {
      const a = A[level], b = B[level], m = 2;
      const found = lkShift(a, b, m, m, a.w - m, a.h - m, dx, dy, C);
      if (found) { dx = found.dx; dy = found.dy; }
      if (level) { dx *= 2; dy *= 2; }
    }
  }
  const a = A[0], b = B[0], tw = Math.floor(a.w / C.tiles), th = Math.floor(a.h / C.tiles), m = 3;
  const tiles = [];
  for (let ty = 0; ty < C.tiles; ty += 1) for (let tx = 0; tx < C.tiles; tx += 1) {
    const found = lkShift(a, b, tx * tw + m, ty * th + m, (tx + 1) * tw - m, (ty + 1) * th - m, dx, dy, C);
    if (found) tiles.push(found);
  }
  if (tiles.length < C.minTiles) return { shift: [dx, dy], fit: null };
  const fit = fitSimilarity(tiles, a.w / 2, a.h / 2, C.outlier, C.minTiles);
  const t = fit.scale * Math.cos(fit.angle) - 1, r = fit.scale * Math.sin(fit.angle), cx = a.w / 2, cy = a.h / 2;
  const inliers = tiles.filter((m2) => Math.hypot(m2.dx - fit.tx - t * (m2.x - cx) + r * (m2.y - cy), m2.dy - fit.ty - r * (m2.x - cx) - t * (m2.y - cy)) <= C.outlier).length;
  return { shift: inliers >= C.minTiles ? [fit.tx, fit.ty] : [dx, dy], fit: inliers >= C.minTiles ? fit : null };
}

// The largest mean change of a cell (idleCell px) once the fit is undone,
// leaving out the edge cells and the rows `skip` (the caption band).
function idleResidual(a, b, fit, C, skip) {
  const { w, h } = a, cell = C.idleCell, cols = Math.floor(w / cell), rows = Math.floor(h / cell);
  const s = fit.scale, cos = s * Math.cos(fit.angle), sin = s * Math.sin(fit.angle), cx = w / 2, cy = h / 2;
  let worst = 0;
  for (let r = 1; r < rows - 1; r += 1) {
    if (skip && (r + 1) * cell > skip[0] && r * cell <= skip[1]) continue;
    for (let c = 1; c < cols - 1; c += 1) {
      let sum = 0, n = 0;
      for (let y = r * cell; y < (r + 1) * cell; y += 1) for (let x = c * cell; x < (c + 1) * cell; x += 1) {
        const X = x - cx, Y = y - cy, sx = cx + fit.tx + cos * X - sin * Y, sy = cy + fit.ty + sin * X + cos * Y;
        if (sx < 0 || sy < 0 || sx >= w - 1 || sy >= h - 1) continue;
        sum += sample(b.plane, w, sx, sy) - a.plane[y * w + x]; n += 1;
      }
      if (n > cell * cell / 2) worst = Math.max(worst, Math.abs(sum / n));
    }
  }
  return worst;
}

/**
 * The camera's path in grey frames (width × height bytes each, at fps),
 * streamed. options: {cutTimes (s): the path stops across them, spans
 * ([start, end] s of transitions that swap the picture: their pairs are
 * marked `swap`, and a run made mostly of them is no camera move; a glide
 * the classifier misread keeps its run), band ([firstRow, lastRow] on this
 * grid: rows the idle measure leaves out)}. → {push(frame), finish() →
 * cameraPathEvents}
 */
export function cameraPathAccumulator(width, height, fps = CAMERA_PATH.fps, options = {}) {
  const C = { ...CAMERA_PATH, ...(options.path ?? {}) };
  const toHd = 1080 / Math.min(width, height);
  const cutTimes = options.cutTimes ?? [], spans = options.spans ?? [];
  const near = (from, to, list) => {
    const a = from / fps - 0.5 / fps, b = to / fps + 0.5 / fps;
    return list.some((span) => (Array.isArray(span) ? span[0] < b && span[1] > a : span > a && span <= b));
  };
  const blocked = (from, to) => near(from, to, cutTimes);
  const ring = [], pairs = [], windows = [];
  let frame = -1;
  const push = (data) => {
    frame += 1;
    const pyr = pyramid(data, width, height, C.levels);
    ring.push(pyr);
    if (ring.length > C.window + 1) ring.shift();
    if (!frame) return;
    if (blocked(frame - 1, frame)) { pairs.push({ blocked: true }); return; }
    const { shift, fit } = fitPair(ring.at(-2), pyr, null, C);
    pairs.push({ grid: shift, dx: shift[0] * toHd, dy: shift[1] * toHd, ...(fit ? { zoom: Math.log(fit.scale), roll: fit.angle * 180 / Math.PI } : {}), tracked: Boolean(fit), ...(near(frame - 1, frame, spans) ? { swap: true } : {}) });
    if (frame < C.window || blocked(frame - C.window, frame) || near(frame - C.window, frame, spans)) return;
    let ix = 0, iy = 0;
    for (const p of pairs.slice(-C.window)) { if (p.blocked) return; ix += p.grid[0]; iy += p.grid[1]; }
    const long = fitPair(ring[0], pyr, [ix, iy], C);
    if (!long.fit) return;
    windows.push({ end: frame, dx: long.fit.tx * toHd, dy: long.fit.ty * toHd, idle: idleResidual(ring[0][0], pyr[0], long.fit, C, options.band ?? null) });
  };
  return { push, finish: () => cameraPathEvents(pairs, windows, fps, C) };
}

/**
 * Events from a camera path: pairs [{dx, dy (px a frame at 1080), roll?,
 * tracked, swap?} | {blocked}] and long windows [{end, dx, dy (px over the window
 * at 1080), idle}]. Runs of pairs moving faster than moveRate are kicks
 * (the direction flips nearly every frame), glides (they reach glidePeak)
 * or slow pans; the windows clear of them give the float and the idle.
 * → {tracked_share, glides, kicks, pans, float, idle, method}
 */
export function cameraPathEvents(pairs, windows, fps = CAMERA_PATH.fps, C = CAMERA_PATH) {
  const n = pairs.length;
  const speed = pairs.map((p) => (p.blocked || p.dx === undefined ? null : Math.hypot(p.dx, p.dy)));
  const moving = speed.map((s) => s !== null && s >= C.moveRate);
  // A run: moving pairs, bridging up to `gap` untracked ones between them; a cut ends it.
  const runs = [];
  for (let p = 0; p < n;) {
    if (!moving[p]) { p += 1; continue; }
    let end = p + 1;
    for (;;) {
      if (end < n && moving[end]) { end += 1; continue; }
      let k = end;
      while (k < n && k - end < C.gap && !pairs[k].blocked && !moving[k] && !pairs[k].tracked) k += 1;
      if (k < n && k > end && moving[k]) { end = k; continue; }
      break;
    }
    runs.push([p, end]);
    p = end;
  }
  const glides = [], kicks = [], pans = [], busy = new Uint8Array(n);
  for (const [s, e] of runs) {
    const list = pairs.slice(s, e), len = e - s;
    let flips = 0, joins = 0, x = 0, y = 0, roll = 0, reach = 0, turn = 0;
    for (let k = 0; k < len; k += 1) {
      const p = list[k];
      if (p.dx !== undefined) { x += p.dx; y += p.dy; reach = Math.max(reach, Math.hypot(x, y)); }
      if (p.roll !== undefined) { roll += p.roll; turn = Math.max(turn, Math.abs(roll)); }
      const q = list[k + 1];
      if (k + 1 < len && p.dx !== undefined && q.dx !== undefined) { joins += 1; if (p.dx * q.dx + p.dy * q.dy < 0) flips += 1; }
    }
    const filled = speed.slice(s, e).map((v, k, all) => v ?? ((all[k - 1] ?? 0) + (all[k + 1] ?? 0)) / 2);
    const peak = Math.max(...filled), total = filled.reduce((sum, v) => sum + v, 0), at = round(s / fps, 3);
    // One stray pair is noise, not a move; a run mostly inside a picture swap is the swap.
    if (len < 2) continue;
    if (list.filter((p) => p.swap).length * 2 > len) { busy.fill(1, s, e); continue; }
    if (len >= C.kickMin && joins && flips >= C.flipShare * (len - 1)) kicks.push({ at, frames: len, amplitude: round(reach, 2), roll: round(turn, 2) });
    else if (len >= C.glideMin && peak >= C.glidePeak && total / 1080 >= C.glideTravel) glides.push({ s, filled, peak });
    else pans.push({ at, frames: len });
    // The float reads the held picture: a run as fast as an element sliding in is not held.
    if (peak >= C.floatPeak) busy.fill(1, s, e);
  }
  // Windows clear of every run faster than floatPeak (a slow pan or a
  // module's hold push counts: the held picture moves): the float (rms px a frame at 1080) and
  // figures idling.
  const held = windows.filter((w) => !busy.subarray(Math.max(0, w.end - C.window), w.end).some(Boolean));
  const float = held.length ? Math.sqrt(held.reduce((sum, w) => sum + (w.dx ** 2 + w.dy ** 2) / C.window ** 2, 0) / held.length) : null;
  // A float runs on into a glide: the glide's ends are trimmed where its
  // speed falls under the float's peak (√2 × its rms) with a margin.
  const floor = Math.max(C.moveRate, 1.2 * Math.SQRT2 * (float ?? 0));
  for (const [i, { s, filled, peak }] of glides.entries()) {
    let a = 0, b = filled.length;
    while (a < b - 1 && filled[a] < floor) a += 1;
    while (b > a + 1 && filled[b - 1] < floor) b -= 1;
    const core = filled.slice(a, b), sum = core.reduce((x, v) => x + v, 0);
    // peak: where the speed's centroid falls in the glide (0.5 symmetric, lower peaks early).
    glides[i] = { at: round((s + a) / fps, 3), frames: b - a, travel: round(sum / 1080, 4), peak: round(core.reduce((x, v, k) => x + v * (k + 0.5), 0) / sum / core.length, 3), peak_speed: round(peak, 2) };
  }
  const tracked = pairs.filter((p) => !p.blocked);
  return {
    tracked_share: tracked.length ? round(tracked.filter((p) => p.tracked).length / tracked.length, 4) : null,
    moving_share: tracked.length ? round(moving.filter(Boolean).length / tracked.length, 4) : null,
    glides, kicks, pans,
    float: { px_a_frame: float === null ? null : round(float, 4), windows: held.length },
    idle: { share: held.length ? round(held.filter((w) => w.idle >= C.idleLevel).length / held.length, 4) : null, windows: held.length },
    method: { method: "pyramid-lk-tiles", sample_fps: fps, window_frames: C.window, floors: { move_px_a_frame_at_1080: C.moveRate, glide_peak: C.glidePeak, idle_levels: C.idleLevel } }
  };
}

/** The camera path of a video file (cameraPathAccumulator over its frames at 30 fps). options: {cutTimes, spans, captions (detectCaptions)}. */
export async function measureCameraPath(file, options = {}, adapters = {}) {
  const probe = options.size ?? await probeSize(file);
  const grid = cameraPathGrid(probe.width, probe.height);
  const band = options.captions ? bandRows(options.captions, grid.height, 1) : null;
  const acc = cameraPathAccumulator(grid.width, grid.height, CAMERA_PATH.fps, { ...options, band });
  await (adapters.streamRaw ?? streamRawFrames)("ffmpeg", frameArgs(path.resolve(file), { fps: CAMERA_PATH.fps, ...grid, format: "gray" }), grid.width * grid.height, acc.push);
  return acc.finish();
}

// ---------------------------------------------------------------------------
// Construction (§4.6): how a frame is built, from its pixels

// Per frame (rgb24, caption band removed), on 6-px cells of Y': flat (a
// fill: range ≤ 2 levels), shaded (a smooth ramp: range 3–48 with no fine
// detail), detail (fine texture) and colours (bins of 16 levels a channel
// holding ≥ 0.2% of pixels). Text lines (style_reference textLines) join
// them in measureMotion.
export const CONSTRUCTION = Object.freeze({ cell: 6, flat: 2, shade: 48, smooth: 0.6, detail: 2.5, colourShare: 0.002 });

/** Construction features of one rgb24 frame {width, height, data}. → {flat, shaded, detail (cell shares), colours} */
export function constructionFeatures(frame, C = CONSTRUCTION) {
  const { width, height, data } = frame;
  const luma = new Float32Array(width * height);
  const bins = new Map();
  for (let i = 0, o = 0; i < luma.length; i += 1, o += 3) {
    luma[i] = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
    const key = (data[o] >> 4) << 8 | (data[o + 1] >> 4) << 4 | data[o + 2] >> 4;
    bins.set(key, (bins.get(key) ?? 0) + 1);
  }
  let cells = 0, flat = 0, shaded = 0, detail = 0;
  for (let y0 = 1; y0 + C.cell < height - 1; y0 += C.cell) for (let x0 = 1; x0 + C.cell < width - 1; x0 += C.cell) {
    let lo = 255, hi = 0, hp = 0;
    for (let y = y0; y < y0 + C.cell; y += 1) for (let x = x0; x < x0 + C.cell; x += 1) {
      const p = y * width + x, v = luma[p];
      lo = Math.min(lo, v); hi = Math.max(hi, v);
      // Fine detail: the pixel against its 4 neighbours' mean (a ramp leaves nothing).
      hp += Math.abs(v - (luma[p - 1] + luma[p + 1] + luma[p - width] + luma[p + width]) / 4);
    }
    hp /= C.cell * C.cell;
    cells += 1;
    const range = hi - lo;
    if (range <= C.flat) flat += 1;
    else if (range <= C.shade && hp <= C.smooth) shaded += 1;
    if (hp >= C.detail) detail += 1;
  }
  let colours = 0;
  for (const count of bins.values()) if (count >= C.colourShare * luma.length) colours += 1;
  return { flat: round(flat / cells), shaded: round(shaded / cells), detail: round(detail / cells), colours };
}

// Per frame: footage (many colours and almost no flat fill, or dense fine
// detail with none), screen (no shading and lines of text: many, or a few in
// few colours), else drawn.
// shortcut: a 3D world (lit or toon-shaded) reads as drawn from single
// frames; told apart only once a depth cue (parallax under camera moves) or
// the look layer's vision check lands, so "3d" is never returned yet.
export const CONSTRUCTION_CLASSES = Object.freeze(["drawn", "3d", "footage", "screen", "mixed"]);
export function frameClass(f) {
  if ((f.flat < 0.15 && f.colours >= 80) || (f.flat < 0.05 && f.detail >= 0.3)) return "footage";
  if (f.shaded <= 0.1 && (f.lines >= 5 || (f.lines >= 2 && f.colours <= 25))) return "screen";
  return "drawn";
}

/** A video's class from its frames' features: the class most frames have, "mixed" when none has 70%. → {class, confidence, frames: {class: count}, features (medians)} */
export function constructionOf(features) {
  if (!features.length) return { class: null, confidence: 0, frames: {}, features: {} };
  const counts = {};
  for (const f of features) { const c = frameClass(f); counts[c] = (counts[c] ?? 0) + 1; }
  const [top, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const share = count / features.length;
  const medians = {};
  for (const key of Object.keys(features[0])) medians[key] = percentiles(features.map((f) => f[key]).filter(Number.isFinite)).p50 ?? null;
  return { class: share >= 0.7 ? top : "mixed", confidence: round(share >= 0.7 ? share : 1 - share, 3), frames: counts, features: medians };
}

// rgb24 frames 2 a second (frame_read LOOK_STEP), 360 px on the short side, at most `max`.
async function lookFrames(file, { width, height, duration }, max = 48) {
  const grid = cameraPathGrid(width, height, 360);
  const fps = Math.min(30 / LOOK_STEP, duration > 0 ? max / duration : 30 / LOOK_STEP);
  const frames = [];
  await streamRawFrames("ffmpeg", frameArgs(file, { fps, ...grid }), grid.width * grid.height * 3, (data) => frames.push({ ...grid, data: Buffer.from(data) }));
  return frames;
}

// ---------------------------------------------------------------------------
// One video

// Transitions that are the camera travelling (world mode draws a pan as a push, a dolly as a zoom).
const TRAVEL = new Set(["push", "whip", "zoom", "spin", "shake"]);
// Transitions that swap the picture: the camera path stops across them ("other" may be either, so it does not).
const SWAPS = new Set(["dip", "flash", "iris", "wipe", "cover", "reveal", "blur", "dissolve", "glitch"]);

/**
 * Motion, acting and construction measures of one video: numbers only.
 * adapters: {motion(file) (analyzeRenderMotion), transitions(file)
 * (analyzeTransitionsFile), frames(file, info) → rgb24 frames, path(file,
 * options) (measureCameraPath), pace(file, motion) → profile measures or
 * null}. → a per-video record (learnMotionFromRecords reads it)
 */
export async function measureMotion(file, options = {}, adapters = {}) {
  const resolved = path.resolve(file);
  const motion = await (adapters.motion ?? analyzeRenderMotion)(resolved);
  const transitions = (await (adapters.transitions ?? analyzeTransitionsFile)(resolved)).transitions ?? [];
  const info = { width: motion.width, height: motion.height, duration: Number(motion.duration_seconds) };
  const frames = await (adapters.frames ?? lookFrames)(resolved, info);
  const captions = frames.length ? detectCaptions(frames) : null;
  const built = constructionOf(framesWithoutBand(frames, captions).map((frame) => ({ ...constructionFeatures(frame), lines: textLines(frame).length })));
  // Hard cuts are the transition classifier's: the scene-score cut also fires
  // on a 4-frame flash (style calibrate) and on a fast glide. Both stop the
  // camera path, except inside a span the classifier calls camera travel.
  const travel = transitions.filter((t) => TRAVEL.has(t.kind));
  const cuts = transitions.filter((t) => t.kind === "cut").map((t) => t.at);
  const detected = (motion.cuts ?? []).filter((t) => !travel.some((s) => t >= s.start - 0.05 && t <= s.end + 0.05));
  const spans = transitions.filter((t) => SWAPS.has(t.kind)).map((t) => [t.start, t.end]);
  const camera = await (adapters.path ?? measureCameraPath)(resolved, { cutTimes: [...cuts, ...detected], spans, captions: captions?.position ? captions : null, size: info });
  // Each shot's type from its pixels (src/learn/shots.js), between the classifier's cuts.
  const shots = adapters.shots === null ? null : await (adapters.shots ?? measureShotTypes)(resolved, { cuts, duration: info.duration, width: info.width, height: info.height });
  const pace = adapters.pace === null ? null : await (adapters.pace ?? (async (video, report) => (await measureReference(video, {}, { motion: async () => report, rhythm: null, face: null })).measures))(resolved, motion);
  const duration = info.duration;
  const perMinute = (n) => (duration > 0 ? round(n * 60 / duration, 2) : null);
  const kinds = {};
  for (const t of transitions) kinds[t.kind] = (kinds[t.kind] ?? 0) + 1;
  const edges = [0, ...cuts, duration];
  const track = motion.motion ?? {};
  return {
    id: options.id ?? path.basename(resolved),
    duration_seconds: round(duration, 3),
    cuts: { count: cuts.length, per_minute: perMinute(cuts.length), shots: edges.slice(1).map((t, i) => round(t - edges[i], 3)).filter((v) => v > 0), detected: detected.length },
    transitions: { per_minute: perMinute(transitions.length), kinds, seconds: transitions.filter((t) => t.kind !== "cut").map((t) => t.seconds) },
    camera: {
      tracker_moving_share: track.camera_moving_share ?? null,
      push_ins: (track.camera_track_moves ?? []).filter((m) => m.kind === "push-in").map((m) => ({ rate: m.rate, seconds: round(m.end - m.start, 3) })),
      zoom_kicks: (track.zoom_events ?? []).length,
      path_moving_share: camera.moving_share, tracked_share: camera.tracked_share,
      glides: camera.glides.map(({ frames, travel: t, peak }) => ({ frames, travel: t, peak })),
      kicks: camera.kicks.map(({ frames, roll, amplitude }) => ({ frames, roll, amplitude })),
      pans: camera.pans.length,
      float: camera.float
    },
    acting: { idle_share: camera.idle.share, windows: camera.idle.windows },
    construction: built,
    ...(shots ? { shots: { types: shots.map((shot) => shot.type) } } : {}),
    // When things happen, for the sfx layer's alignment (src/learn/sfx.js): cuts, camera moves, motion bursts (s).
    events: { cuts, moves: [...camera.glides, ...camera.kicks, ...camera.pans].map((m) => m.at).filter(Number.isFinite).sort((a, b) => a - b), bursts: (track.bursts ?? []).map((b) => Number(b.start_seconds)).filter(Number.isFinite) },
    ...(pace ? { pace } : {})
  };
}

// ---------------------------------------------------------------------------
// The set

// Each learned measure and the calibration measures (src/style_calibrate.js) it rests on.
export const MOTION_MEASURES = Object.freeze({
  cuts_per_minute: ["motion.transitions"], shot_seconds: ["motion.transitions"],
  transitions_per_minute: ["motion.transitions"], transition_seconds: ["motion.transitions"],
  camera_moving_share: ["motion.camera_track"], creep: ["motion.camera_track"],
  zoom_kicks_per_10s: ["motion.zoom_kicks"],
  glide_frames: ["motion.glides"], glide_travel: ["motion.glides"], glide_peak: ["motion.glides"],
  kicks_per_10s: ["motion.kicks"], kick_frames: ["motion.kicks"], kick_roll: ["motion.kick_roll"],
  drift: ["motion.float"],
  idle_share: ["acting.idle"], blink: ["acting.blink"], lead: ["acting.lead"],
  construction: ["construction"]
});
// A rule holds in nearly all videos, a habit in most; under that the videos disagree.
export { RULE_SHARE, HABIT_SHARE };
// Under this many px of float (at 1080) a set has none.
export const DRIFT_NONE = 1.5;
const CREEP_MAX = 1; // % a frame: a faster push-in is a move, not a creep

/**
 * The float (rms px a frame at 1080, read at 30 fps) → the grammar's drift
 * amplitude in px for the wave camera-world.mjs draws: x at A over the
 * period, y at 0.7 A over 0.73 of it, each a whole number of cycles in the
 * video's `duration` (a sine's rms speed is Aω/√2).
 */
export function driftAmplitude(rms, { period, duration }) {
  const omega = (target) => 2 * Math.PI / (duration > 0 ? duration / Math.max(1, Math.round(duration / target)) : target);
  return rms * CAMERA_PATH.fps / Math.sqrt((omega(period) ** 2 + 0.49 * omega(0.73 * period) ** 2) / 2);
}

/**
 * Learn the motion section from per-video records (measureMotion).
 * options: {calibration (a `style calibrate` report), base (the grammar
 * preset the template rides on, for the drift period; editorial)}.
 */
export function learnMotionFromRecords(records, options = {}) {
  const n = records.length;
  const notes = [], contradictions = [];
  const statuses = new Map((options.calibration?.measures ?? []).map((m) => [m.measure, m.status]));
  if (!options.calibration) notes.push("no calibration report: every measure is unreliable until `launchclip style calibrate` passes it");
  const unreliable = Object.entries(MOTION_MEASURES).filter(([, sources]) => sources.some((id) => statuses.get(id) !== "pass")).map(([id]) => id);
  const ok = (id) => !unreliable.includes(id);
  const failed = [...statuses].filter(([, status]) => status === "unreliable").map(([measure]) => measure);
  const base = GRAMMARS[options.base] ? options.base : DEFAULT_GRAMMAR;
  const rules = [];
  // A yes/no across the set: the majority side becomes a rule or a habit; a split is dropped and listed.
  const vote = (id, measure, yes, sayYes, sayNo) => {
    // A rule named for an unreliable measure (cuts: motion.cuts) is not learned, nor what rests on it in the template.
    if (!ok(measure) || restsOn(failed, `motion.${id}`)) return null;
    const votes = records.map(yes).filter((v) => v !== null && v !== undefined);
    if (!votes.length) return null;
    const count = votes.filter(Boolean).length, side = count * 2 >= votes.length, agree = side ? count : votes.length - count;
    const share = agree / votes.length, says = side ? sayYes : sayNo;
    if (share >= HABIT_SHARE) { rules.push({ id, says, count: agree, of: votes.length, rule: share >= RULE_SHARE ? "rule" : "habit" }); return side; }
    contradictions.push({ id, kind: "split", says: `${sayYes} in ${count} of ${votes.length}; ${sayNo} in the rest`, count, of: votes.length, dropped: true });
    return null;
  };
  const pool = (list) => percentiles(list);
  const range = (id, values) => {
    const clean = values.filter(Number.isFinite);
    if (!clean.length || !ok(id)) return;
    ranges[id] = { ...pool(clean), n: clean.length };
  };
  const ranges = {};
  const minutes = (r) => r.duration_seconds / 60;
  range("cuts_per_minute", records.map((r) => r.cuts.per_minute));
  range("shot_seconds", records.flatMap((r) => r.cuts.shots));
  range("transitions_per_minute", records.map((r) => r.transitions.per_minute));
  range("transition_seconds", records.flatMap((r) => r.transitions.seconds));
  range("camera_moving_share", records.map((r) => r.camera.tracker_moving_share));
  const creeps = records.flatMap((r) => r.camera.push_ins.filter((m) => m.rate <= CREEP_MAX));
  range("creep", creeps.map((m) => m.rate));
  range("zoom_kicks_per_10s", records.map((r) => (r.duration_seconds > 0 ? r.camera.zoom_kicks * 10 / r.duration_seconds : NaN)));
  const glides = records.flatMap((r) => r.camera.glides), kicks = records.flatMap((r) => r.camera.kicks);
  range("glide_frames", glides.map((g) => g.frames));
  range("glide_travel", glides.map((g) => g.travel));
  range("glide_peak", glides.map((g) => g.peak));
  range("kicks_per_10s", records.map((r) => (r.duration_seconds > 0 ? r.camera.kicks.length * 10 / r.duration_seconds : NaN)));
  range("kick_frames", kicks.map((k) => k.frames));
  range("kick_roll", kicks.map((k) => k.roll));
  const period = GRAMMARS[base].camera.driftPeriod;
  const drifts = records.map((r) => (Number.isFinite(r.camera.float?.px_a_frame) ? round(driftAmplitude(r.camera.float.px_a_frame, { period, duration: r.duration_seconds }), 2) : NaN));
  range("drift", drifts);
  range("idle_share", records.map((r) => r.acting.idle_share));
  // Shot types: a type counts only when its calibration clip passed (style calibrate's motion.shot_type.<type>).
  const shotSection = shotRanges(records, (type) => statuses.get(`motion.shot_type.${type}`) === "pass");
  Object.assign(ranges, shotSection.ranges);
  unreliable.push(...shotSection.unreliable, "numbers_on_screen");
  notes.push(...shotSection.notes, "numbers on screen: no local OCR reads a reference's figures, so it is not learned; a kit makes it a rule by hand (numbers.on_screen) and our own plans are checked against their storyboard text");

  // Rules with counts.
  const cutsHard = vote("cuts", "cuts_per_minute", (r) => r.cuts.count > 0, "cuts between shots", "plays as one continuous shot (no hard cuts)");
  const kindsUsed = [...new Set(records.flatMap((r) => Object.keys(r.transitions.kinds)))].filter((k) => k !== "cut").sort();
  for (const kind of kindsUsed) vote(`transition.${kind}`, "transitions_per_minute", (r) => (r.transitions.kinds[kind] ?? 0) > 0, `uses ${kind} transitions`, `no ${kind} transitions`);
  const creeping = vote("creep", "creep", (r) => r.camera.push_ins.some((m) => m.rate <= CREEP_MAX && m.seconds >= 1), "the camera creeps in during holds", "holds do not creep");
  const gliding = vote("glides", "glide_frames", (r) => r.camera.glides.length > 0, "the camera glides between framings", "no glides");
  const kicking = vote("kicks", "kick_frames", (r) => r.camera.kicks.length > 0, "impacts kick the camera", "no camera kicks");
  const floating = vote("float", "drift", (r, i) => (Number.isFinite(drifts[i]) ? drifts[i] >= DRIFT_NONE : null), "the camera floats (hand-held drift)", "no hand-held float");
  const idling = vote("idle", "idle_share", (r) => (Number.isFinite(r.acting.idle_share) ? r.acting.idle_share >= 0.5 : null), "things keep moving through holds (idle)", "holds freeze between cues");

  // Construction (§4.6): the class most videos have, with how sure.
  const classes = records.map((r) => r.construction?.class).filter(Boolean);
  const counts = {};
  for (const c of classes) counts[c] = (counts[c] ?? 0) + 1;
  const [topClass, topCount] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  const share = classes.length ? topCount / classes.length : 0;
  const setClass = share >= HABIT_SHARE ? topClass : classes.length ? "mixed" : null;
  const meanConfidence = records.reduce((sum, r) => sum + (r.construction?.confidence ?? 0), 0) / Math.max(1, n);
  const construction = {
    class: setClass, confidence: round(share * meanConfidence, 3), counts,
    reliable: ok("construction") && share * meanConfidence >= 0.7,
    note: "3D worlds (lit or toon-shaded) read as drawn from single frames until a depth cue or the look layer's vision check lands; footage with graphics over it reads as mixed"
  };
  if (setClass && ok("construction")) {
    if (share >= HABIT_SHARE) rules.push({ id: "construction", says: `built as ${setClass}`, count: topCount, of: classes.length, rule: share >= RULE_SHARE ? "rule" : "habit" });
    else contradictions.push({ id: "construction", kind: "split", says: Object.entries(counts).map(([c, k]) => `${c} in ${k}`).join(", "), count: topCount, of: classes.length, dropped: true });
  }

  // Ranges whose videos sit far apart: a rule there is a guess.
  for (const id of ["cuts_per_minute", "glide_frames", "drift", "creep"]) {
    const r = ranges[id];
    if (r && r.n >= 3 && r.p10 > 0 && r.p90 > 3 * r.p10) contradictions.push({ id, kind: "spread", says: `${id} runs from ${r.p10} to ${r.p90} across the set (over 3×)`, p10: r.p10, p90: r.p90 });
  }
  // Two measures of the same thing that disagree (§4.7).
  const overlap = (id, says, disagree) => {
    const videos = records.filter(disagree).map((r) => r.id);
    if (videos.length) contradictions.push({ id, kind: "overlap", says, count: videos.length, of: n });
  };
  overlap("camera_moving_share", "the camera tracker and the camera path disagree on how much of the time the camera moves (by more than 0.25)", (r) => Number.isFinite(r.camera.tracker_moving_share) && Number.isFinite(r.camera.path_moving_share) && Math.abs(r.camera.tracker_moving_share - r.camera.path_moving_share) > 0.25);
  overlap("cuts", "the scene-score cut detector and the transition classifier count hard cuts differently (by more than 2 and 30%)", (r) => Math.abs(r.cuts.count - r.cuts.detected) > Math.max(2, 0.3 * Math.max(r.cuts.count, r.cuts.detected)));

  // The template, in the shape a story sets (kit/core/grammar.mjs camera, story.motion.acting).
  const camera = {}, acting = {};
  const up = (v, step = 0.05) => round(Math.ceil(v / step - 1e-9) * step, 2);
  if (floating === false) camera.drift = "none";
  else if (floating === true && ranges.drift) camera.drift = Math.min(40, round(ranges.drift.p50, 1));
  if (creeping === true && ranges.creep) camera.creep = round(ranges.creep.p50 / 100, 5);
  else if (creeping === false) camera.creep = 0;
  if (gliding === true && ranges.glide_frames) camera.glide = { min: Math.max(1, Math.round(ranges.glide_frames.p10)), max: Math.min(240, Math.max(Math.round(ranges.glide_frames.p10), Math.round(ranges.glide_frames.p90))) };
  // A set that both glides and cuts: a reframe past the largest it glides is a cut.
  if (gliding === true && cutsHard === true && ranges.glide_travel) {
    camera.cut = { frame: Math.min(4, Math.max(0.05, up(ranges.glide_travel.p90))) };
    const zooms = records.flatMap((r) => r.camera.push_ins.filter((m) => m.rate > CREEP_MAX).map((m) => (1 + m.rate / 100) ** (m.seconds * 30) - 1));
    if (zooms.length && ok("camera_moving_share")) camera.cut.zoom = Math.min(4, Math.max(0.05, up(Math.max(...zooms))));
  }
  if (kicking === true && ranges.kick_frames) {
    camera.kick = { frames: Math.min(9, Math.max(3, Math.round(ranges.kick_frames.p50))) };
    if (ranges.kick_roll && ranges.kick_roll.p50 >= 0.1) camera.kick.roll = Math.min(6, round(ranges.kick_roll.p50, 1));
  }
  if (idling === false) acting.profile = "still";
  for (const error of cameraGrammarErrors(camera)) notes.push(`template: ${error}`);
  notes.push("lens (blur by shot size) is the look layer's depth measure; blink and reaction lead need the figure mask and word times, so they are not measured yet");
  if (n < 5) notes.push(`thin: ${n} video${n === 1 ? "" : "s"}; 5–20 tell a rule from a habit`);
  return {
    schema: MOTION_LAYER_SCHEMA,
    videos: n,
    ...(n < 5 ? { thin: true } : {}),
    rules, ranges, unreliable, notes, contradictions, construction,
    template: { motion: { grammar: { base, camera }, ...(Object.keys(acting).length ? { acting } : {}) } },
    per_video: records.map((r) => ({ id: r.id, duration_seconds: r.duration_seconds, construction: r.construction?.class ?? null, cuts: r.cuts.count, glides: r.camera.glides.length, kicks: r.camera.kicks.length, drift: Number.isFinite(drifts[records.indexOf(r)]) ? drifts[records.indexOf(r)] : null, idle_share: r.acting.idle_share }))
  };
}

/**
 * The motion layer of a set: learnMotion(set, options, adapters) with set =
 * {dir, videos: [{id, path}]}. options: {calibration (a `style calibrate`
 * report or its path; run on the motion clips when left out), base}.
 * adapters: measureMotion's, plus calibrate() → report. → the section
 * (learnMotionFromRecords) with the records' numbers only.
 */
export async function learnMotion(set, options = {}, adapters = {}) {
  if (!set?.videos?.length) throw new Error("learnMotion needs a set with at least one video");
  let calibration = options.calibration ?? null;
  if (typeof calibration === "string") calibration = JSON.parse(await (await import("node:fs/promises")).readFile(calibration, "utf8"));
  if (!calibration) calibration = await (adapters.calibrate ?? (async () => (await import("../style_calibrate.js")).calibrateMeasures({ clips: MOTION_CALIBRATION_CLIPS })))();
  const records = [];
  for (const video of set.videos) records.push(await measureMotion(path.resolve(set.dir ?? ".", video.path), { id: video.id }, adapters));
  return learnMotionFromRecords(records, { ...options, calibration });
}

// The calibration clips (src/style_calibrate.js) the motion layer's measures rest on.
export const MOTION_CALIBRATION_CLIPS = Object.freeze(["shot-types", "still-grain", "push-in-0.15", "push-in-0.25", "push-in-0.35", "pan-slow", "kick", "cut", "dissolve-6", "flash-4", "glide-23", "glide-23-early", "shake-7", "float", "breathe", "construction-drawn", "construction-footage", "construction-screen"]);

async function probeSize(file) {
  const { execFile } = await import("node:child_process");
  const out = await new Promise((resolve, reject) => execFile("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", path.resolve(file)], (error, stdout) => (error ? reject(error) : resolve(stdout))));
  const stream = JSON.parse(out).streams?.[0] ?? {};
  return { width: Number(stream.width), height: Number(stream.height) };
}

function round(value, places = 4) {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}
