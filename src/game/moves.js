// How a filmed shot moves, frame by frame. Contact sheets cannot show it: a
// character who jumps to a new pose, a face swapped in one go and a camera
// that rattles all look fine in stills. There are no cuts inside a shot, so
// anything that is suddenly somewhere else got there without moving. A change of
// nearly the whole picture is a cut the shot makes itself, and is left alone.
//
//   leap    much of a still picture is different in the very next frame
//   rattle  the picture goes back and forth, frame after frame
//
//   measureMoves(video)  → what every block of the picture did, per frame
//   findMoves(series)    → [{kind, first, last, share, serious}] (pure)
//   moveFindings(shot, video, {dir}) → findings, each with a strip of pictures
//
// The limits come from ten finished films that one person had judged. Loud
// moments in the films they liked rattle for up to half a second. Something
// small, like a pair of eyes swapped for another, is under these limits: only
// watching finds that.
import { execFile, spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);

/** Pixels across the short side of the picture measured, in blocks of BLOCK, each looked for up to REACH away. */
const SHORT = 120, BLOCK = 10, REACH = 7;
export const MOVES = Object.freeze({
  // Shares are of the blocks in the picture; speeds are % of its short side a frame.
  leap: { share: 0.2, serious: 0.5, cut: 0.85, still: 0.6, far: 3, changed: 9 },
  rattle: { share: 0.15, speed: 1, gap: 3, frames: 8, serious: 20 }
});

/** Where each block of `now` came from in `before`: {speed: [x, y] a block, rest: what moving does not explain, busy: has something in it}. */
export function compareFrames(before, now, { width, height }) {
  const across = width / BLOCK, count = across * (height / BLOCK), scale = 100 / Math.min(width, height);
  const x = new Float32Array(count), y = new Float32Array(count), rest = new Float32Array(count), busy = new Uint8Array(count);
  for (let k = 0; k < count; k += 1) {
    const left = (k % across) * BLOCK, top = Math.floor(k / across) * BLOCK;
    const off = (dx, dy, most) => {
      let sum = 0;
      for (let row = 0; row < BLOCK; row += 1) {
        const a = (top + row) * width + left, b = (top + row + dy) * width + left + dx;
        for (let i = 0; i < BLOCK; i += 1) sum += Math.abs(now[a + i] - before[b + i]);
        if (sum > most) return sum;
      }
      return sum;
    };
    let mean = 0, squares = 0;
    for (let row = 0; row < BLOCK; row += 1) for (let i = 0; i < BLOCK; i += 1) { const v = now[(top + row) * width + left + i]; mean += v; squares += v * v; }
    mean /= BLOCK * BLOCK;
    busy[k] = squares / (BLOCK * BLOCK) - mean * mean > 25 ? 1 : 0;
    let best = off(0, 0, Infinity), dx = 0, dy = 0;
    if (best > 1.2 * BLOCK * BLOCK) for (let v = -REACH; v <= REACH; v += 1) for (let u = -REACH; u <= REACH; u += 1) {
      if (left + u < 0 || left + u + BLOCK > width || top + v < 0 || top + v + BLOCK > height) continue;
      const near = 4 * Math.hypot(u, v), sum = off(u, v, best - near) + near;
      if (sum < best) { best = sum; dx = u; dy = v; }
    }
    x[k] = -dx * scale; y[k] = -dy * scale; rest[k] = best / (BLOCK * BLOCK);
  }
  return { x, y, rest, busy };
}

/** What moved, from one compareFrames a frame (the first frame has none: null). */
export function findMoves(series) {
  const found = [];
  const speed = (at, k) => Math.hypot(at.x[k], at.y[k]);
  const back = new Uint8Array(series.length);
  for (let i = 2; i < series.length; i += 1) {
    const was = series[i - 1], is = series[i];
    let leapt = 0, turned = 0, busy = 0, fresh = 0;
    for (let k = 0; k < is.busy.length; k += 1) {
      busy += is.busy[k];
      if (is.rest[k] > MOVES.leap.changed) fresh += 1;
      const still = speed(was, k) < MOVES.leap.still;
      if (still && ((is.busy[k] && speed(is, k) > MOVES.leap.far) || (is.rest[k] > MOVES.leap.changed && was.rest[k] < 0.35 * is.rest[k]))) leapt += 1;
      if (is.busy[k] && was.x[k] * is.x[k] + was.y[k] * is.y[k] < 0 && Math.min(speed(was, k), speed(is, k)) >= MOVES.rattle.speed) turned += 1;
    }
    const share = leapt / is.busy.length;
    const cut = share >= MOVES.leap.cut && fresh > is.busy.length / 2;
    if (share >= MOVES.leap.share && !cut) found.push({ kind: "leap", first: i, last: i, share, serious: share >= MOVES.leap.serious });
    if (turned / Math.max(20, busy) > MOVES.rattle.share) back[i] = 1;
  }
  for (let i = 0; i < back.length; i += 1) {
    if (!back[i]) continue;
    let last = i, turns = 1;
    for (let j = i + 1; j < back.length && j <= last + MOVES.rattle.gap; j += 1) if (back[j]) { last = j; turns += 1; }
    const frames = last - i + 1;
    if (frames >= MOVES.rattle.frames) found.push({ kind: "rattle", first: i, last, share: turns / frames, serious: frames >= MOVES.rattle.serious });
    i = last;
  }
  return found.sort((a, b) => a.first - b.first);
}

export async function measureMoves(video) {
  const { stdout } = await execute("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,avg_frame_rate", "-of", "json", video]);
  const stream = JSON.parse(stdout).streams?.[0];
  if (!stream?.width) throw new Error(`No video stream in ${video}`);
  const [num, den] = stream.avg_frame_rate.split("/").map(Number);
  const small = (side) => BLOCK * Math.max(1, Math.round((side * SHORT) / Math.min(stream.width, stream.height) / BLOCK));
  const size = { width: small(stream.width), height: small(stream.height) };
  const bytes = size.width * size.height;
  const series = [];
  let before = null, waiting = Buffer.alloc(0);
  await new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", video, "-map", "0:v:0", "-vf", `scale=${size.width}:${size.height}:flags=area,format=gray`, "-fps_mode", "passthrough", "-f", "rawvideo", "-"]);
    let errors = "";
    child.stderr.on("data", (chunk) => { errors += chunk; });
    child.stdout.on("data", (chunk) => {
      waiting = Buffer.concat([waiting, chunk]);
      while (waiting.length >= bytes) {
        const now = Uint8Array.from(waiting.subarray(0, bytes));
        waiting = waiting.subarray(bytes);
        series.push(before && compareFrames(before, now, size));
        before = now;
      }
    });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg could not read ${video}: ${errors.trim() || `exit ${code}`}`))));
  });
  return { fps: num / den, series };
}

/** True when the shot says this was meant: "sudden": [{"at": 4.1, "why": "the light comes on"}], within 0.2 s of its start. */
export const meant = (shot, at) => (shot.sudden ?? []).some((entry) => Math.abs(entry.at - at) <= 0.2);

/** Findings for one filmed shot. dir: where the strips go, for somebody to look at. */
export async function moveFindings(shot, video, { dir, project }) {
  const { fps, series } = await measureMoves(video);
  const findings = [];
  for (const move of findMoves(series)) {
    const at = Math.round((move.first / fps) * 100) / 100;
    if (meant(shot, at)) continue;
    await mkdir(dir, { recursive: true });
    const strip = path.join(dir, `${shot.id}-${move.kind}-${move.first}.jpg`);
    await execute("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", video, "-vf", `select='gte(n,${Math.max(0, move.first - 2)})',scale=-2:480,tile=6x1:padding=6`, "-frames:v", "1", "-q:v", "4", strip]);
    const seconds = Math.round(((move.last - move.first + 1) / fps) * 100) / 100;
    findings.push({
      shot: shot.id, id: move.kind, at, frame: move.first, serious: move.serious, strip: path.relative(project, strip),
      ...(move.kind === "leap"
        ? { message: `${Math.round(move.share * 100)}% of the picture changes in one frame at ${at} s, from standing still`, fix: `Give it frames in between (ramp over 0.1 s or more, and ring no faster than 4 a second). If it is meant, like a light coming on, say so: "sudden": [{"at": ${at}, "why": "…"}]` }
        : { message: `the picture rattles for ${seconds} s from ${at} s`, fix: "Shake less, for less long: let it die within half a second, slow it to 4 a second, and leave a close-up steady." })
    });
  }
  return findings;
}
