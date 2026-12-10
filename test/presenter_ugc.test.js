// Authentic UGC presenters (docs/AUTHENTIC_UGC_RFC.md): persona v2 and
// persona make / import-kit, the phone camera rig, and the reference route
// (Video 1 from the rig, the sheet and portrait, the voice as Audio 1).
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { runCli } from "../src/cli.js";
import { measureClipCamera, measuredMove } from "../src/layout/follow.js";
import { createFalPresenter, referenceTakeInput } from "../src/presenter/fal.js";
import { checkPersona, loadPersona } from "../src/presenter/persona.js";
import { characterSpec, importKit, makePersona, portraitPrompt, sheetPrompt } from "../src/presenter/persona_make.js";
import { takePrompt } from "../src/presenter/prompt.js";
import { CAMERA_MODES, renderRig, rigAt, rigExtent, rigParams } from "../src/presenter/rig.js";
import { clickPoints, joinTakes, lagAt, placeVoice, planPresenter, removeClicks, runPresenter, voiceLag, voicePlacement } from "../src/presenter/run.js";
import { resolveSet } from "../src/presenter/persona.js";
import { wordDiff } from "../src/presenter/checks.js";
import { createTestVoiceProvider } from "../src/voice/index.js";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";

const run = promisify(execFile);
const PNG = path.resolve("test/fixtures/parity/assets/testsrc.png");
const MEDIA = { skip: mediaSkip(ffmpegMissing()) };

async function tempDir(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "presenter-ugc-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function writePersona(dir, extra = {}) {
  await copyFile(PNG, path.join(dir, "portrait.png"));
  await copyFile(PNG, path.join(dir, "sheet.png"));
  const persona = { id: "mia", portrait: "portrait.png", sheet: "sheet.png", identity_rights: "owned", description: "22-year-old woman, olive skin, long dark wavy hair", marks: ["light freckles across the nose", "a small mole beside the mouth"], accessory: "small gold hoop earrings", voice: { provider: "test", voice_id: "tone" }, set: "bed-sitting", wardrobe: "a plain grey t-shirt", ...extra };
  const file = path.join(dir, "persona.json");
  await writeFile(file, JSON.stringify(persona));
  return file;
}

test("rig: each mode's amounts come from the seed, the same seed renders the same camera, a tripod holds still", () => {
  const a = rigParams({ mode: "selfie-handheld", seed: "t1", seconds: 8 });
  assert.deepEqual(rigParams({ mode: "selfie-handheld", seed: "t1", seconds: 8 }), a);
  assert.notDeepEqual(rigParams({ mode: "selfie-handheld", seed: "t2", seconds: 8 }).x, a.x, "two takes never shake alike");
  assert.ok(a.reframes.length >= 1 && a.reframes.every((entry) => entry.at < 8 && entry.ms >= 80 && entry.ms <= 150));
  // Handheld moves a few pixels between frames at 30 fps, and never drifts far.
  const moves = Array.from({ length: 240 }, (_, i) => rigAt(a, i / 30));
  const step = moves.slice(1).map((now, i) => Math.hypot(now.x - moves[i].x, now.y - moves[i].y));
  assert.ok(step.filter((value) => value > 0.1).length / step.length > 0.9, "a hand-held phone is never still");
  const extent = rigExtent(a, 8);
  assert.ok(moves.every((at) => Math.abs(at.x) <= extent.x + 1e-6 && Math.abs(at.y) <= extent.y + 1e-6));
  const tripod = rigParams({ mode: "tripod", seed: "t1", seconds: 8 });
  assert.ok([0, 2, 5].every((t) => { const at = rigAt(tripod, t); return at.x === 0 && at.y === 0 && at.rot === 0; }));
  const walking = rigParams({ mode: "selfie-walking", seed: "t1", seconds: 8 });
  assert.ok(walking.y.some((sway) => sway.freq >= 1.6 && sway.amp >= 12), "walking adds the step bounce");
  assert.ok(Object.keys(CAMERA_MODES).includes("held-by-friend"));
  assert.throws(() => rigParams({ mode: "drone" }), /camera is one of/);
});

test("rig render: a 720×1280 clip at 30 fps whose measured camera moves like a hand, and a tripod's does not", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const measure = async (mode) => {
    const out = path.join(dir, `${mode}.mp4`);
    await renderRig({ still: PNG, out, seconds: 3, params: rigParams({ mode, seed: "x", seconds: 3 }) });
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "stream=width,height,r_frame_rate:format=duration", "-of", "csv=p=0", out]);
    assert.match(stdout, /720,1280,30\/1/);
    const measured = await measureClipCamera(out);
    const steps = measured.path.filter(Boolean).map((move) => Math.hypot(move.dx * measured.width, move.dy * measured.height));
    return { moving: steps.filter((value) => value >= 0.5).length / steps.length, total: measuredMove(measured) };
  };
  const handheld = await measure("selfie-handheld");
  assert.ok(handheld.moving >= 0.6, `handheld moved in ${handheld.moving} of steps`);
  const tripod = await measure("tripod");
  assert.ok(tripod.moving <= 0.2, `tripod moved in ${tripod.moving} of steps`);
});

test("persona v2: portrait is the identity image, a sheet must exist, marks are a list of phrases", async (t) => {
  const dir = await tempDir(t);
  const file = await writePersona(dir);
  const persona = await loadPersona(file);
  assert.equal(persona.identity_image, path.join(dir, "portrait.png"));
  assert.equal(persona.sheet, path.join(dir, "sheet.png"));
  const raw = JSON.parse(await readFile(file, "utf8"));
  assert.match(checkPersona({ ...raw, sheet: "missing.png" }, { base: dir }).problems.join(), /sheet not found/);
  assert.match(checkPersona({ ...raw, marks: "freckles" }, { base: dir }).problems.join(), /marks: a list/);
  assert.match(checkPersona({ ...raw, portrait: undefined }, { base: dir }).problems.join(), /identity_image \(or portrait\)/);
});

test("prompts: the reference route names Video 1 as the camera, the sheet and portrait as the person, Audio 1 as the words; marks go into every route", async (t) => {
  const dir = await tempDir(t);
  const persona = await loadPersona(await writePersona(dir));
  const set = { id: "bed-sitting", scene: "On a bed.", framing: "medium", light: "Daylight." };
  const take = { text: "Okay so nobody tells you this.", seconds: 3, role: "single", camera: "propped" };
  const { prompt } = takePrompt({ persona, set, take, route: "reference" });
  assert.match(prompt, /Video 1 is the camera only: a phone propped up/);
  assert.match(prompt, /Image 1 \(character sheet\) and Image 2 \(face close-up\)/);
  assert.match(prompt, /light freckles across the nose, a small mole beside the mouth, small gold hoop earrings/);
  assert.match(prompt, /words of Audio 1 word for word/);
  assert.match(prompt, /No beauty filter, no skin smoothing/);
  assert.doesNotMatch(prompt, /On a bed/, "the room comes from Video 1, not the set's words");
  const noSheet = takePrompt({ persona: { ...persona, sheet: undefined }, set, take, route: "reference" }).prompt;
  assert.match(noSheet, /the person from Image 1:/);
  assert.match(takePrompt({ persona, set, take, route: "lipsync" }).prompt, /Keep exactly these details: light freckles/);
  // A persona without marks keeps its old prompt, so takes already made stay valid.
  const plain = { ...persona, marks: undefined, accessory: undefined };
  assert.doesNotMatch(takePrompt({ persona: plain, set, take, route: "lipsync" }).prompt, /Keep exactly these details/);
});

test("referenceTakeInput on Wan 3.0 Prime's schema: video, images and audio references, whole seconds, 720p, its own sound on", async (t) => {
  const dir = await tempDir(t);
  const wav = path.join(dir, "t1.wav");
  await createTestVoiceProvider().synthesize({ text: "hello there", outFile: wav });
  const clip = path.join(dir, "rig.mp4");
  await writeFile(clip, "not really a video");
  const props = { prompt: {}, reference_video_urls: { type: "array" }, reference_image_urls: { type: "array" }, reference_audio_urls: { type: "array" }, audio: { type: "boolean" }, duration: { type: "integer", minimum: 2, maximum: 30 }, resolution: { enum: ["480p", "720p", "1080p"] }, aspect_ratio: { enum: ["adaptive", "16:9", "9:16"] }, enable_prompt_expansion: { type: "boolean" }, seed: {} };
  const take = { id: "t1", prompt: "P", seconds: 5, audio_seconds: 4.2 };
  const input = await referenceTakeInput({ take, props, reference: { video: clip, images: [PNG, PNG] }, audio: wav });
  assert.match(input.reference_video_urls[0], /^data:video\/mp4;base64,/);
  assert.equal(input.reference_image_urls.length, 2);
  assert.match(input.reference_audio_urls[0], /^data:audio\/wav;base64,/);
  assert.deepEqual({ duration: input.duration, resolution: input.resolution, aspect: input.aspect_ratio, audio: input.audio }, { duration: 5, resolution: "720p", aspect: "9:16", audio: true });
  assert.ok(!("enable_prompt_expansion" in input), "phase 0 ran with the model's own prompt expansion");
  assert.equal((await referenceTakeInput({ take, props, tier: "draft", reference: { video: clip, images: [PNG] }, audio: wav })).resolution, "480p");
  await assert.rejects(referenceTakeInput({ take, props: { prompt: {}, image_url: {} }, reference: { video: clip, images: [PNG] }, audio: wav }), /not a reference-to-video model/);
  // The quote counts the reference clip's seconds as well as the output's.
  const fetch = async (url) => {
    const u = new URL(url);
    const json = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
    if (u.pathname === "/v1/models/pricing") return json({ prices: [{ endpoint_id: u.searchParams.get("endpoint_id"), currency: "USD", unit: "seconds", unit_price: 0.05 }] });
    throw new Error(`unexpected ${url}`);
  };
  const fal = createFalPresenter({ model: "alibaba/wan-3.0-prime/reference-to-video", route: "reference", fetch, env: { FAL_KEY: "test-key" } });
  assert.deepEqual(await fal.quote({ seconds: 6, audio_seconds: 4.2 }), { amount: 0.5, unit: "usd" });
  await assert.rejects(fal.submit({ id: "t1", prompt: "P", audio_seconds: 4 }, "final", { audio: wav }), /reference clip, images and audio/);
});

test("planPresenter on the reference route: the camera comes from the set or --camera, and is part of the take", async (t) => {
  const dir = await tempDir(t);
  const persona = await writePersona(dir, { set: "car-yap" });
  const ws = path.join(dir, "ws");
  const plan = await planPresenter(ws, { script: "Okay so nobody tells you this. You can mute a group chat without leaving it.", persona, route: "reference" });
  assert.ok(plan.takes.every((take) => take.camera === "propped"), "a car's phone sits on the dashboard");
  assert.equal(plan.persona.sheet, path.join(dir, "sheet.png"));
  const walked = await planPresenter(ws, { script: "Okay so nobody tells you this. You can mute a group chat without leaving it.", persona, route: "reference", camera: "selfie-walking" });
  assert.ok(walked.takes.every((take) => take.camera === "selfie-walking"));
  assert.notEqual(walked.takes[0].take_hash, plan.takes[0].take_hash, "another camera is another take");
  await assert.rejects(planPresenter(ws, { script: "Hi there you.", persona, route: "reference", camera: "drone" }), /--camera is one of/);
});

test("voiceLag finds how late a take's own sound runs against the voice", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const wav = path.join(dir, "voice.wav");
  await createTestVoiceProvider().synthesize({ text: "okay so nobody tells you this but you can mute it", outFile: wav });
  const late = path.join(dir, "late.mp4");
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=gray:s=270x480:d=5:r=30", "-i", wav, "-filter_complex", "[1:a]adelay=120,apad[a]", "-map", "0:v", "-map", "[a]", "-t", "5", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", late]);
  const lag = await voiceLag(late, wav);
  assert.ok(Math.abs(lag - 0.12) <= 0.03, `lag ${lag}`);
  const other = path.join(dir, "other.mp4");
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=gray:s=270x480:d=4:r=30", "-f", "lavfi", "-i", "sine=frequency=300:duration=4", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", other]);
  assert.equal(await voiceLag(other, wav), 0, "a sound that is not the voice moves nothing");
});

test("voicePlacement follows a take the model slowed part way through: each half of the line at its own lag", MEDIA, async (t) => {
  const dir = await tempDir(t);
  // Words of uneven length and spacing, as speech is (an even beat would match at more than one lag).
  const spans = [[0.1, 0.3], [0.38, 0.52], [0.6, 1.05], [1.12, 1.3], [1.4, 1.5], [1.56, 1.95], [2.05, 2.2], [2.26, 2.7], [2.78, 2.9], [3.0, 3.45], [3.5, 3.62], [3.7, 4.2]];
  const names = ["okay", "so", "nobody", "tells", "you", "this", "but", "you", "can", "mute", "it", "anyway"];
  const words = spans.map(([start, end], i) => ({ word: names[i], start, end }));
  const wav = path.join(dir, "voice.wav");
  const gain = spans.map(([start, end], i) => `${0.4 + (i % 3) * 0.3}*between(t,${start},${end})`).join("+");
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=220:sample_rate=24000:duration=4.5", "-af", `volume='${gain}':eval=frame`, wav]);
  // 100 ms late, then a 300 ms pause the model added before "but".
  const take = path.join(dir, "take.mp4");
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=gray:s=270x480:d=6:r=30", "-i", wav, "-filter_complex", "[1:a]asplit[a][b];[a]atrim=0:2.0,adelay=100[x];[b]atrim=2.0,asetpts=PTS-STARTPTS,adelay=2400[y];[x][y]amix=inputs=2:normalize=0,apad=whole_dur=6[s]", "-map", "0:v", "-map", "[s]", "-t", "6", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", take]);
  const pieces = await voicePlacement(take, wav, words);
  const at = (word) => lagAt(pieces, words.find((entry) => entry.word === word).start + 0.01);
  assert.ok(Math.abs(at("nobody") - 0.1) <= 0.03, `before the pause ${at("nobody")}`);
  assert.ok(Math.abs(at("mute") - 0.4) <= 0.03, `after the pause ${at("mute")}`);
  assert.equal(pieces[0].from, 0);
  assert.equal(pieces.length, 2, "one cut, where the pause is: lags within 40 ms stay one piece");
  assert.ok(pieces[0].to > 1.95 && pieces[0].to < 2.05, `cut in the quiet between "this" and "but" (${pieces[0].to})`);
});

test("placeVoice: a word the model skipped (the lag steps back) is dropped, not doubled; one gain levels the take", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const voice = path.join(dir, "voice.wav");
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=220:sample_rate=48000:duration=3", "-af", "volume='0.05*between(t,0.1,0.9)+0.05*between(t,1.0,1.4)+0.05*between(t,1.5,2.8)':eval=frame", voice]);
  // "and" (1.0–1.4) is not on the lips: the take jumps from 0.3 s late to 0.05 s late.
  const pieces = [{ from: 0, to: 0.95, lag: 0.3 }, { from: 0.95, to: 1.45, lag: 0.35 }, { from: 1.45, to: 3, lag: 0.05 }];
  const out = path.join(dir, "placed.wav");
  const { dropped } = await placeVoice(voice, pieces, 3.2, out);
  assert.ok(dropped.some(([a, b]) => a <= 1.0 && b >= 1.4), JSON.stringify(dropped));
  const { stdout } = await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", out, "-f", "f32le", "-ac", "1", "-"], { encoding: "buffer", maxBuffer: 64 << 20 });
  const placed = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length));
  const rms = (a, b) => Math.sqrt(placed.slice(a * 48000, b * 48000).reduce((sum, v) => sum + v * v, 0) / ((b - a) * 48000));
  assert.ok(rms(0.45, 1.15) > 0.05, "the first words, 0.3 s late");
  assert.ok(rms(1.25, 1.45) < 0.01, "nothing between them: the skipped word is gone");
  assert.ok(Math.abs(rms(1.6, 2.7) - rms(0.5, 1.1)) < 0.01, "not doubled where the pieces met");
  assert.ok(Math.abs(rms(0.5, 1.1) - 0.09) < 0.02, `levelled to the speech level (${rms(0.5, 1.1)})`);
});

test("removeClicks bridges a click isolation added and keeps an edge the clean voice has too", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const clean = path.join(dir, "clean.wav"), noisy = path.join(dir, "noisy.wav");
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=200:sample_rate=48000:duration=1", "-af", "volume=0.1", clean]);
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", clean, "-af", "volume='if(between(t,0.5,0.5002),8,1)':eval=frame", noisy]);
  const read = async (file) => { const { stdout } = await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", file, "-f", "f32le", "-ac", "1", "-"], { encoding: "buffer", maxBuffer: 64 << 20 }); return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length)); };
  // A spike written straight into the samples: volume=frame works per audio frame, not per sample.
  const spiked = await read(clean);
  spiked[24000] = 0.9;
  const raw = path.join(dir, "spiked.f32");
  await writeFile(raw, Buffer.from(spiked.buffer));
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "f32le", "-ar", "48000", "-ac", "1", "-i", raw, "-c:a", "pcm_s16le", noisy]);
  assert.ok(clickPoints(await read(noisy)).length > 0);
  assert.ok(await removeClicks(noisy, clean) > 0);
  assert.equal(clickPoints(await read(noisy)).length, 0, "the click is gone");
  assert.equal(await removeClicks(noisy, noisy), 0, "an edge the reference has is left alone");
});

test("join --voice-isolation: the clean voice is isolated once (short lines padded to the 4.6 s minimum) and kept for the next join", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const persona = await writePersona(dir);
  const ws = path.join(dir, "ws");
  const provider = {
    id: "fal", route: "reference", model: "fake/reference",
    async quote() { return { amount: 0.1, unit: "usd" }; },
    async submit(take, _tier, options) { return { id: take.id, audio: options.audio, seconds: Math.ceil(take.audio_seconds) }; },
    async poll() { return { state: "done" }; },
    async fetch(job, outDir) {
      await mkdir(outDir, { recursive: true });
      const file = path.join(outDir, `${job.id}.mp4`);
      await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=gray:s=360x640:d=${job.seconds}:r=30`, "-i", job.audio, "-filter_complex", "[1:a]adelay=100,apad[a]", "-map", "0:v", "-map", "[a]", "-t", String(job.seconds), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", file]);
      return { file, model: "fake/reference", licence: "test licence" };
    }
  };
  const calls = [];
  const isolation = async (input, output, { durationSeconds }) => { calls.push({ input, durationSeconds }); await copyFile(input, output); };
  await runPresenter(ws, { script: "Mute the group chat.", persona, route: "reference", provider, voice: createTestVoiceProvider(), transcribe: null, pollMs: 1, budget: { usd: 5 }, voiceIsolation: "elevenlabs", isolation });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].durationSeconds >= 4.6, `padded to ${calls[0].durationSeconds} s`);
  assert.ok(existsSync(path.join(ws, "presenter/audio/t1.dry.wav")));
  await joinTakes(ws, { isolate: "elevenlabs", isolation });
  assert.equal(calls.length, 1, "the isolated voice is kept");
  await assert.rejects(joinTakes(ws, { isolate: "studio", isolation }), /elevenlabs or none/);
});

test("an inline set keeps its camera; the words check hears a compound either way", async () => {
  const set = { id: "ute-dash", scene: "a ute cab", framing: "chest up", light: "daylight" };
  assert.equal((await resolveSet({ ...set, camera: "propped" })).camera, "propped");
  assert.equal((await resolveSet(set)).camera, undefined);
  await assert.rejects(resolveSet({ ...set, camera: "drone" }), /camera must be one of/);
  assert.equal(wordDiff("runner and blacktype chances", "runner and black type chances").accuracy, 1);
  assert.equal(wordDiff("the black type", "the blacktype").accuracy, 1);
  assert.ok(wordDiff("a cat sat", "a dog sat").accuracy < 1);
});

test("runPresenter on the reference route: the rig clip, sheet, portrait and voice go to the model; the voice is laid on at the take's lag", MEDIA, async (t) => {
  const dir = await tempDir(t);
  const persona = await writePersona(dir);
  const ws = path.join(dir, "ws");
  const submits = [];
  const provider = {
    id: "fal", route: "reference", model: "fake/reference",
    async quote(take) { return { amount: Math.round(0.05 * 2 * Math.ceil(take.audio_seconds ?? take.seconds) * 10000) / 10000, unit: "usd" }; },
    async submit(take, _tier, options) { submits.push({ take: take.id, ...options }); return { id: `${take.id}-${submits.length}`, audio: options.audio, seconds: Math.ceil(take.audio_seconds) }; },
    async poll() { return { state: "done" }; },
    // The model plays the line itself, 100 ms late, as Wan did in phase 0.
    async fetch(job, outDir) {
      await mkdir(outDir, { recursive: true });
      const file = path.join(outDir, `${job.id}.mp4`);
      await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=gray:s=360x640:d=${job.seconds}:r=30`, "-i", job.audio, "-filter_complex", "[1:a]adelay=100,apad[a]", "-map", "0:v", "-map", "[a]", "-t", String(job.seconds), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", file]);
      return { file, model: "fake/reference", licence: "test licence" };
    }
  };
  const notes = [];
  const manifest = await runPresenter(ws, { script: "Okay so nobody tells you this. You can mute a group chat without leaving it.", persona, route: "reference", provider, voice: createTestVoiceProvider(), transcribe: null, pollMs: 1, budget: { usd: 5 }, notice: (line) => notes.push(line) });
  assert.equal(manifest.status, "ready", JSON.stringify(manifest.takes));
  assert.ok(submits.length >= 1);
  for (const submit of submits) {
    assert.match(submit.reference.video, /presenter\/rig\/t\d+\.mp4$/);
    assert.deepEqual(submit.reference.images, [path.join(dir, "sheet.png"), path.join(dir, "portrait.png")], "the sheet is Image 1, the portrait Image 2");
    assert.match(submit.audio, /\.wav$/);
    assert.ok(existsSync(submit.reference.video));
  }
  assert.ok(notes.some((line) => /reference clip \d+ s, selfie-handheld/.test(line)));
  const words = JSON.parse(await readFile(path.join(ws, manifest.words), "utf8"));
  assert.ok(words[0].start >= 0.08, `the words move with the lips (first at ${words[0].start})`);
  // Again: the rig clips and takes are kept, nothing is made or paid twice.
  const before = submits.length;
  await runPresenter(ws, { script: "Okay so nobody tells you this. You can mute a group chat without leaving it.", persona, route: "reference", provider, voice: createTestVoiceProvider(), transcribe: null, pollMs: 1, budget: { usd: 5 } });
  assert.equal(submits.length, before);
});

// A fal client stand-in for persona make: records each request, saves a small file per image.
function fakeImageClient() {
  const submits = [];
  return {
    submits,
    async meta(model) {
      const properties = model.includes("gpt-image") ? { prompt: {}, image_size: { anyOf: [{ $ref: "#/ImageSize" }, { enum: ["square_hd", "portrait_4_3", "landscape_16_9"] }] }, output_format: { enum: ["jpeg", "png"] }, ...(model.includes("edit") ? { image_urls: {} } : {}) }
        : model.includes("edit") ? { prompt: {}, image_urls: {}, aspect_ratio: { enum: ["3:4", "16:9"] } } : { prompt: {}, aspect_ratio: { enum: ["3:4", "16:9"] }, raw: { type: "boolean" }, output_format: { enum: ["jpeg", "png"] } };
      return { openapi: { components: { schemas: { Input: { properties } } } } };
    },
    async submit(model, input) { submits.push({ model, input }); return { request_id: `r${submits.length}`, response_url: `https://queue.fal.run/${model}/requests/r${submits.length}` }; },
    async poll() { return { state: "done" }; },
    async call(url) { return { images: [{ url: `https://v3.fal.media/${url.split("/").at(-1)}.jpg`, content_type: "image/jpeg" }] }; },
    async download(_url, _type, outDir, name) { await mkdir(outDir, { recursive: true }); const file = path.join(outDir, `${name}.jpg`); await copyFile(PNG, file); return file; }
  };
}

test("characterSpec: marks, an accessory, clothes and a room drawn for each persona, the same every time for one id", () => {
  const a = characterSpec({ id: "mia", brief: "22-year-old woman, olive skin, long dark wavy hair" });
  assert.deepEqual(characterSpec({ id: "mia", brief: "22-year-old woman, olive skin, long dark wavy hair" }), a);
  assert.equal(a.marks.length, 2);
  assert.notEqual(a.marks[0], a.marks[1]);
  assert.ok(a.accessory && a.wardrobe && a.room);
  assert.deepEqual(characterSpec({ id: "mia", brief: "22-year-old woman, olive skin, long hair", marks: ["a scar on the chin"], accessory: "a nose ring" }).marks, ["a scar on the chin"]);
  assert.throws(() => characterSpec({ id: "x", brief: "a woman" }), /at least four words/);
  const portrait = portraitPrompt(a);
  assert.match(portrait, /Self-portrait selfie shot on an iPhone front-facing camera, vertical 3:4/);
  assert.match(portrait, new RegExp(a.marks[0]));
  assert.match(portrait, /No retouch, no smooth-skin filter, no beauty filter/);
  assert.match(sheetPrompt(a), /six views/);
});

test("persona make: portrait candidates in raw mode, the judge keeps the least AI-looking, the sheet from it, rechecked once; persona.json ready", async (t) => {
  const dir = path.join(await tempDir(t), "mia");
  const client = fakeImageClient();
  const asked = [];
  const judge = {
    async runStructured({ schema, images }) {
      asked.push({ schema: schema.required.join(), images: images.length });
      if (schema.required.includes("pick")) return { value: { pick: 2, reason: "real skin" } };
      // The portrait came out with a mole of its own and none of the planned marks.
      if (schema.required.includes("visible")) return { value: { visible: [], other: ["a small mole on the chin"], accessory: "small gold hoops" } };
      return { value: asked.filter((entry) => entry.schema === "ok,problems").length === 1 ? { ok: false, problems: ["skin smoothed"] } : { ok: true, problems: [] } };
    }
  };
  const notes = [];
  const made = await makePersona(dir, { brief: "22-year-old woman, olive skin, long dark wavy hair", model: "fal-ai/flux-pro/v1.1-ultra", sheetModel: "fal-ai/nano-banana-pro/edit", client, judge, notice: (line) => notes.push(line) });
  const portraits = client.submits.filter((submit) => submit.model.includes("ultra"));
  assert.equal(portraits.length, 2);
  assert.ok(portraits.every((submit) => submit.input.raw === true && submit.input.aspect_ratio === "3:4" && submit.input.output_format === "jpeg"));
  const sheets = client.submits.filter((submit) => submit.model.includes("edit"));
  assert.equal(sheets.length, 2, "a smoothed sheet is made once more");
  assert.ok(sheets.every((submit) => submit.input.aspect_ratio === "16:9" && submit.input.image_urls.length === 1));
  assert.equal(made.persona.made.picked, "portrait-2.jpg");
  assert.deepEqual(made.persona.marks, ["a small mole on the chin"], "the persona keeps what the portrait shows");
  assert.equal(made.persona.made.planned_marks.length, 2);
  assert.match(sheets[0].input.prompt, /a small mole on the chin; small gold hoops/);
  assert.ok(notes.some((line) => /the portrait shows a small mole on the chin/.test(line)));
  assert.deepEqual(made.problems, []);
  const persona = await loadPersona(made.file);
  assert.equal(persona.identity_rights, "owned");
  assert.deepEqual(persona.marks, ["a small mole on the chin"]);
  assert.ok(existsSync(persona.sheet) && existsSync(persona.identity_image));
  assert.equal(persona.voice.voice_id, "Jessica");
  // A model that names its sizes gets the name.
  const named = fakeImageClient();
  await makePersona(path.join(dir, "..", "named"), { brief: "30-year-old man, short brown hair, beard", model: "openai/gpt-image-2", sheetModel: "openai/gpt-image-2/edit", candidates: 1, client: named });
  assert.deepEqual(named.submits.map((submit) => submit.input.image_size), ["portrait_4_3", "landscape_16_9"]);
  await assert.rejects(makePersona(path.join(dir, "..", "own"), { brief: "30-year-old man, short brown hair, beard", portrait: PNG, client }), /--rights/);
});

test("persona import-kit: each <name>-portrait with its sheet becomes a persona; rights are required", async (t) => {
  const dir = await tempDir(t);
  const kit = path.join(dir, "characters");
  await mkdir(kit);
  for (const file of ["nia-portrait.jpg", "nia-sheet.jpg", "ava-portrait.png"]) await copyFile(PNG, path.join(kit, file));
  await assert.rejects(importKit(kit, { out: path.join(dir, "personas") }), /--rights/);
  const judge = { async runStructured() { return { value: { description: "early-twenties woman, deep brown skin, box braids", marks: ["a gap between the front teeth"], accessory: "a thin silver nose ring", wardrobe: "a cream hoodie" } }; } };
  const made = await importKit(kit, { out: path.join(dir, "personas"), rights: "licensed", judge });
  assert.deepEqual(made.map((entry) => [entry.id, entry.sheet]).sort(), [["ava", false], ["nia", true]]);
  const nia = await loadPersona(path.join(dir, "personas", "nia", "persona.json"));
  assert.equal(nia.identity_rights, "licensed");
  assert.equal(nia.accessory, "a thin silver nose ring");
  assert.ok(nia.sheet.endsWith("sheet.jpg"));
  assert.deepEqual(await importKit(kit, { out: path.join(dir, "personas"), rights: "licensed", judge }), [], "an existing persona is left as it is");
});

test("launchclip presenter layout is for the reference route; plan prints each take's camera", async (t) => {
  const dir = await tempDir(t);
  const persona = await writePersona(dir);
  const ws = path.join(dir, "ws");
  const out = [];
  const errors = [];
  const io = { stdout: { write: (text) => out.push(text) }, stderr: { write: (text) => errors.push(text) } };
  await runCli(["presenter", "plan", ws, "--script", "Okay so nobody tells you this.", "--persona", persona, "--route", "reference", "--camera", "tripod"], io);
  assert.match(out.join(""), /tripod/);
  await runCli(["presenter", "plan", ws, "--script", "Okay so nobody tells you this.", "--persona", persona], io);
  const refused = await runCli(["presenter", "layout", ws], io).then(() => errors.join(""), (error) => String(error?.message ?? error));
  assert.match(refused, /reference route/);
  process.exitCode = 0;
});

test("make --persona: make writes the script, the persona says it on the reference route, and the recording is edited as a footage-led take", MEDIA, async (t) => {
  const { runMake } = await import("../src/make/index.js");
  const { DEFAULT_BRAND } = await import("@launchclip/core/planning-prompt.mjs");
  const { NARRATION, fakeFinish } = await import("./helpers/make_fakes.js");
  const dir = await tempDir(t);
  const persona = await writePersona(dir);
  const out = path.join(dir, "project");
  const submits = [];
  const provider = {
    id: "fal", route: "reference", model: "fake/reference",
    async quote(take) { return { amount: 0.1 * Math.ceil(take.audio_seconds ?? take.seconds), unit: "usd" }; },
    async submit(take, _tier, options) { submits.push({ take: take.id, ...options }); return { id: `${take.id}-${submits.length}`, audio: options.audio, seconds: Math.ceil(take.audio_seconds) }; },
    async poll() { return { state: "done" }; },
    async fetch(job, outDir) {
      await mkdir(outDir, { recursive: true });
      const file = path.join(outDir, `${job.id}.mp4`);
      await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=gray:s=360x640:d=${job.seconds}:r=30`, "-i", job.audio, "-map", "0:v", "-map", "1:a", "-t", String(job.seconds), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", file]);
      return { file, model: "fake/reference", licence: "test licence" };
    }
  };
  const planned = [];
  const client = {
    provider: "openai",
    async runStructured(request) {
      const usage = { input_tokens: 10, output_tokens: 10 };
      if (request.schemaName === "launchclip_make_script") assert.match(JSON.stringify(request.input ?? request), /Spoken to camera: one person films themselves/);
      if (request.schemaName === "launchclip_make_script") return { model: "gpt-5.6-luna", value: { title: "Ledgerly", narration: NARRATION }, usage };
      if (request.schemaName === "launchclip_direction") return { model: "gpt-5.6-luna", value: { direction_json: "" }, usage };
      planned.push(request.input);
      const duration = Number(/"duration":([\d.]+)/.exec(request.input)[1]);
      const board = { schema: "launchclip.story.v1", lane: "footage-led", format: { width: 1080, height: 1920, fps: 30, duration }, brand: DEFAULT_BRAND, audio: { words: "NARRATION.json" }, base: "assets/base-edit.mp4",
        scenes: [{ id: "c1", module: "emphasis-caption", track: 1, start: "word:Ledgerly", end: "word:invoice", params: { text: "Every payout" } }], overlays: [{ type: "captions", style: "word-highlight" }] };
      return { model: "gpt-5.6-luna", value: { storyboard_json: JSON.stringify(board) }, usage };
    }
  };
  const inventory = async (inventoryDir) => ({ dir: inventoryDir, entries: [], counts: {}, summary: [] });
  const adapters = {
    env: {}, client: { client, provider: "openai", model: "gpt-5.6-luna", spec: "openai:gpt-5.6-luna", vision: false }, inventory, finish: fakeFinish([]), notice() {},
    subject: { probe: async () => ({ probe: { usable: false, reasons: ["test"], people: "none" }, cached: false }) },
    presenter: { provider, voice: createTestVoiceProvider(), transcribe: null, look: null, pollMs: 1 }
  };
  const options = { out, voice: "test", persona, camera: "propped", duration: "8" };
  await assert.rejects(runMake("A short UGC video about Ledgerly", { ...options, budget: undefined }, adapters).then((report) => { if (report.status === "failed") throw new Error(JSON.stringify(report.stages)); }), /budget/);
  const report = await runMake("A short UGC video about Ledgerly", { ...options, budget: "3usd" }, adapters);
  assert.equal(report.status, "ready-for-review", JSON.stringify(report.stages));
  assert.equal(report.routing.lane, "footage-led");
  assert.equal(report.routing.aspect, "9:16", "a presenter is portrait unless told otherwise");
  assert.ok(submits.length >= 1 && submits.every((submit) => /presenter\/rig\/t\d+\.mp4$/.test(submit.reference.video)));
  assert.equal(report.base_edit.status, "generated");
  assert.ok(existsSync(path.join(out, "assets/base-edit.mp4")));
  assert.equal(report.script.source, "model");
  assert.equal(report.script.presenter.route, "reference");
  assert.ok(report.costs.items.some((item) => item.stage === "generate" && item.product === "generation-presenter"), "the takes are in make's costs");
  assert.ok(report.notices.some((line) => /AI-generated/.test(line)));
  assert.match(planned.at(-1), /base: "assets\/base-edit\.mp4"/);
  const plan = JSON.parse(await readFile(path.join(out, "presenter/PLAN.json"), "utf8"));
  assert.ok(plan.takes.every((take) => take.camera === "propped"));
  // Again: the takes are reused, nothing is paid twice.
  const before = submits.length;
  await runMake("A short UGC video about Ledgerly", { ...options, budget: "3usd" }, adapters);
  assert.equal(submits.length, before);
});

test("make --persona refuses what it cannot do", async () => {
  const { makeOptionsFromFlags, validateMakeOptions } = await import("../src/make/options.js");
  const { presenterRouteProblem } = await import("../src/make/presenter.js");
  assert.match(presenterRouteProblem({ lane: "footage-led", base: { path: "me.mp4" } }), /already has a recording with speech \(me\.mp4\)/);
  assert.match(presenterRouteProblem({ lane: "motion" }, { animation: true }), /character story/);
  assert.equal(presenterRouteProblem({ lane: "motion" }), null);
  assert.deepEqual([makeOptionsFromFlags({ persona: "p.json", "presenter-model": "m", camera: "tripod" })].map(({ persona, presenterModel, camera }) => ({ persona, presenterModel, camera })), [{ persona: "p.json", presenterModel: "m", camera: "tripod" }]);
  assert.throws(() => validateMakeOptions({ camera: "tripod" }), /add --persona/);
});
