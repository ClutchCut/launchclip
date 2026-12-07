import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { cardFromScript, learnScript, measureScript, scriptCalibration, sentencesOf } from "../src/learn/script.js";
import { cardReference } from "../src/format_card.js";
import { listFormats } from "../src/format_library.js";

const STORIES = path.resolve(import.meta.dirname, "../examples/story");
// Five of our own explainers, with beats labelled by hand on their storyboards' scene starts
// and the spoken hook kind judged by hand: the breakdown an agent would write for each.
const SET = [
  { id: "rule-of-72", transcript: "explainer-9x16/NARRATION.json", hook: "contrast", beats: [["hook", 0], ["proof", 4.4], ["mechanism", 11.2], ["rehook", 16.2], ["payoff", 21.2]] },
  { id: "cache", transcript: "camera-grammar-9x16/NARRATION.json", hook: "curiosity-gap", beats: [["hook", 0], ["proof", 2.7], ["payoff", 9.1], ["mechanism", 15.5], ["cta_or_loop", 20.4]] },
  { id: "spf", transcript: "presenter-9x16/NARRATION.json", hook: "contrast", beats: [["hook", 0], ["proof", 4.415], ["payoff", 11.295]] },
  { id: "builds", transcript: "data-story-9x16/NARRATION.json", hook: "bold-claim", beats: [["hook", 0], ["escalation", 5.2], ["mechanism", 9.6], ["proof", 14.1], ["proof", 18.6], ["payoff", 23.1], ["cta_or_loop", 27.1]] },
  { id: "cooling", transcript: "cooling.NARRATION.json", hook: "curiosity-gap", beats: [["hook", 0], ["proof", 5.75], ["mechanism", 11.9], ["payoff", 20.6], ["closing_reframe", 25.4]] }
];

async function breakdowns(dir) {
  for (const entry of SET) {
    const analysis = { hook: { spoken: { kind: entry.hook } }, script: { beats: entry.beats.map(([role, start]) => ({ role, start, does: role })) } };
    await writeFile(path.join(dir, `${entry.id}.json`), JSON.stringify({ schema: "launchclip.breakdown.v1", analysis }));
  }
  return { dir: STORIES, videos: SET.map((entry) => ({ id: entry.id, path: `${entry.id}.mp4`, transcript: entry.transcript, breakdown: path.join(dir, `${entry.id}.json`) })) };
}

test("five of our own explainers yield the counts of a hand count", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "learn-script-"));
  try {
    const layer = await learnScript(await breakdowns(dir));
    assert.equal(layer.schema, "launchclip.script-layer.v1");
    assert.equal(layer.videos, 5);
    // Counted by hand from each NARRATION.json.
    const per = Object.fromEntries(layer.per_video.map((entry) => [entry.id, entry]));
    assert.deepEqual(SET.map((entry) => per[entry.id].words), [49, 58, 48, 58, 69]);
    assert.deepEqual(SET.map((entry) => per[entry.id].hook_words), [8, 7, 13, 14, 10]);
    assert.deepEqual(SET.map((entry) => per[entry.id].first_word_seconds), [0.3, 0.12, 0.25, 0.3, 0.12]);
    assert.deepEqual(SET.map((entry) => per[entry.id].pause_total_seconds), [7.3, 0, 0.95, 9.44, 2.46]);
    assert.deepEqual(SET.map((entry) => per[entry.id].pause_longest_seconds), [2.13, 0, 0.48, 2.2, 0.63]);
    assert.deepEqual(SET.map((entry) => per[entry.id].words_per_second), [2.06, 2.67, 3.26, 2, 2.4]);
    assert.deepEqual(SET.map((entry) => per[entry.id].mode), ["narrator", "narrator", "narrator", "presenter", "narrator"]);
    assert.deepEqual(SET.map((entry) => per[entry.id].ending), ["last-word", "call-to-action", "last-word", "last-word", "call-to-action"]);
    assert.deepEqual(per.cooling.moves, { pivot: 1, question: 0, analogy: 0, double: 0, callback: 0 });
    assert.deepEqual(per.cache.moves, { pivot: 0, question: 1, analogy: 0, double: 0, callback: 0 });
    // Ranges: the median of the five, and every sentence pooled (37 sentences, median 7 words).
    assert.equal(layer.ranges.words_per_second.p50, 2.4);
    assert.equal(layer.ranges.hook_words.p50, 10);
    assert.equal(layer.ranges.pause_total_seconds.p50, 2.46);
    assert.deepEqual([layer.ranges.sentence_words.n, layer.ranges.sentence_words.p50], [37, 7]);
    // Beats: how many have each role, and where it starts.
    const beats = Object.fromEntries(layer.beats.map((beat) => [beat.role, beat.count]));
    assert.deepEqual(beats, { hook: 5, proof: 5, mechanism: 4, rehook: 1, escalation: 1, closing_reframe: 1, cta_or_loop: 2, payoff: 5 });
    assert.deepEqual(layer.mode, [{ value: "narrator", count: 4, of: 5 }, { value: "presenter", count: 1, of: 5 }]);
    assert.deepEqual(layer.ending.map((entry) => [entry.value, entry.count]), [["last-word", 3], ["call-to-action", 2]]);
    assert.deepEqual(layer.hook.map((entry) => [entry.value, entry.count]), [["contrast", 2], ["curiosity-gap", 2], ["bold-claim", 1]]);
    assert.deepEqual(layer.rules.map((rule) => [rule.id, rule.count, rule.rule]), [["beat.hook", 5, "rule"], ["beat.proof", 5, "rule"], ["beat.mechanism", 4, "habit"], ["beat.payoff", 5, "rule"], ["mode.narrator", 4, "habit"], ["ending.last-word", 3, "habit"]]);
    assert.deepEqual(layer.unreliable, []);
    assert.equal(JSON.stringify(layer).includes("seventy"), false, "no reference words are kept");

    // The card: the beats most videos have, in order, with counts; saved where format cards live, it reads as a reference.
    const card = cardFromScript(layer, { id: "learned-explainer", format: "breakdown", layout: "faceless-footage", now: new Date("2026-12-07") });
    assert.deepEqual(card.beats.map((beat) => [beat.role, beat.at, beat.count, beat.of]), [["hook", 0, 5, 5], ["proof", 0.19, 5, 5], ["mechanism", 0.415, 4, 5], ["payoff", 0.74, 5, 5]]);
    assert.deepEqual(card.moves.map((move) => [move.move, move.count]), [["pivot", 1], ["question", 1]]);
    assert.equal(card.pace, "standard");
    assert.equal(card.hook.spoken, "contrast");
    const home = path.join(dir, "home");
    await mkdir(path.join(home, "formats", card.id), { recursive: true });
    await writeFile(path.join(home, "formats", card.id, "card.json"), JSON.stringify(card));
    assert.deepEqual((await listFormats({ LAUNCHCLIP_HOME: home })).map((entry) => entry.id), ["learned-explainer"]);
    assert.deepEqual(cardReference(card).analysis.script.beats.map((beat) => beat.role), ["hook", "proof", "mechanism", "payoff"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the text detectors pass their calibration transcripts", () => {
  assert.deepEqual(scriptCalibration(), { misses: [], unreliable: [] });
});

test("words come from local transcription when a video has none; a failure asks for a transcript; a dub is refused", async () => {
  const words = (text, language) => ({ language, segments: [{ text, words: text.split(" ").map((word, index) => ({ word, start: index * 0.5, end: index * 0.5 + 0.4 })) }] });
  const set = { dir: "/nowhere", videos: [{ id: "a", path: "a.mp4" }, { id: "b", path: "b.mp4" }, { id: "c", path: "c.mp4" }] };
  const heard = { "/nowhere/a.mp4": words("Water boils. Why? Pressure.", "en"), "/nowhere/b.mp4": words("Ice floats. Why? Density.", "en"), "/nowhere/c.mp4": words("El hielo flota.", "es") };
  const layer = await learnScript(set, {}, { transcribe: async (file) => heard[file], probe: async () => ({ format: { duration: "4" } }) });
  assert.equal(layer.videos, 2);
  assert.equal(layer.language, "en");
  assert.match(layer.notes.join("\n"), /c: heard in es, not en; refused as a dub/);
  assert.match(layer.notes.join("\n"), /thin: 2 videos/);
  assert.equal(layer.ranges.duration_seconds.p50, 4);
  await assert.rejects(learnScript({ dir: "/nowhere", videos: [{ id: "x", path: "x.mp4" }] }, {}, { transcribe: async () => { throw new Error("Local Whisper is not installed."); } }), /x: no transcript and local transcription failed \(Local Whisper is not installed\.\).*word-timed transcript/);
});

test("beats from too few labelled videos are unreliable: no beat rule, no beat on the card", async () => {
  const words = (text) => ({ segments: [{ text, words: text.split(" ").map((word, index) => ({ word, start: index * 0.5, end: index * 0.5 + 0.4 })) }] });
  const set = { dir: "/nowhere", videos: ["a", "b", "c", "d", "e"].map((id) => ({ id, path: `${id}.mp4` })) };
  const adapters = (labelled) => ({ transcribe: async () => words("Water boils. Why? Pressure does it."), probe: async () => ({ format: { duration: "4" } }), label: async ({ id }) => (labelled.includes(id) ? { beats: [{ role: "hook", start: 0 }, { role: "payoff", start: 2 }] } : {}) });
  const none = await learnScript(set, {}, adapters([]));
  assert.ok(none.unreliable.includes("script.beat"));
  assert.ok(!none.rules.some((rule) => rule.id.startsWith("beat.")));
  // Two of five labelled: their beats are not the set's.
  const few = await learnScript(set, {}, adapters(["a", "b"]));
  assert.ok(few.unreliable.includes("script.beat"));
  assert.deepEqual(cardFromScript(few, { id: "x", format: "breakdown", layout: "animated-explainer" }).beats, []);
  const all = await learnScript(set, {}, adapters(["a", "b", "c", "d", "e"]));
  assert.ok(!all.unreliable.includes("script.beat"));
  assert.deepEqual(all.rules.filter((rule) => rule.id.startsWith("beat.")).map((rule) => rule.id), ["beat.hook", "beat.payoff"]);
  assert.deepEqual(cardFromScript(all, { id: "x", format: "breakdown", layout: "animated-explainer" }).beats.map((beat) => beat.role), ["hook", "payoff"]);
});

test("a sentence ends at its stop; the hook is the first sentence when the beats are not labelled", () => {
  const timed = "One. Two words? Three more words!".split(" ").map((word, index) => ({ word, start: index, end: index + 0.5 }));
  assert.deepEqual(sentencesOf(timed).map((entry) => entry.words), [1, 2, 3]);
  assert.equal(measureScript({ words: timed, duration: 7 }).hook_words, 1);
});
