// The layout stage (docs/BLENDER_RFC.md §5): runs Blender as a separate
// program on the GPL launchclip-blender scripts, and writes per shot
//   layout/<shot>.layout.json  (launchclip.layout.v1)
//   layout/<shot>.mp4          the reference clip, padded like the brief
//   layout/<shot>.first.png    the shot's first frame (after the padding)
//   layout/<shot>.ids.mp4      stand-in colour ids on black
//   layout/<shot>.voice.wav    the shot's slice of the voice, when there is one
// then renders/layout-animatic.mp4 and LAYOUT.json, which a person approves
// (layout approve) before the generator uses any of it.
//
//   launchclip layout build <project> [--shot <id>] [--force]
//   launchclip layout approve <project>
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { BIBLE_FILE } from "@launchclip/core/bible.mjs";
import { readProjectStory } from "../story_loader.js";
import { storyShotsCommand } from "../story_shots.js";
import { hashOf, setErrors, shotRender, starterSet } from "./plan.js";

const exec = promisify(execFile);
export const LAYOUT_DIR = "layout";
export const SET_FILE = "layout/set.json";
export const LAYOUT_FILE = "LAYOUT.json";
export const LAYOUT_ANIMATIC = "renders/layout-animatic.mp4";
export const VOICE_FILE = "assets/audio/narration.wav";
const MAC_BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender";
const SIBLING_SCRIPTS = fileURLToPath(new URL("../../../launchclip-blender/", import.meta.url));

/** Blender's binary: LAUNCHCLIP_BLENDER, else `blender` on PATH, else the macOS app. Null when none runs. */
export async function findBlender({ env = process.env, run = exec } = {}) {
  for (const bin of [env.LAUNCHCLIP_BLENDER, "blender", MAC_BLENDER].filter(Boolean)) {
    try {
      const { stdout } = await run(bin, ["--version"]);
      const version = String(stdout).split("\n").find((line) => /^Blender \d/.test(line))?.trim();
      if (version) return { bin, version };
    } catch { /* try the next */ }
  }
  return null;
}

/** layout.py from LAUNCHCLIP_BLENDER_SCRIPTS, the launchclip-blender package, or a sibling checkout. Null when none. */
export function findScript({ env = process.env } = {}) {
  const candidates = [env.LAUNCHCLIP_BLENDER_SCRIPTS && path.join(env.LAUNCHCLIP_BLENDER_SCRIPTS, "layout.py")];
  try { candidates.push(createRequire(import.meta.url).resolve("launchclip-blender/layout.py")); } catch { /* not installed */ }
  candidates.push(path.join(SIBLING_SCRIPTS, "layout.py"));
  return candidates.filter(Boolean).find((file) => existsSync(file)) ?? null;
}

const missing = () => new Error("layout: Blender's scripts are not installed. They are GPL, so they ship apart from LaunchClip: install launchclip-blender (npm i -g launchclip-blender), or set LAUNCHCLIP_BLENDER_SCRIPTS to its folder");

async function readJson(file) {
  try { return JSON.parse(await readFile(file, "utf8")); } catch (error) { if (error.code === "ENOENT") return null; throw new Error(`Cannot read ${file}: ${error.message}`); }
}

/** What the layout stage reads: the bible, the story's format, its shots and its set. */
export async function layoutInputs(project) {
  const root = path.resolve(String(project));
  const bible = await readJson(path.join(root, BIBLE_FILE));
  if (!bible) throw new Error(`layout needs the frozen show bible (${BIBLE_FILE}); run launchclip bible freeze ${project} first`);
  const loaded = await readProjectStory(root);
  const format = { ...(loaded?.resolved?.format ?? {}), fps: Number(loaded?.resolved?.resolved?.fps ?? loaded?.resolved?.format?.fps) || undefined };
  const { shots } = await storyShotsCommand(root);
  const set = (await readJson(path.join(root, SET_FILE))) ?? starterSet(bible);
  const errors = setErrors(set);
  if (errors.length) throw new Error(`${SET_FILE}: ${errors.join("; ")}`);
  return { root, bible, format, shots, set };
}

/** The part of a shot's layout that the story decides (no Blender involved), so a reader can tell a stale layout without running Blender. */
export const specHash = (spec, set) => hashOf({ spec, set });

/**
 * Build the set, render every shot (or one with --shot) whose spec changed,
 * slice the voice, and cut the layout animatic. Returns the report.
 */
export async function buildLayout(project, { shot: only = null, force = false, env = process.env, run = exec, notice = () => {} } = {}) {
  const { root, bible, format, shots, set } = await layoutInputs(project);
  const blender = await findBlender({ env, run });
  if (!blender) throw new Error(`layout: Blender not found. Install it from https://www.blender.org/download/ or set LAUNCHCLIP_BLENDER to its binary`);
  const script = findScript({ env });
  if (!script) throw missing();
  const scriptHash = hashOf(await readFile(script));
  const dir = path.join(root, LAYOUT_DIR);
  await mkdir(dir, { recursive: true });
  if (!existsSync(path.join(root, SET_FILE))) await writeFile(path.join(root, SET_FILE), `${JSON.stringify(set, null, 2)}\n`);

  const blend = set.locked_blend ? path.resolve(root, set.locked_blend) : path.join(dir, "set.blend");
  if (!set.locked_blend) {
    notice(`layout: building the ${set.place} set`);
    await run(blender.bin, ["-b", "--factory-startup", "--python-exit-code", "1", "--python", script, "--", "build", path.join(root, SET_FILE), blend], { maxBuffer: 32 << 20 });
  }
  const setHash = hashOf(set.locked_blend ? await readFile(blend) : set);
  const voice = existsSync(path.join(root, VOICE_FILE)) ? path.join(root, VOICE_FILE) : null;

  const done = [];
  for (const entry of shots) {
    if (only && entry.id !== only) continue;
    const spec = shotRender(entry, { set, bible, format });
    const spec_hash = specHash(spec, set);
    const layout_hash = hashOf({ spec_hash, setHash, scriptHash, version: blender.version });
    const file = path.join(dir, `${entry.id}.layout.json`);
    const files = { clip: `${LAYOUT_DIR}/${entry.id}.mp4`, first: `${LAYOUT_DIR}/${entry.id}.first.png`, ids: `${LAYOUT_DIR}/${entry.id}.ids.mp4`, ...(voice ? { voice: `${LAYOUT_DIR}/${entry.id}.voice.wav` } : {}) };
    const old = await readJson(file);
    if (!force && old?.layout_hash === layout_hash && Object.values(files).every((name) => existsSync(path.join(root, name)))) {
      done.push(old);
      continue;
    }
    notice(`layout: rendering ${entry.id} (${spec.frames} frames)`);
    const work = await mkdtemp(path.join(tmpdir(), "launchclip-layout-"));
    try {
      const specFile = path.join(work, "render.json");
      await writeFile(specFile, JSON.stringify(spec));
      await run(blender.bin, ["-b", blend, "--python-exit-code", "1", "--python", script, "--", "render", specFile, work], { maxBuffer: 64 << 20 });
      await encode(run, path.join(work, "clip"), spec.fps, path.join(root, files.clip), 18);
      await encode(run, path.join(work, "ids"), spec.fps, path.join(root, files.ids), 8);
      const first = String(1 + Math.round(spec.pad_seconds * spec.fps)).padStart(4, "0");
      await copyFile(path.join(work, "clip", `${first}.png`), path.join(root, files.first));
    } finally {
      await rm(work, { recursive: true, force: true });
    }
    if (voice) await sliceVoice(run, voice, Number(entry.start) - spec.pad_seconds, spec.frames / spec.fps, path.join(root, files.voice));
    const record = {
      schema: "launchclip.layout.v1", shot: entry.id, set: set.place, seconds: spec.seconds, pad_seconds: spec.pad_seconds, fps: spec.fps,
      camera: spec.camera, standins: spec.standins.map(({ id, name, colour, figure }) => ({ id, name, colour, ...(figure ? { figure } : {}) })), files, spec_hash, layout_hash, blender: blender.version
    };
    await writeFile(file, `${JSON.stringify(record, null, 2)}\n`);
    done.push(record);
  }
  if (only && !done.length) throw new Error(`layout: no shot ${only} (shots: ${shots.map((entry) => entry.id).join(", ")})`);

  // The animatic needs every shot; with --shot the others are read as they are.
  const all = [];
  for (const entry of shots) all.push(done.find((record) => record.shot === entry.id) ?? (await readJson(path.join(dir, `${entry.id}.layout.json`))));
  if (all.some((record) => !record)) return { project: root, set: set.place, shots: done, animatic: null };
  notice("layout: cutting the layout animatic");
  await cutAnimatic(run, root, all, voice);
  const hash = hashOf(all.map((record) => record.layout_hash));
  const previous = await readJson(path.join(root, LAYOUT_FILE));
  const layout = {
    schema: "launchclip.layout-animatic.v1", video: LAYOUT_ANIMATIC, set: set.place, hash,
    shots: all.map(({ shot, layout_hash, spec_hash }) => ({ id: shot, layout_hash, spec_hash })),
    approved: previous?.hash === hash ? previous.approved ?? null : null
  };
  await writeFile(path.join(root, LAYOUT_FILE), `${JSON.stringify(layout, null, 2)}\n`);
  return { project: root, set: set.place, shots: done, animatic: layout };
}

async function encode(run, frames, fps, out, crf) {
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-framerate", String(fps), "-i", path.join(frames, "%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", String(crf), out]);
}

// The shot's slice of the voice, padded like the clip: silence before the story starts.
async function sliceVoice(run, voice, from, seconds, out) {
  const lead = Math.max(0, -from);
  const filter = lead ? ["-af", `adelay=${Math.round(lead * 1000)}:all=1,apad`] : ["-af", "apad"];
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(Math.max(0, from)), "-i", voice, ...filter, "-t", String(seconds), out]);
}

async function cutAnimatic(run, root, records, voice) {
  const inputs = records.flatMap((record) => ["-i", path.join(root, record.files.clip)]);
  const trims = records.map((record, i) => `[${i}:v]trim=start=${record.pad_seconds}:duration=${record.seconds},setpts=PTS-STARTPTS[v${i}]`);
  const filter = `${trims.join(";")};${records.map((_, i) => `[v${i}]`).join("")}concat=n=${records.length}:v=1:a=0[v]`;
  await mkdir(path.join(root, "renders"), { recursive: true });
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...inputs, ...(voice ? ["-i", voice] : []), "-filter_complex", filter, "-map", "[v]",
    ...(voice ? ["-map", `${records.length}:a`, "-c:a", "aac", "-shortest"] : []), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", path.join(root, LAYOUT_ANIMATIC)], { maxBuffer: 32 << 20 });
}

/** Approve the layout animatic as it is: the generator then uses its clips as references. */
export async function approveLayout(project) {
  const root = path.resolve(String(project));
  const layout = await readJson(path.join(root, LAYOUT_FILE));
  if (!layout) throw new Error(`No ${LAYOUT_FILE} in ${root}: run launchclip layout build ${project} first`);
  layout.approved = { hash: layout.hash, at: new Date().toISOString() };
  await writeFile(path.join(root, LAYOUT_FILE), `${JSON.stringify(layout, null, 2)}\n`);
  return layout;
}

/**
 * The approved, current layout of each shot, for the generator: a Map of shot
 * id → its launchclip.layout.v1 record with absolute file paths. Empty when
 * nothing is approved; a shot whose story changed since its render is left out.
 */
export async function approvedLayouts(project) {
  const root = path.resolve(String(project));
  const layout = await readJson(path.join(root, LAYOUT_FILE));
  const out = new Map();
  if (!layout?.approved || layout.approved.hash !== layout.hash || !existsSync(path.join(root, SET_FILE))) return out;
  const { bible, format, shots, set } = await layoutInputs(root);
  for (const entry of shots) {
    const record = await readJson(path.join(root, LAYOUT_DIR, `${entry.id}.layout.json`));
    if (!record || record.spec_hash !== specHash(shotRender(entry, { set, bible, format }), set)) continue;
    if (!layout.shots.some((item) => item.id === entry.id && item.layout_hash === record.layout_hash)) continue;
    const files = Object.fromEntries(Object.entries(record.files).map(([key, name]) => [key, path.join(root, name)]));
    if (Object.values(files).every((file) => existsSync(file))) out.set(entry.id, { ...record, files });
  }
  return out;
}

export function formatLayout(report) {
  const lines = [`Layout: the ${report.set} set, ${report.shots.length} shot(s) in ${path.join(report.project, LAYOUT_DIR)}`];
  if (report.animatic) {
    lines.push(`Layout animatic: ${path.join(report.project, report.animatic.video)}`);
    lines.push(report.animatic.approved ? "Approved: the generator uses these layouts." : `Not approved yet. Watch it, change ${SET_FILE} or the storyboard and build again, then: launchclip layout approve ${report.project}`);
  }
  return `${lines.join("\n")}\n`;
}
