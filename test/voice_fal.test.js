import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { create, mergeAlignment } from "../src/voice/fal.js";
import { getVoiceProvider, listVoiceProviders } from "../src/voice/index.js";

// fal returns the alignment in chunks, one per word with its leading space (live shape, 2026-12).
const TIMESTAMPS = [
  { characters: ["O", "k", "a", "y", ","], character_start_times_seconds: [0, 0.06, 0.12, 0.18, 0.24], character_end_times_seconds: [0.06, 0.12, 0.18, 0.24, 0.72] },
  { characters: [" ", "s", "a", "v", "e"], character_start_times_seconds: [0.72, 0.78, 0.84, 0.9, 0.96], character_end_times_seconds: [0.78, 0.84, 0.9, 0.96, 1.02] },
  { characters: [" ", "t", "h", "i", "s", "."], character_start_times_seconds: [1.02, 1.08, 1.14, 1.2, 1.26, 1.32], character_end_times_seconds: [1.08, 1.14, 1.2, 1.26, 1.32, 1.5] }
];

function fakeFal({ seconds = 1.6 } = {}) {
  const calls = [];
  const pcm = Buffer.alloc(Math.round(seconds * 24000) * 2);
  for (let i = 0; i < pcm.length / 2; i++) pcm.writeInt16LE(Math.round(8000 * Math.sin(i / 10)), i * 2);
  const json = (value) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? "GET", body: init.body ? JSON.parse(init.body) : null, auth: init.headers?.Authorization });
    if (String(url).includes("/v1/models")) return json({ models: [] });
    if (init.method === "POST") return json({ request_id: "r1", status_url: "https://queue.fal.run/x/requests/r1/status", response_url: "https://queue.fal.run/x/requests/r1" });
    if (String(url).endsWith("/status")) return json({ status: "COMPLETED" });
    if (String(url).endsWith("/r1")) return json({ audio: { url: "https://v3b.fal.media/files/out.pcm", content_type: "application/octet-stream" }, timestamps: TIMESTAMPS });
    if (String(url).endsWith("out.pcm")) return new Response(pcm, { status: 200 });
    return new Response("not found", { status: 404 });
  };
  return { fetch, calls };
}

test("mergeAlignment joins fal's chunks into one character alignment", () => {
  const merged = mergeAlignment(TIMESTAMPS);
  assert.equal(merged.characters.join(""), "Okay, save this.");
  assert.equal(merged.character_end_times_seconds.length, merged.characters.length);
  assert.equal(mergeAlignment(null), null);
  assert.equal(mergeAlignment([]), null);
});

test("fal voice: ElevenLabs on fal, raw PCM to a WAV, word timings from the alignment", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-fal-voice-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { fetch, calls } = fakeFal();
  const voice = create({ fetch, env: { FAL_KEY: "k" }, pollMs: 1 });
  const made = await voice.synthesize({ text: "Okay, save this.", voice: "Aria", outFile: path.join(dir, "t1.wav") });
  const submit = calls.find((call) => call.method === "POST");
  assert.match(submit.url, /queue\.fal\.run\/fal-ai\/elevenlabs\/tts\/eleven-v3$/);
  assert.deepEqual(submit.body, { text: "Okay, save this.", voice: "Aria", timestamps: true, output_format: "pcm_24000" });
  assert.equal(submit.auth, "Key k");
  assert.deepEqual(made.words.map((word) => word.text), ["Okay,", "save", "this."]);
  assert.equal(made.words[1].start, 0.78);
  assert.equal(made.provider, "fal");
  assert.equal(made.duration, 1.6);
  const wav = await readFile(made.file);
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt32LE(24), 24000);
});

test("fal voice: needs FAL_KEY and text; registered as --voice fal", async () => {
  assert.ok(listVoiceProviders().includes("fal"));
  await assert.rejects(create({ env: {}, fetch: fakeFal().fetch }).synthesize({ text: "Hi.", outFile: "x.wav" }), /FAL_KEY/);
  await assert.rejects(create({ env: { FAL_KEY: "k" } }).synthesize({ text: " ", outFile: "x.wav" }), /non-empty text/);
  assert.equal(getVoiceProvider("fal", { env: { FAL_KEY: "k" } }).name, "fal");
});
