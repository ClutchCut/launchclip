// The phone camera rig (docs/AUTHENTIC_UGC_RFC.md §7.2): how a phone moves when
// it is held, propped or on a tripod, as numbers, and the warp renderer that
// moves a still with them into a reference clip (Video 1 of the reference route).
//
//   const params = rigParams({mode: "selfie-handheld", seed: "t1-hash"});
//   rigAt(params, 1.5)              → {x, y, rot, exposure} at 1.5 s (px at 720 wide, degrees)
//   await renderRig({still, out, seconds, params})   → a 720×1280, 30 fps clip
//
// A camera is a sum of slow sways, a breathing bob, hand tremor, quick reframes
// (an 80–150 ms correction every few seconds), the arm slowly tiring, and
// auto-exposure breathing. Each mode draws its own amounts from a seeded
// random source, so two takes never shake alike and a take always renders the
// same. Ranges are the RFC's starting points (stated at 1080 wide, scaled to
// 720 here), to tune against real clips. Phase 0 measured a clip from these
// moving 3–4 px a step at 6 fps, and the model kept that motion.
//
// The renderer is a 2.5D warp (rotate, then a moving crop) with ffmpeg, so
// parallax is lost but the physics are kept; Blender is the later renderer.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

export const RIG_VERSION = 1;
export const RIG_SIZE = Object.freeze({ width: 720, height: 1280, fps: 30 });

// [min, max] ranges per mode. Sways are {amp px, freq Hz}; rot in degrees; drift per second.
export const CAMERA_MODES = Object.freeze({
  "selfie-handheld": {
    x: [[6, 10, 0.2, 0.4], [3, 5, 0.45, 0.7]], y: [[4, 6, 0.2, 0.3]], rot: [[0.4, 0.8, 0.25, 0.45], [0.15, 0.3, 0.6, 0.9]],
    tremor: [0.7, 1.3, 6, 9], reframe: { every: [3, 6], first: [1.5, 3], dx: [6, 10], dy: [3, 6], ms: [80, 150] },
    drift: { y: [0.5, 1], rot: [0.08, 0.15] }, tilt: [0, 0], exposure: [0.012, 0.02]
  },
  "selfie-walking": {
    x: [[6, 10, 0.2, 0.4], [4, 6, 0.8, 1]], y: [[12, 18, 1.6, 2], [4, 6, 0.2, 0.3]], rot: [[1, 1.5, 0.8, 1], [0.3, 0.6, 0.25, 0.45]],
    tremor: [0.8, 1.5, 6, 9], reframe: { every: [2.5, 5], first: [1, 2.5], dx: [8, 12], dy: [4, 8], ms: [100, 180] },
    drift: { y: [0, 0], rot: [0, 0] }, tilt: [0, 0], exposure: [0.015, 0.025]
  },
  propped: {
    x: [[0.3, 0.5, 10, 13]], y: [[0.3, 0.5, 10, 13]], rot: [],
    tremor: [0, 0, 6, 9], reframe: { every: [99, 99], first: [0.4, 1.2], dx: [0, 1], dy: [2, 3], ms: [150, 250] },
    drift: { y: [0, 0], rot: [0, 0] }, tilt: [0.5, 1.2], exposure: [0.006, 0.012]
  },
  tripod: {
    x: [], y: [], rot: [], tremor: [0, 0, 6, 9], reframe: null,
    drift: { y: [0, 0], rot: [0, 0] }, tilt: [0, 0], exposure: [0.004, 0.008]
  },
  "held-by-friend": {
    x: [[14, 18, 0.15, 0.3]], y: [[6, 9, 0.2, 0.3]], rot: [[0.3, 0.5, 0.2, 0.4]],
    tremor: [0.5, 0.8, 6, 9], reframe: { every: [2.5, 5], first: [1.5, 3], dx: [10, 16], dy: [3, 6], ms: [200, 350] },
    drift: { y: [0, 0], rot: [0, 0] }, tilt: [0, 0], exposure: [0.012, 0.02]
  }
});

// mulberry32 on a hash of the seed text.
function random(seed) {
  let a = createHash("sha256").update(String(seed)).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (value, places = 4) => Math.round(value * 10 ** places) / 10 ** places;

/** The rig's amounts for one take: the mode's ranges drawn from the seed. → {mode, seed, x, y, rot, reframes, drift, tilt, exposure} */
export function rigParams({ mode = "selfie-handheld", seed = "", seconds = 15 } = {}) {
  const spec = CAMERA_MODES[mode];
  if (!spec) throw new Error(`camera is one of ${Object.keys(CAMERA_MODES).join(", ")}`);
  const r = random(`${mode}:${seed}`);
  const pick = (min, max) => round(min + (max - min) * r());
  const sign = () => (r() < 0.5 ? -1 : 1);
  const sways = (list) => list.map(([a0, a1, f0, f1]) => ({ amp: pick(a0, a1), freq: pick(f0, f1), phase: pick(0, 2 * Math.PI) }));
  const [t0, t1, tf0, tf1] = spec.tremor;
  const tremor = (axis) => (t1 > 0 ? [{ amp: pick(t0, t1) * (axis === "y" ? 0.8 : 1), freq: pick(tf0, tf1), phase: pick(0, 2 * Math.PI) }] : []);
  const reframes = [];
  if (spec.reframe) {
    // A reframe corrects back toward the start, so the frame never wanders far.
    let at = pick(...spec.reframe.first);
    while (at < seconds - 0.3) {
      reframes.push({ at: round(at, 3), dx: round(sign() * pick(...spec.reframe.dx), 2), dy: round(sign() * pick(...spec.reframe.dy), 2), ms: Math.round(pick(...spec.reframe.ms)) });
      at += pick(...spec.reframe.every);
    }
  }
  return {
    version: RIG_VERSION, mode, seed: String(seed),
    x: [...sways(spec.x), ...tremor("x")], y: [...sways(spec.y), ...tremor("y")], rot: sways(spec.rot),
    reframes,
    drift: { y: pick(...spec.drift.y), rot: round(sign() * pick(...spec.drift.rot)) },
    tilt: round(sign() * pick(...spec.tilt)),
    exposure: { amp: pick(...spec.exposure), freq: pick(0.1, 0.2), phase: pick(0, 2 * Math.PI) }
  };
}

const wave = (list, t) => list.reduce((sum, s) => sum + s.amp * Math.sin(2 * Math.PI * s.freq * t + s.phase), 0);
const ramp = (t, at, ms) => Math.min(1, Math.max(0, (t - at) / (ms / 1000)));

/** The camera at t seconds: the crop's shift in px (720 wide) and the roll in degrees. */
export function rigAt(params, t) {
  const step = (key) => params.reframes.reduce((sum, entry) => sum + entry[key] * ramp(t, entry.at, entry.ms), 0);
  return {
    x: wave(params.x, t) + step("dx"),
    y: wave(params.y, t) + step("dy") + params.drift.y * t,
    rot: wave(params.rot, t) + params.drift.rot * t + params.tilt,
    exposure: params.exposure.amp * Math.sin(2 * Math.PI * params.exposure.freq * t + params.exposure.phase)
  };
}

// The same sums as ffmpeg expressions in t (commas escaped for the filter graph).
function expression(list, extra = "") {
  const terms = list.map((s) => `${s.amp}*sin(2*PI*${s.freq}*t+${s.phase})`);
  return [...terms, extra].filter(Boolean).join("+").replace(/\+-/g, "-") || "0";
}
const steps = (params, key) => params.reframes.map((entry) => `${entry[key]}*clip((t-${entry.at})/${entry.ms / 1000}\\,0\\,1)`).join("+");

/** The most the crop moves over `seconds` (px), and the largest roll (degrees): what the margin must cover. */
export function rigExtent(params, seconds) {
  const amp = (list) => list.reduce((sum, s) => sum + Math.abs(s.amp), 0);
  const reframe = (key) => params.reframes.reduce((sum, entry) => sum + Math.abs(entry[key]), 0);
  return {
    x: amp(params.x) + reframe("dx"),
    y: amp(params.y) + reframe("dy") + Math.abs(params.drift.y) * seconds,
    rot: amp(params.rot) + Math.abs(params.drift.rot) * seconds + Math.abs(params.tilt)
  };
}

/**
 * Move a still with the rig into a reference clip: the still fills a frame a margin larger than
 * 720×1280, is rolled, and a 720×1280 window moves over it; then exposure breathing and sensor noise.
 */
export async function renderRig({ still, out, seconds, params, run = exec }) {
  const { width, height, fps } = RIG_SIZE;
  const extent = rigExtent(params, seconds);
  // Rolling the frame by a few degrees swings its corners in; the margin covers that and the moves.
  const swing = Math.sin((extent.rot * Math.PI) / 180) * (width + height) / 2;
  const margin = Math.ceil(Math.max(extent.x, extent.y) + swing + 4);
  const [W, H] = [width + 2 * margin, height + 2 * margin].map((value) => 2 * Math.ceil(value / 2));
  const x = `${margin}+${expression(params.x, steps(params, "dx"))}`;
  const y = `${margin}+${expression(params.y, [steps(params, "dy"), params.drift.y ? `${params.drift.y}*t` : ""].filter(Boolean).join("+"))}`;
  const rot = `(${expression(params.rot, [params.drift.rot ? `${params.drift.rot}*t` : "", params.tilt ? `${params.tilt}` : ""].filter(Boolean).join("+"))})*PI/180`;
  const exposure = `${params.exposure.amp}*sin(2*PI*${params.exposure.freq}*t+${params.exposure.phase})`;
  const filter = [
    `scale=${W}:${H}:force_original_aspect_ratio=increase`, `crop=${W}:${H}`,
    `rotate=a='${rot}':fillcolor=black`,
    `crop=${width}:${height}:x='${x}':y='${y}'`,
    `eq=brightness='${exposure}':eval=frame`, "noise=c0s=4:c0f=t+u", "format=yuv420p"
  ].join(",");
  await mkdir(path.dirname(out), { recursive: true });
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-loop", "1", "-framerate", String(fps), "-i", still, "-t", String(seconds), "-vf", filter, "-c:v", "libx264", "-crf", "18", "-r", String(fps), "-an", out], { maxBuffer: 16 << 20 });
  return { file: out, seconds, margin, ...RIG_SIZE };
}
