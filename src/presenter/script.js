// A presenter script, split into takes and checked before anything is paid
// for (docs/GENERATED_PRESENTER_RFC.md §4 step 1, §8).
//
// Takes are cut at sentence ends only, as evenly as the sentences allow, so a
// 40 s script is three takes of about 13 s, not 15 + 15 + 10. Jump cuts
// between takes are native to the format, so no take needs to match the last.
import { normalizeWord, splitSentences } from "../voice/words.js";

// Conversational pace: about 150 spoken words a minute.
export const WORDS_PER_SECOND = 2.5;
// A breath before the first word and after the last, per take.
export const TAKE_PAD_SECONDS = 0.6;
export const DEFAULT_MAX_TAKE_SECONDS = 15;

const wordsOf = (text) => String(text ?? "").split(/\s+/).filter((token) => normalizeWord(token));

/** Seconds to say `text` at `wps`, plus the take's padding. */
export function estimateSeconds(text, { wps = WORDS_PER_SECOND } = {}) {
  return Math.round((wordsOf(text).length / wps + TAKE_PAD_SECONDS) * 10) / 10;
}

// A sentence longer than a take is split at its commas, semicolons or dashes.
function pieces(sentence, max, wps) {
  if (estimateSeconds(sentence, { wps }) <= max) return [sentence];
  const parts = sentence.split(/(?<=[,;:—–])\s+/).filter(Boolean);
  if (parts.length < 2) return [sentence];
  const out = [];
  let current = "";
  for (const part of parts) {
    const next = current ? `${current} ${part}` : part;
    if (current && estimateSeconds(next, { wps }) > max) { out.push(current); current = part; } else current = next;
  }
  if (current) out.push(current);
  return out;
}

/**
 * Split a script into takes of at most maxSeconds, at sentence ends, as evenly
 * as possible (the fewest takes, then the shortest longest take).
 * → {takes: [{id, text, words, seconds, role}], problems: [...]}
 */
export function splitTakes(script, { maxSeconds = DEFAULT_MAX_TAKE_SECONDS, wps = WORDS_PER_SECOND } = {}) {
  const problems = [];
  const units = splitSentences(script).flatMap((sentence) => pieces(sentence, maxSeconds, wps));
  if (!units.length) return { takes: [], problems: ["the script is empty"] };
  for (const unit of units) {
    if (estimateSeconds(unit, { wps }) > maxSeconds) problems.push(`"${unit.slice(0, 60)}${unit.length > 60 ? "…" : ""}" takes about ${estimateSeconds(unit, { wps })} s alone, over the ${maxSeconds} s a take can be: split it into shorter sentences`);
  }
  const secondsOf = (from, to) => estimateSeconds(units.slice(from, to).join(" "), { wps });
  // best[i] = {count, longest, cut} for units[0..i): fewest takes, then the shortest longest take.
  const best = [{ count: 0, longest: 0, cut: 0 }];
  for (let end = 1; end <= units.length; end++) {
    let choice = null;
    for (let start = end - 1; start >= 0; start--) {
      const seconds = secondsOf(start, end);
      if (seconds > maxSeconds && end - start > 1) break;
      const before = best[start];
      const option = { count: before.count + 1, longest: Math.max(before.longest, seconds), cut: start };
      if (!choice || option.count < choice.count || (option.count === choice.count && option.longest < choice.longest)) choice = option;
    }
    best[end] = choice;
  }
  const cuts = [];
  for (let end = units.length; end > 0; end = best[end].cut) cuts.unshift([best[end].cut, end]);
  const takes = cuts.map(([from, to], index) => {
    const text = units.slice(from, to).join(" ");
    return { id: `t${index + 1}`, text, words: wordsOf(text).length, seconds: secondsOf(from, to), role: index === 0 ? "hook" : index === cuts.length - 1 ? "close" : "body" };
  });
  if (takes.length === 1) takes[0].role = "single";
  return { takes, problems };
}

// Lines a generated person must not say: claims of having used, bought or
// benefited from something, of a profession, or of honesty (§8 "No fake customers").
const TESTIMONIAL = [
  [/\bI(?:'ve| have)\s+(?:been\s+)?(?:using|used|tried|bought|ordered|taking|taken)\b/i, "a first-person claim of having used the product"],
  [/\bI\s+(?:use|bought|ordered|tried|switched to)\b/i, "a first-person claim of using the product"],
  [/\b(?:changed|saved|transformed)\s+my\s+(?:life|skin|hair|business|sleep|mornings?|routine)\b/i, "a personal result"],
  [/\bmy\s+(?:results|before\s+and\s+after|transformation)\b/i, "a personal result"],
  [/\bI\s+(?:lost|gained|made|earned|saved)\s+(?:\$|£|€)?\d/i, "a personal number result"],
  [/\b(?:as\s+a|I'm\s+a|I\s+am\s+a)\s+(?:real\s+)?(?:customer|user|doctor|dermatologist|nurse|dentist|lawyer|nutritionist|pharmacist|therapist)\b/i, "a claim to be a customer or a professional"],
  [/\b(?:honest|real|unbiased)\s+review\b/i, "a claim that this is a genuine review"],
  [/\bnot\s+(?:sponsored|an\s+ad|paid)\b/i, "a claim that this is not an ad"]
];
// Words that make a yap read as an ad (warnings, not errors).
const AD_SPEAK = /\b(?:introducing|revolutionary|game[- ]changer|unlock|elevate|seamless(?:ly)?|cutting[- ]edge|next[- ]level|don't miss out|act now|limited time|world[- ]class|best[- ]in[- ]class)\b/gi;

/**
 * Check a script for a generated presenter. errors stop the run; warnings are
 * shown. generated: false (a real person's own script) skips the testimonial rule.
 * → {errors, warnings}
 */
export function lintScript(script, { generated = true, maxTotalSeconds = 90 } = {}) {
  const errors = [];
  const warnings = [];
  const text = String(script ?? "").trim();
  if (!text) return { errors: ["the script is empty"], warnings };
  if (/\[[^\]]*\]|\([^)]*(?:pause|laughs?|smiles?|beat|whisper)[^)]*\)/i.test(text)) errors.push("stage directions in brackets would be spoken; take them out of the script (performance comes from the prompt)");
  if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text)) errors.push("emoji would be read out or dropped; take them out of the script");
  if (/https?:\/\/|www\./i.test(text)) warnings.push("a URL read aloud sounds unnatural; say the name and put the link in the caption");
  if (generated) {
    for (const sentence of splitSentences(text)) {
      for (const [pattern, why] of TESTIMONIAL) {
        if (pattern.test(sentence)) errors.push(`"${sentence}" is ${why}. A generated presenter can introduce, explain and demo, but cannot speak as a customer, a reviewer or a professional (docs/GENERATED_PRESENTER_RFC.md §8)`);
      }
    }
  }
  const first = splitSentences(text)[0] ?? "";
  if (wordsOf(first).length > 14) warnings.push(`the hook ("${first.slice(0, 60)}…") is ${wordsOf(first).length} words; a yap lands its first line in about 2 s, 6–12 words`);
  const adWords = [...new Set((text.match(AD_SPEAK) ?? []).map((word) => word.toLowerCase()))];
  if (adWords.length) warnings.push(`ad words make it read as an ad, not a person talking: ${adWords.join(", ")}`);
  const seconds = estimateSeconds(text);
  if (seconds > maxTotalSeconds) warnings.push(`about ${seconds} s spoken; yap videos usually land at 15–45 s`);
  return { errors, warnings };
}
