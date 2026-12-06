import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";
import { LEVELS, checkPictureLock, levelAt, loudnessMeter, pictureLock, solveSectionLevels, soundSections, voiceMargins, wordDuck } from "@launchclip/core/sound/levels.mjs";
import { buildMix, measureStemMargins, mixGraph, scoreGraph, solveDuck, stemRoles } from "../src/scripts/build-mix.mjs";

const RATE = 24000;
const db = (value) => 10 ** (value / 20);
// Words of a tone (the "voice") 0.3 s long every 0.5 s from 0.2 s to `end`.
const words = (from, to) => Array.from({ length: Math.floor((to - from) / 0.5) }, (_, i) => ({ text: `w${i}`, start: from + i * 0.5, end: from + i * 0.5 + 0.3 }));
function signal(seconds, at) {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < out.length; i += 1) out[i] = at(i / RATE);
  return out;
}
const voiceOf = (list, level = -20, duration = 6) => signal(duration, (t) => (list.some((word) => t >= word.start && t < word.end) ? db(level) * Math.SQRT2 * Math.sin(2 * Math.PI * 440 * t) : 0));
const tone = (level, duration = 6, hz = 220) => signal(duration, (t) => db(level) * Math.SQRT2 * Math.sin(2 * Math.PI * hz * t));
const story = { resolved: { duration: 6, fps: 30 }, format: { fps: 30, duration: 6 }, scenes: [{ id: "s1", module: "kinetic-words", start: 0, end: 3 }, { id: "s2", module: "kinetic-words", start: 3, end: 6 }] };

test("loudness is K-weighted: a 1 kHz sine at 0 dBFS reads about -3 LUFS", () => {
  const meter = loudnessMeter(signal(2, (t) => Math.sin(2 * Math.PI * 997 * t)), RATE);
  assert.ok(Math.abs(meter.loudness(0.5, 1.5) - -3.01) < 0.3, String(meter.loudness(0.5, 1.5)));
  assert.equal(meter.loudness(0, 0.001) > -120, true);
  assert.equal(loudnessMeter(new Float32Array(RATE), RATE).momentary(0.5), -120);
});

test("voiceMargins: a clear section passes, a buried line fails with its timestamp", () => {
  const list = words(0.2, 5.8);
  const voice = voiceOf(list);
  // The bed sits 15 dB under the voice, except a loud hit over 4.0–4.6 s.
  const bed = tone(-35).map((sample, i) => (i / RATE >= 4 && i / RATE < 4.6 ? sample * db(17) : sample));
  const { sections, errors } = voiceMargins({ voice, bed, rate: RATE, words: list, sections: soundSections(story, 6) });
  assert.equal(sections.length, 2);
  assert.ok(sections[0].ok && sections[0].median_lu > 10, JSON.stringify(sections[0]));
  assert.equal(sections[1].ok, false);
  assert.ok(sections[1].p10_lu < LEVELS.buriedLu);
  assert.ok(sections[1].buried.from >= 3.6 && sections[1].buried.to <= 5, JSON.stringify(sections[1].buried));
  assert.match(errors[0], /^voice buried at 4\.2–4\.5 s \("w8"\) in s2: the voice is -3\.\d+ LU over the bed/);
});

test("solveSectionLevels puts the bed target LU under the voice in each section", () => {
  const list = words(0.2, 5.8);
  const levels = solveSectionLevels({ voice: voiceOf(list), music: tone(-20), rate: RATE, words: list, sections: soundSections(story, 6) });
  // Voice words and the bed both read about -20 LUFS (window-averaged, the voice a little lower for its gaps).
  for (const entry of levels) assert.ok(entry.level > 0.2 && entry.level < 0.4, JSON.stringify(entry));
  // A section without words keeps its bed.
  const quiet = solveSectionLevels({ voice: voiceOf(words(0.2, 2.8)), music: tone(-20), rate: RATE, words: words(0.2, 2.8), sections: soundSections(story, 6) });
  assert.equal(quiet[1].level, 1);
});

test("wordDuck: down before the first word, held across short gaps, blooms after a phrase", () => {
  const sections = soundSections(story, 6);
  const list = [{ start: 1, end: 1.4 }, { start: 1.6, end: 2 }, { start: 4, end: 4.5 }];
  const points = wordDuck(list, { sections, levels: [{ id: "s1", level: 0.25 }, { id: "s2", level: 0.5 }], duration: 6 });
  assert.equal(levelAt(points, 0.5), 1);
  assert.equal(levelAt(points, 1 - LEVELS.pre), 0.25, "ducked before the word starts");
  assert.equal(levelAt(points, 1.5), 0.25, "a 0.2 s gap stays ducked");
  assert.equal(levelAt(points, 3), 1, "the bed blooms in the pause");
  assert.equal(levelAt(points, 4.2), 0.5, "the second section's own level");
  assert.equal(levelAt(points, 6), 1);
  for (let i = 1; i < points.length; i += 1) assert.ok(points[i][0] > points[i - 1][0]);
  assert.deepEqual(wordDuck(list, { sections, depth: 1, duration: 6 }), []);
  assert.equal(levelAt(wordDuck([{ start: 0.05, end: 0.5 }], { sections, depth: 0.3, duration: 6 }), 0), 0.3, "a line at the very start begins ducked");
});

test("picture lock: the same cut hashes the same; a moved cut is refused", () => {
  assert.equal(pictureLock(story), pictureLock(structuredClone(story)));
  assert.equal(pictureLock({ ...story, audio: { mix: "x.wav" } }), pictureLock(story), "the audio block is not the picture");
  const moved = structuredClone(story);
  moved.scenes[0].end = 2.5;
  moved.scenes[1].start = 2.5;
  assert.notEqual(pictureLock(moved), pictureLock(story));
  assert.doesNotThrow(() => checkPictureLock(story, pictureLock(story)));
  assert.doesNotThrow(() => checkPictureLock(story, undefined), "a plan made before locks passes");
  assert.throws(() => checkPictureLock(moved, pictureLock(story)), /the sound plan is stale: it was made for picture lock [0-9a-f]{16}/);
});

test("the mix graph taps stems at mix gain and a word-keyed duck replaces the sidechain", () => {
  const duck = [[0, 1], [1, 0.3], [2, 0.3], [2.5, 1]];
  const graph = mixGraph({ cues: [{ at: 1, volume: 0.3 }], duration: 5, hasVoice: true, hasMusic: true, hasAmbience: true, stems: true, duck });
  assert.deepEqual(stemRoles(graph), ["voice", "music", "effects"]);
  assert.doesNotMatch(graph.split("[amb]")[0], /\[bedraw\]\[keypad\]sidechaincompress/);
  assert.match(graph, /\[key\]anullsink/);
  // The ambience keeps its sidechain.
  assert.match(graph, /\[ambraw\]\[akeypad\]sidechaincompress/);
  assert.match(graph, /\[tap1\]\[tap2\]amix=inputs=2:normalize=0,apad=whole_dur=5,atrim=0:5\[stem_music\]/);
  assert.doesNotMatch(mixGraph({ cues: [], duration: 5, hasVoice: true, hasMusic: true }), /stem_|asplit=2\[mt/);
  const score = scoreGraph({ cues: [{ at: 1, volume: 0.3 }], duration: 5, hasVoice: true, hasMusic: true, stems: true, duck });
  assert.deepEqual(stemRoles(score), ["voice", "music", "effects"]);
  assert.match(score, /\[k2\]anullsink/);
});

test("rendered: stems at mix gain, a solved word-keyed duck and a buried line under a hit", { skip: mediaSkip(ffmpegMissing()), timeout: 120_000 }, () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "launchclip-levels-"));
  try {
    const list = words(0.2, 5.8);
    const wav = (name, filter) => { const file = path.join(dir, name); execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", filter, "-ar", "48000", file]); return file; };
    // The "voice": a 440 Hz tone gated to the words; the bed a steady 220 Hz tone; a 0.6 s hit on 4.0 s.
    const gate = list.map((word) => `between(t,${word.start},${word.end})`).join("+");
    const voice = wav("voice.wav", `aevalsrc='0.14*sin(2*PI*440*t)*(${gate})':d=6:s=48000`);
    const music = wav("music.wav", "aevalsrc='0.5*sin(2*PI*220*t)':d=6:s=48000");
    const hit = wav("hit.wav", "aevalsrc='0.9*sin(2*PI*330*t)':d=0.6:s=48000");
    const solved = solveDuck({ voice, music, musicVolume: 0.42, words: list, story, duration: 6 });
    assert.equal(solved.levels.length, 2);
    assert.ok(solved.levels.every((entry) => entry.level < 1), JSON.stringify(solved.levels));
    const stems = path.join(dir, "stems");
    const mixed = buildMix({ voice, music, cues: [{ cue: "hit", file: hit, at: 4, volume: 1 }], duration: 6, out: path.join(dir, "mix.wav"), duck: solved.points, stems });
    assert.deepEqual(Object.keys(mixed.stems), ["voice", "music", "effects"]);
    for (const file of Object.values(mixed.stems)) assert.ok(existsSync(file));
    const margins = measureStemMargins({ stems: mixed.stems, words: list, story, duration: 6 });
    // The solved bed sits near its target under the voice in s1; the hit buries a line in s2.
    assert.ok(Math.abs(margins.sections[0].median_lu - LEVELS.targetLu) < 3, JSON.stringify(margins.sections[0]));
    assert.equal(margins.sections[0].ok, true);
    assert.equal(margins.sections[1].ok, false);
    assert.match(margins.errors[0], /voice buried at 3\.\d+–4\.\d+ s/);
    // The skill path: the CLI writes the stems, the margins and the picture lock, and exits 1 on the buried line.
    writeFileSync(path.join(dir, "words.json"), JSON.stringify({ words: list }));
    writeFileSync(path.join(dir, "story.json"), JSON.stringify(story));
    writeFileSync(path.join(dir, "cues.json"), JSON.stringify([{ file: hit, at: 4, volume: 1 }]));
    const cli = path.resolve(import.meta.dirname, "../src/scripts/build-mix.mjs");
    const args = [cli, "--cues", path.join(dir, "cues.json"), "--out", path.join(dir, "cli.wav"), "--duration", "6", "--voice", voice, "--music", music, "--words", path.join(dir, "words.json"), "--story", path.join(dir, "story.json"), "--stems", path.join(dir, "cli-stems"), "--sfx-manifest", path.join(dir, "sfx.json")];
    assert.throws(() => execFileSync(process.execPath, args, { stdio: "pipe" }), (error) => error.status === 1 && /voice buried/.test(String(error.stderr)));
    const manifest = JSON.parse(readFileSync(path.join(dir, "sfx.json"), "utf8"));
    assert.equal(manifest.picture_lock, pictureLock(story));
    assert.equal(manifest.voice_margin.sections.length, 2);
    execFileSync(process.execPath, [cli, "--verify-lock", "--story", path.join(dir, "story.json"), "--sfx-manifest", path.join(dir, "sfx.json")]);
    const moved = structuredClone(story);
    moved.scenes[0].end = moved.scenes[1].start = 2.5;
    writeFileSync(path.join(dir, "moved.json"), JSON.stringify(moved));
    assert.throws(() => execFileSync(process.execPath, [cli, "--verify-lock", "--story", path.join(dir, "moved.json"), "--sfx-manifest", path.join(dir, "sfx.json")], { stdio: "pipe" }), /stale/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("sound.music \"out\" drops the music alone for a scene, crossfaded at its cuts", async () => {
  const { directSound, sceneSoundProblems } = await import("@launchclip/core/sound/directing.mjs");
  assert.deepEqual(sceneSoundProblems({ music: "out" }, { start: 3, end: 6 }).errors, []);
  assert.match(sceneSoundProblems({ music: "off" }, { start: 3, end: 6 }).errors[0], /music must be "out"/);
  const three = { ...story, scenes: [...story.scenes.slice(0, 1), { id: "s2", module: "kinetic-words", start: 3, end: 4.5, sound: { music: "out" } }, { id: "s3", module: "kinetic-words", start: 4.5, end: 6 }] };
  const direct = directSound(three);
  assert.equal(levelAt(direct.music, 2), 1);
  assert.equal(levelAt(direct.music, 3.8), 0);
  assert.equal(levelAt(direct.music, 5), 1);
  assert.deepEqual(direct.levels, [], "the beds (ambience, room) keep their level");
  assert.match(mixGraph({ cues: [], duration: 6, hasVoice: false, hasMusic: true, hasAmbience: true, direct }).split("[bedraw]")[0], /volume='.*':eval=frame$/);
});
