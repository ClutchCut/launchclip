// The takes of a block: takes.json lists every take found in the footage (or
// recorded in the studio), which video and scene it belongs to, and how that
// was decided. ingestFootage() fills it from a folder; assignTake() is how a
// person settles what could not be decided. Both can be run again: a file is
// transcribed once, and an assignment made by hand is never overwritten.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { writeFileAtomic } from "../atomic_write.js";
import { probeMedia } from "../media_trim.js";
import { transcribeRecording } from "../recording_workflow.js";
import { audioOffset } from "../screen_camera.js";
import { readPlan } from "./block.js";
import { chooseTakes, sortTake, splitAtSlates } from "./match.js";

export const TAKES_SCHEMA = "launchclip.shoot-takes.v1";
export const TAKES_FILE = "takes.json";
export const TAKES_DIR = "takes";
export const FOOTAGE_DIR = "footage";
export const REPORT_FILE = "INGEST-REPORT.md";
export const TAKE_MARKS = Object.freeze(["good", "redo", "pickup"]);
export const FOOTAGE = /\.(mp4|mov|m4v|webm|mkv|mp3|m4a|wav|aac)$/i;
// A webcam recorded beside a screen recording (OBS Source Record, Screen Studio's camera file): named for the camera.
export const CAMERA_FILE = /(^|[^a-z])(cam|webcam|camera|facecam|face)([^a-z]|$)/i;

const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export async function readTakes(block) {
  let raw;
  try { raw = await readFile(path.join(block, TAKES_FILE), "utf8"); } catch { return { schema: TAKES_SCHEMA, takes: [] }; }
  const ledger = JSON.parse(raw);
  if (ledger.schema !== TAKES_SCHEMA || !Array.isArray(ledger.takes)) throw new Error(`${path.join(block, TAKES_FILE)} is not a ${TAKES_SCHEMA} file`);
  return ledger;
}

const writeTakes = (block, ledger) => writeFileAtomic(path.join(block, TAKES_FILE), `${JSON.stringify(ledger, null, 2)}\n`);

/** A take's file as an absolute path (the ledger keeps paths inside the block relative). */
export const takeFile = (block, take) => path.resolve(block, take.file);

/** Whisper's JSON (or any word list) → [{text, start, end}]; a clip with no speech is an empty list. */
export function spokenTimeline(transcript) {
  const entries = Array.isArray(transcript) ? transcript : transcript?.words ?? transcript?.segments?.flatMap((segment) => segment.words ?? []) ?? [];
  return entries.map((entry) => ({ text: String(entry.word ?? entry.text ?? "").trim(), start: Number(entry.start), end: Number(entry.end) })).filter((word) => word.text && Number.isFinite(word.start) && Number.isFinite(word.end));
}

// Whether a file has an audio stream. A file that cannot be probed is taken to have one, so the transcriber says what is wrong with it.
const hasAudio = (file) => probeMedia(file).then((probe) => (probe.streams ?? []).some((stream) => stream.codec_type === "audio"), () => true);

async function footageFiles(folder) {
  const out = [];
  // A camera card keeps clips a folder or two down (DCIM/100APPLE).
  const walk = async (dir, left) => {
    for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => byName.compare(a.name, b.name))) {
      if (entry.name.startsWith(".")) continue;
      if (entry.isDirectory()) { if (left) await walk(path.join(dir, entry.name), left - 1); } else if (FOOTAGE.test(entry.name)) out.push(path.join(dir, entry.name));
    }
  };
  await walk(folder, 2);
  return out;
}

const round = (value) => Math.round(value * 100) / 100;
const nextId = (takes) => `t${Math.max(0, ...takes.map((take) => Number(/^t(\d+)$/.exec(take.id)?.[1] ?? 0))) + 1}`;

/**
 * Transcribe the footage in a folder, cut it at its slates and assign each
 * take. options: {from (default <block>/footage), model}. adapters:
 * {transcribe(file, {model}), duration(file), log}.
 * → the report of formatIngest().
 */
export async function ingestFootage(blockPath, options = {}, adapters = {}) {
  const block = path.resolve(blockPath);
  const plan = await readPlan(block);
  const folder = path.resolve(options.from ?? path.join(block, FOOTAGE_DIR));
  if (!(await stat(folder).catch(() => null))?.isDirectory()) throw new Error(`${folder} is not a folder: put the files from your camera in it, or name the folder: launchclip shoot ingest <block> <folder>`);
  const found = await footageFiles(folder);
  // A Screen + camera shoot: a webcam file is not a take of its own; it goes with the screen recording it shares sound with.
  const cameras = plan.videos.some((video) => video.style === "screen-camera") ? found.filter((file) => CAMERA_FILE.test(path.basename(file).replace(/\.[^.]+$/, ""))) : [];
  const files = found.filter((file) => !cameras.includes(file));
  if (!files.length) throw new Error(`${folder} has no footage (${FOOTAGE.source.replace(/\\\.\(|\)\$/g, "").split("|").join(", ")})`);
  const log = adapters.log ?? (() => {});
  const transcribe = adapters.transcribe ?? transcribeRecording;
  const duration = adapters.duration ?? (async (file) => Number((await probeMedia(file)).format?.duration) || 0);
  const ledger = await readTakes(block);
  const cache = path.join(block, TAKES_DIR, "transcripts");
  await mkdir(cache, { recursive: true });

  for (const [index, file] of files.entries()) {
    const info = await stat(file);
    const inside = !path.relative(block, file).startsWith("..");
    const name = inside ? path.relative(block, file).split(path.sep).join("/") : file;
    // A transcript is kept under the file's path, size and date: an unchanged file is never transcribed twice.
    const saved = path.join(cache, `${createHash("sha256").update(`${file}\0${info.size}\0${info.mtimeMs}`).digest("hex").slice(0, 16)}.json`);
    let transcript;
    try { transcript = JSON.parse(await readFile(saved, "utf8")); } catch {
      // A clip with no sound (a screen recording, a muted B-roll shot) has nothing to transcribe: it is sorted by its name.
      const silent = !(await (adapters.hasAudio ?? hasAudio)(file));
      log(silent ? `no sound in ${path.basename(file)}: sorted by its name` : `transcribing ${index + 1} of ${files.length}: ${path.basename(file)}`);
      const raw = silent ? { segments: [] } : await transcribe(file, { model: options.model ?? "base.en" });
      transcript = { file: name, duration: round(await duration(file)), words: spokenTimeline(raw) };
      await writeFileAtomic(saved, JSON.stringify(transcript));
    }
    const pieces = splitAtSlates(transcript.words, transcript.duration);
    // A take found before keeps its id and its mark; one a person settled, or recorded in the studio, keeps its assignment too.
    const before = ledger.takes.filter((take) => take.file === name);
    ledger.takes = ledger.takes.filter((take) => take.file !== name);
    for (const piece of pieces) {
      // What a person settled in this stretch of the file stays as they left it.
      const settled = before.filter((take) => (take.by === "hand" || take.source === "studio") && take.start >= piece.start - 0.05 && take.start < piece.end);
      if (settled.length) { ledger.takes.push(...settled); continue; }
      // One piece can hold several takes: a person who runs on into the next scene, or starts a scene again.
      for (const decided of sortTake({ ...piece, name: path.basename(file) }, plan)) {
        const start = round(decided.start), end = round(decided.end);
        const old = before.find((take) => Math.abs(take.start - start) < 0.05 && !ledger.takes.includes(take));
        ledger.takes.push({ id: old?.id ?? nextId([...ledger.takes, ...before]), file: name, source: "footage", mark: old?.mark ?? null, ...decided, start, end });
      }
    }
  }
  if (cameras.length) await pairCameras(block, cameras, files, ledger, { duration, log, offset: adapters.audioOffset ?? audioOffset });
  ledger.takes.sort((a, b) => byName.compare(a.file, b.file) || a.start - b.start);
  await writeTakes(block, ledger);
  const report = takesReport(plan, ledger.takes, { block, folder, files: files.length });
  await writeFileAtomic(path.join(block, REPORT_FILE), formatIngest(report));
  return report;
}

// Each webcam file to the screen recording nearest its length, lined up by their sound (two recorders started by hand),
// and named on that recording's takes as their camera. Sound too unlike to line up: taken as started together, and said.
async function pairCameras(block, cameras, files, ledger, { duration, log, offset }) {
  const name = (file) => (path.relative(block, file).startsWith("..") ? file : path.relative(block, file).split(path.sep).join("/"));
  const lengths = new Map(await Promise.all(files.map(async (file) => [file, await duration(file)])));
  for (const camera of cameras) {
    const length = await duration(camera);
    const screen = files.filter((file) => ledger.takes.some((take) => take.file === name(file))).sort((a, b) => Math.abs(lengths.get(a) - length) - Math.abs(lengths.get(b) - length))[0];
    if (!screen) continue;
    const lined = await offset(screen, camera).catch(() => ({ offset: 0, confidence: 0 }));
    const at = lined.confidence >= 0.3 ? lined.offset : 0;
    if (lined.confidence < 0.3) log(`${path.basename(camera)} and ${path.basename(screen)} do not share enough sound to line up: taken as started together`);
    for (const take of ledger.takes) if (take.file === name(screen)) take.camera = { file: name(camera), offset: Math.round(at * 1000) / 1000 };
  }
}

/** What the takes cover: {block, counts, videos: [{id, n, title, scenes: [{id, n, takes, chosen}]}], ambiguous, unmatched, missing, broll, ready} */
export function takesReport(plan, takes, context = {}) {
  const { chosen, missing } = chooseTakes(plan, takes);
  const filmed = plan.videos.map((video, index) => ({ video, n: index + 1 })).filter(({ video }) => video.kind === "filmed");
  const videos = filmed.map(({ video, n }) => ({
    id: video.id, n, title: video.title,
    scenes: video.scenes.map((scene, index) => ({ id: scene.id, n: index + 1, takes: takes.filter((take) => take.status === "assigned" && take.video === video.id && take.scenes.includes(scene.id)).map((take) => take.id), chosen: chosen[`${video.id}/${scene.id}`] ?? [] })),
    ready: video.scenes.every((scene) => chosen[`${video.id}/${scene.id}`])
  }));
  const broll = filmed.flatMap(({ video, n }) => video.scenes.flatMap((scene) => scene.broll ?? []).map((request, index) => ({ video: video.id, n, broll: request.id, slate_n: index + 1, what: request.what, source: request.source, takes: takes.filter((take) => take.status === "assigned" && take.video === video.id && take.broll === request.id).map((take) => take.id) })));
  const list = (status) => takes.filter((take) => take.status === status).map((take) => ({ id: take.id, file: take.file, start: take.start, end: take.end, heard: take.heard, why: take.why, candidates: take.candidates }));
  return {
    ...context, takes: takes.length, assigned: takes.filter((take) => take.status === "assigned").length,
    videos, ambiguous: list("ambiguous"), unmatched: list("unmatched"), missing,
    // Takes that held more than one attempt at their scene: which was kept and what was cut off.
    retakes: takes.filter((take) => take.status === "assigned" && take.attempts).map((take) => ({ id: take.id, file: take.file, start: take.start, end: take.end, ...take.attempts })),
    // Takes whose ends held words that are not the scene's (talk before it, a sentence begun after it): what was cut off.
    trimmed: takes.filter((take) => take.status === "assigned" && take.trimmed).map((take) => ({ id: take.id, file: take.file, start: take.start, end: take.end, ...take.trimmed })),
    broll_missing: broll.filter((request) => request.source === "film" && !request.takes.length), broll,
    ready: videos.filter((video) => video.ready).map((video) => video.id)
  };
}

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const at = (take) => `${take.file} ${clock(take.start)}–${clock(take.end)}`;

/** The report as text: what matched, what a person must settle, what is still to film. */
export function formatIngest(report) {
  const lines = [`# Takes: ${report.assigned} of ${report.takes} assigned`, ""];
  for (const video of report.videos) {
    lines.push(`Video ${video.n} (${video.id}) ${video.title}: ${video.ready ? "every scene has a take" : "not complete"}`);
    for (const scene of video.scenes) lines.push(`  scene ${scene.n} (${scene.id})  ${scene.chosen.length ? `uses ${scene.chosen.join(" + ")}${scene.takes.length > scene.chosen.length ? ` of ${scene.takes.join(", ")}` : ""}` : "MISSING"}`);
  }
  if (report.ambiguous.length) {
    lines.push("", `## Ambiguous (${report.ambiguous.length}): settle each by hand`, "");
    for (const take of report.ambiguous) lines.push(`- ${take.id}  ${at(take)}  "${take.heard}"`, `  ${take.why}${take.candidates.length ? `; nearest: ${take.candidates.map((entry) => `${entry.video}/${entry.scene ?? `broll/${entry.broll}`} ${Math.round(entry.score * 100)}%`).join(", ")}` : ""}`);
  }
  if (report.unmatched.length) {
    lines.push("", `## Unmatched (${report.unmatched.length}): not used unless you assign them`, "");
    for (const take of report.unmatched) lines.push(`- ${take.id}  ${at(take)}  ${take.heard ? `"${take.heard}"` : "(no speech)"}`, `  ${take.why}`);
  }
  if (report.retakes?.length) {
    lines.push("", `## Started again inside a take (${report.retakes.length}): the attempt that says the scene best is kept`, "");
    for (const take of report.retakes) lines.push(`- ${take.id}  ${at(take)}  attempt ${take.kept} of ${take.count} kept`, ...take.dropped.map((attempt) => `  dropped ${clock(attempt.start)}–${clock(attempt.end)}  "${attempt.heard}"`));
  }
  if (report.trimmed?.length) {
    lines.push("", `## Cut off the ends (${report.trimmed.length}): words that are not the scene's`, "");
    for (const take of report.trimmed) lines.push(`- ${take.id}  ${at(take)}${take.before ? `  before: "${take.before}"` : ""}${take.after ? `  after: "${take.after}"` : ""}`);
  }
  if (report.missing.length) lines.push("", `## Still to film (${report.missing.length})`, "", ...report.missing.map((key) => `- ${key}`));
  if (report.broll_missing.length) lines.push("", `## B-roll still to film (${report.broll_missing.length})`, "", ...report.broll_missing.map((request) => `- video ${request.n}, b-roll ${request.slate_n}: ${request.what}`));
  const open = report.ambiguous.length + report.unmatched.length;
  lines.push("", open ? "Assign a take: launchclip shoot assign <block> <take> <video>/<scene> (or <video>/broll/<id>, or none), or use the Capture step of launchclip studio <block>." : "Nothing is waiting on you.",
    report.ready.length ? `Ready to make: ${report.ready.join(", ")}.` : "No filmed video has a take for every scene yet.");
  return `${lines.join("\n")}\n`;
}

/**
 * Settle one take by hand. target: "<video>/<scene>", "<video>/<scene>+<scene>",
 * "<video>/broll/<id>", or "none" (leave it out). mark: good | redo | pickup | null.
 * → the take as saved.
 */
export async function assignTake(blockPath, id, target, { mark } = {}) {
  const block = path.resolve(blockPath);
  const plan = await readPlan(block);
  const ledger = await readTakes(block);
  const take = ledger.takes.find((entry) => entry.id === id);
  if (!take) throw new Error(`no take ${id} in ${path.join(block, TAKES_FILE)} (takes: ${ledger.takes.map((entry) => entry.id).join(", ") || "none yet"})`);
  if (mark !== undefined) {
  if (mark !== null && !TAKE_MARKS.includes(mark)) throw new Error(`a take is marked ${TAKE_MARKS.join(", ")}, not "${mark}"`);
    take.mark = mark;
  }
  if (target !== undefined) {
    if (target === "none") Object.assign(take, { status: "unmatched", by: "hand", video: null, scenes: [], broll: null, score: 0, why: "left out by hand", candidates: [] });
    else {
      const [videoId, ...rest] = String(target).split("/");
      const video = plan.videos.find((entry) => entry.id === videoId && entry.kind === "filmed");
      if (!video) throw new Error(`"${target}": the block has no filmed video ${videoId} (filmed: ${plan.videos.filter((entry) => entry.kind === "filmed").map((entry) => entry.id).join(", ")})`);
      if (rest[0] === "broll") {
        const request = video.scenes.flatMap((scene) => scene.broll ?? []).find((entry) => entry.id === rest[1]);
        if (!request) throw new Error(`"${target}": video ${videoId} has no B-roll ${rest[1] ?? ""}`);
        Object.assign(take, { status: "assigned", by: "hand", video: video.id, scenes: [], broll: request.id, score: 1, why: null, candidates: [] });
      } else {
        const scenes = (rest[0] ?? "").split("+").filter(Boolean);
        const unknown = scenes.find((scene) => !video.scenes.some((entry) => entry.id === scene));
        if (!scenes.length || unknown || rest.length !== 1) throw new Error(`"${target}": video ${videoId} has scenes ${video.scenes.map((entry) => entry.id).join(", ")}`);
        Object.assign(take, { status: "assigned", by: "hand", video: video.id, scenes, broll: null, score: 1, why: null, candidates: [] });
      }
    }
  }
  await writeTakes(block, ledger);
  await writeFileAtomic(path.join(block, REPORT_FILE), formatIngest(takesReport(plan, ledger.takes, { block })));
  return take;
}

// What a browser's recorder hands over. Either is turned into a plain MP4 (H.264, AAC, a steady
// frame rate): a recorder's own file has no length or seek table written, and the edit needs both.
export const RECORDED_TYPES = Object.freeze({ "video/webm": ".webm", "video/mp4": ".mp4", "video/x-matroska": ".mkv", "video/quicktime": ".mov" });
export const STILL_TYPES = Object.freeze({ "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp" });
export const RECORDED_MAX_BYTES = 4e9;
const exists = (file) => stat(file).then(() => true, () => false);

async function toMp4(source, target) {
  await promisify(execFile)("ffmpeg", ["-v", "error", "-y", "-i", source, "-map", "0:v:0", "-map", "0:a:0?", "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", target], { maxBuffer: 8 * 1024 * 1024 });
}

// An upload streamed to a temporary file, then made the take's file: a still is kept as sent, a recording converted to MP4.
async function receive(body, target, { extension, still = false, convert = toMp4 }) {
  const upload = path.join(path.dirname(target), `.upload-${process.pid}-${Date.now()}${extension}`);
  try {
    let size = 0;
    const out = createWriteStream(upload);
    try {
      for await (const chunk of body) {
        size += chunk.length;
        if (size > RECORDED_MAX_BYTES) throw Object.assign(new Error("the take is too large to save"), { status: 413 });
        if (!out.write(chunk)) await new Promise((resolve) => out.once("drain", resolve));
      }
    } finally { await new Promise((resolve) => out.end(resolve)); }
    if (!size) throw Object.assign(new Error("the take is empty"), { status: 400 });
    try { await (still ? rename(upload, target) : (convert ?? toMp4)(upload, target)); } catch (error) {
      await rm(target, { force: true });
      // A recording that could not be converted is kept as sent, beside where it was going, so it can be looked at or saved by hand.
      const kept = error.code === "ENOENT" ? null : target.replace(/\.[^.]+$/, `.unreadable-${Date.now()}${extension}`);
      if (kept) await rename(upload, kept).catch(() => {});
      throw Object.assign(new Error(error.code === "ENOENT" ? "FFmpeg is not installed, so the take could not be saved in a form the edit reads (launchclip doctor)" : `the recording could not be read as video (${String(error.stderr ?? error.message).trim().split("\n").at(-1).slice(0, 160)}); it is kept as ${path.basename(kept)}`), { status: 422 });
    }
  } finally { await rm(upload, { force: true }); }
}

/**
 * The camera recorded with a screen take (Record screen + camera): saved beside the take as <take>.cam.mp4 and named on it,
 * with offset, where in the screen recording the camera starts (seconds). shoot make composes the two (src/screen_camera.js).
 * → the take as saved.
 */
export async function saveTakeCamera(blockPath, id, { type, offset = 0 }, body, adapters = {}) {
  const block = path.resolve(blockPath);
  const extension = RECORDED_TYPES[String(type ?? "").split(";")[0].trim().toLowerCase()];
  if (!extension) throw Object.assign(new Error(`a camera recording is ${Object.keys(RECORDED_TYPES).join(" or ")}, not "${type ?? ""}"`), { status: 415 });
  const at = Number(offset);
  if (!Number.isFinite(at) || Math.abs(at) > 60) throw Object.assign(new Error("offset is the seconds between the two recordings' starts, within a minute"), { status: 400 });
  const take = (await readTakes(block)).takes.find((entry) => entry.id === id);
  if (!take) throw Object.assign(new Error(`no take ${id}`), { status: 404 });
  if (take.source !== "studio" || !/\.mp4$/i.test(take.file)) throw Object.assign(new Error(`${id} is not a recording made in the studio`), { status: 400 });
  // A voice recorded again is a new file: the one before it is kept, never written over.
  let file = takeFile(block, take).replace(/\.[^.]+$/, ".cam.mp4");
  for (let n = 2; await stat(file).then(() => true, () => false); n += 1) file = takeFile(block, take).replace(/\.[^.]+$/, `.cam-${n}.mp4`);
  await receive(body, file, { extension, convert: adapters.convert });
  // Read again after the upload: other takes may have been saved meanwhile.
  const ledger = await readTakes(block), saved = ledger.takes.find((entry) => entry.id === id);
  if (!saved) { await rm(file, { force: true }); throw Object.assign(new Error(`take ${id} was removed`), { status: 404 }); }
  // A screen pass's voice (Add your voice) may run past the screen: the take runs to the voice's end, the screen held on its last frame.
  if (saved.pass === "screen") {
    // The screen's own length is kept: the card says how long the screen ran, whatever the voice's length.
    saved.screen_end ??= saved.end;
    const length = await (adapters.duration ?? (async (media) => Number((await probeMedia(media)).format?.duration) || 0))(file);
    if (length > 0) saved.end = round(Math.max(saved.start, at + length));
  }
  // A one-take recording holds several scenes' takes: the camera goes with each of them.
  const camera = { file: path.relative(block, file).split(path.sep).join("/"), offset: Math.round(at * 1000) / 1000 };
  for (const entry of ledger.takes) if (entry.file === saved.file && entry.source === "studio") entry.camera = camera;
  await writeTakes(block, ledger);
  return saved;
}

/**
 * Save a take recorded in the studio's teleprompter to the scene it was
 * recorded for. take: {video, scene, mark, type (the upload's Content-Type)};
 * body: a readable stream of the recording. The file's name is made here from
 * the plan's ids, never from what the browser sent.
 * adapters: {convert(source, target), duration(file)}
 * → the take as saved.
 */
export async function saveStudioTake(blockPath, { video: videoId, scene: sceneId, broll: brollId = null, mark = null, type, plan: given = null, pass = null }, body, adapters = {}) {
  const block = path.resolve(blockPath);
  // given: a video of its own (src/studio/single.js) has no shoot-plan.json; a screenshot or photo may stand in for one of its scenes.
  const plan = given ?? await readPlan(block);
  const video = plan.videos.find((entry) => entry.id === videoId && entry.kind === "filmed");
  // A file added to a B-roll request (a screen recording, say) is filed under it, as a scene's take is under its scene.
  const request = brollId ? video?.scenes.flatMap((entry) => entry.broll ?? []).find((entry) => entry.id === brollId) : null;
  const scene = brollId ? (request ? { id: request.id, lines: request.what } : null) : video?.scenes.find((entry) => entry.id === sceneId);
  if (!scene) throw Object.assign(new Error(brollId ? `the block has no B-roll ${videoId}/broll/${brollId}` : `the block has no filmed scene ${videoId}/${sceneId}`), { status: 404 });
  if (pass !== null && pass !== "screen") throw Object.assign(new Error('a take\'s pass is "screen" (the screen alone, its voice recorded after)'), { status: 400 });
  if (pass === "screen" && (brollId || video.style !== "screen-camera")) throw Object.assign(new Error("a screen pass is for a scene of a Screen + camera video"), { status: 400 });
  if (mark !== null && !TAKE_MARKS.includes(mark)) throw Object.assign(new Error(`a take is marked ${TAKE_MARKS.join(", ")}`), { status: 400 });
  const media = String(type ?? "").split(";")[0].trim().toLowerCase(), still = given ? STILL_TYPES[media] : null;
  const extension = still ?? RECORDED_TYPES[media];
  if (!extension) throw Object.assign(new Error(`a recorded take is ${Object.keys(given ? { ...RECORDED_TYPES, ...STILL_TYPES } : RECORDED_TYPES).join(" or ")}, not "${type ?? ""}"`), { status: 415 });
  const dir = path.join(block, TAKES_DIR);
  await mkdir(dir, { recursive: true });
  let n = 1;
  const kept = still ?? ".mp4";
  while (await exists(path.join(dir, `${video.id}-${scene.id}-${n}${kept}`))) n += 1;
  const target = path.join(dir, `${video.id}-${scene.id}-${n}${kept}`);
  await receive(body, target, { extension, still: Boolean(still), convert: adapters.convert });
  const seconds = still ? 0 : await (adapters.duration ?? (async (file) => Number((await probeMedia(file)).format?.duration) || 0))(target);
  const ledger = await readTakes(block);
  const take = { id: nextId(ledger.takes), file: path.relative(block, target).split(path.sep).join("/"), start: 0, end: round(seconds), source: "studio", slate: null, heard: brollId ? null : scene.lines.split(/\s+/).slice(0, 14).join(" "), mark, status: "assigned", by: "studio", video: video.id, scenes: brollId ? [] : [scene.id], broll: brollId ? request.id : null, score: 1, why: null, candidates: [], ...(pass ? { pass } : {}) };
  ledger.takes.push(take);
  await writeTakes(block, ledger);
  return take;
}

// A scene cut from a one-take recording keeps a little either side of its marks: the key press lands as the person starts or stops talking.
export const RUN_PAD = 0.4;

/**
 * One recording for many scenes (the studio's Record the video): the person stepped through the
 * scenes with the teleprompter and marked where each starts and ends. The recording is saved once
 * (takes/<video>-run-<n>.mp4) and each mark becomes a take of its scene on that file, padded by
 * RUN_PAD. marks: [{scene, start, end}] seconds into the recording; a scene marked twice keeps its
 * last mark. → the takes as saved, in the order of the marks.
 */
export async function saveStudioRun(blockPath, { video: videoId, marks, type }, body, adapters = {}) {
  const block = path.resolve(blockPath);
  const plan = await readPlan(block);
  const video = plan.videos.find((entry) => entry.id === videoId && entry.kind === "filmed");
  if (!video) throw Object.assign(new Error(`the block has no filmed video ${videoId}`), { status: 404 });
  const list = Array.isArray(marks) ? marks : [];
  const byScene = new Map();
  for (const mark of list) {
    const scene = video.scenes.find((entry) => entry.id === mark?.scene);
    const start = Number(mark?.start), end = Number(mark?.end);
    if (!scene) throw Object.assign(new Error(`${videoId} has no scene ${mark?.scene}`), { status: 400 });
    if (!(Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start)) throw Object.assign(new Error(`scene ${scene.id}'s mark must run forwards from 0 or later`), { status: 400 });
    byScene.delete(scene.id);
    byScene.set(scene.id, { scene, start, end });
  }
  if (!byScene.size) throw Object.assign(new Error("the recording has no scene marked"), { status: 400 });
  const extension = RECORDED_TYPES[String(type ?? "").split(";")[0].trim().toLowerCase()];
  if (!extension) throw Object.assign(new Error(`a recording is ${Object.keys(RECORDED_TYPES).join(" or ")}, not "${type ?? ""}"`), { status: 415 });
  const dir = path.join(block, TAKES_DIR);
  await mkdir(dir, { recursive: true });
  let n = 1;
  while (await exists(path.join(dir, `${video.id}-run-${n}.mp4`))) n += 1;
  const target = path.join(dir, `${video.id}-run-${n}.mp4`);
  await receive(body, target, { extension, convert: adapters.convert });
  const seconds = await (adapters.duration ?? (async (file) => Number((await probeMedia(file)).format?.duration) || 0))(target);
  const ledger = await readTakes(block);
  const file = path.relative(block, target).split(path.sep).join("/");
  const saved = [];
  // Padded toward a gap only: where two kept spans meet (or nearly), each stops at the middle, so a seam never plays twice.
  const byTime = [...byScene.values()].sort((a, b) => a.start - b.start);
  for (const { scene, start, end } of byScene.values()) {
    const i = byTime.findIndex((entry) => entry.scene === scene), before = byTime[i - 1], after = byTime[i + 1];
    const from = Math.max(0, start - RUN_PAD, before ? (before.end + start) / 2 : 0);
    const to = Math.min(seconds || end + RUN_PAD, end + RUN_PAD, after ? (end + after.start) / 2 : Infinity);
    const take = { id: nextId(ledger.takes), file, start: round(from), end: round(to), source: "studio", slate: null, heard: scene.lines.split(/\s+/).slice(0, 14).join(" "), mark: null, status: "assigned", by: "studio", video: video.id, scenes: [scene.id], broll: null, score: 1, why: null, candidates: [] };
    ledger.takes.push(take);
    saved.push(take);
  }
  await writeTakes(block, ledger);
  return saved;
}

/** Remove a take recorded in the studio, and its file. Footage from a camera is never deleted: leave it out instead. */
export async function removeStudioTake(blockPath, id) {
  const block = path.resolve(blockPath);
  const ledger = await readTakes(block);
  const take = ledger.takes.find((entry) => entry.id === id);
  if (!take) throw Object.assign(new Error(`no take ${id}`), { status: 404 });
  if (take.source !== "studio") throw Object.assign(new Error(`${id} is footage from a camera; it is not deleted here (assign it to none to leave it out)`), { status: 400 });
  ledger.takes = ledger.takes.filter((entry) => entry !== take);
  await writeTakes(block, ledger);
  // Another scene's take on the same one-take recording keeps the file.
  if (ledger.takes.some((entry) => entry.file === take.file)) return take;
  await rm(takeFile(block, take), { force: true });
  if (take.camera?.file) await rm(path.resolve(block, take.camera.file), { force: true });
  return take;
}
