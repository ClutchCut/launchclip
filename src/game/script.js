// What a rule can find in a script for a film made in a game, before anything
// is voiced or filmed. The script is SCRIPT.json (kit/core/screenplay.mjs)
// with three things more:
//
//   medium: "game"
//   kind:   "short" (when missing) | "story" | "cutscene" | "dialogue" | "ad", each with its own rules (kinds.js)
//   tone:   "funny" | "dramatic" | "warm" | "tense" | "wonder"
//   build:  {wish, act}
//     wish  {who, wants, shown}: who wants what, and the silent line where we
//           can see it on them, in the first three seconds
//     act   {who, does, line}: what somebody does about it in the end, and
//           the silent line where we watch them do it
//   a silent line may say whose `reaction` it is ({speaker: null, action, seconds, reaction: "nan"})
//
// These find a script that cannot be filmed or has no story in it yet. They
// say nothing about whether it is any good: the first films made with this
// passed far stricter rules than these and nobody wanted to watch them. A
// person who has not heard the idea decides that (references/game-films.md).
import { validateScreenplay, screenplayTiming } from "@launchclip/core/screenplay.mjs";
import { GAME_KINDS, KIND_RULES, kindProblems } from "./kinds.js";

export const GAME_TONES = Object.freeze(["funny", "dramatic", "warm", "tense", "wonder"]);
export const LINE_WORDS = 12;
/** By now we have seen somebody want something. */
export const WISH_SECONDS = 3;
export const TALK_SHARE = Object.freeze({ funny: 0.5, dramatic: 0.6, warm: 0.6, tense: 0.5, wonder: 0.5 });
export const TALK_RUN = 4;
/** Words a second over a whole film: a judgement from reading and watching a few, not a measurement. */
export const WORDS_PER_SECOND = 1.6;
export const SPEAKERS = 3;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) => typeof value === "string" && value.trim() !== "";
const wordCount = (value) => String(value).split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
// Rules of the narrated and drawn routes that do not hold here: the shot list times a game film,
// so a silence can be any length and stand at either end, and it needs no "problem" by a set second.
const NOT_HERE = new Set(["edge-silence", "no-problem-limit", "problem-missing", "turn-missing", "beat-name"]);

/** → {ok, errors: [{id, message, fix, line?}], warnings, stats} */
export function checkGameScript(script, { duration = null } = {}) {
  const errors = [];
  const warnings = [];
  const add = (list, id, message, fix, line) => list.push({ id, message, fix, ...(line ? { line } : {}) });
  // A long look or collapse is allowed, so the shared check never sees its length.
  const capped = isObject(script) && Array.isArray(script.beats) ? { ...script, beats: script.beats.map((beat) => ({ ...beat, lines: (beat?.lines ?? []).map((line) => (line?.speaker === null && line.seconds > 0 ? { ...line, seconds: 0.01 } : line)) })) } : script;
  const shape = validateScreenplay(capped, {});
  errors.push(...shape.errors.filter((entry) => !NOT_HERE.has(entry.id)));
  warnings.push(...shape.warnings.filter((entry) => !NOT_HERE.has(entry.id) && entry.id !== "no-duration"));
  if (errors.some((entry) => entry.id === "script-shape" || entry.id === "line-shape")) return { ok: false, errors, warnings, stats: {} };

  if (script.medium !== "game") add(errors, "medium", 'medium must be "game".', "Set it, so later steps know this script is filmed and not drawn.");
  if (!GAME_TONES.includes(script.tone)) add(errors, "tone", `tone must be one of ${GAME_TONES.join(", ")}.`, "Name the one feeling the film is for.");
  if (script.kind !== undefined && !GAME_KINDS.includes(script.kind)) add(errors, "kind", `kind must be one of ${GAME_KINDS.join(", ")}.`, "Leave it out for a short.");
  const rules = KIND_RULES[script.kind] ?? KIND_RULES.short;
  const timing = screenplayTiming(script);
  const lines = script.beats.flatMap((beat) => beat.lines);
  const at = new Map(timing.lines.map((line) => [line.id, line]));
  const index = new Map(lines.map((line, i) => [line.id, i]));
  const silent = (line) => line?.speaker === null;

  for (const line of lines) if (silent(line) && !(line.seconds > 0 && line.seconds <= 20)) add(errors, "silent-length", `Silent line ${line.id} needs seconds, above 0 and at most 20.`, "Give the action the time it takes to watch.", line.id);
  for (const line of lines) if (!silent(line) && wordCount(line.text) > LINE_WORDS) add(warnings, "long-line", `${line.id} is ${wordCount(line.text)} words in one breath.`, `Keep a line to ${LINE_WORDS} words, or split it where somebody reacts.`, line.id);

  // The first seconds: something happens, and it makes sense with no sound. A film with a build is held to more, below.
  const first = lines.find(silent);
  if (rules.hook && !rules.build && (!first || at.get(first.id).start > WISH_SECONDS)) add(errors, "visual-hook", `Nothing is shown to happen in the first ${WISH_SECONDS} seconds.`, "Open on an action (a silent line), big in the frame.");

  // Talk against action.
  const total = timing.seconds || 1;
  const talk = timing.spoken_seconds / total;
  const limit = rules.talk ?? TALK_SHARE[script.tone] ?? 0.65;
  if (talk > limit) add(warnings, "too-much-talk", `People talk for ${Math.round(talk * 100)}% of it.`, "Turn a line into something we see, or give the actions the seconds they really need.");
  let run = [];
  for (const line of [...lines, null]) {
    if (line && !silent(line)) { run.push(line.id); continue; }
    if (run.length > TALK_RUN && rules.hook) add(warnings, "talk-run", `${run.length} lines in a row (${run[0]} to ${run.at(-1)}) with nothing to look at.`, "Put an action or a reaction between them.", run[0]);
    run = [];
  }
  // An action hidden in an acting note takes screen time nobody has counted.
  for (const line of lines) if (!silent(line) && wordCount(line.playing ?? "") > 14) add(warnings, "hidden-action", `${line.id}'s playing note is ${wordCount(line.playing)} words long, so it is probably an action, and its time is not counted.`, "Move what happens to a silent line with its own seconds; leave only how the line is said.", line.id);

  const own = kindProblems(script, { at, total });
  errors.push(...own.errors);
  warnings.push(...own.warnings);
  const words = lines.filter((line) => !silent(line)).reduce((sum, line) => sum + wordCount(line.text), 0);
  if (rules.hook && words / total > WORDS_PER_SECOND) add(warnings, "too-many-words", `${words} words in ${Math.round(total)} s.`, "Cut every line that says what we can see, and every line that explains.");
  const speakers = new Set(lines.filter((line) => !silent(line)).map((line) => line.speaker));
  if (speakers.has("narrator")) add(warnings, "narrator", "A narrator tells us what is going on.", "Let the picture do it.");
  if (speakers.size > SPEAKERS) add(warnings, "crowd", `${speakers.size} people talk.`, "A short has room for two, three at most. Everybody else is busy in the background.");

  // The story: somebody wants something, and in the end somebody does something about it. Both are seen.
  // A cutscene, a talk or an ad may have one, but need not.
  const cast = new Set((script.characters ?? []).map((entry) => entry?.id ?? entry));
  const build = isObject(script.build) ? script.build : {};
  const seen = (field, key, words) => {
    const part = build[field];
    if (!rules.build && part === undefined) return null;
    if (!isObject(part) || !text(part[key])) { add(errors, `build-${field}`, words, field === "wish" ? 'Add build.wish: {who, wants: "one passenger", shown: the silent line where we see it}.' : 'Add build.act: {who, does: "changes its own number", line: the silent line where we see it}.'); return null; }
    if (!cast.has(part.who)) add(errors, `build-${field}`, `build.${field}.who is "${part.who}", who is not in characters.`, "Use a character's id.");
    const id = part[field === "wish" ? "shown" : "line"];
    if (!index.has(id)) add(errors, `build-${field}`, `build.${field} names "${id}", which is not a line.`, "Use the script's own line ids.");
    else if (!silent(lines[index.get(id)])) add(errors, `build-${field}`, `${id} is said, not seen.`, "Name a silent line: with the sound off, this still has to come across.", id);
    else return at.get(id);
    return null;
  };
  const wish = seen("wish", "wants", "Nobody in it wants anything yet.");
  if (wish && wish.start > WISH_SECONDS) add(errors, "build-wish", `We first see what they want at ${Math.round(wish.start)} s.`, `Put it on their face in the first ${WISH_SECONDS} seconds, close enough to read.`);
  const act = seen("act", "does", "In the end nobody does anything.");
  if (act && act.end < total * 0.5) add(warnings, "early-act", `The thing it was all for is over at ${Math.round(act.end)} s of ${Math.round(total)}.`, "Cut most of what comes after it, or move it.");
  if (rules.build && lines.length && !silent(lines.at(-1))) add(warnings, "ends-on-talk", `It ends on somebody talking (${lines.at(-1).id}).`, "End on something we see: what the act changed.", lines.at(-1).id);
  for (const line of lines) if (silent(line) && text(line.reaction) && !cast.has(line.reaction)) add(errors, "reaction", `${line.id} is a reaction by "${line.reaction}", who is not in characters.`, "Use a character's id.", line.id);

  if (duration !== null) {
    const seconds = Number(duration);
    if (total > seconds * 1.1) add(errors, "fits-length", `It runs about ${Math.round(total)} s with its actions; the target is ${seconds} s.`, "Cut a whole step or a whole exchange. Playing everything faster ruins it.");
    else if (total < seconds * 0.7) add(warnings, "under-length", `It runs about ${Math.round(total)} s; the target is ${seconds} s.`, "Leave it short if it is good. Never pad.");
  }
  return { ok: errors.length === 0, errors, warnings, note: "This says nothing about whether it is any good. Read it to somebody who has not heard the idea.", stats: { seconds: timing.seconds, talk_share: Math.round(talk * 100) / 100, words: timing.words, lines: lines.length } };
}
