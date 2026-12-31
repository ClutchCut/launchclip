// The sound gate (src/sound_gate.js): what a listener hears over the whole
// video. The numbers are from takes heard as fine (Kokoro: gaps to 0.69 s, 144
// to 196 words a minute) and from cuts made with a computer's own voice (gaps
// to 2.2 s, a third of the talking silent), which nobody would post.
import test from "node:test";
import assert from "node:assert/strict";
import { effectsGap, soundGate, soundPauses } from "../src/sound_gate.js";
import { CHARACTER_SCENE_MODULES } from "@launchclip/core/explainer.mjs";
import { explainGate } from "../src/gate_summary.js";
import { repairableChecks } from "../src/make/critic_repair.js";

// Eight-word sentences at `rate` words a second, with `gap` seconds between them (or a function of the sentence's index).
function take({ sentences = 9, rate = 3, gap = 0.4, provider = "kokoro", voice = "af_heart", gaps = null } = {}) {
  const words = [], lines = [], after = [];
  let at = 0;
  for (let index = 0; index < sentences; index += 1) {
    const start = at;
    for (let word = 0; word < 8; word += 1) { words.push({ text: `w${index}-${word}`, start: at, end: at + 1 / rate - 0.02 }); at += 1 / rate; }
    lines.push({ speaker: "narrator", start, end: words.at(-1).end });
    after.push(typeof gap === "function" ? gap(index) : gap);
    at = words.at(-1).end + after.at(-1);
  }
  return { words, narration: { provider, voice, words, ...(gaps ? { lines, gaps: gaps(after).slice(0, -1) } : {}) }, duration: at };
}
const every = (step, duration) => Array.from({ length: Math.ceil(duration / step) }, (_, index) => index * step);
function gate(made, { sound = {}, cues, story = {}, ...rest } = {}) {
  return soundGate({
    story: { format: { width: 1080, height: 1920 }, scenes: [], resolved: { duration: made.duration }, ...story },
    words: made.words, narration: made.narration,
    sound: sound && { music: "synth", asked: null, effects: "kit", score: false, ...sound },
    cues: cues ?? every(2, made.duration), ...rest
  });
}
const rules = (result, severity = "error") => [...new Set(result.findings.filter((entry) => entry.severity === severity).map((entry) => entry.rule))];

test("a Kokoro take with music and effects passes with nothing to say", () => {
  const result = gate(take());
  assert.equal(result.status, "passed");
  assert.deepEqual(result.findings, []);
  assert.ok(result.measures.words_per_minute > 135);
});

test("a pause nobody planned holds the video, with its time and the words before it", () => {
  const made = take({ gap: (index) => (index === 3 ? 1.4 : 0.4) });
  const result = gate(made);
  assert.equal(result.status, "failed");
  assert.deepEqual(rules(result), ["long-pause"]);
  assert.match(result.findings[0].detail, /stops for 1\.40 s after "w3-2 .* w3-7"/);
  assert.match(explainGate("sound", result).summary, /^The voice stops for too long in places \(0:\d\d\)$/);
  // Just over half a second is advice.
  assert.deepEqual([gate(take({ gap: (index) => (index === 3 ? 0.65 : 0.4) })).status, rules(gate(take({ gap: (index) => (index === 3 ? 0.65 : 0.4) })), "warning")], ["passed", ["long-pause"]]);
});

test("a long video may rest between its parts", () => {
  const rest = (seconds) => gate(take({ gap: (index) => (index === 3 ? seconds : 0.4) }), { story: { resolved: { duration: 300 } } });
  assert.deepEqual([rules(rest(1.4)), rules(rest(1.6))], [[], ["long-pause"]]);
});

test("a pause the script wrote for a comic beat passes, and a gap longer than it wrote does not", () => {
  const beat = (index) => (index === 6 ? 2.5 : 0.4);
  const planned = take({ gap: beat, gaps: (after) => after });
  assert.deepEqual(gate(planned).findings, []);
  assert.equal(gate(planned).measures.planned_pauses, 2.5);
  // The same silence, when the script wrote 0.3 s there.
  assert.deepEqual(rules(gate(take({ gap: beat, gaps: (after) => after.map(() => 0.3) }))), ["long-pause"]);
  // A scene's hush covers its own quiet.
  const breath = take({ gap: (index) => (index === 4 ? 1 : 0.4) });
  const quiet = soundPauses(breath.words, { narration: breath.narration }).find((pause) => pause.seconds > 0.9);
  assert.deepEqual(gate(breath, { story: { scenes: [{ sound: { hush: { at: quiet.at + 0.9, for: 0.8 } } }] } }).findings, []);
});

test("planned pauses cannot take over the video", () => {
  assert.deepEqual(rules(gate(take({ gap: (index) => (index === 6 ? 5 : 0.4), gaps: (after) => after }))), ["long-pause"]);
  assert.deepEqual(rules(gate(take({ gap: 1.5, gaps: (after) => after }))), ["halting-voice"]);
  // Characters who act may hold more of the story without words.
  assert.deepEqual(rules(gate(take({ gap: 1.5, gaps: (after) => after }), { story: { scenes: [{ module: CHARACTER_SCENE_MODULES[0] }] } })), []);
});

test("too few words a minute for a short holds it; a long video may talk slowly", () => {
  const slow = take({ rate: 2, gap: 0.3 });
  assert.deepEqual(rules(gate(slow)), ["slow-voice"]);
  assert.match(gate(slow).findings.find((entry) => entry.rule === "slow-voice").detail, /words a minute/);
  assert.deepEqual(rules(gate(slow, { story: { resolved: { duration: 300 } } })), []);
  assert.deepEqual(rules(gate(slow, { story: { energy: "calm" } })), []);
});

test("no music, or long stretches with no effect, hold a short; silence somebody asked for does not", () => {
  const made = take();
  assert.deepEqual(rules(gate(made, { sound: { music: null } })), ["no-music"]);
  assert.deepEqual([rules(gate(made, { sound: { music: null, asked: "none" } })), rules(gate(made, { sound: { music: null, asked: "none" } }), "warning")], [[], ["no-music"]]);
  assert.deepEqual(rules(gate(made, { cues: [] })), ["no-effects"]);
  assert.deepEqual(rules(gate(made, { cues: [0, 1, 2, 16, 20, 24] })), ["effects-gap"]);
  assert.deepEqual(rules(gate(made, { cues: [0, 5, 14, 20, 26] }), "warning"), ["effects-gap"]);
  assert.deepEqual(rules(gate(made, { sound: { effects: "off" }, cues: [] })), []);
  // A sound score is the music and the effects.
  assert.deepEqual(gate(made, { sound: { music: null, score: true }, cues: [] }).findings, []);
  // A mix that came ready made cannot be looked into: say so, never pass it in silence.
  assert.deepEqual(rules(gate(made, { sound: null }), "warning"), ["sound-unchecked"]);
  assert.deepEqual(effectsGap([2, 3], 10), { from: 3, seconds: 7 });
});

test("a stand-in voice, or another voice than the one asked for, holds the video", () => {
  const system = take({ provider: null, voice: "macos-say:Samantha (word-fitted)", gap: 1.9 });
  assert.deepEqual(rules(gate(system, { sound: null })), ["long-pause", "halting-voice", "slow-voice", "stand-in-voice"]);
  assert.deepEqual(rules(gate(take(), { voiceWanted: "elevenlabs" })), ["voice-swapped"]);
  assert.deepEqual(rules(gate(take({ provider: "elevenlabs", voice: "abc" }), { voiceWanted: "elevenlabs" })), []);
  // The offline test tone is asked for by name, to try a cut.
  assert.deepEqual([gate(take({ provider: "test", gap: 2 })).status, rules(gate(take({ provider: "test", gap: 2 })), "warning")], ["passed", ["stand-in-voice"]]);
});

test("a person's own recording is held only for a real hole", () => {
  const breathing = take({ provider: "supplied", voice: null, rate: 2, gap: 1.2 });
  assert.equal(gate(breathing).status, "passed");
  assert.ok(gate(breathing).findings.length > 0);
  assert.deepEqual(rules(gate(take({ provider: "supplied", voice: null, gap: (index) => (index === 2 ? 2 : 0.4) }))), ["long-pause"]);
});

test("the planner is not asked to fix the sound, and a silent video has no sound gate", () => {
  assert.deepEqual(repairableChecks({ sound: gate(take({ gap: 1.4 })) }), []);
  assert.equal(soundGate({ story: { resolved: { duration: 20 } }, sound: { music: "synth" } }).status, "skipped");
});
