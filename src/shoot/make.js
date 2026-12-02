// launchclip shoot make <block>: every video of the block through launchclip
// make, a few at a time. A filmed video's chosen takes are joined in scene
// order into one recording, which make edits and builds on (the footage-led
// lane); a faceless video's script is voiced as written and make builds on the
// voiceover. Renders, local models and the voice wait their turn in the
// machine queue inside make. Nothing starts when the disk cannot hold the
// block, or for a video whose footage is not settled.
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, link, mkdir, readFile, readdir, rename, rm, stat, statfs } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { writeFileAtomic } from "../atomic_write.js";
import { resolveSlots } from "../capacity.js";
import { probeMedia } from "../media_trim.js";
import { PACKAGE_ROOT } from "../runtime_paths.js";
import { StorageError } from "../storage_check.js";
import { VIDEOS_DIR, readPlan } from "./block.js";
import { cropFit, framingNote, shownSize } from "./framing.js";
import { composeScreenCamera, frameCamera } from "../screen_camera.js";
import { readTakes, takeFile, takesReport } from "./takes.js";

const run = promisify(execFile);
// What a block needs free before it starts: each video's project (its plan,
// audio, frames and draft; a short one measures about 0.25 GB), a filmed
// video's footage twice over (the joined recording and its edit), and room
// for the machine's own temporary files.
export const MAKE_SPACE = Object.freeze({ VIDEO_GB: 0.4, FOOTAGE_COPIES: 2, RESERVE_GB: 2 });
const GB = 1e9;
const RENDER = /\.(mp4|mov|webm)$/i;
const gb = (bytes) => (bytes / GB).toFixed(1);

export const videoDir = (block, id) => path.join(block, VIDEOS_DIR, id);

/** The newest render of a video's project, or null. */
export async function latestRender(project) {
  const dir = path.join(project, "renders");
  const found = [];
  for (const name of await readdir(dir).catch(() => [])) if (!name.startsWith(".") && RENDER.test(name)) found.push({ file: path.join(dir, name), at: (await stat(path.join(dir, name))).mtimeMs });
  return found.sort((a, b) => b.at - a.at)[0]?.file ?? null;
}

/**
 * Each video of the block and whether it can be made:
 * [{id, n, title, kind, format, state: "ready"|"waiting"|"made", why, segments, broll, inputs}]
 * segments: the take ranges to join, in scene order.
 */
export async function blockVideos(block, plan, takes) {
  const report = takesReport(plan, takes);
  const byId = new Map(takes.map((take) => [take.id, take]));
  const out = [];
  for (const [index, video] of plan.videos.entries()) {
    const project = videoDir(block, video.id);
    const entry = { id: video.id, n: index + 1, title: video.title, kind: video.kind, format: video.format, project, state: "ready", why: null, segments: [], broll: [], inputs: "", render: null, stale: false };
    if (video.kind === "filmed") {
      const mine = report.videos.find((item) => item.id === video.id);
      const missing = mine.scenes.filter((scene) => !scene.chosen.length).map((scene) => scene.id);
      const unsure = report.ambiguous.filter((take) => take.candidates.some((candidate) => candidate.video === video.id)).map((take) => take.id);
      if (missing.length) Object.assign(entry, { state: "waiting", why: `no take yet for ${missing.length === 1 ? "scene" : "scenes"} ${missing.join(", ")}` });
      else if (unsure.length) Object.assign(entry, { state: "waiting", why: `${unsure.join(", ")} may belong to it: settle ${unsure.length === 1 ? "it" : "them"} first (launchclip shoot assign)` });
      // A take that holds several scenes is used once, where its first scene falls.
      const ids = [...new Set(mine.scenes.flatMap((scene) => scene.chosen))];
      // A screen + camera take carries its camera recording: {file, offset (s into the screen recording where it starts)}.
      // A scene said to camera in a Screen + camera video is framed full, not put in the window.
      const toCamera = new Set(video.scenes.filter((scene) => scene.to_camera).map((scene) => scene.id));
      entry.segments = ids.map((id) => byId.get(id)).map((take) => ({ take: take.id, file: takeFile(block, take), start: take.start, end: take.end, ...(take.scenes.length && take.scenes.every((scene) => toCamera.has(scene)) ? { to_camera: true } : {}), ...(take.camera?.file ? { camera: { file: path.resolve(block, take.camera.file), offset: Number(take.camera.offset) || 0 } } : {}) }));
      entry.broll = video.scenes.flatMap((scene) => scene.broll ?? []).map((request) => ({ ...request, takes: takes.filter((take) => take.status === "assigned" && take.video === video.id && take.broll === request.id).map((take) => ({ take: take.id, file: takeFile(block, take), start: take.start, end: take.end })) }));
    }
    // What the last make was given. A video is made again only when this changes.
    entry.inputs = createHash("sha256").update(JSON.stringify([video.script, video.title, video.hook, video.format, entry.segments, entry.broll])).digest("hex").slice(0, 16);
    const made = await readFile(path.join(project, "shoot", "made.json"), "utf8").then(JSON.parse, () => null);
    entry.render = await latestRender(project);
    if (entry.state === "ready" && entry.render && made?.inputs === entry.inputs) entry.state = "made";
    entry.stale = Boolean(made && made.inputs !== entry.inputs);
    out.push(entry);
  }
  return out;
}

/** The bytes a list of videos needs free, with how the figure is made up. */
export async function spaceNeeded(videos) {
  let footage = 0;
  const seen = new Map();
  for (const video of videos) for (const segment of [...video.segments, ...video.broll.flatMap((request) => request.takes)]) {
    if (!seen.has(segment.file)) seen.set(segment.file, await Promise.all([stat(segment.file).then((info) => info.size, () => 0), probeMedia(segment.file).then((probe) => Number(probe.format?.duration) || 0, () => 0)]));
    const [size, duration] = seen.get(segment.file);
    // The share of the file this take spans.
    footage += duration > 0 ? size * Math.min(1, Math.max(0, segment.end - segment.start) / duration) : size;
  }
  const bytes = videos.length * MAKE_SPACE.VIDEO_GB * GB + footage * MAKE_SPACE.FOOTAGE_COPIES + MAKE_SPACE.RESERVE_GB * GB;
  return { bytes, footage_bytes: footage, why: `${videos.length} ${videos.length === 1 ? "video" : "videos"} at ${MAKE_SPACE.VIDEO_GB} GB, ${gb(footage)} GB of footage ${MAKE_SPACE.FOOTAGE_COPIES} times over, ${MAKE_SPACE.RESERVE_GB} GB spare` };
}

/**
 * Join take ranges into one file, in order. Clips from different setups can
 * differ in size and rate, so every range is drawn into the first one's frame.
 */
export async function joinTakes(segments, outFile, adapters = {}) {
  const exec = adapters.run ?? run;
  const first = await (adapters.probe ?? probeMedia)(segments[0].file);
  const video = first.streams?.find((stream) => stream.codec_type === "video" && stream.disposition?.attached_pic !== 1);
  const inputs = segments.flatMap((segment) => ["-ss", String(segment.start), "-to", String(segment.end), "-i", segment.file]);
  await mkdir(path.dirname(outFile), { recursive: true });
  const partial = `${outFile}.part${path.extname(outFile)}`;
  const sound = segments.map((_, index) => `[${index}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a${index}]`);
  let filter, map;
  if (video) {
    // The frame as it is shown: a phone writes upright video as a turned one with a rotation tag.
    const turned = Math.abs(Number(video.side_data_list?.find((entry) => entry.rotation !== undefined)?.rotation ?? video.tags?.rotate ?? 0)) % 180 === 90;
    const [width, height] = (turned ? [video.height, video.width] : [video.width, video.height]).map((value) => value - (value % 2));
    const rate = /^\d+\/\d+$/.test(video.avg_frame_rate ?? "") && !video.avg_frame_rate.startsWith("0/") ? video.avg_frame_rate : "30";
    filter = [...segments.map((_, index) => `[${index}:v:0]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${rate},format=yuv420p[v${index}]`), ...sound, `${segments.map((_, index) => `[v${index}][a${index}]`).join("")}concat=n=${segments.length}:v=1:a=1[v][a]`].join(";");
    map = ["-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"];
  } else {
    filter = [...sound, `${segments.map((_, index) => `[a${index}]`).join("")}concat=n=${segments.length}:v=0:a=1[a]`].join(";");
    map = ["-map", "[a]", "-c:a", "aac", "-b:a", "192k"];
  }
  try {
    await exec("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", filter, ...map, partial], { maxBuffer: 8 * 1024 * 1024 });
    await rename(partial, outFile);
  } finally { await rm(partial, { force: true }); }
  return { file: outFile, video: Boolean(video) };
}

const slug = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

// The video's assets folder: what make is given. → the make arguments after the prompt.
async function prepare(block, plan, entry, adapters) {
  const video = plan.videos.find((item) => item.id === entry.id);
  const assets = path.join(entry.project, "assets"), work = path.join(entry.project, "shoot");
  await mkdir(assets, { recursive: true });
  await mkdir(work, { recursive: true });
  const brief = [`# ${video.title}`, "", video.hook ? `Hook: ${video.hook}` : null, `Format: ${video.format}.`];
  const args = [];
  if (video.kind === "filmed") {
    // Screen + camera: each take is composed into the look first (screen in its window, the camera in its bubble, the zooms), then joined.
    const segments = video.style === "screen-camera" ? await composedTakes(entry, adapters, adapters.aspect ?? plan.aspect) : entry.segments;
    if (video.style === "screen-camera") brief.push("", "Editing style: screen-camera (set editing_style \"screen-camera\" in storyboard.json). recording.mp4 is already the whole look: the screen in a rounded window, the camera in a bubble bottom right, zooms in the footage. Add no camera moves; keep the bubble's corner clear.");
    const joined = await (adapters.join ?? joinTakes)(segments, path.join(assets, segments.every((segment) => /\.(mp3|m4a|wav|aac)$/i.test(segment.file)) ? "recording.m4a" : "recording.mp4"));
    brief.push("", `The presenter says the script to camera in ${path.basename(joined.file)}: it is the base of the video, slates and spare takes already removed.`);
    // A recording that does not have the video's shape: how much a crop keeps, where the head is, and whether to crop at all.
    const aspect = adapters.aspect ?? plan.aspect ?? null;
    const frame = joined.video && aspect ? shownSize(await (adapters.probe ?? probeMedia)(joined.file).catch(() => null)) : null;
    if (frame) {
      const first = cropFit(frame, aspect);
      const head = first.fits ? null : await (adapters.subjectHead ?? subjectHead)(joined.file).catch(() => null);
      const fit = cropFit(frame, aspect, head);
      const note = framingNote(path.basename(joined.file), frame, aspect, fit);
      await writeFileAtomic(path.join(work, "framing.json"), `${JSON.stringify({ recording: path.basename(joined.file), frame, aspect, ...fit }, null, 2)}\n`);
      if (note) { brief.push("", note); entry.framing = note; }
    }
    // B-roll from an earlier make that is no longer assigned must not stay beside the recording.
    for (const name of await readdir(assets)) if (name.startsWith("broll-")) await rm(path.join(assets, name), { force: true });
    for (const request of entry.broll) {
      const names = [];
      for (const [index, take] of request.takes.entries()) {
        const name = `broll-${slug(request.what)}${request.takes.length > 1 ? `-${index + 1}` : ""}${path.extname(take.file).toLowerCase()}`;
        // The clip is used whole when the take is the whole file; a slated piece of a longer file is cut out.
        const whole = take.start < 0.05 && !entry.segments.some((segment) => segment.file === take.file) && !request.takes.some((other) => other !== take && other.file === take.file);
        if (whole) { await rm(path.join(assets, name), { force: true }); await link(take.file, path.join(assets, name)).catch(() => copyFile(take.file, path.join(assets, name))); } else await (adapters.join ?? joinTakes)([take], path.join(assets, name));
        names.push(name);
      }
      const what = request.what.replace(/[.!]+$/, ""), why = request.why.replace(/[.!]+$/, "");
      brief.push(request.source === "draw" ? `- Under "${request.under}", draw: ${what} (${why}).`
        : names.length ? `- Under "${request.under}", cut to ${names.join(" or ")}: ${what} (${why}).`
          : `- Under "${request.under}" the plan asked for B-roll (${what}; ${why}) and none was filmed${request.source === "library" ? "; use footage from the library if it has some" : ""}: support the line with graphics instead.`);
    }
  } else {
    // The script as written becomes the voiceover; make builds the pictures on it and writes no script of its own.
    const narration = path.join(work, "voiceover.json");
    const code = await adapters.exec(process.execPath, [path.join(PACKAGE_ROOT, "bin", "launchclip.js"), "voice", "--text", video.script, "--out", narration, ...adapters.voiceFlags], { cwd: block, label: `${entry.id} voice` });
    if (code !== 0 || !existsSync(narration)) throw new Error(`the voiceover could not be made (launchclip voice exited ${code})`);
    await rm(path.join(assets, "voiceover.wav"), { force: true });
    await link(path.join(work, "voiceover.wav"), path.join(assets, "voiceover.wav")).catch(() => copyFile(path.join(work, "voiceover.wav"), path.join(assets, "voiceover.wav")));
    brief.push("", "Faceless: voiceover.wav is the narration, the script as written. No presenter; pictures and graphics carry it.");
    args.push("--base-transcript", narration, "--base-edited");
  }
  await writeFileAtomic(path.join(assets, "brief.md"), `${brief.filter((line) => line !== null).join("\n")}\n`);
  return ["--assets", assets, "--out", entry.project, "--format", video.format, ...args];
}

/**
 * Each take of a screen + camera video composed into the look (src/screen_camera.js), in shoot/screen-camera/<take>.mp4;
 * a composed file newer than its recordings is used again. → the segments, on the composed files.
 */
async function composedTakes(entry, adapters, aspect) {
  const dir = path.join(entry.project, "shoot", "screen-camera");
  await mkdir(dir, { recursive: true });
  const out = [];
  for (const segment of entry.segments) {
    // Composed once a recording: the scenes of a one-take recording are spans of the same file, cut by join.
    const file = path.join(dir, `${path.basename(path.dirname(segment.file))}-${path.basename(segment.file).replace(/\.[^.]+$/, "")}.mp4`);
    const made = await stat(file).then((info) => info.mtimeMs, () => 0);
    const sources = await Promise.all([segment.file, segment.camera?.file].filter(Boolean).map((source) => stat(source).then((info) => info.mtimeMs)));
    if (segment.to_camera) {
      // Said to camera: the face full frame. A take recorded as screen + camera keeps its face in the camera file, offset from the screen's clock.
      const face = segment.camera?.file ?? segment.file, shift = segment.camera ? segment.camera.offset : 0;
      const framed = path.join(dir, `camera-${path.basename(face).replace(/\.[^.]+$/, "")}.mp4`);
      const stale = !(await stat(framed).then((info) => info.mtimeMs, () => 0) > (await stat(face)).mtimeMs);
      if (stale && !out.some((done) => done.file === framed)) await (adapters.frame ?? frameCamera)({ camera: face, out: framed, aspect: aspect === "9:16" ? "9:16" : "16:9" });
      out.push({ ...segment, file: framed, start: Math.max(0, segment.start - shift), end: Math.max(0, segment.end - shift) });
      continue;
    }
    if (!(made > Math.max(...sources)) && !out.some((done) => done.file === file)) await (adapters.compose ?? composeScreenCamera)({ screen: segment.file, camera: segment.camera?.file ?? null, offset: segment.camera?.offset ?? 0, out: file, aspect: aspect === "9:16" ? "9:16" : "16:9" }, { head: (camera) => (adapters.subjectHead ?? subjectHead)(camera) });
    out.push({ ...segment, file });
  }
  return out;
}

// The presenter's head in a recording, as shares of the frame, from the local subject probe; null when there is no person or no probe.
async function subjectHead(file) {
  const { stdout } = await run(process.execPath, [path.join(PACKAGE_ROOT, "bin", "launchclip.js"), "subject", "probe", file, "--json"], { maxBuffer: 16 * 1024 * 1024 });
  const report = JSON.parse(stdout.slice(stdout.indexOf("{"), stdout.lastIndexOf("}") + 1));
  return report.usable && report.head ? report.head : null;
}

function spawned(command, args, { cwd, label, log }) {
  return new Promise((resolve) => {
    // make says what it is doing on stderr; its report (stdout) is in the project's MAKE.json, and the progress lines are for programs.
    const child = spawn(command, args, { cwd, stdio: ["ignore", "ignore", "pipe"] });
    child.stderr.on("data", (chunk) => { for (const line of String(chunk).split("\n")) if (line.trim() && !line.startsWith("launchclip:progress")) log(`${label}: ${line.trim()}`); });
    child.on("error", (error) => { log(`${label}: ${error.message}`); resolve(127); });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

/**
 * Make the block. options: {only: [ids], jobs, makeFlags: [...], voiceFlags: [...], again, prepare (stop before launchclip make)}.
 * adapters: {exec(command, args, {cwd, label}) → exit code, freeBytes(dir), join, log}.
 * → {block, made: [{id, render}], waiting: [{id, why}], failed: [{id, why}], already: [ids]}
 */
export async function makeBlock(blockPath, options = {}, adapters = {}) {
  const block = path.resolve(blockPath);
  const plan = await readPlan(block);
  const log = adapters.log ?? (() => {});
  const unknown = (options.only ?? []).filter((id) => !plan.videos.some((video) => video.id === id));
  if (unknown.length) throw new Error(`--only ${unknown.join(",")}: the block's videos are ${plan.videos.map((video) => video.id).join(", ")}`);
  const all = (await blockVideos(block, plan, (await readTakes(block)).takes)).filter((video) => !options.only?.length || options.only.includes(video.id));
  const report = { block, made: [], prepared: [], planned: [], waiting: all.filter((video) => video.state === "waiting").map(({ id, why }) => ({ id, why })), failed: [], already: [] };
  const work = [];
  for (const video of all) {
    if (video.state === "made" && !options.again) report.already.push(video.id);
    else if (video.state !== "waiting") work.push(video);
  }
  if (!work.length) return report;

  const need = await spaceNeeded(work);
  const free = await (adapters.freeBytes ?? (async (dir) => { const stats = await statfs(dir); return Number(stats.bavail) * Number(stats.bsize); }))(block);
  if (free < need.bytes) throw new StorageError(`This block needs about ${gb(need.bytes)} GB free (${need.why}) and ${block} has ${gb(free)} GB. Nothing was started. Free ${gb(need.bytes - free)} GB, or make fewer at a time: --only ${work[0].id}`);

  const exec = adapters.exec ?? ((command, args, context) => spawned(command, args, { ...context, log }));
  const jobs = Math.max(1, Math.min(work.length, Number(options.jobs) || resolveSlots().slots.plan));
  log(`${options.prepare ? "preparing" : "making"} ${work.length} ${work.length === 1 ? "video" : "videos"}, ${jobs} at a time (${gb(need.bytes)} GB needed, ${gb(free)} GB free)`);
  const queue = [...work];
  await Promise.all(Array.from({ length: jobs }, async () => {
    for (let video = queue.shift(); video; video = queue.shift()) {
      try {
        const source = plan.videos.find((item) => item.id === video.id);
        const makeFlags = options.makeFlags ?? [];
        const given = makeFlags.includes("--aspect") ? makeFlags[makeFlags.indexOf("--aspect") + 1] : null;
        const args = await prepare(block, plan, video, { ...adapters, exec, voiceFlags: options.voiceFlags ?? [], makeFlags, aspect: given });
        // The plan's shape is the videos' shape, unless the command says another.
        if (plan.aspect && !given) args.push("--aspect", plan.aspect);
        // --prepare stops here: the project has its recording (or voiceover), B-roll and brief, and an agent builds the video in it.
        if (options.prepare) { report.prepared.push({ id: video.id, project: video.project, ...(video.framing ? { framing: video.framing } : {}) }); continue; }
        log(`${video.id}: making (${video.kind})`);
        const before = await latestRender(video.project).then((file) => (file ? stat(file).then((info) => info.mtimeMs) : 0));
        const code = await exec(process.execPath, [path.join(PACKAGE_ROOT, "bin", "launchclip.js"), "make", `${source.title}. ${source.hook ?? ""}`.trim(), ...args, ...(video.stale ? ["--replan"] : []), ...(options.makeFlags ?? [])], { cwd: block, label: video.id });
        const render = await latestRender(video.project);
        // 0: finished. 2: rendered with a quality gate still failing; a person reviewing it is the point.
        if ((code === 0 || code === 2) && render && (await stat(render)).mtimeMs > before) {
          await writeFileAtomic(path.join(video.project, "shoot", "made.json"), `${JSON.stringify({ inputs: video.inputs, made: new Date().toISOString(), exit: code })}\n`);
          // What the recording edit did to the takes is said with the draft: a person is never handed unedited or unreviewed takes unknowingly.
          const edit = video.kind === "filmed" ? await readFile(path.join(video.project, "MAKE.json"), "utf8").then((text) => JSON.parse(text).base_edit ?? null, () => null) : null;
          report.made.push({ id: video.id, render, ...(code === 2 ? { note: "a quality gate still fails: see MAKE.json" } : {}), ...(edit ? { edit: editNote(edit) } : {}), ...(video.framing ? { framing: video.framing } : {}) });
        // 3 with a player manifest: the run stopped at its storyboard as asked (--stop-after storyboard). Planned, not failed.
        } else if (code === 3 && existsSync(path.join(video.project, "PLAYER-MANIFEST.json"))) report.planned.push({ id: video.id, project: video.project });
        else report.failed.push({ id: video.id, why: code === 0 || code === 2 ? "launchclip make finished but left no new render" : `launchclip make exited ${code}; see ${path.join(video.project, "MAKE.json")}` });
      } catch (error) {
        report.failed.push({ id: video.id, why: String(error.message).split("\n")[0] });
      }
    }
  }));
  return report;
}

/** What make's recording edit did with a filmed video's takes, in a line; null when it was edited and checked. */
export function editNote(edit) {
  if (edit.status === "ready" || edit.status === "supplied") return null;
  if (edit.status === "candidate") return "pauses, fillers and repeats were cut, but the cut has not been reviewed: listen to it before you post (launchclip edit-recording … --qa-decisions records a review)";
  return `the takes are in the video unedited: the recording edit ${edit.status === "failed" ? "failed" : `stopped at ${edit.status}`} (see MAKE.json)`;
}

export function formatMake(report) {
  const lines = [];
  for (const item of report.made) lines.push(`made     ${item.id}  ${item.render}${item.note ? `  (${item.note})` : ""}`, ...(item.edit ? [`         ${item.id}: ${item.edit}`] : []), ...(item.framing ? [`         ${item.framing}`] : []));
  for (const item of report.prepared ?? []) lines.push(`prepared ${item.id}  ${path.join(item.project, "assets")}`, ...(item.framing ? [`         ${item.framing}`] : []));
  for (const item of report.planned ?? []) lines.push(`planned  ${item.id}  ${item.project}  (nothing rendered: launchclip preview ${item.project} plays it; --approve storyboard renders it)`);
  if (report.prepared?.length) lines.push("each project has its footage and brief.md in assets/; no model was called and nothing was rendered");
  for (const id of report.already) lines.push(`made     ${id}  already, and nothing it was made from has changed (--again makes it anew)`);
  for (const item of report.waiting) lines.push(`waiting  ${item.id}  ${item.why}`);
  for (const item of report.failed) lines.push(`failed   ${item.id}  ${item.why}`);
  if (report.made.length || report.already.length) lines.push(`review the drafts: launchclip studio ${report.block}`);
  return `${lines.join("\n")}\n`;
}
