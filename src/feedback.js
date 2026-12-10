// `launchclip stills <project|video> --measure`: the fast feedback loop.
//
// A planned project: the live preview page (src/stills.js) is captured frame
// by frame over a window or one scene, at the 30 fps the motion measures read
// and at a small width, with no encode, no audio and no render slot. Frames
// are cached per scene (the scene, its neighbours and everything outside the
// scenes, hashed), so a re-run only captures the scenes that changed. The
// frames are packed losslessly into a strip and measured with the render's own
// code: motion, stillness and look against the cadence profile
// (src/render_motion_analysis.js), and the style check against the project's
// style (src/style_commands.js). A video file gets the same report on a time
// window (cut losslessly) or as it is.
//
// Writes <out>/feedback.json (launchclip.feedback.v1), <out>/summary.md and
// <out>/sheet.jpg. LIVE_PAGE_TRUST says which measures hold on live-page
// frames and which need a render.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { storyStyleRequest } from "@launchclip/core/style.mjs";
import { cinematicMotionExpectations } from "./cinematic_check.js";
import { STILLNESS, analyzeRenderMotion, evaluateMotionQuality } from "./render_motion_analysis.js";
import { gateProfile, readProjectDirection } from "./quality_gates.js";
import { analyzeReference, compareToStyle } from "./style_reference.js";
import { checkStyleCommand } from "./style_commands.js";
import { frameFaults } from "./frame_faults.js";
import { styleProfile } from "./style_adherence.js";
import { resolveStyleV2 } from "./style_store.js";
import { captureFrames, currentPreview } from "./stills.js";

export const FEEDBACK_SCHEMA = "launchclip.feedback.v1";
const CACHE_DIR = ".launchclip/feedback-cache";
// The stillness and zoom passes read consecutive frames at 30 fps: a sparser
// strip repeats frames and reads as still, so the live page is captured at 30.
export const FEEDBACK_FPS = STILLNESS.fps;
// The look pass reads a 360-px short side (src/render_look_analysis.js).
export const FEEDBACK_WIDTH = 360;
const FEEDBACK_WORKERS = 4;
// Frames a browser captures before its batch is saved: 3 s of video, so a browser's start-up stays a small share.
const FEEDBACK_BATCH = 90;

// Measured on three example stories (flow-camera, cinematic-transitions with
// motion blur, kinetic-feel with camera kicks): the live page at 360 px
// against the HyperFrames and the Remotion render, same measures, whole video.
// Trusted: within the two renders' own spread, or equal (camera moves 1/1/1
// and 3/3/3; boundaries; palette; flow p90 within 20%). Approximate: the
// renders disagree with each other too (still share 0.22 against 0.39 on one;
// longest still 1.2 against 2.1 s on another), and the live page lands in or
// up to 0.09 under that spread. Needs a render: what only the render draws
// (motion blur put moving sharpness at 0.03 in both renders, 0.61 live) or a
// measure that came out double (bursts 75 a minute live, 30–35 rendered).
export const LIVE_PAGE_TRUST = Object.freeze({
  trusted: ["camera moves", "cuts and scene boundaries", "palette", "layouts", "captions (position, case)", "change energy", "flow velocity", "top light"],
  approximate: ["still share and still spans (read up to 0.09 less still)", "midtone share", "change p99"],
  needs_render: ["frame faults (black, white, frozen, pops): the live page showed a black first frame the renders do not, and missed a frozen run both renders have", "motion blur and the sharpness it moves (moving_sharpness_ratio, soft_frame_share)", "motion bursts a minute", "the finish pass: grade and shader looks", "audio: loudness, voice-over-bed margin, beat sync", "encode artefacts", "footage clips that seek slowly"]
});

const run = promisify(execFile);
const sha = (text) => createHash("sha256").update(text).digest("hex");
const round = (value, digits = 2) => Math.round(Number(value) * 10 ** digits) / 10 ** digits;

/** --window "a-b" or --scene <id> → {start, end, scene?} inside a video of `duration` s (the whole video by default). */
export function feedbackWindow(duration, scenes = [], { window, scene } = {}) {
  const has = (value) => value != null && value !== true && value !== "";
  if (has(window) && has(scene)) throw new Error("use --window or --scene, not both");
  if (has(scene)) {
    const found = scenes.find((entry) => entry.id === String(scene));
    if (!found) throw new Error(`there is no scene ${scene}; the scenes are ${scenes.map((entry) => entry.id).join(", ") || "none"}`);
    return { start: Number(found.start), end: Math.min(Number(found.end), duration), scene: found.id };
  }
  if (!has(window)) return { start: 0, end: duration };
  const match = /^\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*$/.exec(String(window));
  const start = Number(match?.[1]);
  const end = Math.min(Number(match?.[2]), duration);
  if (!match || !(end > start)) throw new Error(`--window takes start-end seconds inside the ${duration} s video, e.g. 2-6; got "${window}"`);
  return { start, end };
}

/**
 * Each scene's capture key: the scene, its neighbours (a transition draws
 * across the boundary) and everything outside the scenes, with the capture size.
 * shortcut: the kit's own code is not in the key; after a kit change, delete .launchclip/feedback-cache.
 */
export function sceneKeys(story, capture = {}) {
  const { scenes = [], ...rest } = story ?? {};
  const base = JSON.stringify({ rest, capture });
  return scenes.map((scene, i) => ({ id: scene.id, start: Number(scene.start), end: Number(scene.end), hash: sha(base + JSON.stringify([scenes[i - 1] ?? null, scene, scenes[i + 1] ?? null])).slice(0, 16) }));
}

/** The frame indices (on the video's 30 fps grid) from start to end. */
export function frameIndices(start, end, fps = FEEDBACK_FPS) {
  const first = Math.ceil(start * fps - 1e-6);
  const last = Math.ceil(end * fps - 1e-6);
  return Array.from({ length: Math.max(0, last - first) }, (_, i) => first + i);
}

/** The motion expectations for a window: the profile's bands, without the checks a window cannot answer. */
export function windowExpectations(profile, format, window) {
  const { expected } = cinematicMotionExpectations({ duration: window.end - window.start, width: format.width, height: format.height, profile });
  // The strip is small and a window long: size and duration are the render's to check.
  delete expected.duration_seconds; delete expected.width; delete expected.height;
  // The hook is the opening's: a window that starts later has none.
  if (window.start > 0) { delete expected.maximum_first_motion_seconds; delete expected.minimum_hook_events; }
  return expected;
}

/** The findings placed on the video's clock (at: [start, end] s) and named by scene. */
export function placeFindings(findings, window, scenes = []) {
  const sceneAt = (t) => scenes.find((scene) => t >= scene.start && t < scene.end)?.id ?? null;
  return findings.map((entry) => {
    const at = entry.start_seconds != null ? [round(window.start + Number(entry.start_seconds)), round(window.start + Number(entry.end_seconds))] : [round(window.start), round(window.end)];
    // The messages' m:ss.ss clock counts from the strip's start; moved onto the video's.
    const message = String(entry.message).replace(/\b(\d+):(\d\d\.\d\d)\b/g, (_, m, sec) => clock(Number(m) * 60 + Number(sec) + window.start));
    return { category: entry.category, severity: entry.severity, at, scene: entry.start_seconds != null ? sceneAt(at[0]) : window.scene ?? null, message, ...(entry.measure ? { measure: entry.measure } : {}), ...(entry.fix ? { fix: entry.fix } : {}) };
  });
}

function clock(seconds) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${(seconds - minutes * 60).toFixed(2).padStart(5, "0")}`;
}

/** summary.md: what is off and where, the style, what to trust. */
export function feedbackSummary(report) {
  const where = report.window.scene ? `scene ${report.window.scene} (${report.window.start}–${report.window.end} s)` : `${report.window.start}–${report.window.end} s`;
  const lines = [`# Feedback: ${where}`, "", `${report.source === "live-page" ? `Live page at ${report.fps} fps, ${report.width} px, no render` : `Video ${report.video}`}; ${report.seconds} s${report.scenes ? `; scenes captured ${report.scenes.filter((scene) => !scene.cached).map((scene) => scene.id).join(", ") || "none"}, from cache ${report.scenes.filter((scene) => scene.cached).map((scene) => scene.id).join(", ") || "none"}` : ""}.`, ""];
  const off = report.findings.filter((entry) => entry.severity !== "minor");
  lines.push(off.length ? "## What is off" : "## Nothing off in the motion, stillness or look measures", "");
  for (const entry of off) lines.push(`- ${entry.at[0]}–${entry.at[1]} s${entry.scene ? ` (${entry.scene})` : ""}, ${entry.category}: ${entry.message}`);
  const m = report.measures;
  lines.push("", "## Measures", "", `still ${round(m.still_share * 100, 1)}%, longest still ${m.longest_still_seconds} s, ${m.cuts} cuts, ${m.camera_moves ?? "?"} camera moves, change energy p50 ${m.change_energy_p50}, flow p90 ${m.flow_velocity_p90} px/s`);
  if (report.style) {
    lines.push("", `## Style ${report.style.name}: ${report.style.status}`, "");
    for (const entry of [...(report.style.metrics ?? []), ...(report.style.checks ?? [])].filter((entry) => entry.ok === false || entry.status === "failed")) lines.push(`- ${entry.metric ?? entry.check ?? entry.name}: ${entry.measured ?? entry.message ?? ""}${entry.expected != null ? ` (expected ${entry.expected})` : ""}`);
  }
  if (report.source === "live-page") lines.push("", "## Trust", "", `From the live page: ${report.trust.trusted.join(", ")}. Close but not exact: ${report.trust.approximate.join(", ")}. Needs a render: ${report.trust.needs_render.join("; ")}.`);
  lines.push("", `Sheet: ${report.sheet}`);
  return `${lines.join("\n")}\n`;
}

/** The live page's frames for the window, captured only where the cache has none. → {frames (PNG paths in order), scenes, format, story} */
async function captureWindow(project, window, adapters) {
  const { dir, format } = await currentPreview(project, adapters);
  const manifest = JSON.parse(await readFile(path.join(project, "PLAYER-MANIFEST.json"), "utf8"));
  const story = JSON.parse(await readFile(path.join(project, manifest.story), "utf8"));
  const keys = sceneKeys(story, { width: FEEDBACK_WIDTH, fps: FEEDBACK_FPS });
  // A story with no scenes is one stretch.
  const spans = keys.length ? keys : [{ id: null, start: 0, end: format.duration, hash: sha(JSON.stringify(story)).slice(0, 16) }];
  const wanted = frameIndices(window.start, window.end);
  const frames = [];
  const missing = [];
  const scenes = [];
  for (const span of spans) {
    const indices = wanted.filter((i) => i / FEEDBACK_FPS >= span.start - 1e-6 && i / FEEDBACK_FPS < span.end - 1e-6);
    if (!indices.length) continue;
    const folder = path.join(project, CACHE_DIR, span.hash);
    const have = new Set(await readdir(folder).catch(() => []));
    const need = indices.filter((i) => !have.has(`${i}.png`));
    for (const i of indices) frames.push(path.join(folder, `${i}.png`));
    for (const i of need) missing.push({ i, folder });
    scenes.push({ id: span.id, start: span.start, end: span.end, hash: span.hash, cached: need.length === 0 });
  }
  // Workers take short contiguous batches from one queue, each written to the cache as it lands: a long window
  // shows progress, and a run that is stopped resumes where it stopped instead of starting over.
  const batches = [];
  for (let k = 0; k < missing.length; k += FEEDBACK_BATCH) batches.push(missing.slice(k, k + FEEDBACK_BATCH));
  const progress = adapters.progress ?? ((line) => process.stderr.write(`${line}\n`));
  let done = 0, failure = null;
  // A failed batch stops the queue, but the batches already under way finish and are saved before the run fails:
  // failing at once left them half written, and a run started straight after raced their last writes.
  await Promise.all(Array.from({ length: Math.min(FEEDBACK_WORKERS, batches.length) }, async () => {
    for (let batch = batches.shift(); batch && !failure; batch = batches.shift()) {
      try {
        const captured = await (adapters.capture ?? captureFrames)({ dir, format, times: batch.map(({ i }) => i / FEEDBACK_FPS), width: FEEDBACK_WIDTH, sheet: null });
        for (const [n, { i, folder }] of batch.entries()) {
          await mkdir(folder, { recursive: true });
          await writeFile(path.join(folder, `${i}.png`), captured.frames[n].png);
        }
      } catch (error) { failure ??= error; continue; }
      done += batch.length;
      progress(`feedback: ${done}/${missing.length} frames captured`);
    }
  }));
  if (failure) throw failure;
  // Frames of scenes as they no longer are are dropped, so the cache holds one plan's worth.
  const current = new Set(spans.map((span) => span.hash));
  for (const name of await readdir(path.join(project, CACHE_DIR)).catch(() => [])) if (!current.has(name)) await rm(path.join(project, CACHE_DIR, name), { recursive: true, force: true });
  return { frames, scenes, format, story };
}

/** The frames packed losslessly (lossless x264: it decodes twice as fast as FFV1) into one strip the measures read as a video. */
async function packStrip(frames, file, adapters) {
  const dir = `${file}.frames`;
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const [n, frame] of frames.entries()) await copyFile(frame, path.join(dir, `${String(n).padStart(6, "0")}.png`));
  await (adapters.run ?? run)("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-framerate", String(FEEDBACK_FPS), "-i", path.join(dir, "%06d.png"), "-c:v", "libx264rgb", "-qp", "0", "-preset", "ultrafast", file]);
  await rm(dir, { recursive: true, force: true });
}

/** A contact sheet of at most 12 frames of the strip (tiles left to right, every `step` s from the window's start). */
export async function contactSheet(strip, file, seconds, portrait, adapters = {}) {
  const step = Math.max(seconds / 12, 1 / FEEDBACK_FPS);
  const columns = portrait ? 6 : 4;
  const rows = Math.max(1, Math.ceil(Math.ceil(seconds / step) / columns));
  await (adapters.run ?? run)("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", strip, "-vf", `fps=1/${step},scale=${portrait ? 180 : 320}:-2,tile=${columns}x${rows}:padding=4:margin=4`, "-frames:v", "1", "-q:v", "4", file]);
  return round(step);
}

/**
 * options: {window "a-b", scene, against (style name|path), out}
 * adapters: {capture, buildPreview, progress(line), run, motion(video) → metrics, style(video, metrics) → style result, faults(video, {shots}) → frame-faults report}
 * → the report (also written to <out>/feedback.json and <out>/summary.md)
 */
export async function measureFeedback(target, options = {}, adapters = {}) {
  const started = performance.now();
  const resolved = path.resolve(String(target));
  const isProject = existsSync(path.join(resolved, "PLAYER-MANIFEST.json"));
  if (!isProject && !/\.(mp4|mov|m4v|webm|mkv)$/i.test(resolved)) throw new Error(`${target} is neither a planned project (run launchclip finish ${target} --plan-only first) nor a video file`);
  if (!existsSync(resolved)) throw new Error(`not found: ${target}`);
  const out = path.resolve(isProject ? resolved : path.dirname(resolved), options.out ?? (isProject ? "qa/feedback" : `${path.basename(resolved).replace(/\.[^.]+$/, "")}.feedback`));
  await mkdir(out, { recursive: true });
  const strip = path.join(out, "strip.mkv");
  const motion = adapters.motion ?? ((video) => analyzeRenderMotion(video));
  let window, scenes = null, format, profile = null, styleName = options.against && options.against !== true ? String(options.against) : null, video = null;
  if (isProject) {
    const manifest = JSON.parse(await readFile(path.join(resolved, "PLAYER-MANIFEST.json"), "utf8"));
    const story = JSON.parse(await readFile(path.join(resolved, manifest.story), "utf8"));
    window = feedbackWindow(Number(manifest.format.duration), story.scenes ?? [], options);
    const captured = await captureWindow(resolved, window, adapters);
    ({ scenes, format } = captured);
    await packStrip(captured.frames, strip, adapters);
    styleName ??= storyStyleRequest(story)?.name ?? null;
    const pack = styleName ? await resolveStyleV2(styleName, { projectDir: resolved }).then((style) => style.pack, () => null) : null;
    profile = gateProfile(story, { direction: (await readProjectDirection(resolved)).map, style: pack, project: resolved }).profile;
  } else {
    video = resolved;
    const probe = JSON.parse((await (adapters.run ?? run)("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", resolved])).stdout);
    format = { width: Number(probe.streams?.[0]?.width), height: Number(probe.streams?.[0]?.height), duration: Number(probe.format?.duration) };
    window = feedbackWindow(format.duration, [], { window: options.window });
    // The window cut losslessly, sound kept; the whole video is measured as it is.
    if (window.start > 0 || window.end < format.duration) await (adapters.run ?? run)("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(window.start), "-t", String(window.end - window.start), "-i", resolved, "-c:v", "libx264rgb", "-qp", "0", "-preset", "ultrafast", "-c:a", "pcm_s16le", strip]);
    else await rm(strip, { force: true });
    if (styleName) profile = await styleProfile((await resolveStyleV2(styleName, { projectDir: process.cwd() })).pack);
  }
  const measured = existsSync(strip) ? strip : resolved;
  const metrics = await motion(measured);
  const quality = evaluateMotionQuality(metrics, windowExpectations(profile, format, window));
  // Frame faults (src/frame_faults.js) on a video's own frames only (LIVE_PAGE_TRUST); a bare file has no planned events to exempt.
  const faults = isProject ? null : await (adapters.faults ?? frameFaults)(measured, { shots: null });
  const faultFindings = (faults?.faults ?? []).map((entry) => ({ category: "frame-fault", severity: "major", message: `${entry.kind}: ${entry.detail}`, start_seconds: entry.start, end_seconds: entry.end }));
  let style = null;
  if (styleName) {
    // The style check reads the same strip; the motion pass is not run twice.
    const reuse = { motion: async () => metrics };
    const checked = adapters.style ? await adapters.style(measured, metrics, styleName)
      : isProject ? await checkStyleCommand(resolved, { against: styleName, video: measured }, {}, reuse)
        : compareToStyle(await analyzeReference(measured, {}, reuse), (await resolveStyleV2(styleName, { projectDir: process.cwd() })).pack);
    style = { name: styleName, status: checked.status, metrics: checked.metrics ?? [], ...(checked.checks ? { checks: checked.checks } : {}) };
  }
  const sheet = path.join(out, "sheet.jpg");
  const sheetStep = await contactSheet(measured, sheet, window.end - window.start, format.height > format.width, adapters);
  const report = {
    schema: FEEDBACK_SCHEMA,
    source: isProject ? "live-page" : "video",
    ...(isProject ? { project: resolved, fps: FEEDBACK_FPS, width: FEEDBACK_WIDTH, scenes } : { video }),
    window: { start: round(window.start), end: round(window.end), ...(window.scene ? { scene: window.scene } : {}) },
    ok: quality.ok && !faultFindings.length && style?.status !== "drift",
    findings: placeFindings([...quality.findings, ...faultFindings], window, scenes ?? []),
    measures: {
      still_share: metrics.motion?.still_share ?? null,
      longest_still_seconds: metrics.motion?.longest_still_seconds ?? null,
      cuts: metrics.cuts?.length ?? 0,
      camera_moves: metrics.motion?.camera_moves ?? null,
      change_energy_p50: metrics.motion?.change_energy?.p50 ?? null,
      flow_velocity_p90: metrics.optical_flow?.velocity_pixels_per_second?.p90 ?? null,
      big_changes_per_second: metrics.motion?.big_changes_per_second ?? null,
      look: metrics.look ?? null
    },
    style,
    trust: isProject ? LIVE_PAGE_TRUST : { trusted: ["every measure: these are the video's own frames"], approximate: [], needs_render: [] },
    sheet: path.relative(isProject ? resolved : process.cwd(), sheet),
    sheet_step_seconds: sheetStep,
    seconds: round((performance.now() - started) / 1000, 1)
  };
  await writeFile(path.join(out, "feedback.json"), `${JSON.stringify(report, null, 2)}\n`);
  await writeFile(path.join(out, "summary.md"), feedbackSummary(report));
  return { ...report, out };
}

/**
 * The retake rounds' fast check (src/make/retakes.js): the measured findings
 * (not minor) in the scenes named, on the live page, after `plan` (a finish
 * --plan-only with the run's own options) has resolved the storyboard as it is
 * now. → the count, or null when the loop cannot run here (no browser, no plan).
 */
export async function sceneFindings(project, scenes, { plan = null } = {}, adapters = {}) {
  try {
    if (plan) await plan();
    let count = 0;
    for (const scene of scenes) count += (await measureFeedback(project, { scene, out: path.join("qa/feedback", "retake") }, adapters)).findings.filter((entry) => entry.severity !== "minor").length;
    return count;
  } catch {
    return null;
  }
}
