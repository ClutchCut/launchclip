import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { resolveFinish } from "@launchclip/core/finish.mjs";
import { STORY_FINISH_PASSES } from "@launchclip/core/story.mjs";
import { themeTexture } from "@launchclip/core/style.mjs";
import { CLEAN_CRF, DELIVERY_BITRATE, NOISE_PASSES, deliveryBitrate, deliveryVideoArgs, fileSizeGate, measureDelivery, noisyChain } from "../src/delivery_encode.js";
import { exportArgs } from "../src/export_preset.js";
import { explainGate } from "../src/gate_summary.js";
import { grainWarnings } from "../src/grade.js";
import { designedThemes } from "../src/theme_pick.js";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";

const execFileAsync = promisify(execFile);
const SHORT = { width: 1080, height: 1920, fps: 30 };
const after = (args, flag) => args[args.indexOf(flag) + 1];

test("no designed theme's grain is heavy enough to cost the picture", () => {
  assert.ok(designedThemes().size >= 10);
  for (const [name, pack] of designedThemes()) {
    const chain = resolveFinish({ finish: pack.finish ?? themeTexture(pack).finish });
    assert.deepEqual(grainWarnings(chain), [], name);
  }
});

test("a finish that draws noise is encoded under a ceiling; any other keeps the quality-only encode", () => {
  for (const pass of NOISE_PASSES) assert.ok(STORY_FINISH_PASSES[pass]?.amount, `${pass} is a finish pass with an amount`);
  assert.equal(noisyChain(resolveFinish({ finish: [{ pass: "grain", amount: 0.02 }] })), true);
  assert.equal(noisyChain(resolveFinish({ finish: [{ pass: "grain", amount: 0 }] })), false);
  assert.equal(noisyChain(resolveFinish({ finish: [{ pass: "bloom" }] })), false);
  assert.equal(noisyChain(null), false);

  assert.deepEqual(deliveryVideoArgs(SHORT), ["-c:v", "libx264", "-preset", "medium", "-crf", String(CLEAN_CRF)]);
  const noisy = deliveryVideoArgs({ ...SHORT, noisy: true });
  assert.equal(after(noisy, "-maxrate"), String(DELIVERY_BITRATE));
  assert.equal(after(noisy, "-bufsize"), String(DELIVERY_BITRATE * 2));

  assert.equal(deliveryBitrate({ ...SHORT, fps: 60 }), DELIVERY_BITRATE * 1.5);
  assert.equal(deliveryBitrate({ width: 3840, height: 2160, fps: 30 }), DELIVERY_BITRATE * 4);
  // The 2k copy re-encodes the same noise.
  assert.ok(exportArgs("in.mp4", "out.mp4", { width: 1440, height: 2560, fps: 30, noisy: true }).includes("-maxrate"));
  assert.ok(!exportArgs("in.mp4", "out.mp4", { width: 1440, height: 2560, fps: 30 }).includes("-maxrate"));
});

test("the file size gate fails a grainy short of 91 MB and passes the bounded one", () => {
  const heavy = { seconds: 26, bits_per_second: 28_000_000, bytes: 91_000_000 };
  const failed = fileSizeGate(heavy, { ...SHORT, noisy: true });
  assert.equal(failed.status, "failed");
  assert.equal(failed.findings[0].rule, "file-size");
  assert.equal(failed.megabytes, 91);
  assert.match(explainGate("file_size", failed).summary, /much bigger than it should be/);
  // Detailed footage may earn its bits: a warning, never a held video.
  const footage = fileSizeGate(heavy, SHORT);
  assert.equal(footage.status, "passed");
  assert.equal(footage.findings[0].severity, "warning");
  assert.deepEqual(fileSizeGate({ seconds: 26, bits_per_second: 8_000_000, bytes: 26_000_000 }, { ...SHORT, noisy: true }).findings, []);
  assert.equal(fileSizeGate(null, SHORT).status, "skipped");
});

test("real frames of noise: the quality-only encode fails the gate, the bounded one passes", { skip: mediaSkip(ffmpegMissing()), timeout: 60_000 }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "delivery-"));
  const size = { width: 360, height: 640, fps: 30 };
  try {
    const encode = async (noisy) => {
      const file = path.join(dir, `${noisy}.mp4`);
      await execFileAsync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `testsrc2=s=${size.width}x${size.height}:r=${size.fps}:d=4`, "-vf", "noise=alls=14:allf=t,format=yuv420p", ...deliveryVideoArgs({ ...size, noisy }), file]);
      return fileSizeGate(await measureDelivery(file), { ...size, noisy: true });
    };
    const [open, bounded] = await Promise.all([encode(false), encode(true)]);
    assert.equal(open.status, "failed", JSON.stringify(open));
    assert.equal(bounded.status, "passed", JSON.stringify(bounded));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
