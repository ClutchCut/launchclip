import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { formatStoryLines, storyLinesCommand } from "../src/long_form.js";

test("story lines: the narration as numbered lines, one stretch at a time", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "story-lines-"));
  const text = "One two three. Four five six. Seven eight nine.".split(" ");
  const words = text.map((word, i) => ({ text: word, start: 60 + i * 0.5, end: 60 + i * 0.5 + 0.4 }));
  await writeFile(path.join(dir, "NARRATION.json"), JSON.stringify({ words }));
  await writeFile(path.join(dir, "storyboard.json"), JSON.stringify({ audio: { words: "NARRATION.json" } }));
  const all = await storyLinesCommand(dir);
  assert.deepEqual(all.lines.map((line) => line.words), [[0, 2], [3, 5], [6, 8]]);
  const middle = await storyLinesCommand(dir, { from: 61.5, to: 62.5 });
  assert.deepEqual(middle.lines.map((line) => line.text), ["Four five six."]);
  assert.equal(formatStoryLines(middle), "w3–w5  1:01.5–1:02.9  Four five six.\n");
  await assert.rejects(storyLinesCommand(dir, { from: 10, to: 5 }), /--to after --from/);
});
