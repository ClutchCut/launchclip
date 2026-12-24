import { execFile } from "node:child_process";
import { promisify } from "node:util";

// The encode of a finished render, and the check on what came out.
//
// Passes that draw a fresh random field on every frame (grain, dust, …) leave
// the encoder nothing to predict from the frame before, so at a fixed quality
// (CRF 16) it spends the file on noise: one 26 s vertical short went from 5 MB
// to 91 MB. A chain with such a pass is encoded at NOISY_CRF under a bitrate
// ceiling, which keeps the texture and bounds the file. Every other chain
// keeps the quality-only encode.

const execFileAsync = promisify(execFile);

export const CLEAN_CRF = 16;
export const NOISY_CRF = 20;
// 8 Mbit/s at 1080p30, the rate YouTube recommends for an upload of that size.
export const DELIVERY_BITRATE = 8_000_000;
const REFERENCE = Object.freeze({ pixels: 1920 * 1080, fps: 30 });
// The passes that draw new noise on each frame (src/finish_shaders.js).
export const NOISE_PASSES = Object.freeze(["grain", "dust", "scratches", "photocopy"]);

/** Whether a finish chain (kit/core/finish.mjs resolveFinish) draws per-frame noise. */
export const noisyChain = (chain) => (chain ?? []).some((entry) => NOISE_PASSES.includes(entry?.pass) && Number(entry.params?.amount) > 0);

/** The video bitrate ceiling for a frame size and rate, in bits per second: linear in pixels, 1.5 times for twice the frame rate. */
export function deliveryBitrate({ width, height, fps = REFERENCE.fps }) {
  return Math.round(DELIVERY_BITRATE * ((width * height) / REFERENCE.pixels) * ((Number(fps) || REFERENCE.fps) / REFERENCE.fps) ** Math.log2(1.5));
}

/** ffmpeg's video encode arguments for a finished render. noisy: noisyChain() of its finish. */
export function deliveryVideoArgs({ width, height, fps, noisy = false }) {
  const base = ["-c:v", "libx264", "-preset", "medium", "-crf", String(noisy ? NOISY_CRF : CLEAN_CRF)];
  if (!noisy) return base;
  const rate = deliveryBitrate({ width, height, fps });
  return [...base, "-maxrate", String(rate), "-bufsize", String(rate * 2)];
}

/** A video's own bitrate, without its audio → {seconds, bits_per_second, bytes} */
export async function measureDelivery(file) {
  const { stdout } = await execFileAsync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=bit_rate,duration:format=bit_rate,duration,size", "-of", "json", file]);
  const { streams = [], format = {} } = JSON.parse(stdout);
  if (!streams.length) throw new Error("no video stream");
  return { seconds: Number(streams[0].duration ?? format.duration), bits_per_second: Number(streams[0].bit_rate ?? format.bit_rate), bytes: Number(format.size) };
}

/**
 * The file size gate. It fails a delivery whose finish draws per-frame noise
 * and whose video is over the ceiling the encode was given (the encoder's
 * buffer allowed for, plus 10%): the bound did not hold. A clean delivery over
 * the ceiling only warns, since detailed footage can earn the bits.
 */
export function fileSizeGate(measured, { width, height, fps, noisy = false }) {
  const { seconds, bits_per_second: rate, bytes } = measured ?? {};
  if (!(seconds > 0 && rate > 0)) return { status: "skipped", reason: "the video's bitrate could not be read" };
  const ceiling = deliveryBitrate({ width, height, fps });
  const limit = (ceiling + (ceiling * 2) / seconds) * 1.1;
  const mbit = (value) => Math.round(value / 1e5) / 10;
  const over = rate > limit;
  const report = { mbit_per_second: mbit(rate), limit_mbit_per_second: mbit(limit), megabytes: Math.round(bytes / 1e5) / 10 };
  if (!over) return { status: "passed", ...report, findings: [] };
  return {
    status: noisy ? "failed" : "passed",
    ...report,
    findings: [{
      rule: "file-size",
      severity: noisy ? "error" : "warning",
      detail: `the video runs at ${report.mbit_per_second} Mbit/s (${report.megabytes} MB); ${report.limit_mbit_per_second} Mbit/s is the most this size and length should need${noisy ? ". The finish draws noise on every frame: lower grain, dust or scratches, or check the finish encode" : ""}`
    }]
  };
}
