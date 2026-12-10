// Does a generated clip follow its layout's camera? (docs/BLENDER_RFC.md §8)
// The layout's camera is known exactly (its keys in layout/<shot>.layout.json),
// so only the generated clip is measured: frames a few times a second, each
// aligned to the one before by a search over scale and shift (estimateMove).
// The camera track of src/render_motion_analysis.js is built for real footage;
// on flat cartoon fills with a moving character it tracked under 10% of a
// clip with an obvious push-in. Compared over the part of the clip the edit
// keeps (the brief's padding off each end):
//   zoom: the total scale change, planned against measured, in log scale;
//   shift: the content's total travel across the frame (a pan or tilt), as a share of the frame.
//
//   followCheck({file, brief}) → {ok, reason?, change?, measured?, expected?}
//     the generator's clip check; a clip with no layout, or one the tracker
//     cannot follow (too little texture), passes unmeasured.
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";

const exec = promisify(execFile);
// Tolerances: a 12% zoom difference and 12% of the frame of drift before a clip is retried.
export const FOLLOW = Object.freeze({ fps: 6, shortSide: 96, maxZoomError: Math.log(1.12), maxShift: 0.12, minTracked: 0.5, maxStep: 0.12, border: 0.12, maxError: 40 });
const SENSOR_MM = 36; // Blender's default sensor width; with fit "auto" it spans the frame's long side.

const smoothstep = (u) => u * u * (3 - 2 * u);
const sub = (a, b) => a.map((value, i) => value - b[i]);
const length = (v) => Math.hypot(...v);

/**
 * The layout camera at time t (seconds from the clip's first frame): its
 * distance to what it looks at, its lens, and its view direction (yaw, pitch).
 * Between keys Blender's two-key Bezier with flat handles is a smoothstep.
 */
export function layoutCamera(record, t) {
  const keys = record.camera.keys;
  const frame = 1 + t * record.fps;
  let i = keys.findIndex((key) => key.frame >= frame);
  if (i <= 0) i = i === 0 ? 1 : keys.length - 1;
  const a = keys[Math.max(0, i - 1)], b = keys[Math.min(keys.length - 1, i)];
  const u = b.frame === a.frame ? 1 : smoothstep(Math.min(1, Math.max(0, (frame - a.frame) / (b.frame - a.frame))));
  const mix = (x, y) => x.map((value, k) => value + (y[k] - value) * u);
  const at = mix(a.at, b.at), aim = mix(a.look_at, b.look_at);
  const view = sub(aim, at);
  const lens = (a.lens_mm ?? record.camera.lens_mm) + ((b.lens_mm ?? record.camera.lens_mm) - (a.lens_mm ?? record.camera.lens_mm)) * u;
  return { distance: length(view), lens, yaw: Math.atan2(view[0], view[1]), pitch: Math.atan2(view[2], Math.hypot(view[0], view[1])) };
}

/** The planned move between two times: zoom (log scale) and the content's shift as a share of width and height. */
export function plannedMove(record, from, to, { width = 16, height = 9 } = {}) {
  const a = layoutCamera(record, from), b = layoutCamera(record, to);
  const zoom = Math.log((b.lens / a.lens) * (a.distance / b.distance));
  // Field of view across the long side; the short side's follows from the aspect.
  const long = Math.max(width, height);
  const fovW = 2 * Math.atan((SENSOR_MM / 2) / a.lens * (width / long));
  const fovH = 2 * Math.atan((SENSOR_MM / 2) / a.lens * (height / long));
  // Turning right moves the content left; tilting up moves it down.
  return { zoom, dx: -(b.yaw - a.yaw) / fovW, dy: (b.pitch - a.pitch) / fovH };
}

// Mean absolute difference between frame a and frame b mapped back by scale s and shift (tx, ty) px about the centre,
// over the frame less its border; Infinity when too little of it overlaps.
function alignError(a, b, w, h, s, tx, ty, step = 1) {
  const cx = w / 2, cy = h / 2, bx = Math.round(w * FOLLOW.border), by = Math.round(h * FOLLOW.border);
  let sum = 0, n = 0;
  for (let y = by; y < h - by; y += step) for (let x = bx; x < w - bx; x += step) {
    // Where this pixel of a lands in b: b = a scaled by s about the centre, then shifted.
    const sx = cx + (x - cx) * s + tx, sy = cy + (y - cy) * s + ty;
    const fx = Math.floor(sx), fy = Math.floor(sy);
    if (fx < 0 || fy < 0 || fx + 1 >= w || fy + 1 >= h) continue;
    const u = sx - fx, v = sy - fy, q = fy * w + fx;
    const value = (b[q] * (1 - u) + b[q + 1] * u) * (1 - v) + (b[q + w] * (1 - u) + b[q + w + 1] * u) * v;
    sum += Math.abs(value - a[y * w + x]);
    n += 1;
  }
  return n > (w - 2 * bx) * (h - 2 * by) / (4 * step * step) ? sum / n : Infinity;
}

/**
 * The camera move from grey frame a to grey frame b (w × h bytes each): the
 * scale s (b is a scaled by s about the centre, so s > 1 is a push-in) and the
 * content's shift as a share of the frame, by a coarse search refined twice.
 * → {zoom: ln s, dx, dy, error} (error: mean grey difference left after aligning)
 */
export function estimateMove(a, b, w, h) {
  let best = { s: 1, tx: 0, ty: 0, error: alignError(a, b, w, h, 1, 0, 0, 2) };
  const limit = FOLLOW.maxStep;
  const search = (scales, shiftsX, shiftsY, step) => {
    const centre = best;
    for (const ds of scales) for (const dx of shiftsX) for (const dy of shiftsY) {
      const s = centre.s * Math.exp(ds), tx = centre.tx + dx, ty = centre.ty + dy;
      if (Math.abs(Math.log(s)) > limit || Math.abs(tx) > w * limit || Math.abs(ty) > h * limit) continue;
      const error = alignError(a, b, w, h, s, tx, ty, step);
      if (error < best.error) best = { s, tx, ty, error };
    }
  };
  const range = (from, to, by) => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);
  search(range(-limit, limit, 0.01), range(-Math.round(w * limit), Math.round(w * limit), 2), range(-Math.round(h * limit), Math.round(h * limit), 2), 2);
  search(range(-0.01, 0.01, 0.0025), range(-2, 2, 0.5), range(-2, 2, 0.5), 1);
  search(range(-0.0025, 0.0025, 0.000625), range(-0.5, 0.5, 0.125), range(-0.5, 0.5, 0.125), 1);
  best.error = alignError(a, b, w, h, best.s, best.tx, best.ty, 1);
  return { zoom: Math.log(best.s), dx: best.tx / w, dy: best.ty / h, error: best.error };
}

/** Measure a clip's camera between from and to seconds: frames at FOLLOW.fps, each pair aligned. */
export async function measureClipCamera(file, { from = 0, to = null, run = exec } = {}) {
  const { stdout: probe } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file]);
  const [width, height] = String(probe).trim().split(",").map(Number);
  const scale = FOLLOW.shortSide / Math.min(width, height);
  const w = 2 * Math.round((width * scale) / 2), h = 2 * Math.round((height * scale) / 2);
  const window = ["-ss", String(from), ...(to != null ? ["-t", String(to - from)] : [])];
  const { stdout } = await run("ffmpeg", ["-hide_banner", "-loglevel", "error", ...window, "-i", file, "-vf", `fps=${FOLLOW.fps},scale=${w}:${h},gblur=sigma=0.8,format=gray`, "-f", "rawvideo", "-"], { encoding: "buffer", maxBuffer: 256 << 20 });
  const frames = [];
  for (let at = 0; at + w * h <= stdout.length; at += w * h) frames.push(stdout.subarray(at, at + w * h));
  const path = [];
  for (let i = 1; i < frames.length; i += 1) {
    const move = estimateMove(frames[i - 1], frames[i], w, h);
    // A pair nothing lines up (a cut, a whip, a face filling the frame) is untracked.
    path.push(move.error <= FOLLOW.maxError ? move : null);
  }
  return { width, height, fps: FOLLOW.fps, path };
}

/** Sum a measured path → {zoom, dx, dy, tracked}. Untracked pairs count as no move. */
export function measuredMove(measured) {
  let zoom = 0, dx = 0, dy = 0, tracked = 0;
  for (const step of measured.path) {
    if (!step) continue;
    zoom += step.zoom; dx += step.dx; dy += step.dy; tracked += 1;
  }
  return { zoom, dx, dy, tracked: measured.path.length ? tracked / measured.path.length : 0 };
}

const percent = (zoom) => `${Math.round(Math.expm1(Math.abs(zoom)) * 100)}%`;
const describe = (move) => {
  const parts = [];
  if (Math.abs(move.zoom) >= Math.log(1.02)) parts.push(`${move.zoom > 0 ? "a push-in" : "a pull-out"} of about ${percent(move.zoom)}`);
  if (Math.abs(move.dx) >= 0.03) parts.push(`a pan ${move.dx < 0 ? "right" : "left"} of about ${Math.round(Math.abs(move.dx) * 100)}% of the frame`);
  if (Math.abs(move.dy) >= 0.03) parts.push(`a tilt ${move.dy > 0 ? "up" : "down"} of about ${Math.round(Math.abs(move.dy) * 100)}% of the frame`);
  return parts.length ? parts.join(" and ") : "a held frame";
};

/** Compare a planned and a measured move → {ok, reason?, change?}. */
export function compareFollow(planned, measured) {
  if (measured.tracked < FOLLOW.minTracked) return { ok: true, unmeasured: true, reason: `the camera could not be tracked in ${Math.round((1 - measured.tracked) * 100)}% of the clip; not checked` };
  const zoomError = Math.abs(measured.zoom - planned.zoom);
  const shiftError = Math.max(Math.abs(measured.dx - planned.dx), Math.abs(measured.dy - planned.dy));
  if (zoomError <= FOLLOW.maxZoomError && shiftError <= FOLLOW.maxShift) return { ok: true };
  return {
    ok: false,
    reason: `the camera does not follow the layout: planned ${describe(planned)}, measured ${describe(measured)}`,
    change: `The camera makes ${describe(planned)} over the shot, exactly as Video 1 does, and nothing more.`
  };
}

/** The generator's clip check for a brief with a layout reference. */
export async function followCheck({ file, brief }, { run = exec } = {}) {
  if (!brief?.reference?.video || !brief.video) return { ok: true };
  const record = JSON.parse(await readFile(brief.reference.video.replace(/\.mp4$/, ".layout.json"), "utf8"));
  const from = brief.video.pad_seconds ?? 0, to = from + brief.video.seconds;
  const measured = await measureClipCamera(file, { from, to, run });
  const planned = plannedMove(record, from, to, { width: measured.width, height: measured.height });
  const got = measuredMove(measured);
  return { ...compareFollow(planned, got), planned, measured: got };
}
