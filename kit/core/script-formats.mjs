// Script formats: the planning pass that decides what kind of video a script
// is before any line is written ("the script decides the video").
//
//   chooseScriptPlan({prompt, duration, aspect, assets, goal?, format?, awareness?})
//     → {format, goal, awareness, skeleton, beats, word_target, word_ceiling, …}
//   wordBudget(duration, format, pace?) → {wpm, target, ceiling}
//   scriptPlanLines(plan)        → the plan as prompt lines (format, skeleton, budget)
//   scriptRuleLines(plan)        → the cross-cutting writing rules for that plan
//   scriptFormatsReference()     → the skills' references/script-formats.md
//
// The skeletons are LaunchClip's own vocabulary: named, swappable structures
// with no claim to be proven (practitioner heuristics, mostly second-hand).
// The budget is one number: duration × the pace's words a minute ÷ 60
// (wordBudget). The pace's ceiling in words a second is the arithmetic limit
// past which a script cannot be spoken in time at all.
//
// Pure ESM; imports only kit/core siblings. Canonical copy: kit/core/script-formats.mjs.

import { LONG_FORM_SECONDS } from './long-form.mjs';
import { HOOK_TEXT_MAX_WORDS } from './hook.mjs';
import { STORY_SHAPES, everydayShape } from './story-shapes.mjs';

export const SCRIPT_PLAN_VERSION = 'launchclip.script-plan.v1';
export const SCRIPT_FORMAT_IDS = Object.freeze(['short-form', 'long-form', 'explainer', 'data-explainer', 'story', 'promo']);
export const SCRIPT_GOALS = Object.freeze(['reach', 'convert']);
export const AWARENESS_LEVELS = Object.freeze(['unaware', 'problem', 'solution', 'product', 'most']);
// Narration rates (words a minute): dense data, default narration, energetic
// short-form (the old short-form rate), and fast short-form: top explainer
// reels run 210-257 words a minute from the first frame.
export const WPM = Object.freeze({ dense: 135, default: 150, energetic: 165, fast: 215 });
// The physical ceiling: no script longer than this many words a second fits its duration.
export const MAX_WORDS_PER_SECOND = 2.75;
// The ceiling at the fast pace: 252 words a minute, the top of what a reel's
// narrator is heard to manage. Arithmetic, like MAX_WORDS_PER_SECOND.
export const FAST_MAX_WORDS_PER_SECOND = 4.2;

// Narration paces: the words a minute the script is budgeted for, the
// ElevenLabs speed (0.7-1.2) that brings a voice near it, the ceiling in
// words a second, and the rule for the writer. --pace picks one; otherwise
// the format's default (DEFAULT_PACE).
export const PACES = Object.freeze({
  calm: Object.freeze({ id: 'calm', wpm: WPM.dense, speed: 0.92, ceiling: MAX_WORDS_PER_SECOND, rule: 'Calm, about 135 words a minute: drama and story pacing. Let a line land, leave a short beat after a turn or a reveal, and give sound and picture room between lines.' }),
  standard: Object.freeze({ id: 'standard', wpm: WPM.default, speed: 1, ceiling: MAX_WORDS_PER_SECOND, rule: 'Standard, about 150 words a minute: clear narration with a breath between ideas.' }),
  fast: Object.freeze({ id: 'fast', wpm: WPM.fast, speed: 1.2, ceiling: FAST_MAX_WORDS_PER_SECOND, rule: 'Fast, about 215 words a minute (explainer reels run 210-257): speech starts on the first frame with no intro silence, sentences run on without pauses, and the only deliberate beats are the pattern interrupt and the line where the feeling turns.' })
});
export const PACE_IDS = Object.freeze(Object.keys(PACES));
export const HARD_MAX_SENTENCE_WORDS = 25;
export const HOOK_MAX_WORDS = 12;
// A portrait video this short is short-form unless the brief says otherwise.
export const SHORT_FORM_MAX_SECONDS = 90;
// Every video this short meets the short-video rules (a share line, concrete
// visuals; kit/core/skeleton-library.mjs checks the rest), whatever its format.
export const SHORT_VIDEO_SECONDS = SHORT_FORM_MAX_SECONDS;
// Long form re-engages the viewer about this often.
export const REENGAGE_SECONDS = 180;

const beat = (id, label, share, rule) => Object.freeze({ id, label, share, rule });

// Named skeletons: ordered beats with a rough share of the runtime (sums to 1).
// The last ones are the story shapes (story-shapes.mjs): events that happen to
// someone, not an order for ideas.
export const SCRIPT_SKELETONS = Object.freeze({
  observation: Object.freeze({
    id: 'observation', name: 'Establish → notice → change → return',
    beats: Object.freeze([
      beat('hook', 'Establish', 0.2, 'Open on one specific sight or sound in its place.'),
      beat('notice', 'Notice', 0.3, 'Find a small detail the viewer could easily miss.'),
      beat('change', 'Change', 0.3, 'Show the action or passage of time that changes that detail.'),
      beat('payoff', 'Return', 0.2, 'Revisit the opening with its meaning changed. Leave space to hear the place.')
    ])
  }),
  reversal: Object.freeze({
    id: 'reversal', name: 'Expectation → commitment → reversal → reaction',
    beats: Object.freeze([
      beat('hook', 'Expectation', 0.25, 'Establish one ordinary expectation.'),
      beat('commit', 'Commitment', 0.35, 'Show someone following that logic all the way.'),
      beat('turn', 'Reversal', 0.25, 'Expose the contradiction in one action or line.'),
      beat('payoff', 'Reaction', 0.15, 'Hold for the reaction. Never explain the joke.')
    ])
  }),
  demonstration: Object.freeze({
    id: 'demonstration', name: 'Result → action → telltale sign → check',
    beats: Object.freeze([
      beat('hook', 'Result', 0.15, 'Show the result or the specific difficulty.'),
      beat('action', 'Action', 0.4, 'Keep the same subject in view through the useful steps in order.'),
      beat('proof', 'Telltale sign', 0.3, 'Show the visible or audible sign that the step worked.'),
      beat('payoff', 'Check', 0.15, 'End with the test the viewer can repeat.')
    ])
  }),
  // The structure explainer reels that travel share: stakes, an open loop, a
  // numbered list where every item lands a specific, a pattern interrupt, the
  // payoff, and a call to action that follows from the last idea.
  'stakes-list': Object.freeze({
    id: 'stakes-list',
    name: 'Stakes hook → open loop → numbered list → pattern interrupt → payoff → CTA',
    beats: Object.freeze([
      beat('hook', 'Stakes hook', 0.1, 'A cost, a consequence or a number the viewer feels, aimed at "you" ("your deck", "your app"): the stakes in one line.'),
      beat('loop', 'Open loop', 0.07, 'Promise a payoff and say when it comes, in words that mark it as later ("…and one fix I\'ll give you at the end", "stay for number three: it costs the most to fix"). Never a bare list item ("And number three…"): before item one it sounds like the list started out of order. Pay it off later.'),
      beat('list', 'Numbered list', 0.5, 'A named, numbered list or framework of three to six items, each said with its number. Each item: its name, then one concrete specific from the brief (a number, a name, a rule), then an example or an analogy.'),
      beat('rehook', 'Pattern interrupt', 0.08, 'One short line that reframes everything before it ("The word is per.", "All three fail the same way: water sits on the cut end."). It turns the list into one idea.'),
      beat('payoff', 'Payoff', 0.13, 'Close the open loop and pay off the hook in concrete terms.'),
      beat('cta', 'Call to action', 0.12, 'One action built into the story: the plan\'s comment keyword when it has one, else a reason to follow or save that follows from the last idea.')
    ])
  }),
  'call-out-pas': Object.freeze({
    id: 'call-out-pas',
    name: 'Call-out hook → problem-agitate-solve',
    beats: Object.freeze([
      beat('hook', 'Call-out hook', 0.1, 'Name the viewer or their problem so they think "this is for me": a label, a yes-question, an if-then, a command or a surprising result.'),
      beat('problem', 'Problem', 0.2, 'State the problem in the viewer\'s own words, with one concrete detail.'),
      beat('agitate', 'Agitate', 0.2, 'Show what the problem costs them, but only with facts from the brief.'),
      beat('solve', 'Solve', 0.3, 'Show the answer as an outcome, then pay off the hook\'s promise.'),
      beat('cta', 'Call to action', 0.2, 'One action, one destination.')
    ])
  }),
  'before-after-bridge': Object.freeze({
    id: 'before-after-bridge',
    name: 'Before → after → bridge',
    beats: Object.freeze([
      beat('hook', 'Hook', 0.1, 'Open on the viewer\'s situation or the result they want.'),
      beat('before', 'Before', 0.25, 'The world now: the friction, in concrete terms.'),
      beat('after', 'After', 0.25, 'The world after: the same scene with the friction gone.'),
      beat('bridge', 'Bridge', 0.25, 'How to get there: the product or idea that connects the two, paying off the hook.'),
      beat('cta', 'Call to action', 0.15, 'One action, one destination.')
    ])
  }),
  'misconception-first': Object.freeze({
    id: 'misconception-first',
    name: 'Question → common belief → why it fails → the better model',
    beats: Object.freeze([
      beat('hook', 'Question', 0.12, 'Ask the question the video answers, or name the viewer\'s confusion.'),
      beat('belief', 'Common belief', 0.18, 'Say what most people think, fairly, in one or two lines.'),
      beat('break', 'Why it fails', 0.25, 'Show where that belief breaks, with one concrete case.'),
      beat('model', 'Better model', 0.3, 'Give the correct picture, one step per sentence.'),
      beat('payoff', 'Payoff', 0.15, 'Answer the opening question in a line; then the call to action, if any.')
    ])
  }),
  'fair-test': Object.freeze({
    id: 'fair-test',
    name: 'Everyone believes X → a fair test → the result',
    beats: Object.freeze([
      beat('hook', 'Belief', 0.12, 'State what everyone believes, or the question the data answers.'),
      beat('test', 'Fair test', 0.25, 'Who measured what, how many, and why it is a fair test (source from the brief).'),
      beat('result', 'Result', 0.3, 'One hero number per beat, simplified for the ear, each with a perspective ("about 1 in 4", "per person").'),
      beat('meaning', 'What it means', 0.2, 'What changes for the viewer; name a limit of the study if the brief gives one.'),
      beat('cta', 'Close', 0.13, 'Answer the hook, then one call to action or a takeaway line.')
    ])
  }),
  'story-spine': Object.freeze({
    id: 'story-spine',
    name: 'Story spine (once upon a time → every day → one day → because of that → until finally)',
    beats: Object.freeze([
      beat('once', 'Once upon a time', 0.12, 'Who the character is and what they want, in the first line.'),
      beat('every-day', 'Every day', 0.13, 'Their routine, and what blocks them.'),
      beat('one-day', 'One day', 0.15, 'The disruption that breaks the routine.'),
      beat('because', 'Because of that (×n)', 0.35, 'Cause and effect, each beat caused by the one before; repeat the slot as often as the length allows.'),
      beat('until-finally', 'Until finally', 0.15, 'The turn, caused by the character\'s own choice, not chance.'),
      beat('ever-since', 'Ever since', 0.1, 'The new normal, a moral, or the brand arriving late as the guide.')
    ])
  }),
  launch: Object.freeze({
    id: 'launch',
    name: 'Launch: news hook + specific claim → features as outcomes → real proof → offer → CTA',
    beats: Object.freeze([
      beat('hook', 'News hook + specific claim', 0.15, 'What is new and the one concrete thing it does for the viewer.'),
      beat('features', 'Feature → outcome (2–3)', 0.45, 'Two or three features, each narrated as the result it gives ("so you can…"); narrate outcomes, not clicks.'),
      beat('proof', 'Proof', 0.15, 'Real proof only: a demo of the outcome, a fact from the brief, or plain framing ("launching today"). Never an invented customer or number.'),
      beat('offer', 'Offer', 0.1, 'What they get and on what terms, only as the brief states it.'),
      beat('cta', 'Call to action', 0.15, 'One action, one destination.')
    ])
  }),
  'long-form': Object.freeze({
    id: 'long-form',
    name: 'Long form: pay the title promise by ~30 s, re-engage every ~3 min, soft mid CTA, main CTA at the end',
    beats: Object.freeze([
      beat('hook', 'Hook', 0.03, 'The topic or the viewer\'s problem in the first line, matching the title.'),
      beat('promise', 'Promise', 0.04, 'Confirm what the title promised by about 30 s: proof you can deliver, the promise and a short plan.'),
      beat('body', 'Sections', 0.6, 'Sections that escalate (never front-load the best one); a re-engagement (a reveal, a new stake, a demo result) roughly every 3 minutes.'),
      beat('soft-cta', 'Soft mid CTA', 0.03, 'One soft mention right after a payoff, never in the first 15%.'),
      beat('payoff', 'Payoff', 0.22, 'The final payoff of the title promise; no "in conclusion" before it lands.'),
      beat('cta', 'Main CTA', 0.08, 'The main call to action at the end, tied to the end screen.')
    ])
  }),
  ...STORY_SHAPES
});

const SENTENCES = Object.freeze({
  short: Object.freeze({ min: 8, max: 20, mean: 15, hard: HARD_MAX_SENTENCE_WORDS, rule: 'Connected sentences, mostly 10–20 words, with a short one only for emphasis.' }),
  default: Object.freeze({ min: 6, max: 20, mean: 15, hard: HARD_MAX_SENTENCE_WORDS, rule: `One idea per sentence; keep the mean at about 15 words or fewer and never pass ${HARD_MAX_SENTENCE_WORDS}.` })
});

const CTA_ONE = 'Exactly one call to action: one verb, one destination, spoken in the same words the end card shows. It comes after the hook\'s promise is paid.';

export const SCRIPT_FORMATS = Object.freeze({
  'short-form': Object.freeze({
    id: 'short-form',
    label: 'a short-form video of 15–90 s (Shorts, Reels, TikTok)',
    wpm: WPM.fast,
    skeleton: 'stakes-list',
    skeletons: Object.freeze(['stakes-list', 'call-out-pas', 'before-after-bridge']),
    sentences: SENTENCES.short,
    hook: `A call-out in the first sentence (≤ ${HOOK_MAX_WORDS} words, ideally about 8): it names the topic or the viewer's problem and lands in the first 3 seconds. Above 30 s, add a contrast rehook ("but…") near the middle.`,
    cta: `${CTA_ONE} At 15 s or less, the last line may flow back into the first as a loop instead.`
  }),
  'long-form': Object.freeze({
    id: 'long-form',
    label: 'a long video of 5 minutes or more (YouTube)',
    wpm: WPM.default,
    skeleton: 'long-form',
    skeletons: Object.freeze(['long-form']),
    sentences: SENTENCES.default,
    hook: `The first one or two sentences share key words with the title; no greeting, channel name or subscribe ask in the first 15 s. The title's promise is confirmed by about 30 s.`,
    cta: 'No call to action in the first 60 s or 15%. One soft mention right after a payoff; the main call to action at the end, one verb and one destination, spoken as the end screen shows it.'
  }),
  explainer: Object.freeze({
    id: 'explainer',
    label: 'an explainer of how or why something works',
    wpm: WPM.default,
    skeleton: 'misconception-first',
    skeletons: Object.freeze(['misconception-first', 'before-after-bridge', 'demonstration']),
    sentences: SENTENCES.default,
    hook: `The first sentence (≤ ${HOOK_MAX_WORDS} words) asks the question the video answers or names the viewer's confusion. Introduce any key term in a short early line before using it.`,
    cta: CTA_ONE
  }),
  'data-explainer': Object.freeze({
    id: 'data-explainer',
    label: 'a data explainer built on a study, a survey or a dataset',
    wpm: WPM.dense,
    skeleton: 'fair-test',
    skeletons: Object.freeze(['fair-test', 'misconception-first']),
    sentences: SENTENCES.default,
    hook: `The first sentence (≤ ${HOOK_MAX_WORDS} words) states the belief the data tests or the question it answers, not the number itself.`,
    cta: CTA_ONE,
    note: 'Budgeted slower so each hero number gets a short hold; name the source in the narration or leave it for the on-screen source line.'
  }),
  story: Object.freeze({
    id: 'story',
    label: 'a story or parable (a fable, a verse, a quote, a brand story)',
    wpm: WPM.dense,
    skeleton: 'story-spine',
    skeletons: Object.freeze(['story-spine', 'observation', 'reversal']),
    sentences: SENTENCES.default,
    // Narration covers only part of the runtime: wordless beats let the image land.
    coverage: 0.75,
    hook: 'The character and what they want in the first line; no brand in it. Adapting a verse, quote or fable: keep the original wording verbatim and split it at clause boundaries.',
    cta: 'A call to action is optional; if there is one, it is a single line after the ending, never inside the story.'
  }),
  promo: Object.freeze({
    id: 'promo',
    label: 'a promo or launch video of 15 s to 3 min',
    wpm: WPM.default,
    skeleton: 'launch',
    skeletons: Object.freeze(['launch', 'call-out-pas', 'before-after-bridge']),
    sentences: SENTENCES.default,
    hook: `Open on the problem or the outcome (≤ ${HOOK_MAX_WORDS} words), not the logo; say the product name by about 5 s unless the awareness rule says otherwise.`,
    cta: `${CTA_ONE} For Product Hunt, invite people to try it and give feedback; never ask for upvotes.`
  })
});

// How the opening line changes with how much the viewer already knows.
export const AWARENESS_OPENINGS = Object.freeze({
  unaware: 'Unaware: open on something the viewer recognises about themselves (identity, a feeling, a surprising observation). No product name, price or pitch in the first sentence.',
  problem: 'Problem-aware: name their problem in their own words. No product name or price in the first sentence.',
  solution: 'Solution-aware: open on the result they want, then "here\'s how"; the product can arrive in sentence two or three.',
  product: 'Product-aware: open with proof or a comparison with the alternative they know.',
  most: 'Most-aware: lead with the offer (and a deadline only if the brief gives a real one); the call to action may come within the first 15% and again at the end.'
});

export const GOAL_RULES = Object.freeze({
  reach: 'Goal: reach. Win the scroll and the watch time: a sharp call-out, curiosity that carries self-interest (never confusion), a satisfying payoff.',
  convert: 'Goal: convert. A concrete outcome beats curiosity bait: say what the viewer gets, prove it with the brief\'s facts, and make the one action obvious. Fit to the audience matters more than stopping the scroll.'
});

// Defaults when the brief does not say.
export const DEFAULT_PACE = Object.freeze({ 'short-form': 'fast', 'long-form': 'standard', explainer: 'standard', 'data-explainer': 'calm', story: 'calm', promo: 'standard' });
const DEFAULT_AWARENESS = Object.freeze({ 'short-form': 'problem', 'long-form': 'problem', explainer: 'problem', 'data-explainer': 'unaware', story: 'unaware', promo: 'solution' });

const STORY_WORDS = /\b(verse|poem|poetry|fable|parable|quote|quotation|proverb|once upon a time|fairy ?tale|folk ?tale)\b/i;
const DATA_WORDS = /\b(stud(?:y|ies)|research|researchers|survey|statistics?|dataset|data set|the data|data shows?|findings|census|poll|meta-analysis|per ?cent of)\b/i;
const PROMO_WORDS = /\b(launch\w*|introduc\w*|announc\w*|product|release|new feature|promo|free trial|sign ?ups?|pre-?order|waitlist)\b/i;
const STORY_SOFT_WORDS = /\b(story|tale)\b/i;
const EXPLAIN_WORDS = /\b(explain\w*|how (?:it|does|do|to)|why\b|what is|walkthrough)\b/i;
// A how or why question about how something works ("why do we itch", "how does a heat pump work"): an
// explainer even portrait and short. "Why your sourdough is flat" (causes to list) is not one.
const HOW_WHY_QUESTION = /\b(?:why (?:do|does|did|is|are|can|can't|don't|doesn't)|how (?:do|does|did|is|are|can)\b[^.?!]*\bwork)\b/i;
const CONVERT_WORDS = /\b(sign ?ups?|free trial|buy|purchase|pre-?order|book a (?:demo|call)|conver(?:t|sions?)|ads?|retarget\w*)\b/i;
const MOST_AWARE_WORDS = /\b(retarget\w*|existing customers|customers who|offer ends|last chance|discount|coupon|% off|sale ends)\b/i;
const PRODUCT_MEDIA_ROLES = new Set(['screen-recording', 'screenshot', 'product-demo']);

function pick(value, allowed, flag) {
  if (value == null || value === '') return null;
  const id = String(value).trim().toLowerCase();
  if (!allowed.includes(id)) throw new Error(`--${flag} must be one of ${allowed.join(', ')}; got ${value}`);
  return id;
}

/** Validate explicit plan options; throws with the flag's valid values. */
export function scriptPlanOptions({ goal, format, awareness, pace } = {}) {
  return { goal: pick(goal, SCRIPT_GOALS, 'goal'), format: pick(format, SCRIPT_FORMAT_IDS, 'format'), awareness: pick(awareness, AWARENESS_LEVELS, 'awareness'), pace: pick(pace, PACE_IDS, 'pace') };
}

const KEYWORD = /^[\p{L}\p{N}][\p{L}\p{N}-]{0,23}$/u;

/**
 * The call to action a host sets: a comment keyword (one word, said and shown
 * in capitals) and what the viewer gets for commenting. null when unset.
 * Throws on a keyword that is not one word.
 */
export function ctaPlanOptions({ ctaKeyword, ctaOffer } = {}) {
  const keyword = String(ctaKeyword ?? '').trim().replace(/^["“'#]+|["”']+$/g, '');
  const offer = String(ctaOffer ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!keyword) {
    if (offer) throw new Error('--cta-offer needs --cta-keyword (the word viewers comment)');
    return null;
  }
  if (!KEYWORD.test(keyword)) throw new Error(`--cta-keyword must be one word of letters or digits (up to 24); got ${ctaKeyword}`);
  return { keyword: keyword.toUpperCase(), ...(offer ? { offer } : {}) };
}

/**
 * A series episode with a viewer choice: {episode, choices} or null. choices
 * (two to four one-word options, e.g. "ROSA,LOU,IKE") are what viewers comment;
 * the most-picked one happens in the next episode.
 */
export function seriesPlanOptions({ episode, choices } = {}) {
  const label = String(episode ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const list = (Array.isArray(choices) ? choices : String(choices ?? '').split(',')).map((item) => String(item).trim().replace(/^["“'#]+|["”']+$/g, '')).filter(Boolean);
  if (!label && !list.length) return null;
  if (list.length && (list.length < 2 || list.length > 4)) throw new Error(`--choices must list two to four options, comma-separated; got ${list.length}`);
  for (const item of list) if (!KEYWORD.test(item)) throw new Error(`--choices: each option must be one word of letters or digits; got ${item}`);
  return { ...(label ? { episode: label } : {}), ...(list.length ? { choices: list.map((item) => item.toUpperCase()) } : {}) };
}

function isPortrait(aspect) {
  if (aspect && typeof aspect === 'object') return Number(aspect.height) > Number(aspect.width);
  const match = /^(\d+(?:\.\d+)?)\s*[:x×]\s*(\d+(?:\.\d+)?)$/.exec(String(aspect ?? '').trim());
  return Boolean(match) && Number(match[2]) > Number(match[1]);
}

function hasProductMedia(assets) {
  return (Array.isArray(assets) ? assets : []).some((item) => PRODUCT_MEDIA_ROLES.has(typeof item === 'string' ? item : item?.role));
}

// Resolve the audience and the experience before a reference or a format can
// supply defaults. Leave ambiguous briefs open for the existing planner.
export function creativeBrief(prompt, options = {}) {
  const text = String(prompt ?? '');
  const audience = text.match(/\b(?:aimed at|intended for|targeting|audience[: ]+|for)\s+((?:[\w-]+ ){0,4}(?:beginners|kids|children|teens|parents|students|teachers|developers|engineers|founders|customers|buyers|professionals|bakers|chefs|artists|experts|designers|teams|viewers|makers|owners|managers|fans|newcomers))\b/i)?.[1];
  const calm = /\b(quiet|slow[- ]paced|calm|meditative|unhurried|gentle|contemplative|observational)\b|\bslow (?:film|portrait|documentary|pace)\b/i.test(text);
  const sell = options.goal === 'convert' || options.format === 'promo' || (!options.format && (PROMO_WORDS.test(text) || CONVERT_WORDS.test(text)));
  let approach = null;
  if (sell) approach = 'promotion';
  else if (/\b(comedy|sketch comedy|sitcom|comedic|deadpan|punchline|skit)\b/i.test(text)) approach = 'reversal';
  else if (/\b(recipe|cooking tutorial|step.by.step demonstration)\b/i.test(text) && !HOW_WHY_QUESTION.test(text)) approach = 'demonstration';
  else if (/\b(observational|cin[eé]ma v[eé]rit[eé]|day in the life)\b/i.test(text) || (calm && /\b(portrait|documentary|film|study of|vignette|slice of life)\b/i.test(text))) approach = 'observation';
  else if (HOW_WHY_QUESTION.test(text) || DATA_WORDS.test(text) || /\bscience (?:lesson|explainer)\b/i.test(text)) approach = 'investigation';
  const format = { observation: 'story', reversal: 'story', demonstration: 'explainer', investigation: DATA_WORDS.test(text) ? 'data-explainer' : 'explainer' }[approach];
  const skeleton = SCRIPT_SKELETONS[approach] && (!options.format || options.format === format) ? approach : null;
  const pace = options.pace ?? (/\b(fast[- ]paced|rapid[- ]fire)\b/i.test(text) ? 'fast' : calm ? 'calm' : null);
  return {
    audience: audience ?? 'Infer the viewer and their prior knowledge from this brief and its evidence.',
    approach, format, skeleton, pace,
    direction: {
      observation: 'Let the viewer notice a change in one place. Hold for texture and location sound. Return to the same framing.',
      reversal: 'Set up one expectation. Save the revealing detail for the reversal. Hold the reaction and let the joke end.',
      demonstration: 'Show a repeatable action and the sensory sign it worked. Keep tools, viewpoint and labels consistent.',
      investigation: 'Start with a puzzle. Test an explanation against evidence. Keep scale and labels stable while the mechanism changes.',
      promotion: 'Follow a real obstacle through a demonstrable action to a verified outcome. Give the viewer the requested next step.'
    }[approach] ?? 'Choose the experience that best serves this viewer. Name the change and the evidence or action that earns it.'
  };
}

/** The format the brief implies, with the reason. Explicit options win over this. */
function guessFormat({ prompt, duration, aspect, assets }) {
  const text = String(prompt ?? '');
  if (duration >= LONG_FORM_SECONDS) return ['long-form', `${duration}s is ${LONG_FORM_SECONDS / 60} minutes or more`];
  if (STORY_WORDS.test(text)) return ['story', 'the brief adapts a verse, quote, fable or tale'];
  if (DATA_WORDS.test(text)) return ['data-explainer', 'the brief is about a study, research or data'];
  if (PROMO_WORDS.test(text)) return ['promo', 'the brief launches or introduces a product'];
  if (STORY_SOFT_WORDS.test(text)) return ['story', 'the brief asks for a story'];
  if (HOW_WHY_QUESTION.test(text)) return ['explainer', 'the brief asks how or why something works'];
  const creative = creativeBrief(text);
  if (creative.format) return [creative.format, creative.approach];
  if (isPortrait(aspect) && duration <= SHORT_FORM_MAX_SECONDS) return ['short-form', `portrait and ${SHORT_FORM_MAX_SECONDS}s or less`];
  if (EXPLAIN_WORDS.test(text)) return ['explainer', 'the brief explains how or why something works'];
  if (hasProductMedia(assets)) return ['promo', 'the assets show a product'];
  if (duration <= 60) return ['short-form', '60s or less'];
  return ['explainer', 'the default for a longer video'];
}

/**
 * Words for a duration in a format: target at the format's rate (story
 * narration covers only part of the runtime) and the hard ceiling at
 * MAX_WORDS_PER_SECOND.
 */
export function wordBudget(duration, format = 'explainer', pace = null) {
  const spec = SCRIPT_FORMATS[format] ?? SCRIPT_FORMATS.explainer;
  const rate = PACES[pace ?? DEFAULT_PACE[spec.id]] ?? PACES.standard;
  const seconds = Math.max(1, Number(duration) || 0);
  const ceiling = Math.max(8, Math.floor(seconds * rate.ceiling));
  const target = Math.min(ceiling, Math.max(8, Math.round(seconds * rate.wpm / 60 * (spec.coverage ?? 1))));
  return { wpm: rate.wpm, target, ceiling };
}

/**
 * The script plan: format, goal, awareness, skeleton, beats with word and
 * second budgets. Deterministic; explicit goal/format/awareness win over the
 * heuristic. options: {prompt, duration (s), aspect ("9:16" or {width,
 * height}), assets ([{role}] or role strings), goal, format, awareness, pace,
 * ctaKeyword, ctaOffer, episode, choices, words (a word-target override, e.g.
 * after a measured take)}.
 */
export function chooseScriptPlan(options = {}) {
  const explicit = scriptPlanOptions(options);
  const duration = Number(options.duration) > 0 ? Number(options.duration) : 30;
  const text = String(options.prompt ?? '');
  const reasons = [];
  let format = explicit.format;
  if (format) reasons.push(`format ${format}: --format`);
  else {
    const [id, why] = guessFormat({ prompt: text, duration, aspect: options.aspect, assets: options.assets });
    format = id;
    reasons.push(`format ${format}: ${why}`);
  }
  let goal = explicit.goal;
  if (goal) reasons.push(`goal ${goal}: --goal`);
  else {
    goal = format === 'promo' || CONVERT_WORDS.test(text) ? 'convert' : 'reach';
    reasons.push(`goal ${goal}: ${goal === 'convert' ? (format === 'promo' ? 'a promo sells' : 'the brief asks for an action') : 'the default'}`);
  }
  let awareness = explicit.awareness;
  if (awareness) reasons.push(`awareness ${awareness}: --awareness`);
  else {
    awareness = MOST_AWARE_WORDS.test(text) ? 'most' : DEFAULT_AWARENESS[format];
    reasons.push(`awareness ${awareness}: ${awareness === 'most' && MOST_AWARE_WORDS.test(text) ? 'the brief targets people who already know the offer' : `the default for ${format}`}`);
  }
  const spec = SCRIPT_FORMATS[format];
  const creative = creativeBrief(text, { format, goal, pace: explicit.pace });
  const pace = explicit.pace ?? creative.pace ?? DEFAULT_PACE[format];
  reasons.push(`pace ${pace}: ${explicit.pace ? '--pace' : creative.pace ? 'the brief' : `the default for ${format}`}`);
  const cta = ctaPlanOptions(options);
  const series = seriesPlanOptions(options);
  // An explicit skeleton (--skeleton call-out-pas) wins; short-form for a viewer
  // who already wants the result reads better as before-after-bridge.
  const pinned = options.skeleton && SCRIPT_SKELETONS[options.skeleton] ? options.skeleton : null;
  // A short "how does it work" or "why does it" topic happens to someone, unless the brief asks for a lesson or names its format.
  const everyday = !pinned && !creative.skeleton && !explicit.format && format === 'explainer' && creative.approach === 'investigation' && duration <= SHORT_VIDEO_SECONDS ? everydayShape(text) : null;
  if (everyday) reasons.push(`skeleton ${everyday}: a short how or why topic leads with its strangest true fact (--format explainer keeps the question, belief, better model order)`);
  const skeletonId = pinned ?? creative.skeleton ?? everyday ?? (format === 'short-form' && ['solution', 'product'].includes(awareness) ? 'before-after-bridge' : spec.skeleton);
  if (pinned) reasons.push(`skeleton ${pinned}: --skeleton`);
  const skeleton = SCRIPT_SKELETONS[skeletonId];
  // Explicit and library structures keep their own opening and ending.
  creative.skeleton = ['observation', 'reversal', 'demonstration'].includes(skeletonId) ? skeletonId : null;
  const budget = wordBudget(duration, format, pace);
  const target = options.words != null ? Math.min(budget.ceiling, Math.max(8, Math.round(Number(options.words)))) : budget.target;
  const beats = skeleton.beats.map((entry) => ({ id: entry.id, label: entry.label, share: entry.share, words: Math.max(3, Math.round(target * entry.share)), seconds: round1(duration * entry.share), rule: entry.rule }));
  const plan = {
    schema: SCRIPT_PLAN_VERSION,
    creative,
    format,
    goal,
    awareness,
    skeleton: skeletonId,
    duration,
    pace,
    voice_speed: PACES[pace].speed,
    wpm: budget.wpm,
    word_target: target,
    word_ceiling: budget.ceiling,
    beats,
    reasons
  };
  if (cta) plan.cta = cta;
  if (series) plan.series = series;
  if (format === 'long-form') plan.reengage_at = reengageTimes(duration);
  return plan;
}

/** Long form: re-engagement points (seconds) about every REENGAGE_SECONDS, short of the ending. */
export function reengageTimes(duration) {
  const out = [];
  for (let at = REENGAGE_SECONDS; at < Number(duration) * 0.9; at += REENGAGE_SECONDS) out.push(at);
  return out;
}

const round1 = (value) => Math.round(value * 10) / 10;
const mmss = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

/** The plan as prompt lines: format, goal, awareness, skeleton and budget. */
export function scriptPlanLines(plan) {
  const spec = SCRIPT_FORMATS[plan.format];
  // A library skeleton's plan (kit/core/skeleton-library.mjs skeletonScriptPlan) brings its own beats.
  const skeleton = SCRIPT_SKELETONS[plan.skeleton] ?? { name: plan.structure ? `${plan.structure.title} (the skeleton library)` : plan.skeleton };
  const lines = [
    `Format: ${plan.format}, ${spec.label}.`,
    ...(plan.creative ? [`Viewer: ${plan.creative.audience}`, plan.creative.direction] : []),
    plan.goal === 'reach' && plan.creative?.skeleton
      ? 'Goal: reach. Earn attention with the first concrete detail and pay off the change the viewer came to see.'
      : GOAL_RULES[plan.goal],
    `Awareness: ${AWARENESS_OPENINGS[plan.awareness]}`,
    `Word budget: about ${plan.word_target} words (${plan.wpm} words a minute over ${plan.duration} s${spec.coverage ? `, narration over about ${Math.round(spec.coverage * 100)}% of the runtime so wordless beats can land` : ''}); never more than ${plan.word_ceiling}.`,
    ...(plan.pace && PACES[plan.pace] ? [`Pace: ${PACES[plan.pace].rule}`] : []),
    `Hook: ${STORY_SHAPES[plan.skeleton]?.hook ?? SCRIPT_SKELETONS[plan.creative?.skeleton]?.beats[0].rule ?? spec.hook}`,
    `Call to action: ${ctaLine(plan) ?? (plan.structure ? 'as the skeleton\'s last beat says: a loop back into the hook, or one action with one destination.' : spec.cta)}`,
    ...seriesLines(plan),
    ...(spec.note ? [spec.note] : []),
    '',
    `Skeleton: ${skeleton.name}. Write the beats in this order (about this many words each):`,
    ...plan.beats.map((entry, index) => `${index + 1}. ${entry.id} — ${entry.label}, ~${entry.words} words: ${entry.rule}`)
  ];
  if (plan.reengage_at?.length) lines.push('', `Re-engage near ${plan.reengage_at.map(mmss).join(', ')} with a reveal, an escalation, a demo result or a new stake, not a recap.`);
  if (plan.structure?.lines?.length) lines.push('', ...plan.structure.lines);
  return lines;
}

/** The plan's call to action as a prompt line, when the host set a keyword or a viewer choice; else null. */
export function payoffEnding(plan) {
  return plan?.goal !== 'convert' && !plan?.cta && !plan?.series?.choices?.length &&
    (plan?.format === 'story' || plan?.skeleton === 'demonstration');
}

export function ctaLine(plan) {
  if (payoffEnding(plan)) return 'Optional. End on the result, image or reaction unless the brief requests an action.';
  const choices = plan?.series?.choices;
  if (choices?.length) return `a viewer choice, built into the story's last line: "Comment ${joinOr(choices)}. One word." Say that the most-picked one happens in the next episode. Name every option once in the story before you ask, so the viewer knows who or what they are choosing. No other call to action.`;
  const cta = plan?.cta;
  if (!cta?.keyword) return null;
  return `a comment keyword, as the story's last idea: "Comment ${cta.keyword} and I'll send you ${cta.offer ?? '<what the brief offers>'}." Say the keyword exactly as given (it is shown in capitals); offer only ${cta.offer ? 'that' : 'what the brief offers'}. No other call to action.`;
}

function seriesLines(plan) {
  if (!plan?.series?.episode) return [];
  return [`Series: this is ${plan.series.episode} of a series. Write it as one episode: pick up the story's stakes in the first line, end on an open question the next episode answers, and put the episode label in every title option. The label is shown on screen, not read out.`];
}

const joinOr = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`);

// What the viewer feels, for every format: facts alone make a lecture.
export const FEELING_RULES = Object.freeze([
  'Feeling first: before the first line, write one sentence for yourself: who this is happening to, what they feel at the start and what they feel at the end ("she blames herself for the dead plant; she trusts her own hands again", "he is bored by the safety talk; he can\'t stop counting the exits"). Write it for the chosen angle\'s person, after the angles. It plans the change, not the opening: the hook kind picks the opening. Name a feeling someone would admit to a friend, never "engaged" or "informed". Every section moves them one step from the first to the second; cut a fact that moves nobody, however interesting.',
  'Someone is in it: the subject happens to a person, "you" or a character, in one small moment the viewer has lived ("the bar has said one minute left for ten minutes"). They need not open the script. Explain each idea through that moment, and come back to the person where an idea ends. Never present an invented person or experience as real.',
  'One turn, and the stakes rise there: one line changes how they see themselves or the thing, and what is at stake grows (it matters more, or to more people); a cleverer step alone is not a turn. It is plain and short, the facts before it have earned it, and it gets room: the line before it slows, and a pause follows.',
  'Earned, never milked: let the moment carry the feeling and never name it for the viewer ("heartbreaking", "you won\'t believe"). No pity, guilt, fear or flattery the facts do not support; platforms limit videos that manipulate feelings for views.',
  'Give something back: the ending returns to the person from the opening, with the specific result, and leaves them with what this angle\'s person wanted: a trick to try, a fact to win an argument with, a laugh, a new way to see it, or relief. Relief from blaming themselves is one ending among many, never the default.',
  'One thread: at most one framing device carries the script (a person in a scene, a bet, a dare, a verdict, a callback); never stack them. The facts carry the rest.'
]);

// The short-video rules for the script (every video of SHORT_VIDEO_SECONDS or less).
export const SHORT_VIDEO_RULES = Object.freeze([
  'Share line: in the last 40% of the script, one spoken line that gives a viewer a reason to send the video or comment (a surprise they can repeat, a line they recognise themselves in, one small act, a claim the brief supports that people will argue with, or a takeaway worth saving). When the plan has a share beat, this is it.',
  'Concrete pictures: every sentence names something the viewer can picture (an object, a place, a person, a number with its unit), so each one can own a scene; no sentence rests on an abstraction alone.',
  'Write to the footage: when the assets list what the footage shows, picture each sentence with something in that list. Do not promise a demonstration no asset shows (a product being applied, a close-up of a material, a before-and-after); say it over footage that exists, or leave it out.',
  'Specific, never hedged: say the number, the name, the rule and the consequence the brief gives ("$53,000 per email", "oil it every 12 months"), in firm words. No "can help", "may need", "might", "possibly", "in some cases" or "it depends". When the brief has no figure, stay qualitative but firm ("untreated pine rots", not "it may start to deteriorate"); never invent the figure. A qualifier the source requires ("in mice", "scientists think", "can") always wins over this rule: keep it, but say it once, grouped where it applies (one line that marks which facts come from mice), not in every sentence. The checker does not count a hedge the brief itself uses, and warns `qualifiers` when a script says two or more.',
  'Specific, never vague: in every sentence, ask whether a number, a name or a date from the brief could replace a broad summary ("45 days ago", not "a while back"; "five hours a week", not "a lot of time"). Open on one specific thing, never a category ("this one invoice rule", not "the only tools you need"). When the brief has no specific, leave the line plain; never invent one.',
  'Each line earns the next: read the script one line at a time, as the viewer does, and check that every line makes the next one necessary. A line that answers before the question exists, or gives no reason to hear the next, gets rewritten or cut; a strong payoff behind a flat line is never heard.',
  'Deliver early: the first real payoff (a useful fact, a surprise, the event itself) lands by about 8 s, not only the promise of one. Get to the event; the premise is not the content.',
  'Over 30 s, keep them to the end: in the first quarter, promise a payoff that comes later, in this subject\'s own words (a set phrase such as "you\'ll see why" or "stay till the end" is the weakest way), and pay it before the call to action; near the middle, one line that changes what came before; after the hook\'s promise is paid, at about 60–70%, a new reason to stay, so they never feel done before the end. `launchclip script check` lists where each should sit as notes for you to judge; it never asks for a wording.',
  'Disarm the doubt: name to yourself the one reason this video gives a viewer to scroll ("this is an ad", "this needs skills I don\'t have", "this only works with a big budget", "I\'ve seen this") and answer it in a short aside where the doubt lands. One doubt, one line; skip it when none applies.',
  'No formula: before writing, put the core idea in ten words or fewer; if it takes more, it is not clear yet. If the script would still work with the subject swapped out, it is a template: rewrite it from what this viewer wants to know about this subject. Cut any line that is interesting but does not serve the hook\'s promise, however good it is.',
  `Hook in three parts: the first 2 s are one picture, one spoken line of ${HOOK_MAX_WORDS} words or fewer and at most ${HOOK_TEXT_MAX_WORDS} on-screen words, all three pointing at the same concrete thing (the object, the number, the moment). The spoken line gives the viewer's stake ("you'd have three times more"), not the topic's definition or a setup ("Same thousand dollars. Same eight percent.").`,
  'Follow the plan\'s beats in order (a reference\'s beats, when there is one), one idea per beat: each beat says one thing and shows one thing. One step or one idea a sentence, and at most one number: a sentence that carries two is two sentences, or one of them goes.',
  'Spoken lines that flow: most sentences 8 to 18 words. A voice stops at every full stop, so a run of tiny sentences sounds halting; join two pictures with a comma, not an argument ("because", "so", "though"), and keep a short one for the line that should land.',
  'Repeatable detail: name the actual tool, command, number or setting ("the voice is Kokoro", not "the voice is made on a laptop"), so a viewer could do it themselves.',
  'Say it one way: avoid a word the voice can read two ways ("read", "use", "record"), or check how it is said with launchclip script check.',
  'Earn every claim: the payoff and the last line may only claim what an earlier beat showed. "Time matters more than the rate" needs a beat that compares them; otherwise say what was shown.',
  'End on the payoff, not a slogan: the last spoken line names the specific result or the one act, with its number or its when ("oil it every 12 months and it lasts 30 years"), never a motto ("Start small. Start now.").',
  'Audience test: use the vocabulary of this viewer. Explain a term when it is new to them. Ground the stakes in their experience and respect what they already know.',
  'Self-check: at the opening can this viewer tell what is changing? Does each later line reward their attention or build toward the payoff? Rewrite any line that fails.',
  'A call to action built into the story, never bolted on: when the plan names a comment keyword, end on it; otherwise give a reason to follow or save that follows from the last idea ("save this before your next build"). Never promise to send something the brief does not offer.'
]);

/** The writing rules every format shares, specialised for the plan's sentence lengths (and the short-video rules for a short plan). */
export function scriptRuleLines(plan = null) {
  const sentences = (plan && SCRIPT_FORMATS[plan.format]?.sentences) ?? SENTENCES.default;
  const short = plan && Number(plan.duration) <= SHORT_VIDEO_SECONDS;
  if (plan?.creative?.skeleton) return [
    plan.creative.direction,
    'Use the viewer’s own vocabulary. Tie each line to what changes on screen. Leave room for an action or sound to complete the thought.',
    'Open on a specific detail. Let the picture, speech and any label agree. Do not force a numbered list, an escalation or a share line.',
    'Keep the narrative order, the proof and the payoff when tightening. Cut repeated explanations first.',
    'Never invent facts, results, people or quotes. Use supplied material for every specific claim. Preserve exact supplied speech.',
    payoffEnding(plan) ? 'Leave call_to_action empty unless asked.' : 'End on the requested action.'
  ];
  return [
    ...FEELING_RULES,
    ...(short ? SHORT_VIDEO_RULES : []),
    'Hook kind first: pick the opening by its kind (a bold claim, a curiosity gap, a personal stake, a contrast, a scenario), the reference\'s hook kind when there is one. A scenario is one kind among them, never the default; one set-up at most before the subject itself.',
    `Hook: the first sentence is ${HOOK_MAX_WORDS} words or fewer and carries stakes the viewer feels: a myth to bust, a common mistake, a number with its unit, or a bold claim the brief supports. Never a bare topic question ("Choosing X for your Y?", "Thinking about X?"): it names the topic and gives no reason to stay. Never open with a greeting, "in this video", "today we're going to" or the brand name (unless the awareness rule puts the offer first).`,
    'Plain sentences: each beat changes what the next one means, but say it with a concrete picture or a short plain sentence, not a chain of "because", "so" and "though" clauses. A few connectives a script at most.',
    'Close every question you open. The hook\'s promise is paid off in the final quarter, before the call to action.',
    `${sentences.rule} Hard maximum ${sentences.hard} words a sentence.`,
    'Write for the ear: contractions, "you", subject-verb-object order, no parentheses. Spell symbols as spoken ("per cent", not "%").',
    'Spell for the captions, respell for the voice: the script\'s text is what the captions show, so write every word correctly ("staph", never "staff"). When the voice says one wrong, add it to `audio.narration.pronunciation` (`{"staph": "staff"}`; `pronunciation.json` for make): the voice says the respelling and the captions keep the text.',
    'Simplify spoken numbers ("4 in 10", not "43.7%") and keep to one number per sentence; the exact figure can go on screen.',
    'Use plain words, around grade 7 for a general audience. Explain unfamiliar terms in context and keep the precise vocabulary a specialist audience needs.',
    payoffEnding(plan) ? 'The call to action is optional.' : 'Exactly one call to action, worded the same when spoken and when shown.',
    'No stock cadence: no "nobody checks", no "Not X. Y.", no "X. No Y.", no "here\'s the thing". Name the specific thing instead.',
    'Never invent facts: every number, name, customer, quote, rating, user count, price, deadline and guarantee must come from the brief, notes, assets or transcripts. No placeholder testimonials, no urgency or scarcity unless the brief gives a real deadline or limit. Illustrative numbers must be framed as examples. When the brief has no proof, use honest substitutes: a demo of the outcome, a plain product fact, "launching today".'
  ];
}

/** Markdown reference for the create-video skills (references/script-formats.md, generated). */
export function scriptFormatsReference() {
  const lines = [
    '# Script formats: plan the script before you write it',
    '',
    '<!-- Generated from kit/core/script-formats.mjs by scripts/sync-skills.mjs. Do not edit by hand; run `npm run skills:sync`. -->',
    '',
    'The script decides what kind of video this is. Before writing `SCRIPT.md` (or `audio.narration`), pick a **format**, a **goal** and the viewer\'s **awareness**, then write the script against the format\'s skeleton. `launchclip make` does the same with `--format`, `--goal` and `--awareness` (or the defaults below) and records the plan in `SCRIPT.json`.',
    '',
    'The skeletons are LaunchClip\'s own vocabulary: swappable structures from common practice, not proven formulas. The word ceiling is arithmetic and is not optional.',
    '',
    '## Steps',
    '',
    'Start with the viewer, what they already know and what changes for them. Preserve explicit choices. Otherwise consider observation (notice a change), reversal (earn a reaction), demonstration (show the sign it worked), investigation (test an explanation) or promotion (prove the outcome). Use the observation and reversal skeletons with story, demonstration with explainer. Choose pace from the brief before applying format defaults.',
    'For observation, reversal and demonstration, the selected sequence takes priority over the generic short-video hook, escalation, share and CTA rules below. End on the image, result or reaction unless an action is requested. Test clarity with the intended viewer. Keep the chosen concept through all revisions.',
    `**A short video (${SHORT_VIDEO_SECONDS} s or less) starts with script variations** (references/script-variations.md): three whole scripts of different kinds, and the person picks. The steps below are for a script they gave you, long form, a study, a launch with fixed copy, or when they ask for one plain script.`,
    '0. **Angle and feeling, written down first.** With a reference (`launchclip reference check`), read its beats first: the angle and the feeling are chosen to fit its beat roles, never before them. Then research a fact for each beat (references/research.md, "With a reference"); a beat research marks none verified is a known gap, filled with its substitute and noted in `SCRIPT.md`, never with a borrowed claim. Before you open the skeleton library, write `ANGLE.json` in this order: `crowded` (how everyone tells this, one sentence), `inventory` (eight to twelve concrete things only this subject has), `angles` (three objects `{angle, differs}`: the angle in one sentence, and how it differs from `crowded`), `chosen` (the index, 0-2, of the angle you write on), then `feeling` {who: the person and the small moment it happens in, start: what they feel, turn: the line where it changes, end: what they feel after} for the chosen angle. The three angles differ in who it happens to, where they are and what they want, not only in which fact comes first: if two share the person, the place or the want, replace one. The first person and moment that come to mind (you, at home, annoyed at yourself) are the ones every other writer picks too; use one only when it is plainly the best of three real options. The skeleton you pick later gives the order of ideas, never the words: do not reuse its template, its examples or its everyday picture. If your opening would fit another subject, or another writer would have written it too, write it again.',
    '1. **Format.** Use the user\'s words if they name one (a platform, such as "a Short" or "a Reel", is not a format); a reference\'s `settings` (`launchclip reference check`) come next; otherwise, the first that fits: 5 minutes or more → `long-form`; a verse, quote, fable or tale → `story`; a study, research or data → `data-explainer`; a launch, product or announcement → `promo`; a how or why question about how something works ("why do we itch", "how does a heat pump work") → `explainer`, even portrait and short; portrait and 90 s or less → `short-form`; "explain", "how to" → `explainer`; otherwise `short-form` up to 60 s and `explainer` beyond (a promo when the assets show a product). An explainer longer than a short, or one that is asked for as a lesson, keeps its own skeleton (or the reference\'s beats); a short how or why question is told through its strangest true fact, on one of the fact-led shapes below (`said-straight`, `caught-in-it`, `if-it-happened` and the rest), which is what `launchclip make` picks. A numbered list is short-form\'s default, not a how/why answer\'s.',
    '2. **Goal.** `convert` when the video should drive an action (sign-ups, trials, sales, bookings, ads; every promo); otherwise `reach`.',
    '3. **Awareness.** How much the viewer already knows (table below). Cold Shorts traffic is usually `problem` or `unaware`; launch announcements `solution` or `product`; retargeting `most`.',
    `4. **Budget.** One number: words = duration × the pace's words a minute ÷ 60 (${PACE_IDS.map((id) => `${id} ${PACES[id].wpm}`).join(', ')}; 60 s at the fast pace is ${wordBudget(60, 'short-form').target} words). Pauses come out of the same seconds, so a script with long gaps needs fewer words. \`launchclip script check\` estimates the read (words at the pace, or \`--wpm\` the reference's or your voice's measured rate, plus the lines' gaps) and warns \`reads-long\` when it runs past the duration; it fails \`fits-clock\` only past the pace's ceiling (${PACE_IDS.map((id) => `${id} ${PACES[id].ceiling}`).join(', ')} words a second), where no voice can read it in time. Then measure the real take with \`launchclip voice\`.`,
    '5. **Write the beats** in the skeleton\'s order, or with a reference in its beats\' order (hook, widen, mechanism, reward, turn, close: whatever its breakdown says), one or more sentences each. Then record `format`, `goal`, `awareness`, the hook kind and the beat each sentence belongs to (with a reference, the reference beat it fills) in `SCRIPT.md` so the storyboard follows the same beats (one scene group per beat; the hook beat\'s scene shows the hook\'s subject at 0 s; the CTA beat gets the end card with the spoken wording).',
    `6. **Titles.** Write three publish-ready title options (five, best first, for a video of ${SHORT_VIDEO_SECONDS} s or less). For \`convert\`, put the concrete outcome in the title; no curiosity bait.`,
    `7. **Short videos.** A video of ${SHORT_VIDEO_SECONDS} s or less may be built on a skeleton from the skeleton library (references/skeleton-library.md), chosen when the brief fits one, and always meets the short-video rules there.`,
    '8. **Tone.** One pace from start to end sounds like a machine reading. Give the narration as `audio.narration.lines` (`{text, speed, gap}`: that line\'s pace, then the pause after it in seconds): a touch quicker where the facts pile up, a touch slower for the person\'s moment and the turn. Keep the slowest line within about 15% of the quickest (1.2 against 1.35 for the free voice): a bigger swing sounds rushed, then dragging. Let the pauses carry the feeling, the longest (0.6-1 s) after the turn. Long words sound faster at the same speed, so slow those lines slightly, then listen. Music and picture get quiet in the same places.',
    '',
    '## Formats',
    '',
    '| Format | Words a minute | Default skeleton | Sentences | Default awareness |',
    '| --- | --- | --- | --- | --- |',
    ...SCRIPT_FORMAT_IDS.map((id) => {
      const spec = SCRIPT_FORMATS[id];
      return `| \`${id}\` | ${spec.wpm}${spec.coverage ? ` (narration over ~${Math.round(spec.coverage * 100)}% of the runtime)` : ''} | ${SCRIPT_SKELETONS[spec.skeleton].name} | ${spec.sentences.rule} | \`${DEFAULT_AWARENESS[id]}\` |`;
    }),
    '',
    ...SCRIPT_FORMAT_IDS.flatMap((id) => {
      const spec = SCRIPT_FORMATS[id];
      return [`- **\`${id}\`**: ${spec.hook} ${spec.cta}${spec.note ? ` ${spec.note}` : ''}`];
    }),
    '',
    '## Skeletons',
    '',
    ...Object.values(SCRIPT_SKELETONS).flatMap((skeleton) => [
      `### \`${skeleton.id}\`: ${skeleton.name}`,
      '',
      ...skeleton.beats.map((entry) => `- **${entry.label}** (~${Math.round(entry.share * 100)}%): ${entry.rule}`),
      ''
    ]),
    '## Pace',
    '',
    `\`--pace\` sets the narration rate (default by format: ${Object.entries(DEFAULT_PACE).map(([format, pace]) => `${format} ${pace}`).join(', ')}). The ElevenLabs voice speed follows it unless the voice settings give one.`,
    '',
    ...PACE_IDS.map((id) => `- \`${id}\` (${PACES[id].wpm} words a minute, voice speed ${PACES[id].speed}, ceiling ${PACES[id].ceiling} words a second): ${PACES[id].rule}`),
    '',
    '## Call to action and series',
    '',
    '- `--cta-keyword WORD --cta-offer "the checklist"`: the script ends on "Comment WORD and I\'ll send you the checklist", and the post caption carries the same call to action.',
    '- `--episode "Episode 2" --choices "A,B,C"`: one episode of a series; it ends on a viewer choice ("Comment A, B or C. One word."), the most-picked one happening next.',
    '',
    '## Goal',
    '',
    ...SCRIPT_GOALS.map((id) => `- \`${id}\`: ${GOAL_RULES[id]}`),
    '',
    '## Awareness and the opening line',
    '',
    ...AWARENESS_LEVELS.map((id) => `- \`${id}\`: ${AWARENESS_OPENINGS[id]}`),
    '',
    '## Rules for every format',
    '',
    ...scriptRuleLines().map((line) => `- ${line}`),
    '',
    `## Short videos (${SHORT_VIDEO_SECONDS} s or less)`,
    '',
    ...SHORT_VIDEO_RULES.map((line) => `- ${line}`),
    ''
  ];
  return `${lines.join('\n').trimEnd()}\n`;
}
