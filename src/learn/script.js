// The script layer of a learned style (docs/LEARNED_STYLES_RFC.md §4.1):
// from a set's word-timed transcripts, the script formula as counts.
//
//   learnScript(set, options, adapters) → launchclip.script-layer.v1
//     set: {dir, videos: [{id, path, transcript?, breakdown?, duration?}]}
//     options: {language?}  the set's original language; a video heard in another is refused as a dub
//     adapters: {transcribe(path), probe(path), label({id, sentences, words, duration})}
//   cardFromScript(layer, {id, format, layout, title?}) → launchclip.format-card.v1 with counts
//   scriptCalibration() → {misses, unreliable}: the text detectors on transcripts with known answers
//
// Words come from the video's own transcript (word-timed JSON: NARRATION.json,
// Whisper's, or a words array), else local Whisper (no paid call). Beat roles
// and hook kinds are judgement, so they come from each video's checked
// breakdown (BREAKDOWN.json analysis) or a label adapter; everything else is
// measured from the words. Only counts, ranges and structure are kept: never
// a reference's words (RFC §3).
import { readFile } from "node:fs/promises";
import path from "node:path";
import { percentiles } from "@launchclip/core/profiles.mjs";
import { CARD_SCHEMA } from "../format_card.js";
import { probeMedia } from "../media_trim.js";
import { normalizeRecordingTranscript } from "../recording_edit.js";
import { referenceSettings } from "../reference.js";
import { checkScript } from "../script_check.js";
import { HABIT_SHARE, restsOn, ruleOrHabit } from "./shares.js";

export const SCRIPT_LAYER_SCHEMA = "launchclip.script-layer.v1";
// A pause is a gap between words longer than this (RFC §4.1).
export const PAUSE_SECONDS = 0.25;
// Rule or habit (RFC §4.0): the shared threshold of every layer.
export { RULE_SHARE, HABIT_SHARE } from "./shares.js";
// Fewer references than this give a thin draft (RFC §4).
export const THIN_SET = 5;
// A pivot is a sentence of at most this many words.
const PIVOT_WORDS = 4;

const round = (value, places = 2) => Math.round(value * 10 ** places) / 10 ** places;
const slug = (value) => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
const bare = (word) => String(word).toLowerCase().replace(/[^a-z0-9'-]/g, "");
const ranges = (values) => ({ ...percentiles(values, ["p10", "p50", "p90"]), n: values.filter(Number.isFinite).length });
const strength = ruleOrHabit;

// ---------------------------------------------------------------------------
// Words → sentences and measures

/** Word-timed words [{word, start, end}] → sentences [{text, words, start, end}], split after . ! ? or …. */
export function sentencesOf(words) {
  const out = [];
  let open = null;
  for (const word of words) {
    if (!open) out.push(open = { text: "", words: 0, start: word.start, end: word.end });
    open.text = `${open.text} ${word.word}`.trim();
    open.words += 1;
    open.end = word.end;
    // shortcut: an abbreviation ("Dr.") ends a sentence here; upgrade if transcripts with abbreviations miscount.
    if (/[.!?…]["”’')\]]*$/.test(word.word)) open = null;
  }
  return out;
}

/** Where each phrase starts (s): the first word, and a word after a pause of PAUSE_SECONDS or after a sentence or clause mark. Times only, never words. */
export function phraseStarts(words, pause = PAUSE_SECONDS) {
  return words.filter((word, i) => i === 0 || word.start - words[i - 1].end > pause || /[.!?…,;:—]["”’')\]]*$/.test(words[i - 1].word ?? words[i - 1].text ?? "")).map((word) => round(word.start, 3));
}

const STOP = new Set("that this with from what when then they them their there were been have just your about into than also only some more most every much very like does here it's that's".split(" "));
const keywords = (text) => [...new Set(String(text).toLowerCase().match(/[a-z][a-z'-]{3,}/g) ?? [])].filter((word) => !STOP.has(word));

const PIVOT = /^(?:so )?(?:why|how|here's (?:why|how|the thing|the catch)|the (?:reason|answer|catch|trick|secret)|turns out|it turns out|that's because|because)\b/i;
const ANALOGY = /\b(?:(?:it's|it is|that's|works|acts|just|much|a bit) like|like (?:a|an)|think of (?:it|this|that) (?:as|like)|the same way)\b/i;
const FIRST_PERSON = /\b(?:I|I'm|I've|I'd|I'll|my|me|we|we're|we've|our|us)\b/;
const SECOND_PERSON = /\b(?:you|your|you're|you've|yourself)\b/i;
const NOT_A_NAME = new Set("it this that there here what everything nothing everyone someone he she they we you i the a an one every most some no".split(" "));
const STORY_OPEN = /^(?:meet\s+)?([A-Z][a-z]+)(?:\s+[A-Z][a-z]+)?,?\s+(?:had|was|is about to|wanted|tried|lived|worked|found|decided|thought|bought|built|woke|got|needed)\b/;
const NAMED = /\b(?:a|one) (?:man|woman|guy|girl|kid|boy|farmer|engineer|teacher|pilot|driver|worker) (?:named|called) [A-Z]/;

/**
 * Mode (RFC §4.1): story about a named everyman (the first sentence opens on a
 * name, or "a man named …" in the first two), presenter (first person in any
 * sentence), second person (you or "Imagine" in the first two sentences), else
 * narrator. Checked in that order.
 */
export function modeOf(sentences) {
  const first = sentences[0]?.text ?? "", opening = sentences.slice(0, 2).map((entry) => entry.text).join(" ");
  const name = first.match(STORY_OPEN)?.[1];
  if ((name && !NOT_A_NAME.has(name.toLowerCase())) || NAMED.test(opening)) return "story";
  if (sentences.some((entry) => FIRST_PERSON.test(entry.text))) return "presenter";
  if (SECOND_PERSON.test(opening) || /^imagine\b/i.test(first)) return "second-person";
  return "narrator";
}

// An ask that script check's call-to-action detector leaves out: "Follow for part two.", "Watch it again."
const ASK = /^(?:follow|subscribe|comment|share|save|like|watch|try|download|visit|join|tap|click)\b/i;

/** Ending: a call to action in the last sentence (script check's detector, or an ask that opens it), else the last word. */
export function endingOf(sentences) {
  const last = sentences.at(-1)?.text ?? "";
  return ASK.test(last) || checkScript({ narration: last }).stats.ctas?.length ? "call-to-action" : "last-word";
}

/**
 * Moves (RFC §4.1) as functions, counted per video; never their words.
 *   pivot      a sentence of at most PIVOT_WORDS words that turns to the why ("Why?", "Here's why.")
 *   question   a mystery question: a longer question that is not the last sentence
 *   analogy    an everyday comparison ("it's like", "think of it as")
 *   double     a deadpan doubled line: two short sentences in a row, one holding the other
 *   callback   the last line (before a call to action) comes back to a content word of the first
 * An exaggeration joke has no detector: it counts only when a label says so.
 */
export function movesOf(sentences, ending = endingOf(sentences)) {
  const moves = { pivot: 0, question: 0, analogy: 0, double: 0, callback: 0 };
  sentences.forEach((entry, index) => {
    const short = entry.words <= PIVOT_WORDS;
    if (short && PIVOT.test(entry.text)) moves.pivot += 1;
    else if (/\?["”’')\]]*$/.test(entry.text) && index < sentences.length - 1) moves.question += 1;
    if (ANALOGY.test(entry.text)) moves.analogy += 1;
    const previous = sentences[index - 1];
    if (previous && entry.words <= 6 && previous.words <= 6) {
      const a = previous.text.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim(), b = entry.text.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
      if (a && b && (a.includes(b) || b.includes(a))) moves.double += 1;
    }
  });
  const last = sentences.at(ending === "call-to-action" ? -2 : -1);
  if (sentences.length > 2 && last !== sentences[0]) {
    const opening = new Set(keywords(sentences[0].text));
    if (keywords(last.text).some((word) => opening.has(word))) moves.callback += 1;
  }
  return moves;
}

/** One video's measures from its words, duration and labels (beats [{role, start}], hook kind, moves). */
export function measureScript({ words, duration, labels = {} }) {
  const sentences = sentencesOf(words);
  const spoken = words.at(-1).end - words[0].start;
  const gaps = words.slice(1).map((word, index) => word.start - words[index].end).filter((gap) => gap > PAUSE_SECONDS);
  const beats = (labels.beats ?? []).filter((beat) => slug(beat.role) && Number.isFinite(beat.start)).map((beat) => ({ role: slug(beat.role), start: beat.start })).sort((a, b) => a.start - b.start);
  // The hook is the hook beat when the beats are labelled, else the first sentence.
  const hookEnd = beats[0]?.role === "hook" ? beats[1]?.start ?? duration : null;
  const hookWords = hookEnd == null ? sentences[0].words : words.filter((word) => word.start < hookEnd).length;
  const roles = {};
  beats.forEach((beat, index) => {
    const end = beats[index + 1]?.start ?? duration;
    roles[beat.role] ??= { at: beat.start / duration, share: 0 };
    roles[beat.role].share += Math.max(0, end - beat.start) / duration;
  });
  const ending = labels.ending ?? endingOf(sentences);
  const moves = movesOf(sentences, ending);
  for (const move of labels.moves ?? []) moves[slug(move)] = (moves[slug(move)] ?? 0) + 1;
  return {
    duration_seconds: round(duration),
    words: words.length,
    words_per_second: round(words.length / Math.max(spoken, 1e-9)),
    first_word_seconds: round(words[0].start),
    pause_total_seconds: round(gaps.reduce((sum, gap) => sum + gap, 0)),
    pause_longest_seconds: round(Math.max(0, ...gaps)),
    hook_words: hookWords,
    hook_kind: labels.hook_kind ?? null,
    sentence_words: sentences.map((entry) => entry.words),
    mode: labels.mode ?? modeOf(sentences),
    ending,
    moves,
    phrase_starts: phraseStarts(words),
    roles: Object.fromEntries(Object.entries(roles).map(([role, entry]) => [role, { at: round(entry.at), share: round(entry.share) }])),
    ...(labels.topic ? { topic: String(labels.topic) } : {})
  };
}

// ---------------------------------------------------------------------------
// Calibration: transcripts with known answers (RFC §5.2), drawn here in text.

const timed = (text) => text.split(/\s+/).map((word, index) => ({ word, start: index * 0.4, end: index * 0.4 + 0.3 }));
const CALIBRATION = Object.freeze([
  { text: "Dale had one job. Fix the roof. It rained. It rained again. Why? Water is like a crowd: it finds every gap. Now Dale checks the roof first. Follow for more.", mode: "story", ending: "call-to-action", moves: { pivot: 1, question: 0, analogy: 1, double: 1, callback: 1 } },
  { text: "Imagine you dropped a phone from a plane. Would it break? Here's why. Air slows it, the same way a parachute does. It lands at walking pace.", mode: "second-person", ending: "last-word", moves: { pivot: 1, question: 1, analogy: 1, double: 0, callback: 0 } },
  { text: "I spent a week on one typo. We found it in a comment. The typo was a missing letter. Save this for your next review.", mode: "presenter", ending: "call-to-action", moves: { pivot: 0, question: 0, analogy: 0, double: 0, callback: 1 } },
  { text: "Glass is a solid. Old windows are thicker at the bottom. That is how they were made. Nothing flowed.", mode: "narrator", ending: "last-word", moves: { pivot: 0, question: 0, analogy: 0, double: 0, callback: 0 } }
]);

/** The text detectors on transcripts with known answers. → {misses: [{measure, case, expected, got}], unreliable: [measure ids]} */
export function scriptCalibration() {
  const misses = [];
  CALIBRATION.forEach((entry, index) => {
    const got = measureScript({ words: timed(entry.text), duration: entry.text.split(/\s+/).length * 0.4 });
    if (got.mode !== entry.mode) misses.push({ measure: "script.mode", case: index, expected: entry.mode, got: got.mode });
    if (got.ending !== entry.ending) misses.push({ measure: "script.ending", case: index, expected: entry.ending, got: got.ending });
    for (const [move, count] of Object.entries(entry.moves)) if (got.moves[move] !== count) misses.push({ measure: `script.moves.${move}`, case: index, expected: count, got: got.moves[move] });
  });
  return { misses, unreliable: [...new Set(misses.map((miss) => miss.measure))] };
}

// ---------------------------------------------------------------------------
// The set

async function readJson(file) { return JSON.parse(await readFile(file, "utf8")); }

/** A breakdown's analysis as labels: its beats' roles and starts, its spoken hook kind. */
export function breakdownLabels(doc) {
  const analysis = doc?.analysis;
  if (!analysis) return {};
  return { beats: (analysis.script?.beats ?? []).map((beat) => ({ role: beat.role, start: Number(beat.start) })), hook_kind: analysis.hook?.spoken?.kind ?? null, ...(analysis.summary ? { topic: analysis.summary } : {}) };
}

async function readVideo(video, set, options, adapters) {
  const where = (file) => path.resolve(set.dir ?? ".", file);
  let transcript;
  if (video.transcript) transcript = await readJson(where(video.transcript));
  else {
    try { transcript = await (adapters.transcribe ?? (await import("../recording_workflow.js")).transcribeRecording)(where(video.path)); } catch (error) {
      throw new Error(`${video.id}: no transcript and local transcription failed (${error.message}). Give the video a word-timed transcript (set.videos[].transcript); no paid transcription is called.`);
    }
  }
  const words = normalizeRecordingTranscript(transcript).map(({ word, start, end }) => ({ word, start, end }));
  const duration = Number(video.duration ?? transcript.duration_seconds) || Number((await (adapters.probe ?? probeMedia)(where(video.path))).format?.duration);
  if (!(duration > 0)) throw new Error(`${video.id}: no duration (the transcript has none and the video could not be probed)`);
  const labels = video.breakdown ? breakdownLabels(await readJson(where(video.breakdown))) : adapters.label ? await adapters.label({ id: video.id, words, sentences: sentencesOf(words), duration }) : {};
  return { language: transcript.language ?? null, words, duration, labels: labels ?? {} };
}

/** The script layer of a set: counts, ranges and structure, never words. */
export async function learnScript(set, options = {}, adapters = {}) {
  const notes = [];
  const read = [];
  for (const video of set?.videos ?? []) read.push({ id: video.id, ...await readVideo(video, set, options, adapters) });
  // A dub is heard in another language than the set's own (stated, else the most common): refused.
  const heard = read.map((entry) => entry.language).filter(Boolean);
  const language = options.language ?? heard.sort((a, b) => heard.filter((x) => x === b).length - heard.filter((x) => x === a).length)[0] ?? null;
  const kept = read.filter((entry) => {
    const dub = language && entry.language && entry.language !== language;
    if (dub) notes.push(`${entry.id}: heard in ${entry.language}, not ${language}; refused as a dub (use the original-language audio)`);
    return !dub;
  });
  if (!kept.length) throw new Error("learnScript needs at least one video with words");
  const of = kept.length;
  if (of < THIN_SET) notes.push(`thin: ${of} videos; ${THIN_SET} to 20 tell a rule from a habit`);
  const per = kept.map((entry) => ({ id: entry.id, ...measureScript(entry) }));
  const unlabelled = per.filter((entry) => !Object.keys(entry.roles).length).map((entry) => entry.id);
  if (unlabelled.length) notes.push(`no beat roles for ${unlabelled.join(", ")}: give each video its checked breakdown (launchclip reference add) or a label adapter`);
  notes.push("exaggeration has no text detector: it is counted only where a label names it");

  const tally = (values) => Object.entries(values.reduce((counts, value) => ({ ...counts, [value]: (counts[value] ?? 0) + 1 }), {})).map(([value, count]) => ({ value, count, of })).sort((a, b) => b.count - a.count);
  const beats = [...new Set(per.flatMap((entry) => Object.keys(entry.roles)))].map((role) => {
    const having = per.filter((entry) => entry.roles[role]);
    return { role, count: having.length, of, at: ranges(having.map((entry) => entry.roles[role].at)), share: ranges(having.map((entry) => entry.roles[role].share)) };
  }).sort((a, b) => a.at.p50 - b.at.p50);
  const moves = [...new Set(per.flatMap((entry) => Object.keys(entry.moves)))].map((move) => ({ move, count: per.filter((entry) => entry.moves[move] > 0).length, of, per_video: ranges(per.map((entry) => entry.moves[move] ?? 0)) }));
  const mode = tally(per.map((entry) => entry.mode)), ending = tally(per.map((entry) => entry.ending));
  const hook = tally(per.map((entry) => entry.hook_kind).filter(Boolean));
  const scored = scriptCalibration();
  // Beat roles are judgement: from fewer than a habit's share of labelled videos they are unreliable, never a rule.
  const calibration = { ...scored, unreliable: [...scored.unreliable, ...((of - unlabelled.length) / of < HABIT_SHARE ? ["script.beat"] : [])] };

  const rules = [
    ...beats.map((beat) => ({ id: `beat.${beat.role}`, says: `a ${beat.role} beat, starting about ${Math.round(beat.at.p50 * 100)}% in`, count: beat.count, of, rule: strength(beat.count, of), unreliable: restsOn(calibration.unreliable, `script.beat.${beat.role}`) })),
    ...moves.map((move) => ({ id: `moves.${move.move}`, says: `a ${move.move} move (${move.per_video.p50} a video)`, count: move.count, of, rule: strength(move.count, of), unreliable: calibration.unreliable.includes(`script.moves.${move.move}`) })),
    ...[["mode", mode], ["ending", ending], ["hook", hook]].flatMap(([kind, counts]) => counts.slice(0, 1).map((entry) => ({ id: `${kind}.${entry.value}`, says: `${kind}: ${entry.value}`, count: entry.count, of, rule: strength(entry.count, of), unreliable: calibration.unreliable.includes(`script.${kind}`) })))
  ].filter((entry) => entry.rule && !entry.unreliable).map(({ unreliable, ...entry }) => entry);

  return {
    schema: SCRIPT_LAYER_SCHEMA,
    videos: of,
    ...(language ? { language } : {}),
    rules,
    ranges: Object.fromEntries(["duration_seconds", "words", "words_per_second", "first_word_seconds", "pause_total_seconds", "pause_longest_seconds", "hook_words"].map((key) => [key, ranges(per.map((entry) => entry[key]))]).concat([["sentence_words", ranges(per.flatMap((entry) => entry.sentence_words))]])),
    unreliable: calibration.unreliable,
    notes,
    beats, moves, mode, ending, hook,
    topics: per.filter((entry) => entry.topic).map((entry) => ({ id: entry.id, topic: entry.topic })),
    per_video: per.map(({ sentence_words, topic, ...entry }) => entry)
  };
}

/**
 * The layer as a format card (RFC §6), so a prompt can name it. The card keeps
 * its schema; it gains beats[].share, count and of, moves[], ranges, mode and
 * ending counts. `pace` stays the word make reads; the numbers are in ranges.
 */
export function cardFromScript(layer, { id, format, layout, title = null, now = new Date() } = {}) {
  if (!id || !format || !layout) throw new Error("cardFromScript needs an id, a format and a layout (editing style)");
  const r = layer.ranges, of = layer.videos;
  const wpm = Number.isFinite(r.words_per_second.p50) ? Math.round(r.words_per_second.p50 * 60) : null;
  const measured = { duration_seconds: r.duration_seconds.p50, words_per_minute: wpm, first_word_seconds: r.first_word_seconds.p50 };
  const pace = referenceSettings({ measured, analysis: { format, editing_style: layout } }).pace;
  return {
    schema: CARD_SCHEMA, id, title: title ?? `Learned from ${of} videos`, format, layout,
    hook: { visual: null, spoken: layer.hook[0]?.value ?? null, text: null },
    duration: Math.round(r.duration_seconds.p50),
    ...(pace ? { pace } : {}),
    // A card's beats are the roles most videos have, in the order they start.
    beats: layer.beats.filter((beat) => beat.count / of >= HABIT_SHARE && !restsOn(layer.unreliable, `script.beat.${beat.role}`)).map((beat) => ({ role: beat.role, does: `the ${beat.role.replace(/_/g, " ")} beat, in ${beat.count} of ${of}`, at: beat.at.p50, share: beat.share.p50, count: beat.count, of })),
    moves: layer.moves.filter((move) => move.count > 0 && !layer.unreliable.includes(`script.moves.${move.move}`)).map((move) => ({ move: move.move, count: move.count, of, per_video: move.per_video.p50 })),
    mode: layer.mode, ending: layer.ending,
    ranges: layer.ranges,
    measured,
    borrow: [],
    provenance: { reference: id, set: of, layer: layer.schema, saved_at: now.toISOString() }
  };
}
