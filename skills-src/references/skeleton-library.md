# The skeleton library: structures that make a short video worth watching

<!-- Generated from kit/core/skeleton-library.mjs by scripts/sync-skills.mjs. Do not edit by hand; run `npm run skills:sync`. -->

Every short video (90 s or less) meets the same quality rules, and when the brief fits one of the structures below, it is built on that structure too. Nothing is switched on: `launchclip make` picks a library skeleton automatically when the brief fits (`--skeleton <id>` pins one, `--skeleton none` keeps the script format's own) and records it in `SCRIPT.json` and `storyboard.json` (`"skeleton": {"id": "…"}`). `launchclip skeletons list|show|choose` prints the library. The structures are dated practitioner heuristics, not guarantees.

## The short-video rules (every video of 90 s or less)

- **Open on an image.** The scene at 0 s shows the hook's subject (a photo, object, chart, character or product scene), never a title card (`hook-title`, `motion-title`, `kinetic-words`, `section-card`, `masthead`, `glass-word`, `emphasis-caption`). A recording that opens the video counts as the image.
- **A share line.** One spoken line in the last 40% that gives a viewer a reason to send the video or comment: a surprise, a line they recognise themselves in, one small act, a grounded claim to argue with, or a takeaway worth saving. Give it the `share` role in `STORY.json`.
- **Concrete visuals.** Every beat's `visual_noun` names a thing the viewer can picture, never a bare abstraction ("the gap", "growth").
- **5 title options, scored and best first.** Score each 0-10 on curiosity (a gap that carries self-interest, never a tease), clarity (what the video is, at a glance) and match (it fits the opening image and the hook); order by 0.4 × curiosity + 0.35 × clarity + 0.25 × match, minus 3 for over 70 characters or a tease. `make` records them as `title_scores` in `SCRIPT.json`.
- **The cover is a frame of the video, not the opening.** Set `story.cover` `{text, number?, kicker?, frame}` with `frame` at the seconds of the strongest image (on a library skeleton, a frame of its key shot), never `"first"`, which would open the video on a text card. finish takes `video/cover.png` from the finished video at that frame. `cover.text` echoes the best title for the platforms that take a text cover.
- **Titles in SCRIPT.md** go under a `## Titles` heading, best first, as a table with a `Title` column or a numbered list: the structure gate and `publish.json` read them there when there is no `SCRIPT.json`.
- **The opening is drawn on frame 0.** The scene that opens the video with no transition starts at rest; what happens inside it still plays. finish measures the render: frame 0 must carry at least half the content of the frame at 1 s.
- **The key shot lands in its beat.** A library skeleton names the beats its key shot belongs to; a key-shot scene must overlap one of them (timed from the narration, else from the beat shares).

`launchclip finish` checks these in its `structure` gate (and the key shot, on a library skeleton); `launchclip cinematic-check` reads the same gate.

## Using the library on the agent path

1. **Angle, before the library.** Write `ANGLE.json` as the script formats reference's step 0 says: `crowded` (how this topic is usually done, one sentence), `inventory` (eight to twelve concrete things only this subject has), `angles` (three objects `{angle, differs}`, differing in who it happens to, where and what they want), `chosen` (the index, 0-2, of the angle the story is written on) and `feeling` for that angle. Spread the five concepts across the angles. `make` writes the same file from its script pass. With a reference, read its beats first and fit the angle to them; its beats replace the library's skeleton.
2. **Skeleton.** Only after the angle: run `launchclip skeletons choose "<brief>" --medium motion|character|footage|demo --aspect 9:16 --duration 30`, or read the table below. Never use a **blocked** skeleton: the kit cannot draw its key shot, so the video would promise a moment it never shows. No match is fine: use the script format's own skeleton and the short-video rules. A brief that names a format ("in the Case study format", a title or alias in `kit/formats/catalogue.json`) uses that format's first `backed_by` skeleton; a `(format card: <id>)` tag, copied from a studio Formats card, also sets the editing style, profile, aspect and length from `kit/recipes/<id>/recipe.json`. A card the person saved from a reference (`launchclip format list`; `launchclip format show <id>` prints it from `~/.launchclip/formats/<id>/card.json`, which wins over a starter of the same id) is built on as a reference is: its `beats` ({role, does, at}) drive the script in order, one or more sentences each, it opens with its `hook` kinds, and its `measured` pace and `borrow` notes apply; its beats replace the library's skeleton, and its id may go in `storyboard.json` `skeleton.id` (the structure gate then applies the short-video rules). It keeps no words of the original, so take none. To keep a checked reference as a card: `launchclip format save <breakdown folder|id>`.
3. **Judge** in a fresh context (a subagent that sees only the brief, evidence, the skeleton and the anonymous concepts), and score `angle_freshness` and `share_strength` with the other criteria.
4. **Story.** Write `STORY.json` on the skeleton's beats, roles included.
5. **Storyboard.** Put `"skeleton": {"id": "<id>", "version": "<month>"}` in `storyboard.json`; render the key shot inside its beat.
6. **Voice.** A `human-or-premium` skeleton drafts with the free voice and says so in review: the final needs the user's own recording or an explicit premium opt-in.

## Skeletons

| Skeleton | Family | Media | Aspects | Length | Share | Voice | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `dollar-a-second` $1 a second | scale | motion | 9:16 | 20–45 s | surprise | free | ready |
| `if-it-were` If it were… | if-were | motion | 9:16 | 20–50 s | surprise | free | ready |
| `versus` X vs Y | versus | motion, demo | 9:16, 1:1 | 20–60 s | debate | free | ready |
| `nobody-tells` The hidden cost | nobody-tells | motion, footage | 9:16 | 20–60 s | useful | free | ready |
| `countdown` Countdown to number one | countdown | motion | 9:16 | 25–60 s | useful | free | ready |
| `myth-check` Myth check | myth | motion, footage | 9:16 | 20–60 s | surprise | free | ready |
| `last-time` The last time | last-time | character | 9:16 | 20–45 s | act | human-or-premium | blocked: needs pose lift |
| `pov` POV | pov | character | 9:16 | 15–40 s | identity | better | ready |
| `before-after` Before and after | before-after | demo, footage, motion | 9:16, 1:1, 16:9 | 15–60 s | useful | free | ready |
| `how-its-made` How it is made | process | footage, motion | 9:16 | 20–60 s | useful | free | ready |
| `tutorial` Tutorial | tutorial | demo, motion, footage | 9:16, 1:1, 16:9 | 20–60 s | useful | free | ready |
| `case-study` Case study | case-study | motion, footage, demo | 9:16, 1:1, 16:9 | 25–60 s | useful | free | ready |
| `levels` Levels | levels | motion, footage | 9:16, 1:1 | 20–50 s | useful | free | ready |
| `question-answer` Q&A | qa | motion, character, footage | 9:16, 1:1 | 15–50 s | useful | free | ready |
| `challenge` Challenge | challenge | character, footage, motion | 9:16 | 20–60 s | act | free | ready |
| `reaction` Reaction | reaction | motion, footage | 9:16 | 15–50 s | debate | free | ready |
| `wrong-guess` The wrong guess | versus | motion | 9:16 | 45–115 s | useful | free | ready |
| `true-absurd-story` The true absurd story | story | character, motion | 9:16 | 30–60 s | surprise | better | ready |

### `dollar-a-second`: $1 a second

- **Hook:** Second person, a personal stake in one number, and a question the viewer will answer wrong. Template: "I'll {give} you {unit} every {interval}. When {milestone}?"
- **Beats:** Stake (hook, ~14%): A personal stake in one number, as a question. → First milestone (proof, ~16%): The first milestone lands, smaller than the viewer guessed. → Keep going (rehook, ~10%): Push on to the next order of magnitude: "now keep going". → Second milestone (escalation, ~20%): The second milestone, far bigger than expected, as a concrete span of life. → Third milestone (escalation, ~18%): The third, absurd; compared with something the viewer already knows. → The gap (share, ~14%): The gap in one line the viewer will repeat at dinner. → Loop (cta_or_loop, ~8%): The last line runs back into the hook, so the video loops.
- **Key shot:** a clock or calendar racing while the stake grows beside it (`count-up`, `odometer`, `flip-clock`, `slot-roll`, `number-line`, `timeline`)
- **Opening image:** the stake as an object (a coin, a note, a counter at $1), never a title card (`count-up`, `odometer`, `flip-clock`, `stat-card`, `object-card`, `photo-scene`)
- **Share (surprise):** A comparison the viewer can repeat ("twelve days and thirty-two years apart").
- **Avoid:** a title card as the hook; a bar chart without a picturable unit; a source line held over scenes it does not cite
- **Voice:** free, quick, amused, conversational. **Sound:** normal density, long cues rare.
- **Titles:** "{unit} a second: how long until {milestone}?", "{a} vs {b} is not what you think", "How long is {milestone}, really?". **Cover:** the two milestones side by side, the gap as the headline.
- **Notes:** Works for any scale gap. Weak when the numbers are already famous: find a fresher unit than seconds.

### `if-it-were`: If it were…

- **Hook:** Rescale something huge into something the viewer lives in (a day, a football pitch, a year). Template: "If {big thing} were {familiar span}, {surprising fact}."
- **Beats:** Rescale (hook, ~14%): The rescale and its most surprising consequence, in one line. → The frame (promise, ~12%): Set the familiar span on screen: where it starts and ends. → Landmarks (proof, ~26%): Two or three landmarks placed on the span, each later than the viewer expects. → The squeeze (escalation, ~18%): Everything the viewer knows crammed into the last sliver. → Reframe (share, ~20%): What that makes us, in one line worth repeating. → Loop (cta_or_loop, ~10%): The last line runs back into the hook, so the video loops.
- **Key shot:** the familiar span (a clock, a ruler, a pitch) with the landmarks squeezed into its last sliver (`timeline`, `number-line`, `countdown`, `progress-ring`, `percent-fill`)
- **Opening image:** the familiar span itself (a clock face, a calendar), never a title card (`timeline`, `countdown`, `progress-ring`, `number-line`, `photo-scene`, `object-card`)
- **Share (surprise):** A reframe the viewer can repeat ("all of history fits in the last seconds before midnight").
- **Avoid:** a title card as the hook; a wall of dates; numbers without the span on screen
- **Voice:** free, calm wonder, unhurried. **Sound:** normal density, long cues rare.
- **Titles:** "If {big thing} were {familiar span}", "{big thing}, squeezed into {familiar span}". **Cover:** the span with one tiny marked sliver.
- **Notes:** The span must be one the viewer feels (a day, a year), not another big number.

### `versus`: X vs Y

- **Hook:** Name both sides and the stake in the first line. Template: "{X} or {Y}? {the thing everyone gets wrong}."
- **Beats:** The match-up (hook, ~14%): Both sides and the stake. → Round one (proof, ~20%): The first comparison, side by side, on one concrete measure. → Round two (escalation, ~20%): A second measure that cuts the other way. → Verdict (payoff, ~20%): Which one, for whom, from the evidence. → The argument (share, ~16%): The line people will argue with, grounded in the evidence. → Close (cta_or_loop, ~10%): One action, or a loop back to the match-up.
- **Key shot:** a split frame that resolves to one side (`compare`, `comparison-table`, `flow-compare`, `gauge-compare`, `bar-chart`)
- **Opening image:** both sides on screen at once, never a title card (`compare`, `comparison-table`, `gauge-compare`, `photo-scene`, `device-frame`)
- **Share (debate):** A claim people will argue with in the comments, and only one the evidence supports.
- **Avoid:** a title card as the hook; a verdict with no evidence; more than two sides
- **Voice:** free, punchy, a little cheeky. **Sound:** normal density, long cues rare.
- **Titles:** "{X} vs {Y}: {stake}", "Stop choosing {X} for {stake}". **Cover:** the two sides split down the middle, the winner a shade brighter.
- **Notes:** Needs a real measure on each side; a vibe comparison reads as an opinion piece.

### `nobody-tells`: The hidden cost

- **Hook:** Name the thing the viewer already does and promise the part they have not been told. Template: "{The thing} costs you {the hidden cost}, and it is not on the price tag."
- **Beats:** The promise (hook, ~14%): The thing and the hidden part. → What you know (promise, ~14%): The version everyone hears, in one line. → What is under it (proof, ~28%): The hidden cost, with one concrete example from the brief. → What to do (payoff, ~20%): One thing the viewer can do about it. → Takeaway (share, ~14%): The takeaway worth saving, in one line. → Close (cta_or_loop, ~10%): One action, or a loop.
- **Key shot:** the hidden cost revealed underneath the known one (`stacked-bar`, `waterfall`, `object-card`, `excerpt`, `torn-paper`, `callout-arrow`)
- **Opening image:** the familiar thing itself (the receipt, the contract, the habit), never a title card (`object-card`, `photo-scene`, `excerpt`, `device-frame`, `polaroid`)
- **Share (useful):** A takeaway the viewer will save or send to someone about to do the thing.
- **Avoid:** a title card as the hook; a list of five tips; fear without a fix
- **Voice:** free, frank, a friend letting you in on it. **Sound:** low density, long cues rare.
- **Titles:** "The hidden cost of {the thing}", "What {the thing} costs after you pay for it". **Cover:** the familiar thing with its hidden part torn open.
- **Notes:** The hidden part must come from the brief or evidence; never invent one.

### `countdown`: Countdown to number one

- **Hook:** Tease number one in the hook; it pays off last. Template: "The {n} {things}, and number one {surprising claim}."
- **Beats:** The tease (hook, ~12%): The list and a tease of number one. → The lower ranks (proof, ~30%): The lower entries, quickly, each with one concrete detail. → Before number one (rehook, ~10%): A turn before the top: "but number one…". → Number one (payoff, ~24%): Number one, held, with its proof. → Why it matters (share, ~14%): The takeaway worth saving. → Loop (cta_or_loop, ~10%): The last line runs back into the hook, so the video loops.
- **Key shot:** number one revealed last, bigger than the rest (`leaderboard`, `countdown`, `icon-grid`, `stat-card`, `object-card`)
- **Opening image:** the list in motion, number one hidden, never a title card (`leaderboard`, `icon-grid`, `countdown`, `object-card`, `photo-scene`)
- **Share (useful):** A takeaway worth saving; the ranking itself is worth sending.
- **Avoid:** a title card as the hook; numbered slides of equal weight; number one revealed early
- **Voice:** free, brisk, building to the top. **Sound:** normal density, long cues rare.
- **Titles:** "The {n} {things}, ranked", "Number one surprised me". **Cover:** the list with number one blurred or hidden.
- **Notes:** Keep it to three to five entries in a Short; every entry needs one concrete detail.

### `myth-check`: Myth check

- **Hook:** State the belief the viewer holds, then signal it is about to fall. Template: "You were told {myth}. {it is wrong / it is worse}."
- **Beats:** The myth (hook, ~14%): The belief, stated as the viewer would. → Why we believe it (promise, ~14%): Where it comes from, in one line. → The test (proof, ~28%): The evidence that overturns it, from the brief. → What is true (payoff, ~20%): The real answer, plainly. → The reframe (share, ~14%): The line the viewer will use to correct someone. → Loop (cta_or_loop, ~10%): The last line runs back into the hook, so the video loops.
- **Key shot:** the myth stamped on screen, then overturned (`concept-card`, `object-card`, `sticker`, `badge`, `stat-card`, `excerpt`)
- **Opening image:** the myth as a thing (the advice, the headline, the habit), never a title card (`excerpt`, `object-card`, `photo-scene`, `quote-card`, `feed-frame`)
- **Share (surprise):** A reframe the viewer can use to correct someone, with its source.
- **Avoid:** a title card as the hook; a "myth vs fact" table; a debunk without a source
- **Voice:** free, confident, a little playful. **Sound:** normal density, long cues rare.
- **Titles:** "{myth}? Not quite", "You were told {myth}". **Cover:** the myth with a stamp across it.
- **Notes:** The overturning evidence must be in EVIDENCE.md or the brief.

### `last-time`: The last time

- **Hook:** One ordinary, universal moment, and the realisation that it ended without anyone noticing. Template: "There was a last time {ordinary moment}. Neither of you knew it."
- **Beats:** The moment (hook, ~16%): The ordinary moment, and that it was the last. → Then (proof, ~22%): Two more ordinary lasts, each a concrete picture. → The jump (escalation, ~20%): Years pass in a cut: the roles turn around. → Now (payoff, ~16%): The other person, now, still holding on to it. → The call (share, ~16%): The one thing to do today. → Close (closing_reframe, ~10%): A quiet line that lands the feeling.
- **Key shot:** the parent lifting the child, the moment the title promises (`cast-scene`; needs poses lift)
- **Opening image:** the two characters in the ordinary moment, faces readable, never a title card (`cast-scene`, `character-cameo`, `photo-scene`)
- **Share (act):** One small act the viewer can do today ("so call him").
- **Avoid:** a title card as the hook; captions across the characters; figures too small to read their faces
- **Voice:** human-or-premium, warm, slow, close to the microphone. **Sound:** low density, long cues rare.
- **Titles:** "The last time {ordinary moment}", "Nobody tells you when it is the last time". **Cover:** the two characters in the moment, warm light, one word of text.
- **Notes:** Blocked until the rig can lift a child; without the lift the hook promises a moment the video never shows.

### `pov`: POV

- **Hook:** The viewer's own situation, specific enough that they feel seen. Template: "POV: {the viewer's exact situation}."
- **Beats:** The situation (hook, ~16%): The viewer's exact situation. → It gets worse (proof, ~30%): Two or three beats of the situation getting more familiar. → The turn (payoff, ~20%): The twist or the small win. → Recognition (share, ~20%): The line they will send to the friend who does this. → Loop (cta_or_loop, ~14%): The last line runs back into the hook, so the video loops.
- **Key shot:** the character caught in the viewer's situation, their face doing the work (`cast-scene`; needs actions look-far)
- **Opening image:** the character mid-situation, never a title card (`cast-scene`, `character-cameo`)
- **Share (identity):** A line the viewer sends to the friend who does exactly this.
- **Avoid:** a title card as the hook; a narrator explaining the joke
- **Voice:** better, deadpan, close. **Sound:** normal density, long cues rare.
- **Titles:** "POV: {situation}", "Every {person} knows this feeling". **Cover:** the character's face at the worst moment.
- **Notes:** Specific beats general: the more exact the situation, the more it travels.

### `before-after`: Before and after

- **Hook:** Open on the before, in the viewer's own words; the product can wait. Template: "This is {the painful before}. Watch."
- **Beats:** Before (hook, ~18%): The before, concrete and recognisable. → The switch (mechanism, ~18%): The one change, shown, not described. → After (proof, ~26%): The same frame after, with one measured difference from the brief. → The difference (share, ~18%): The difference in one line worth sending. → Call to action (cta_or_loop, ~20%): One action, one destination.
- **Key shot:** the same frame, before and after (`compare`, `product-demo`, `app-stage`, `phone-stage`, `device-frame`, `media-window`)
- **Opening image:** the before, on screen, never a title card or a logo (`product-demo`, `app-stage`, `phone-stage`, `device-frame`, `media-window`, `photo-scene`)
- **Share (useful):** The difference, measured, in one line worth sending to a colleague.
- **Avoid:** a logo as the hook; a feature list; an after with no before
- **Voice:** free, plain, confident. **Sound:** normal density, long cues rare.
- **Titles:** "{task}: before and after {product}", "From {before} to {after}". **Cover:** the before and after split, the after brighter.
- **Notes:** The after must be real: a recording or a fact from the brief.

### `how-its-made`: How it is made

- **Hook:** Lead with the step people never see, not step one. Template: "Every {thing} goes through {the step nobody sees}."
- **Beats:** The unseen step (hook, ~14%): The step nobody sees. → Where it starts (promise, ~14%): The raw start, one concrete picture. → The steps (mechanism, ~30%): Two or three steps, each a visible change to the thing. → The unseen step (payoff, ~18%): The step from the hook, shown at last. → Takeaway (share, ~14%): What the viewer will notice next time they see one. → Loop (cta_or_loop, ~10%): The last line runs back into the hook, so the video loops.
- **Key shot:** the one step people never see, shown in full (`process-steps`, `flow-compare`, `photo-scene`, `footage-callout`, `zoom-through`)
- **Opening image:** the thing mid-process, never a title card (`photo-scene`, `process-steps`, `footage-callout`, `zoom-through`, `object-card`)
- **Share (useful):** Something the viewer will notice next time they see the thing.
- **Avoid:** a title card as the hook; step one first; a diagram with no real object
- **Voice:** free, curious, measured. **Sound:** normal density, long cues rare.
- **Titles:** "How {thing} is really made", "The step nobody sees in {thing}". **Cover:** the unseen step, close up.
- **Notes:** Strongest with real footage; in motion, use object scenes, not diagrams.

### `tutorial`: Tutorial

- **Hook:** Show the finished result first and name the step people get wrong. Template: "This takes {time}, and most people {get step two wrong}."
- **Beats:** The result (hook, ~14%): The finished result on screen, and how little it takes. → The steps (mechanism, ~36%): Three steps at most, each a visible change, in the order the viewer does them. → The trap (proof, ~18%): The step people get wrong, shown wrong then right. → The shortcut (share, ~18%): The one tip worth saving, in one line. → Close (cta_or_loop, ~14%): One action, or a loop back to the result.
- **Key shot:** the steps ticking off one by one beside the thing they change (`process-steps`, `step-rail`, `checklist`, `app-stage`, `phone-stage`, `device-frame`)
- **Opening image:** the finished result, never a title card or step one (`app-stage`, `phone-stage`, `device-frame`, `photo-scene`, `object-card`, `checklist`)
- **Share (useful):** The tip the viewer saves for when they do it.
- **Avoid:** a title card as the hook; more than three steps in a Short; steps told, not shown
- **Voice:** free, clear, brisk, friendly. **Sound:** normal density, long cues rare.
- **Titles:** "How to {task} in {time}", "The step everyone gets wrong in {task}". **Cover:** the finished result with the step count.
- **Notes:** A how-to the viewer does themselves; how-its-made is for how a thing is made.

### `case-study`: Case study

- **Hook:** Lead with the result and who got it; hold back how. Template: "{who} {did the surprising result} by {changing one thing}."
- **Beats:** The result (hook, ~14%): The result and who got it, as one number. → Where they were (promise, ~14%): The starting point, one concrete picture. → The move (mechanism, ~24%): The one change they made, shown, not described. → What happened (proof, ~20%): The numbers, from the brief or evidence, with their source. → The lesson (share, ~16%): The lesson the viewer can use on their own thing. → Close (cta_or_loop, ~12%): One action, or a loop back to the result.
- **Key shot:** the result climbing on a chart the moment the move lands (`growth-chart`, `growth-line`, `bar-chart`, `count-up`, `trend-chart`, `stat-card`)
- **Opening image:** the result as a number or the thing itself (the shop, the product), never a title card (`count-up`, `stat-card`, `object-card`, `photo-scene`, `growth-chart`)
- **Share (useful):** A lesson the viewer can apply to their own work and send to a colleague.
- **Avoid:** a title card as the hook; a timeline of everything that happened; a result without a source
- **Voice:** free, confident, a storyteller with numbers. **Sound:** normal density, long cues rare.
- **Titles:** "How {who} {got the result}", "One change, {result}". **Cover:** the result number over the chart.
- **Notes:** One real example; every number from the brief or EVIDENCE.md. A made-up example needs saying so on screen.

### `levels`: Levels

- **Hook:** Name the tiers and promise a verdict the viewer will not guess. Template: "{thing} at {low}, {mid} and {high}. Only one is worth it."
- **Beats:** The tiers (hook, ~12%): The thing and its price or skill range, and the promise of a verdict. → Level one (proof, ~18%): The cheapest or easiest, with one concrete detail of what you get. → Level two (escalation, ~18%): The middle, and the one thing that changes. → Level three (escalation, ~18%): The top, and whether the jump shows. → Verdict (payoff, ~14%): Which level is worth it, from the details. → The rule (share, ~12%): The rule the viewer will repeat before they buy. → Loop (cta_or_loop, ~8%): The last line runs back into the hook, so the video loops.
- **Key shot:** the tiers side by side, a bar or price rising with each level (`glass-bars-3d`, `coin-stack`, `bar-chart`, `comparison-table`, `leaderboard`, `gauge-compare`)
- **Opening image:** the cheapest and the dearest on screen at once, never a title card (`object-card`, `compare`, `comparison-table`, `count-up`, `photo-scene`)
- **Share (useful):** A buying rule the viewer will repeat ("past $20 you are paying for the label").
- **Avoid:** a title card as the hook; more than four levels; a verdict that is just "the expensive one"
- **Voice:** free, quick, amused, a tester with opinions. **Sound:** normal density, long cues rare.
- **Titles:** "{low} vs {high} {thing}", "{thing} at every price, ranked". **Cover:** the cheapest and dearest side by side, prices huge.
- **Notes:** Three levels suit a Short. Every level needs one concrete detail, not just its price.

### `question-answer`: Q&A

- **Hook:** The real question on screen in the asker's words, and a hint the answer surprises. Template: "{name} asked: "{the question}". The answer is {not what they think}."
- **Beats:** The question (hook, ~16%): The question, word for word, as it was asked. → Short answer (payoff, ~16%): The answer in one sentence, straight away. → Why (mechanism, ~28%): Why it is true, with one picture or number. → The catch (proof, ~14%): The exception or the part people miss. → Send it (share, ~16%): The line the viewer sends to whoever asked them the same thing. → Ask next (cta_or_loop, ~10%): Invite the next question.
- **Key shot:** the question on screen as it was asked, the answer building beside it (`social-post`, `feed-frame`, `quote-card`, `speech-bubble`, `excerpt`)
- **Opening image:** the question itself (the comment, the message), never a title card (`social-post`, `feed-frame`, `quote-card`, `speech-bubble`, `cast-scene`)
- **Share (useful):** An answer the viewer sends to the friend who asked them the same thing.
- **Avoid:** a title card as the hook; a made-up question passed off as real; answering a different question
- **Voice:** free, warm, direct, answering a friend. **Sound:** normal density, long cues rare.
- **Titles:** "{the question}", "You asked: {the question}". **Cover:** the question as a comment, big.
- **Notes:** One question per video. A question that was not really asked is shown as an example, not as a comment.

### `challenge`: Challenge

- **Hook:** The test, the length and what is at stake, in the first line. Template: "I {did X} for {N days}. If I {failed}, {the stake}."
- **Beats:** The stakes (hook, ~14%): The test, how long, and what is lost if it fails. → Day one (promise, ~14%): Day one, one concrete picture of the starting point. → The wall (escalation, ~22%): The day it nearly failed, shown. → The result (payoff, ~22%): The last day and the measured result, held. → Would you? (share, ~16%): What the viewer should try, or the line they will argue with. → Loop (cta_or_loop, ~12%): The last line runs back into the hook, so the video loops.
- **Key shot:** a day counter racing to the end while the result changes beside it (`live-counter`, `progress-ring`, `month-grid`, `count-up`, `percent-fill`, `cast-scene`)
- **Opening image:** the challenger on day one, or the counter at zero, never a title card (`cast-scene`, `character-cameo`, `live-counter`, `month-grid`, `photo-scene`, `count-up`)
- **Share (act):** One small test the viewer can try tomorrow, or a result they will argue with.
- **Avoid:** a title card as the hook; a challenge with no stake; a result with no measure
- **Voice:** free, first person, honest, a little out of breath. **Sound:** normal density, long cues rare.
- **Titles:** "I tried {X} for {N days}", "Day {N}: {result}". **Cover:** day one and the last day side by side, the result as a number.
- **Notes:** The stake must be real or clearly a story. The result must be measured, even if it is a flop.

### `reaction`: Reaction

- **Hook:** Their claim on screen first, in their words, then your verdict in three words. Template: ""{their claim}." {Half right / wrong / worse}."
- **Beats:** Their claim (hook, ~16%): The claim, quoted or played, with your verdict. → What they get right (promise, ~14%): The fair part, so the response is not a pile-on. → What they miss (proof, ~28%): The evidence they leave out, from the brief or EVIDENCE.md. → Your take (payoff, ~16%): Your position, plainly. → The argument (share, ~16%): The line people will argue with, grounded in the evidence. → Close (cta_or_loop, ~10%): Ask which side the viewer is on, or loop to the claim.
- **Key shot:** their claim on screen, then the evidence laid over it (`social-post`, `feed-frame`, `quote-card`, `excerpt`, `callout-arrow`, `stat-card`)
- **Opening image:** their claim (the post, the quote, the clip), never a title card (`social-post`, `feed-frame`, `quote-card`, `excerpt`, `media-window`)
- **Share (debate):** A grounded claim people will argue with, aimed at the idea, never the person.
- **Avoid:** a title card as the hook; mocking a person instead of answering the claim; a clip the user has no right to use
- **Voice:** free, calm, fair, a little dry. **Sound:** normal density, long cues rare.
- **Titles:** ""{their claim}"? Not quite", "Responding to {the claim}". **Cover:** their claim with your verdict stamped beside it.
- **Notes:** This is the structure; a clip playing in the corner is the Reaction editing style, and only with a clip the user may use. Without one, quote the claim as text with its source.

### `wrong-guess`: The wrong guess

- **Hook:** A person in the moment the better-sounding thing lets them down, while the worse-sounding one sails past. Show the race, do not announce it: no greeting, no "this is X and this is Y". Template: "{Someone} trusted {the better-sounding one}, and {the small moment it let them down}."
- **Beats:** Two things (hook, ~6%): The person, the thing they trusted and the moment it fails them. The other one is already winning on screen. → The wrong guess (rehook, ~7%): What the person concludes, usually about themselves or the thing, and that it is wrong. → The promise (promise, ~6%): What they will be able to see for themselves by the end. → One everyday picture (mechanism, ~17%): One place from this person's own day that holds every term: each term is one thing in it. List five places, drop the first two that come to mind (everyone uses them), and never start a second picture. → Part by part (proof, ~31%): Put one full name, label or line on screen and take it apart left to right. One part a sentence: what it is called, then what a higher or lower value means. → Quick test (escalation, ~9%): A new example. Ask one either-or question, leave half a second, then point at the part that gives it away. → The short rule (share, ~8%): Two or three checks in order, in one sentence worth saving. → When it fails (escalation, ~5%): The one case where the rule is wrong. → Back to the two (payoff, ~11%): Back to the person and the two things. They see it for themselves now: which wins, by how much, and what that changes about what they believed at the start.
- **Key shot:** the two things side by side with a counter running on each, and the crown flying from the expected winner to the real one on "wrong" (`ui-scene`)
- **Opening image:** the first of the two things flying in by the third frame, its counter running, no words before it (`ui-scene`)
- **Share (useful):** The checks in order, short enough to use in the shop.
- **Avoid:** a title card as the hook; an invented figure for the race or the result; a second analogy; the opening words or the everyday picture of the video it was modelled on; explaining a part before it is on screen; a straw man: the expected winner must be what most people would pick
- **Voice:** free, quick and plain, about 200 words a minute from the first frame, a friend who knows. **Sound:** high density, long cues rare.
- **Titles:** "How to read {the label}", "{better-sounding one} or {worse-sounding one}? Look again", "The part of {the name} that matters most". **Cover:** the two things side by side, the crown on the wrong one.
- **Notes:** Any subject with a name, label, number or sign people misread. Find a true pair where the better-sounding one loses, and a race that shows it. With no figure, race something countable and mark it illustrative.

### `true-absurd-story`: The true absurd story

- **Hook:** A paradox stated as plain fact: a true event that sounds impossible, with a visible physical cause the video will explain. Template: "{Something ordinary} {did something impossible}, and it was {plainly true}."
- **Beats:** Paradox hook (hook, ~8%): The impossible-sounding true event, in one plain sentence. → Setting (proof, ~12%): Who, where and when, in a few concrete pictures: an ordinary person on an ordinary day. → Escalation (escalation, ~18%): It gets worse in two or three steps, each bigger than the last. → Snap (escalation, ~8%): The moment it breaks: one short sentence, one picture. → Deadpan double (rehook, ~6%): The same plain line said twice, flatter the second time, before the turn. → Pivot, one analogy (mechanism, ~24%): A short pivot into the explanation, then the physical cause through one everyday analogy, and only one. → Consequence (share, ~14%): What changed because of it, true and worth repeating. → Callback (closing_reframe, ~10%): The last line comes back to the opening picture, now understood.
- **Key shot:** the snap: the ordinary thing failing in the one picture the hook promised (`cast-scene`, `photo-scene`)
- **Opening image:** the ordinary thing in its ordinary place, a beat before it goes wrong, never a title card (`cast-scene`, `photo-scene`, `object-card`)
- **Share (surprise):** The true consequence, short enough to tell at dinner.
- **Avoid:** a title card as the hook; a second analogy; a story that is not true or not checked; a joke that explains itself; the wording or pictures of any video it was modelled on
- **Voice:** better, deadpan and unhurried, a short pause before the doubled line. **Sound:** normal density, long cues rare.
- **Titles:** "The {thing} that {did the impossible}", "Why {impossible event} really happened", "{ordinary person} vs {physics}". **Cover:** the ordinary thing at the moment it breaks.
- **Notes:** Written from the general pattern, not from any reference. The story must be true and checked; the analogy is one everyday thing that holds the whole cause.

## Your own skeletons

Add `<project>/.launchclip/skeletons/<id>.json` or `~/.launchclip/skeletons/<id>.json` with `"schema": "launchclip.skeleton.v1"` and the same fields; a project skeleton overrides a user one, which overrides a built-in one with the same id. `launchclip skeletons show <id>` validates it.
