// launchclip style calibrate (docs/LEARNED_STYLES_RFC.md §5.2): every
// measure runs on clips with a known answer before its numbers are trusted.
// The clips are drawn here in plain JS (a soft painted scene from value
// noise, flat fills with ink lines, blocky stand-in captions), encoded to
// H.264 yuv420p Rec.709 like real uploads, measured, and deleted. Nothing is
// downloaded. A measure that misses any of its answers is `unreliable`, with
// the miss; one with no clip yet is `unreliable` too, until it has one.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { drawingTraits, measureDrawing } from "./drawing_traits.js";
import { frameArgs } from "./frame_read.js";
import { frameLook, gradeCube, learnLook } from "./learn/look.js";
import { analyzeRenderMotion, analyzeTransitionsFile } from "./render_motion_analysis.js";
import { constructionFeatures, constructionOf, measureCameraPath } from "./learn/motion.js";
import { scriptCalibration } from "./learn/script.js";
import { measureShotTypes } from "./learn/shots.js";
import { soundCalibrationChecks } from "./learn/sound.js";
import { textLines } from "./style_reference.js";
import { detectCaptions, paletteClusters, pixelsFromFrames, sampleFrames } from "./style_reference.js";
import { colorDistance, rgbToHex } from "@launchclip/core/style.mjs";
import { sampleCube } from "@launchclip/core/grade.mjs";

export const CALIBRATION_SCHEMA = "launchclip.calibration.v1";
const FPS = 30;
const SMALL = [360, 640];

// Measures with no calibration clip yet: unreliable until they get one.
export const UNCALIBRATED = Object.freeze([
  "motion.entrances", "look.sharpness", "look.light", "look.midtones", "look.local_contrast",
  "drawing.shape", "drawing.grain", "drawing.stepping", "reference.layouts", "reference.sound", "cadence.coverage", "cadence.face_time",
  "acting.blink", "acting.lead",
  // Shot types with no measure (src/learn/shots.js UNMEASURED_SHOT_TYPES).
  "motion.shot_type.over-shoulder", "motion.shot_type.insert", "motion.shot_type.orbit", "motion.shot_type.diagram"
]);

// ---------------------------------------------------------------------------
// Drawing the clips

const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
function hash(x, y, seed) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed), c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}

/** A soft painted scene: (x, y) in px of a 360 × 640 canvas → [r, g, b], continuous, no hard edges. */
export function paintedScene(seed = 1) {
  return (x, y) => {
    const n = noise(x / 90, y / 90, seed) * 0.55 + noise(x / 34, y / 34, seed + 1) * 0.3 + noise(x / 12, y / 12, seed + 2) * 0.15;
    const m = noise(x / 150, y / 150, seed + 3);
    return seed % 2 ? [60 + 160 * n + 30 * m, 80 + 130 * n, 150 - 60 * m + 40 * n] : [150 + 90 * n, 90 + 100 * n * m, 60 + 80 * n];
  };
}

/** Frame n of a camera move over a scene: zoom `rate` a frame about the centre (or zoom(n)), pan `pan` px a frame, grain ± `grain`. */
function cameraFrame(scene, n, { width = SMALL[0], height = SMALL[1], rate = 0, zoom = null, pan = 0, grain = 0, seed = 0 } = {}) {
  const z = zoom ? zoom(n) : (1 + rate) ** n, cx = width / 2, cy = height / 2;
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0, o = 0; y < height; y += 1) for (let x = 0; x < width; x += 1, o += 3) {
    const rgb = scene(cx + (x - cx) / z + pan * n, cy + (y - cy) / z);
    const g = grain ? (hash(x, y, seed * 7919 + n) + hash(y, x, n + 31) - 1) * 2 * grain : 0;
    data[o] = clamp(rgb[0] + g); data[o + 1] = clamp(rgb[1] + g); data[o + 2] = clamp(rgb[2] + g);
  }
  return data;
}

/**
 * A camera path over a scene (src/learn/motion.js): the view shifted by
 * {x, y} px at 1080 and rolled `roll` degrees about the centre, an optional
 * outlined disc `blob` px across at 1080 held in the middle (a figure that
 * breathes when blob changes), grain ± `grain` new every frame n.
 */
function pathFrame(scene, n, { x = 0, y = 0, roll = 0, blob = 0, grain = 0 } = {}) {
  const [width, height] = SMALL, s = width / 1080, cx = width / 2, cy = height / 2;
  const c = Math.cos(roll * Math.PI / 180), si = Math.sin(roll * Math.PI / 180), r = blob * s / 2;
  const data = Buffer.alloc(width * height * 3);
  for (let py = 0, o = 0; py < height; py += 1) for (let px = 0; px < width; px += 1, o += 3) {
    const X = px - cx, Y = py - cy;
    let rgb = scene(cx + c * X + si * Y + x * s, cy - si * X + c * Y + y * s);
    if (r) { const d = Math.hypot(X, Y + 0.1 * height); if (d < r) rgb = [236, 198, 168]; else if (d < r + 2) rgb = INK; }
    const g = grain ? (hash(px, py, n * 31 + 7) - 0.5) * 2 * grain : 0;
    data[o] = clamp(rgb[0] + g); data[o + 1] = clamp(rgb[1] + g); data[o + 2] = clamp(rgb[2] + g);
  }
  return data;
}
const sineEase = (p) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, p)));
const earlyEase = (p) => 1 - (1 - Math.max(0, Math.min(1, p))) ** 2.2;
// The float drawn by camera-world.mjs: x at A over the period, y at 0.7 A over 0.73 of it.
const FLOAT = { amplitude: 14, period: 12 };
const floatAt = (n) => ({ x: FLOAT.amplitude * Math.sin(2 * Math.PI * n / FPS / FLOAT.period), y: -0.7 * FLOAT.amplitude * Math.sin(2 * Math.PI * n / FPS / (0.73 * FLOAT.period)) });
// The kit's kick (fluid-motion.mjs kickOps): flips every frame, decaying over KICK.frames.
const KICK = { frames: 7, amplitude: 24, roll: 1.5, at: 30 };
const kickAt = (n) => {
  const k = n - KICK.at;
  const left = k < 0 || k >= KICK.frames - 1 ? 0 : (k % 2 ? -1 : 1) * (1 - k / (KICK.frames - 1));
  return { x: KICK.amplitude * left, y: -0.6 * KICK.amplitude * left, roll: KICK.roll * left };
};
const glideClip = (name, ease, about) => ({
  name, about,
  make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 70, frame: (n) => pathFrame(paintedScene(1), n, { x: 540 * ease((n - 20) / 23) }) }),
  async measure(file) {
    const { glides, kicks } = await measureCameraPath(file);
    const g = glides[0];
    const early = ease === earlyEase;
    return [
      check("motion.glides", this.name, `one glide of 23 ± 2 frames, travel 0.5 ± 0.05 of the short side, ${early ? "its speed peaking early (peak < 0.42)" : "symmetric (peak 0.5 ± 0.06)"}`, glides, glides.length === 1 && !kicks.length && within(g.frames, 23, 2) && within(g.travel, 0.5, 0.05) && (early ? g.peak < 0.42 : within(g.peak, 0.5, 0.06)))
    ];
  }
});
const constructionClip = (kind, about, frame) => ({
  name: `construction-${kind}`, about,
  make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 8, frame }),
  async measure(file) {
    const frames = (await sampleFrames(file, { count: 3, width: SMALL[0] })).frames;
    const built = constructionOf(frames.map((f) => ({ ...constructionFeatures(f), lines: textLines(f).length })));
    return [check("construction", this.name, `class ${kind}`, { class: built.class, features: built.features }, built.class === kind)];
  }
});
// A light app screen: a dark top bar and rows of blocky dark-rimmed text.
function screenFrame() {
  const [width, height] = SMALL, data = Buffer.alloc(width * height * 3, 244);
  data.fill(40, 0, width * 48 * 3);
  for (let row = 0; row < 9; row += 1) drawCaption(data, width, height, row + 3, 0.14 + row * 0.09);
  return data;
}

// The shot-types clip: [type, how it is drawn, the figure's height share].
const SHOT_PLAN = Object.freeze([["wide", "figure", 0.2], ["medium", "figure", 0.5], ["close", "figure", 0.9], ["title", "title"], ["data", "screen"], ["freeze", "figure", 0.5, true], ["end", "title"]]);
// A stand-in figure on the flat ground: a round head over a rounded body, `share` of the height tall, breathing 2 px unless held.
function shotFrame([, kind, share, held], n) {
  const [width, height] = SMALL;
  if (kind === "screen") return screenFrame();
  if (kind === "title") {
    const data = Buffer.alloc(width * height * 3, 34);
    for (const [y, letters] of [[0.42, 6], [0.54, 5]]) titleLine(data, width, height, y, letters);
    return data;
  }
  const data = Buffer.alloc(width * height * 3);
  const h = share * height, r = 0.15 * h, bob = held ? 0 : 2 * Math.sin(2 * Math.PI * n / 15);
  const top = (height - h) / 2 + bob, cx = width / 2, bodyTop = top + 2 * r, half = 0.15 * h;
  for (let y = 0, o = 0; y < height; y += 1) for (let x = 0; x < width; x += 1, o += 3) {
    const head = Math.hypot(x - cx, y - (top + r)) <= r;
    const body = y >= bodyTop && y <= top + h && Math.abs(x - cx) <= half - Math.max(0, bodyTop + half - y) * 0.3;
    const fill = head ? FILLS[2] : body ? FILLS[1] : FILLS[0];
    data[o] = fill[0]; data[o + 1] = fill[1]; data[o + 2] = fill[2];
  }
  return data;
}

// A line of display type: letters of three full-height white strokes, 0.06 of the height tall, centred on row `y`.
function titleLine(data, width, height, y, letters) {
  const tall = Math.round(0.06 * height), stroke = Math.max(2, Math.round(tall / 8)), letter = 5 * stroke, gap = 2 * stroke;
  const x0 = Math.round((width - letters * (letter + gap)) / 2), y0 = Math.round(y * height - tall / 2);
  for (let l = 0; l < letters; l += 1) for (let k = 0; k < 3; k += 1) for (let yy = y0; yy < y0 + tall; yy += 1) {
    const o = (yy * width + x0 + l * (letter + gap) + 2 * k * stroke) * 3;
    data.fill(250, o, o + stroke * 3);
  }
}

// Flat fills (FILLS[0] the ground, the rest circles) with ink lines `ink` px
// wide at a 1080-px short side: circle outlines and straight lines across the
// ground every 120 px. Anti-aliased by coverage.
export const FILLS = Object.freeze([[232, 220, 196], [92, 140, 186], [214, 120, 88], [120, 170, 110]]);
const INK = [26, 24, 30];
function inkFrame(width, height, ink) {
  const s = Math.min(width, height) / 1080, w = ink * s, data = Buffer.alloc(width * height * 3);
  const R = 160 * s, cols = 3, rows = 5;
  for (let y = 0, o = 0; y < height; y += 1) for (let x = 0; x < width; x += 1, o += 3) {
    const cx = Math.min(cols - 1, Math.floor(x / (width / cols))), cy = Math.min(rows - 1, Math.floor(y / (height / rows)));
    const d = Math.hypot(x + 0.5 - (cx + 0.5) * (width / cols), y + 0.5 - (cy + 0.5) * (height / rows));
    const fill = d < R ? FILLS[1 + ((cx + cy) % 3)] : FILLS[0];
    let alpha = Math.max(0, Math.min(1, w / 2 + 0.5 - Math.abs(d - R)));
    // Ground lines: centred every 120 px, outside the circles.
    if (d > R + w) { const off = Math.abs(((y + 0.5) % (120 * s)) - 60 * s); alpha = Math.max(alpha, Math.max(0, Math.min(1, w / 2 + 0.5 - off))); }
    for (let c = 0; c < 3; c += 1) data[o + c] = clamp(fill[c] * (1 - alpha) + INK[c] * alpha);
  }
  return data;
}

// A toon-shaded 3D set (`shot`: {horizon, ball: [x, y], r} at 360 × 640): a
// wall over a floor of one blue palette, a ball in three shading steps that
// bobs (motion inside the shot), its contact shadow. Two framings of it cut
// together change little, as a 3D short's cuts do.
export const TOON_SHOTS = Object.freeze([{ horizon: 400, ball: [120, 330], r: 55 }, { horizon: 470, ball: [230, 280], r: 120 }]);
function toonFrame(n, { horizon, ball, r }) {
  const [width, height] = SMALL, data = Buffer.alloc(width * height * 3);
  const bob = 6 * Math.sin(2 * Math.PI * 1.5 * n / FPS), light = [-0.5, -0.6, 0.62];
  for (let y = 0, o = 0; y < height; y += 1) for (let x = 0; x < width; x += 1, o += 3) {
    let c = y < horizon ? [150, 178, 205] : [128, 156, 186];
    if (y >= horizon && Math.hypot((x - ball[0]) / (r * 1.1), (y - ball[1] - r) / (r * 0.25)) < 1) c = c.map((v) => v * 0.82);
    const dx = (x - ball[0]) / r, dy = (y - ball[1] - bob) / r, d = Math.hypot(dx, dy);
    if (d < 1) {
      const lit = Math.max(0, dx * light[0] + dy * light[1] + Math.sqrt(1 - d * d) * light[2]);
      c = [170, 190, 215].map((v) => v * (lit > 0.66 ? 1 : lit > 0.33 ? 0.82 : 0.66));
    }
    data[o] = clamp(c[0]); data[o + 1] = clamp(c[1]); data[o + 2] = clamp(c[2]);
  }
  return data;
}

// Blocky stand-in captions: white 5×7 glyphs with a dark rim, centred on row
// `y` (a fraction of the height), new words every call; `cell` px a glyph pixel.
function drawCaption(data, width, height, seed, y = 0.75, cell = Math.max(2, Math.round(height / 240))) {
  const glyphW = 5 * cell, glyphH = 7 * cell, gap = cell * 2;
  const letters = 8 + Math.floor(hash(seed, 1, 3) * 6);
  const total = letters * (glyphW + gap);
  const x0 = Math.round((width - total) / 2), y0 = Math.round(y * height - glyphH / 2);
  const on = new Uint8Array(width * height);
  for (let l = 0; l < letters; l += 1) {
    if (l === 4) continue; // a space
    const id = Math.floor(hash(seed, l, 5) * 26);
    for (let gy = 0; gy < 7; gy += 1) for (let gx = 0; gx < 5; gx += 1) {
      if (hash(id, gy * 5 + gx, 9) < 0.45 && gx % 4 && gy % 6) continue;
      for (let py = 0; py < cell; py += 1) for (let px = 0; px < cell; px += 1) on[(y0 + gy * cell + py) * width + x0 + l * (glyphW + gap) + gx * cell + px] = 1;
    }
  }
  const rim = cell;
  for (let yy = y0 - rim; yy < y0 + glyphH + rim; yy += 1) for (let xx = x0 - rim; xx < x0 + total + rim; xx += 1) {
    let near = false, self = on[yy * width + xx];
    for (let dy = -rim; dy <= rim && !near && !self; dy += 1) for (let dx = -rim; dx <= rim && !near; dx += 1) near = Boolean(on[(yy + dy) * width + xx + dx]);
    const o = (yy * width + xx) * 3;
    if (self) data.fill(250, o, o + 3);
    else if (near) data.fill(20, o, o + 3);
  }
  return data;
}

/** Encode frames (frame(n) → rgb24 Buffer) to H.264 yuv420p Rec.709 TV range, as real uploads are. */
export function writeClip(file, { width, height, frames, fps = FPS, frame, blur = 0 }) {
  return new Promise((resolve, reject) => {
    const vf = [blur ? `gblur=sigma=${blur}` : null, "scale=out_color_matrix=bt709:out_range=tv", "format=yuv420p"].filter(Boolean).join(",");
    const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${width}x${height}`, "-r", String(fps), "-i", "pipe:0",
      "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-movflags", "+faststart", file], { stdio: ["pipe", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(file) : reject(new Error(`ffmpeg could not encode ${path.basename(file)}: ${stderr.trim().split("\n")[0]}`))));
    child.stdin.on("error", () => {});
    (async () => {
      for (let n = 0; n < frames; n += 1) if (!child.stdin.write(frame(n))) await new Promise((done) => child.stdin.once("drain", done));
      child.stdin.end();
    })().catch(reject);
  });
}

// ---------------------------------------------------------------------------
// The clips and their answers

const within = (value, expected, tolerance) => Number.isFinite(value) && Math.abs(value - expected) <= tolerance;
const check = (measure, clip, expected, measured, pass) => ({ measure, clip, expected, measured, pass: Boolean(pass) });

const pushIn = (rate) => ({
  name: `push-in-${rate}`,
  about: `a ${rate}%-a-frame push-in on a soft painted scene, 2 s`,
  make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 60, frame: (n) => cameraFrame(paintedScene(1), n, { rate: rate / 100 }) }),
  async measure(file) {
    const m = await analyzeRenderMotion(file);
    const move = (m.motion.camera_track_moves ?? []).find((entry) => entry.kind === "push-in");
    return [
      check("motion.camera_track", this.name, `moving ≥ 90% of frames, a push-in at ${rate}% a frame ± 20%`, { moving_share: m.motion.camera_moving_share, move: move ?? null }, m.motion.camera_moving_share >= 0.9 && move && within(move.rate, rate, rate * 0.2)),
      check("motion.stillness", this.name, "still share ≤ 10%", m.motion.still_share, m.motion.still_share <= 0.1),
      check("motion.camera_moves", this.name, "at least one camera move", m.motion.camera_moves, m.motion.camera_moves >= 1),
      check("motion.zoom_kicks", this.name, "no zoom kick (a slow push is not a kick)", (m.motion.zoom_events ?? []).length, !(m.motion.zoom_events ?? []).length)
    ];
  }
});

const PAN = 0.6; // px a frame at 1080
export const CALIBRATION_CLIPS = Object.freeze([
  // Known answers that need no video: the script detectors on drawn transcripts, the sound measures on a drawn mix with known stems.
  {
    name: "script",
    about: "transcripts with known modes, endings and moves (text only)",
    make: async () => {},
    measure() {
      const { misses } = scriptCalibration();
      const ids = ["script.mode", "script.ending", ...["pivot", "question", "analogy", "double", "callback"].map((move) => `script.moves.${move}`)];
      return ids.map((id) => { const own = misses.filter((miss) => miss.measure === id); return check(id, this.name, "every known transcript read right", own, !own.length); });
    }
  },
  {
    name: "drawn-mix",
    about: "a voice over a ducked noise bed with known stems, 24 s (audio only, in memory)",
    make: async () => {},
    measure() { return soundCalibrationChecks(check, this.name); }
  },
  {
    name: "patches",
    about: "known RGB patches, 0.5 s",
    make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 15, frame: () => {
      const data = Buffer.alloc(SMALL[0] * SMALL[1] * 3);
      for (let y = 0, o = 0; y < SMALL[1]; y += 1) for (let x = 0; x < SMALL[0]; x += 1, o += 3) data.set(PATCHES[Math.floor(y / 160) * 2 + Math.floor(x / 180)], o);
      return data;
    } }),
    async measure(file) {
      const read = async (format) => (await runRaw(frameArgs(file, { frames: 1, format })));
      const rgb = await read("rgb24"), grey = await read("gray");
      const misses = [], measured = [];
      PATCHES.forEach((colour, i) => {
        const cx = (i % 2) * 180 + 90, cy = Math.floor(i / 2) * 160 + 80;
        const mean = [0, 1, 2, 3].map((c) => { let sum = 0; for (let y = cy - 8; y < cy + 8; y += 1) for (let x = cx - 8; x < cx + 8; x += 1) sum += c < 3 ? rgb[(y * SMALL[0] + x) * 3 + c] : grey[y * SMALL[0] + x]; return sum / 256; });
        const luma = 0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2];
        measured.push(mean.map((v) => Math.round(v * 10) / 10));
        if ([0, 1, 2].some((c) => Math.abs(mean[c] - colour[c]) > 1) || Math.abs(mean[3] - luma) > 1) misses.push(i);
      });
      return [check("decode", this.name, "every channel and Rec.709 Y' within 1 level", measured, !misses.length)];
    }
  },
  {
    name: "still-grain",
    about: "a held soft painted scene under moving grain (±6 levels), 2 s",
    make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 60, frame: (n) => cameraFrame(paintedScene(1), n, { grain: 6, seed: 3 }) }),
    async measure(file) {
      const m = await analyzeRenderMotion(file);
      return [
        check("motion.camera_track", this.name, "camera moving in ≤ 5% of frames", m.motion.camera_moving_share, m.motion.camera_moving_share <= 0.05),
        check("motion.stillness", this.name, "still share ≥ 90%", m.motion.still_share, m.motion.still_share >= 0.9),
        check("motion.camera_moves", this.name, "no camera move", m.motion.camera_moves, m.motion.camera_moves === 0),
        check("motion.cuts", this.name, "no cut", m.cuts.length, !m.cuts.length),
        check("motion.bursts", this.name, "no motion burst", m.motion_bursts_per_minute, m.motion_bursts_per_minute === 0),
        ...pathHeld(this.name, await measureCameraPath(file), "acting.idle")
      ];
    }
  },
  pushIn(0.15), pushIn(0.25), pushIn(0.35),
  {
    name: "pan-slow",
    about: `a ${PAN} px-a-frame pan (at 1080) on a soft painted scene, 2 s`,
    make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 60, frame: (n) => cameraFrame(paintedScene(1), n, { pan: PAN * SMALL[0] / 1080 }) }),
    async measure(file) {
      const m = await analyzeRenderMotion(file);
      const move = (m.motion.camera_track_moves ?? []).find((entry) => entry.kind === "pan");
      return [
        check("motion.camera_track", this.name, `moving ≥ 90% of frames, a pan at ${PAN} px a frame ± 20%`, { moving_share: m.motion.camera_moving_share, move: move ?? null }, m.motion.camera_moving_share >= 0.9 && move && within(move.rate, PAN, PAN * 0.2)),
        check("motion.stillness", this.name, "still share ≤ 10%", m.motion.still_share, m.motion.still_share <= 0.1),
        // Flow velocity is px/s at a 36-px short side (FLOW_GRID.referenceShortSide).
        check("motion.optical_flow.velocity", this.name, `median ${(PAN * FPS * 36 / 1080).toFixed(2)} px/s ± 20%`, m.optical_flow.velocity_pixels_per_second?.p50 ?? null, within(m.optical_flow.velocity_pixels_per_second?.p50, PAN * FPS * 36 / 1080, PAN * FPS * 36 / 1080 * 0.2))
      ];
    }
  },
  {
    name: "kick",
    about: "a ×1.06 zoom kick over 4 frames at 1 s, 2 s",
    make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 60, frame: (n) => cameraFrame(paintedScene(1), n, { zoom: (k) => 1.06 ** Math.max(0, Math.min(1, (k - 30) / 4)) }) }),
    async measure(file) {
      const m = await analyzeRenderMotion(file);
      const events = m.motion.zoom_events ?? [];
      return [check("motion.zoom_kicks", this.name, "one kick at 1.0–1.2 s, scale 1.06 ± 0.015", events, events.length === 1 && within(events[0].at, 1.1, 0.1) && within(events[0].scale, 1.06, 0.015))];
    }
  },
  ...[["cut", 0], ["dissolve", 6], ["flash", 4]].map(([kind, frames]) => ({
    name: `${kind}${frames ? `-${frames}` : ""}`,
    about: `two painted pictures joined by ${frames ? `a ${frames}-frame ${kind}` : "a hard cut"}`,
    make: (file) => {
      // A soft painted picture, then flat fills with ink: two shots that share nothing.
      const a = cameraFrame(paintedScene(1), 0), b = inkFrame(SMALL[0], SMALL[1], 9);
      return writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 60 + frames, frame: (n) => {
        if (n < 30) return a;
        if (n >= 30 + frames) return b;
        const p = (n - 29) / (frames + 1), out = Buffer.alloc(a.length);
        // A flash lifts the picture towards white and peaks mid-way; a dissolve blends.
        for (let i = 0; i < a.length; i += 1) out[i] = kind === "flash" ? clamp((p < 0.5 ? a[i] : b[i]) + 120 * Math.sin(Math.PI * p)) : clamp(a[i] * (1 - p) + b[i] * p);
        return out;
      } });
    },
    async measure(file) {
      const found = (await analyzeTransitionsFile(file)).transitions;
      const m = await analyzeRenderMotion(file);
      return [
        check("motion.transitions", this.name, `one ${kind} at 1.0 s ± 0.1`, found.map(({ at, kind: k, seconds }) => ({ at, kind: k, seconds })), found.length === 1 && found[0].kind === kind && within(found[0].at, 1 + frames / 60, 0.1)),
        check("motion.cuts", this.name, kind === "cut" ? "one cut at 1.0 s" : "no hard cut", m.cuts, kind === "cut" ? m.cuts.length === 1 && within(m.cuts[0], 1, 0.05) : !m.cuts.length)
      ];
    }
  })),
  {
    name: "cut-3d",
    about: "two framings of one toon-shaded 3D set (one palette, a bobbing ball) joined by a hard cut",
    make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 60, frame: (n) => toonFrame(n, TOON_SHOTS[n < 30 ? 0 : 1]) }),
    async measure(file) {
      const found = (await analyzeTransitionsFile(file)).transitions;
      const m = await analyzeRenderMotion(file);
      return [
        check("motion.transitions", this.name, "one cut at 1.0 s ± 0.1", found.map(({ at, kind }) => ({ at, kind })), found.length === 1 && found[0].kind === "cut" && within(found[0].at, 1, 0.1)),
        check("motion.cuts", this.name, "one cut at 1.0 s", m.cuts, m.cuts.length === 1 && within(m.cuts[0], 1, 0.05))
      ];
    }
  },
  ...[[3, 0], [5, 0], [3, 2]].map(([ink, blur]) => ({
    name: `ink-${ink}${blur ? `-blur-${blur}` : ""}`,
    about: `flat fills with ${ink} px ink lines at 1080${blur ? `, under a ${blur} px Gaussian blur` : ""}`,
    make: (file) => { const frame = inkFrame(1080, 1920, ink); return writeClip(file, { width: 1080, height: 1920, frames: 6, frame: () => frame, blur }); },
    async measure(file) {
      const numbers = await measureDrawing(file, { image: false, count: 2, captions: null });
      const { traits } = drawingTraits(numbers);
      const out = [check("drawing.outline", this.name, `weight ${ink} ± 0.5 px`, traits.outline?.weight ?? null, within(traits.outline?.weight, ink, 0.5))];
      if (blur) return out;
      const known = FILLS.map((rgb) => oklabL(rgb)).sort((a, b) => a - b);
      const contrast = known.at(-1) - known[0];
      out.push(check("drawing.palette", this.name, `contrast ${contrast.toFixed(3)} ± 0.03 (ink left out)`, numbers.palette?.contrast ?? null, within(numbers.palette?.contrast, contrast, 0.03)));
      out.push(check("drawing.fill", this.name, "flat", traits.fill?.type ?? null, traits.fill?.type === "flat"));
      const clusters = paletteClusters(pixelsFromFrames((await sampleFrames(file, { count: 2 })).frames), { k: 8 });
      const nearest = FILLS.map((rgb) => Math.min(...clusters.map((c) => colorDistance(c.hex, rgbToHex(rgb)))));
      out.push(check("reference.palette", this.name, "a cluster within 0.03 of every fill", nearest.map((d) => Math.round(d * 1000) / 1000), nearest.every((d) => d <= 0.03)));
      return out;
    }
  })),
  glideClip("glide-23", sineEase, "a 23-frame symmetric glide of half a frame on a soft painted scene"),
  glideClip("glide-23-early", earlyEase, "a 23-frame glide of half a frame whose speed peaks early"),
  {
    name: "shake-7",
    about: `a ${KICK.frames}-frame kick flipping every frame (${KICK.amplitude} px, ${KICK.roll}° of roll) on a soft painted scene`,
    make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 60, frame: (n) => pathFrame(paintedScene(1), n, kickAt(n)) }),
    async measure(file) {
      const { glides, kicks } = await measureCameraPath(file);
      return [
        check("motion.kicks", this.name, `one kick of ${KICK.frames} ± 1 frames at 1.0 s, no glide`, kicks, kicks.length === 1 && !glides.length && within(kicks[0].frames, KICK.frames, 1)),
        check("motion.kick_roll", this.name, `roll ${KICK.roll} ± 0.3°`, kicks[0]?.roll ?? null, within(kicks[0]?.roll, KICK.roll, 0.3))
      ];
    }
  },
  {
    name: "float",
    about: `a hand-held float of ${FLOAT.amplitude} px over ${FLOAT.period} s (the world camera's wave) on a soft painted scene, 4 s`,
    make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 120, frame: (n) => pathFrame(paintedScene(1), n, floatAt(n)) }),
    async measure(file) {
      const path = await measureCameraPath(file);
      // The drawn float's rms speed over the windows the measure reads (frames 15–119).
      let sum = 0, count = 0;
      for (let n = 15; n < 120; n += 1) { const a = floatAt(n - 15), b = floatAt(n); sum += ((b.x - a.x) ** 2 + (b.y - a.y) ** 2) / 225; count += 1; }
      const truth = Math.sqrt(sum / count);
      return [check("motion.float", this.name, `rms ${truth.toFixed(3)} px a frame ± 20%, no glide or kick`, path.float, within(path.float.px_a_frame, truth, truth * 0.2) && !path.glides.length && !path.kicks.length)];
    }
  },
  {
    name: "breathe",
    about: "a held soft painted scene with an outlined figure breathing (3% over 2 s) under grain (±3 levels), 2.5 s",
    make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 75, frame: (n) => pathFrame(paintedScene(1), n, { blob: 360 * (1 + 0.03 * Math.sin(2 * Math.PI * n / 60)), grain: 3 }) }),
    async measure(file) {
      const path = await measureCameraPath(file);
      return [check("acting.idle", this.name, "idle in ≥ 80% of held windows, camera held", { idle: path.idle, float: path.float }, path.idle.share >= 0.8 && path.float.px_a_frame <= 0.03 && !path.glides.length)];
    }
  },
  {
    name: "shot-types",
    about: "seven 1 s shots on flat grounds: a figure 0.2, 0.5 and 0.9 of the height (breathing), a two-line title, an app screen, the 0.5 figure frozen, and a title last",
    make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: SHOT_PLAN.length * FPS, frame: (n) => shotFrame(SHOT_PLAN[Math.floor(n / FPS)], n) }),
    async measure(file) {
      const shots = await measureShotTypes(file, { cuts: SHOT_PLAN.slice(1).map((_, i) => i + 1), duration: SHOT_PLAN.length, width: SMALL[0], height: SMALL[1] });
      return SHOT_PLAN.map(([type], i) => check(`motion.shot_type.${type}`, this.name, `shot ${i + 1} is ${type}`, { type: shots[i]?.type ?? null, features: shots[i]?.features ?? null }, shots[i]?.type === type));
    }
  },
  constructionClip("drawn", "flat fills with 5 px ink lines", () => inkFrame(SMALL[0], SMALL[1], 5)),
  constructionClip("footage", "a soft painted scene under heavy grain (±10 levels), new every frame", (n) => pathFrame(paintedScene(2), n, { grain: 10 })),
  constructionClip("screen", "a light app screen: a dark bar and rows of text", () => screenFrame()),
  {
    name: "captions",
    about: "5 px ink drawing under changing stand-in captions at 75% height, 12 s at 10 fps (540 × 960), and the same drawing without them",
    async make(file) {
      const frame = inkFrame(540, 960, 5);
      await writeClip(file.replace(/\.mp4$/, "-bare.mp4"), { width: 540, height: 960, frames: 10, fps: 10, frame: () => frame });
      return writeClip(file, { width: 540, height: 960, frames: 120, fps: 10, frame: (n) => drawCaption(Buffer.from(frame), 540, 960, Math.floor(n / 4) + 1) });
    },
    async measure(file) {
      const captions = detectCaptions((await sampleFrames(file, { width: 480 })).frames);
      // Text read as drawing shows as corners (roundness falls) and as lines.
      const read = async (source, opts) => { const { traits } = drawingTraits(await measureDrawing(source, opts)); return { weight: traits.outline?.weight ?? null, roundness: traits.shape?.roundness ?? null }; };
      const bare = await read(file.replace(/\.mp4$/, "-bare.mp4"), { captions: null, count: 4 });
      const masked = await read(file, {});
      const unmasked = await read(file, { captions: null });
      return [
        check("reference.captions", this.name, "bottom, centre at 0.75 ± 0.03", { position: captions.position, y: captions.y }, captions.position === "bottom" && within(captions.y, 0.75, 0.03)),
        check("drawing.caption_mask", this.name, `with captions, outline weight within 0.5 px and roundness within 0.03 of the bare drawing's (${bare.weight} px, ${bare.roundness})`, { masked, unmasked }, within(masked.weight, bare.weight, 0.5) && within(masked.roundness, bare.roundness, 0.03))
      ];
    }
  },
  // The look layer (src/learn/look.js): the known answer is each measure on the drawn pixels, and a known grade.
  {
    name: "look-chart",
    about: "a smooth colour field (red across, green down, blue in diagonal bands) and the same field through a known grade (S-curve, lifted red blacks, cooler blue), 0.5 s each",
    async make(file) {
      await writeClip(file.replace(/\.mp4$/, "-graded.mp4"), { width: SMALL[0], height: SMALL[1], frames: 15, frame: () => lookChart(knownGrade) });
      return writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 15, frame: () => lookChart() });
    },
    async measure(file) {
      const learn = (source, options = {}) => learnLook({ dir: path.dirname(source), videos: [{ id: "chart", path: path.basename(source) }] }, { count: 2, captions: false, ...options });
      const base = await learn(file);
      const graded = await learn(file.replace(/\.mp4$/, "-graded.mp4"), { base });
      const known = frameLook({ width: SMALL[0], height: SMALL[1], data: lookChart() }).scalars;
      const near = (key, tolerance) => within(base.ranges[key]?.p50, known[key], tolerance);
      const values = ["value_p1", "value_p5", "value_p25", "value_p50", "value_p75", "value_p95", "value_p99"];
      const fitted = Object.values(graded.classes).find((entry) => entry.grade)?.grade ?? null;
      // Error on a 6 × 6 × 6 grid of colours: the largest channel miss, in levels.
      const errors = fitted ? GRID_COLOURS.map((rgb) => { const out = sampleCube(gradeCube(fitted, 33), rgb.map((v) => v / 255)); return Math.max(...knownGrade(rgb).map((v, c) => Math.abs(out[c] * 255 - v))); }).sort((a, b) => a - b) : [];
      const mean = errors.length ? errors.reduce((a, b) => a + b, 0) / errors.length : null, p95 = errors.length ? errors[Math.floor(errors.length * 0.95)] : null;
      return [
        check("look.value", this.name, "non-ink Y' p1–p99 within 2 levels of the drawn field's", values.map((key) => base.ranges[key]?.p50 ?? null), values.every((key) => near(key, 2 / 255))),
        check("look.colour", this.name, "saturation p50/p90 within 0.02, colourfulness within 3%", { saturation_p50: base.ranges.saturation_p50?.p50, saturation_p90: base.ranges.saturation_p90?.p50, colourfulness: base.ranges.colourfulness?.p50 }, near("saturation_p50", 0.02) && near("saturation_p90", 0.02) && near("colourfulness", known.colourfulness * 0.03)),
        check("look.grade", this.name, "the fitted cube recovers the known grade: mean error ≤ 4 levels, 95th percentile ≤ 8", { mean: round1(mean), p95: round1(p95) }, mean <= 4 && p95 <= 8)
      ];
    }
  },
  {
    name: "look-hues",
    about: "twelve hues 30° apart, each as a bright and a dark flat patch, 0.5 s",
    make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 15, frame: () => hueChart() }),
    async measure(file) {
      const section = await learnLook({ dir: path.dirname(file), videos: [{ id: "hues", path: path.basename(file) }] }, { count: 2, captions: false });
      const hues = Object.values(section.classes)[0].hues;
      // The lit colour of each bin is its bright patch.
      const gaps = HUE_PATCHES.map(([bright], i) => (hues[i].lit ? channelGap(bright, hues[i].lit) : null));
      return [check("look.hues", this.name, "each 30° bin's lit colour within 8 levels of its bright patch", gaps, gaps.every((gap) => gap !== null && gap <= 8))];
    }
  },
  {
    name: "look-key",
    about: "ink-outlined shaded balls lit from 150° (upper left) on a flat ground under a known vignette, 0.5 s",
    make: (file) => writeClip(file, { width: SMALL[0], height: SMALL[1], frames: 15, frame: () => keyScene() }),
    async measure(file) {
      const section = await learnLook({ dir: path.dirname(file), videos: [{ id: "key", path: path.basename(file) }] }, { count: 2, captions: false });
      const known = frameLook({ width: SMALL[0], height: SMALL[1], data: keyScene() }).scalars;
      const key = Object.values(section.classes)[0].key;
      const gap = Math.abs(((key.angle - KEY_ANGLE + 540) % 360) - 180);
      return [
        check("look.key_direction", this.name, `key light at ${KEY_ANGLE}° ± 20, strength ≥ 0.3`, key, gap <= 20 && key.strength >= 0.3),
        check("look.vignette", this.name, `corner over centre ${round1(known.vignette * 100) / 100} ± 0.03`, section.ranges.vignette?.p50 ?? null, within(section.ranges.vignette?.p50, known.vignette, 0.03)),
        check("look.ink", this.name, `ink fraction ${round1(known.ink_fraction * 1000) / 1000} ± 0.004`, section.ranges.ink_fraction?.p50 ?? null, within(section.ranges.ink_fraction?.p50, known.ink_fraction, 0.004))
      ];
    }
  }
]);

// A held picture: no float, no glide or kick, nothing idling.
function pathHeld(clip, path, idle) {
  return [
    check("motion.float", clip, "float ≤ 0.03 px a frame", path.float, path.float.px_a_frame !== null && path.float.px_a_frame <= 0.03),
    check("motion.glides", clip, "no glide", path.glides, !path.glides.length),
    check("motion.kicks", clip, "no kick", path.kicks, !path.kicks.length),
    // The idle reading is the worst of ~3000 cells, so encoder and decoder builds move moving grain between 3 and 5 of 45 windows; 20% stays far under the learner's 50% vote and breathe's 80%.
    check(idle, clip, "idle in ≤ 20% of held windows", path.idle, path.idle.share !== null && path.idle.share <= 0.2)
  ];
}

// The look-chart: a smooth field whose channels cover 0–255 evenly (so the grade's knots spread), and a grid to score the fit on.
const GRID_COLOURS = Object.freeze(Array.from({ length: 216 }, (_, i) => [i % 6, Math.floor(i / 6) % 6, Math.floor(i / 36)].map((v) => v * 51)));
const triangle = (t) => 1 - Math.abs(2 * (t - Math.floor(t)) - 1);
function lookChart(grade = (rgb) => rgb) {
  const [width, height] = SMALL, data = Buffer.alloc(width * height * 3);
  for (let y = 0, o = 0; y < height; y += 1) for (let x = 0; x < width; x += 1, o += 3) {
    const rgb = grade([255 * x / (width - 1), 255 * y / (height - 1), 255 * triangle((x + y) / 240)]);
    data[o] = clamp(rgb[0]); data[o + 1] = clamp(rgb[1]); data[o + 2] = clamp(rgb[2]);
  }
  return data;
}
// The known grade: an S-curve on every channel, blacks lifted on red, blue pulled down. Separable and monotone.
function knownGrade(rgb) {
  const s = (v) => { const x = v / 255; return x - 0.08 * Math.sin(2 * Math.PI * x); };
  return [255 * (0.05 + 0.95 * s(rgb[0])), 255 * s(rgb[1]), 255 * 0.92 * s(rgb[2])];
}
// Twelve hues (HSV s 0.8) as [bright (v 0.95), dark (v 0.5)] patches, one row each, bright on the left.
const HUE_PATCHES = Object.freeze(Array.from({ length: 12 }, (_, i) => [0.95, 0.5].map((v) => hsv(i * 30 + 15, 0.8, v))));
function hsv(h, s, v) {
  const f = (n) => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); };
  return [f(5), f(3), f(1)];
}
function hueChart() {
  const [width, height] = SMALL, data = Buffer.alloc(width * height * 3), row = height / 12;
  for (let y = 0, o = 0; y < height; y += 1) for (let x = 0; x < width; x += 1, o += 3) data.set(HUE_PATCHES[Math.min(11, Math.floor(y / row))][x < width / 2 ? 0 : 1], o);
  return data;
}
const channelGap = (rgb, hex) => Math.max(...[1, 3, 5].map((at, c) => Math.abs(parseInt(hex.slice(at, at + 2), 16) - rgb[c])));
const round1 = (value) => (Number.isFinite(value) ? Math.round(value * 10) / 10 : null);

// The look-key scene: a 3 × 4 grid of Lambert balls (light at KEY_ANGLE, 45° up from the screen), 4 px ink rims, on flat grey; a radial vignette.
const KEY_ANGLE = 150;
function keyScene() {
  const [width, height] = SMALL, data = Buffer.alloc(width * height * 3);
  const a = KEY_ANGLE * Math.PI / 180, light = [Math.cos(a) * Math.SQRT1_2, -Math.sin(a) * Math.SQRT1_2, Math.SQRT1_2];
  const R = 50;
  for (let y = 0, o = 0; y < height; y += 1) for (let x = 0; x < width; x += 1, o += 3) {
    const cx = (Math.floor(x / 120) + 0.5) * 120, cy = (Math.floor(y / 160) + 0.5) * 160;
    const dx = (x + 0.5 - cx) / R, dy = (y + 0.5 - cy) / R, d = Math.hypot(dx, dy);
    let v = 150;
    if (d < 1) { const n = [dx, dy, Math.sqrt(1 - d * d)]; v = 40 + 200 * Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]); }
    const rim = Math.max(0, Math.min(1, 2.5 - Math.abs(d - 1) * R));
    const r = Math.hypot((x - width / 2) / (width / 2), (y - height / 2) / (height / 2)) / Math.SQRT2;
    const value = (v * (1 - rim) + 24 * rim) * (1 - 0.3 * r * r);
    data[o] = clamp(value); data[o + 1] = clamp(value * 0.97); data[o + 2] = clamp(value * 0.92);
  }
  return data;
}

const PATCHES = Object.freeze([[200, 40, 40], [30, 160, 90], [240, 220, 180], [20, 20, 30], [128, 128, 128], [60, 90, 200], [250, 250, 250], [235, 16, 16]]);

function oklabL([r, g, b]) {
  const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lr = lin(r), lg = lin(g), lb = lin(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb), m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb), s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
}

function runRaw(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    const chunks = [];
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`ffmpeg exited with ${code}`))));
  });
}

// ---------------------------------------------------------------------------
// The run

/**
 * Make every clip (or `clips`, names), run its measures and mark each measure
 * pass or unreliable. → {schema, measures: [{measure, status, checks, misses}], clips}
 */
export async function calibrateMeasures({ clips = null, work = null, log = () => {} } = {}) {
  const dir = work ?? await mkdtemp(path.join(os.tmpdir(), "launchclip-calibrate-"));
  await mkdir(dir, { recursive: true });
  const chosen = CALIBRATION_CLIPS.filter((clip) => !clips || clips.includes(clip.name));
  const checks = [];
  try {
    for (const clip of chosen) {
      log(`calibrate: ${clip.name} (${clip.about})`);
      const file = path.join(dir, `${clip.name}.mp4`);
      await clip.make(file);
      checks.push(...await clip.measure(file));
    }
  } finally {
    if (!work) await rm(dir, { recursive: true, force: true });
  }
  const names = [...new Set(checks.map((entry) => entry.measure))];
  const measures = names.map((measure) => {
    const own = checks.filter((entry) => entry.measure === measure);
    const misses = own.filter((entry) => !entry.pass).map(({ clip, expected, measured }) => ({ clip, expected, measured }));
    return { measure, status: misses.length ? "unreliable" : "pass", checks: own, ...(misses.length ? { misses } : {}) };
  });
  if (!clips) for (const measure of UNCALIBRATED) measures.push({ measure, status: "unreliable", checks: [], misses: [{ reason: "no calibration clip yet" }] });
  return { schema: CALIBRATION_SCHEMA, measures, clips: chosen.map(({ name, about }) => ({ name, about })) };
}

/** launchclip style calibrate [--out style-calibration.json] [--work <dir>] */
export async function calibrateCommand(flags = {}, { cwd = process.cwd() } = {}) {
  const out = path.resolve(cwd, flags.out && flags.out !== true ? String(flags.out) : "style-calibration.json");
  const work = flags.work && flags.work !== true ? path.resolve(cwd, String(flags.work)) : null;
  const report = await calibrateMeasures({ work, log: (line) => process.stderr.write(`${line}\n`) });
  await writeFile(out, `${JSON.stringify(report, null, 2)}\n`);
  const unreliable = report.measures.filter((entry) => entry.status === "unreliable").map((entry) => entry.measure);
  return { stage: "style", action: "calibrate", status: unreliable.length ? "unreliable" : "pass", out, passed: report.measures.filter((entry) => entry.status === "pass").map((entry) => entry.measure), unreliable };
}
