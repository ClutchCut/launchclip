# Script variations: three different scripts, then pick one

<!-- Generated from kit/core/script-variations.mjs by scripts/sync-skills.mjs. Do not edit by hand; run `npm run skills:sync`. -->

The default for a video of 90 s or less. Before any voice or picture is made, write three whole scripts that differ in kind, have them checked and read by someone who did not write them, and let the person pick. You need no model key: you are the writer.

Skip it when the person gives you their script, when they ask for one plain explanation, or for long form. `--count 1` plans a single one.

## Steps

1. **Deal.** `launchclip script variations "<topic>" --out <project>`. It writes `scripts/PLAN.json` and `scripts/WRITE.md`: six kinds of script, each with its own shape, tone and somebody to follow, chosen so that recent ones are not repeated. Useful flags: `--tone funny` (or warm, tense, wonder, plain), `--duration 30`, `--count 3`, `--seed <any word>` for another hand, `--brief <file>` for facts, `--topic-kind product` when it sells something and the topic does not say so.
2. **Pitch six, write three.** Try two or three first lines for every kind dealt, keep the three ideas you would stop for, and leave the rest: having to write an idea because it was dealt is how a set gets its worst script. Follow `scripts/WRITE.md` and save `scripts/VARIATIONS.json` in the shape it shows. Do the sums there as expressions; never work a figure out in your head.
3. **Check.** `launchclip script variations check <project>`. It works out the sums and finds what a rule can find: a beat that changes nothing, a payoff given away, a story with nobody at stake early, a picture that is a slide, a figure nobody can trace, a script too long, two scripts too alike. Rewrite what it names. After two rewrites a script that still fails is dropped with its reason, and the check deals you a spare of a different kind.
4. **Have it read.** When the rules pass, the check writes `scripts/READER.md`: the scripts alone, shuffled, with none of your notes. Give that file, and nothing else, to a reader with a fresh context (a sub-agent, or another session). Never answer it yourself: you know what you meant. Save its answer as `scripts/READER.json` and run the check again. It compares what the reader saw with what you intended: a reader who lost the thread, or would not send it to anybody, sends the script back.
5. **Show the person.** `scripts/SCRIPTS.md` has the scripts that passed. Send all of them, the one-line idea first, with the reader's doubts in one line each, and ask which one. Say that the reader is a judgement, not audience data. Then stop.
6. **Keep the pick.** `launchclip script variations pick <project> <letter>` writes `SCRIPT.json` and `ANGLE.json`. Build the storyboard from its pictures: each beat's `see` is the frame, `thread` is the prop that must be recognisable every time, and every `small_print` goes on screen. `launchclip make --script <project>/SCRIPT.json` does the same without you.

With a model key, `launchclip script variations "<topic>" --model provider:model` does steps 1 to 5 itself (paid), and `launchclip make "<topic>" --script-variations 3` goes on with the script its reader put first.

## Tone

Not every topic is funny, and not every video is a story. A topic about illness, grief, debt or violence is written warm or plain, and asking for funny there is refused with the reason. A product gets one script in every set that starts from what the viewer is already cross about and shows the product settling it. Judge this yourself too: the command goes by words, and a brief can be sensitive without them (`--topic-kind sensitive`).

- `funny`: Funny. The laugh comes from what someone wants and how seriously they take it, never from a wisecrack added on top. Every sentence would still be true if nobody laughed.
- `warm`: Warm. Someone is trying for another person, and one small act shows it. Never name the feeling, and stop one line before it turns sweet.
- `tense`: Tense. The viewer knows what will be lost and can see it coming before the person does. Short lines near the end, one held silence, no exaggeration.
- `wonder`: Wonder. An ordinary thing turns out to be stranger than anyone in it realises. Let scale do it: very near, very large, very long. No "mind-blowing".
- `plain`: Plain and kind. Say what is so and what to do next, as a steady friend would. No joke, no cliffhanger, no urgency.

### What makes a funny one funny

Each funny story runs on one of these from start to end. A funny explanation needs none: take one absurd true fact literally and follow it. Adding jokes to either does not work.

- `straight-face`: The narrator reports something ridiculous as ordinary news and never notices. The picture is the ridiculous part; the voice is calm and exact. It fails when the narrator winks, exaggerates or says it is funny.
- `total-commitment`: Someone does a slightly wrong thing with complete dedication: kit, ritual, a name for it. Each time we see them they are further in. It fails when they are stupid. They are not: they are sure.
- `petty-rivalry`: Two people keep score over something far too small. The scoreboard is a real object in the scene and it changes hands. It fails when they insult each other. They stay polite, which is worse.
- `confident-expert`: The person explaining is wrong, and the thing they are explaining quietly proves it behind them. They never turn round until the end. It fails when the viewer cannot see the proof in the picture without being told.
- `wrong-size`: A tiny problem gets an enormous ceremony, or an enormous one gets a shrug and a sticky note. Hold that wrong size with total consistency. It fails when everything is big. One thing is the wrong size and all the rest is normal.
- `one-too-many`: Two reasonable things, then a third that follows from them and should not. Do it once in words and once more, bigger, in the picture alone. It fails when the third thing is random. It must follow.
- `polite-disaster`: It goes badly wrong and everyone keeps their manners. The gap between what is happening and what is said is the joke, and the gap widens. It fails when somebody shouts. Nobody may shout.

## Shapes

These are script skeletons too (references/script-formats.md lists their beats), so `--skeleton two-roads` works with `make`.

**Led by a fact**, with no plot: for a topic that asks how or why. In blind readings these did better than most invented stories, which readers found slow and hard to follow.

- `true-tale`: A true tale: something that really happened, and it is the subject in disguise. First line: What really happened, at its most unlikely, in one flat sentence that already uses a word from the subject.
- `said-straight`: Said straight: the most absurd true thing about it, taken literally from start to end. First line: The most absurd true thing about the subject, as a flat statement of twelve words or fewer ("Every hole in your toast is a fungus fart."). The picture takes it literally.
- `caught-in-it`: Caught in it: it happens to someone at the worst moment, and we go in to see why. First line: What is really happening, as a flat picture ("Every hiccup is a tiny door slamming in your throat.").
- `keep-counting`: Keep counting: something small, and what it has turned into every time we look back. First line: One small thing somebody does, and a question about it the viewer will get wrong.
- `dare`: The dare: it is happening to the viewer while they watch. First line: A bet about what the viewer will feel, do or get wrong before the end ("I bet you scratch something before this video ends."). Only when the subject can really do it to them.
- `if-it-happened`: If it happened: the thing people dread or believe, and what would really happen to you. First line: What people are afraid of or sure about, turned round in one sentence ("If both engines quit, your plane wouldn't drop."), or two true things that should not go together ("This cat is terrified, and she's purring.").
- `really-is`: What it really is: the true thing about it, said first, and who has to live with that. First line: The most uncomfortable or most unlikely true thing about the subject, said flat out to someone who is enjoying it.
- `one-comparison`: One comparison: the subject is really this other thing, pushed until it pays. First line: Say the comparison flat out as a fact, at its strangest, with someone standing in the middle of it.

**Stories**, for everything else, and the last two pitches of a how or why set, because one beats every fact when people bring the subject on themselves: a decision, a feeling, a product, how to do something with other people in it.

- `two-roads`: Two roads: same start, one different choice, meet again. funny, warm, tense. For general, how-why topics.
- `star-is-a-thing`: The star is a thing: a profile of the object that does the work. funny, wonder, warm. For general, how-why, product topics.
- `bad-plan`: The bad plan: a confident wrong idea, followed all the way. funny, tense. For general, how-why, product topics.
- `own-doing`: Their own doing: somebody set it going with one small, sure-of-itself choice, and it is still going. funny, tense, warm. For how-why, general topics.
- `small-ask`: The small ask: each reasonable step makes the next one necessary. funny, tense, wonder. For general, how-why, product topics.
- `who-did-it`: Who did it: something is missing or broken, and the culprit is the mechanism. funny, tense, wonder. For general, how-why, product topics.
- `before-midnight`: Before midnight: one job, one clock, the subject in the way. tense, funny, warm. For general, how-why, product topics.
- `day-it-stopped`: The day it stopped: take the thing away and follow one person. wonder, funny, tense. For how-why, general, product topics.
- `getting-away`: Getting away with it: somebody is happily enjoying what the problem costs you, right now. funny, plain, tense, warm. For product, general topics.
- `doubter-test`: The doubter: someone sure it will not work puts it to the test. plain, funny, tense, warm. For product, general topics.
- `still-remembered`: Still remembered: one small act, and what it turned out to be worth. warm, plain. For sensitive, general topics.
- `walk-with`: Walk with them: one person, one hard stretch, what comes next. warm, plain. For sensitive, general topics.

## Openings and endings, for a story

- Opens `result-first`: The odd result first, with the reason held back. The viewer can see what happened and not how.
- Opens `mid-disaster`: Already going wrong. We arrive in the second it slips, with no run-up.
- Opens `said-aloud`: Somebody says one thing out loud to somebody else, and it is the wrong thing to say.
- Opens `strange-picture`: A picture nobody can place, and a line that says something simple and true about it.
- Opens `small-confession`: The narrator or the lead owns up to something small and specific.
- Opens `claim-to-beat`: A flat claim somebody in the scene is ready to bet on. The bet has a price.
- Opens `wrong-reaction`: Everybody reacts to something in the wrong way: too calm, too proud, too pleased.
- Ends `gag-comes-home`: The thing that ran through it returns for the last time, changed by what happened.
- Ends `silent-look`: No words over the last picture. A look, a hand or an object finishes it.
- Ends `tables-turn`: The one who was winning is now where the other one started.
- Ends `price-paid`: Someone pays up: a bet, a favour, a promise, in a way that fits them.
- Ends `last-word`: Whoever was most sure of it gets the last word, and is still wrong about one thing.
- Ends `back-to-the-start`: The first picture again, one thing different. The last line runs into the first, so it loops. End on a whole sentence that makes sense to someone who never sees the start again.
- Ends `does-it-again`: They have learned the lesson and immediately do the next thing wrong.

## Rules for every script

- Clock: 35 s at 150 words a minute. That is 84 words with nothing held (the short breath between lines is already taken off), and 2.5 fewer for every second in `hold` (a picture with no words). The check lets a script run a second or so over. The beats' seconds are a guide to weight, not room to fill.
- Start from the truth. `truth.fact` is the most surprising true thing the script has, in 20 words or fewer; somebody says it in plain words (`truth.said`). Disgusting, enormous or absurd, and said flat, beats any plot you can invent. If you could swap the subject for another and keep the script, start again.
- The first line does one job: one thing, one odd fact about it, in words that need no working out. A bet, a relationship, an occasion and a lesson in the same line is four jobs, and the viewer has gone. By the end of the second line a stranger can say what the video is about.
- (Scripts led by a fact) Explain it properly. Somebody who watched once could explain it to a child at dinner, and get it right. Every line is the next step, one idea and one picture to a line, in full sentences that follow from each other. If a line could be left out and the rest still made sense, leave it out. Nothing stops it once it is moving: no aside, however good (where the word comes from, what to look for on your statement), and no worked example that starts again from the beginning.
- (Scripts led by a fact) No plot. The person or thing we follow lives through it in the pictures and gets a line of the voice at most: the groom who hiccups, the boy in the pool who has not moved. Nobody has a bet, a rival or a secret. When it feels clever and crowded, cut the cleverest part.
- (Scripts led by a fact) Every picture takes its line literally and goes one step further. The parts of the thing become things with a job, big enough to follow: vocal cords are saloon doors, sunscreen is a field of tiny fielders, yeast cells swallow sugar cubes. Keep to one such idea for the whole script and let it develop.
- (Scripts led by a fact) Each script in the set explains the subject through a different fact and a different picture idea. List the strangest true facts first (`inventory`) and give each script its own.
- (Scripts that are stories) Someone, now: by 5 s (the first 13 or so words, or the first picture) we have seen or heard who this happens to, what they want and what they lose without it. `lead.name` is what that line or picture calls them, in the same words. Quote the words that do it in `stake.quote`; the voice should get there too, not only the picture. "Everyone wants to save money" is not someone.
- (Scripts that are stories) The subject does it to them. What goes wrong goes wrong by the subject's own rule, a little worse each time, and one line says that rule so plainly that a child could use it ("every hour you skip, you owe"). If the trouble would be the same without the subject, it is the wrong story.
- (Scripts that are stories) One thing happens. The script is the one-line idea told properly, and nothing else: one place or two, two named people at most, no second plot, no detail that needs its own explanation. If you could take the person out and keep the script, it is a lecture: start again.
- (Scripts that are stories) In order. Tell it from where it starts. One jump in time at most, and the line that jumps says so ("six weeks ago"). Never open on the end, go back, and then skip about.
- (Scripts that are stories) Hold the payoff back. Put the words that would give it away in `payoff.keep_back`, and use none of them earlier, in a line, a picture or the title. The opening may show the odd result; it may not explain it.
- (Scripts that are stories) One thread, not three. One thing (`thread.thing`) returns at least three times and is different each time: bigger, in the wrong hands, broken, wearing something. That is the running gag, or the thing that tightens. Call it by exactly the same word in the line or the picture of every beat it is in ("mower" is not "lawnmower"). Never the subject itself, which every script in the set has.
- Eyes shut, it still works. The voice alone carries it. A viewer who missed a picture loses a laugh, never the thread. Read only the `say` lines in order to somebody; if they ask "wait, who?" or "why?", fix the line.
- Every beat changes something: how close we are, how big it has got, who is ahead, what we believe, what is broken. `change` says it as "from … to …".
- One line people repeat. Somewhere there is a line somebody would say at work tomorrow, word for word: the absurd truth in its plainest form, or a small thing everybody does and nobody admits. Give it a beat of its own, near the end, and nothing after it that dilutes it.
- Give the way out as much room as the trouble. A fix, what it did and how it ended crammed into the last line is three lines, and the ending is lost. When there is no room, cut the trouble shorter.
- One new thing to a line: a new person, a jump in time or a rule. Two of those in one line and the viewer is lost.
- Two figures to a line at most. A line with a rule, a first amount and a last amount in it is three lines. Keep the one that makes them gasp and let the picture or the small print carry the rest.
- We always know who is talking. A quoted line names its speaker in the same sentence, and the narrator never answers somebody in the scene.
- One detail only this topic has: a real, checkable, slightly surprising one that the script turns on (`only_here`). Not a number anyone could swap.
- Pictures, not slides. Each `see` is one moment that fills the frame, told so fully that an artist could draw it without asking: who or what, doing what, where, how close, what moves and on which word. No chart, icon, split list, title card or person talking to camera as the picture. A figure sits on something real: a tag, a receipt, a till.
- Drawable. Every picture will be drawn or built, not filmed: one place, one or two people at most, one main object, one clear action you could mime. A crowd, a subtle facial expression or a long camera move will not survive.
- The picture adds. The line says what happened; the picture shows the part that makes it funny, sad or strange. At least one beat (`silent`) carries its joke or its feeling with the sound off.
- Say it the way one person tells it to a friend at a table, start to finish. Contractions, names, verbs; mostly whole sentences of 8 to 16 words that join up, with a very short one where it lands. A line somebody in the scene says is said to somebody ("So he told her"). No "imagine", "did you know", "here's the thing", "plot twist", "spoiler".
- Never explain the joke, name the feeling or state the moral.
- Kind to people. The joke is on the plan, the pride or the situation: never on someone's body, money, accent, age, illness or job. No real person, and no brand the brief does not give.
- Sums are done in code, not in your head. Put every input in `sums.inputs` with where it comes from: `brief` (the brief says it), `story` (you made it up for the script, like an age or $100 a month), `assumption` (a real-world figure you had to assume, like a rate or a price) or `known` (textbook fact, checkable). Put each result in `sums.steps` as an expression, and copy the words that say that one figure into `said`, only when they hold a number ("a bucket" does not). Round for the ear ("about seven thousand" for 7,268, "nearly five hundred" for 483). An assumption is written in full in the `small_print` of the first beat that uses a figure built on it. Plain counts that only belong to the scene (eleven cousins, ten to four) need no entry.
- Everything said about how the subject works is true, and so is a tale that is told as true. The subject behaves exactly as it does in life. An invented person inside a real event is allowed only when the small print says they are invented. Look facts up when you can, and list in `to_check` every such claim, so a person can. If you are not sure it is so, choose another.
- Invent no study, survey, customer, quote, price or statistic. A made-up person is a character, never a customer or a witness.
- `send` names one particular person who gets sent this ("the friend who will not read instructions") and why. If nobody comes to mind, the script is not finished.
- (Scripts that are stories) Not these names, which every writer reaches for: Sam, Mia, Dave, Bob, Alice, Karen, Kevin, John, Jane, Sarah, Emma, Steve, Gary, Brenda, Maya, Priya, Alex, Tom. Nor these props, unless the topic owns one: a jet ski, a piggy bank, instant noodles, avocado toast, a cat on a keyboard, a whiteboard, a light bulb, a rocket, a magnifying glass, a wizard, a superhero cape.
- The scripts in a set share the topic and nothing else: not a name, a place, an object, an opening or an ending.

## What this can and cannot tell you

The checks find scripts that cannot work. They do not find the ones people will share: only publishing does that. When a video has been out for a few days, note which script it was and how it did in `niches/TASTE.md`.
