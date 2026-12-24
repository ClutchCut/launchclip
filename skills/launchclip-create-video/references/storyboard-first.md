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

Measured on an Apple-silicon Mac for a 30-second faceless explainer
(motion-graphics, Kokoro voice, synth bed), after the script was picked:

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
choosing the idea a stranger would stop for, and seeing why a video worked. So
before the voice, give them whole scripts to choose from, not one script with
three opening lines. No model key is needed: you write them.

1. `launchclip script variations "<topic>" --out <project>` deals six kinds of
   script for this topic. Follow `scripts/WRITE.md`: pitch all six, write the
   best three.
2. `launchclip script variations check <project>` holds them to the rules and
   works out the sums. Rewrite what it sends back.
3. Give `scripts/READER.md`, and nothing else, to a sub-agent that has not seen
   you write. Save its answer and check again.
4. Send the person the scripts in `scripts/SCRIPTS.md`, the one-line idea of
   each first, the facts to look up, and your pick with one reason. With a
   reference, add its link, its `evidence` (measured) and your `guesses`
   (marked as guesses). One question: "Which one, and what would you say
   differently?" End your turn.
5. `launchclip script variations pick <project> <letter>` keeps their choice.
   Build the storyboard from its pictures.

[script-variations.md](script-variations.md) has the kinds, the tones and the
rules. Use their words as they wrote them, then run
`launchclip timings <project> --mark start` again, so the clock leaves out
their reading.

Add a line to `niches/TASTE.md` for each thing they changed or turned down: the
old line, the new one, and their reason if they gave one. `reference auto` gives
it back as `taste`: write that way the first time.

**One script, not three**, when they gave you theirs, or asked for a lesson, a
plain demo or long form. **Skip the stop** when they said "just make it" or
there is no one to answer: make the one the reader put first.

## Picking fast

- **Audience and experience.** What should this person notice or be able
  to do at the end? Write the observable change in `BRIEF.md`. Compare two
  approaches quickly, then keep one. A named format or style stays in force.
- **Structure.** Use the format catalogue or a skeleton from script-formats.
  A ferry crossing can end with the ramp empty. Hold that view and let the
  engine fade. A software walkthrough can follow the same invoice from a
  pending status to its real approval record. Keep native labels readable,
  moving closer only when the timestamp matters. An automatic reference is
  useful only when its approach fits the brief.
- **Editing style.** Choose from `launchclip layouts`. A high-energy faceless
  explainer may suit `motion-graphics`. For a quiet subject use a compatible
  theme such as `warm-documentary` on its own. A requested `object-explainer`
  brings its own look, so omit `style` and use its example in storyboard-modules.
- **Sequence.** Plan the entry state, change, exit state and handoff before
  choosing modules. Use changes of focus within the same scene when a comparison
  continues. Reserve transition effects for changes they help the viewer see.
- **No evidence pass** for a topic from common knowledge. A product, a
  repository or a claim about a real company still needs `EVIDENCE.md`
  ("Freeze the brief and evidence" in workflow.md).

## A worked storyboard

"Why the last few popcorn kernels never pop", from a picked script. Look at what
it does before you look at the JSON:

- **The first line is a small true thing nobody told you**, about something
  the viewer does. It is not "Imagine…", a definition or a question.
- **Somebody is living it.** Grandad waits at the stove in the first picture and
  is still waiting in the last. He gets one line, and it is the joke.
- **The mechanism is a character with a job.** The drop of water is sealed in,
  pushes, and either bursts out or strolls off. No diagram, no chart.
- **It ends on what somebody would repeat**, and on what to do tonight.

A chart, an equation and a curve that draws itself can all be correct and still
be a lecture. Use them when the number is the news.

One possible section in the map:

```json
{
  "subject": "the drop of water",
  "place": "inside one kernel, bare stage, same scale both times",
  "entry": "sealed in, worried",
  "change": "a crack in the shell lets it out",
  "exit": "it waves and leaves; nothing pops",
  "camera": "hold",
  "edit": "cut back to the stove once it has gone",
  "type": "captions only",
  "sound": "pressure building, then a small hiss and quiet",
  "mix": { "space": "dry", "focus": "voice" }
}
```

Put that object under `sections[i].sequence` beside its timed lines. For the
complete storyboard below, generate its named style with
`launchclip style generate --project <project> --seed a220c59f`, and retime it
to the measured take.

```json
{
  "schema": "launchclip.story.v1",
  "title": "Why the last few kernels never pop",
  "lane": "voiceover-motion",
  "format": { "width": 1080, "height": 1920, "fps": 30, "duration": 33, "platform": "youtube-shorts" },
  "style": "seed-a220c59f",
  "camera": { "mode": "cuts" },
  "motion": { "feel": false },
  "cast": { "style": "flat", "characters": [{ "id": "percy", "position": "center" }, { "id": "drip", "position": "center" }] },
  "world": { "kind": "kitchen", "time": "dusk" },
  "audio": { "narration": { "text": "The last few popcorn kernels aren't slow. Most of them have a leak. A good kernel is sealed, with a drop of water inside. Heat it up, and that's steam with nowhere to go, so it blows. But put one tiny crack in the shell, and the steam just wanders off. No pressure, no pop. So one more minute only burns the good popcorn. When the pops are two seconds apart, stop. Grandad's giving it one more minute.", "speed": 1.1 } },
  "scenes": [
    { "id": "listening", "module": "cast-scene", "start": 0, "end": "word:A", "params": { "set": "kitchen-counter", "shot": "medium", "props": [{ "id": "pot", "at": "right" }], "cast": [{ "id": "percy", "pose": "lean-in", "expression": "focused", "cues": [{ "at": "word:leak.", "pose": "think", "expression": "confused" }] }] } },
    { "id": "sealed", "module": "cast-scene", "start": "word:A", "end": "word:But", "params": { "set": "standing", "shot": "medium", "world": { "kind": "void-stage" }, "cast": [{ "id": "drip", "pose": "stand", "expression": "worried", "cues": [{ "at": "word:Heat", "expression": "angry", "squash": { "amount": -0.3 } }, { "at": "word:blows.", "pose": "cheer", "expression": "delighted" }] }] } },
    { "id": "leak", "module": "cast-scene", "start": "word:But", "end": "word:So#2", "params": { "set": "standing", "shot": "wide", "world": { "kind": "void-stage" }, "cast": [{ "id": "drip", "pose": "stand", "expression": "smirk", "cues": [{ "at": "word:wanders", "pose": "wave", "expression": "happy" }] }] } },
    { "id": "burnt", "module": "illustration", "start": "word:So#2", "end": "word:When", "params": { "subject": { "object": "pot" }, "change": "cause", "force": "heat", "plate": "metal", "text": "Only the good ones burn", "at": 1.2 } },
    { "id": "two-seconds", "module": "illustration", "start": "word:When", "end": "word:Grandad's", "params": { "subject": { "object": "clock" }, "change": "measure", "value": 4, "reading": "2", "unit": "seconds", "plate": "paper", "text": "Between pops", "at": 1.0 } },
    { "id": "one-more", "module": "cast-scene", "start": "word:Grandad's", "end": 33, "params": { "set": "kitchen-counter", "shot": "close", "props": [{ "id": "pot", "at": "right" }], "cast": [{ "id": "percy", "pose": "arms-crossed", "expression": "deadpan" }] } }
  ]
}
```

## The slips that cost a run

- **No `style`**: validate fails with "brand must be an object with colors and
  fonts". Generate one (above) and name it.
- **A repeated word**: `word:So` is the first "so" in the narration, wherever
  it is. Count, and write `word:So#2`; a scene that starts before it ends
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
  `…/shoot?b=.launchclip%2Fagent-last-kernels&view=storyboard&v=video`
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
