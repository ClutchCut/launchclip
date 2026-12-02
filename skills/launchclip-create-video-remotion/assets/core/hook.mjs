// The three-part hook (docs/FORMATS_CATALOGUE_RFC.md §5): the first seconds
// are a visual, a spoken line and on-screen words written together, and all
// three must point at the same thing.
//
//   "hook": {
//     "visual": { "kind": "subject-motion", "describe": "crash zoom onto the scale" },
//     "spoken": { "kind": "curiosity-gap", "line": "One number decides if it's safe." },
//     "text":   { "kind": "claim", "words": "The number nobody checks" },
//     "agree":  "all three point at the one number"
//   }
//
//   HOOK_KINDS              the kinds of each part
//   hookErrors(hook)        its shape, as error strings ([] when fine)
//   hookChecks(hook)        cheap plan-time checks → [{name, ok, detail}]
//   hookScore(hook)         the share of hookChecks that pass, 0–1
//
// Pure ESM; no Node built-ins. Canonical copy: kit/core/hook.mjs.

export const HOOK_KINDS = Object.freeze({
  visual: Object.freeze(["subject-motion", "unusual-image", "pattern-interrupt", "the-thing-itself"]),
  spoken: Object.freeze(["bold-claim", "curiosity-gap", "personal-stake", "contrast"]),
  text: Object.freeze(["claim", "question", "label"])
});
// The on-screen words: at most this many, on screen by this many seconds.
export const HOOK_TEXT_MAX_WORDS = 8;
export const HOOK_TEXT_BY_SECONDS = 0.5;
// The spoken line: at most this many words (the concept tournament's limit).
export const HOOK_SPOKEN_MAX_WORDS = 18;

const PART_FIELD = Object.freeze({ visual: "describe", spoken: "line", text: "words" });
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const nonEmpty = (value) => typeof value === "string" && value.trim().length > 0;
export const hookWords = (value) => String(value ?? "").toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];

/** The hook's shape problems, as error strings. */
export function hookErrors(hook) {
  if (!isObject(hook)) return ['hook must be {"visual": {kind, describe}, "spoken": {kind, line}, "text": {kind, words}, "agree"}'];
  const errors = [];
  for (const key of Object.keys(hook)) if (!["visual", "spoken", "text", "agree"].includes(key)) errors.push(`hook.${key} is not a hook part (visual, spoken, text, agree)`);
  for (const [part, field] of Object.entries(PART_FIELD)) {
    const value = hook[part];
    if (value === undefined) continue;
    if (!isObject(value)) { errors.push(`hook.${part} must be {kind, ${field}}`); continue; }
    if (!HOOK_KINDS[part].includes(value.kind)) errors.push(`hook.${part}.kind must be one of ${HOOK_KINDS[part].join(", ")}`);
    if (!nonEmpty(value[field])) errors.push(`hook.${part}.${field} must be a non-empty string`);
  }
  if (hook.agree !== undefined && !nonEmpty(hook.agree)) errors.push("hook.agree must say in a few words what all three parts point at");
  return errors;
}

// shortcut: agreement is read from shared words, not meaning; the judge's agreement score is the real test.
const SMALL = new Set(["a", "an", "the", "of", "to", "in", "on", "and", "or", "is", "it", "its", "it's", "your", "you", "this", "that", "for", "with", "what", "why", "how", "one"]);
const stems = (text) => new Set(hookWords(text).filter((word) => !SMALL.has(word) && word.length > 2).map((word) => word.slice(0, 5)));
const shares = (left, right) => [...stems(left)].some((stem) => stems(right).has(stem));

/** Cheap checks a plan can pass before anything renders → [{name, ok, detail}]. */
export function hookChecks(hook) {
  if (!isObject(hook)) return [{ name: "parts", ok: false, detail: "no hook" }];
  const parts = ["visual", "spoken", "text"].filter((part) => isObject(hook[part]));
  const textCount = hookWords(hook.text?.words).length;
  const spokenCount = hookWords(hook.spoken?.line).length;
  const linked = [[hook.text?.words, hook.spoken?.line], [hook.visual?.describe, `${hook.spoken?.line ?? ""} ${hook.text?.words ?? ""}`]];
  const checks = [
    { name: "parts", ok: parts.length === 3 && !hookErrors(hook).length, detail: parts.length === 3 ? hookErrors(hook).join("; ") || "all three parts" : `has ${parts.join(", ") || "no parts"}` },
    { name: "agree", ok: nonEmpty(hook.agree), detail: nonEmpty(hook.agree) ? hook.agree : "no agree line" },
    { name: "text_words", ok: textCount > 0 && textCount <= HOOK_TEXT_MAX_WORDS, detail: `${textCount} on-screen words (at most ${HOOK_TEXT_MAX_WORDS})` },
    { name: "spoken_words", ok: spokenCount > 0 && spokenCount <= HOOK_SPOKEN_MAX_WORDS, detail: `${spokenCount} spoken words (at most ${HOOK_SPOKEN_MAX_WORDS})` },
    // The on-screen words sharpen the line, never repeat it.
    { name: "text_not_echo", ok: textCount > 0 && hookWords(hook.text?.words).join(" ") !== hookWords(hook.spoken?.line).join(" "), detail: "the on-screen words are not the spoken line again" },
    { name: "shared_subject", ok: linked.every(([a, b]) => shares(a, b)), detail: "the words, the line and the image name the same thing" }
  ];
  if (hook.spoken?.kind === "personal-stake") checks.push({ name: "second_person", ok: /\byou(r|'re)?\b/i.test(hook.spoken.line ?? ""), detail: "a personal-stake line says \"you\"" });
  if (hook.text?.kind === "question") checks.push({ name: "question_mark", ok: /\?\s*$/.test(hook.text.words ?? ""), detail: "a question ends in ?" });
  return checks;
}

/** The share of hookChecks(hook) that pass, 0–1, two places. */
export function hookScore(hook) {
  const checks = hookChecks(hook);
  return Math.round(checks.filter((check) => check.ok).length / checks.length * 100) / 100;
}
