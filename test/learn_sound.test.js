// The sound layer (docs/LEARNED_STYLES_RFC.md §4.5, phase 6): known-answer
// mixes drawn in code (a pitched "voice" on word times over a noise bed ducked
// from the word times), so the estimates are checked against true stems.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LEVELS, levelAt, voiceMargins, wordDuck } from "@launchclip/core/sound/levels.mjs";
import { estimateMargins, learnSound, measureDucking, sectionBeds, SOUND_LAYER_SCHEMA, soundLayer } from "../src/learn/sound.js";

const RATE = 24000;
const DURATION = 24;
const db = (value) => 10 ** (value / 20);
const sections = [{ id: "s1", from: 0, to: 8 }, { id: "s2", from: 8, to: 16 }, { id: "s3", from: 16, to: 24 }];

// Phrases of six 0.3 s words 0.2 s apart, a 1.6 s pause between phrases.
const WORDS = [];
for (let t = 0.4; t < DURATION - 3; t += 6 * 0.5 + 1.4) for (let i = 0; i < 6; i += 1) WORDS.push({ text: `w${WORDS.length}`, start: t + i * 0.5, end: t + i * 0.5 + 0.3 });

function noise(seed) {
  let state = seed >>> 0;
  return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32 * 2 - 1; };
}

/** {voice, bed, mix} at `rate`: the bed ducked to `level` around words (LEVELS pre/post), and out over `out` sections. */
function clip(rate, { level = 0.3, out = [] } = {}) {
  const n = Math.round(DURATION * rate);
  const duck = wordDuck(WORDS, { sections, depth: level, duration: DURATION });
  const rand = noise(7);
  const voice = new Float32Array(n), bed = new Float32Array(n), mix = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const t = i / rate;
    const word = WORDS.find((entry) => t >= entry.start && t < entry.end);
    const shape = word ? Math.sin(Math.PI * (t - word.start) / (word.end - word.start)) : 0;
    voice[i] = db(-18) * shape * (Math.sin(2 * Math.PI * 180 * t) + 0.5 * Math.sin(2 * Math.PI * 360 * t) + 0.3 * Math.sin(2 * Math.PI * 900 * t));
    const silent = out.some((id) => { const s = sections.find((entry) => entry.id === id); return t >= s.from && t < s.to; });
    bed[i] = silent ? 0 : db(-24) * rand() * levelAt(duck, t);
    mix[i] = voice[i] + bed[i];
  }
  return { voice, bed, mix };
}

test("margin: on a stationary bed ducked from the words, the estimate is within 1 LU of the stems", () => {
  const { voice, bed, mix } = clip(RATE);
  const truth = voiceMargins({ voice, bed, rate: RATE, words: WORDS, sections }).sections;
  const estimate = estimateMargins({ mix, rate: RATE, words: WORDS, sections });
  assert.equal(estimate.length, truth.length);
  for (const row of estimate) {
    const known = truth.find((entry) => entry.id === row.id);
    assert.ok(Math.abs(row.integrated_lu - known.integrated_lu) <= 1, `${row.id}: estimate ${row.integrated_lu} LU, stems ${known.integrated_lu} LU`);
  }
});

test("ducking: depth, pre and post read back the duck that made the mix", () => {
  const level = 0.3;
  const duck = measureDucking({ mix: clip(RATE, { level }).mix, rate: RATE, words: WORDS });
  assert.ok(duck.n >= 3, JSON.stringify(duck));
  assert.ok(Math.abs(duck.depth_db - -20 * Math.log10(level)) <= 1, `depth ${duck.depth_db} dB, made ${(-20 * Math.log10(level)).toFixed(2)} dB`);
  assert.ok(Math.abs(duck.pre - LEVELS.pre) <= 0.05, `pre ${duck.pre} s, made ${LEVELS.pre} s`);
  assert.ok(Math.abs(duck.post - LEVELS.post) <= 0.06, `post ${duck.post} s, made ${LEVELS.post} s`);
});

test("dropouts: a section with the music out is out, the others in", () => {
  const rows = sectionBeds({ mix: clip(RATE, { out: ["s2"] }).mix, rate: RATE, words: WORDS, sections });
  assert.deepEqual(rows.map((row) => row.music), ["in", "out", "in"]);
});

test("learnSound: estimated margins are unreliable and never a rule or a setting; separated stems are trusted", async () => {
  const cache = new Map();
  const decode = (file, rate) => { const key = `${file}@${rate}`; if (!cache.has(key)) cache.set(key, clip(rate, { out: file === "b.wav" ? ["s2"] : [] })); return cache.get(key).mix; };
  const separate = (file, rate) => { decode(file, rate); const { voice, bed } = cache.get(`${file}@${rate}`); return { voice, bed }; };
  const loudness = () => ({ integrated_lufs: -14, lra_lu: 3, true_peak_dbtp: -1 });
  const dir = await mkdtemp(path.join(os.tmpdir(), "learn-sound-"));
  const transcript = path.join(dir, "NARRATION.json");
  await writeFile(transcript, JSON.stringify({ words: WORDS }));
  const withWords = { dir, videos: ["a.wav", "b.wav", "c.wav"].map((file) => ({ id: file, path: file, transcript, sections })) };

  const estimated = await learnSound(withWords, {}, { decode, loudness });
  assert.equal(estimated.schema, SOUND_LAYER_SCHEMA);
  assert.equal(estimated.videos, 3);
  assert.ok(estimated.unreliable.includes("sound.margin"));
  assert.ok(!estimated.rules.some((rule) => rule.id === "sound.margin"));
  assert.equal(estimated.settings.music.target_lu, undefined);
  assert.equal(estimated.settings.sfx_density, undefined, "effects under a voice are unreliable");
  assert.deepEqual(estimated.rules.find((rule) => rule.id === "sound.loudness"), { id: "sound.loudness", says: "mastered within 2 LU of -14 LUFS", count: 3, of: 3, rule: "rule" });
  assert.deepEqual(estimated.settings.music_out, [0.5]);
  assert.ok(estimated.ranges.integrated_lufs.n === 3);

  const separated = await learnSound(withWords, {}, { decode, loudness, separate });
  assert.ok(!separated.unreliable.includes("sound.margin"));
  assert.ok(Number.isFinite(separated.settings.music.target_lu));
  assert.ok(separated.per_video.every((video) => video.margin.source === "stems"));
  await rm(dir, { recursive: true, force: true });
});

test("soundLayer: a calibration report's unreliable sound measures join the list; habits and rules by count", () => {
  const video = (id, tempo) => ({ id, audio: true, words: "transcript", duration_seconds: 20, loudness: { integrated_lufs: -14, lra_lu: 3, true_peak_dbtp: -1 }, margin: { source: "stems", sections: [{ id: "all", from: 0, to: 20, words: 30, integrated_lu: 12, median_lu: 12, p10_lu: 8 }] }, sections: [{ id: "all", from: 0, to: 20, bed_lufs: -30, music: "in" }], ducking: { depth_db: 6, pre: 0.08, post: 0.18, n: 3 }, effects: { per_minute: 3, types: {} }, beat: { tempo_bpm: tempo, beat_strength: 0.5 }, silences: { per_minute: 0, p50_seconds: null }, ambience_floor_lu: 40 });
  const layer = soundLayer([video("a", 100), video("b", 110), video("c", 105), video("d", null), { id: "e", audio: false }], { calibration: { measures: [{ measure: "sound.duck_timing", status: "unreliable" }, { measure: "motion.cuts", status: "unreliable" }] } });
  assert.equal(layer.videos, 4);
  assert.ok(layer.unreliable.includes("sound.duck_timing") && !layer.unreliable.includes("motion.cuts"));
  assert.deepEqual(layer.settings.ducking, {}, "unreliable timing is not a setting");
  assert.equal(layer.rules.find((rule) => rule.id === "sound.beat").rule, "habit");
  assert.equal(layer.rules.find((rule) => rule.id === "sound.ducking").rule, "rule");
  assert.equal(layer.settings.music.target_lu, 12);
  assert.ok(layer.notes.some((note) => note.includes("1 of 5 videos have no audio")));
  assert.ok(!JSON.stringify(layer).includes("w1"), "no words are kept");
});
