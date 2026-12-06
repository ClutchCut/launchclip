// Frame faults (docs/LEARNED_STYLES_RFC.md §9): black frames, white frames,
// frozen runs and pops (one frame unlike both its neighbours) in any video,
// with frame numbers and times. A fault that matches a planned event in
// qa/shots.json (src/story_shots.js shotEvents: cuts, transitions, flashes,
// kicks, fades, holds) within TOLERANCE_FRAMES is listed as exempt, not a fault.
//
//   launchclip frame-faults <video> [--project <dir> | --shots qa/shots.json] [--json]
//
//   frameFaults(video, {shots})  → {status, fps, frames, faults, exempt, …}
//   findFaults(series, fps)      → faults from per-frame measures (pure)
//   frameFaultsGate(report)      → the finish gate
//   frameFaultsCommand(video, flags) → the CLI's report
import { execFile, spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// Luma is Rec.709 Y' on 0–1 (full range after the decode below).
export const FAULTS = Object.freeze({
  black: { mean: 0.06, spread: 0.03 },
  white: { mean: 0.94, spread: 0.03 },
  // Near-zero change for this many frames or more: a repeated frame decodes to ~0, while the slowest
  // hold drift still changes 0.0003 or more a frame (measured on a shipped example at 96 px).
  frozen: { change: 0.0002, frames: 12 },
  // A one-frame change above `ratio` × the local median change (and above `floor`) into and out of one frame, and not on its neighbours.
  pop: { ratio: 3, floor: 0.03, window: 15 }
});
export const TOLERANCE_FRAMES = 2;
// Which planned event kinds excuse which faults.
const EXCUSES = Object.freeze({
  cut: ["pop"],
  transition: ["pop", "black", "white", "frozen"],
  flash: ["pop", "white"],
  kick: ["pop"],
  fade: ["black", "frozen"],
  hold: ["frozen"]
});
const WIDTH = 96;

const round = (value, places = 3) => Math.round(value * 10 ** places) / 10 ** places;

/** Per-frame measures of a video: {fps, width, height, mean[], spread[], change[] (mean |ΔY'| to the frame before)}. */
export async function measureFrames(video) {
  const probe = JSON.parse((await execFileAsync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate,avg_frame_rate", "-of", "json", video])).stdout);
  const stream = probe.streams?.[0];
  if (!stream?.width) throw new Error(`No video stream in ${video}`);
  const [num, den] = String(stream.avg_frame_rate !== "0/0" ? stream.avg_frame_rate : stream.r_frame_rate).split("/").map(Number);
  const fps = den ? num / den : num;
  const width = Math.min(WIDTH, stream.width);
  const height = Math.max(2, Math.round((width * stream.height) / stream.width / 2) * 2);
  // shortcut: a local bt709 decode; switch to the shared frame reader (RFC §4.0) once it lands.
  const filter = `scale=${width}:${height}:in_color_matrix=bt709:in_range=tv:out_range=pc:flags=accurate_rnd+full_chroma_int,format=gray`;
  const size = width * height;
  const out = { fps, width, height, mean: [], spread: [], change: [] };
  let previous = null, pending = Buffer.alloc(0);
  const take = (frame) => {
    let sum = 0, squares = 0;
    for (let i = 0; i < size; i += 1) { const v = frame[i] / 255; sum += v; squares += v * v; }
    const mean = sum / size;
    out.mean.push(mean);
    out.spread.push(Math.sqrt(Math.max(0, squares / size - mean * mean)));
    out.change.push(previous ? difference(previous, frame) : 0);
    previous = frame;
  };
  await new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", video, "-map", "0:v:0", "-vf", filter, "-fps_mode", "passthrough", "-f", "rawvideo", "-"]);
    let errors = "";
    child.stderr.on("data", (chunk) => { errors += chunk; });
    child.stdout.on("data", (chunk) => {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= size) { take(Uint8Array.from(pending.subarray(0, size))); pending = pending.subarray(size); }
    });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg could not decode ${video}: ${errors.trim() || `exit ${code}`}`))));
  });
  return out;
}

function difference(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i] - b[i]);
  return sum / a.length / 255;
}

const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((x, y) => x - y);
  return sorted[Math.floor(sorted.length / 2)];
};

/** The faults in a series from measureFrames: [{kind, first_frame, last_frame, frames, start, end, at, detail}]. */
export function findFaults({ mean, spread, change }, fps) {
  const n = mean.length;
  const faults = [];
  const fault = (kind, first, last, detail) => faults.push({ kind, first_frame: first, last_frame: last, frames: last - first + 1, start: round(first / fps), end: round((last + 1) / fps), at: round(first / fps), detail });
  const runs = (test) => {
    const out = [];
    for (let i = 0; i < n; i += 1) {
      if (!test(i)) continue;
      let j = i;
      while (j + 1 < n && test(j + 1)) j += 1;
      out.push([i, j]);
      i = j;
    }
    return out;
  };
  const isBlack = (i) => mean[i] <= FAULTS.black.mean && spread[i] <= FAULTS.black.spread;
  const isWhite = (i) => mean[i] >= FAULTS.white.mean && spread[i] <= FAULTS.white.spread;
  for (const [a, b] of runs(isBlack)) fault("black", a, b, `${b - a + 1} black frame${a === b ? "" : "s"}`);
  for (const [a, b] of runs(isWhite)) fault("white", a, b, `${b - a + 1} white frame${a === b ? "" : "s"}`);
  // Frozen: frame i repeats frame i-1; a run of k repeats is k+1 frozen frames. Flat black or white runs are already faults.
  for (const [a, b] of runs((i) => i > 0 && change[i] < FAULTS.frozen.change)) {
    const first = a - 1, frames = b - first + 1;
    if (frames < FAULTS.frozen.frames) continue;
    if (isBlack(first) || isWhite(first)) continue;
    fault("frozen", first, b, `no change for ${frames} frames (${round(frames / fps, 2)} s)`);
  }
  const flat = new Set(faults.filter((entry) => entry.kind === "black" || entry.kind === "white").flatMap((entry) => Array.from({ length: entry.frames }, (_, k) => entry.first_frame + k)));
  for (let i = 1; i < n - 1; i += 1) {
    if (flat.has(i)) continue;
    const w = FAULTS.pop.window;
    const local = median([...change.slice(Math.max(1, i - w), i), ...change.slice(i + 2, i + 2 + w)]);
    const limit = Math.max(FAULTS.pop.floor, FAULTS.pop.ratio * local);
    // Isolated: the changes either side of the pair stay under the limit (a whip or pan changes every frame).
    const isolated = !(change[i - 1] > limit) && !(change[i + 2] > limit);
    if (change[i] > limit && change[i + 1] > limit && isolated) fault("pop", i, i, `one frame unlike both neighbours (change ${round(change[i])} in, ${round(change[i + 1])} out; local median ${round(local, 4)})`);
  }
  return faults.sort((x, y) => x.first_frame - y.first_frame);
}

/** The planned event a fault matches, or null. events: qa/shots.json events. */
export function plannedFor(fault, events = []) {
  return events.find((event) => (EXCUSES[event.kind] ?? []).includes(fault.kind)
    && fault.first_frame >= event.first_frame - TOLERANCE_FRAMES
    && fault.last_frame <= event.last_frame + TOLERANCE_FRAMES) ?? null;
}

/**
 * Check a video for frame faults. shots: qa/shots.json's content, or a path
 * to it, or null (nothing planned). → the report.
 */
export async function frameFaults(video, { shots = null, measure = measureFrames } = {}) {
  const planned = typeof shots === "string" ? JSON.parse(await readFile(shots, "utf8")) : shots;
  const series = await measure(video);
  const found = findFaults(series, series.fps);
  const faults = [], exempt = [];
  for (const entry of found) {
    const event = plannedFor(entry, planned?.events ?? []);
    if (event) exempt.push({ ...entry, planned: { kind: event.kind, source: event.source, start: event.start, end: event.end } });
    else faults.push(entry);
  }
  return {
    schema_version: "launchclip.frame-faults.v1",
    video,
    status: faults.length ? "failed" : "passed",
    fps: round(series.fps),
    frames: series.mean.length,
    duration: round(series.mean.length / series.fps),
    shots: planned ? { events: planned.events?.length ?? 0, ...(typeof shots === "string" ? { file: shots } : {}) } : null,
    thresholds: FAULTS,
    tolerance_frames: TOLERANCE_FRAMES,
    faults,
    exempt
  };
}

/**
 * launchclip frame-faults <video> [--project <dir> | --shots <file>]:
 * --project writes <dir>/qa/shots.json from its story first.
 */
export async function frameFaultsCommand(video, flags = {}) {
  const file = path.resolve(String(video));
  if (flags.project && flags.project !== true) {
    const { readProjectStory } = await import("./story_loader.js");
    const { SHOTS_FILE, shotEvents } = await import("./story_shots.js");
    const project = path.resolve(String(flags.project));
    const loaded = await readProjectStory(project);
    if (!loaded) throw new Error(`No storyboard.json in ${project}`);
    const shots = path.join(project, SHOTS_FILE);
    await mkdir(path.dirname(shots), { recursive: true });
    await writeFile(shots, `${JSON.stringify(shotEvents(loaded.resolved), null, 2)}\n`);
    return frameFaults(file, { shots });
  }
  return frameFaults(file, { shots: flags.shots && flags.shots !== true ? path.resolve(String(flags.shots)) : null });
}

/** The finish gate for a frame-fault report. */
export function frameFaultsGate(report, file) {
  return {
    status: report.status,
    report: file,
    faults: report.faults.length,
    exempt: report.exempt.length,
    findings: report.faults.slice(0, 20).map((entry) => ({ rule: `${entry.kind}-frame`, severity: "error", at: entry.start, frame: entry.first_frame, detail: `${entry.detail} at ${entry.start} s (frame ${entry.first_frame}${entry.frames > 1 ? `–${entry.last_frame}` : ""})` }))
  };
}

/** The report as text. */
export function formatFrameFaults(report) {
  const lines = [`${report.video}: ${report.status} (${report.frames} frames at ${report.fps} fps; ${report.faults.length} fault${report.faults.length === 1 ? "" : "s"}, ${report.exempt.length} planned)`];
  for (const entry of report.faults) lines.push(`  ${entry.kind.padEnd(6)} ${entry.start.toFixed(3)} s  frame ${entry.first_frame}${entry.frames > 1 ? `–${entry.last_frame}` : ""}  ${entry.detail}`);
  for (const entry of report.exempt) lines.push(`  planned ${entry.kind} ${entry.start.toFixed(3)} s  frame ${entry.first_frame}: ${entry.planned.kind} (${entry.planned.source})`);
  if (!report.shots) lines.push("  no qa/shots.json: nothing was exempted as planned (pass --project or --shots)");
  return `${lines.join("\n")}\n`;
}
