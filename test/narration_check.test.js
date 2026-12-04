import assert from "node:assert/strict";
import test from "node:test";
import { narrationTextNotes, takePauses, wordsToHear } from "../src/voice/narration_check.js";

test("words a voice may say wrongly are listed with how Kokoro says them, after any respelling", async () => {
  const text = "Then he read it like Remy would.";
  const heard = await wordsToHear({ text }, { phonemize: async (value) => (value === "Remy" ? "ɹᵻmˈaɪ" : "ðˈɛn hiː ɹˈiːd ɪt") });
  assert.deepEqual(heard.map((item) => [item.word, item.says]), [["read", "reed"], ["Remy", "/ɹᵻmˈaɪ/"]]);
  assert.deepEqual((await wordsToHear({ text, pronunciation: { read: "red" } }, { phonemize: async () => "x" })).map((item) => item.word), ["Remy"]);
  // Another engine's reading can't be predicted, so only the words are named.
  assert.ok((await wordsToHear({ text, provider: "elevenlabs" })).every((item) => item.says === null));
  assert.deepEqual(await narrationTextNotes({ text, provider: "supplied" }), []);
});

test("a take's pauses are measured and the line before the longest is named", () => {
  const word = (text, start, end, phonemes) => ({ text, start, end, ...(phonemes ? { phonemes } : {}) });
  const halting = takePauses([word("One.", 0, 0.5, "w"), word("Two.", 1.1, 1.6, "t"), word("Three.", 2.4, 3)]);
  assert.equal(Math.round(halting.share * 100), 47);
  assert.match(halting.notes[0], /47% .* 0\.80 s after "Two\."/);
  assert.deepEqual(halting.estimated, ["Three."]);
  assert.deepEqual(takePauses([word("One", 0, 0.5), word("two.", 0.6, 1)]).notes, []);
});
