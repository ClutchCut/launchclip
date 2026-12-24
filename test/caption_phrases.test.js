// chunking: "phrase" (kit/core/captions.mjs): caption lines that end where a reader would pause.
import assert from "node:assert/strict";
import test from "node:test";
import { captionOptions, chunkWords, chunksForCaptions } from "@launchclip/core/captions.mjs";
import { validateStory } from "@launchclip/core/story.mjs";
import { finalizeStory } from "../src/make/index.js";

const say = (text, pauses = {}) => {
  let at = 0;
  return text.split(" ").map((word, index) => {
    const start = at;
    const end = start + 0.1 + word.length * 0.05;
    at = end + (pauses[index] ?? 0.04);
    return { text: word, start, end };
  });
};
const lines = (words, options = {}) => chunkWords(words, { chunking: "phrase", ...options }).map((chunk) => chunk.words.map((word) => word.text).join(" "));

test("a filler word is never a line of its own, even before a short pause", () => {
  const words = say("So, here's the thing about compound interest: it grows on the interest you already earned.", { 0: 0.35 });
  assert.equal(chunkWords(words)[0].words.length, 1, "filled lines leave \"So,\" alone");
  assert.deepEqual(lines(words), ["So, here's the", "thing about", "compound interest:", "it grows on", "the interest you", "already earned."]);
});

test("a sentence's last word stays with its phrase, and a line does not run over a comma", () => {
  assert.deepEqual(lines(say("Every payout from the marketplace lands in one place and it matches the invoice.")).at(-1), "the invoice.");
  assert.deepEqual(lines(say("Reconciliation takes eleven hours a week, and nobody checks it.")).slice(-3), ["hours a week,", "and nobody", "checks it."]);
  assert.deepEqual(lines(say("The reason bread goes stale is not that it dries out."), { maxWords: 6, maxChars: 32 }), ["The reason bread goes stale", "is not that it dries out."]);
});

test("a word said alone on purpose stays alone", () => {
  assert.deepEqual(lines(say("It's cheap. Simple. Fast.")), ["It's cheap.", "Simple.", "Fast."]);
  assert.deepEqual(lines(say("You paid the money and it was gone. Nobody told you.", { 4: 0.9 })), ["You paid", "the money and", "it was gone.", "Nobody told you."]);
  assert.deepEqual(lines(say("Then nothing happened at all.", { 0: 0.9 })), ["Then", "nothing happened", "at all."], "a long pause ends any line");
});

test("limits, speakers, word order and timing hold for any words", () => {
  const vocabulary = "the a of and so, reconciliation payouts. matched every extraordinarily-long-compound it is we now: go no. invoice because, two".split(" ");
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 200; round += 1) {
    const text = Array.from({ length: 1 + Math.floor(random() * 24) }, () => vocabulary[Math.floor(random() * vocabulary.length)]).join(" ");
    const words = say(text, Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i, random() < 0.2 ? random() : 0.03]))).map((word, i) => ({ ...word, speaker: i < 12 ? "S1" : "S2" }));
    const options = { maxWords: 1 + Math.floor(random() * 6), maxChars: 12 + Math.floor(random() * 24) };
    const chunks = chunkWords(words, { ...options, chunking: "phrase" });
    assert.deepEqual(chunks.flatMap((chunk) => chunk.words.map((word) => word.text)), chunkWords(words, options).flatMap((chunk) => chunk.words.map((word) => word.text)));
    for (const [index, chunk] of chunks.entries()) {
      assert.ok(chunk.words.length <= options.maxWords);
      assert.ok(chunk.words.length === 1 || chunk.words.map((word) => word.text).join(" ").length <= options.maxChars, text);
      assert.equal(new Set(chunk.words.map((word) => word.speaker)).size, 1);
      if (index) assert.ok(chunk.start >= chunks[index - 1].end - 1e-6);
    }
  }
  assert.deepEqual(chunkWords([], { chunking: "phrase" }), []);
});

test("the overlay option reaches what is drawn, and is off unless asked for", () => {
  const words = say("So, here's the thing.", { 0: 0.35 });
  const drawn = (overlay) => chunksForCaptions(chunkWords(words), captionOptions({ type: "captions", ...overlay }, { format: { width: 1080, height: 1920 } })).map((chunk) => chunk.words.length);
  assert.deepEqual(drawn({}), [1, 3]);
  assert.deepEqual(drawn({ chunking: "phrase" }), [2, 2]);
  const errors = (chunking) => validateStory({ overlays: [{ type: "captions", chunking }] }).errors.filter((line) => line.includes("chunking"));
  assert.deepEqual(errors("phrase"), []);
  assert.match(errors("words")[0], /chunking must be one of fill, phrase/);
});

test("make sets it on the stories it plans, unless the plan says how lines are cut", () => {
  const made = (overlay, story = {}) => finalizeStory({ format: { width: 1080, height: 1920, fps: 30 }, scenes: [], overlays: [{ type: "captions", ...overlay }], ...story }, { text: "x", options: {}, routing: {}, report: { notices: [], warnings: [] } }).overlays[0];
  assert.equal(made({}).chunking, "phrase");
  assert.equal(made({ chunking: "fill" }).chunking, "fill");
  assert.equal(made({ keep_phrase: true }).chunking, undefined);
  assert.equal(made({}, { bible: { ref: "bible.json" }, scenes: [{ id: "a", module: "cast-scene", params: {} }] }).chunking, undefined, "a character story keeps its own captions");
});
