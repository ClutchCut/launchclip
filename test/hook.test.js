// The three-part hook (kit/core/hook.mjs): its shape on a storyboard, its
// plan-time checks, and the warnings finish and cinematic-check give.
import assert from "node:assert/strict";
import test from "node:test";
import { HOOK_KINDS, hookChecks, hookErrors, hookScore } from "@launchclip/core/hook.mjs";
import { validateStory } from "@launchclip/core/story.mjs";
import { plannedHookWarnings } from "../src/short_form_checks.js";
import { fakeHookOptions } from "./helpers/concept_fakes.js";

const HOOK = fakeHookOptions(1)[0];
const story = (extra = {}) => ({ schema: "launchclip.story.v1", format: { width: 1080, height: 1920, fps: 30, duration: 4 }, scenes: [{ id: "s1", module: "title-card", start: 0, end: 4, params: { title: "Hi" } }], ...extra });

test("a storyboard with no hook still validates, and a good hook adds no error", () => {
  const without = validateStory(story());
  const withHook = validateStory(story({ hook: HOOK }));
  assert.deepEqual(withHook.errors, without.errors);
  assert.ok(!withHook.warnings.some((warning) => /^hook /.test(warning)), "hook is a known field");
});

test("a malformed hook is a story error", () => {
  const result = validateStory(story({ hook: { ...HOOK, visual: { kind: "fade-in", describe: "" }, extra: 1 } }));
  assert.match(result.errors.join("; "), /hook\.visual\.kind must be one of subject-motion/);
  assert.match(result.errors.join("; "), /hook\.visual\.describe must be a non-empty string/);
  assert.match(result.errors.join("; "), /hook\.extra is not a hook part/);
  assert.deepEqual(hookErrors(HOOK), []);
  assert.equal(HOOK_KINDS.text.length, 3);
});

test("the plan-time checks: an agreeing hook passes, an echo or a long caption does not", () => {
  assert.equal(hookScore(HOOK), 1, JSON.stringify(hookChecks(HOOK)));
  const echo = { ...HOOK, text: { kind: "claim", words: HOOK.spoken.line } };
  assert.equal(hookChecks(echo).find((check) => check.name === "text_not_echo").ok, false);
  assert.equal(hookChecks(echo).find((check) => check.name === "text_words").ok, true);
  const long = { ...HOOK, text: { kind: "claim", words: "one two three four five six seven eight nine payout" } };
  assert.equal(hookChecks(long).find((check) => check.name === "text_words").ok, false);
  const apart = { ...HOOK, visual: { kind: "unusual-image", describe: "A whale in a desert" } };
  assert.equal(hookChecks(apart).find((check) => check.name === "shared_subject").ok, false);
  assert.ok(hookScore(apart) < 1);
  assert.equal(hookScore(null), 0);
});

test("finish and cinematic-check warn when the planned words are late or long, and say nothing when they are on time", () => {
  const onTime = story({ hook: HOOK, scenes: [{ id: "s1", module: "title-card", start: 0, end: 4, params: { title: "The payout that vanishes" } }] });
  assert.deepEqual(plannedHookWarnings(onTime), []);
  const late = story({ hook: HOOK, scenes: [{ id: "s1", module: "title-card", start: 0, end: 1, params: { title: "Month end" } }, { id: "s2", module: "title-card", start: 1, end: 4, params: { title: "The payout that vanishes" } }] });
  assert.match(plannedHookWarnings(late).join(" "), /not on screen by 0\.5 s/);
  const long = story({ hook: { ...HOOK, text: { kind: "claim", words: "one two three four five six seven eight nine" } } });
  assert.match(plannedHookWarnings(long).join(" "), /9 words; keep them to 8 or fewer/);
  assert.deepEqual(plannedHookWarnings(story()), [], "no planned hook, no warning");
});
