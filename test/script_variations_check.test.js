// The checks a written variation has to pass, and the reader who did not write
// it (src/script_variation_check.js). popcorn.json is a written set.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { planVariations } from "@launchclip/core/script-variations.mjs";
import { SCRIPT_SKELETONS } from "@launchclip/core/script-formats.mjs";
import { checkVariation, checkVariationSet, compareReader, readerOrder, readerSchema, readerText } from "../src/script_variation_check.js";

const popcorn = JSON.parse(await readFile(new URL("./fixtures/script-variations/popcorn.json", import.meta.url), "utf8"));
const SHAPES = { a: "said-straight", c: "one-comparison", d: "really-is" };
const TONES = { a: "funny", c: "wonder", d: "funny" };
const plan = planVariations({ topic: "Why popcorn pops", duration: 35 });
const written = (id) => structuredClone(popcorn.scripts.find((script) => script.id === id));
const slotOf = (id) => ({ id, shape: SHAPES[id], tone: TONES[id] });

// tent.json is a story with something riding on it.
const STORY = JSON.parse(await readFile(new URL("./fixtures/script-variations/tent.json", import.meta.url), "utf8"));
const storyPlan = planVariations({ topic: "Packing up a tent", duration: 35 });
const checkStory = (change = () => {}, slot = {}) => { const script = structuredClone(STORY); change(script); return checkVariation({ script, slot: { id: "s", shape: "bad-plan", tone: "funny", ...slot }, plan: storyPlan }); };
const ids = (report) => [...new Set(report.errors.map((item) => item.id))];

test("the written set passes, and so does a story", () => {
  for (const id of ["a", "c", "d"]) assert.deepEqual(checkVariation({ script: written(id), slot: slotOf(id), plan }).errors, [], id);
  assert.deepEqual(checkStory().errors, []);
  assert.ok(SCRIPT_SKELETONS["bad-plan"]);
});

test("each fault is named for what it is", () => {
  const cases = {
    shape: (s) => { s.beats.splice(1, 1); },
    "too-long": (s) => { s.beats[1].say = "It came out of there. ".repeat(20); },
    "nobody-at-stake": (s) => { s.stake.quote = "the ducks"; },
    "no-change": (s) => { s.beats[2].change = "more of it"; },
    "payoff-early": (s) => { s.beats[1].say = "There is a valve. So it goes back in."; },
    "payoff-missing": (s) => { s.payoff.line = "wins the bet"; },
    "slide-picture": (s) => { s.beats[2].see = "A bar chart of tent sizes grows up the screen beside the bag."; },
    "says-what-it-shows": (s) => { s.beats[3].see = "Everybody else has left, even the ducks, and the field is empty."; },
    "truth-unsaid": (s) => { s.truth.said = "air needs a way out"; },
    crowded: (s) => { s.names = ["Odette", "Pip", "Wren"]; },
    "any-topic": (s) => { s.only_here.detail = "a completely different thing"; },
    "thread-lost": (s) => { s.thread.thing = "kettle"; },
    lecture: (s) => { s.beats[1].say = "Here's how it works. It goes back in."; },
    stock: (s) => { s.beats[3].say = "Plot twist, everybody else has left."; },
    sums: (s) => { s.sums = { inputs: [{ name: "a", value: 2, from: "story", note: "" }], steps: [{ name: "b", sum: "a * 3", said: "Nine ducks" }] }; s.beats[3].say = "Nine ducks have left."; },
    "figure-pile": (s) => { s.beats[3].say = "One pays $10, two pay $20, three pay $30 and four pay $40."; },
    untraced: (s) => { s.beats[3].say = "It has cost her $4,000. Even the ducks have left."; }
  };
  for (const [id, change] of Object.entries(cases)) assert.ok(ids(checkStory(change)).includes(id), `${id}: ${ids(checkStory(change))}`);
});

test("a script led by a fact needs nobody at stake, no running gag and nothing held back; a story does", () => {
  const strip = (script) => { script.lead.wants = ""; script.lead.loses = ""; script.stake.quote = ""; script.thread.thing = ""; script.thread.beats = []; script.payoff.keep_back = []; };
  const fact = written("a");
  strip(fact);
  assert.deepEqual(checkVariation({ script: fact, slot: slotOf("a"), plan }).errors, []);
  assert.ok(ids(checkStory(strip)).includes("shape"));
});

test("figures come from the sums, are rounded the way people say them, and show their assumptions", () => {
  const withSum = (said, line, print = "Assumes 5% a year") => checkStory((script) => {
    script.sums = { inputs: [{ name: "start", value: 100, from: "story", note: "saved" }, { name: "rate", value: 0.05, from: "assumption", note: "interest a year" }], steps: [{ name: "end", sum: "start * (1 + rate) ^ 50", said }] };
    script.beats[3].say = line; script.beats[3].small_print = print;
  });
  // 100 at 5% for 50 years is 1,146.74.
  assert.deepEqual(withSum("over eleven hundred dollars", "The tent has cost her over eleven hundred dollars.").errors, []);
  assert.deepEqual(withSum("about $1,150", "The tent has cost her about $1,150.").errors, []);
  assert.ok(ids(withSum("over fourteen hundred dollars", "The tent has cost her over fourteen hundred dollars.")).includes("sums"));
  assert.ok(ids(withSum("nearly nine hundred dollars", "The tent has cost her nearly nine hundred dollars.")).includes("sums"));
  const hidden = withSum("about $1,150", "The tent has cost her about $1,150.", "");
  assert.deepEqual(ids(hidden), ["assumption-hidden"]);
  // An assumption in millions or tonnes is on screen however the small print writes it.
  const people = (print) => checkStory((script) => {
    script.sums = { inputs: [{ name: "tents", value: 56_000_000, from: "story", note: "tents" }, { name: "people", value: 28_000_000, from: "assumption", note: "people in the country" }], steps: [{ name: "each", sum: "tents / people", said: "two" }] };
    script.beats[3].say = "That is two tents for everybody in the country."; script.beats[3].small_print = print;
  });
  assert.ok(ids(people("")).includes("assumption-hidden"));
  for (const print of ["About 28 million people", "28,000,000 people"]) assert.ok(!ids(people(print)).includes("assumption-hidden"), print);
  assert.match(hidden.errors[0].fix, /"worse" beat's small print, with its figure \(0\.05 or 0\.05% or 5%\)|5%/);
  const half = checkStory((script) => {
    script.sums = { inputs: [{ name: "years", value: 3.52, from: "known", note: "years" }], steps: [{ name: "same", sum: "years * 1", said: "three and a half years" }] };
    script.beats[3].say = "Everybody left three and a half years ago.";
    script.sums.steps[0].said = "three and a half years";
  });
  assert.ok(!ids(half).includes("sums"));
  const part = (said, value) => checkStory((script) => {
    script.sums = { inputs: [{ name: "v", value, from: "known", note: "v" }], steps: [{ name: "same", sum: "v * 1", said }] };
    script.beats[3].say = `It was late by ${said}.`;
  });
  assert.ok(!part("a ten-millionth of a second", 1e-7).errors.length && !part("a ten-millionth of a second", 1e-7).warnings.some((item) => item.id === "sums"));
  assert.ok(ids(part("a thousandth of a second", 0.01)).includes("sums"));
  // A sum worked in millions.
  assert.ok(!ids(part("nearly seventy-nine million years", 78.9)).includes("sums"));
  assert.ok(ids(part("nearly ninety million years", 78.9)).includes("sums"));
});

test("scripts in a set, and recent ones, may not share people, a running thing or a scene", () => {
  const [a, c] = [written("a"), written("c")];
  const between = (scripts, history) => checkVariationSet({ scripts, plan, history });
  assert.deepEqual([...between([a, c]).values()].flat(), []);
  const twin = { ...structuredClone(c), id: "d" };
  assert.match(between([c, twin]).get("d").map((item) => item.message).join(" "), /Mei, who is in script c.*It runs on.*of its words with script c/s);
  assert.match(between([c], [{ names: ["mei"], idea: "Mei and the kettle" }]).get("c")[0].message, /recent script \("Mei and the kettle"\)/);
});

test("the reader gets the scripts without the writer's intentions, in an order that says nothing", () => {
  const scripts = ["a", "c", "d"].map(written);
  const order = readerOrder(["a", "c", "d"], "seed");
  assert.deepEqual(readerOrder(["a", "c", "d"], "seed"), order);
  const text = readerText({ scripts, plan, order });
  for (const script of scripts) {
    assert.ok(text.includes(script.beats[0].say) && text.includes(script.beats[0].see));
    for (const secret of [script.truth.fact, script.silent.reads_as, script.send.because, script.idea]) assert.ok(!text.includes(secret));
  }
  assert.ok(readerSchema().properties.best_first);
});

test("what the reader saw is held against what the writer meant", () => {
  const answer = { wants: "to get the popcorn", lost_at: 0, knew_subject_at: 1, guessed_at: 0, silent_beat: 6, only_this_topic: "a seventh is water", laughs: [{ beat: 1, words: "x" }], confusing: "", weakest: { beat: 3, why: "slow" }, learned: "steam", send: { would: "maybe", to: "", line: "" } };
  const read = (change, slot = slotOf("a"), script = written("a")) => compareReader({ script, slot, plan, answer: { ...answer, ...change } });
  assert.equal(read({}).ok, true);
  assert.deepEqual(read({ lost_at: 4 }).errors.map((item) => item.id), ["reader-lost"]);
  assert.deepEqual(read({ laughs: [] }).errors.map((item) => item.id), ["reader-not-funny"]);
  assert.deepEqual(read({ learned: "Nothing." }).errors.map((item) => item.id), ["reader-learned-nothing"]);
  assert.deepEqual(read({ send: { would: "no" } }).errors.map((item) => item.id), ["reader-would-not-send"]);
  // Someone who would send it settles it, unless the opening is where they were lost.
  const yes = { send: { would: "yes", to: "my dad", line: "" } };
  assert.equal(read({ ...yes, lost_at: 4 }).ok, true);
  assert.equal(read({ ...yes, lost_at: 4 }).warnings[0].kept, true);
  assert.equal(read({ ...yes, lost_at: 1 }).ok, false);
  // Only a story has a want to see and an ending to keep.
  const story = { id: "s", shape: "bad-plan", tone: "funny" };
  assert.equal(read({ wants: "cannot tell", guessed_at: 1 }).ok, true);
  assert.deepEqual(read({ wants: "cannot tell", guessed_at: 1 }, story, structuredClone(STORY)).errors.map((item) => item.id), ["reader-no-stake", "reader-saw-it-coming"]);
  assert.equal(compareReader({ script: written("a"), slot: slotOf("a"), plan, answer: null }).errors[0].id, "unread");
});
