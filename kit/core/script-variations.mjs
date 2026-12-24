// Script variations: several whole scripts for one topic that differ in kind,
// not in wording, planned before a word is written.
//
//   planVariations({topic, duration, tone?, count?, seed?, history?, …})
//     → {slots: [{id, shape, tone, device, hook, ending, lead, places}], spares, avoid, budget, kind}
//   variationBriefLines(plan, slot)  → one slot as prompt lines
//   variationRuleLines(plan)         → the writing rules every variation keeps
//   variationSchema()                → what a written variation holds
//   scriptVariationsReference()      → the skills' references/script-variations.md
//
// It sits on the script formats (script-formats.mjs): a slot's shape is one of
// that file's skeletons (story-shapes.mjs holds the ones that happen to
// someone), the word budget is wordBudget(), and the angle pass is the same
// idea taken from one opening to three whole scripts. Variety is dealt, not
// hoped for: the slots of a set do not share a shape, a lead, an opening or an
// ending while there are others left, and what recent scripts used is dealt
// last. The same seed always deals the same hand. More is dealt than is
// written, so the writer chooses.
//
// The craft rules are practitioner heuristics, like the skeletons, kept or
// dropped after blind readings of the scripts they gave: a judgement, not
// audience data. The checks that hold a script to them are in
// src/script_variation_check.js.
//
// Pure ESM; imports only kit/core siblings.

import { PACES, SCRIPT_SKELETONS, SHORT_VIDEO_SECONDS, wordBudget } from './script-formats.mjs';
import { ASKS_WHY, FACTUAL_SHAPE_IDS, LEADS, STORY_SHAPES, STORY_SHAPE_IDS, TOPIC_KINDS, seededRandom, topicKind } from './story-shapes.mjs';

export const VARIATIONS_PLAN_VERSION = 'launchclip.script-variations-plan.v1';
export const VARIATIONS_VERSION = 'launchclip.script-variations.v1';
export const DEFAULT_VARIATIONS = 3;
export const MAX_VARIATIONS = 5;
// Slots dealt beyond the count. The writer pitches every one and writes the best: an idea that has to be written because it
// was dealt is how a set gets its worst script. What is left over replaces a script that is dropped.
export const SPARE_VARIATIONS = 3;
export const VARIATIONS_SECONDS = 35;
// A script for someone leaves room for what is only seen: narration covers about this much of it.
export const SPOKEN_SHARE = 0.86;
// Who it happens to and what they could lose are on screen or said before this.
export const STAKE_SECONDS = 5;

export const TONES = Object.freeze({
  funny: Object.freeze({ id: 'funny', rule: 'Funny. The laugh comes from what someone wants and how seriously they take it, never from a wisecrack added on top. Every sentence would still be true if nobody laughed.' }),
  warm: Object.freeze({ id: 'warm', rule: 'Warm. Someone is trying for another person, and one small act shows it. Never name the feeling, and stop one line before it turns sweet.' }),
  tense: Object.freeze({ id: 'tense', rule: 'Tense. The viewer knows what will be lost and can see it coming before the person does. Short lines near the end, one held silence, no exaggeration.' }),
  wonder: Object.freeze({ id: 'wonder', rule: 'Wonder. An ordinary thing turns out to be stranger than anyone in it realises. Let scale do it: very near, very large, very long. No "mind-blowing".' }),
  plain: Object.freeze({ id: 'plain', rule: 'Plain and kind. Say what is so and what to do next, as a steady friend would. No joke, no cliffhanger, no urgency.' })
});
// The same tones for a script with nobody in trouble in it: the feeling comes from the fact.
const FACT_TONES = Object.freeze({
  funny: 'Funny. The laugh comes from taking a true fact completely literally, in a calm voice, and following it to the end. No wisecracks: every sentence would still be true if nobody laughed.',
  tense: 'Tense. It is happening now, to somebody, and there is not much time. Short lines near the end, one held silence, no exaggeration.',
  warm: TONES.warm.rule.replace('Someone is trying for another person, and one small act shows it.', 'It matters to somebody we can see, and one small act shows it.')
});
export const TONE_IDS = Object.freeze(Object.keys(TONES));

// Comic engines: what makes a funny script funny. A funny slot is dealt one, and it runs through the whole script.
export const COMIC_DEVICES = Object.freeze({
  'straight-face': Object.freeze({ id: 'straight-face', rule: 'The narrator reports something ridiculous as ordinary news and never notices. The picture is the ridiculous part; the voice is calm and exact.', fails: 'the narrator winks, exaggerates or says it is funny' }),
  'total-commitment': Object.freeze({ id: 'total-commitment', rule: 'Someone does a slightly wrong thing with complete dedication: kit, ritual, a name for it. Each time we see them they are further in.', fails: 'they are stupid. They are not: they are sure' }),
  'petty-rivalry': Object.freeze({ id: 'petty-rivalry', rule: 'Two people keep score over something far too small. The scoreboard is a real object in the scene and it changes hands.', fails: 'they insult each other. They stay polite, which is worse' }),
  'confident-expert': Object.freeze({ id: 'confident-expert', rule: 'The person explaining is wrong, and the thing they are explaining quietly proves it behind them. They never turn round until the end.', fails: 'the viewer cannot see the proof in the picture without being told' }),
  'wrong-size': Object.freeze({ id: 'wrong-size', rule: 'A tiny problem gets an enormous ceremony, or an enormous one gets a shrug and a sticky note. Hold that wrong size with total consistency.', fails: 'everything is big. One thing is the wrong size and all the rest is normal' }),
  'one-too-many': Object.freeze({ id: 'one-too-many', rule: 'Two reasonable things, then a third that follows from them and should not. Do it once in words and once more, bigger, in the picture alone.', fails: 'the third thing is random. It must follow' }),
  'polite-disaster': Object.freeze({ id: 'polite-disaster', rule: 'It goes badly wrong and everyone keeps their manners. The gap between what is happening and what is said is the joke, and the gap widens.', fails: 'somebody shouts. Nobody may shout' })
});
export const DEVICE_IDS = Object.freeze(Object.keys(COMIC_DEVICES));

// How a script opens. The kind only; the words come from the topic.
export const OPENINGS = Object.freeze({
  'result-first': 'The odd result first, with the reason held back. The viewer can see what happened and not how.',
  'mid-disaster': 'Already going wrong. We arrive in the second it slips, with no run-up.',
  'said-aloud': 'Somebody says one thing out loud to somebody else, and it is the wrong thing to say.',
  'strange-picture': 'A picture nobody can place, and a line that says something simple and true about it.',
  'small-confession': 'The narrator or the lead owns up to something small and specific.',
  'claim-to-beat': 'A flat claim somebody in the scene is ready to bet on. The bet has a price.',
  'wrong-reaction': 'Everybody reacts to something in the wrong way: too calm, too proud, too pleased.'
});
export const OPENING_IDS = Object.freeze(Object.keys(OPENINGS));

// How a script ends.
export const ENDINGS = Object.freeze({
  'gag-comes-home': 'The thing that ran through it returns for the last time, changed by what happened.',
  'silent-look': 'No words over the last picture. A look, a hand or an object finishes it.',
  'tables-turn': 'The one who was winning is now where the other one started.',
  'price-paid': 'Someone pays up: a bet, a favour, a promise, in a way that fits them.',
  'last-word': 'Whoever was most sure of it gets the last word, and is still wrong about one thing.',
  'back-to-the-start': 'The first picture again, one thing different. The last line runs into the first, so it loops. End on a whole sentence that makes sense to someone who never sees the start again.',
  'does-it-again': 'They have learned the lesson and immediately do the next thing wrong.'
});
export const ENDING_IDS = Object.freeze(Object.keys(ENDINGS));

// Places to start from, so the default kitchen and the default desk are not dealt every time.
export const PLACES = Object.freeze([
  'the back seat on a long drive', 'a queue that is not moving', 'a school gate at five to nine', 'a laundromat at night', 'a wedding, at the bad table', 'a hardware shop aisle', 'the side of a football pitch in the rain', 'a hospital car park', 'a shared office fridge', 'a caravan', 'a hairdresser\'s chair', 'an airport floor', 'a grandparent\'s hallway', 'the last bus', 'a garage with no room for a car', 'a shop ten minutes before closing', 'a stairwell between two neighbours', 'a birthday party that is going badly', 'a boat ramp', 'a waiting room', 'a balcony in a heatwave', 'a night shift', 'a removal van', 'a community hall kitchen', 'a farm gate', 'a gym at the start of January', 'a corner table for one', 'a lift that has stopped', 'a market stall', 'a roof'
]);

// What a writer reaches for first. Used only when the topic owns it.
export const WORN_OUT = Object.freeze({
  names: Object.freeze(['Sam', 'Mia', 'Dave', 'Bob', 'Alice', 'Karen', 'Kevin', 'John', 'Jane', 'Sarah', 'Emma', 'Steve', 'Gary', 'Brenda', 'Maya', 'Priya', 'Alex', 'Tom']),
  props: Object.freeze(['a jet ski', 'a piggy bank', 'instant noodles', 'avocado toast', 'a cat on a keyboard', 'a whiteboard', 'a light bulb', 'a rocket', 'a magnifying glass', 'a wizard', 'a superhero cape'])
});

const TONE_DEALS = Object.freeze({
  // One funny, then two others: a set the person can feel the range of.
  general: Object.freeze([['funny'], ['tense', 'wonder', 'warm'], ['warm', 'wonder', 'tense'], ['funny'], ['tense', 'funny', 'warm'], ['warm', 'wonder', 'tense']]),
  product: Object.freeze([['plain'], ['funny'], ['tense', 'warm'], ['wonder', 'warm'], ['funny'], ['warm', 'tense']]),
  sensitive: Object.freeze([['warm'], ['plain'], ['warm'], ['plain'], ['warm']])
});
// The shapes a sensitive topic may take when more than one script is wanted.
const SENSITIVE_SHAPES = Object.freeze(['walk-with', 'still-remembered', 'observation']);
const TONES_FOR = Object.freeze({ general: TONE_IDS, product: TONE_IDS, sensitive: Object.freeze(['warm', 'plain']) });
const QUIET_OPENINGS = Object.freeze(['small-confession', 'strange-picture', 'said-aloud']);
const QUIET_ENDINGS = Object.freeze(['silent-look', 'back-to-the-start']);
const PAIR_ENDINGS = Object.freeze(['tables-turn']);

const letters = 'abcdefghij';

/**
 * Deal the set. options: {topic, duration (s), aspect, pace, tone (one of
 * TONES, or auto), count, seed, kind (general|product|sensitive), product
 * (true when the video sells one), history: [{shape, device, opening, ending,
 * lead, place, names, gag, first}] newest first}.
 */
export function planVariations(options = {}) {
  const topic = String(options.topic ?? '').trim();
  if (!topic) throw new Error('script variations need a topic: launchclip script variations "<topic>"');
  const count = options.count == null ? DEFAULT_VARIATIONS : Number(options.count);
  if (!Number.isInteger(count) || count < 1 || count > MAX_VARIATIONS) throw new Error(`--count must be a whole number from 1 to ${MAX_VARIATIONS}; got ${options.count}`);
  const duration = options.duration == null ? VARIATIONS_SECONDS : Number(options.duration);
  if (!(duration >= 10 && duration <= SHORT_VIDEO_SECONDS)) throw new Error(`script variations are for videos of 10 to ${SHORT_VIDEO_SECONDS} seconds; got ${options.duration}`);
  const pace = options.pace ?? 'standard';
  if (!PACES[pace]) throw new Error(`--pace must be one of ${Object.keys(PACES).join(', ')}; got ${options.pace}`);
  const kind = topicKind(topic, { kind: options.kind ?? null, product: Boolean(options.product) });
  const tone = options.tone == null || options.tone === 'auto' ? null : String(options.tone).toLowerCase();
  if (tone && !TONES[tone]) throw new Error(`--tone must be auto or one of ${TONE_IDS.join(', ')}; got ${options.tone}`);
  if (tone && !TONES_FOR[kind.kind].includes(tone)) throw new Error(`--tone ${tone} does not suit this topic: ${kind.why}, so it is written ${TONES_FOR[kind.kind].join(' or ')}. If that reading is wrong, pass --topic-kind general.`);
  const history = Array.isArray(options.history) ? options.history : [];
  // A fresh seed for each run of a topic: the number of scripts already written moves it on, so asking twice gives two sets.
  const seed = String(options.seed ?? `${topic.toLowerCase()}#${history.length}`);
  const random = seededRandom(seed);

  const deal = dealer(random, history);
  // There are few ways to tell a hard thing kindly: a repeat is no choice.
  const total = kind.kind === 'sensitive' ? Math.max(count, SENSITIVE_SHAPES.length) : count + SPARE_VARIATIONS;
  const slots = [];
  for (let index = 0; index < total; index += 1) {
    const offered = tone ? [tone] : TONE_DEALS[kind.kind][index % TONE_DEALS[kind.kind].length];
    // A tone the set does not have yet comes before one it has, so the shape is chosen to carry it.
    const unused = offered.filter((id) => !slots.some((slot) => slot.tone === id));
    const wanted = unused.length ? unused : offered;
    const shapes = shapesFor(kind.kind, wanted, { index, left: total - index - 1, asksWhy: ASKS_WHY.test(topic) });
    const shapeId = deal('shape', shapes);
    const shape = SCRIPT_SKELETONS[shapeId];
    const tones = wanted.filter((id) => (shape.tones ?? TONE_IDS).includes(id));
    const slotTone = deal('tone', tones.length ? tones : wanted);
    const quiet = kind.kind === 'sensitive';
    const lead = deal('lead', shape.leads ?? ['person']);
    // A fact told well opens and ends as its shape says. A dealt opening, a comic engine and a place on top of that is
    // four ideas in one short video, and readers lost the thread.
    if (shape.factual) {
      slots.push({ id: letters[index], shape: shapeId, tone: slotTone, device: null, opening: null, ending: null, lead, places: [] });
      continue;
    }
    const endings = (quiet ? QUIET_ENDINGS : ENDING_IDS).filter((id) => !PAIR_ENDINGS.includes(id) || ['pair', 'sceptic', 'old-hand'].includes(lead)).filter((id) => !(id === 'does-it-again' && slotTone !== 'funny'));
    slots.push({
      id: letters[index],
      shape: shapeId,
      tone: slotTone,
      device: slotTone === 'funny' ? deal('device', DEVICE_IDS.filter((id) => id !== 'petty-rivalry' || lead === 'pair')) : null,
      opening: deal('opening', quiet ? QUIET_OPENINGS : OPENING_IDS),
      ending: deal('ending', endings),
      lead,
      places: quiet ? [] : [deal('place', PLACES), deal('place', PLACES)]
    });
  }
  // The ceiling is the clock with nothing held: every held second takes its share of the words away.
  const { wpm } = wordBudget(duration, 'explainer', pace);
  // The clock less a breath between six lines.
  const ceiling = Math.max(14, Math.floor((duration - 1.25) * wpm / 60));
  const words = { target: Math.max(12, Math.round(ceiling * SPOKEN_SHARE)), ceiling, wpm };
  return {
    schema: VARIATIONS_PLAN_VERSION,
    topic,
    kind: kind.kind,
    kind_why: kind.why,
    tone: tone ?? 'auto',
    seed,
    duration,
    aspect: options.aspect ?? '9:16',
    pace,
    words,
    slots: slots.slice(0, count),
    spares: slots.slice(count),
    avoid: avoidFrom(history)
  };
}

function shapesFor(kind, tones, { index, left, asksWhy }) {
  if (kind === 'sensitive') return SENSITIVE_SHAPES;
  // One script in a product's set starts from the grudge the viewer already has, and shows the product settling it.
  if (kind === 'product' && index === 0) return ['getting-away'];
  // Whoever asks how or why came to find out: the fact leads, in a different shape each time, and the strangest one is told straight in every set.
  // The last two pitched are stories. Most lose to a good fact, but when people bring the subject on themselves one beats them all.
  if (kind === 'general' && asksWhy && left === 1 && index > 0 && STORY_SHAPES['own-doing'].tones.some((tone) => tones.includes(tone))) return ['own-doing'];
  if (kind === 'general' && asksWhy && !(left < 2 && index > 0)) return index === 0 ? ['said-straight'] : FACTUAL_SHAPE_IDS.filter((id) => STORY_SHAPES[id].tones.some((tone) => tones.includes(tone)));
  const fits = STORY_SHAPE_IDS.filter((id) => !STORY_SHAPES[id].factual && STORY_SHAPES[id].suits.includes(kind === 'general' && asksWhy ? 'how-why' : kind) && STORY_SHAPES[id].tones.some((tone) => tones.includes(tone)) && !SENSITIVE_SHAPES.includes(id));
  return fits.length ? fits : STORY_SHAPE_IDS.filter((id) => STORY_SHAPES[id].suits.includes(kind));
}

// Deals the option used least in this set, then least and longest ago in the history, then by the seed.
function dealer(random, history) {
  const set = new Map();
  const age = new Map();
  history.slice(0, 24).forEach((entry, index) => {
    for (const field of ['shape', 'device', 'opening', 'ending', 'lead', 'place']) {
      const value = entry?.[field];
      if (value) age.set(`${field}:${value}`, (age.get(`${field}:${value}`) ?? 0) + 1 / (1 + index / 3));
    }
  });
  return (field, options) => {
    const scored = options.map((id) => ({ id, used: set.get(`${field}:${id}`) ?? 0, past: age.get(`${field}:${id}`) ?? 0, order: random() }));
    scored.sort((a, b) => a.used - b.used || a.past - b.past || a.order - b.order);
    const chosen = scored[0].id;
    set.set(`${field}:${chosen}`, (set.get(`${field}:${chosen}`) ?? 0) + 1);
    return chosen;
  };
}

/** What recent scripts used, for the writer to leave alone: {names, things, first_lines, places}. */
function avoidFrom(history) {
  const recent = history.slice(0, 18);
  const unique = (values) => [...new Set(values.flat().map((value) => String(value ?? '').trim()).filter(Boolean))];
  return { names: unique(recent.map((entry) => entry.names ?? [])), things: unique(recent.map((entry) => entry.gag ?? [])), first_lines: unique(recent.map((entry) => entry.first ?? [])).slice(0, 9) };
}

/** One dealt slot as prompt lines. */
export function variationBriefLines(plan, slot) {
  const shape = SCRIPT_SKELETONS[slot.shape];
  return [
    `### Script ${slot.id}: ${shape.name}`,
    '',
    `- Tone: ${shape.factual ? FACT_TONES[slot.tone] ?? TONES[slot.tone].rule : TONES[slot.tone].rule}`,
    ...(slot.device ? [`- What makes it funny (${slot.device}): ${COMIC_DEVICES[slot.device].rule} It fails when ${COMIC_DEVICES[slot.device].fails}.`] : []),
    ...(shape.factual ? [`- In the pictures we follow: ${LEADS[slot.lead]}.`] : [`- It happens to: ${LEADS[slot.lead]}.`]),
    ...(shape.factual ? [`- First line: ${shape.hook}`] : []),
    ...(slot.opening ? [`- Opens (${slot.opening}): ${OPENINGS[slot.opening]}`] : []),
    ...(slot.ending ? [`- Ends (${slot.ending}): ${ENDINGS[slot.ending]}`] : []),
    ...(slot.places.length ? [`- Somewhere to start from: ${slot.places.join(', or ')}. Use a better place if the topic owns one.`] : []),
    '- Beats, in order:',
    ...shape.beats.map((entry) => `  - \`${entry.id}\` ${entry.label} (about ${Math.max(1, Math.round(plan.duration * entry.share))} s): ${entry.rule}`),
    ''
  ];
}

const asksWhy = (plan) => plan.kind === 'general' && ASKS_WHY.test(plan.topic);
// Somebody who asks this wants words or an act they can use.
const ADVICE = /\b(?:how (?:to|do (?:i|you|we))|what (?:to|should|do (?:i|you))|ways to|tips)\b/i;
const isFactual = (slot) => Boolean(STORY_SHAPES[slot.shape]?.factual);

/** The rules the scripts of these slots keep: a fact told well, a story, and what holds for both. */
export function variationRuleLines(plan, slots = plan.slots) {
  const { names, things, first_lines: firstLines } = plan.avoid ?? {};
  const facts = slots.some(isFactual);
  const stories = slots.some((slot) => !isFactual(slot));
  const only = (label, text) => (facts && stories ? `(${label}) ${text}` : text);
  const named = (kept) => `Script${kept.length === 1 && kept[0].id.length === 1 ? '' : 's'} ${kept.map((slot) => slot.id).join(', ')}`;
  const fact = (text) => (facts ? [only(named(slots.filter(isFactual)), text)] : []);
  const story = (text) => (stories ? [only(named(slots.filter((slot) => !isFactual(slot))), text)] : []);
  return [
    `Clock: ${plan.duration} s at ${plan.words.wpm} words a minute. That is ${plan.words.ceiling} words with nothing held (the short breath between lines is already taken off), and ${round1(plan.words.wpm / 60)} fewer for every second in \`hold\` (a picture with no words). The check lets a script run a second or so over. The beats' seconds are a guide to weight, not room to fill.`,
    'Start from the truth. `truth.fact` is the most surprising true thing the script has, in 20 words or fewer; somebody says it in plain words (`truth.said`). Disgusting, enormous or absurd, and said flat, beats any plot you can invent. If you could swap the subject for another and keep the script, start again.',
    'The first line does one job: one thing, one odd fact about it, in words that need no working out. A bet, a relationship, an occasion and a lesson in the same line is four jobs, and the viewer has gone. By the end of the second line a stranger can say what the video is about.',
    ...fact('Explain it properly. Somebody who watched once could explain it to a child at dinner, and get it right. Every line is the next step, one idea and one picture to a line, in full sentences that follow from each other. If a line could be left out and the rest still made sense, leave it out. Nothing stops it once it is moving: no aside, however good (where the word comes from, what to look for on your statement), and no worked example that starts again from the beginning.'),
    ...fact('No plot. The person or thing we follow lives through it in the pictures and gets a line of the voice at most: the groom who hiccups, the boy in the pool who has not moved. Nobody has a bet, a rival or a secret. When it feels clever and crowded, cut the cleverest part.'),
    ...fact('Every picture takes its line literally and goes one step further. The parts of the thing become things with a job, big enough to follow: vocal cords are saloon doors, sunscreen is a field of tiny fielders, yeast cells swallow sugar cubes. Keep to one such idea for the whole script and let it develop.'),
    ...fact('Each script in the set explains the subject through a different fact and a different picture idea. List the strangest true facts first (`inventory`) and give each script its own.'),
    ...story(`Someone, now: by ${STAKE_SECONDS} s (the first ${Math.round(STAKE_SECONDS * plan.words.wpm / 60)} or so words, or the first picture) we have seen or heard who this happens to, what they want and what they lose without it. \`lead.name\` is what that line or picture calls them, in the same words. Quote the words that do it in \`stake.quote\`; the voice should get there too, not only the picture. "Everyone wants to save money" is not someone.`),
    ...story('The subject does it to them. What goes wrong goes wrong by the subject\'s own rule, a little worse each time, and one line says that rule so plainly that a child could use it ("every hour you skip, you owe"). If the trouble would be the same without the subject, it is the wrong story.'),
    ...story('One thing happens. The script is the one-line idea told properly, and nothing else: one place or two, two named people at most, no second plot, no detail that needs its own explanation. If you could take the person out and keep the script, it is a lecture: start again.'),
    ...story('In order. Tell it from where it starts. One jump in time at most, and the line that jumps says so ("six weeks ago"). Never open on the end, go back, and then skip about.'),
    ...story('Hold the payoff back. Put the words that would give it away in `payoff.keep_back`, and use none of them earlier, in a line, a picture or the title. The opening may show the odd result; it may not explain it.'),
    ...story('One thread, not three. One thing (`thread.thing`) returns at least three times and is different each time: bigger, in the wrong hands, broken, wearing something. That is the running gag, or the thing that tightens. Call it by exactly the same word in the line or the picture of every beat it is in ("mower" is not "lawnmower"). Never the subject itself, which every script in the set has.'),
    'Eyes shut, it still works. The voice alone carries it. A viewer who missed a picture loses a laugh, never the thread. Read only the `say` lines in order to somebody; if they ask "wait, who?" or "why?", fix the line.',
    'Every beat changes something: how close we are, how big it has got, who is ahead, what we believe, what is broken. `change` says it as "from … to …".',
    'One line people repeat. Somewhere there is a line somebody would say at work tomorrow, word for word: the absurd truth in its plainest form, or a small thing everybody does and nobody admits. Give it a beat of its own, near the end, and nothing after it that dilutes it.',
    ...(ADVICE.test(plan.topic) ? ['They came for something to do or say. Give it to them ready to use tonight: the exact words, or the one act, in a line of its own, filled in with a real person\'s details and never with a blank. Then show it landing. If they have to work the advice out from the story, it is not there.'] : []),
    'Give the way out as much room as the trouble. A fix, what it did and how it ended crammed into the last line is three lines, and the ending is lost. When there is no room, cut the trouble shorter.',
    'One new thing to a line: a new person, a jump in time or a rule. Two of those in one line and the viewer is lost.',
    'Two figures to a line at most. A line with a rule, a first amount and a last amount in it is three lines. Keep the one that makes them gasp and let the picture or the small print carry the rest.',
    'We always know who is talking. A quoted line names its speaker in the same sentence, and the narrator never answers somebody in the scene.',
    'One detail only this topic has: a real, checkable, slightly surprising one that the script turns on (`only_here`). Not a number anyone could swap.',
    'Pictures, not slides. Each `see` is one moment that fills the frame, told so fully that an artist could draw it without asking: who or what, doing what, where, how close, what moves and on which word. No chart, icon, split list, title card or person talking to camera as the picture. A figure sits on something real: a tag, a receipt, a till.',
    'Drawable. Every picture will be drawn or built, not filmed: one place, one or two people at most, one main object, one clear action you could mime. A crowd, a subtle facial expression or a long camera move will not survive.',
    'The picture adds. The line says what happened; the picture shows the part that makes it funny, sad or strange. At least one beat (`silent`) carries its joke or its feeling with the sound off.',
    'Say it the way one person tells it to a friend at a table, start to finish. Contractions, names, verbs; mostly whole sentences of 8 to 16 words that join up, with a very short one where it lands. A line somebody in the scene says is said to somebody ("So he told her"). No "imagine", "did you know", "here\'s the thing", "plot twist", "spoiler".',
    'Never explain the joke, name the feeling or state the moral.',
    'Kind to people. The joke is on the plan, the pride or the situation: never on someone\'s body, money, accent, age, illness or job. No real person, and no brand the brief does not give.',
    'Sums are done in code, not in your head. Put every input in `sums.inputs` with where it comes from: `brief` (the brief says it), `story` (you made it up for the script, like an age or $100 a month), `assumption` (a real-world figure you had to assume, like a rate or a price) or `known` (textbook fact, checkable). Put each result in `sums.steps` as an expression, and copy the words that say that one figure into `said`, only when they hold a number ("a bucket" does not). Round for the ear ("about seven thousand" for 7,268, "nearly five hundred" for 483). An assumption is written in full in the `small_print` of the first beat that uses a figure built on it. Plain counts that only belong to the scene (eleven cousins, ten to four) need no entry.',
    'Everything said about how the subject works is true, and so is a tale that is told as true. The subject behaves exactly as it does in life. An invented person inside a real event is allowed only when the small print says they are invented. Look facts up when you can, and list in `to_check` every such claim, so a person can. If you are not sure it is so, choose another.',
    'Invent no study, survey, customer, quote, price or statistic. A made-up person is a character, never a customer or a witness.',
    '`send` names one particular person who gets sent this ("the friend who will not read instructions") and why. If nobody comes to mind, the script is not finished.',
    ...(plan.kind === 'product' ? ['This is about a product. It does only what the brief says, on screen, for a reason someone in the scene has. The lead is a character trying it, never "a customer". The joke is on the problem. A price or a limit the brief gives goes in the `small_print` where the product is first used; say it aloud when it would change someone\'s mind.'] : []),
    ...(plan.kind === 'sensitive' ? ['Handle with care: someone watching may be living this today. No joke, no twist at anyone\'s expense, no fear, no promise you cannot keep. Point to real help only when the brief names it, or say "a doctor", "a helpline", without inventing one.'] : []),
    ...story(`Not these names, which every writer reaches for: ${WORN_OUT.names.join(', ')}. Nor these props, unless the topic owns one: ${WORN_OUT.props.join(', ')}.`),
    ...(names?.length ? [`Used in recent scripts, so not again: ${names.join(', ')}.`] : []),
    ...(things?.length ? [`Things recent scripts ran on: ${things.join('; ')}. Find another.`] : []),
    ...(firstLines?.length ? [`Recent first lines. Do not open like any of them: ${firstLines.map((line) => `"${line}"`).join(' ')}`] : []),
    'The scripts in a set share the topic and nothing else: not a name, a place, an object, an opening or an ending.'
  ];
}

const round1 = (value) => Math.round(value * 10) / 10;
const text = (description) => ({ type: 'string', description });
const list = (description, items) => ({ type: 'array', description, items });
const object = (properties, description) => ({ type: 'object', ...(description ? { description } : {}), additionalProperties: false, required: Object.keys(properties), properties });

/** What a written set holds. Every field is required, so a model with strict output can be asked for it. */
export function variationSchema() {
  return object({
    crowded: text('How everyone already tells this topic, in one sentence. None of the scripts is this.'),
    inventory: list('Eight to twelve concrete things only this topic has: objects, moments, rules, odd facts.', { type: 'string' }),
    scripts: list('One entry for each script asked for, in order.', object({
      id: text('The script\'s letter in the plan.'),
      idea: text('The whole thing in one line, as you would pitch it to a friend: who, what they want, what goes wrong. 25 words or fewer. It does not give the payoff away.'),
      title: text('A title of 60 characters or fewer that does not give the payoff away.'),
      lead: object({
        name: text('Who or what we follow, as the script calls it: a name, "the kettle", "her dad"; "I" when they tell it themselves, "you" for the viewer.'),
        wants: text('What they want in this video, in plain words.'),
        loses: text('What they lose if they do not get it. "" when the script explains a fact and nobody has anything riding on it.')
      }),
      names: list('Every invented person\'s name in the script.', { type: 'string' }),
      stake: object({ quote: text(`Words copied exactly from a line or picture in the first ${STAKE_SECONDS} seconds that show what they want or could lose. "" when nobody has anything riding on it.`) }),
      beats: list('The beats in the plan\'s order.', object({
        beat: text('The beat id from the plan.'),
        say: text('The spoken words. "" for a beat with none.'),
        see: text('The picture, told so an artist could draw it: who or what, doing what, where, how close, what moves and on which word.'),
        change: text('What is different after this beat: "from … to …".'),
        hold: { type: 'number', description: 'Seconds of picture with no words, after the line. 0 for none.' },
        small_print: text('Small text on screen: an assumption, a price, a limit. "" for none.')
      })),
      truth: object({
        fact: text('The single most surprising true thing about the subject, in 20 words or fewer. For a product or a hard moment: the one useful thing.'),
        said: text('Where the script says it out loud, copied exactly from a spoken line.')
      }),
      thread: object({
        thing: text('One or two words: the thing or picture idea that keeps coming back, named as the script names it.'),
        how: text('What the running gag, the picture idea or the tension is.'),
        beats: list('The beat ids it appears in, in order. It is different each time.', { type: 'string' })
      }),
      payoff: object({
        beat: text('The beat id where it lands.'),
        line: text('The words or the picture that land it, copied exactly from that beat.'),
        keep_back: list('Words that would give it away if they came earlier. Empty when the script explains a fact and comes back to it.', { type: 'string' })
      }),
      silent: object({ beat: text('The beat id whose picture works with the sound off.'), reads_as: text('What someone understands from it with no words.') }),
      only_here: object({ detail: text('Words copied exactly from a line or picture: the detail only this topic has.'), beat: text('Its beat id.') }),
      to_check: list('Every claim about the real world a careful person would look up before this goes out: what happened, what causes what, what is typical. Empty only when nothing in it is a fact.', { type: 'string' }),
      send: object({ to: text('One particular person this gets sent to.'), because: text('Why you would send it to them.') }),
      sums: object({
        inputs: list('Every figure the script starts from.', object({ name: text('A short name to use in the sums, letters and _ only.'), value: { type: 'number' }, from: { type: 'string', enum: ['brief', 'story', 'assumption', 'known'] }, note: text('What it is, in words.') })),
        steps: list('Every figure worked out from them, in order.', object({ name: text('A short name; later steps may use it.'), sum: text('The arithmetic, with + - * / ^ ( ) and round, floor, ceil, sqrt, min, max, ln: "monthly * ((1 + rate / 12) ^ months - 1) / (rate / 12)".'), said: text('The words that say this one figure, copied exactly from a line or picture. "" for a step on the way.') }))
      })
    }))
  });
}

/** The writer's whole brief: the plan's slots, the rules and how to hand it in. */
export function variationWriterText(plan, { slots = plan.slots, spares = [], extra = [] } = {}) {
  return [
    `# Write ${slots.length === 1 ? 'one script' : `${slots.length} scripts`} for: ${plan.topic}`,
    '',
    `Each is a whole ${plan.duration}-second ${plan.aspect} video. They differ in kind, not in wording: how each is built, what it leads with, who is in it and how it feels. They are choices for a person to pick from, so each has to be somebody's favourite: write one at a time, as if it were the only one.`,
    '',
    'Before you write: say in one sentence how everyone already tells this topic (`crowded`), then list eight to twelve concrete things only this topic has (`inventory`), the ones you would interrupt a dinner to say first. Then for each script choose its truth, write three first lines for it, and keep the one you would say aloud to somebody. The simplest version that still has the surprise in it is the good one.',
    '',
    ...(extra.length ? [...extra, ''] : []),
    ...(spares.length ? [
      `## Pitch ${slots.length + spares.length}, write ${slots.length}`,
      '',
      `There are ${slots.length + spares.length} kinds of script below, ${[...slots, ...spares].map((slot) => slot.id).join(', ')}. For each, write two or three first lines and the one-line idea, and ask of every one: would I stop for this, and would I tell somebody about it? Then write the best ${slots.length === 1 ? 'one' : slots.length}, keep ${slots.length === 1 ? 'its letter' : 'their letters'}, and leave the rest.${plan.kind === 'product' ? ` Script ${slots[0].id} is always one of them: it shows the product settling something the viewer is already cross about.` : ''} A kind that does not suit this topic is a kind to leave.`,
      ...(asksWhy(plan) ? ['', 'Can somebody bring this subject on themselves: by borrowing, promising, skipping, putting off, overdoing? Then one of the scripts you write is a story: somebody with something to lose, by tonight. On those subjects a person in trouble beats every fact. If nobody can (how GPS works), leave the stories.'] : []),
      ''
    ] : []),
    '## The scripts',
    '',
    ...[...slots, ...spares].flatMap((slot) => variationBriefLines(plan, slot)),
    '## Rules for all of them',
    '',
    ...variationRuleLines(plan, [...slots, ...spares]).map((line) => `- ${line}`),
    '',
    'Read each one aloud before you hand it in. Where you get bored, the viewer has already gone.',
    ''
  ].join('\n');
}

/** Markdown reference for the create-video skills (references/script-variations.md, generated). */
export function scriptVariationsReference() {
  const sample = planVariations({ topic: 'an example topic', seed: 'reference' });
  const [first] = sample.slots;
  const both = [{ ...first, id: 'led by a fact', shape: FACTUAL_SHAPE_IDS[0] }, { ...first, id: 'that are stories', shape: 'two-roads' }];
  return `${[
    '# Script variations: three different scripts, then pick one',
    '',
    '<!-- Generated from kit/core/script-variations.mjs by scripts/sync-skills.mjs. Do not edit by hand; run `npm run skills:sync`. -->',
    '',
    `The default for a video of ${SHORT_VIDEO_SECONDS} s or less. Before any voice or picture is made, write three whole scripts that differ in kind, have them checked and read by someone who did not write them, and let the person pick. You need no model key: you are the writer.`,
    '',
    'Skip it when the person gives you their script, when they ask for one plain explanation, or for long form. `--count 1` plans a single one.',
    '',
    '## Steps',
    '',
    '1. **Deal.** `launchclip script variations "<topic>" --out <project>`. It writes `scripts/PLAN.json` and `scripts/WRITE.md`: six kinds of script, each with its own shape, tone and somebody to follow, chosen so that recent ones are not repeated. Useful flags: `--tone funny` (or warm, tense, wonder, plain), `--duration 30`, `--count 3`, `--seed <any word>` for another hand, `--brief <file>` for facts, `--topic-kind product` when it sells something and the topic does not say so.',
    '2. **Pitch six, write three.** Try two or three first lines for every kind dealt, keep the three ideas you would stop for, and leave the rest: having to write an idea because it was dealt is how a set gets its worst script. Follow `scripts/WRITE.md` and save `scripts/VARIATIONS.json` in the shape it shows. Do the sums there as expressions; never work a figure out in your head.',
    '3. **Check.** `launchclip script variations check <project>`. It works out the sums and finds what a rule can find: a beat that changes nothing, a payoff given away, a story with nobody at stake early, a picture that is a slide, a figure nobody can trace, a script too long, two scripts too alike. Rewrite what it names. After two rewrites a script that still fails is dropped with its reason, and the check deals you a spare of a different kind.',
    '4. **Have it read.** When the rules pass, the check writes `scripts/READER.md`: the scripts alone, shuffled, with none of your notes. Give that file, and nothing else, to a reader with a fresh context (a sub-agent, or another session). Never answer it yourself: you know what you meant. Save its answer as `scripts/READER.json` and run the check again. It compares what the reader saw with what you intended: a reader who lost the thread, or would not send it to anybody, sends the script back.',
    '5. **Show the person.** `scripts/SCRIPTS.md` has the scripts that passed. Send all of them, the one-line idea first, with the reader\'s doubts in one line each, and ask which one. Say that the reader is a judgement, not audience data. Then stop.',
    '6. **Keep the pick.** `launchclip script variations pick <project> <letter>` writes `SCRIPT.json` and `ANGLE.json`. Build the storyboard from its pictures: each beat\'s `see` is the frame, `thread` is the prop that must be recognisable every time, and every `small_print` goes on screen. `launchclip make --script <project>/SCRIPT.json` does the same without you.',
    '',
    'With a model key, `launchclip script variations "<topic>" --model provider:model` does steps 1 to 5 itself (paid), and `launchclip make "<topic>" --script-variations 3` goes on with the script its reader put first.',
    '',
    '## Tone',
    '',
    'Not every topic is funny, and not every video is a story. A topic about illness, grief, debt or violence is written warm or plain, and asking for funny there is refused with the reason. A product gets one script in every set that starts from what the viewer is already cross about and shows the product settling it. Judge this yourself too: the command goes by words, and a brief can be sensitive without them (`--topic-kind sensitive`).',
    '',
    ...TONE_IDS.map((id) => `- \`${id}\`: ${TONES[id].rule}`),
    '',
    '### What makes a funny one funny',
    '',
    'Each funny story runs on one of these from start to end. A funny explanation needs none: take one absurd true fact literally and follow it. Adding jokes to either does not work.',
    '',
    ...DEVICE_IDS.map((id) => `- \`${id}\`: ${COMIC_DEVICES[id].rule} It fails when ${COMIC_DEVICES[id].fails}.`),
    '',
    '## Shapes',
    '',
    'These are script skeletons too (references/script-formats.md lists their beats), so `--skeleton two-roads` works with `make`.',
    '',
    '**Led by a fact**, with no plot: for a topic that asks how or why. In blind readings these did better than most invented stories, which readers found slow and hard to follow.',
    '',
    ...FACTUAL_SHAPE_IDS.map((id) => `- \`${id}\`: ${STORY_SHAPES[id].name}. First line: ${STORY_SHAPES[id].hook}`),
    '',
    '**Stories**, for everything else, and the last two pitches of a how or why set, because one beats every fact when people bring the subject on themselves: a decision, a feeling, a product, how to do something with other people in it.',
    '',
    ...STORY_SHAPE_IDS.filter((id) => !STORY_SHAPES[id].factual).map((id) => `- \`${id}\`: ${STORY_SHAPES[id].name}. ${STORY_SHAPES[id].tones.join(', ')}. For ${STORY_SHAPES[id].suits.join(', ')} topics.`),
    '',
    '## Openings and endings, for a story',
    '',
    ...OPENING_IDS.map((id) => `- Opens \`${id}\`: ${OPENINGS[id]}`),
    ...ENDING_IDS.map((id) => `- Ends \`${id}\`: ${ENDINGS[id]}`),
    '',
    '## Rules for every script',
    '',
    ...variationRuleLines(sample, both).map((line) => `- ${line}`),
    '',
    '## What this can and cannot tell you',
    '',
    'The checks find scripts that cannot work. They do not find the ones people will share: only publishing does that. When a video has been out for a few days, note which script it was and how it did in `niches/TASTE.md`.',
    ''
  ].join('\n').trimEnd()}\n`;
}

export { TOPIC_KINDS };
