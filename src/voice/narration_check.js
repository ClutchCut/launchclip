// Narration checks. Before the voice: sentences too short to flow, and words a
// voice may say wrongly (names, acronyms, words with two pronunciations) with
// how Kokoro will say them. After the voice and before any render: the pauses
// in the real take, whoever made it. All advice; nothing here fails a run.
import { choppyFinding, splitSentences } from "../script_check.js";
import { applyPronunciation } from "./pronunciation.js";
import { narrationSentences } from "./narrate.js";

// Each word's two sounds as eSpeak writes them (stress marks removed), and a plain spelling.
const TWO_SOUNDS = Object.freeze({
  use: { "juːz": "yooz", "juːs": "yooss" },
  read: { "ɹiːd": "reed", "ɹɛd": "red" },
  record: { "ɹɛkɚd": "REK-ord", "ɹᵻkoːɹd": "re-KORD" },
  live: { "lɪv": "liv", "laɪv": "lyve" },
  close: { "kloʊz": "kloze", "kloʊs": "klohss" },
  lead: { "liːd": "leed", "lɛd": "led" },
  minute: { "mɪnɪt": "MIN-it" },
  tear: { "tɪɹ": "teer", "tɛɹ": "tair" },
  wind: { "wɪnd": "wind (air)", "waɪnd": "wynd" }
});
const NOT_NAMES = new Set("i i'm i'd i'll i've monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december".split(" "));
const MAX_WORDS = 12;
/** A gap between words this long is heard as a pause. */
export const PAUSE_SECONDS = 0.35;
/** Above this share of the take spent in pauses, narration sounds halting. */
export const PAUSE_SHARE_MAX = 0.15;
export const PAUSE_LONGEST_MAX = 1;

async function espeak(text) {
  const { phonemize } = await import("phonemizer");
  return (await phonemize(text, "en-us")).join(" ");
}

/**
 * The words worth checking by ear: [{word, says, sentence}]. `says` is null
 * for an engine whose reading can't be predicted (anything but Kokoro), or when the phonemizer is not installed.
 * shortcut: a name that only ever starts a sentence is not recognised; needs a word list.
 */
export async function wordsToHear({ text, provider = "kokoro", pronunciation = null }, { phonemize = espeak } = {}) {
  const found = new Map();
  const predict = async (value) => {
    if (provider !== "kokoro") return null;
    try { return await phonemize(value); } catch { return null; }
  };
  for (const { text: sentence } of splitSentences(text)) {
    const spoken = pronunciation ? applyPronunciation(sentence, pronunciation).text : sentence;
    const two = Object.keys(TWO_SOUNDS).filter((word) => new RegExp(`\\b${word}\\b`, "i").test(spoken));
    const sounds = two.length ? ((await predict(spoken)) ?? "").replace(/[ˈˌ]/g, "").split(/\s+/) : [];
    for (const word of two) {
      const says = [...new Set(sounds.map((sound) => TWO_SOUNDS[word][sound]).filter(Boolean))].join(" and ") || null;
      if (!found.has(`${word}:${says}`)) found.set(`${word}:${says}`, { word, says, sentence });
    }
    for (const [index, raw] of sentence.split(/\s+/).entries()) {
      const word = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").replace(/['’]s$/, "");
      const acronym = /\p{Lu}.*\p{Lu}/u.test(word);
      if (found.has(word) || NOT_NAMES.has(word.toLowerCase()) || !(acronym || (index > 0 && /^\p{Lu}\p{L}/u.test(word)))) continue;
      const sound = await predict(pronunciation ? applyPronunciation(word, pronunciation).text : word);
      found.set(word, { word, says: sound ? `/${sound}/` : null, sentence });
    }
  }
  return [...found.values()];
}

/** The advice on a narration request before it is voiced, as plain lines. */
export async function narrationTextNotes(request, options = {}) {
  if (!request?.text || request.provider === "supplied" || request.provider === "test") return [];
  const choppy = choppyFinding(request.text);
  const words = await wordsToHear(request, options);
  const shown = words.slice(0, MAX_WORDS).map(({ word, says }) => (says ? `${word} = ${says}` : word));
  return [
    ...(choppy ? [`${choppy.message} ${choppy.fix}`] : []),
    ...(shown.length ? [`Check how these are said: ${shown.join(", ")}${words.length > MAX_WORDS ? ` and ${words.length - MAX_WORDS} more` : ""}. Reword a wrong one, or respell it in audio.narration.pronunciation.`] : [])
  ];
}

/** The pauses in a take's words: {share, longest, estimated (lines whose timings are a guess), notes}. */
export function takePauses(words = []) {
  if (words.length < 2) return { share: 0, longest: 0, estimated: [], notes: [] };
  const lines = narrationSentences(words);
  const lineAt = (time) => lines.find((line) => time <= line.end + 0.001)?.text ?? "";
  const gaps = words.slice(1).map((word, index) => ({ seconds: word.start - words[index].end, after: lineAt(words[index].end) })).filter((gap) => gap.seconds > PAUSE_SECONDS);
  const longest = gaps.reduce((best, gap) => (gap.seconds > best.seconds ? gap : best), { seconds: 0, after: "" });
  const share = gaps.reduce((sum, gap) => sum + gap.seconds, 0) / (words.at(-1).end - words[0].start);
  const timed = words.some((word) => word.phonemes);
  const estimated = timed ? lines.filter((line) => words.some((word) => !word.phonemes && word.start >= line.start && word.end <= line.end)).map((line) => line.text) : [];
  const quote = (text) => `"${text.length > 60 ? `${text.slice(0, 57)}...` : text}"`;
  const notes = [];
  if (share > PAUSE_SHARE_MAX) notes.push(`${Math.round(share * 100)}% of the voiceover is pauses (${gaps.length}); ${Math.round(PAUSE_SHARE_MAX * 100)}% or less sounds natural. The longest is ${longest.seconds.toFixed(2)} s after ${quote(longest.after)}. Join short sentences, or cut the gaps.`);
  else if (longest.seconds > PAUSE_LONGEST_MAX) notes.push(`The voiceover stops for ${longest.seconds.toFixed(2)} s after ${quote(longest.after)}.`);
  if (estimated.length) notes.push(`Word timings are estimated in ${estimated.length} line${estimated.length === 1 ? "" : "s"}, so listen to ${estimated.length === 1 ? "it" : "them"}: ${estimated.slice(0, 3).map(quote).join(", ")}${estimated.length > 3 ? "…" : ""}`);
  return { share, longest: longest.seconds, estimated, notes };
}
