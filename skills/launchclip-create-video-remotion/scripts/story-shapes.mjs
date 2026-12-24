// Story shapes: the script skeletons that happen to someone.
//
// The other skeletons (script-formats.mjs) order ideas: a question, a belief,
// a better model. These order events: someone wants something, it costs them,
// and what the viewer came to learn is the reason it goes the way it goes.
// They are script skeletons like the rest (SCRIPT_SKELETONS holds both, so
// `--skeleton two-roads` works), with these fields more:
//
//   suits   the kinds of topic the shape fits: "general", "how-why" (how or
//           why something works), "product", "sensitive"
//   leads   who it can happen to (LEADS)
//   tones   the tones it can carry (TONES in script-variations.mjs)
//   hook    the opening rule, in place of the format's own
//   factual explains the subject properly, through its strangest true facts,
//           with somebody or something to follow in the pictures and no plot.
//           In blind readings a topic that asks how or why did better this way
//           than as most invented stories, so a set for one is dealt four of these and two stories
//
// Pure data; no imports, so script-formats.mjs can hold these beside its own.

const beat = (id, label, share, rule) => Object.freeze({ id, label, share, rule });
const shape = (value) => Object.freeze({ ...value, story: true, beats: Object.freeze(value.beats), suits: Object.freeze(value.suits), leads: Object.freeze(value.leads), tones: Object.freeze(value.tones) });

/** Who a script happens to. The kind only: the writer casts a person this topic would really touch. */
export const LEADS = Object.freeze({
  pair: 'two people who start level and are measured against each other',
  thing: 'the thing itself, treated as a character with a job, a mood or a grudge',
  beginner: 'someone on their first day at it, who wants to look as if they know',
  'old-hand': 'someone who has done it the same way for twenty years and is about to be wrong',
  helper: 'someone doing it for a person they love, who must not find out it is going badly',
  bystander: 'someone with no interest in the subject whose day it ruins',
  sceptic: 'someone who says it will not work and has something riding on being right',
  person: 'one ordinary person on the day it happens to them',
  you: 'the viewer, called "you", caught in one small moment they have really had'
});

export const STORY_SHAPES = Object.freeze({
  'two-roads': shape({
    id: 'two-roads', name: 'Two roads: same start, one different choice, meet again',
    suits: ['general', 'how-why'], leads: ['pair'], tones: ['funny', 'warm', 'tense'],
    hook: 'Open on the two of them at the end or at the choice, with the unfair-looking part said and the reason held back.',
    beats: [
      beat('meet', 'The mismatch', 0.13, 'Put both in one picture and say the part that looks unfair. Hold back why.'),
      beat('choice', 'The one difference', 0.2, 'The same start, then one small choice each, with what each of them gets out of it that day.'),
      beat('drift', 'The gap opens', 0.27, 'The one who looks ahead stays ahead for now. Show the cost on a face, a room or a body, never a graph.'),
      beat('count', 'They compare', 0.14, 'Side by side, out loud, the wrong one certain of winning.'),
      beat('payoff', 'The turn', 0.14, 'The result that reverses it, in as few words as it takes. Leave room for a reaction.'),
      beat('after', 'What they do now', 0.12, 'One last look at either of them. It shows what the difference meant; it does not explain it.')
    ]
  }),
  'star-is-a-thing': shape({
    id: 'star-is-a-thing', name: 'The star is a thing: a profile of the object that does the work',
    suits: ['general', 'how-why', 'product'], leads: ['thing'], tones: ['funny', 'wonder', 'warm'],
    hook: 'Introduce the thing as you would a colleague, a celebrity or a suspect, with one true fact that sounds like a personal failing.',
    beats: [
      beat('meet', 'Meet it', 0.14, 'The thing, enormous in frame, and one true fact told as if it were about a person.'),
      beat('job', 'Its whole job', 0.2, 'What it was hired to do and by whom. Someone depends on it, and says so.'),
      beat('strain', 'A bad day', 0.28, 'What it has to put up with. This is where the mechanism is, shown as effort, not as a diagram.'),
      beat('doubt', 'Nobody rates it', 0.12, 'The person it works for blames it, ignores it or replaces it.'),
      beat('payoff', 'What it was doing all along', 0.16, 'The result only it could have caused.'),
      beat('after', 'Back to work', 0.1, 'It goes back to exactly what it was doing in the first picture, and now that means something.')
    ]
  }),
  'true-tale': shape({
    id: 'true-tale', name: 'A true tale: something that really happened, and it is the subject in disguise',
    suits: ['how-why', 'general'], leads: ['person', 'old-hand'], tones: ['funny', 'wonder', 'tense', 'warm'],
    factual: true,
    // It really happened, so nobody in it may be handed a line, a bet or a debt.
    hook: 'What really happened, at its most unlikely, in one flat sentence that already uses a word from the subject.',
    beats: [
      beat('event', 'It happened', 0.14, 'The unlikely true event, with the word that ties it to the subject already in the line. For cheating: "First home in the 1904 Olympic marathon was the man who had done part of it by car."'),
      beat('who', 'Who, and why', 0.17, 'Whose doing it was, by their job and not their name, when, and the small ordinary reason they did it. Make up nothing they said.'),
      beat('mechanism', 'Because of how it works', 0.22, 'The event unfolds by the subject\'s own rule, and the rule is named as it does.'),
      beat('size', 'How far it went', 0.16, 'The true scale of it, on something you can see.'),
      beat('payoff', 'And yours', 0.18, 'The same rule in the viewer\'s own life, today, with its real figure or its real name.'),
      beat('after', 'Back to them', 0.13, 'The person in the tale, seeing what they have done. A picture, few words or none.')
    ]
  }),
  'said-straight': shape({
    id: 'said-straight', name: 'Said straight: the most absurd true thing about it, taken literally from start to end',
    suits: ['how-why', 'general'], leads: ['thing', 'you', 'bystander'], tones: ['funny', 'wonder', 'warm', 'tense'],
    factual: true,
    hook: 'The most absurd true thing about the subject, as a flat statement of twelve words or fewer ("Every hole in your toast is a fungus fart."). The picture takes it literally.',
    beats: [
      beat('claim', 'The absurd truth', 0.13, 'Say it flat, as if everybody knew. The picture shows exactly that happening.'),
      beat('real', 'It really is', 0.15, 'What the thing is, seen so close that it becomes a creature, a crowd or a machine with a job.'),
      beat('scale', 'How much of it', 0.17, 'Its size, number, speed or age, beside something the viewer can hold in their head.'),
      beat('how', 'What it does', 0.24, 'How it works, in order, one step to a line. Somebody hearing it once could repeat it.'),
      beat('turn', 'What becomes of it', 0.14, 'The part nobody thinks about: what happens to it next, or what it was for all along.'),
      beat('payoff', 'The first line again, bigger', 0.17, 'The opening claim comes back and has grown. It is the line people repeat, so stop there.')
    ]
  }),
  'caught-in-it': shape({
    id: 'caught-in-it', name: 'Caught in it: it happens to someone at the worst moment, and we go in to see why',
    suits: ['how-why', 'general'], leads: ['person', 'you', 'beginner'], tones: ['funny', 'tense', 'warm', 'wonder'],
    factual: true,
    hook: 'What is really happening, as a flat picture ("Every hiccup is a tiny door slamming in your throat.").',
    beats: [
      beat('claim', 'What is really happening', 0.13, 'One flat line and the inside of the thing, enormous, doing it.'),
      beat('moment', 'The worst moment', 0.13, 'Pull out to whoever it is happening to, and what they are in the middle of. One line; the picture does the rest.'),
      beat('how', 'Step by step, in there', 0.3, 'Inside again: each cause knocks over the next, one step to a line, each part a thing with a job. The last step lands on them, outside.'),
      beat('further', 'The strange part', 0.14, 'The true thing about it that sounds made up.'),
      beat('payoff', 'What to do', 0.17, 'What helps, and why it works, tried by them there and then.'),
      beat('after', 'It gets out', 0.13, 'They make it through, and it has moved on to somebody else. A few words, or none.')
    ]
  }),
  'keep-counting': shape({
    id: 'keep-counting', name: 'Keep counting: something small, and what it has turned into every time we look back',
    suits: ['how-why', 'general'], leads: ['person', 'helper', 'thing'], tones: ['warm', 'wonder', 'tense', 'funny'],
    factual: true,
    hook: 'One small thing somebody does, and a question about it the viewer will get wrong.',
    beats: [
      beat('ask', 'The small thing', 0.16, 'Who, what, how much, and the question.'),
      beat('first', 'It hardly moves', 0.2, 'The first step, smaller than anybody would guess, and the rule that makes it grow, shown on the thing itself. Name the subject.'),
      beat('later', 'Look again', 0.18, 'The same spot, the same thing, much later. A life goes past around it.'),
      beat('far', 'And again', 0.18, 'The answer to the question. It is far past the guess.'),
      beat('payoff', 'The gap', 0.16, 'One line that says what is so odd about the way it got there. People repeat this one.'),
      beat('after', 'Hand it on', 0.12, 'The first picture, with somebody else about to start. It is about a person the viewer knows.')
    ]
  }),
  dare: shape({
    id: 'dare', name: 'The dare: it is happening to the viewer while they watch',
    suits: ['how-why', 'general'], leads: ['you'], tones: ['funny', 'tense', 'wonder'],
    factual: true,
    hook: 'A bet about what the viewer will feel, do or get wrong before the end ("I bet you scratch something before this video ends."). Only when the subject can really do it to them.',
    beats: [
      beat('claim', 'The bet', 0.14, 'The bet, flat. Somebody in the picture has already lost it.'),
      beat('believe', 'What you would think', 0.16, 'The sensible guess about how it works, and the everyday moment that spoils it.'),
      beat('how', 'What it is really for', 0.26, 'How it works, in order, one step to a line, on the body or the thing itself.'),
      beat('further', 'It gets worse', 0.16, 'The strange true part that makes the bet a safe one.'),
      beat('spread', 'It spreads', 0.13, 'The people in the picture give in, one after another.'),
      beat('payoff', 'Well?', 0.15, 'One short question back to the viewer. Everybody in the picture is looking at them.')
    ]
  }),
  'if-it-happened': shape({
    id: 'if-it-happened', name: 'If it happened: the thing people dread or believe, and what would really happen to you',
    suits: ['how-why', 'general', 'product'], leads: ['you', 'person'], tones: ['tense', 'warm', 'wonder', 'funny'],
    factual: true,
    hook: 'What people are afraid of or sure about, turned round in one sentence ("If both engines quit, your plane wouldn\'t drop."), or two true things that should not go together ("This cat is terrified, and she\'s purring.").',
    beats: [
      beat('claim', 'It would not', 0.13, 'The moment itself, with somebody in the middle of it, and the line that turns it round.'),
      beat('instead', 'What happens instead', 0.16, 'What they would see next, with one real figure or one real sign.'),
      beat('how', 'So what is doing that?', 0.28, 'They look closer. How it works, in order, one step to a line.'),
      beat('proof', 'You can see it', 0.15, 'Where the viewer could check it with their own eyes.'),
      beat('payoff', 'What that makes it', 0.15, 'What the thing really is, in one line, now that they know.'),
      beat('after', 'Next time', 0.13, 'What to look at or do the next time they are there. The person from the first picture, no longer gripping anything.')
    ]
  }),
  'really-is': shape({
    id: 'really-is', name: 'What it really is: the true thing about it, said first, and who has to live with that',
    suits: ['how-why', 'general', 'product'], leads: ['you', 'person', 'helper'], tones: ['funny', 'wonder', 'warm', 'tense'],
    factual: true,
    hook: 'The most uncomfortable or most unlikely true thing about the subject, said flat out to someone who is enjoying it.',
    beats: [
      beat('truth', 'The true thing', 0.15, 'Say it first. Someone in the picture is happily doing the very thing it spoils.'),
      beat('normal', 'What it should be', 0.17, 'The same thing when nobody has been near it: calm, and not what they expected.'),
      beat('mechanism', 'Then this happens', 0.24, 'What turns one into the other, done to the subject on screen by somebody ordinary, and named once.'),
      beat('backwards', 'So it is the other way round', 0.17, 'What everyone does about it, and why that is backwards.'),
      beat('payoff', 'What to do, and who will not', 0.16, 'The one thing that helps, and the person in the scene who is plainly not going to.'),
      beat('after', 'The look', 0.11, 'Everybody else finds out. A picture; few words or none.')
    ]
  }),
  'one-comparison': shape({
    id: 'one-comparison', name: 'One comparison: the subject is really this other thing, pushed until it pays',
    suits: ['how-why', 'general', 'product'], leads: ['you', 'thing', 'person'], tones: ['funny', 'wonder', 'warm', 'tense'],
    factual: true,
    hook: 'Say the comparison flat out as a fact, at its strangest, with someone standing in the middle of it.',
    beats: [
      beat('claim', 'It is this', 0.14, 'The subject is that other thing. One line, no "like" and no "imagine". Someone in the picture has something riding on it.'),
      beat('fits', 'It fits', 0.2, 'The first way it is true. The viewer nods.'),
      beat('grows', 'It keeps fitting', 0.24, 'The part of the subject nobody notices is the part of the other thing everybody knows. This is where the mechanism is.'),
      beat('real', 'Back to the real one', 0.16, 'The same thing said of the real subject, with its real figure or its real name.'),
      beat('payoff', 'So that is what it does to you', 0.15, 'The comparison turns and lands on the viewer or the lead: what it has been doing to them all along.'),
      beat('after', 'One last look', 0.11, 'The other thing again, having the last word in a picture.')
    ]
  }),
  'bad-plan': shape({
    id: 'bad-plan', name: 'The bad plan: a confident wrong idea, followed all the way',
    suits: ['general', 'how-why', 'product'], leads: ['old-hand', 'beginner', 'helper', 'you'], tones: ['funny', 'tense'],
    hook: 'Open in the middle of the plan, on the strangest thing it has made them do, told as though it were sensible.',
    beats: [
      beat('scene', 'Mid-plan', 0.13, 'The plan already running, at its most specific. No introduction.'),
      beat('logic', 'Why it made sense', 0.18, 'Their reasoning, fairly. The viewer should half agree.'),
      beat('commit', 'They double down', 0.26, 'It starts to go wrong, and they fix it with more of the same.'),
      beat('worse', 'The price', 0.15, 'What it now costs them, in the thing they wanted at the start.'),
      beat('payoff', 'The one thing they had backwards', 0.16, 'The real rule arrives as an event, not a lesson.'),
      beat('after', 'What they keep', 0.12, 'They change one thing. They stay proud of the wrong part.')
    ]
  }),
  'own-doing': shape({
    id: 'own-doing', name: 'Their own doing: somebody set it going with one small, sure-of-itself choice, and it is still going',
    suits: ['how-why', 'general'], leads: ['helper', 'person', 'beginner', 'old-hand'], tones: ['funny', 'tense', 'warm'],
    hook: 'Somebody already paying an absurd price for something tiny, and it is due tonight. Say the price flat, as if it were normal.',
    beats: [
      beat('trouble', 'The price so far', 0.16, 'Who it is, what they have to do by when, and the most absurd thing it has cost them already.'),
      beat('choice', 'How it began', 0.22, 'The small thing they promised, borrowed, skipped or put off, and why it sounded harmless. Then the subject by name and its own rule, in one plain line and nothing else in it.'),
      beat('worse', 'What goes next', 0.18, 'What it cost the first time, what it costs now and what goes tonight, short, each one a thing you could see carried out of the door. They still think it is manageable.'),
      beat('size', 'Where it ends', 0.15, 'The one enormous true thing about the subject, in a single line, measured in something the viewer owns, earns or remembers. Never a share for every person in a country.'),
      beat('payoff', 'Asking the wrong person', 0.2, 'They go to the one they were trying to impress, or to hide it from. The answer is the same rule again, said out loud by that person, calmly.'),
      beat('after', 'Still going', 0.09, 'No words. One picture that shows who has won.')
    ]
  }),
  'small-ask': shape({
    id: 'small-ask', name: 'The small ask: each reasonable step makes the next one necessary',
    suits: ['general', 'how-why', 'product'], leads: ['helper', 'bystander', 'beginner'], tones: ['funny', 'tense', 'wonder'],
    hook: 'A tiny, ordinary request, next to a glimpse of how far it will go.',
    beats: [
      beat('ask', 'The ask', 0.14, 'Someone wants one small thing. Say who for.'),
      beat('first', 'Step one', 0.16, 'It works, almost. The leftover problem is the next step.'),
      beat('second', 'So then', 0.2, 'Each step is caused by the last and is bigger to look at. This is where the mechanism multiplies.'),
      beat('third', 'And so', 0.22, 'The size of it is now out of proportion. Nobody in it has done anything unreasonable.'),
      beat('payoff', 'The ask, answered', 0.16, 'They get the small thing, or see why they never could.'),
      beat('after', 'One more thing', 0.12, 'The person who asked has not noticed any of it.')
    ]
  }),
  'who-did-it': shape({
    id: 'who-did-it', name: 'Who did it: something is missing or broken, and the culprit is the mechanism',
    suits: ['general', 'how-why', 'product'], leads: ['bystander', 'person', 'old-hand'], tones: ['funny', 'tense', 'wonder'],
    hook: 'The damage first, with one detail that does not add up.',
    beats: [
      beat('damage', 'The damage', 0.14, 'What is gone or broken, whose it was, and the detail that does not fit.'),
      beat('blame', 'The obvious suspect', 0.2, 'Who everyone blames, with a decent reason.'),
      beat('clue', 'The clue', 0.22, 'A real, checkable sign that clears them. The viewer can see it.'),
      beat('trap', 'Catch it in the act', 0.16, 'Someone waits, watches or repeats it.'),
      beat('payoff', 'The culprit', 0.17, 'It was there in the first picture, in plain sight and unremarked. Show it doing it.'),
      beat('after', 'Case closed', 0.11, 'What becomes of the wrongly accused, or the culprit doing it again.')
    ]
  }),
  'before-midnight': shape({
    id: 'before-midnight', name: 'Before midnight: one job, one clock, the subject in the way',
    suits: ['general', 'how-why', 'product'], leads: ['person', 'helper', 'beginner', 'you'], tones: ['tense', 'funny', 'warm'],
    hook: 'The deadline and what is lost if they miss it, while they are already late.',
    beats: [
      beat('clock', 'The clock', 0.14, 'What must be done, by when, and what they lose otherwise.'),
      beat('block', 'In the way', 0.2, 'The subject stops them, by doing exactly what it always does.'),
      beat('try', 'The shortcut', 0.22, 'They try what anyone would. It costs them time.'),
      beat('last', 'Almost out of time', 0.16, 'One option left, and it depends on understanding the thing.'),
      beat('payoff', 'It works, or it does not', 0.17, 'Resolve it in one action. No narrated relief.'),
      beat('after', 'Afterwards', 0.11, 'Where they are when the clock stops, and what they have left.')
    ]
  }),
  'day-it-stopped': shape({
    id: 'day-it-stopped', name: 'The day it stopped: take the thing away and follow one person',
    suits: ['how-why', 'general', 'product'], leads: ['person', 'bystander', 'thing'], tones: ['wonder', 'funny', 'tense'],
    hook: 'The first small sign that something everyone relies on has stopped, noticed by one person. The subject is in the line; that it has stopped is not.',
    beats: [
      beat('sign', 'The first sign', 0.14, 'One person notices one odd thing. Name the subject in passing; do not say that it is what has stopped.'),
      beat('spread', 'It spreads', 0.24, 'Two or three consequences in order, each caused by the last, each nearer to them.'),
      beat('want', 'What they needed today', 0.16, 'The one thing they had planned, now impossible.'),
      beat('turn', 'What they all share', 0.18, 'They see what everything that failed has in common, and where to look. Keep what it was for the next beat.'),
      beat('payoff', 'What it was', 0.17, 'Say or show what had stopped, and bring it back in one picture: the place of the first sign, now read differently.'),
      beat('after', 'Nobody else noticed', 0.11, 'They are the only one who looks at it twice.')
    ]
  }),
  'getting-away': shape({
    id: 'getting-away', name: 'Getting away with it: somebody is happily enjoying what the problem costs you, right now',
    suits: ['product', 'general'], leads: ['you', 'person', 'old-hand'], tones: ['funny', 'plain', 'tense', 'warm'],
    hook: 'One flat sentence with the grudge the viewer already has: who is enjoying what, and what they have not done ("Dinner was lovely, and nobody has paid you back."). No set-up, no question.',
    beats: [
      beat('grudge', 'The grudge', 0.16, 'Somebody is enjoying what you did, or what the problem costs you, this minute. The viewer is on your side before the line ends.'),
      beat('fair', 'To be fair', 0.17, 'Your own part in it, as people admit it to a friend: the hard thing you do without blinking beside the easy one you put off ("You\'ll drive an hour to help them move, but you won\'t send one text about the forty dollars."). This is the line they send to somebody.'),
      beat('use', 'What it does', 0.27, 'The product in real use, in the order it happens, on something from the scene. Only what the brief says it does, and what you still do yourself.'),
      beat('spared', 'What you are spared', 0.17, 'The part you would have hated, done without you.'),
      beat('terms', 'The terms', 0.09, 'The price and the limit the brief gives, hung on something in the scene and never read out like a tag. Leave it out when the brief gives none.'),
      beat('payoff', 'Caught', 0.14, 'Back in the first picture, one thing changed: the person enjoying it finds out. The one action, when the brief asks for one, is part of this.')
    ]
  }),
  'doubter-test': shape({
    id: 'doubter-test', name: 'The doubter: someone sure it will not work puts it to the test',
    suits: ['product', 'general'], leads: ['sceptic'], tones: ['plain', 'funny', 'tense', 'warm'],
    hook: 'The doubt, said as strongly as the viewer would say it, with what is riding on it.',
    beats: [
      beat('doubt', 'The doubt', 0.15, 'A doubt the viewer already has about this kind of thing, and what they will do if they are wrong. Never a worry nobody had.'),
      beat('rules', 'Their rules', 0.17, 'They set the test, and make it harder than it needs to be.'),
      beat('test', 'The test', 0.3, 'Real use, in order, uncut where it counts. Only what the brief says it can do.'),
      beat('catch', 'The bit it cannot do', 0.12, 'One honest limit from the brief, or the part they still have to do themselves. Leave it out when the brief gives none; never invent one.'),
      beat('payoff', 'The result', 0.16, 'What is on the screen or the table at the end, plainly.'),
      beat('after', 'The debt', 0.1, 'They pay up, in a way that fits them. Then the one action, when the brief asks for one.')
    ]
  }),
  'still-remembered': shape({
    id: 'still-remembered', name: 'Still remembered: one small act, and what it turned out to be worth',
    suits: ['sensitive', 'general'], leads: ['person', 'helper'], tones: ['warm', 'plain'],
    hook: 'An ordinary object somebody has kept, or a habit they still have. Do not say why.',
    beats: [
      beat('kept', 'What they kept', 0.16, 'The object or the habit, now, close. Whose it is and that they will not part with it.'),
      beat('then', 'Back then', 0.22, 'The day it belongs to, from the side of someone who did not know what to do.'),
      beat('act', 'What they did anyway', 0.24, 'One small, slightly clumsy act or sentence, in full. It must be something the viewer could do today.'),
      beat('missed', 'What they thought of it', 0.16, 'They believed it was not enough, or the wrong thing.'),
      beat('payoff', 'What it was', 0.22, 'Back to the object. The person it was for says or shows what it was to them, in few words.')
    ]
  }),
  'walk-with': shape({
    id: 'walk-with', name: 'Walk with them: one person, one hard stretch, what comes next',
    suits: ['sensitive', 'general'], leads: ['person', 'helper', 'you'], tones: ['warm', 'plain'],
    hook: 'One true, small thing about the moment they are in, said without drama. No statistic, no warning.',
    beats: [
      beat('here', 'Where they are', 0.17, 'The room, the hour, the thing in their hands. Name no feeling for them.'),
      beat('known', 'What nobody told them', 0.2, 'The one thing worth knowing now, plainly.'),
      beat('step', 'The next step', 0.26, 'What to do or expect next, small enough to do today.'),
      beat('company', 'Who is beside them', 0.17, 'The person or service that helps. Real ones only, from the brief.'),
      beat('payoff', 'A little further on', 0.2, 'The same person or place, one thing changed. Hope only as far as it is true.')
    ]
  })
});

export const STORY_SHAPE_IDS = Object.freeze(Object.keys(STORY_SHAPES));
export const FACTUAL_SHAPE_IDS = Object.freeze(STORY_SHAPE_IDS.filter((id) => STORY_SHAPES[id].factual));
// A topic that asks how or why: whoever watches should come away knowing.
export const ASKS_WHY = /\b(?:how|why|what (?:is|are|causes|makes|happens))\b/i;

/** A small seeded generator (xmur3 into mulberry32): the same seed always deals the same hand. */
export function seededRandom(seed) {
  let h = 1779033703 ^ String(seed).length;
  for (const char of String(seed)) { h = Math.imul(h ^ char.codePointAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = (Math.imul(h ^ (h >>> 16), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Subjects where a joke or a cliffhanger would be at someone's expense. Words only: a brief can be sensitive with none of them, so the writer judges too.
const SENSITIVE = /\b(cancer|tumou?rs?|chemo\w*|terminal(?:ly)? ill\w*|palliative|hospice|dementia|alzheimer'?s|miscarriage|stillbirth|infertility|suicid\w*|self[- ]harm\w*|overdos\w*|addict\w*|rehab|depress(?:ion|ed)|eating disorders?|anorexia|bulimia|panic attacks?|ptsd|grie(?:f|ving)|bereave\w*|funerals?|dying|death of (?:a|my|your|their|his|her) \w+|after someone dies|(?:mum|mom|dad|mother|father|parent|husband|wife|partner|brother|sister|son|daughter|child|baby|friend|grandad|grandpa|grandma|nan|dog|cat|pet)s?\b[^.?!]{0,20}\b(?:died|dies|has died|passed away)|abus(?:e|ed|ive)|assault\w*|domestic violence|rape\w*|traffick\w*|genocide|refugees?|war crimes?|massacre|(?:had|having|after) a (?:stroke|heart attack)|bankrupt\w*|foreclos\w*|evict\w*|debt collectors?|redundanc\w*|laid off|lost (?:his|her|their|your|my) (?:job|home|baby|child))\b/i;
const PRODUCT = /\b(launch(?:es|ing)? (?:our|my|the|a|an)|our (?:new )?(?:app|product|tool|platform|service|software|store|range)|product (?:demo|launch|tour)|demo of|new feature|free trial|sign ?ups?|pre-?order|waitlist|introduc(?:e|es|ing) (?:our|the|a))\b/i;
export const TOPIC_KINDS = Object.freeze(['general', 'product', 'sensitive']);

/**
 * What kind of topic this is: {kind, why}. "sensitive" wins over "product"; an
 * explicit kind wins over both. The word that decided is in why, so a wrong
 * call is easy to see and to override (--topic-kind).
 */
export function topicKind(topic, { kind = null, product = false } = {}) {
  if (kind) {
    if (!TOPIC_KINDS.includes(kind)) throw new Error(`--topic-kind must be ${TOPIC_KINDS.join(', ')}; got ${kind}`);
    return { kind, why: '--topic-kind' };
  }
  const text = String(topic ?? '');
  const sensitive = SENSITIVE.exec(text);
  if (sensitive) return { kind: 'sensitive', why: `the brief says "${sensitive[0]}"` };
  if (product) return { kind: 'product', why: 'the video sells or shows a product' };
  const sells = PRODUCT.exec(text);
  if (sells) return { kind: 'product', why: `the brief says "${sells[0]}"` };
  return { kind: 'general', why: 'nothing in the brief is about hardship or a product' };
}

// A brief that asks to be taught, in so many words, gets the plain explainer.
const LESSON = /\b(lesson|lecture|tutorial|course|curriculum|revision|exam|syllabus|class(?:room)?|walkthrough|step[- ]by[- ]step|textbook|students?)\b/i;

/**
 * The story shape for a short "how does it work" or "why does it" topic, or
 * null when the brief asks for a lesson. The brief itself is the seed, so one
 * topic always plans the same way and different topics do not all come out as
 * the same shape. A sensitive topic walks with someone.
 */
export function everydayShape(topic) {
  if (LESSON.test(String(topic ?? ''))) return null;
  const { kind } = topicKind(topic);
  if (kind === 'sensitive') return 'walk-with';
  // A true tale rests on something that happened, which somebody has to look up first.
  const pool = FACTUAL_SHAPE_IDS.filter((id) => id !== 'true-tale');
  return pool[Math.floor(seededRandom(String(topic).trim().toLowerCase())() * pool.length)];
}
