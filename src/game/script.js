// What a rule can find in a script for a film made in a game, before anything
// is voiced or filmed. The script is SCRIPT.json (kit/core/screenplay.mjs)
// with three things more:
//
//   medium: "game"
//   kind:   "short" (when missing) | "story" | "cutscene" | "dialogue" | "ad", each with its own rules (kinds.js)
//   tone:   "funny" | "dramatic" | "warm" | "tense" | "wonder"
//   build:  {promise, rule, steps: [line ids], turn, payoff, plants: [{id, returns}], again?}
//     promise the early line that says what must not happen ("don't wake her"), so everybody waits for it to
//     rule    the one cause that keeps making things happen, which the viewer
//             sees before the character does ("every time she says yes, the
//             list grows"; "each door costs one lamp")
//     steps   the silent lines where it happens, each bigger, more wrong or more costly than the last
//     turn    the line where the pattern breaks or the choice is made
//     payoff  the line everything was for
//     plants  words or things shown early that come back at the end
//     again   the last line or picture, where the same trouble starts over (a funny film needs one)
//   a silent line may say whose `reaction` it is ({speaker: null, action, seconds, reaction: "nan"})
//
// The rules come from reading scripts beside each other and from watching
// where viewers laughed: judgements, not audience data. Nothing here
// decides that a script is funny or moving; a reader does that
// (references/game-films.md).
import { validateScreenplay, screenplayTiming } from "@launchclip/core/screenplay.mjs";
import { GAME_KINDS, KIND_RULES, kindProblems } from "./kinds.js";

export const GAME_TONES = Object.freeze(["funny", "dramatic", "warm", "tense", "wonder"]);
export const LINE_WORDS = 12;
export const FIRST_PICTURE_SECONDS = 3;
export const TALK_SHARE = Object.freeze({ funny: 0.6, dramatic: 0.65, warm: 0.7, tense: 0.6, wonder: 0.6 });
export const TALK_RUN = 4;
export const MIN_STEPS = 3;
/** By now somebody has said what must not happen. */
export const PROMISE_SECONDS = 9;
/** Words a second over a whole funny film. When one premise was written twice, the funnier one ran at 1.1 and the other at 1.5: a judgement, not a measurement. */
export const FUNNY_WORDS_PER_SECOND = 1.4;
export const FUNNY_SPEAKERS = 3;
/** Words spoken between the first step and the third: more, and the run stops running. */
export const RUN_WORDS = 16;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) => typeof value === "string" && value.trim() !== "";
const SMALL = new Set("the and his her its their with into onto from that this then over down off out all they him she one who what for are was has not but".split(" "));
// What a step is made of, without the names of the people in it.
const content = (value, names) => new Set(plainWords(value).filter((word) => word.length > 2 && !SMALL.has(word) && !names.has(word)));
const plainWords = (value) => String(value).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const alike = (a, b) => [...a].filter((word) => b.has(word)).length / Math.max(1, Math.min(a.size, b.size));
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

  // The first seconds: something happens, and it makes sense with no sound.
  const first = lines.find(silent);
  if (rules.hook && (!first || at.get(first.id).start > FIRST_PICTURE_SECONDS)) add(errors, "visual-hook", `Nothing is shown to happen in the first ${FIRST_PICTURE_SECONDS} seconds.`, "Open on an action (a silent line): the odd thing itself, already under way, big in the frame. The words come on top of it.");

  // Talk against action.
  const total = timing.seconds || 1;
  const talk = timing.spoken_seconds / total;
  const limit = rules.talk ?? TALK_SHARE[script.tone] ?? 0.65;
  if (talk > limit) add(errors, "too-much-talk", `People talk for ${Math.round(talk * 100)}% of it; a ${script.tone ?? "game"} film holds at most ${Math.round(limit * 100)}%.`, "Turn a line into something we see, or give the actions the seconds they really need.");
  let run = [];
  for (const line of [...lines, null]) {
    if (line && !silent(line)) { run.push(line.id); continue; }
    if (run.length > TALK_RUN && rules.hook) add(warnings, "talk-run", `${run.length} lines in a row (${run[0]} to ${run.at(-1)}) with nothing to look at.`, "Put an action or a reaction between them.", run[0]);
    run = [];
  }
  // An action hidden in an acting note takes screen time nobody has counted.
  for (const line of lines) if (!silent(line) && wordCount(line.playing ?? "") > 14) add(warnings, "hidden-action", `${line.id}'s playing note is ${wordCount(line.playing)} words long, so it is probably an action, and its time is not counted.`, "Move what happens to a silent line with its own seconds; leave only how the line is said.", line.id);

  // The build: one cause, three or more steps, a break, a payoff, something planted.
  const build = script.build;
  const own = kindProblems(script, { at, total });
  errors.push(...own.errors);
  warnings.push(...own.warnings);
  if (!rules.build && build === undefined) { /* a cutscene, a talk or an ad may build, but need not */ }
  else if (!isObject(build)) add(errors, "build", "The script does not say what it builds.", "Add build: {rule, steps, turn, payoff, plants}. If you cannot name one rule and three steps, it is a string of moments and not a story yet.");
  else {
    const known = (id, field) => { if (index.has(id)) return true; add(errors, "build", `build.${field} names "${id}", which is not a line.`, "Use the script's own line ids."); return false; };
    if (!text(build.rule)) add(errors, "build", "build.rule is empty.", "Say in one sentence the one cause that keeps making things happen.");
    const steps = (Array.isArray(build.steps) ? build.steps : []).filter((id) => known(id, "steps"));
    if (steps.length < MIN_STEPS) add(errors, "build-steps", `The build has ${steps.length} step${steps.length === 1 ? "" : "s"}; it needs ${MIN_STEPS}.`, "Once is an event, twice is a pattern, and the third time the viewer is waiting for it.");
    if (steps.some((id, i) => i > 0 && index.get(id) <= index.get(steps[i - 1]))) add(errors, "build-steps", "build.steps are not in the order they happen.", "List them as the viewer sees them.");
    for (const id of steps) if (!silent(lines[index.get(id)])) add(errors, "build-heard", `Step ${id} is only said, not seen.`, "A step is an action (a silent line). With the sound off the steps alone must tell the story.", id);
    // What must not happen, said early and in a few words: then every step is a test of it.
    const promise = build.promise === undefined ? null : known(build.promise, "promise") ? index.get(build.promise) : null;
    if (build.promise === undefined) add(errors, "build-promise", "Nobody says what must not happen.", "Give build.promise: an early line, short and plain (\"Don't wake her.\"), that the rest of the film tests. It may also be what somebody is sure of, or what it will cost.");
    else if (promise !== null) {
      if (silent(lines[promise])) add(errors, "build-promise", `The promise ${build.promise} is not said by anybody.`, "Let somebody say it, or ask for it.", build.promise);
      else if (at.get(build.promise).start > PROMISE_SECONDS) add(errors, "build-promise", `The promise comes at ${Math.round(at.get(build.promise).start)} s.`, `Say it in the first ${PROMISE_SECONDS} seconds: until then nobody knows what to be afraid of.`, build.promise);
    }
    // The same accident in the same way is one joke told three times.
    const names = new Set((script.characters ?? []).flatMap((entry) => plainWords(`${entry?.id ?? entry} ${entry?.name ?? ""}`)));
    const made = steps.map((id) => content(lines[index.get(id)].action ?? "", names));
    for (let i = 1; i < made.length; i += 1) if (made[i].size >= 2 && made[i - 1].size >= 2 && alike(made[i - 1], made[i]) >= 0.5) add(warnings, "same-gag", `${steps[i - 1]} and ${steps[i]} happen in the same way.`, "Keep the cause and change how it happens: a bigger thing, another part of the body, nearly nothing, the wrong thing at the wrong time.", steps[i]);
    if (script.tone === "funny") {
      if (steps.length >= 3) {
        const between = lines.slice(index.get(steps[0]) + 1, index.get(steps[2])).filter((line) => !silent(line)).reduce((sum, line) => sum + wordCount(line.text), 0);
        if (between > RUN_WORDS) add(warnings, "slow-run", `${between} words are said between the first step and the third.`, "Let the three come one on top of another, with a word each at most.", steps[0]);
      }
      const words = lines.filter((line) => !silent(line)).reduce((sum, line) => sum + wordCount(line.text), 0);
      if (words / total > FUNNY_WORDS_PER_SECOND) add(warnings, "too-many-words", `${words} words in ${Math.round(total)} s.`, `Under ${Math.round(FUNNY_WORDS_PER_SECOND * total)}: cut every line that says what we can see, and every line that explains the joke.`);
      const speakers = new Set(lines.filter((line) => !silent(line)).map((line) => line.speaker));
      if (speakers.has("narrator")) add(warnings, "narrator", "A narrator tells us what is funny.", "Let the picture do it.");
      if (speakers.size > FUNNY_SPEAKERS) add(warnings, "crowd", `${speakers.size} people talk.`, `Three at most: one who is wrong, one who can see it, one who has the last word.`);
      if (build.again === undefined) add(errors, "build-again", "It stops; it does not start again.", "Give build.again: the last line or picture, where the same trouble is about to begin once more, bigger.");
      else if (known(build.again, "again") && index.get(build.again) < lines.length - 2) add(errors, "build-again", `${build.again} is not the end.`, "It is the last thing we see or hear. Cut what comes after it.", build.again);
    }
    const turn = known(build.turn, "turn") ? index.get(build.turn) : null;
    const payoff = known(build.payoff, "payoff") ? index.get(build.payoff) : null;
    if (turn !== null && payoff !== null && turn >= payoff) add(errors, "build-turn", "The turn does not come before the payoff.", "Break the pattern, then pay it off.");
    if (turn !== null && steps.length >= 2 && turn < index.get(steps[1])) add(errors, "build-turn", "The turn comes before there is a pattern to break.", "Let it happen twice first.");
    if (payoff !== null && at.get(build.payoff).end < total * 0.7) add(warnings, "early-payoff", `The payoff lands at ${Math.round(at.get(build.payoff).end)} s of ${Math.round(total)}.`, "Everything after it is downhill: cut it, or move the payoff.");
    const plants = Array.isArray(build.plants) ? build.plants : [];
    if (!plants.length) add(errors, "build-plants", "Nothing is planted, so the ending comes from nowhere.", "Name one word or thing seen early that returns at the end: plants: [{id, returns}].");
    for (const plant of plants) if (known(plant?.id, "plants") && known(plant?.returns, "plants") && index.get(plant.returns) <= index.get(plant.id)) add(errors, "build-plants", `The plant ${plant.id} returns before it is planted.`, "Plant first.");
    // Somebody has to see it happen.
    const reactions = lines.filter((line) => silent(line) && text(line.reaction));
    for (const line of reactions) if (!(script.characters ?? []).some((entry) => (entry?.id ?? entry) === line.reaction)) add(errors, "reaction", `${line.id} is a reaction by "${line.reaction}", who is not in characters.`, "Use a character's id.", line.id);
    if (reactions.length < 2) add(errors, "reaction", `${reactions.length ? "One reaction is" : "No reactions are"} written.`, "Most of a laugh or a fright is in the face of whoever sees it. Give at least two silent lines a `reaction`: who we watch.");
    if (payoff !== null && !reactions.some((line) => Math.abs(index.get(line.id) - payoff) <= 2)) add(warnings, "reaction", "Nobody is seen reacting around the payoff.", "Hold on a face before or after it.");
  }

  if (duration !== null) {
    const seconds = Number(duration);
    if (total > seconds * 1.1) add(errors, "fits-length", `It runs about ${Math.round(total)} s with its actions; the target is ${seconds} s.`, "Cut a whole step or a whole exchange. Playing everything faster kills the reactions.");
    else if (total < seconds * 0.7) add(warnings, "under-length", `It runs about ${Math.round(total)} s; the target is ${seconds} s.`, "Leave it short if it is good. Never pad.");
  }
  return { ok: errors.length === 0, errors, warnings, note: "This checks the shape, not whether it is funny or moving. Read it to somebody who has not heard the idea.", stats: { seconds: timing.seconds, talk_share: Math.round(talk * 100) / 100, words: timing.words, lines: lines.length } };
}
