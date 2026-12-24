// The checks a written script variation has to pass before anything is voiced
// or drawn (kit/core/script-variations.mjs plans the set, this holds it).
//
//   checkVariation({script, slot, plan, brief?})  → {id, ok, errors, warnings, timing, sums}
//   checkVariationSet({scripts, plan, history?})  → findings between scripts, and against recent ones
//   readerText({scripts, plan}) / readerSchema()  → the scripts for a reader who did not write them, and the answer
//   compareReader({script, answer})               → what the reader missed that the writer intended
//
// Two kinds of judgement, kept apart. This file's rules are the ones code can
// settle: when the lead appears, whether a picture repeats, whether a figure
// adds up, whether the words that give the ending away were said too soon.
// Whether it is funny, or anyone would send it, goes to the separate reader;
// code then compares what the reader saw with what the writer meant. Neither
// is audience data.
//
// Errors send a script back:
//   shape             a beat the shape needs is missing, or the script is incomplete
//   too-long          words and held pictures run past the clock
//   nobody-at-stake   by STAKE_SECONDS the lead, or what they want or lose, has not been seen or heard
//   no-change         a beat changes nothing, or its picture is the last one again
//   payoff-early      words that give the ending away come before it, or it lands before halfway
//   payoff-missing    the payoff's line is not in its beat
//   slide-picture     a picture is a chart, text or a slide, or too thin to fill a frame
//   says-what-it-shows  the picture that should work with the sound off only repeats its line
//   truth-unsaid      the surprising fact the story is for is not in a spoken line
//   crowded           more than two people are named
//   any-topic         the detail only this topic has is not in the script, or is not a detail
//   thread-lost       the thing that keeps coming back does not, or never changes
//   lecture           the script teaches at the viewer instead of happening to someone
//   sums              a sum cannot be worked out, or the spoken figure is not its result
//   figure-pile       more figures in one line than anybody can hold by ear
//   untraced          a figure that is not in the brief or the sums
//   assumption-hidden a figure built on an assumption, with no small print when it is first used
//   stock             a stock phrase, an explained joke or a stated moral
//   too-alike         two scripts share what should differ
// plus the script check's own integrity errors (src/script_check.js) under their own ids.
import { ASKS_WHY, seededRandom } from "@launchclip/core/story-shapes.mjs";
import { SCRIPT_SKELETONS, PACES } from "@launchclip/core/script-formats.mjs";
import { STAKE_SECONDS } from "@launchclip/core/script-variations.mjs";
import { checkScript, countWords, numberClaims } from "./script_check.js";
import { workSums } from "./script_sums.js";

export const VARIATION_CHECK_VERSION = "launchclip.script-variations-check.v1";
// The payoff may not start before this share of the runtime.
export const PAYOFF_FROM = 0.5;
// Content words two scripts of a set may share (Jaccard), beyond the topic's own.
export const ALIKE_LIMIT = 0.3;
// A script may run this far past its length: a voice is not a metronome.
const CLOCK_SLACK = 1.05;
/** The breath between two spoken beats, when neither holds its picture. */
export const BEAT_GAP = 0.25;
// Slips a rewrite of a line can cause and fix. They do not count against a script as a weak story does.
export const SMALL_FAULTS = new Set(["too-long", "figure-pile", "sums", "untraced", "assumption-hidden", "thread-lost", "shape", "truth-unsaid", "sentence-length"]);
const PICTURE_WORDS = 8;
const SAME_PICTURE = 0.6;
const SHOWS_WHAT_IT_SAYS = 0.5;
// The script check's rules that hold whatever the script is. Its rules on calls to action, hook length, cadence and list order are for narration to camera (two, four, eight is doubling, not a list out of order).
const KEPT_CHECKS = new Set(["testimonial", "placeholder", "social-proof", "urgency", "opener-filler", "opener-topic-question", "buzzword", "sentence-length"]);

const STOP = new Set("the a an and or but so of to in on at for with from by as is are was were be been it its this that these those he she they them his her their you your i we our us me my not no do does did has have had will would can could just then than into out up down over off all one two three who what when where how why there here still now very".split(" "));
const words = (text) => String(text ?? "").toLowerCase().replace(/[’']s\b/g, "").replace(/[^a-z0-9$%]+/g, " ").trim().split(" ").filter(Boolean);
// "plates", "plate" and "plated" are one word to a viewer.
const stem = (word) => (word.length > 3 ? word.replace(/ies$/, "y").replace(/(?:ing|ed|s)$/, "").replace(/e$/, "") : word);
export const contentWords = (text) => [...new Set(words(text).filter((word) => word.length > 2 && !STOP.has(word)).map(stem))];
const plain = (text) => ` ${words(text).join(" ")} `;
const has = (text, phrase) => { const needle = plain(phrase).trim(); return Boolean(needle) && plain(text).includes(` ${needle} `); };
export const heard = (script) => (script?.beats ?? []).map((beat) => String(beat.say ?? "").trim()).filter(Boolean).join(" ");
const mentions = (text, phrase) => { const inside = new Set(contentWords(text)); const wanted = contentWords(phrase); return wanted.length ? wanted.some((word) => inside.has(word)) : has(text, phrase); };
function overlap(left, right) {
  const a = new Set(contentWords(left)); const b = new Set(contentWords(right));
  if (!a.size || !b.size) return 0;
  return [...a].filter((word) => b.has(word)).length / Math.min(a.size, b.size);
}
const inBoth = (left, right) => { const b = new Set(contentWords(right)); return [...new Set(words(left).filter((word) => word.length > 2 && !STOP.has(word) && b.has(stem(word))))]; };
function shared(left, right, ignore = new Set()) {
  const a = contentWords(left).filter((word) => !ignore.has(word)); const b = new Set(contentWords(right).filter((word) => !ignore.has(word)));
  const both = a.filter((word) => b.has(word)).length;
  return a.length && b.size ? both / (a.length + b.size - both) : 0;
}
const whole = (beat) => `${beat.say ?? ""} ${beat.see ?? ""} ${beat.small_print ?? ""}`;
const finding = (id, message, fix, beat = null) => ({ id, message, fix, ...(beat ? { beat } : {}) });

// A picture that is a slide: the subject of the frame is information, not a thing that happens.
const SLIDE = /\b(?:(?:bar|line|pie|flow) ?charts?|charts?|graphs?|infographics?|diagrams?|title card|text (?:on|over|appears|reads|slides)|words? (?:appear|on screen|fly|slam)|bullet points?|icons?|logos? (?:on|over|fills)|split[- ]screen|side[- ]by[- ]side (?:list|panels?)|talking head|(?:talks?|speaks?|looks?) (?:straight |directly )?(?:in)?to (?:the )?camera while explaining|floating (?:numbers?|text|figures?)|numbers? (?:float|fly|count up|tick up)|counter (?:ticks|counts|climbs)|montage|abstract|stock footage|kinetic (?:type|text))\b/i;
const LECTURE = /\b(?:imagine|did you know|have you ever|let me explain|here'?s how (?:it works|that works)|this is (?:called|known as)|is (?:called|known as|defined as)|the (?:science|maths?|concept|idea|principle) (?:is|behind|of)|in other words|let'?s (?:break (?:it|this|that) down|unpack)|most people (?:think|believe|assume)|simply put|put simply|basically|essentially|the formula|what this means is|that'?s (?:the power|why it'?s called|how it works))\b/i;
const STOCK = /\b(?:plot twist|spoiler(?: alert)?|here'?s the (?:thing|kicker|catch|twist)|wait for it|you won'?t believe|mind[- ]?blow\w*|the moral(?: of)?|the lesson(?: here)?|lesson learned|get it\?|see what (?:i|we) did|little did (?:he|she|they|\w+) know|and that'?s when|fast forward|game[- ]chang\w*|let that sink in|the rest is history)\b/i;
const VAGUE_PERSON = /^(?:everyone|everybody|anyone|anybody|people|friends?|your friends?|family|a friend|someone|the viewer|viewers|all of them)$/i;
const DULL_DETAIL = new Set(["money", "people", "life", "thing", "time", "work", "year", "day", "person", "world", "way", "everyone", "good", "better", "big", "small", "important"].map(stem));

/** When each beat starts and ends, from its words at the pace and the picture it holds. */
export function beatTimes(script, plan) {
  const perSecond = (plan.words?.wpm ?? PACES[plan.pace]?.wpm ?? 150) / 60;
  let at = 0;
  const last = (script.beats ?? []).findLastIndex((beat) => countWords(beat.say ?? ""));
  const beats = (script.beats ?? []).map((beat, index) => {
    // A breath after each line but the last, as it will be voiced.
    const breath = countWords(beat.say ?? "") && index < last ? BEAT_GAP : 0;
    const seconds = countWords(beat.say ?? "") / perSecond + breath + Math.max(0, Number(beat.hold) || 0);
    const entry = { beat: beat.beat, start: round(at), end: round(at + seconds) };
    at += seconds;
    return entry;
  });
  return { beats, seconds: round(at) };
}
const round = (value) => Math.round(value * 10) / 10;
// What has been said after so many words, to the end of the phrase being spoken.
function wordsBy(line, count) {
  const said = String(line ?? "").split(/\s+/).filter(Boolean);
  let end = Math.min(said.length, Math.round(count));
  while (end < said.length && end < count + 4 && !/[.,;:!?…]["”’']?$/.test(said[end - 1] ?? "")) end += 1;
  return said.slice(0, end).join(" ");
}

/** One script against its slot. */
export function checkVariation({ script, slot, plan, brief = "" }) {
  const errors = [];
  const warnings = [];
  const error = (...args) => errors.push(finding(...args));
  const warn = (...args) => warnings.push(finding(...args));
  const beats = Array.isArray(script?.beats) ? script.beats : [];
  const shape = SCRIPT_SKELETONS[slot.shape];
  // A shape that explains a fact has nobody with something to lose, no secret and no running gag to hold it to.
  const plotted = !shape.factual;

  // Complete, and in the shape it was dealt. Everything below needs the parts to be there.
  const missing = [["idea", script?.idea], ["lead.name", script?.lead?.name], ...(plotted ? [["lead.wants", script?.lead?.wants], ["lead.loses", script?.lead?.loses], ["stake.quote", script?.stake?.quote], ["thread.thing", script?.thread?.thing]] : []), ["payoff.line", script?.payoff?.line], ["silent.reads_as", script?.silent?.reads_as], ["only_here.detail", script?.only_here?.detail], ["truth.fact", script?.truth?.fact], ["truth.said", script?.truth?.said], ["send.to", script?.send?.to], ["send.because", script?.send?.because]].filter(([, value]) => !String(value ?? "").trim()).map(([name]) => name);
  if (missing.length) error("shape", `The script leaves out ${missing.join(", ")}.`, "Fill in every field: each one is a question the script has to have an answer to.");
  const order = shape.beats.map((entry) => entry.id);
  const given = beats.map((beat) => beat.beat);
  const absent = order.filter((id) => !given.includes(id) && !(id === "catch"));
  if (absent.length) error("shape", `The ${slot.shape} shape needs ${absent.map((id) => `"${id}"`).join(", ")}.`, `Write its beats in order: ${order.join(", ")}.`);
  const known = given.filter((id) => order.includes(id));
  if (known.some((id, index) => index && order.indexOf(id) < order.indexOf(known[index - 1]))) error("shape", "The beats are out of the shape's order.", `The order is ${order.join(", ")}.`);
  for (const id of new Set(given.filter((beat) => !order.includes(beat)))) error("shape", `"${id}" is not a beat of ${slot.shape}.`, `Its beats are ${order.join(", ")}.`);
  const timing = beatTimes(script ?? {}, plan);
  if (!beats.length) return { id: slot.id, ok: false, errors, warnings, timing, sums: { values: {}, steps: [], problems: [] } };
  const find = (id) => beats.findIndex((beat) => beat.beat === id);
  const narration = beats.map((beat) => String(beat.say ?? "").trim()).filter(Boolean).join(" ");

  // The clock.
  const spoken = countWords(narration);
  const held = beats.reduce((sum, beat) => sum + Math.max(0, Number(beat.hold) || 0), 0);
  if (timing.seconds > plan.duration * CLOCK_SLACK) {
    const breaths = BEAT_GAP * Math.max(0, beats.filter((beat) => countWords(beat.say ?? "")).length - 1);
    const room = Math.max(0, Math.floor((plan.duration * CLOCK_SLACK - held - breaths) * plan.words.wpm / 60));
    error("too-long", `It runs about ${timing.seconds} s (${spoken} words${held ? ` and ${round(held)} s held` : ""}) for ${plan.duration} s.`, `With ${held ? "those held pictures" : "nothing held"} there is room for ${room} words: cut ${Math.max(1, spoken - room)}. Cut an idea before you cut the words that make another one clear.`);
  }
  else if (timing.seconds < plan.duration * 0.6) warn("short", `It runs about ${timing.seconds} s of ${plan.duration} s.`, "Fine if nothing is missing. Do not pad it.");

  // Someone with something to lose, now.
  // A picture counts from the moment it appears, a line only as far as it has been said.
  const earlyText = beats.map((beat, index) => {
    const from = timing.beats[index].start;
    if (from >= STAKE_SECONDS) return "";
    return `${wordsBy(beat.say, (STAKE_SECONDS - from) * plan.words.wpm / 60)} ${beat.see ?? ""}`;
  }).join(" ");
  const lead = String(script?.lead?.name ?? "").trim();
  const toldBy = /^(?:i|me|the narrator|narrator)$/i.test(lead) ? /\b(?:i|i'm|i've|i'd|me|my)\b/i : /^(?:you|the viewer)$/i.test(lead) ? /\b(?:you|you're|you've|you'd|your)\b/i : null;
  if (plotted && lead && !(toldBy ? toldBy.test(earlyText.replace(/’/g, "'")) : mentions(earlyText, lead))) error("nobody-at-stake", `${lead} is not seen or heard in the first ${STAKE_SECONDS} s.`, "Put them in the first picture or the first line.");
  if (plotted && script?.stake?.quote && !has(earlyText, script.stake.quote)) error("nobody-at-stake", `What they want or could lose is not in the first ${STAKE_SECONDS} s: "${script.stake.quote}" ${has(beats.map(whole).join(" "), script.stake.quote) ? "comes later" : "is not in the script"}.`, "Say it or show it in the opening, and quote it exactly.");
  if (script?.lead?.wants && script?.lead?.loses && overlap(script.lead.wants, script.lead.loses) > 0.9) warn("same-stake", "What they want and what they lose are the same words.", "Name what is actually at risk: the bet, the evening, the face they lose.");

  // Every beat changes something, and looks different from the last.
  beats.forEach((beat, index) => {
    if (!String(beat.change ?? "").trim() || !/\bto\b/i.test(beat.change)) error("no-change", `The "${beat.beat}" beat does not say what changes.`, "Write it as \"from … to …\". If nothing changes, cut the beat.", beat.beat);
    if (index && overlap(beat.see, beats[index - 1].see) > SAME_PICTURE && contentWords(beat.see).length > 3) (beat.beat === order.at(-1) ? warn : error)("no-change", `The "${beat.beat}" picture is the "${beats[index - 1].beat}" picture again.`, "Move closer, later or somewhere else, or show what has changed.", beat.beat);
    const slide = SLIDE.exec(String(beat.see ?? ""));
    if (slide) error("slide-picture", `The "${beat.beat}" picture is information, not a moment ("${slide[0]}").`, "Show the thing happening to someone. A figure can sit on something real: a receipt, a till, the side of a box.", beat.beat);
    else if (countWords(beat.see ?? "") < PICTURE_WORDS) error("slide-picture", `The "${beat.beat}" picture is too thin to draw ("${beat.see ?? ""}").`, "Say who or what is doing what, where, and how close we are.", beat.beat);
  });

  // The payoff: there, late, and not given away.
  const payoffAt = find(script?.payoff?.beat);
  if (payoffAt < 0) error("payoff-missing", `The payoff names the beat "${script?.payoff?.beat ?? ""}", which is not in the script.`, "Name the beat where it lands.");
  else {
    if (!has(whole(beats[payoffAt]), script.payoff.line)) error("payoff-missing", `"${script.payoff.line}" is not in the "${script.payoff.beat}" beat.`, "Copy the words or the picture that land it exactly.", script.payoff.beat);
    if (timing.beats[payoffAt].start < timing.seconds * PAYOFF_FROM) error("payoff-early", `The payoff lands at ${timing.beats[payoffAt].start} s of ${timing.seconds} s, so the rest is winding down.`, "Move it later, or cut what comes after it.", script.payoff.beat);
    const kept = (script.payoff.keep_back ?? []).filter((phrase) => String(phrase).trim());
    if (!kept.length && plotted) error("payoff-early", "Nothing is held back: `payoff.keep_back` is empty.", "List the words that would give the ending away, so the check can look for them.");
    const landed = beats.slice(payoffAt).map(whole).join(" ");
    if (kept.length && !kept.some((phrase) => has(landed, phrase))) error("payoff-missing", "None of the words held back is ever said or shown, so the ending keeps its secret.", "Use one of them in the payoff.", script.payoff.beat);
    for (const phrase of kept) {
      const where = beats.slice(0, payoffAt).find((beat) => has(whole(beat), phrase));
      if (where) error("payoff-early", `"${phrase}" gives the ending away in the "${where.beat}" beat.`, "Hold it back until the payoff.", where.beat);
      if (has(script.title, phrase)) error("payoff-early", `The title gives the ending away ("${phrase}").`, "Give the title the question, not the answer.");
      if (has(script.idea, phrase)) warn("payoff-early", `The one-line idea gives the ending away ("${phrase}").`, "Pitch the trouble, not the result.");
    }
  }

  // The picture that works with the sound off.
  const silentAt = find(script?.silent?.beat);
  if (silentAt < 0) error("says-what-it-shows", `The silent picture names the beat "${script?.silent?.beat ?? ""}", which is not in the script.`, "Name the beat whose picture works with the sound off.");
  else if (beats[silentAt].say && inBoth(beats[silentAt].say, beats[silentAt].see).length > 2 && overlap(beats[silentAt].say, beats[silentAt].see) > SHOWS_WHAT_IT_SAYS) error("says-what-it-shows", `The "${script.silent.beat}" picture shows what its line says (${inBoth(beats[silentAt].say, beats[silentAt].see).join(", ")}).`, "Let the picture say what the line does not, or drop the line and hold the picture.", script.silent.beat);
  beats.forEach((beat) => { if (beat.beat !== script?.silent?.beat && beat.say && contentWords(beat.say).length > 3 && overlap(beat.say, beat.see) > 0.7) warn("says-what-it-shows", `The "${beat.beat}" picture repeats its line.`, "Change one of them.", beat.beat); });

  // The fact the story is for, said aloud. The voice has to carry it: a picture can be missed.
  if (script?.truth?.said) {
    const sayer = beats.findIndex((beat) => has(beat.say, script.truth.said));
    if (sayer < 0) error("truth-unsaid", `Nobody says it: "${script.truth.said}" is not in a spoken line.`, "Put the fact in the voice, in plain words, where it lands.");
    else if (overlap(script.truth.said, script.truth.fact) < 0.25) warn("truth-unsaid", `"${script.truth.said}" may not say the fact (${script.truth.fact}).`, "Say it so that someone who only heard it could repeat it.", beats[sayer].beat);
  }
  if (new Set((script?.names ?? []).map((name) => String(name).trim().toLowerCase()).filter(Boolean)).size > 2) error("crowded", `It names ${script.names.length} people (${script.names.join(", ")}).`, "Two names at most: call the rest what they are (her dad, the inspector), or cut them.");

  // A detail only this topic has.
  if (script?.only_here?.detail) {
    if (!has(beats.map(whole).join(" "), script.only_here.detail)) error("any-topic", `"${script.only_here.detail}" is not in the script.`, "Copy the detail exactly from the line or picture that has it.");
    else if (contentWords(script.only_here.detail).filter((word) => !DULL_DETAIL.has(word) && !/^[$\d%]+$/.test(word)).length < 2) error("any-topic", `"${script.only_here.detail}" could be about anything.`, "Use the odd, checkable thing that belongs to this topic: an object, a rule, something it does.");
  }

  const subject = contentWords(plan.topic).filter((word) => !DULL_DETAIL.has(word));
  if (subject.length && !subject.some((word) => contentWords(beats.map(whole).join(" ")).includes(word))) error("any-topic", `Nothing in the script names the subject (${plan.topic}).`, "Somebody has to say what this was, once, where it lands.");

  // The thing that keeps coming back.
  if (script?.thread?.thing) {
    const seen = beats.filter((beat) => mentions(whole(beat), script.thread.thing));
    const claimed = [...new Set(script.thread.beats ?? [])];
    const lost = claimed.filter((id) => find(id) >= 0 && !seen.some((beat) => beat.beat === id));
    if (lost.length) (plotted ? error : warn)("thread-lost", `"${script.thread.thing}" is not in ${lost.map((id) => `"${id}"`).join(", ")}, where the script says it is.`, "Use exactly that word in the line or the picture of each beat you list.");
    const wanted = plan.duration >= 20 ? 3 : 2;
    if (lost.length || !plotted) { /* said already, or not a running gag */ }
    else if (seen.length < wanted) error("thread-lost", `"${script.thread.thing}" comes back ${seen.length} time${seen.length === 1 ? "" : "s"}; it needs ${wanted}.`, "Bring it back changed: bigger, broken, in the wrong hands.");
    else if (payoffAt >= 0 && !seen.some((beat) => find(beat.beat) >= payoffAt)) error("thread-lost", `"${script.thread.thing}" is dropped before the payoff.`, "Its last appearance is the one that pays.");
  }

  // Taught at, or explained.
  for (const beat of beats) {
    const figures = numberClaims(String(beat.say ?? "")).filter((claim) => (!claim.trivial || /dollar|per ?cent|pound|euro/i.test(claim.text)) && !/^\s*(?:days?|weeks?|months?|years?) ago\b/i.test(beat.say.slice(claim.end)));
    if (figures.length > 3) error("figure-pile", `${figures.length} figures in one line (${figures.map((claim) => claim.text).join(", ")}): nobody can hold them by ear.`, "Keep the two that matter in the voice. Put the rest in the picture or the small print, or give one a beat of its own.", beat.beat);
    const lecture = LECTURE.exec(String(beat.say ?? ""));
    if (lecture) (slot.tone === "plain" ? warn : error)("lecture", `"${lecture[0]}" teaches at the viewer.`, "Let it happen to someone in the scene.", beat.beat);
    const stock = STOCK.exec(`${beat.say ?? ""}`);
    if (stock) error("stock", `"${stock[0]}" is a stock phrase, or explains the joke.`, "Cut it. The line before it is usually enough.", beat.beat);
  }
  if (VAGUE_PERSON.test(String(script?.send?.to ?? "").trim())) error("shape", `"${script.send.to}" is not someone in particular.`, "Name the one friend who gets this: \"the one who never reads the instructions\".");

  // The sums, worked out here, and every figure traced to them or the brief.
  const sums = workSums(script?.sums);
  for (const problem of sums.problems) error("sums", `${problem}.`, "Fix the sum; the figure is worked out from it.");
  const inputs = script?.sums?.inputs ?? [];
  for (const step of sums.steps) {
    if (!step.said.trim()) continue;
    const place = beats.find((beat) => has(whole(beat), step.said));
    if (!place) error("sums", `"${step.said}" (${step.name}) is not in the script.`, "Copy how the script says the figure, exactly, or leave `said` empty for a step on the way.");
    const says = saysFigure(step.said, step.value);
    if (says === false) error("sums", `The script says "${step.said}", but ${step.sum} comes to ${readable(step.value)}.`, `Say the figure the sum gives, rounded for the ear: "about", "nearly" or "more than" a number close to it.`, place?.beat);
    if (says === null) warn("sums", `"${step.said}" is not a figure code can compare with ${readable(step.value)}.`, "Check it by hand, or quote the words that give the figure.", place?.beat);
    const first = beats.findIndex((beat) => has(whole(beat), step.said));
    const printed = beats.slice(0, first + 1).map((beat) => beat.small_print ?? "").join(" ");
    if (first >= 0) for (const name of step.uses) {
      const input = inputs.find((entry) => entry.name === name);
      if (input?.from === "assumption" && !mentionsValue(printed, input)) error("assumption-hidden", `"${step.said}" rests on an assumption (${input.note || input.name}) that is not on screen when it is said.`, `Add it to the "${beats[first].beat}" beat's small print, with its figure (${figureForms(Number(input.value) || 0).split(" , ").filter((form) => !/times/.test(form)).join(" or ")}).`, beats[first].beat);
    }
  }
  const supply = [plan.topic, brief, ...inputs.map((input) => `${figureForms(Number(input.value) || 0)} ${input.note ?? ""}`), ...sums.steps.map((step) => figureForms(step.value))].join("\n");
  // A character may speak, so quotation marks alone are not a testimonial; "one customer said" still is.
  const unquoted = (text) => String(text).replace(/["“”]/g, "");
  const counts = new Set();
  for (const item of checkScript({ narration: unquoted(narration) || "(no words)", brief: supply, format: "story", pace: plan.pace }).errors) {
    if (item.id === "fact-trace" && isClaim(item.span?.text)) { if (!errors.some((entry) => (entry.id === "untraced" && entry.message.startsWith(`"${item.span.text}"`)) || (entry.id === "sums" && entry.message.includes(item.span.text)))) error("untraced", item.message.replace("the brief", "the brief or the sums"), "Put it in `sums.inputs` with where it comes from, or cut it."); }
    else if (item.id === "fact-trace") counts.add(item.span?.text);
    // "Only one place on Earth fits" is geometry; "only one left" is a sales line.
    else if (item.id === "urgency" && plan.kind !== "product") continue;
    else if (KEPT_CHECKS.has(item.id)) error(item.id, item.message, item.fix);
  }
  if (counts.size) warn("story-counts", `Numbers taken to belong to the story: ${[...counts].join(", ")}.`, "If one of them is a fact about the subject, put it in `sums.inputs` so somebody checks it.");
  // In a picture only money and shares are claims: "climbs the ladder three times" is a direction.
  const drawn = beats.map((beat) => `${beat.see ?? ""}. ${beat.small_print ?? ""}`).join(" ");
  for (const item of checkScript({ narration: unquoted(drawn), brief: supply, format: "story" }).errors) if (item.id === "fact-trace" && /[$€£%]|per ?cent|dollars?|pounds?|euros?/i.test(item.span?.text ?? "")) error("untraced", `${item.message.replace("the brief", "the brief or the sums")} (in a picture)`, "Put it in `sums.inputs` with where it comes from, or cut it.");
  const checkBy = inputs.filter((input) => input.from === "known" || input.from === "assumption").map((input) => `${input.note || input.name}: ${input.value}`);
  const claims = (script?.to_check ?? []).map((claim) => String(claim).trim()).filter(Boolean);
  if (checkBy.length || claims.length) warn("check-a-fact", `Look these up before the video goes out: ${[...claims, ...checkBy].join("; ")}.`, "Code cannot tell whether they are so.");

  return { id: slot.id, ok: errors.length === 0, errors, warnings, timing, sums: { ...sums, steps: sums.steps.map(({ name, sum, said: words_, value }) => ({ name, sum, said: words_, value })) } };
}

const round2 = (value) => Math.round(value * 100) / 100;
const readable = (value) => (Math.abs(value) >= 1000 ? Math.round(value).toLocaleString("en-US") : value && Math.abs(value) < 0.1 ? String(Number(value.toPrecision(2))) : String(round2(value)));
// Money, shares, ratios, multiples and large numbers are claims; "eleven cousins" is part of the story.
function isClaim(said) {
  const text = String(said ?? "");
  const [claim] = numberClaims(text);
  return /[$€£%]|per ?cent|dollars?|pounds?|euros?|\bin (?:ten|10|five|5|a hundred|100)\b/i.test(text) || Boolean(claim && (claim.ratio || (claim.unit === "x" && claim.value > 2) || (claim.value >= 1000 && !/^(?:1[5-9]|20)\d\d$/.test(text.trim()))));
}
/** A value in the forms a script may say it: 0.07 is also 7%, 3 is also three times. */
function figureForms(value) {
  const v = Math.abs(value);
  return [v, `${v}%`, `${v} times`, ...(v > 0 && v <= 1 ? [`${round2(v * 100)}%`] : [])].join(" , ");
}
const PARTS = [[/\btwo[- ]thirds?\b/i, 2 / 3], [/\bthree[- ]quarters?\b/i, 0.75], [/\bhalf\b/i, 0.5], [/\b(?:a|one) third\b/i, 1 / 3], [/\b(?:a|one) quarter\b/i, 0.25], [/\b(?:double|doubled)\b/i, 2], [/\b(?:triple|tripled)\b/i, 3]];
/** Whether the words say this figure: true, false, or null when they hold no figure to compare. Other figures in the same words are left to their own sums. */
function saysFigure(said, value) {
  const v = Math.abs(value);
  // "A fifteenth of a second", "one ten-millionth".
  const small = SMALL_PART.exec(said);
  if (small) return Math.abs(v - 1 / (TENS[small[1]?.toLowerCase()] ?? 1) / ORDINALS[small[2].toLowerCase()]) <= v * 0.12;
  // A sum worked in millions gives 78.9 for "seventy-nine million".
  const scale = Object.entries(SCALES).find(([word]) => new RegExp(`\\b${word}\\b`, "i").test(said))?.[1];
  return (scale && v > 0 && v < 1000 ? saysPlainly(said, v * scale) : null) || saysPlainly(said, v);
}
const SCALES = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12, quadrillion: 1e15 };
const TENS = { ten: 10, hundred: 100 };
const ORDINALS = { fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, twelfth: 12, fifteenth: 15, twentieth: 20, thirtieth: 30, fortieth: 40, fiftieth: 50, hundredth: 100, thousandth: 1e3, millionth: 1e6, billionth: 1e9 };
const SMALL_PART = new RegExp(`\\b(?:an?|one) (?:(ten|hundred)[- ])?(${Object.keys(ORDINALS).join("|")})\\b(?= of\\b|$)`, "i");
function saysPlainly(said, v) {
  // "Four and a half million" and "three and a half years" are one figure each.
  const half = /\b([a-z]+|\d+) and a half( thousand| million| billion)?\b/i.exec(said);
  if (half) {
    const [whole_] = numberClaims(`${half[1]} things`);
    const scale = { thousand: 1e3, million: 1e6, billion: 1e9 }[(half[2] ?? "").trim().toLowerCase()] ?? 1;
    if (whole_) return Math.abs(v - (whole_.value + 0.5) * scale) <= v * 0.06;
  }
  const claims = numberClaims(said);
  for (const [pattern, part] of PARTS) if (pattern.test(said) && Math.abs(v - part) <= part * 0.12) return true;
  if (!claims.length) return PARTS.some(([pattern]) => pattern.test(said)) ? false : null;
  return claims.some((claim) => {
    // "More than seven thousand" is so for 7,268, and not for 9,000.
    const near = Math.abs(v - claim.value) <= Math.max(v, claim.value) * 0.12;
    if (near && v >= claim.value && /\b(?:more than|over|just over|at least)\b/i.test(said)) return true;
    if (near && v <= claim.value && /\b(?:nearly|almost|just under|less than|under|not quite)\b/i.test(said)) return true;
    // A round figure within 3% needs no "about": two hundred for 205.71.
    if (Math.abs(v - claim.value) <= v * 0.03 && /^[1-9]0+$/.test(String(claim.value))) return true;
    if (claim.trivial) return Math.abs(v - claim.value) <= 0.5 || (v <= 1 && Math.abs(v * 100 - claim.value) <= 0.5);
    return !checkScript({ narration: `${claim.hedge === "about" ? "about " : ""}${claim.text}`, brief: figureForms(v), format: "story" }).errors.some((item) => item.id === "fact-trace");
  });
}
function mentionsValue(text, input) {
  const v = Math.abs(Number(input.value));
  // "28 million" is 28,000,000, and a "70-tonne jet" 70,000 kg.
  const scaled = [["thousand|tonnes?|k(?:ms?|ilomet(?:re|er)s?)", 1e3], ["million|m", 1e6], ["billion|bn", 1e9], ["trillion", 1e12]].filter(([, size]) => v >= size);
  if (scaled.some(([words, size]) => new RegExp(`(?<![\\d.])${String(round2(v / size)).replace(".", "\\.")}[ -]?(?:${words})\\b`, "i").test(String(text).replace(/,/g, "")))) return true;
  const forms = [v, round2(v * 100)].map(String);
  return forms.some((form) => new RegExp(`(?<![\\d.])${form.replace(".", "\\.")}(?![\\d])`).test(String(text).replace(/,/g, "")));
}

/** Between scripts: what a set, and recent scripts, may not share. history: [{names, gag, first, text?}] newest first. */
export function checkVariationSet({ scripts, plan, history = [] }) {
  const findings = new Map(scripts.map((script) => [script.id, []]));
  const add = (script, ...args) => findings.get(script.id).push(finding("too-alike", ...args));
  const topic = new Set(contentWords(plan.topic));
  const names = (script) => (script.names ?? []).map((name) => String(name).trim().toLowerCase()).filter(Boolean);
  const asWritten = (script, same) => script.names.filter((name) => same.includes(String(name).trim().toLowerCase())).join(", ");
  const body = (script) => (script.beats ?? []).map(whole).join(" ");
  const first = (script) => String((script.beats ?? []).find((beat) => beat.say)?.say ?? "");
  scripts.forEach((script, index) => {
    for (const other of scripts.slice(0, index)) {
      const same = names(script).filter((name) => names(other).includes(name));
      if (same.length) add(script, `It uses ${asWritten(script, same)}, who is in script ${other.id}.`, "Give it its own people.");
      if (stemmed(script.thread?.thing) === stemmed(other.thread?.thing)) add(script, `It runs on "${script.thread?.thing}", like script ${other.id}.`, "Find another thing to come back to.");
      const both = shared(body(script), body(other), topic);
      if (both > ALIKE_LIMIT) add(script, `It shares ${Math.round(both * 100)}% of its words with script ${other.id}: the same scene twice.`, "Move it: another person, another place, another want.");
      if (first(script) && shared(first(script), first(other), topic) > 0.5) add(script, `It opens like script ${other.id}.`, "Open it the way its slot says.");
    }
    for (const past of history.slice(0, 18)) {
      const same = names(script).filter((name) => (past.names ?? []).map((value) => String(value).toLowerCase()).includes(name));
      if (same.length) add(script, `${asWritten(script, same)} was in a recent script ("${past.idea ?? past.first ?? past.topic}").`, "Give it new people.");
      if (past.gag && stemmed(script.thread?.thing) === stemmed(past.gag)) add(script, `A recent script already ran on "${past.gag}".`, "Find another thing to come back to.");
      if (past.first && shared(first(script), past.first) > 0.5) add(script, `It opens like a recent script ("${past.first}").`, "Open it another way.");
    }
  });
  return findings;
}
const stemmed = (value) => contentWords(value).sort().join(" ") || null;

// --- The separate reader.

const LAUGHS = "The beats that made you smile, with the words or the picture that did it. Empty if none did; most scripts are not funny and saying so helps.";
const field = (description) => ({ type: "string", description });
const group = (properties) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });

/** What the reader is asked. Observations first, the verdict last, so the verdict has something under it. */
export function readerSchema() {
  return group({
    scripts: { type: "array", items: group({
      script: field("The script's number."),
      who: field("Who it is about."),
      wants: field("What they want, and what they lose if they do not get it, as you understood it. \"cannot tell\" if you could not."),
      retell: field("What happened, in two sentences, as you would tell a friend. Do not guess at what you did not get."),
      lost_at: { type: "integer", description: "The number of the first beat where you lost the thread: who someone was, why they did it, what a line meant. 0 if you never did." },
      knew_subject_at: { type: "integer", description: "The number of the beat by which you could have said what subject this is about; 0 if you never could." },
      learned: field("What you now know about the subject, in one sentence. \"nothing\" if nothing."),
      guessed_at: { type: "integer", description: "The number of the beat where you first knew how it would end; 0 if you did not see it coming." },
      silent_beat: { type: "integer", description: "The beat whose picture you would understand with the sound off; 0 if none." },
      silent_means: field("What that picture tells you with no words."),
      only_this_topic: field("The detail that could only be about this subject, quoted. \"\" if any subject would fit."),
      laughs: { type: "array", description: LAUGHS, items: group({ beat: { type: "integer" }, words: field("The words or picture.") }) },
      confusing: field("Anything you had to read twice, or that seemed untrue. \"\" if nothing."),
      weakest: group({ beat: { type: "integer" }, why: field("Why it is the weakest.") }),
      send: group({ would: { type: "string", enum: ["yes", "maybe", "no"], description: "Would you send this to someone? Yes only if you can name who. Most people send almost nothing." }, to: field("Who, in particular. \"\" for nobody."), line: field("The line you would repeat to them. \"\" if none.") })
    }) },
    best_first: { type: "array", description: "The scripts' numbers, the one you would most want to watch first.", items: { type: "string" } }
  });
}

/** The order the reader sees them in, dealt by the seed so the letters and the plan's order say nothing. */
export function readerOrder(ids, seed) {
  const random = seededRandom(`${seed}:reader`);
  return ids.map((id) => ({ id, order: random() })).sort((a, b) => a.order - b.order).map(({ id }, index) => ({ id, number: String(index + 1) }));
}

/** The scripts with nothing of the writer's intentions: words, pictures, small print, held seconds. */
export function readerText({ scripts, plan, order }) {
  return [
    `# Read these ${order.length === 1 ? "video script" : `${order.length} video scripts`}`,
    "",
    `Each is a ${plan.duration}-second video about: ${plan.topic}. You did not write them and you do not know who did. Read each one once at the speed you would watch it, the way someone would who was scrolling and did not ask for it. Then answer about what is on the page, not what it might have been trying to do.`,
    "",
    "Be hard to please. A script that is clear, correct and dull is a no. Do not be kind because it is well made.",
    "",
    ...order.flatMap(({ id, number }) => {
      const script = scripts.find((entry) => entry.id === id);
      return [`## Script ${number}: ${script.title}`, "", ...script.beats.flatMap((beat, index) => [
        `${index + 1}. ${beat.say ? `Voice: "${beat.say}"` : "(No voice.)"}`,
        `   Picture: ${beat.see}${beat.small_print ? ` Small print on screen: ${beat.small_print}` : ""}${Number(beat.hold) > 0 ? ` (Held for ${beat.hold} s with no words.)` : ""}`
      ]), ""];
    })
  ].join("\n");
}

/** What the reader saw against what the writer meant. answer: one entry of the reader's scripts. */
export function compareReader({ script, slot, plan = null, answer }) {
  const errors = [];
  const warnings = [];
  if (!answer) return { ok: false, errors: [finding("unread", "The reader did not answer about this script.", "Ask again, with every script in the file.")], warnings, would_send: null };
  const at = (id) => script.beats.findIndex((beat) => beat.beat === id) + 1;
  const payoff = at(script.payoff.beat);
  const guessed = Number(answer.guessed_at) || 0;
  if (Number(answer.lost_at) > 0) errors.push(finding("reader-lost", `The reader lost the thread at beat ${answer.lost_at}${String(answer.confusing ?? "").trim() ? `: ${answer.confusing}` : "."}`, "Say in the voice what you left for them to work out. Cut whatever needs explaining."));
  const plotted = !SCRIPT_SKELETONS[slot.shape]?.factual;
  const knew = Number(answer.knew_subject_at);
  if (answer.knew_subject_at != null && (knew === 0 || knew > 2)) errors.push(finding("reader-what-is-this", knew ? `The reader did not know what it was about until beat ${knew}.` : "The reader never knew what it was about.", "Name the subject in the first two lines. Hold back what happens, not what it is."));
  if (plotted && /cannot tell|can'?t tell|unclear|no idea/i.test(answer.wants)) errors.push(finding("reader-no-stake", `The reader could not tell what ${script.lead.name} wants.`, `You meant: ${script.lead.wants}. Show it sooner and plainer.`));
  if (plotted && guessed > 0 && guessed < payoff - 1) errors.push(finding("reader-saw-it-coming", `The reader knew the ending at beat ${guessed}; it lands at beat ${payoff}.`, "Hold back the line that told them, or make the ending go one step further than they expect."));
  if (!Number(answer.silent_beat)) errors.push(finding("reader-no-picture", "No picture worked for the reader with the sound off.", `You meant "${script.silent.reads_as}" to be clear from the "${script.silent.beat}" picture.`));
  if (!String(answer.only_this_topic ?? "").trim()) errors.push(finding("reader-any-topic", "The reader found nothing that could only be about this subject.", `"${script.only_here.detail}" did not register. Make the story turn on it.`));
  if (slot.tone === "funny" && !(answer.laughs ?? []).length) errors.push(finding("reader-not-funny", "The reader did not smile once.", "Go back to what the lead wants and make them take it more seriously. Do not add jokes."));
  if (/^\s*nothing\b/i.test(answer.learned ?? "")) (ASKS_WHY.test(plan?.topic ?? "") ? errors : warnings).push(finding("reader-learned-nothing", "The reader learned nothing about the subject.", "The reason things went as they did has to be the subject, and somebody has to say it once, plainly, where it lands."));
  if (String(answer.confusing ?? "").trim() && !Number(answer.lost_at)) warnings.push(finding("reader-confused", `Confusing or doubtful: ${answer.confusing}`, "Fix it or be able to defend it."));
  if (answer.weakest?.why) warnings.push(finding("reader-weakest", `Weakest is beat ${answer.weakest.beat}: ${answer.weakest.why}`, "Cut it first and see whether anything is missing."));
  if (answer.send?.would === "no") errors.push(finding("reader-would-not-send", "The reader would not send it to anyone.", `You meant it for ${script.send.to}. Write it for that person.`));
  // Someone who would send it has settled the question. What bothered them on the way is worth knowing, not worth losing the script for.
  // Unless it was the opening that lost them: they were asked to read on, and a viewer would not have been.
  const lostEarly = Number(answer.lost_at) > 0 && Number(answer.lost_at) <= 2;
  if (answer.send?.would === "yes" && String(answer.send.to ?? "").trim() && !lostEarly) return { ok: true, errors: [], warnings: [...errors.map((item) => ({ ...item, kept: true })), ...warnings], would_send: "yes" };
  return { ok: errors.length === 0, errors, warnings, would_send: answer.send?.would ?? null };
}
