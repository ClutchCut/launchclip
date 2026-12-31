// Experimental local plate provider for Bloodshot v0.1.1. The user prepares
// and reviews a native film first. We never compile, install, or execute code
// supplied by a storyboard/model; it can only select a pinned manifest entry.
import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

export const BLOODSHOT_VERSION = "0.1.1";
export const BLOOD_VERSION = "0.0.23";
const SCHEMA = "launchclip.bloodshot.v1";
const SHA = /^[a-f0-9]{64}$/;
const ID = /^[a-z][a-z0-9_-]{0,39}$/;
const PARAM = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const MAX_SOURCE = 2 * 1024 * 1024;
const MAX_BINARY = 128 * 1024 * 1024;
const MAX_MEDIA = 256 * 1024 * 1024;
const MAX_LOG = 256 * 1024;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const object = (value) => value != null && typeof value === "object" && !Array.isArray(value);
const expect = (condition, message) => { if (!condition) throw new Error(`Bloodshot: ${message}`); };
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function keys(doc, allowed, label) {
  expect(object(doc) && Object.keys(doc).every((key) => allowed.includes(key)), `${label} has unsupported fields`);
}

function localPath(root, relative) {
  expect(typeof relative === "string" && relative.length < 240 && !path.isAbsolute(relative) &&
    !relative.includes("\\") && !relative.includes(":") && relative.split("/").every((part) => /^[a-zA-Z0-9_.-]+$/.test(part) && part !== ".." && part !== "."), "paths must be local relative paths with no traversal");
  return path.join(root, relative);
}

// Require every component to stay within the approved directory: in
// particular a target/ symlink cannot redirect the local executable or data.
async function exactFile(root, relative, maxBytes, { executable = false } = {}) {
  const candidate = localPath(root, relative);
  expect(await realpath(candidate) === candidate, `${relative} must not use symlinks`);
  const info = await lstat(candidate);
  expect(info.isFile() && info.size > 0 && info.size <= maxBytes, `${relative} is not a supported nonempty file`);
  const bytes = await readFile(candidate);
  if (executable) {
    await access(candidate, constants.X_OK);
    const magic = bytes.subarray(0, 4).toString("hex");
    expect(["7f454c46", "cffaedfe", "feedfacf", "cafebabe", "bebafeca", "cafebabf", "bfbafeca"].includes(magic), `${relative} must be an ELF or Mach-O native film, not a script`);
  }
  return { file: candidate, digest: sha256(bytes) };
}

async function pinned(root, relative, digest, maxBytes, options) {
  expect(typeof digest === "string" && SHA.test(digest), `${relative} needs a lowercase SHA-256 digest`);
  const file = await exactFile(root, relative, maxBytes, options);
  expect(file.digest === digest, `${relative} changed since approval; review/rebuild and update its SHA-256`);
  return file.file;
}

function validateScene(scene) {
  keys(scene, ["id", "description", "source", "sourceSha256", "binary", "binarySha256", "inputs", "width", "height", "fps", "from", "to", "stillFrame", "shutterSamples", "spp", "parameters", "license", "transparent"], "scene");
  expect(typeof scene.id === "string" && ID.test(scene.id), "scene id must be a lowercase identifier");
  expect(typeof scene.description === "string" && scene.description.trim() && scene.description.length <= 500 && !/[\r\n\x00-\x1f]/.test(scene.description), `${scene.id}: a single-line visual description is required`);
  expect(typeof scene.source === "string" && scene.source.endsWith(".blood"), `${scene.id}: source must name a .blood file`);
  expect(scene.binary === `target/${scene.id}`, `${scene.id}: binary must be target/${scene.id}, built and approved locally`);
  expect([scene.width, scene.height].every((n) => integer(n, 64, 1920) && n % 2 === 0) && scene.width * scene.height <= 1920 * 1080, `${scene.id}: dimensions must be even and bounded to 1080p pixels`);
  expect(integer(scene.fps, 12, 60) && integer(scene.from, 0, 36000) && integer(scene.to, scene.from + 1, scene.from + scene.fps * 15), `${scene.id}: fps 12–60 and a half-open clip range of at most 15 seconds are required`);
  expect(integer(scene.stillFrame, scene.from, scene.to - 1), `${scene.id}: stillFrame must be inside the approved clip range`);
  expect(scene.shutterSamples == null || integer(scene.shutterSamples, 1, 8), `${scene.id}: shutterSamples must be 1–8`);
  expect(scene.transparent == null || typeof scene.transparent === "boolean", `${scene.id}: transparent must be a boolean (PNG only)`);
  expect(scene.spp == null || integer(scene.spp, 1, 128), `${scene.id}: spp must be 1–128`);
  const params = scene.parameters ?? {};
  expect(object(params) && Object.keys(params).length <= 16 && Object.entries(params).every(([key, value]) => PARAM.test(key) && typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e6), `${scene.id}: parameters must be bounded numeric values with simple names`);
  expect(scene.license == null || (typeof scene.license === "string" && scene.license.length <= 160 && !/[\r\n\x00-\x1f]/.test(scene.license)), `${scene.id}: invalid license`);
  expect(scene.inputs == null || (Array.isArray(scene.inputs) && scene.inputs.length <= 32), `${scene.id}: inputs must be a list of at most 32 explicitly pinned local assets`);
  for (const input of scene.inputs ?? []) keys(input, ["path", "sha256"], "input");
  return { ...scene, parameters: params, inputs: scene.inputs ?? [], shutterSamples: scene.shutterSamples ?? 1, spp: scene.spp ?? 8 };
}

async function checkScene(root, scene) {
  await pinned(root, scene.source, scene.sourceSha256, MAX_SOURCE);
  const binary = await pinned(root, scene.binary, scene.binarySha256, MAX_BINARY, { executable: true });
  for (const input of scene.inputs) await pinned(root, input.path, input.sha256, MAX_MEDIA);
  return binary;
}

/** Read a review-approved manifest at the Bloodshot checkout root. No process
 * is executed (including version probes). Declared versions are compatibility
 * pins, not evidence that arbitrary native binaries were built by that compiler.
 */
export async function loadBloodshotManifest(file) {
  expect(typeof file === "string" && file.trim(), "an explicit --bloodshot-manifest path is required");
  const resolved = path.resolve(file);
  const root = await realpath(path.dirname(resolved));
  const relative = path.basename(resolved);
  await exactFile(root, relative, 128 * 1024);
  const bytes = await readFile(path.join(root, relative));
  let doc;
  try { doc = JSON.parse(bytes.toString("utf8")); } catch { throw new Error("Bloodshot: manifest must be JSON"); }
  keys(doc, ["schemaVersion", "bloodshotVersion", "bloodVersion", "timeoutMs", "scenes"], "manifest");
  expect(doc.schemaVersion === SCHEMA && doc.bloodshotVersion === BLOODSHOT_VERSION && doc.bloodVersion === BLOOD_VERSION,
    `manifest must declare ${SCHEMA}, Bloodshot ${BLOODSHOT_VERSION} and Blood ${BLOOD_VERSION}`);
  const timeoutMs = doc.timeoutMs ?? 120000;
  expect(integer(timeoutMs, 1000, 600000), "timeoutMs must be 1–600 seconds");
  expect(Array.isArray(doc.scenes) && doc.scenes.length > 0 && doc.scenes.length <= 12, "manifest needs 1–12 approved scenes");
  const scenes = doc.scenes.map(validateScene);
  expect(new Set(scenes.map((scene) => scene.id)).size === scenes.length, "duplicate scene ids");
  for (const scene of scenes) await checkScene(root, scene);
  return { root, manifestSha256: sha256(bytes), timeoutMs, scenes, bloodshotVersion: doc.bloodshotVersion, bloodVersion: doc.bloodVersion };
}

function cleanEnv(env) {
  // Do not forward API credentials, arbitrary loader injection variables, or
  // upstream BLOODSHOT_* overrides. Configuration lives in the manifest.
  return Object.fromEntries(["PATH", "HOME", "TMPDIR", "LANG", "LC_ALL", "XDG_DATA_HOME", "XDG_RUNTIME_DIR", "DISPLAY", "WAYLAND_DISPLAY"].filter((key) => env[key] != null).map((key) => [key, String(env[key])]));
}

/** Fixed argv and a bounded Unix process group (including encoder children).
 * The native program remains trusted code, not sandboxed by this module.
 */
export function runBloodshotProcess(file, args, { cwd, env, timeoutMs, signal } = {}) {
  expect(["darwin", "linux"].includes(process.platform), "experimental provider currently supports macOS and Linux only");
  if (signal?.aborted) return Promise.reject(new Error("Bloodshot: render cancelled"));
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { cwd, env, shell: false, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    const stdout = [], stderr = [];
    let size = 0, done = false, timer;
    const finish = (error, result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      if (error) {
        try { if (child.pid) process.kill(-child.pid, "SIGKILL"); } catch {}
        child.stdout.destroy(); child.stderr.destroy();
        reject(error);
      } else resolve(result);
    };
    const cancel = () => finish(new Error("Bloodshot: render cancelled"));
    timer = setTimeout(() => finish(new Error(`Bloodshot: command exceeded ${timeoutMs} ms`)), timeoutMs);
    signal?.addEventListener("abort", cancel, { once: true });
    if (signal?.aborted) cancel();
    for (const [stream, chunks] of [[child.stdout, stdout], [child.stderr, stderr]]) stream.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_LOG) finish(new Error("Bloodshot: command output exceeded limit"));
      else chunks.push(chunk);
    });
    child.once("error", (error) => finish(new Error(`Bloodshot: could not start command (${error.code ?? "error"})`)));
    child.once("close", (code, signalName) => {
      if (code !== 0) finish(new Error(`Bloodshot: command failed (${signalName ?? code})`));
      else finish(null, { stdout: Buffer.concat(stdout).toString("utf8"), stderr: Buffer.concat(stderr).toString("utf8") });
    });
  });
}

function fpsOf(stream) {
  const [a, b] = String(stream.avg_frame_rate ?? "").split("/").map(Number);
  return a / b;
}

async function inspectMedia(file, scene, kind, { run, cwd, env, signal }) {
  const info = await lstat(file);
  expect(info.isFile() && !info.isSymbolicLink() && info.size > 0 && info.size <= MAX_MEDIA && await realpath(file) === file, "renderer did not produce a valid local media file");
  const probe = await run("ffprobe", ["-v", "error", "-protocol_whitelist", "file,pipe", "-f", kind === "image" ? "png_pipe" : "mov", "-show_streams", "-show_format", "-of", "json", file], { cwd, env, timeoutMs: 15000, signal });
  let data;
  try { data = JSON.parse(probe.stdout); } catch { throw new Error("Bloodshot: invalid media probe"); }
  const streams = data.streams ?? [];
  const video = streams.filter((stream) => stream.codec_type === "video");
  expect(video.length === 1 && video[0].width === scene.width && video[0].height === scene.height, "rendered media has the wrong dimensions or video streams");
  const track = video[0];
  if (kind === "image") expect(track.codec_name === "png" && streams.length === 1, "expected a PNG still");
  else {
    expect(track.codec_name === "h264" && String(data.format?.format_name ?? "").split(",").includes("mp4"), "expected an H.264 MP4 clip");
    expect(Math.abs(fpsOf(track) - scene.fps) < 0.001, "rendered clip has the wrong frame rate");
    const seconds = Number(track.duration ?? data.format?.duration);
    expect(Number.isFinite(seconds) && Math.abs(seconds - (scene.to - scene.from) / scene.fps) <= 1 / scene.fps + 0.01, "rendered clip has the wrong duration");
    if (track.nb_frames != null && track.nb_frames !== "N/A") expect(Number(track.nb_frames) === scene.to - scene.from, "rendered clip has the wrong frame count");
  }
  let alpha;
  if (scene.transparent) {
    // Decode the actual alpha plane. A supported pixel format alone is not
    // proof that a rendered scene has any transparent content.
    expect(kind === "image" && ["rgba","rgba64be","ya8","ya16be"].includes(track.pix_fmt), "transparent still requires decoded PNG alpha");
    const plane = path.join(cwd, "alpha.raw");
    await run("ffmpeg", ["-v","error","-xerror","-nostdin","-protocol_whitelist","file,pipe","-f","png_pipe","-i",file,"-vf","alphaextract,format=gray","-frames:v","1","-f","rawvideo","-n",plane], { cwd, env, timeoutMs: 15000, signal });
    const stats = await lstat(plane);
    expect(stats.isFile() && stats.size === scene.width * scene.height && await realpath(plane) === plane,"invalid decoded alpha plane");
    const bytes = await readFile(plane);
    let transparent = 0, opaque = 0, partial = 0, min = 255, max = 0;
    for (const value of bytes) {
      if (value === 0) transparent++; else if (value === 255) opaque++; else partial++;
      min = Math.min(min,value); max = Math.max(max,value);
    }
    await rm(plane);
    expect(transparent > 0 && opaque + partial > 0, "transparent still must contain both clear and visible pixels (opaque or empty alpha is not a cut-out)");
    alpha = { verified: true, min, max, transparent, opaque, partial };
  }
  return { ...(alpha ? { alpha } : {}), bytes: info.size, codec: track.codec_name, width: track.width, height: track.height, ...(kind === "video" ? { fps: fpsOf(track), duration: Number(track.duration ?? data.format.duration), audio: streams.some((stream) => stream.codec_type === "audio") } : {}) };
}

async function uniqueOutput(project, subdir) {
  const root = await realpath(project);
  let current = root;
  for (const component of subdir) {
    expect(ID.test(component), "invalid output subdirectory");
    current = path.join(current, component);
    await mkdir(current).catch((error) => { if (error.code !== "EEXIST") throw error; });
    expect((await lstat(current)).isDirectory() && await realpath(current) === current, "output must not use symlinks");
  }
  return mkdtemp(path.join(current, "render-"));
}

/** Render a single allowlisted still/clip. Work is saved under a fresh
 * output directory, never overwriting an existing media asset or receipt.
 */
export async function renderBloodshotScene(config, id, kind, { project, subdir = [], env = process.env, run = runBloodshotProcess, signal } = {}) {
  const scene = config.scenes.find((item) => item.id === id);
  expect(scene && ["image", "video"].includes(kind), "select an approved scene and image or video");
  expect(!scene.transparent || kind === "image", "transparent Bloodshot scenes support verified PNG stills only; alpha video is not supported");
  const binary = await checkScene(config.root, scene);
  const out = await uniqueOutput(project, subdir);
  const file = path.join(out, kind === "image" ? "still.png" : "clip.mp4");
  const settings = ["--size", `${scene.width}x${scene.height}`, "--fps", String(scene.fps), "--scale", "1", "--shutter-samples", String(scene.shutterSamples),
    ...Object.entries(scene.parameters).sort(([a], [b]) => a.localeCompare(b)).flatMap(([key, value]) => ["--set", `${key}=${value}`])];
  const argv = kind === "image" ? ["--still", file, "--at", `f${scene.stillFrame}`, ...(scene.transparent ? ["--transparent"] : []), ...settings]
    : ["-o", file, "--preset", "master", "--from", `f${scene.from}`, "--to", `f${scene.to}`, ...settings];
  const processEnv = { ...cleanEnv(env), BLOODSHOT_SPP: String(scene.spp) };
  const start = performance.now();
  try {
    await run(binary, argv, { cwd: config.root, env: processEnv, timeoutMs: config.timeoutMs, signal });
    const renderMs = Math.round(performance.now() - start);
    let media = await inspectMedia(file, scene, kind, { run, cwd: out, env: cleanEnv(env), signal });
    let delivered = file;
    // A plate is pictures only. Drop native audio without re-encoding video.
    if (media.audio) {
      delivered = path.join(out, "silent.mp4");
      await run("ffmpeg", ["-v", "error", "-nostdin", "-protocol_whitelist", "file,pipe", "-f", "mov", "-i", file, "-map", "0:v:0", "-c:v", "copy", "-an", "-n", delivered], { cwd: out, env: cleanEnv(env), timeoutMs: 30000, signal });
      media = await inspectMedia(delivered, scene, kind, { run, cwd: out, env: cleanEnv(env), signal });
      expect(!media.audio, "could not produce a silent plate");
      await rm(file);
    }
    // A container/header alone does not prove that the pictures decode.
    await run("ffmpeg", ["-v", "error", "-xerror", "-nostdin", "-protocol_whitelist", "file,pipe", "-f", kind === "image" ? "png_pipe" : "mov", "-i", delivered, "-map", "0:v:0", "-f", "null", "-"], { cwd: out, env: cleanEnv(env), timeoutMs: 30000, signal });
    const receiptFile = path.join(out, "receipt.json");
    const receipt = {
      schema_version: "launchclip.bloodshot-render.v1", status: "checked", scene: id, kind,
      declared_bloodshot_version: config.bloodshotVersion, declared_blood_version: config.bloodVersion,
      manifest_sha256: config.manifestSha256, source_sha256: scene.sourceSha256, binary_sha256: scene.binarySha256,
      file: path.basename(delivered), output_sha256: sha256(await readFile(delivered)), media,
      settings: { ...(scene.transparent ? { transparent: true } : {}), width: scene.width, height: scene.height, fps: scene.fps, from: scene.from, to: scene.to, stillFrame: scene.stillFrame, spp: scene.spp, shutterSamples: scene.shutterSamples, parameters: scene.parameters, preset: kind === "video" ? "master" : null },
      native_render_ms: renderMs, total_checked_ms: Math.round(performance.now() - start),
      platform: process.platform, arch: process.arch, compile_included: false, cost_usd: 0
    };
    await writeFile(receiptFile, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
    return {
      kind, file: delivered, description: scene.description, ...(kind === "video" ? { duration: media.duration } : {}),
      source: { provider: "bloodshot", id, generated: true, synthetic: true, ...(media.alpha?.verified ? { alpha: "verified-png" } : {}), ...(scene.license ? { license: scene.license } : {}), binary_sha256: scene.binarySha256, manifest_sha256: config.manifestSha256, receipt: path.relative(await realpath(project), receiptFile), output_sha256: receipt.output_sha256 },
      receipt
    };
  } catch (error) {
    await rm(out, { recursive: true, force: true });
    throw error;
  }
}

export const bloodshotCatalogue = (config) => [
  "Approved synthetic Bloodshot scenes (not factual evidence):",
  ...config.scenes.map((scene) => `- bloodshot:${scene.id}: ${scene.description} (${scene.width}x${scene.height}, ${scene.transparent ? "transparent PNG still only; request image in an upper-track clip with fit: contain and alpha: true" : `${(scene.to - scene.from) / scene.fps}s`})`),
  "When an approved authored shot fits, request its exact bloodshot:id as the entire shows value; do not invent ids. Use clip with fit: contain to preserve the authored camera, or cover for deliberate reframing; layer typography and UI on higher HTML tracks. Keep source handles for transitions. The manifest alone controls code, camera parameters, and frame ranges. If none fits, design the scene without Bloodshot."
].join("\n");

export function createBloodshotAssetProvider(config, { project, env, notice = () => {}, run } = {}) {
  let tail = Promise.resolve(), closed = false, attempts = 0;
  const active = new AbortController(), cache = new Map();
  return {
    concurrency: 1,
    async findShot(request, { signal } = {}) {
      if (closed || signal?.aborted) return null;
      const id = /^bloodshot:([a-z][a-z0-9_-]{0,39})$/.exec(String(request?.shows ?? "").trim())?.[1];
      const scene = config.scenes.find((item) => item.id === id);
      if (!scene || (request?.role === "background")) return null; // never invent a path or asset
      const kind = request.type === "video" ? "video" : request.still || request.type === "image" ? "image" : "video";
      if (scene.transparent && kind !== "image") return null;
      if (kind === "video" && request.duration > (scene.to - scene.from) / scene.fps + 0.001) return null;
      const key = `${id}:${kind}`;
      if (!cache.has(key)) {
        const job = tail.then(async () => {
          if (closed || signal?.aborted || attempts >= 12) return null;
          attempts += 1;
          try {
            const combined = signal ? AbortSignal.any([signal, active.signal]) : active.signal;
            const shot = await renderBloodshotScene(config, id, kind, { project, subdir: ["qa", "bloodshot"], env, run, signal: combined });
            notice(`Bloodshot: rendered and checked ${id} (${shot.receipt.native_render_ms} ms)`);
            return shot;
          } catch (error) {
            notice(`Bloodshot: ${id} unavailable (${error.message}); use the existing planner fallback`);
            return null;
          }
        });
        cache.set(key, job);
        tail = job.catch(() => {});
      }
      return cache.get(key);
    },
    async close() { closed = true; active.abort(); await tail; }
  };
}

export async function bloodshotDoctor(file, { env = process.env, run = runBloodshotProcess } = {}) {
  const config = await loadBloodshotManifest(file);
  const options = { cwd: config.root, env: cleanEnv(env), timeoutMs: 5000 };
  for (const name of ["ffmpeg", "ffprobe"]) await run(name, ["-version"], options);
  return { status: "prepared", declared_bloodshot_version: config.bloodshotVersion, declared_blood_version: config.bloodVersion,
    manifest_sha256: config.manifestSha256, scenes: config.scenes.map(({ id, description, width, height, fps }) => ({ id, description, width, height, fps })),
    ffmpeg: true, ffprobe: true, native_render_verified: false };
}

export async function runBloodshotCommand(action, file, flags, { env = process.env } = {}) {
  if (action === "doctor") return bloodshotDoctor(file, { env });
  expect(action === "render", "use bloodshot doctor <manifest> or render <manifest>");
  expect(typeof flags.out === "string" && typeof flags.scene === "string" && ["image", "video"].includes(flags.kind), "render requires --out <directory> --scene <id> --kind image|video");
  const config = await loadBloodshotManifest(file);
  const project = path.resolve(flags.out);
  await mkdir(project, { recursive: true });
  return renderBloodshotScene(config, flags.scene, flags.kind, { project, env });
}
