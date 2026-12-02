// Your own presenter for the gallery: a photo or a short clip in, a 9:16
// presenter out, in the slot the gallery reads (catalogue.js presenterFile).
//
// - presenter-9x16.mp4 is the recording: the photo or clip framed 9:16.
// - presenter-9x16.matte.webm is the person cut out of it (VP9 with alpha,
//   the local subject matte), so cut-out formats draw you over their graphics.
//
// A photo is matted once and moved gently (a slow sway, as if breathing), the
// same move on both files so they stay aligned. A clip is matted frame by
// frame (src/subject/stage.js); it is kept short, since that takes a while.
import { execFile, spawn } from "node:child_process";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { MATTE_CODEC, presenterFile, presenterMatte } from "./catalogue.js";
import { withAlpha } from "../subject/frames.js";
import { openSegmenter, runSubjectMatte } from "../subject/stage.js";
import { DEFAULT_SUBJECT_MODEL } from "../subject/models.js";

const run = promisify(execFile);
export const PRESENTER_SIZE = Object.freeze({ width: 720, height: 1280 });
// A photo loops seamlessly every few seconds; the gallery repeats it to each video's length.
export const PHOTO_SECONDS = 4;
// A clip is matted frame by frame (about a third of a second each), so only its first seconds are kept.
export const CLIP_SECONDS = 6;
const CLIP_FPS = 24;
export const PHOTO = /\.(jpe?g|png|webp|heic|heif)$/i;
export const CLIP = /\.(mp4|mov|m4v|webm|mkv)$/i;
// Cover the 9:16 frame, a little larger for a photo so it has room to sway.
const cover = ({ width, height }) => `scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height}`;
const PAD = 1.06;

/**
 * Make the presenter from `input` (a photo or clip; told apart by its name)
 * into env's studio folder. → {kind: "photo" | "clip", seconds, files: [mp4, webm]}.
 * options.segmenter: a ready segmenter (tests); otherwise the local model.
 */
export async function makePresenter(input, name, { env = process.env, segmenter, ffmpeg = "ffmpeg" } = {}) {
  const kind = PHOTO.test(name) ? "photo" : CLIP.test(name) ? "clip" : null;
  if (!kind) throw Object.assign(new Error("a presenter is a photo (jpg, png, webp, heic) or a short clip (mp4, mov, webm)"), { status: 415 });
  const recording = presenterFile("p", env), matte = presenterMatte("p", env);
  await mkdir(path.dirname(recording), { recursive: true });
  const work = await mkdtemp(path.join(os.tmpdir(), "launchclip-presenter-"));
  const began = Date.now();
  const own = !segmenter;
  const cut = segmenter ?? await openSegmenter(DEFAULT_SUBJECT_MODEL, {});
  try {
    const mp4 = path.join(work, "presenter.mp4"), webm = path.join(work, "matte.webm");
    if (kind === "photo") await photoPresenter(input, mp4, webm, { segmenter: cut, work, ffmpeg });
    else {
      await run(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-i", input, "-t", String(CLIP_SECONDS), "-an", "-vf", `${cover(PRESENTER_SIZE)},fps=${CLIP_FPS}`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4], { maxBuffer: 1 << 24 });
      const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp4]);
      const made = await runSubjectMatte(mp4, { in: 0, out: Number(stdout) || CLIP_SECONDS }, { segmenter: cut, cacheDir: path.join(work, "cache"), ffmpeg });
      await rename(made.matte, webm);
    }
    // The matte first: the gallery keys its pages on the recording, so by then both are in place.
    await rename(webm, matte);
    await rename(mp4, recording);
    return { kind, seconds: Math.round((Date.now() - began) / 100) / 10, files: [recording, matte] };
  } finally {
    if (own) await cut.release();
    await rm(work, { recursive: true, force: true });
  }
}

/** Remove the presenter: the gallery goes back to the drawn stand-in. */
export async function resetPresenter({ env = process.env } = {}) {
  for (const aspect of ["p", "l"]) for (const file of [presenterFile(aspect, env), presenterMatte(aspect, env)]) await rm(file, { force: true });
}

// One matte of the photo; the same slow sway is cropped out of the photo and of its cut-out.
async function photoPresenter(input, mp4, webm, { segmenter, work, ffmpeg }) {
  const width = Math.round(PRESENTER_SIZE.width * PAD / 2) * 2, height = Math.round(PRESENTER_SIZE.height * PAD / 2) * 2;
  // Scaled to cover the frame, never squashed.
  const { stdout: rgb } = await run(ffmpeg, ["-hide_banner", "-loglevel", "error", "-i", input, "-frames:v", "1", "-vf", cover({ width, height }), "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"], { encoding: "buffer", maxBuffer: 1 << 26 }).catch(() => ({ stdout: null }));
  if (rgb?.length !== width * height * 3) throw Object.assign(new Error("the photo could not be read"), { status: 415 });
  const alpha = await segmenter.segment(rgb, width, height);
  const still = path.join(work, "still.png"), cutout = path.join(work, "cutout.png");
  await rawImage(still, rgb, "rgb24", width, height, ffmpeg);
  await rawImage(cutout, withAlpha(rgb, alpha), "rgba", width, height, ffmpeg);
  const dx = (width - PRESENTER_SIZE.width) / 2, dy = (height - PRESENTER_SIZE.height) / 2;
  const sway = `crop=${PRESENTER_SIZE.width}:${PRESENTER_SIZE.height}:x='${dx}+${(dx * 0.6).toFixed(1)}*sin(2*PI*t/${PHOTO_SECONDS})':y='${dy}+${(dy * 0.35).toFixed(1)}*sin(4*PI*t/${PHOTO_SECONDS})'`;
  const loop = ["-hide_banner", "-loglevel", "error", "-y", "-loop", "1", "-framerate", "30"];
  await run(ffmpeg, [...loop, "-i", still, "-t", String(PHOTO_SECONDS), "-vf", sway, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-g", "30", "-movflags", "+faststart", mp4], { maxBuffer: 1 << 24 });
  await run(ffmpeg, [...loop, "-i", cutout, "-t", String(PHOTO_SECONDS), "-vf", sway, ...MATTE_CODEC, "-an", webm], { maxBuffer: 1 << 24 });
}

async function rawImage(out, pixels, format, width, height, ffmpeg) {
  const child = spawn(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", format, "-s", `${width}x${height}`, "-i", "pipe:0", "-frames:v", "1", out], { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  const done = new Promise((resolve) => child.on("close", resolve));
  child.stdin.end(pixels);
  if ((await done) !== 0) throw new Error(`ffmpeg could not write ${out}: ${stderr.trim()}`);
}
