# Script formats: plan the script before you write it

<!-- Generated from kit/core/script-formats.mjs by scripts/sync-skills.mjs. Do not edit by hand; run `npm run skills:sync`. -->

The script decides what kind of video this is. Before writing `SCRIPT.md` (or `audio.narration`), pick a **format**, a **goal** and the viewer's **awareness**, then write the script against the format's skeleton. `launchclip make` does the same with `--format`, `--goal` and `--awareness` (or the defaults below) and records the plan in `SCRIPT.json`.

The skeletons are LaunchClip's own vocabulary: swappable structures from common practice, not proven formulas. The word ceiling is arithmetic and is not optional.

## Steps

Start with the viewer, what they already know and what changes for them. Preserve explicit choices. Otherwise consider observation (notice a change), reversal (earn a reaction), demonstration (show the sign it worked), investigation (test an explanation) or promotion (prove the outcome). Use the observation and reversal skeletons with story, demonstration with explainer. Choose pace from the brief before applying format defaults.
For observation, reversal and demonstration, the selected sequence takes priority over the generic short-video hook, escalation, share and CTA rules below. End on the image, result or reaction unless an action is requested. Test clarity with the intended viewer. Keep the chosen concept through all revisions.
**A short video (90 s or less) starts with script variations** (references/script-variations.md): three whole scripts of different kinds, and the person picks. The steps below are for a script they gave you, long form, a study, a launch with fixed copy, or when they ask for one plain script.
0. **Angle and feeling, written down first.** With a reference (`launchclip reference check`), read its beats first: the angle and the feeling are chosen to fit its beat roles, never before them. Then research a fact for each beat (references/research.md, "With a reference"); a beat research marks none verified is a known gap, filled with its substitute and noted in `SCRIPT.md`, never with a borrowed claim. Before you open the skeleton library, write `ANGLE.json` in this order: `crowded` (how everyone tells this, one sentence), `inventory` (eight to twelve concrete things only this subject has), `angles` (three objects `{angle, differs}`: the angle in one sentence, and how it differs from `crowded`), `chosen` (the index, 0-2, of the angle you write on), then `feeling` {who: the person and the small moment it happens in, start: what they feel, turn: the line where it changes, end: what they feel after} for the chosen angle. The three angles differ in who it happens to, where they are and what they want, not only in which fact comes first: if two share the person, the place or the want, replace one. The first person and moment that come to mind (you, at home, annoyed at yourself) are the ones every other writer picks too; use one only when it is plainly the best of three real options. The skeleton you pick later gives the order of ideas, never the words: do not reuse its template, its examples or its everyday picture. If your opening would fit another subject, or another writer would have written it too, write it again.
1. **Format.** Use the user's words if they name one (a platform, such as "a Short" or "a Reel", is not a format); a reference's `settings` (`launchclip reference check`) come next; otherwise, the first that fits: 5 minutes or more → `long-form`; a verse, quote, fable or tale → `story`; a study, research or data → `data-explainer`; a launch, product or announcement → `promo`; a how or why question about how something works ("why do we itch", "how does a heat pump work") → `explainer`, even portrait and short; portrait and 90 s or less → `short-form`; "explain", "how to" → `explainer`; otherwise `short-form` up to 60 s and `explainer` beyond (a promo when the assets show a product). An explainer longer than a short, or one that is asked for as a lesson, keeps its own skeleton (or the reference's beats); a short how or why question is told through its strangest true fact, on one of the fact-led shapes below (`said-straight`, `caught-in-it`, `if-it-happened` and the rest), which is what `launchclip make` picks. A numbered list is short-form's default, not a how/why answer's.
2. **Goal.** `convert` when the video should drive an action (sign-ups, trials, sales, bookings, ads; every promo); otherwise `reach`.
3. **Awareness.** How much the viewer already knows (table below). Cold Shorts traffic is usually `problem` or `unaware`; launch announcements `solution` or `product`; retargeting `most`.
4. **Budget.** One number: words = duration × the pace's words a minute ÷ 60 (calm 135, standard 150, fast 215; 60 s at the fast pace is 215 words). Pauses come out of the same seconds, so a script with long gaps needs fewer words. `launchclip script check` estimates the read (words at the pace, or `--wpm` the reference's or your voice's measured rate, plus the lines' gaps) and warns `reads-long` when it runs past the duration; it fails `fits-clock` only past the pace's ceiling (calm 2.75, standard 2.75, fast 4.2 words a second), where no voice can read it in time. Then measure the real take with `launchclip voice`.
5. **Write the beats** in the skeleton's order, or with a reference in its beats' order (hook, widen, mechanism, reward, turn, close: whatever its breakdown says), one or more sentences each. Then record `format`, `goal`, `awareness`, the hook kind and the beat each sentence belongs to (with a reference, the reference beat it fills) in `SCRIPT.md` so the storyboard follows the same beats (one scene group per beat; the hook beat's scene shows the hook's subject at 0 s; the CTA beat gets the end card with the spoken wording).
6. **Titles.** Write three publish-ready title options (five, best first, for a video of 90 s or less). For `convert`, put the concrete outcome in the title; no curiosity bait.
7. **Short videos.** A video of 90 s or less may be built on a skeleton from the skeleton library (references/skeleton-library.md), chosen when the brief fits one, and always meets the short-video rules there.
8. **Tone.** One pace from start to end sounds like a machine reading. Give the narration as `audio.narration.lines` (`{text, speed, gap}`: that line's pace, then the pause after it in seconds): a touch quicker where the facts pile up, a touch slower for the person's moment and the turn. Keep the slowest line within about 15% of the quickest (1.2 against 1.35 for the free voice): a bigger swing sounds rushed, then dragging. Let the pauses carry the feeling, the longest (0.6-1 s) after the turn. Long words sound faster at the same speed, so slow those lines slightly, then listen. Music and picture get quiet in the same places.

## Formats

| Format | Words a minute | Default skeleton | Sentences | Default awareness |
| --- | --- | --- | --- | --- |
| `short-form` | 215 | Stakes hook → open loop → numbered list → pattern interrupt → payoff → CTA | Connected sentences, mostly 10–20 words, with a short one only for emphasis. | `problem` |
| `long-form` | 150 | Long form: pay the title promise by ~30 s, re-engage every ~3 min, soft mid CTA, main CTA at the end | One idea per sentence; keep the mean at about 15 words or fewer and never pass 25. | `problem` |
| `explainer` | 150 | Question → common belief → why it fails → the better model | One idea per sentence; keep the mean at about 15 words or fewer and never pass 25. | `problem` |
| `data-explainer` | 135 | Everyone believes X → a fair test → the result | One idea per sentence; keep the mean at about 15 words or fewer and never pass 25. | `unaware` |
| `story` | 135 (narration over ~75% of the runtime) | Story spine (once upon a time → every day → one day → because of that → until finally) | One idea per sentence; keep the mean at about 15 words or fewer and never pass 25. | `unaware` |
| `promo` | 150 | Launch: news hook + specific claim → features as outcomes → real proof → offer → CTA | One idea per sentence; keep the mean at about 15 words or fewer and never pass 25. | `solution` |

- **`short-form`**: A call-out in the first sentence (≤ 12 words, ideally about 8): it names the topic or the viewer's problem and lands in the first 3 seconds. Above 30 s, add a contrast rehook ("but…") near the middle. Exactly one call to action: one verb, one destination, spoken in the same words the end card shows. It comes after the hook's promise is paid. At 15 s or less, the last line may flow back into the first as a loop instead.
- **`long-form`**: The first one or two sentences share key words with the title; no greeting, channel name or subscribe ask in the first 15 s. The title's promise is confirmed by about 30 s. No call to action in the first 60 s or 15%. One soft mention right after a payoff; the main call to action at the end, one verb and one destination, spoken as the end screen shows it.
- **`explainer`**: The first sentence (≤ 12 words) asks the question the video answers or names the viewer's confusion. Introduce any key term in a short early line before using it. Exactly one call to action: one verb, one destination, spoken in the same words the end card shows. It comes after the hook's promise is paid.
- **`data-explainer`**: The first sentence (≤ 12 words) states the belief the data tests or the question it answers, not the number itself. Exactly one call to action: one verb, one destination, spoken in the same words the end card shows. It comes after the hook's promise is paid. Budgeted slower so each hero number gets a short hold; name the source in the narration or leave it for the on-screen source line.
- **`story`**: The character and what they want in the first line; no brand in it. Adapting a verse, quote or fable: keep the original wording verbatim and split it at clause boundaries. A call to action is optional; if there is one, it is a single line after the ending, never inside the story.
- **`promo`**: Open on the problem or the outcome (≤ 12 words), not the logo; say the product name by about 5 s unless the awareness rule says otherwise. Exactly one call to action: one verb, one destination, spoken in the same words the end card shows. It comes after the hook's promise is paid. For Product Hunt, invite people to try it and give feedback; never ask for upvotes.

## Skeletons

### `observation`: Establish → notice → change → return

- **Establish** (~20%): Open on one specific sight or sound in its place.
- **Notice** (~30%): Find a small detail the viewer could easily miss.
- **Change** (~30%): Show the action or passage of time that changes that detail.
- **Return** (~20%): Revisit the opening with its meaning changed. Leave space to hear the place.

### `reversal`: Expectation → commitment → reversal → reaction

- **Expectation** (~25%): Establish one ordinary expectation.
- **Commitment** (~35%): Show someone following that logic all the way.
- **Reversal** (~25%): Expose the contradiction in one action or line.
- **Reaction** (~15%): Hold for the reaction. Never explain the joke.

### `demonstration`: Result → action → telltale sign → check

- **Result** (~15%): Show the result or the specific difficulty.
- **Action** (~40%): Keep the same subject in view through the useful steps in order.
- **Telltale sign** (~30%): Show the visible or audible sign that the step worked.
- **Check** (~15%): End with the test the viewer can repeat.

### `stakes-list`: Stakes hook → open loop → numbered list → pattern interrupt → payoff → CTA

- **Stakes hook** (~10%): A cost, a consequence or a number the viewer feels, aimed at "you" ("your deck", "your app"): the stakes in one line.
- **Open loop** (~7%): Promise a payoff and say when it comes, in words that mark it as later ("…and one fix I'll give you at the end", "stay for number three: it costs the most to fix"). Never a bare list item ("And number three…"): before item one it sounds like the list started out of order. Pay it off later.
- **Numbered list** (~50%): A named, numbered list or framework of three to six items, each said with its number. Each item: its name, then one concrete specific from the brief (a number, a name, a rule), then an example or an analogy.
- **Pattern interrupt** (~8%): One short line that reframes everything before it ("The word is per.", "All three fail the same way: water sits on the cut end."). It turns the list into one idea.
- **Payoff** (~13%): Close the open loop and pay off the hook in concrete terms.
- **Call to action** (~12%): One action built into the story: the plan's comment keyword when it has one, else a reason to follow or save that follows from the last idea.

### `call-out-pas`: Call-out hook → problem-agitate-solve

- **Call-out hook** (~10%): Name the viewer or their problem so they think "this is for me": a label, a yes-question, an if-then, a command or a surprising result.
- **Problem** (~20%): State the problem in the viewer's own words, with one concrete detail.
- **Agitate** (~20%): Show what the problem costs them, but only with facts from the brief.
- **Solve** (~30%): Show the answer as an outcome, then pay off the hook's promise.
- **Call to action** (~20%): One action, one destination.

### `before-after-bridge`: Before → after → bridge

- **Hook** (~10%): Open on the viewer's situation or the result they want.
- **Before** (~25%): The world now: the friction, in concrete terms.
- **After** (~25%): The world after: the same scene with the friction gone.
- **Bridge** (~25%): How to get there: the product or idea that connects the two, paying off the hook.
- **Call to action** (~15%): One action, one destination.

### `misconception-first`: Question → common belief → why it fails → the better model

- **Question** (~12%): Ask the question the video answers, or name the viewer's confusion.
- **Common belief** (~18%): Say what most people think, fairly, in one or two lines.
- **Why it fails** (~25%): Show where that belief breaks, with one concrete case.
- **Better model** (~30%): Give the correct picture, one step per sentence.
- **Payoff** (~15%): Answer the opening question in a line; then the call to action, if any.

### `fair-test`: Everyone believes X → a fair test → the result

- **Belief** (~12%): State what everyone believes, or the question the data answers.
- **Fair test** (~25%): Who measured what, how many, and why it is a fair test (source from the brief).
- **Result** (~30%): One hero number per beat, simplified for the ear, each with a perspective ("about 1 in 4", "per person").
- **What it means** (~20%): What changes for the viewer; name a limit of the study if the brief gives one.
- **Close** (~13%): Answer the hook, then one call to action or a takeaway line.

### `story-spine`: Story spine (once upon a time → every day → one day → because of that → until finally)

- **Once upon a time** (~12%): Who the character is and what they want, in the first line.
- **Every day** (~13%): Their routine, and what blocks them.
- **One day** (~15%): The disruption that breaks the routine.
- **Because of that (×n)** (~35%): Cause and effect, each beat caused by the one before; repeat the slot as often as the length allows.
- **Until finally** (~15%): The turn, caused by the character's own choice, not chance.
- **Ever since** (~10%): The new normal, a moral, or the brand arriving late as the guide.

### `launch`: Launch: news hook + specific claim → features as outcomes → real proof → offer → CTA

- **News hook + specific claim** (~15%): What is new and the one concrete thing it does for the viewer.
- **Feature → outcome (2–3)** (~45%): Two or three features, each narrated as the result it gives ("so you can…"); narrate outcomes, not clicks.
- **Proof** (~15%): Real proof only: a demo of the outcome, a fact from the brief, or plain framing ("launching today"). Never an invented customer or number.
- **Offer** (~10%): What they get and on what terms, only as the brief states it.
- **Call to action** (~15%): One action, one destination.

### `long-form`: Long form: pay the title promise by ~30 s, re-engage every ~3 min, soft mid CTA, main CTA at the end

- **Hook** (~3%): The topic or the viewer's problem in the first line, matching the title.
- **Promise** (~4%): Confirm what the title promised by about 30 s: proof you can deliver, the promise and a short plan.
- **Sections** (~60%): Sections that escalate (never front-load the best one); a re-engagement (a reveal, a new stake, a demo result) roughly every 3 minutes.
- **Soft mid CTA** (~3%): One soft mention right after a payoff, never in the first 15%.
- **Payoff** (~22%): The final payoff of the title promise; no "in conclusion" before it lands.
- **Main CTA** (~8%): The main call to action at the end, tied to the end screen.

### `two-roads`: Two roads: same start, one different choice, meet again

- **The mismatch** (~13%): Put both in one picture and say the part that looks unfair. Hold back why.
- **The one difference** (~20%): The same start, then one small choice each, with what each of them gets out of it that day.
- **The gap opens** (~27%): The one who looks ahead stays ahead for now. Show the cost on a face, a room or a body, never a graph.
- **They compare** (~14%): Side by side, out loud, the wrong one certain of winning.
- **The turn** (~14%): The result that reverses it, in as few words as it takes. Leave room for a reaction.
- **What they do now** (~12%): One last look at either of them. It shows what the difference meant; it does not explain it.

### `star-is-a-thing`: The star is a thing: a profile of the object that does the work

- **Meet it** (~14%): The thing, enormous in frame, and one true fact told as if it were about a person.
- **Its whole job** (~20%): What it was hired to do and by whom. Someone depends on it, and says so.
- **A bad day** (~28%): What it has to put up with. This is where the mechanism is, shown as effort, not as a diagram.
- **Nobody rates it** (~12%): The person it works for blames it, ignores it or replaces it.
- **What it was doing all along** (~16%): The result only it could have caused.
- **Back to work** (~10%): It goes back to exactly what it was doing in the first picture, and now that means something.

### `true-tale`: A true tale: something that really happened, and it is the subject in disguise

- **It happened** (~14%): The unlikely true event, with the word that ties it to the subject already in the line. For cheating: "First home in the 1904 Olympic marathon was the man who had done part of it by car."
- **Who, and why** (~17%): Whose doing it was, by their job and not their name, when, and the small ordinary reason they did it. Make up nothing they said.
- **Because of how it works** (~22%): The event unfolds by the subject's own rule, and the rule is named as it does.
- **How far it went** (~16%): The true scale of it, on something you can see.
- **And yours** (~18%): The same rule in the viewer's own life, today, with its real figure or its real name.
- **Back to them** (~13%): The person in the tale, seeing what they have done. A picture, few words or none.

### `said-straight`: Said straight: the most absurd true thing about it, taken literally from start to end

- **The absurd truth** (~13%): Say it flat, as if everybody knew. The picture shows exactly that happening.
- **It really is** (~15%): What the thing is, seen so close that it becomes a creature, a crowd or a machine with a job.
- **How much of it** (~17%): Its size, number, speed or age, beside something the viewer can hold in their head.
- **What it does** (~24%): How it works, in order, one step to a line. Somebody hearing it once could repeat it.
- **What becomes of it** (~14%): The part nobody thinks about: what happens to it next, or what it was for all along.
- **The first line again, bigger** (~17%): The opening claim comes back and has grown. It is the line people repeat, so stop there.

### `caught-in-it`: Caught in it: it happens to someone at the worst moment, and we go in to see why

- **What is really happening** (~13%): One flat line and the inside of the thing, enormous, doing it.
- **The worst moment** (~13%): Pull out to whoever it is happening to, and what they are in the middle of. One line; the picture does the rest.
- **Step by step, in there** (~30%): Inside again: each cause knocks over the next, one step to a line, each part a thing with a job. The last step lands on them, outside.
- **The strange part** (~14%): The true thing about it that sounds made up.
- **What to do** (~17%): What helps, and why it works, tried by them there and then.
- **It gets out** (~13%): They make it through, and it has moved on to somebody else. A few words, or none.

### `keep-counting`: Keep counting: something small, and what it has turned into every time we look back

- **The small thing** (~16%): Who, what, how much, and the question.
- **It hardly moves** (~20%): The first step, smaller than anybody would guess, and the rule that makes it grow, shown on the thing itself. Name the subject.
- **Look again** (~18%): The same spot, the same thing, much later. A life goes past around it.
- **And again** (~18%): The answer to the question. It is far past the guess.
- **The gap** (~16%): One line that says what is so odd about the way it got there. People repeat this one.
- **Hand it on** (~12%): The first picture, with somebody else about to start. It is about a person the viewer knows.

### `dare`: The dare: it is happening to the viewer while they watch

- **The bet** (~14%): The bet, flat. Somebody in the picture has already lost it.
- **What you would think** (~16%): The sensible guess about how it works, and the everyday moment that spoils it.
- **What it is really for** (~26%): How it works, in order, one step to a line, on the body or the thing itself.
- **It gets worse** (~16%): The strange true part that makes the bet a safe one.
- **It spreads** (~13%): The people in the picture give in, one after another.
- **Well?** (~15%): One short question back to the viewer. Everybody in the picture is looking at them.

### `if-it-happened`: If it happened: the thing people dread or believe, and what would really happen to you

- **It would not** (~13%): The moment itself, with somebody in the middle of it, and the line that turns it round.
- **What happens instead** (~16%): What they would see next, with one real figure or one real sign.
- **So what is doing that?** (~28%): They look closer. How it works, in order, one step to a line.
- **You can see it** (~15%): Where the viewer could check it with their own eyes.
- **What that makes it** (~15%): What the thing really is, in one line, now that they know.
- **Next time** (~13%): What to look at or do the next time they are there. The person from the first picture, no longer gripping anything.

### `really-is`: What it really is: the true thing about it, said first, and who has to live with that

- **The true thing** (~15%): Say it first. Someone in the picture is happily doing the very thing it spoils.
- **What it should be** (~17%): The same thing when nobody has been near it: calm, and not what they expected.
- **Then this happens** (~24%): What turns one into the other, done to the subject on screen by somebody ordinary, and named once.
- **So it is the other way round** (~17%): What everyone does about it, and why that is backwards.
- **What to do, and who will not** (~16%): The one thing that helps, and the person in the scene who is plainly not going to.
- **The look** (~11%): Everybody else finds out. A picture; few words or none.

### `one-comparison`: One comparison: the subject is really this other thing, pushed until it pays

- **It is this** (~14%): The subject is that other thing. One line, no "like" and no "imagine". Someone in the picture has something riding on it.
- **It fits** (~20%): The first way it is true. The viewer nods.
- **It keeps fitting** (~24%): The part of the subject nobody notices is the part of the other thing everybody knows. This is where the mechanism is.
- **Back to the real one** (~16%): The same thing said of the real subject, with its real figure or its real name.
- **So that is what it does to you** (~15%): The comparison turns and lands on the viewer or the lead: what it has been doing to them all along.
- **One last look** (~11%): The other thing again, having the last word in a picture.

### `bad-plan`: The bad plan: a confident wrong idea, followed all the way

- **Mid-plan** (~13%): The plan already running, at its most specific. No introduction.
- **Why it made sense** (~18%): Their reasoning, fairly. The viewer should half agree.
- **They double down** (~26%): It starts to go wrong, and they fix it with more of the same.
- **The price** (~15%): What it now costs them, in the thing they wanted at the start.
- **The one thing they had backwards** (~16%): The real rule arrives as an event, not a lesson.
- **What they keep** (~12%): They change one thing. They stay proud of the wrong part.

### `own-doing`: Their own doing: somebody set it going with one small, sure-of-itself choice, and it is still going

- **The price so far** (~16%): Who it is, what they have to do by when, and the most absurd thing it has cost them already.
- **How it began** (~22%): The small thing they promised, borrowed, skipped or put off, and why it sounded harmless. Then the subject by name and its own rule, in one plain line and nothing else in it.
- **What goes next** (~18%): What it cost the first time, what it costs now and what goes tonight, short, each one a thing you could see carried out of the door. They still think it is manageable.
- **Where it ends** (~15%): The one enormous true thing about the subject, in a single line, measured in something the viewer owns, earns or remembers. Never a share for every person in a country.
- **Asking the wrong person** (~20%): They go to the one they were trying to impress, or to hide it from. The answer is the same rule again, said out loud by that person, calmly.
- **Still going** (~9%): No words. One picture that shows who has won.

### `small-ask`: The small ask: each reasonable step makes the next one necessary

- **The ask** (~14%): Someone wants one small thing. Say who for.
- **Step one** (~16%): It works, almost. The leftover problem is the next step.
- **So then** (~20%): Each step is caused by the last and is bigger to look at. This is where the mechanism multiplies.
- **And so** (~22%): The size of it is now out of proportion. Nobody in it has done anything unreasonable.
- **The ask, answered** (~16%): They get the small thing, or see why they never could.
- **One more thing** (~12%): The person who asked has not noticed any of it.

### `who-did-it`: Who did it: something is missing or broken, and the culprit is the mechanism

- **The damage** (~14%): What is gone or broken, whose it was, and the detail that does not fit.
- **The obvious suspect** (~20%): Who everyone blames, with a decent reason.
- **The clue** (~22%): A real, checkable sign that clears them. The viewer can see it.
- **Catch it in the act** (~16%): Someone waits, watches or repeats it.
- **The culprit** (~17%): It was there in the first picture, in plain sight and unremarked. Show it doing it.
- **Case closed** (~11%): What becomes of the wrongly accused, or the culprit doing it again.

### `before-midnight`: Before midnight: one job, one clock, the subject in the way

- **The clock** (~14%): What must be done, by when, and what they lose otherwise.
- **In the way** (~20%): The subject stops them, by doing exactly what it always does.
- **The shortcut** (~22%): They try what anyone would. It costs them time.
- **Almost out of time** (~16%): One option left, and it depends on understanding the thing.
- **It works, or it does not** (~17%): Resolve it in one action. No narrated relief.
- **Afterwards** (~11%): Where they are when the clock stops, and what they have left.

### `day-it-stopped`: The day it stopped: take the thing away and follow one person

- **The first sign** (~14%): One person notices one odd thing. Name the subject in passing; do not say that it is what has stopped.
- **It spreads** (~24%): Two or three consequences in order, each caused by the last, each nearer to them.
- **What they needed today** (~16%): The one thing they had planned, now impossible.
- **What they all share** (~18%): They see what everything that failed has in common, and where to look. Keep what it was for the next beat.
- **What it was** (~17%): Say or show what had stopped, and bring it back in one picture: the place of the first sign, now read differently.
- **Nobody else noticed** (~11%): They are the only one who looks at it twice.

### `getting-away`: Getting away with it: somebody is happily enjoying what the problem costs you, right now

- **The grudge** (~16%): Somebody is enjoying what you did, or what the problem costs you, this minute. The viewer is on your side before the line ends.
- **To be fair** (~17%): Your own part in it, as people admit it to a friend: the hard thing you do without blinking beside the easy one you put off ("You'll drive an hour to help them move, but you won't send one text about the forty dollars."). This is the line they send to somebody.
- **What it does** (~27%): The product in real use, in the order it happens, on something from the scene. Only what the brief says it does, and what you still do yourself.
- **What you are spared** (~17%): The part you would have hated, done without you.
- **The terms** (~9%): The price and the limit the brief gives, hung on something in the scene and never read out like a tag. Leave it out when the brief gives none.
- **Caught** (~14%): Back in the first picture, one thing changed: the person enjoying it finds out. The one action, when the brief asks for one, is part of this.

### `doubter-test`: The doubter: someone sure it will not work puts it to the test

- **The doubt** (~15%): A doubt the viewer already has about this kind of thing, and what they will do if they are wrong. Never a worry nobody had.
- **Their rules** (~17%): They set the test, and make it harder than it needs to be.
- **The test** (~30%): Real use, in order, uncut where it counts. Only what the brief says it can do.
- **The bit it cannot do** (~12%): One honest limit from the brief, or the part they still have to do themselves. Leave it out when the brief gives none; never invent one.
- **The result** (~16%): What is on the screen or the table at the end, plainly.
- **The debt** (~10%): They pay up, in a way that fits them. Then the one action, when the brief asks for one.

### `still-remembered`: Still remembered: one small act, and what it turned out to be worth

- **What they kept** (~16%): The object or the habit, now, close. Whose it is and that they will not part with it.
- **Back then** (~22%): The day it belongs to, from the side of someone who did not know what to do.
- **What they did anyway** (~24%): One small, slightly clumsy act or sentence, in full. It must be something the viewer could do today.
- **What they thought of it** (~16%): They believed it was not enough, or the wrong thing.
- **What it was** (~22%): Back to the object. The person it was for says or shows what it was to them, in few words.

### `walk-with`: Walk with them: one person, one hard stretch, what comes next

- **Where they are** (~17%): The room, the hour, the thing in their hands. Name no feeling for them.
- **What nobody told them** (~20%): The one thing worth knowing now, plainly.
- **The next step** (~26%): What to do or expect next, small enough to do today.
- **Who is beside them** (~17%): The person or service that helps. Real ones only, from the brief.
- **A little further on** (~20%): The same person or place, one thing changed. Hope only as far as it is true.

## Pace

`--pace` sets the narration rate (default by format: short-form fast, long-form standard, explainer standard, data-explainer calm, story calm, promo standard). The ElevenLabs voice speed follows it unless the voice settings give one.

- `calm` (135 words a minute, voice speed 0.92, ceiling 2.75 words a second): Calm, about 135 words a minute: drama and story pacing. Let a line land, leave a short beat after a turn or a reveal, and give sound and picture room between lines.
- `standard` (150 words a minute, voice speed 1, ceiling 2.75 words a second): Standard, about 150 words a minute: clear narration with a breath between ideas.
- `fast` (215 words a minute, voice speed 1.2, ceiling 4.2 words a second): Fast, about 215 words a minute (explainer reels run 210-257): speech starts on the first frame with no intro silence, sentences run on without pauses, and the only deliberate beats are the pattern interrupt and the line where the feeling turns.

## Call to action and series

- `--cta-keyword WORD --cta-offer "the checklist"`: the script ends on "Comment WORD and I'll send you the checklist", and the post caption carries the same call to action.
- `--episode "Episode 2" --choices "A,B,C"`: one episode of a series; it ends on a viewer choice ("Comment A, B or C. One word."), the most-picked one happening next.

## Goal

- `reach`: Goal: reach. Win the scroll and the watch time: a sharp call-out, curiosity that carries self-interest (never confusion), a satisfying payoff.
- `convert`: Goal: convert. A concrete outcome beats curiosity bait: say what the viewer gets, prove it with the brief's facts, and make the one action obvious. Fit to the audience matters more than stopping the scroll.

## Awareness and the opening line

- `unaware`: Unaware: open on something the viewer recognises about themselves (identity, a feeling, a surprising observation). No product name, price or pitch in the first sentence.
- `problem`: Problem-aware: name their problem in their own words. No product name or price in the first sentence.
- `solution`: Solution-aware: open on the result they want, then "here's how"; the product can arrive in sentence two or three.
- `product`: Product-aware: open with proof or a comparison with the alternative they know.
- `most`: Most-aware: lead with the offer (and a deadline only if the brief gives a real one); the call to action may come within the first 15% and again at the end.

## Rules for every format

- Feeling first: before the first line, write one sentence for yourself: who this is happening to, what they feel at the start and what they feel at the end ("she blames herself for the dead plant; she trusts her own hands again", "he is bored by the safety talk; he can't stop counting the exits"). Write it for the chosen angle's person, after the angles. It plans the change, not the opening: the hook kind picks the opening. Name a feeling someone would admit to a friend, never "engaged" or "informed". Every section moves them one step from the first to the second; cut a fact that moves nobody, however interesting.
- Someone is in it: the subject happens to a person, "you" or a character, in one small moment the viewer has lived ("the bar has said one minute left for ten minutes"). They need not open the script. Explain each idea through that moment, and come back to the person where an idea ends. Never present an invented person or experience as real.
- One turn, and the stakes rise there: one line changes how they see themselves or the thing, and what is at stake grows (it matters more, or to more people); a cleverer step alone is not a turn. It is plain and short, the facts before it have earned it, and it gets room: the line before it slows, and a pause follows.
- Earned, never milked: let the moment carry the feeling and never name it for the viewer ("heartbreaking", "you won't believe"). No pity, guilt, fear or flattery the facts do not support; platforms limit videos that manipulate feelings for views.
- Give something back: the ending returns to the person from the opening, with the specific result, and leaves them with what this angle's person wanted: a trick to try, a fact to win an argument with, a laugh, a new way to see it, or relief. Relief from blaming themselves is one ending among many, never the default.
- One thread: at most one framing device carries the script (a person in a scene, a bet, a dare, a verdict, a callback); never stack them. The facts carry the rest.
- Hook kind first: pick the opening by its kind (a bold claim, a curiosity gap, a personal stake, a contrast, a scenario), the reference's hook kind when there is one. A scenario is one kind among them, never the default; one set-up at most before the subject itself.
- Hook: the first sentence is 12 words or fewer and carries stakes the viewer feels: a myth to bust, a common mistake, a number with its unit, or a bold claim the brief supports. Never a bare topic question ("Choosing X for your Y?", "Thinking about X?"): it names the topic and gives no reason to stay. Never open with a greeting, "in this video", "today we're going to" or the brand name (unless the awareness rule puts the offer first).
- Plain sentences: each beat changes what the next one means, but say it with a concrete picture or a short plain sentence, not a chain of "because", "so" and "though" clauses. A few connectives a script at most.
- Close every question you open. The hook's promise is paid off in the final quarter, before the call to action.
- One idea per sentence; keep the mean at about 15 words or fewer and never pass 25. Hard maximum 25 words a sentence.
- Write for the ear: contractions, "you", subject-verb-object order, no parentheses. Spell symbols as spoken ("per cent", not "%").
- Spell for the captions, respell for the voice: the script's text is what the captions show, so write every word correctly ("staph", never "staff"). When the voice says one wrong, add it to `audio.narration.pronunciation` (`{"staph": "staff"}`; `pronunciation.json` for make): the voice says the respelling and the captions keep the text.
- Simplify spoken numbers ("4 in 10", not "43.7%") and keep to one number per sentence; the exact figure can go on screen.
- Use plain words, around grade 7 for a general audience. Explain unfamiliar terms in context and keep the precise vocabulary a specialist audience needs.
- Exactly one call to action, worded the same when spoken and when shown.
- No stock cadence: no "nobody checks", no "Not X. Y.", no "X. No Y.", no "here's the thing". Name the specific thing instead.
- Never invent facts: every number, name, customer, quote, rating, user count, price, deadline and guarantee must come from the brief, notes, assets or transcripts. No placeholder testimonials, no urgency or scarcity unless the brief gives a real deadline or limit. Illustrative numbers must be framed as examples. When the brief has no proof, use honest substitutes: a demo of the outcome, a plain product fact, "launching today".

## Short videos (90 s or less)

- Share line: in the last 40% of the script, one spoken line that gives a viewer a reason to send the video or comment (a surprise they can repeat, a line they recognise themselves in, one small act, a claim the brief supports that people will argue with, or a takeaway worth saving). When the plan has a share beat, this is it.
- Concrete pictures: every sentence names something the viewer can picture (an object, a place, a person, a number with its unit), so each one can own a scene; no sentence rests on an abstraction alone.
- Write to the footage: when the assets list what the footage shows, picture each sentence with something in that list. Do not promise a demonstration no asset shows (a product being applied, a close-up of a material, a before-and-after); say it over footage that exists, or leave it out.
- Specific, never hedged: say the number, the name, the rule and the consequence the brief gives ("$53,000 per email", "oil it every 12 months"), in firm words. No "can help", "may need", "might", "possibly", "in some cases" or "it depends". When the brief has no figure, stay qualitative but firm ("untreated pine rots", not "it may start to deteriorate"); never invent the figure. A qualifier the source requires ("in mice", "scientists think", "can") always wins over this rule: keep it, but say it once, grouped where it applies (one line that marks which facts come from mice), not in every sentence. The checker does not count a hedge the brief itself uses, and warns `qualifiers` when a script says two or more.
- Specific, never vague: in every sentence, ask whether a number, a name or a date from the brief could replace a broad summary ("45 days ago", not "a while back"; "five hours a week", not "a lot of time"). Open on one specific thing, never a category ("this one invoice rule", not "the only tools you need"). When the brief has no specific, leave the line plain; never invent one.
- Each line earns the next: read the script one line at a time, as the viewer does, and check that every line makes the next one necessary. A line that answers before the question exists, or gives no reason to hear the next, gets rewritten or cut; a strong payoff behind a flat line is never heard.
- Deliver early: the first real payoff (a useful fact, a surprise, the event itself) lands by about 8 s, not only the promise of one. Get to the event; the premise is not the content.
- Over 30 s, keep them to the end: in the first quarter, promise a payoff that comes later, in this subject's own words (a set phrase such as "you'll see why" or "stay till the end" is the weakest way), and pay it before the call to action; near the middle, one line that changes what came before; after the hook's promise is paid, at about 60–70%, a new reason to stay, so they never feel done before the end. `launchclip script check` lists where each should sit as notes for you to judge; it never asks for a wording.
- Disarm the doubt: name to yourself the one reason this video gives a viewer to scroll ("this is an ad", "this needs skills I don't have", "this only works with a big budget", "I've seen this") and answer it in a short aside where the doubt lands. One doubt, one line; skip it when none applies.
- No formula: before writing, put the core idea in ten words or fewer; if it takes more, it is not clear yet. If the script would still work with the subject swapped out, it is a template: rewrite it from what this viewer wants to know about this subject. Cut any line that is interesting but does not serve the hook's promise, however good it is.
- Hook in three parts: the first 2 s are one picture, one spoken line of 12 words or fewer and at most 8 on-screen words, all three pointing at the same concrete thing (the object, the number, the moment). The spoken line gives the viewer's stake ("you'd have three times more"), not the topic's definition or a setup ("Same thousand dollars. Same eight percent.").
- Follow the plan's beats in order (a reference's beats, when there is one), one idea per beat: each beat says one thing and shows one thing. One step or one idea a sentence, and at most one number: a sentence that carries two is two sentences, or one of them goes.
- Spoken lines that flow: most sentences 8 to 18 words. A voice stops at every full stop, so a run of tiny sentences sounds halting; join two pictures with a comma, not an argument ("because", "so", "though"), and keep a short one for the line that should land.
- Repeatable detail: name the actual tool, command, number or setting ("the voice is Kokoro", not "the voice is made on a laptop"), so a viewer could do it themselves.
- Say it one way: avoid a word the voice can read two ways ("read", "use", "record"), or check how it is said with launchclip script check.
- Earn every claim: the payoff and the last line may only claim what an earlier beat showed. "Time matters more than the rate" needs a beat that compares them; otherwise say what was shown.
- End on the payoff, not a slogan: the last spoken line names the specific result or the one act, with its number or its when ("oil it every 12 months and it lasts 30 years"), never a motto ("Start small. Start now.").
- Audience test: use the vocabulary of this viewer. Explain a term when it is new to them. Ground the stakes in their experience and respect what they already know.
- Self-check: at the opening can this viewer tell what is changing? Does each later line reward their attention or build toward the payoff? Rewrite any line that fails.
- A call to action built into the story, never bolted on: when the plan names a comment keyword, end on it; otherwise give a reason to follow or save that follows from the last idea ("save this before your next build"). Never promise to send something the brief does not offer.
