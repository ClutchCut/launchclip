// Export presets (docs/LEARNED_STYLES_RFC.md §10.6): a larger delivery copy
// of the mastered video, written beside it. "2k" is 4/3 of the format
// (1440×2560 from 1080×1920), the size platforms give a higher bitrate tier.
//
//   launchclip finish <project> --export 2k    or    story.format.export = "2k"
//
// shortcut: the copy is the master scaled with lanczos, so both renderers'
// output takes the same pass (parity by construction); HyperFrames' own
// --resolution takes only whole multiples, so neither renders at 1.333.
// Upgrade to a native-scale render when both renderers can take 4/3.
import { execFile } from "node:child_process";
import { rename } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { deliveryVideoArgs } from "./delivery_encode.js";

const execFileAsync = promisify(execFile);

export const EXPORT_PRESETS = Object.freeze({ "2k": Object.freeze({ scale: 4 / 3 }) });
export const EXPORT_PRESET_NAMES = Object.freeze(Object.keys(EXPORT_PRESETS));

/** The preset asked for: the --export option over story.format.export, or null. Throws on an unknown name. */
export function exportPreset(option, story) {
  const name = option ?? story?.format?.export ?? null;
  if (name == null || name === "none") return null;
  const key = String(name).toLowerCase();
  if (!EXPORT_PRESETS[key]) throw new Error(`--export must be ${EXPORT_PRESET_NAMES.join(" or ")} (or none); got ${name}`);
  return key;
}

/** The preset's frame size for a format {width, height}: scaled and rounded to even pixels. */
export function exportSize(preset, { width, height }) {
  const { scale } = EXPORT_PRESETS[preset];
  const even = (value) => 2 * Math.round((value * scale) / 2);
  return { width: even(width), height: even(height) };
}

/** Where the preset's copy of `output` goes: renders/final.mp4 → renders/final-2k.mp4. */
export const exportPath = (output, preset) => path.join(path.dirname(output), `${path.basename(output, path.extname(output))}-${preset}${path.extname(output) || ".mp4"}`);

/** ffmpeg arguments for the scaled copy: lanczos, the master's encode settings, audio and chapters copied. */
export function exportArgs(input, output, { width, height, fps, noisy = false }) {
  return ["-hide_banner", "-loglevel", "error", "-y", "-i", input, "-map", "0", "-vf", `scale=${width}:${height}:flags=lanczos:in_color_matrix=bt709:out_color_matrix=bt709,format=yuv420p`, ...deliveryVideoArgs({ width, height, fps, noisy }), "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:a", "copy", "-movflags", "+faststart", output];
}

/** Write the preset's copy of `input` (format: its {width, height, fps}; noisy: its finish draws per-frame noise). → {preset, file, width, height} */
export async function writeExport(input, preset, format, { noisy = false, ffmpeg = (args) => execFileAsync("ffmpeg", args, { maxBuffer: 1 << 24 }) } = {}) {
  const size = exportSize(preset, format);
  const file = exportPath(input, preset);
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}`);
  await ffmpeg(exportArgs(path.resolve(input), path.resolve(temporary), { ...size, fps: format.fps, noisy }));
  await rename(temporary, file);
  return { preset, file, ...size };
}
