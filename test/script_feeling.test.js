import assert from "node:assert/strict";
import test from "node:test";
import { FEELING_RULES, scriptRuleLines } from "@launchclip/core/script-formats.mjs";
import { dialogueRequests } from "../src/voice/dialogue.js";

test("every script is written to the feeling rules first", () => {
  for (const plan of [null, { format: "short-form", duration: 60 }, { format: "long-form", duration: 600 }]) {
    assert.deepEqual(scriptRuleLines(plan).slice(0, FEELING_RULES.length), [...FEELING_RULES]);
  }
});

test("a narration line can set its own pace", () => {
  const story = { audio: { narration: { speed: 1.2, lines: [{ text: "Quick." }, { text: "Slow.", speed: 0.95 }] } } };
  assert.deepEqual(dialogueRequests(story).map(({ request }) => request.speed), [1.2, 0.95]);
});
