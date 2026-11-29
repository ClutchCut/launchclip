import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { probeMedia } from "../src/media_trim.js";
import { joinTakes } from "../src/shoot/make.js";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";

const clip = (file, size, seconds, extra = []) => execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `testsrc2=s=${size}:r=30:d=${seconds}`, "-f", "lavfi", "-i", `sine=f=440:d=${seconds}`, ...extra, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", file]);

test("take ranges from clips of different sizes are joined into one recording in the first one's frame", { skip: mediaSkip(ffmpegMissing()) }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-shoot-join-test-"));
  const upright = path.join(dir, "a.mp4"), wide = path.join(dir, "b.mp4"), sound = path.join(dir, "c.m4a");
  clip(upright, "180x320", 3);
  clip(wide, "320x180", 3, ["-ac", "1", "-ar", "22050"]);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=330:d=2", sound]);

  const joined = await joinTakes([{ file: upright, start: 0.5, end: 2 }, { file: wide, start: 1, end: 3 }, { file: upright, start: 2, end: 3 }], path.join(dir, "out", "recording.mp4"));
  assert.equal(joined.video, true);
  const probe = await probeMedia(joined.file);
  const video = probe.streams.find((stream) => stream.codec_type === "video"), audio = probe.streams.find((stream) => stream.codec_type === "audio");
  assert.deepEqual([video.width, video.height, audio.sample_rate, audio.channels], [180, 320, "48000", 2]);
  assert.ok(Math.abs(Number(probe.format.duration) - 4.5) < 0.2, `4.5 s joined, got ${probe.format.duration}`);

  const voice = await joinTakes([{ file: sound, start: 0, end: 1 }, { file: sound, start: 1, end: 2 }], path.join(dir, "out", "recording.m4a"));
  assert.equal(voice.video, false);
  assert.ok(Math.abs(Number((await probeMedia(voice.file)).format.duration) - 2) < 0.2);
});
