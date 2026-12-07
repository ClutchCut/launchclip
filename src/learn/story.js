// The story layer of a learned style: the set's story pattern as counts.
//
//   learnStory(set) → {data: launchclip.story-layer.v1 (the kit's story.json), notes, unreliable} | {status: "gap", reason}
//     set: {dir, videos: [{id, transcript?, breakdown?}]}
//   storyProblems(story, duration) → [] when a breakdown's analysis.story is usable
//   STORY_LABELS: the values analysis.story takes (labels-needed.md lists them)
//
// What a story is about is judgement, so it comes from each video's checked
// breakdown (analysis.story, filled in by the agent on the skill path or a
// model). Only the protagonist has a fallback read from the words (the script
// layer's mode). Only counts, kinds and where beats fall are kept, never words.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { percentiles } from "@launchclip/core/profiles.mjs";
import { normalizeRecordingTranscript } from "../recording_edit.js";
import { modeOf, sentencesOf } from "./script.js";
import { HABIT_SHARE, ruleOrHabit } from "./shares.js";

export const STORY_LAYER_SCHEMA = "launchclip.story-layer.v1";
export const STORY_LABELS = Object.freeze({
  protagonist: Object.freeze({ named: "one person with a name", typed: "one person by type (a farmer, a kid)", you: "the viewer, in the second person", none: "no protagonist: a narrator explains" }),
  // Each beat: the second it starts, or null when the video has none.
  beats: Object.freeze({ setup: "who and where, doing what", conflict: "what goes wrong or stands in the way", stakes: "what is lost if it stays wrong", reversal: "the turn: it is not what it seemed" }),
  explanation: Object.freeze({ payoff: "the science or reason lands at the end, as the payoff", twist: "it lands as the twist, mid-story", "up-front": "it is given first, then shown", none: "nothing is explained" }),
  moves: Object.freeze({ "comic-ladder": "each fix makes it worse", "late-jolt": "a sudden shock near the end", "underdog-proven": "a mocked one is proven right", "dark-twist": "the ending turns grim" }),
  ending: Object.freeze({ payoff: "the explanation itself", twist: "a last turn", callback: "comes back to the opening", moral: "a lesson said out loud", "call-to-action": "asks the viewer to act", cliffhanger: "left open" })
});
const BEATS = Object.keys(STORY_LABELS.beats);
const FROM_MODE = { story: "named", "second-person": "you", presenter: "none", narrator: "none" };

const round = (value) => Math.round(value * 100) / 100;
const ranges = (values) => ({ ...percentiles(values, ["p10", "p50", "p90"]), n: values.filter(Number.isFinite).length });
const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));

/** [] when analysis.story is usable: known kinds, beat starts inside the video. */
export function storyProblems(story, duration = null) {
  if (!story || typeof story !== "object") return ["analysis.story is missing: fill it in as labels-needed.md says"];
  const problems = [];
  for (const key of ["protagonist", "explanation", "ending"]) if (!(story[key] in STORY_LABELS[key])) problems.push(`analysis.story.${key} must be one of ${Object.keys(STORY_LABELS[key]).join(", ")}`);
  for (const beat of BEATS) {
    const at = story[beat];
    if (at !== null && at !== undefined && !(Number.isFinite(at) && at >= 0 && (!(duration > 0) || at < duration))) problems.push(`analysis.story.${beat} must be null or a second inside the video (0 to ${duration ?? "?"})`);
  }
  if (!Array.isArray(story.moves) || story.moves.some((move) => !(move in STORY_LABELS.moves))) problems.push(`analysis.story.moves must be a list of ${Object.keys(STORY_LABELS.moves).join(", ")} (empty when none)`);
  return problems;
}

/** One video's story from its labels, else only its protagonist from the words. */
async function readVideo(video, dir) {
  const where = (file) => path.resolve(dir ?? ".", file);
  const doc = video.breakdown ? await readJson(where(video.breakdown)) : null;
  const transcript = video.transcript ? await readJson(where(video.transcript)) : null;
  const words = transcript ? normalizeRecordingTranscript(transcript) : [];
  const duration = Number(doc?.measured?.duration_seconds ?? transcript?.duration_seconds ?? words.at(-1)?.end);
  const story = doc?.analysis?.story;
  if (story && !storyProblems(story, duration).length) {
    return { id: video.id, labelled: true, protagonist: story.protagonist, beats: Object.fromEntries(BEATS.filter((beat) => Number.isFinite(story[beat])).map((beat) => [beat, round(story[beat] / duration)])), explanation: story.explanation, moves: [...new Set(story.moves)], ending: story.ending };
  }
  return words.length ? { id: video.id, labelled: false, protagonist: FROM_MODE[modeOf(sentencesOf(words))] } : null;
}

/** The story layer as a kit layer (src/learn/index.js KIT_LAYERS). */
export async function learnStory(set) {
  const data = await storyLayer(set);
  return data ? { data, notes: data.notes, unreliable: data.unreliable } : { status: "gap", reason: "no video has a transcript or story labels" };
}

/** The story layer of a set: who the story is about, where its beats fall, where the explanation lands, its moves and endings, as counts. */
export async function storyLayer(set) {
  const per = (await Promise.all((set?.videos ?? []).map((video) => readVideo(video, set.dir)))).filter(Boolean);
  const of = per.length;
  if (!of) return null;
  const labelled = per.filter((entry) => entry.labelled), n = labelled.length;
  const notes = [];
  const unlabelled = per.filter((entry) => !entry.labelled).map((entry) => entry.id);
  if (unlabelled.length) notes.push(`no story labels for ${unlabelled.join(", ")}: only the protagonist is read from their words (label analysis.story, see labels-needed.md)`);
  const tally = (values, total) => Object.entries(values.reduce((counts, value) => ({ ...counts, [value]: (counts[value] ?? 0) + 1 }), {})).map(([value, count]) => ({ value, count, of: total })).sort((a, b) => b.count - a.count);
  const beats = BEATS.map((beat) => {
    const having = labelled.filter((entry) => beat in entry.beats);
    return { beat, count: having.length, of: n, at: ranges(having.map((entry) => entry.beats[beat])) };
  }).filter((entry) => entry.count).sort((a, b) => a.at.p50 - b.at.p50);
  const moves = Object.keys(STORY_LABELS.moves).map((move) => ({ move, count: labelled.filter((entry) => entry.moves.includes(move)).length, of: n })).filter((entry) => entry.count);
  const protagonist = tally(per.map((entry) => entry.protagonist), of), explanation = tally(labelled.map((entry) => entry.explanation), n), ending = tally(labelled.map((entry) => entry.ending), n);
  // Labels from fewer than a habit's share of the set say nothing: everything but the protagonist is unreliable then.
  const unreliable = n / of < HABIT_SHARE ? ["story.beats", "story.explanation", "story.moves", "story.ending"] : [];
  const rules = [
    ...[["protagonist", protagonist], ["explanation", explanation], ["ending", ending]].flatMap(([kind, counts]) => counts.slice(0, 1).map((entry) => ({ id: `${kind}.${entry.value}`, says: `${kind}: ${entry.value} (${STORY_LABELS[kind][entry.value]})`, count: entry.count, of: entry.of, rule: ruleOrHabit(entry.count, entry.of) }))),
    ...beats.map((entry) => ({ id: `beats.${entry.beat}`, says: `a ${entry.beat} beat about ${Math.round(entry.at.p50 * 100)}% in`, count: entry.count, of: n, rule: ruleOrHabit(entry.count, n) })),
    ...moves.map((entry) => ({ id: `moves.${entry.move}`, says: `${entry.move}: ${STORY_LABELS.moves[entry.move]}`, count: entry.count, of: n, rule: ruleOrHabit(entry.count, n) }))
  ].filter((rule) => rule.rule && !unreliable.some((measure) => `story.${rule.id}`.startsWith(measure)));
  return {
    schema: STORY_LAYER_SCHEMA,
    videos: of, labelled: n,
    rules,
    // The beats most videos have, in the order they start: the template's skeleton follows it.
    pattern: unreliable.length ? [] : beats.filter((entry) => entry.count / n >= HABIT_SHARE).map((entry) => entry.beat),
    protagonist, beats, explanation, moves, ending,
    unreliable, notes,
    per_video: per
  };
}

/**
 * The kit's template/storyboard-skeleton.json: the story pattern as the
 * sections a storyboard follows, in order, each with where it starts (share
 * of the video, the set's median) and how it is staged (shots.json).
 */
export function storySkeleton(story, shots, script = null) {
  const top = (counts) => counts?.[0]?.value ?? null;
  const explanation = top(story?.explanation);
  const beats = (story?.pattern ?? []).map((beat) => ({ beat, at: story.beats.find((entry) => entry.beat === beat).at.p50, does: STORY_LABELS.beats[beat] }));
  const payoff = script?.beats?.find((entry) => entry.role === "payoff")?.at?.p50 ?? null;
  if (explanation === "up-front") beats.splice(Math.min(1, beats.length), 0, { beat: "explanation", at: null, does: STORY_LABELS.explanation["up-front"] });
  else if (explanation === "twist") { const turn = beats.find((entry) => entry.beat === "reversal"); if (turn) turn.does = `${turn.does}; ${STORY_LABELS.explanation.twist}`; }
  else if (explanation === "payoff") beats.push({ beat: "explanation", at: payoff, does: STORY_LABELS.explanation.payoff });
  const ending = top(story?.ending);
  if (ending) beats.push({ beat: "ending", at: null, does: `${ending}: ${STORY_LABELS.ending[ending]}` });
  const habit = (entry) => entry.count / Math.max(entry.of, 1) >= HABIT_SHARE;
  const r = shots?.ranges ?? {}, grammar = shots?.grammar?.find((entry) => entry.videos / Math.max(entry.of, 1) >= HABIT_SHARE)?.pattern ?? null;
  return {
    schema: "launchclip.storyboard-skeleton.v1",
    protagonist: top(story?.protagonist), explanation, ending,
    moves: (story?.moves ?? []).filter(habit).map((entry) => entry.move),
    sections: beats,
    staging: shots ? {
      clause: "stage every clause: a new place, a new thing on screen or a new action, showing the thing the clause names",
      ideas_per_minute: [r.ideas_per_minute?.p10 ?? null, r.ideas_per_minute?.p90 ?? null],
      literalness: r.literalness?.p50 ?? null,
      longest_hold_seconds: r.longest_hold_seconds?.p90 ?? null,
      locations: r.locations?.p50 ?? null,
      camera_grammar: grammar
    } : null
  };
}
