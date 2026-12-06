# Storyboard first

The default for a new video from a prompt. The person sees a playable
storyboard, with its voice and music bed, in about two minutes; nothing renders
until they approve it. The full cinematic funnel (five concepts, candidates,
critic, readiness gate) is for long-form, flagship work, or when asked.

## Why

A first video that took forty minutes and was never shown before the render
taught this: the concept tournament, evidence, hand-made sound design and
self-repair passes all ran before the person saw anything, and the result was
not what they wanted. A storyboard they can play and note costs seconds of
machine time; a render costs minutes. Show the plan first.

## The steps and their time

Measured on an Apple-silicon Mac for "a 30-second faceless video about how
compound interest works" (motion-graphics, Kokoro voice, synth bed):

| Step | Command | Time |
|---|---|---|
| Start the clock | `launchclip timings <project> --mark start` | 0 s |
| Style (none given) | `launchclip style generate --project <project> --tone <tone>` | 1 s |
| Script and storyboard | you write `storyboard.json` | your writing time |
| Voice | `launchclip voice <project>` | about 15 s for a 28 s take |
| Plan | `launchclip finish <project> --plan-only --music synth` | about 8 s |
| Studio | `launchclip studio .` in the background | 1 s |

Storyboard in 1m 24s from the prompt in that run. `launchclip timings
<project>` prints it; the studio shows it beside the video.

## The script stop

You gather evidence well. You are weak at two things, so the person does them:
writing lines that hold a stranger, and seeing why a video worked. Before the
voice, send one short message and end your turn:

- the reference's link, to watch, with its `evidence` (measured) and your
  `guesses` (marked as guesses)
- three openings that differ in kind, not wording; one plain
- the whole script, with the lines you are least sure of marked

Then one question: "Which opening, and what would you say differently? Or say
go." Never ask for more than that. Use their words as they wrote them, then
run `launchclip timings <project> --mark start` again, so the clock leaves out
their reading.

Add a line to `niches/TASTE.md` for each thing they changed: the old line, the
new one, and their reason if they gave one. `reference auto` gives it back as
`taste`: write that way the first time. No reference yet? Send the openings and
script anyway.

**Skip the stop** when they said "just make it" or there is no one to answer.

## Picking fast

- **Editing style**: the prompt names it or implies it (`launchclip layouts`
  lists each with the words people use). A faceless video with no footage is
  `motion-graphics`; with supplied clips, `faceless-footage`; drawn
  characters, `animated-explainer`; pictures of things flying in on black as
  they are named, or a reference built that way, `object-explainer` (9:16,
  about 75 s, on the `wrong-guess` skeleton; it brings its own look, so leave
  `"style"` out, and copy the worked storyboard in storyboard-modules.md,
  "Object explainers"). Set `"editing_style"` and leave the pace, motion feel,
  transitions and sound to it.
- **Format**: one from `kit/formats/catalogue.json` (breakdown, listicle,
  tutorial, a-vs-b, …). Its skeleton is the order of beats: hook, the parts,
  the payoff, the call to action.
- **One concept**. Write the angle in one line in `BRIEF.md` and go.
- **No evidence pass** for a topic from common knowledge. A product, a
  repository or a claim about a real company still needs `EVIDENCE.md`
  ("Freeze the brief and evidence" in workflow.md).

## A worked storyboard

The one from the measured run. Copy its shape; change the words, numbers and
modules to the topic.

```json
{
  "schema": "launchclip.story.v1",
  "title": "Why your money snowballs",
  "lane": "voiceover-motion",
  "format": { "width": 1080, "height": 1920, "fps": 30, "duration": 28.6, "platform": "youtube-shorts" },
  "style": "seed-a220c59f",
  "editing_style": "motion-graphics",
  "audio": { "narration": { "text": "Put away a thousand dollars at eight percent, and in thirty years it grows to over ten thousand. Not because you added more. Because the interest earns interest. Year one, a thousand earns eighty. That eighty joins the pile, so year two earns a little more. At eight percent, money doubles about every nine years: two thousand, four thousand, eight thousand. The rate matters. Time matters more. So start small, and start now.", "speed": 1.1 } },
  "scenes": [
    { "id": "s1", "module": "count-up", "start": 0, "end": "word:Not", "params": { "value": 10063, "from": 1000, "prefix": "$", "label": "$1,000 at 8% for 30 years", "countAt": 0.02, "countDuration": 1.6, "hit": "both" } },
    { "id": "s2", "module": "equation-lockup", "start": "word:Not", "end": "word:Year", "in": { "type": "whip-pan", "dur": 0.26, "direction": "left" }, "params": { "equation": "$1,000 × 1.08^years", "name": "Compound interest", "note": "the interest earns interest", "highlight": "1.08^years", "highlightAt": 2.0, "at": 0.3 } },
    { "id": "s3", "module": "coin-stack", "start": "word:Year", "end": "word:At#2", "in": { "type": "dot-wipe", "dur": 0.5 }, "params": { "title": "The $80 joins the pile", "stacks": [{ "label": "Start", "value": 1000 }, { "label": "Year 1", "value": 1080 }, { "label": "Year 2", "value": 1166.4 }], "format": { "style": "currency", "currency": "USD", "decimals": 0 }, "highlight": 2 } },
    { "id": "s4", "module": "bar-chart", "start": "word:At#2", "end": "word:The#3", "in": { "type": "whip-pan", "dur": 0.26, "direction": "right" }, "params": { "title": "Doubles about every 9 years", "data": [{ "label": "Yr 0", "value": 1000 }, { "label": "Yr 9", "value": 2000 }, { "label": "Yr 18", "value": 4000 }, { "label": "Yr 27", "value": 8000 }], "format": { "style": "currency", "currency": "USD", "decimals": 0 } } },
    { "id": "s5", "module": "function-chart", "start": "word:The#3", "end": "word:So#2", "in": { "type": "dot-wipe", "dur": 0.5 }, "params": { "fn": "1000 * 1.08^t", "x": { "min": 0, "max": 30, "unit": "yr" }, "y": { "min": 0, "max": 11000 }, "draw": { "at": 0.4 }, "gap_bars": [{ "x": 10, "label": "$2,159", "at": 1.0 }, { "x": 20, "label": "$4,661", "at": 1.4 }, { "x": 30, "label": "$10,063", "at": 1.8 }] } },
    { "id": "s6", "module": "end-card", "start": "word:So#2", "end": 28.6, "in": { "type": "whip-pan", "dur": 0.26, "direction": "left" }, "params": { "layout": "last-line", "headline": "Start small. Start now.", "emphasis": "now" } }
  ]
}
```

## The slips that cost a run

- **No `style`**: validate fails with "brand must be an object with colors and
  fonts". Generate one (above) and name it.
- **A repeated word**: `word:At` is the first "at" in the narration, wherever
  it is. Count, and write `word:At#2`; a scene that starts before it ends
  fails as "start must be before end" and overlaps its neighbours.
- **A highlight before its term lands** (equation-lockup `highlightAt`):
  move it later.
- `story validate` misses some param bounds that the plan catches; trust
  `finish --plan-only`.
- **Plan checks** (density, direction, pace) can fail on the first plan. They
  do not stop the storyboard: hand it over, then fix them as a plan change the
  page shows. They must pass before the render's gates do.

## Iterate without a render

Every change before the approval, and every look you take at your own work,
uses the tools that render nothing. A full render happens once, after the
approval.

| To | Use | Time (the 30 s example) |
|---|---|---|
| check a change: validation, anchors, the plan checks | `launchclip finish <project> --plan-only --music synth` | about 8 s |
| see frames: your own review of the layout, text, overlaps | `launchclip stills <project>` (a contact sheet every 2 s in `qa/stills.jpg`; `--at 1,3.5` for chosen moments, `--out <folder>` for PNGs) | about 6 s for 15 frames |
| what is off and where: stillness, camera moves, look and the style, measured on the live page; one scene (`--scene <id>`) or a stretch (`--window 4-9`) | `launchclip stills <project> --measure` (`qa/feedback/summary.md`; see `fast-feedback.md`) | seconds; a scene again only when it changed |
| watch it move, with the voice and music | the studio storyboard, or `launchclip preview <project>` | live |
| pace numbers (still frames, camera moves) when a gate asks | `launchclip measure <project>` (a silent 1/5-size render) | about a minute |
| the video, once approved | `launchclip finish <project>` | minutes |

Open the contact sheet and look at it after each change you make on your own
(a plan check fix, a note): it shows the frame the person will see. After the
render, a repair re-renders only the scene it touches:
`launchclip finish <project> --scene <id>`.

## The studio

- One studio per machine. `launchclip studio <project>` (in the background)
  joins the studio already running, whatever folder it serves: a project
  outside that folder is linked into it, and the command prints the links to
  open. Only when none is running does it start one. Never pass `--port` or
  `--separate` to get a studio of your own: the person keeps one tab.
- The link: `<studio address>shoot?b=<project path relative to the folder,
  URL-encoded>&view=storyboard&v=video`, for example
  `…/shoot?b=.launchclip%2Fagent-compound-interest&view=storyboard&v=video`
  (`…/review?p=<project>` lands there too while nothing is rendered). It is
  the Storyboard page every video uses: a card a scene, each playing in
  place, a note on any card, and **Approve → render** at the top, which
  records the approval. After the render the Review step is the player and
  timeline.
- A card's **Capture** (film with the teleprompter, or record the screen) and
  **Add file** (a clip, screenshot or photo) save the person's own picture for
  that scene in `takes/` and leave a change note on the scene naming the file.
  Put it in: copy it into `assets/`, make that scene a `clip` scene with
  `params.media.src` on the copy and the same start and end (its words become
  the clip's callouts), and plan again.
- Notes and the approval reach you as review notes (the hooks print them, or
  `launchclip notes list <project>`). An approval of the whole storyboard is
  the go-ahead; a change note is not.

## After the approval

Render once with `launchclip finish <project> --renderer <renderer>` (renders
go through LaunchClip's machine queue). Do not re-plan or polish what was
approved; a repair after the render is `--scene <id>`, not a whole render. The draft opens in the same studio page; `--quality high` only
after the person approves the draft.
