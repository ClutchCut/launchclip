// Screen + camera (kit/layouts/screen-camera.json): the person's screen
// recording in a rounded window on a soft gradient, their camera in a round
// bubble in the bottom-right corner the whole way through, and the picture
// zooming into where the screen is busy (a click, typing, a cursor resting on
// something), then back out. The bubble stays put while the screen zooms.
//
// The look is composed once with FFmpeg into the video's footage base
// (assets/recording.mp4), so both renderers, the live player and the stills
// show the same picture with nothing to keep in parity; captions, chapters
// and any graphics are the story's, on top, as for any footage-led video.
//
//   screenCameraGeometry(canvas, screen)   → {canvas, window, bubble, ring, margin}
//   activitySamples(frames, {...})         → [{t, share, box}] what changed, frame to frame
//   autoZooms(samples, {duration})         → [{at, until, box}] where to zoom (shares of the screen)
//   zoomFilter(targets, canvas)            → the zoompan expressions
//   bestLag(a, b, maxLag)                  → the lag that lines two envelopes up
//   composeScreenCamera({screen, camera, offset, out, ...}) → {file, zooms, geometry, offset, duration}
//   audioOffset(screen, camera)            → {offset, confidence}: where in the screen recording the camera starts
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rename, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { probeMedia } from "./media_trim.js";
import { PACKAGE_ROOT } from "./runtime_paths.js";
import { shownSize } from "./shoot/framing.js";

const run = promisify(execFile);

export const SCREEN_CAMERA = Object.freeze({
  fps: 30,
  // Shares of the canvas's shorter side.
  margin: 0.05, radius: 0.022,
  // The bubble's diameter: a share of the height on a wide canvas, of the width on a tall one.
  bubble: Object.freeze({ landscape: 0.27, portrait: 0.42 }),
  ring: 6,
  shadow: Object.freeze({ blur: 26, offset: 16, alpha: 0.3 }),
  background: Object.freeze(["#ebe7ff", "#cfe7ff"]),
  // A zoom fills `fill` of the frame with what it shows, between min and max; it moves in `move` s (slow, fast, slow) and holds at least `hold` s.
  zoom: Object.freeze({ min: 1.25, max: 1.8, fill: 0.7, move: 0.7, hold: 1.2, gap: 1, lead: 0.25, tail: 0.8 }),
  // Activity: the screen at 5 fps, 160×90 grey; a pixel changed by more than `threshold` counts.
  // Less than minShare of the frame is noise; more than maxShare is a scroll or a new page (zoom out).
  activity: Object.freeze({ fps: 5, width: 160, height: 90, threshold: 18, minShare: 0.0002, maxShare: 0.2, window: 1.5, focus: 0.22, rest: 2 }),
  canvas: Object.freeze({ "16:9": Object.freeze({ width: 1920, height: 1080 }), "9:16": Object.freeze({ width: 1080, height: 1920 }) })
});
const S = SCREEN_CAMERA;
const even = (value) => Math.max(2, Math.round(value / 2) * 2);
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const r3 = (value) => Math.round(value * 1000) / 1000;

/**
 * Where everything sits on the canvas. screen: the recording's {width, height}.
 * → {canvas, window: {x, y, width, height, radius}, bubble: {x, y, size} | null, ring, margin}
 */
export function screenCameraGeometry(canvas, screen, { camera = true } = {}) {
  const W = canvas.width, H = canvas.height, portrait = H > W;
  const short = Math.min(W, H), margin = Math.round(S.margin * short);
  const aspect = screen.width / screen.height;
  let width = W - 2 * margin, height = width / aspect;
  // A tall canvas keeps the lower part for the bubble and the captions.
  const room = portrait ? H * 0.55 : H - 2 * margin;
  if (height > room) { height = room; width = height * aspect; }
  width = even(width); height = even(height);
  const window = { x: Math.round((W - width) / 2), y: portrait ? Math.round(H * 0.1) : Math.round((H - height) / 2), width, height, radius: Math.round(S.radius * short) };
  let bubble = null;
  if (camera) {
    const size = even(portrait ? W * S.bubble.portrait : H * S.bubble.landscape);
    // Wide: the bottom-right corner, over the window's corner. Tall: centred under the window.
    bubble = portrait ? { x: Math.round((W - size) / 2), y: Math.round(window.y + height + 2 * margin), size } : { x: W - margin - size, y: H - margin - size, size };
  }
  return { canvas: { width: W, height: H }, window, bubble, ring: S.ring, margin };
}

/**
 * What changed from one frame to the next. frames: grey frames (Uint8Array, width × height) at `fps`.
 * → [{t, share (of the frame that changed), box ({x, y, width, height} shares) | null}], one per frame after the first.
 */
export function activitySamples(frames, { width = S.activity.width, height = S.activity.height, fps = S.activity.fps, threshold = S.activity.threshold } = {}) {
  const out = [];
  for (let f = 1; f < frames.length; f += 1) {
    const a = frames[f - 1], b = frames[f];
    let count = 0, x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (Math.abs(a[i] - b[i]) <= threshold) continue;
      count += 1;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    out.push({ t: r3(f / fps), share: count / (width * height), box: count ? { x: x0 / width, y: y0 / height, width: (x1 - x0 + 1) / width, height: (y1 - y0 + 1) / height } : null });
  }
  return out;
}

const union = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
};
const area = (box) => (box ? box.width * box.height : 0);
const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const median = (values) => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];
// The boxes where most of the change is, without the cursor's trip there: boxes far from the middle of the others are left out.
function focusBox(boxes) {
  if (!boxes.length) return null;
  const mid = { x: median(boxes.map((box) => centre(box).x)), y: median(boxes.map((box) => centre(box).y)) };
  return boxes.filter((box) => Math.hypot(centre(box).x - mid.x, centre(box).y - mid.y) < 0.2).reduce(union, null);
}

/**
 * Where to zoom, from what changed on the screen: a stretch where the changes
 * stay in one small part of the screen (typing, a click, a menu, the cursor
 * resting on something) is a zoom on that part; a scroll or a new page
 * (most of the screen changing) or a quiet spell ends it.
 * → [{at, until, box}] (seconds; box in shares of the screen), in order, never closer than zoom.gap.
 */
export function autoZooms(samples, { duration = Infinity, fps = S.activity.fps } = {}) {
  const A = S.activity, Z = S.zoom;
  const span = Math.max(2, Math.round(A.window * fps)), rest = Math.round(A.rest * fps);
  const active = (sample) => sample.share >= A.minShare;
  // A new page or a scroll: much of the screen changes, or changes spread over most of it.
  const global = (sample) => sample.share > A.maxShare || (sample.share > 0.01 && area(sample.box) > 0.25);
  const zooms = [];
  let i = 0, free = 0;
  while (i + span <= samples.length) {
    const win = samples.slice(i, i + span);
    const box = focusBox(win.filter(active).map((sample) => sample.box));
    const focused = box && !win.some(global) && win.filter(active).length >= span / 3 && area(box) <= A.focus * A.focus * 2;
    if (!focused || samples[i].t < free) { i += 1; continue; }
    // Follow the stretch while the changes stay near the box.
    let held = box, last = i + span - 1, j = i + span;
    for (; j < samples.length; j += 1) {
      const sample = samples[j];
      if (global(sample)) break;
      if (active(sample)) {
        const grown = union(held, sample.box);
        if (area(grown) > A.focus * A.focus * 2.5) break;
        held = grown; last = j;
      } else if (j - last > rest) break;
    }
    const at = Math.max(0, win.find(active).t - Z.lead), until = Math.min(duration - Z.move, samples[last].t + Z.tail);
    if (until - at >= Z.move + Z.hold) {
      zooms.push({ at: r3(at), until: r3(until), box: pad(held) });
      free = until + Z.move + Z.gap;
    }
    i = Math.max(i + 1, j);
  }
  return zooms;
}

// A little room round what is zoomed into.
const pad = (box, by = 0.04) => {
  const x = clamp(box.x - by, 0, 1), y = clamp(box.y - by, 0, 1);
  return { x: r3(x), y: r3(y), width: r3(Math.min(1, box.x + box.width + by) - x), height: r3(Math.min(1, box.y + box.height + by) - y) };
};

/**
 * Zooms (boxes as shares of the screen) → canvas targets {at, until, scale, x, y}:
 * the scale that makes the box fill zoom.fill of the frame (within min–max), and the canvas point to centre, kept so the view never leaves the canvas.
 */
export function zoomTargets(zooms, geometry) {
  const { canvas: { width: W, height: H }, window: win } = geometry;
  return zooms.map((zoom) => {
    const box = { x: win.x + zoom.box.x * win.width, y: win.y + zoom.box.y * win.height, width: zoom.box.width * win.width, height: zoom.box.height * win.height };
    const scale = clamp(zoom.scale ?? Math.min(W / box.width, H / box.height) * S.zoom.fill, S.zoom.min, S.zoom.max);
    const hw = W / (2 * scale), hh = H / (2 * scale);
    return { at: zoom.at, until: zoom.until, scale: r3(scale), x: r3(clamp(box.x + box.width / 2, hw, W - hw)), y: r3(clamp(box.y + box.height / 2, hh, H - hh)) };
  });
}

/**
 * The zoompan expressions for targets on a canvas (k: the canvas is drawn k times larger, and zoompan scales it back).
 * Each zoom adds a term that eases in at `at` and out at `until` (smoothstep: slow, fast, slow, no overshoot); the scale moves in log space.
 * → {z, x, y}
 */
export function zoomFilter(targets, canvas, { move = S.zoom.move, k = 1 } = {}) {
  const ease = (at) => { const c = `clip((it-${r3(at)})/${move},0,1)`; return `(${c})*(${c})*(3-2*(${c}))`; };
  const on = (target) => `(${ease(target.at)}-${ease(target.until)})`;
  const W = canvas.width * k, H = canvas.height * k;
  if (!targets.length) return { z: "1", x: "0", y: "0" };
  const z = `exp(${targets.map((target) => `${r3(Math.log(target.scale))}*${on(target)}`).join("+")})`;
  const x = `${W / 2}${targets.map((target) => `+${r3(target.x * k - W / 2)}*${on(target)}`).join("")}-iw/zoom/2`;
  const y = `${H / 2}${targets.map((target) => `+${r3(target.y * k - H / 2)}*${on(target)}`).join("")}-ih/zoom/2`;
  return { z, x, y };
}

/**
 * The lag (in samples) that best lines `b` up with `a`: b[t] ≈ a[t + lag]. Normalised cross-correlation over ±maxLag.
 * → {lag, score (−1…1)}
 */
export function bestLag(a, b, maxLag) {
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / (list.length || 1);
  const ma = mean(a), mb = mean(b);
  let best = { lag: 0, score: -Infinity };
  for (let lag = -maxLag; lag <= maxLag; lag += 1) {
    let sum = 0, na = 0, nb = 0;
    for (let t = Math.max(0, -lag); t < b.length && t + lag < a.length; t += 1) {
      const da = a[t + lag] - ma, db = b[t] - mb;
      sum += da * db; na += da * da; nb += db * db;
    }
    const score = na && nb ? sum / Math.sqrt(na * nb) : 0;
    if (score > best.score) best = { lag, score };
  }
  return best;
}

// The loudness of the first `seconds` of a file's sound, every 10 ms.
async function envelope(file, seconds, exec) {
  const { stdout } = await exec("ffmpeg", ["-v", "error", "-t", String(seconds), "-i", file, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 });
  const samples = new Int16Array(stdout.buffer, stdout.byteOffset, Math.floor(stdout.length / 2));
  const out = [];
  for (let i = 0; i + 80 <= samples.length; i += 80) {
    let sum = 0;
    for (let k = i; k < i + 80; k += 1) sum += samples[k] * samples[k];
    out.push(Math.sqrt(sum / 80));
  }
  return out;
}

/**
 * Where in the screen recording the camera recording starts (seconds; negative when the camera started first), from the sound both picked up.
 * → {offset, confidence}. A confidence under 0.3 means the two do not share sound: start them together instead.
 */
export async function audioOffset(screen, camera, { seconds = 90, maxLag = 10, exec = run } = {}) {
  const [a, b] = await Promise.all([envelope(screen, seconds, exec), envelope(camera, seconds, exec)]);
  const { lag, score } = bestLag(a, b, maxLag * 100);
  return { offset: lag / 100, confidence: Math.round(score * 100) / 100 };
}

/** The screen's changes, read from the file (5 fps, 160×90 grey). */
export async function screenActivity(file, { exec = run } = {}) {
  const A = S.activity;
  const { stdout } = await exec("ffmpeg", ["-v", "error", "-i", file, "-an", "-vf", `fps=${A.fps},scale=${A.width}:${A.height},format=gray`, "-f", "rawvideo", "-"], { encoding: "buffer", maxBuffer: 1024 * 1024 * 1024 });
  const size = A.width * A.height, frames = [];
  for (let at = 0; at + size <= stdout.length; at += size) frames.push(stdout.subarray(at, at + size));
  return activitySamples(frames);
}

const hex = (colour) => `0x${String(colour).replace(/^#/, "")}`;
// A rounded rectangle (or a circle) as a grey mask, soft by one pixel at the edge.
const roundMask = (w, h, r, x = 0, y = 0) => `geq=lum='255*clip(${r}+0.5-hypot(max(abs(X-${x + w / 2})-${w / 2 - r},0),max(abs(Y-${y + h / 2})-${h / 2 - r},0)),0,1)'`;

/**
 * Compose the look into one video.
 * options: screen (file), camera (file | null: a recording with the camera already in it is framed alone),
 *   offset (s into the screen recording where the camera starts; default 0, "audio" to find it from the sound),
 *   out, aspect ("16:9" | "9:16"), zooms ("auto" | "none" | [{at, until, box (shares of the screen), scale?}]),
 *   focus ({x, y} shares of the camera frame to centre the bubble on; default: the head, from adapters.head, else the upper middle),
 *   background ([from, to] colours), loop + duration (a stand-in: both looped to `duration` s), draft (quicker, smaller file).
 * adapters: {exec, probe, head(file) → {x, y} | null}
 * → {file, duration, offset, zooms (canvas targets), geometry}
 */
export async function composeScreenCamera(options, adapters = {}) {
  const exec = adapters.exec ?? run, probe = adapters.probe ?? probeMedia;
  const { screen, camera = null, out, aspect = "16:9", zooms = "auto", background = S.background, loop = false, draft = false } = options;
  const canvas = S.canvas[aspect];
  if (!canvas) throw new Error(`aspect must be ${Object.keys(S.canvas).join(" or ")}`);
  const screenProbe = await probe(screen);
  const size = shownSize(screenProbe);
  if (!size) throw new Error(`${screen} has no video`);
  const duration = Number(options.duration ?? screenProbe.format?.duration);
  if (!(duration > 0)) throw new Error(`${screen}: its length could not be read`);
  const screenSound = (screenProbe.streams ?? []).some((stream) => stream.codec_type === "audio");
  const cameraProbe = camera ? await probe(camera) : null;
  const cameraSize = camera ? shownSize(cameraProbe) : null;
  if (camera && !cameraSize) throw new Error(`${camera} has no video`);
  const cameraSound = (cameraProbe?.streams ?? []).some((stream) => stream.codec_type === "audio");
  let offset = Number(options.offset ?? 0);
  if (options.offset === "audio") {
    if (!screenSound || !cameraSound) throw new Error("finding the offset from the sound needs sound in both recordings; give --offset in seconds instead");
    const found = await (adapters.audioOffset ?? audioOffset)(screen, camera, { exec });
    if (found.confidence < 0.3) throw new Error(`the two recordings do not share enough sound to line them up (confidence ${found.confidence}); give --offset in seconds`);
    offset = found.offset;
  }
  if (!Number.isFinite(offset)) throw new Error("offset must be a number of seconds, or audio");
  // Do, then say: a silent screen recording with the voice recorded over its playback. A voice that runs past the
  // screen holds the screen's last frame to the voice's end. shortcut: only holds the end; a pause mid-screen is not stretched.
  const voiceEnd = !screenSound && cameraSound && !loop && options.duration === undefined ? offset + (Number(cameraProbe?.format?.duration) || 0) : 0;
  const length = Math.max(duration, voiceEnd), hold = r3(length - duration);

  const geometry = screenCameraGeometry(canvas, size, { camera: Boolean(camera) });
  let picked = Array.isArray(zooms) ? zooms : zooms === "none" ? [] : autoZooms(await (adapters.activity ?? screenActivity)(screen, { exec }), { duration: Number(screenProbe.format?.duration) || duration });
  // A looped stand-in repeats its zooms with each pass of the clip.
  const period = Number(screenProbe.format?.duration);
  if (loop && !Array.isArray(zooms) && period > 0) picked = Array.from({ length: Math.ceil(duration / period) }, (_, n) => picked.map((zoom) => ({ ...zoom, at: r3(zoom.at + n * period), until: r3(zoom.until + n * period) }))).flat().filter((zoom) => zoom.until <= duration - S.zoom.move);
  const targets = zoomTargets(picked, geometry);
  // Drawn larger than the canvas when the recording has the pixels, so a zoom stays sharp.
  const k = draft ? 1 : clamp(Math.floor((size.width / geometry.window.width) * 4) / 4, 1, 2);
  const W = even(canvas.width * k), H = even(canvas.height * k), win = geometry.window;
  const kw = { x: Math.round(win.x * k), y: Math.round(win.y * k), width: even(win.width * k), height: even(win.height * k), radius: Math.round(win.radius * k) };
  const sh = S.shadow;

  const work = await mkdtemp(path.join(os.tmpdir(), "launchclip-screen-camera-"));
  const partial = `${out}.part.mp4`;
  try {
    // The still parts, drawn once: the gradient with the window's shadow, the window's mask, and the bubble's ring and mask.
    const bg = path.join(work, "background.png"), mask = path.join(work, "window.png");
    await exec("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `gradients=s=${W}x${H}:c0=${hex(background[0])}:c1=${hex(background[1])}:x0=0:y0=0:x1=${W}:y1=${H}:nb_colors=2:speed=0.00001`,
      "-f", "lavfi", "-i", `color=black:s=${W}x${H}`,
      "-filter_complex", `[1:v]format=gray,${roundMask(kw.width, kw.height, kw.radius, kw.x, kw.y + Math.round(sh.offset * k))},gblur=sigma=${sh.blur * k},lut=y=val*${sh.alpha}[m];[1:v]format=rgba[k];[k][m]alphamerge[s];[0:v][s]overlay=format=auto`,
      "-frames:v", "1", bg], { maxBuffer: 1 << 24 });
    await exec("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=black:s=${kw.width}x${kw.height}`, "-vf", `format=gray,${roundMask(kw.width, kw.height, kw.radius)}`, "-frames:v", "1", mask], { maxBuffer: 1 << 24 });
    const inputs = [...(loop ? ["-stream_loop", "-1"] : []), "-i", screen, "-loop", "1", "-i", bg, "-loop", "1", "-i", mask];
    const graph = [
      `[0:v]${hold > 0 ? `tpad=stop_mode=clone:stop_duration=${hold},` : ""}fps=${S.fps},scale=${kw.width}:${kw.height},setsar=1,format=yuva420p[sv]`, `[2:v]format=gray[sm]`, `[sv][sm]alphamerge[sw]`,
      `[1:v]format=yuv420p,fps=${S.fps}[bg]`, `[bg][sw]overlay=${kw.x}:${kw.y}:eof_action=endall:format=auto[base]`
    ];
    const zoom = zoomFilter(targets, canvas, { k });
    graph.push(`[base]zoompan=z='${zoom.z}':x='${zoom.x}':y='${zoom.y}':d=1:s=${canvas.width}x${canvas.height}:fps=${S.fps}[zoomed]`);
    let last = "zoomed";
    if (camera) {
      const b = geometry.bubble, ring = geometry.ring, outer = b.size + 2 * ring;
      const bubbleMask = path.join(work, "bubble.png"), ringFile = path.join(work, "ring.png");
      await exec("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=black:s=${b.size}x${b.size}`, "-vf", `format=gray,${roundMask(b.size, b.size, b.size / 2)}`, "-frames:v", "1", bubbleMask], { maxBuffer: 1 << 24 });
      await exec("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=white:s=${outer}x${outer}`, "-f", "lavfi", "-i", `color=black:s=${outer}x${outer}`, "-filter_complex", `[1:v]format=gray,${roundMask(outer, outer, outer / 2)}[m];[0:v]format=rgba[w];[w][m]alphamerge`, "-frames:v", "1", ringFile], { maxBuffer: 1 << 24 });
      const focus = options.focus ?? await adapters.head?.(camera).catch(() => null) ?? { x: 0.5, y: cameraSize.height > cameraSize.width ? 0.32 : 0.42 };
      // A square round the face: most of a wide frame's height, the whole width of a tall one.
      const side = even(Math.min(cameraSize.width, cameraSize.height) * (cameraSize.width > cameraSize.height ? 0.9 : 1));
      const cx = Math.round(clamp(focus.x * cameraSize.width - side / 2, 0, cameraSize.width - side)), cy = Math.round(clamp(focus.y * cameraSize.height - side / 2, 0, cameraSize.height - side));
      inputs.push(...(loop ? ["-stream_loop", "-1"] : []), "-i", camera, "-loop", "1", "-i", bubbleMask, "-loop", "1", "-i", ringFile);
      const shift = offset >= 0 ? `setpts=PTS-STARTPTS+${r3(offset)}/TB` : `trim=start=${r3(-offset)},setpts=PTS-STARTPTS`;
      graph.push(`[3:v]${shift},fps=${S.fps},crop=${side}:${side}:${cx}:${cy},scale=${b.size}:${b.size},setsar=1,format=yuva420p[cv]`, `[4:v]format=gray[cm]`, `[cv][cm]alphamerge[cb]`,
        `[${last}][5:v]overlay=${b.x - ring}:${b.y - ring}:format=auto[ringed]`, `[ringed][cb]overlay=${b.x}:${b.y}:format=auto,format=yuv420p[v]`);
      last = "v";
    } else graph.push(`[${last}]format=yuv420p[v]`), last = "v";
    // The voice: the screen recording's sound, else the camera's, moved by the same offset.
    let sound = [];
    if (screenSound) sound = ["-map", "0:a:0"];
    else if (cameraSound) {
      graph.push(offset >= 0 ? `[3:a]adelay=${Math.round(offset * 1000)}:all=1[a]` : `[3:a]atrim=start=${r3(-offset)},asetpts=PTS-STARTPTS[a]`);
      sound = ["-map", "[a]"];
    }
    await exec("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", graph.join(";"), "-map", `[${last}]`, ...sound, "-t", String(r3(length)),
      "-c:v", "libx264", "-preset", "veryfast", "-crf", draft ? "26" : "18", "-pix_fmt", "yuv420p", ...(sound.length ? ["-c:a", "aac", "-b:a", "192k"] : []), "-movflags", "+faststart", partial], { maxBuffer: 1 << 24 });
    await rename(partial, out);
  } finally {
    await rm(partial, { force: true });
    await rm(work, { recursive: true, force: true });
  }
  return { file: out, duration: r3(length), offset: r3(offset), zooms: targets, geometry };
}

/**
 * launchclip screen-camera <screen> [--camera f] [--offset s|audio] [--zooms auto|none|file.json] [--aspect 16:9|9:16] [--out f] [--quality draft]
 * A zooms file is [{at, until, box: {x, y, width, height} (shares of the screen), scale?}].
 */
export async function runScreenCamera(screen, flags = {}, adapters = {}) {
  const zooms = flags.zooms === undefined || flags.zooms === "auto" || flags.zooms === "none" ? flags.zooms ?? "auto" : JSON.parse(await readFile(String(flags.zooms), "utf8"));
  if (!["auto", "none"].includes(zooms) && !Array.isArray(zooms)) throw new Error("--zooms is auto, none, or a JSON file holding a list of {at, until, box}");
  const out = path.resolve(String(flags.out ?? path.join(path.dirname(screen), `${path.parse(screen).name}-screen-camera.mp4`)));
  const offset = flags.offset === undefined ? 0 : flags.offset === "audio" ? "audio" : Number(flags.offset);
  return composeScreenCamera({ screen: path.resolve(screen), camera: flags.camera ? path.resolve(String(flags.camera)) : null, offset, out, aspect: flags.aspect ?? "16:9", zooms, draft: flags.quality === "draft" }, { head: adapters.head ?? subjectHead, ...adapters });
}

// The person's head in the camera recording ({x, y}: its centre, shares of the frame), from the local subject probe; null without one.
async function subjectHead(file) {
  const { stdout } = await run(process.execPath, [path.join(PACKAGE_ROOT, "bin", "launchclip.js"), "subject", "probe", file, "--json"], { maxBuffer: 16 * 1024 * 1024 });
  const report = JSON.parse(stdout.slice(stdout.indexOf("{"), stdout.lastIndexOf("}") + 1));
  return report.usable && report.head ? { x: report.head.x, y: report.head.y } : null;
}

/**
 * A scene said to camera inside a Screen + camera video: the camera full frame on the canvas (cropped to fill it,
 * the face kept in), with its sound, so it joins the composed scenes at the same size. → {file, duration}
 */
export async function frameCamera({ camera, out, aspect = "16:9", draft = false }, adapters = {}) {
  const exec = adapters.exec ?? run, canvas = S.canvas[aspect];
  if (!canvas) throw new Error(`aspect must be ${Object.keys(S.canvas).join(" or ")}`);
  const probed = await (adapters.probe ?? probeMedia)(camera);
  if (!shownSize(probed)) throw new Error(`${camera} has no video`);
  const partial = `${out}.part.mp4`;
  try {
    await exec("ffmpeg", ["-v", "error", "-y", "-i", camera, "-map", "0:v:0", "-map", "0:a:0?", "-vf", `scale=${canvas.width}:${canvas.height}:force_original_aspect_ratio=increase,crop=${canvas.width}:${canvas.height},fps=${S.fps},setsar=1,format=yuv420p`,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", draft ? "26" : "18", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", partial], { maxBuffer: 1 << 24 });
    await rename(partial, out);
  } finally { await rm(partial, { force: true }); }
  return { file: out, duration: r3(Number(probed.format?.duration) || 0) };
}
