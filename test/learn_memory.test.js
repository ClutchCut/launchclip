// Memory-bounded learning keeps the measures: the look layer and the drawing
// palette numbers on fixed in-memory frames match a golden taken before the
// look layer stopped keeping every sample (test/fixtures/learn-memory-golden.json;
// LAUNCHCLIP_WRITE_GOLDEN=1 rewrites it). The heap guard runs `style learn`'s
// layers on generated 1080×1920 clips (LAUNCHCLIP_MEDIA_TESTS=1).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { drawingNumbers } from "../src/drawing_traits.js";
import { learnLook } from "../src/learn/look.js";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN = path.join(here, "fixtures", "learn-memory-golden.json");
const W = 96, H = 160;
// Seeded noise over shapes in many hues, with dark lines, so every measure (hues, palette, ink, ranges) has something to read.
function frames(seed, count) {
  let s = seed;
  const random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
  return Array.from({ length: count }, (_, f) => {
    const data = Buffer.alloc(W * H * 3);
    const dim = f % 3 === 2 ? 0.25 : 1;
    for (let y = 0, o = 0; y < H; y += 1) for (let x = 0; x < W; x += 1, o += 3) {
      const band = Math.floor((x + y + f * 7) / 24) % 6;
      const base = [[230, 60, 40], [40, 200, 90], [50, 80, 220], [240, 210, 60], [200, 200, 200], [120, 40, 160]][band];
      const line = (x + f) % 31 < 2 ? 0.15 : 1;
      for (let c = 0; c < 3; c += 1) data[o + c] = Math.max(0, Math.min(255, Math.round(base[c] * dim * line + (random() - 0.5) * 30)));
    }
    return { width: W, height: H, data };
  });
}

async function measures() {
  const set = { dir: "/nowhere", videos: ["a", "b", "c"].map((id) => ({ id, path: `${id}.mp4` })) };
  const byId = { a: frames(1, 6), b: frames(2, 5), c: frames(3, 4) };
  const look = await learnLook(set, { captions: false }, { frames: async (video) => byId[video.id] });
  return JSON.parse(JSON.stringify({ look, palette: drawingNumbers(byId.a).palette }));
}

// A hue's lit colour may move one level: samples tied on brightness at the 30% line now count by share, not by order.
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function near(got, want, at = "") {
  if (typeof want === "string" && at.endsWith(".lit")) {
    assert.ok(channels(got).every((v, c) => Math.abs(v - channels(want)[c]) <= 1), `${at}: ${got} vs ${want}`);
  } else if (want && typeof want === "object") {
    assert.deepEqual(Object.keys(got).sort(), Object.keys(want).sort(), at);
    for (const key of Object.keys(want)) near(got[key], want[key], `${at}.${key}`);
  } else if (typeof want === "number" && want !== 0) {
    // Node 22's and 24+'s Math functions can differ in the last bit, so numbers match to 1e-12, not bit for bit.
    assert.ok(Math.abs(got - want) <= Math.abs(want) * 1e-12, `${at}: ${got} vs ${want}`);
  } else assert.equal(got, want, at);
}

test("look layer and drawing palette numbers match the golden", async () => {
  const got = await measures();
  if (process.env.LAUNCHCLIP_WRITE_GOLDEN === "1" || !existsSync(GOLDEN)) writeFileSync(GOLDEN, `${JSON.stringify(got, null, 2)}\n`);
  near(got, JSON.parse(readFileSync(GOLDEN, "utf8")));
});

// 2 clips of 15 s at 1080×1920, 30 fps: three moving sources cut together, a speech-like noise track, a word-timed transcript each.
// 15 s already reads the full 30 drawing frames a clip. Larger guards overran CI's 30-minute shard (4 × 15 s took 20 minutes there).
// Measured locally: this passes at 320 MB, and the code before the palette and drawing sorts left the JS heap fails at 384 MB.
const CLIPS = 2, SECONDS = 15, HEAP_MB = 384;
function makeClip(dir, i) {
  const sources = ["testsrc2", "mandelbrot", "life=mold=10:ratio=0.3:death_color=#202060:life_color=#e0c040", "rgbtestsrc", "cellauto=rule=110"];
  const part = SECONDS / 3;
  const inputs = [0, 1, 2].flatMap((k) => ["-f", "lavfi", "-t", String(part), "-i", `${sources[(i + k) % sources.length]}${sources[(i + k) % sources.length].includes("=") ? ":" : "="}size=540x960:rate=30`]);
  const video = [0, 1, 2].map((k) => `[${k}:v]scale=1080:1920,setsar=1,hue=h=${k * 50 + i * 13}:s=1.2,rotate=0.03*t:c=black[v${k}];`).join("");
  const run = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...inputs, "-f", "lavfi", "-t", String(SECONDS), "-i", `anoisesrc=color=pink:amplitude=0.3:d=${SECONDS}`,
    "-filter_complex", `${video}[v0][v1][v2]concat=n=3:v=1:a=0[v];[3:a]bandpass=f=1000:w=1500,tremolo=f=4:d=0.9[a]`,
    "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(dir, `clip${String(i).padStart(2, "0")}.mp4`)]);
  if (run.status !== 0) throw new Error(`ffmpeg: ${run.stderr}`);
  const words = Array.from({ length: Math.floor(SECONDS / 0.4) }, (_, k) => ({ word: ["the", "camper", "load", "check", "this", "first"][k % 6], start: k * 0.4, end: k * 0.4 + 0.3 }));
  writeFileSync(path.join(dir, `clip${String(i).padStart(2, "0")}.json`), JSON.stringify({ language: "en", duration_seconds: SECONDS, words }));
}

test(`style learn on ${CLIPS} × ${SECONDS} s at 1080×1920 stays under a ${HEAP_MB} MB heap`, { skip: mediaSkip(ffmpegMissing()), timeout: 60 * 60_000 }, async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "learn-memory-"));
  try {
    const dir = path.join(home, "set");
    mkdirSync(dir);
    for (let i = 1; i <= CLIPS; i += 1) makeClip(dir, i);
    const calibration = path.join(home, "calibration.json");
    writeFileSync(calibration, JSON.stringify({ measures: [] }));
    const cli = path.join(here, "..", "bin", "launchclip.js");
    // The heap cap is the guard: V8 stops the run with an out-of-memory error past it.
    const run = spawnSync(process.execPath, [`--max-old-space-size=${HEAP_MB}`, cli, "style", "learn", dir, "--rights", "own", "--format", "breakdown", "--layout", "faceless-footage", "--calibration", calibration, "--id", "memory-guard"],
      { env: { ...process.env, LAUNCHCLIP_HOME: home }, encoding: "utf8", maxBuffer: 1 << 26 });
    assert.equal(run.status, 0, `style learn failed (exit ${run.status}, ${run.signal ?? "no signal"}):\n${run.stderr.slice(-4000)}`);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
