---
name: launchclip-shoot-block
description: Plan, film and make several short videos in one sitting with LaunchClip. Use when someone wants a batch of videos from one topic or theme, asks what to film, wants a shoot plan, shot list, shoot sheet, cue cards or a teleprompter, hands over a folder of footage for several videos at once, or asks for some of a batch to be faceless. Covers `launchclip shoot ideas`, `pick`, `plan`, `sheet`, `ingest`, `assign`, `make` and `status`, the `shoot-plan.json` schema, and the studio's Shoot pages. Everything runs on the person's machine.
---

# LaunchClip shoot block

A shoot block is one folder for one sitting: five to ten short videos on a
theme, one plan of what to film, one sheet that orders the filming by place,
and a project per video. The person films once; you turn the footage into
finished drafts.

```text
<block>/
  ideas.json          the ideas proposed, their scores, which are picked
  shoot-plan.json     the videos, their scripts, the scenes to film   (the contract)
  SHOOT-SHEET.md      the sheet, ordered by setup
  footage/            files from the person's camera
  takes/              takes recorded in the studio's teleprompter
  takes.json          every take and the video and scene it belongs to
  INGEST-REPORT.md    what matched, what is unclear, what is still to film
  videos/<id>/        one LaunchClip project per video
```

Every command reads the block folder and is safe to run again.

## The flow

1. **Ideas.** Propose a batch (ten unless told otherwise), each with a title,
   a hook (the first sentence said), an angle, a script format and a kind.
   Score the hooks, show the person the ranked list, and let them pick five
   to ten.
2. **Scripts and the plan.** Write each picked video's script, check it, cut
   the filmed ones into scenes, and write `shoot-plan.json`.
3. **The sheet.** `launchclip shoot sheet <block>`, then hand the person the
   pages to film from.
4. **Filming.** The person films. Faceless videos need no footage: start
   them now (step 6 with `--only`).
5. **Ingest.** Sort the footage into videos and scenes; settle what is
   unclear with the person.
6. **Make.** `launchclip shoot make <block>`; drafts go to review.

Do steps 1 to 3 yourself, as below, or let the CLI's own model do them:

```bash
launchclip shoot ideas <block> "<theme>" [--collection <id> | --brand "<who it is from and for>"] [--count 10] [--pick 5] [--rubric <rubric.json>]
launchclip shoot pick <block> <id>,<id>,…
launchclip shoot plan <block> --write --setups "<where they can film, the light, the camera, the microphone>" [--duration 45]
```

Both ways end in the same two files and the same check, so you can mix them:
take the CLI's ideas and write the plan yourself, or the reverse.

## 1. Ideas

Ask for what you do not know: the theme, who the videos are from and for, and
how many. A collection (`launchclip collection`) is the brand when there is one: read
its `RULES.md` and keep every rule.

- **kind** is `filmed` (the person says it to camera: opinion, experience, a
  demonstration, anything a face earns trust for) or `faceless` (voiceover and
  graphics: numbers, comparisons, step lists, things clearer drawn than said).
  Offer both unless told otherwise.
- **format** is one of `short-form`, `promo`, `explainer`, `data-explainer`,
  `story`: the script formats of `launchclip make --format`.
- No two ideas make the same point. Claim only what the person's material
  supports.

**Score the hooks with LaunchClip's scorer; do not grade them yourself.**
Write one hook a line to a file and run:

```bash
launchclip score <block>/hooks.txt --rubric <rubric.json> --json
```

The starter rubric is `docs/guide/scoring-rubric.json` in the LaunchClip
folder (`launchclip skills path` shows where that is); a niche's own rubric is
better when the person has one. Rank passed before review before failed, then
by fewer failed questions. If the scorer has no key it says so: show the ideas
as **not scored** and say why. Never present your own opinion as a score.

Show the person the ranked list and ask which five to ten to make.

## 2. Scripts and the plan

Write each picked video's script the way the create-video skill writes any
script, opening on its hook word for word, then check it:

```bash
launchclip script check <script.txt> --format short-form --duration 45
```

Fix every error it reports before you go on. A filmed script is said aloud by
one person: first person, sentences that fit in one breath.

Then write `shoot-plan.json`:

```json
{
  "schema": "launchclip.shoot-plan.v1",
  "title": "Stable week",
  "setups": [
    { "id": "desk", "where": "Desk by the window", "lighting": "Window light from the left", "camera": "Phone on a tripod at eye level, upright", "audio": "Clip-on microphone" }
  ],
  "videos": [
    {
      "id": "feed", "title": "Three feeding mistakes", "kind": "filmed", "format": "short-form",
      "hook": "Most people overfeed in winter.",
      "script": "Most people overfeed in winter. Weigh the hay, don't guess it.",
      "scenes": [
        { "id": "s1", "setup": "desk", "lines": "Most people overfeed in winter.", "cue": "Flat and certain, straight to the lens", "framing": "Centre, eyes on the upper third", "shot": "medium-close" },
        { "id": "s2", "setup": "desk", "lines": "Weigh the hay, don't guess it.", "cue": "Slower; hold up the scales on \"weigh\"", "framing": "Left of centre, room for the scales", "shot": "medium",
          "broll": [{ "what": "Hay net on the hanging scales", "why": "the number is the proof", "under": "Weigh the hay", "source": "film" }] }
      ]
    },
    { "id": "numbers", "title": "What a vet bill hides", "kind": "faceless", "format": "data-explainer", "script": "A vet bill has four parts, and only one of them is the vet." }
  ]
}
```

Rules the check enforces (`launchclip shoot plan <block>`; fix what it lists
and run it again until it passes):

- **A filmed video's scenes say its script word for word, in order.** Cut the
  script into scenes; never reword it in a scene. To change a line, change it
  in both.
- Every scene names one of the plan's **setups**, a **cue** (how to say these
  words: pace, energy, a gesture), a **framing** and a **shot**: `wide`,
  `medium`, `medium-close` or `close`. `seconds` is optional; left out, it
  follows from the words.
- **Setups come from the person.** Ask where they can film, what light they
  have, what camera and what microphone. Use as few as the videos need: every
  change of setup costs them five minutes.
- A **B-roll** request says `what` to capture, `why`, the phrase it plays
  `under` (copied exactly from that scene's lines) and its `source`: `film`
  only when the person can shoot it where they are filming, `draw` for
  numbers, diagrams and comparisons, `library` for footage they already have.
- A faceless video has a script and no scenes.

Good scenes: one to four sentences, short enough to say without a slip. Vary
shot size and framing between a video's scenes so each cut reads as meant.

## 3 and 4. The sheet, and filming

```bash
launchclip shoot sheet <block>
launchclip studio <block> --lan
```

`shoot sheet` prints the sheet (every scene, grouped by setup, with the slate
to say before each take and a time estimate) and writes `SHOOT-SHEET.md`.
`studio` prints the addresses to give the person:

- `shoot:` on the computer. **Cards** is one scene a screen, **Sheet** prints,
  **Record** is a teleprompter that records each scene with the computer's
  camera and files the take under its scene, **Takes** shows what has been
  filmed.
- `phone:` (with `--lan`) is the same cue cards on a phone or tablet on the
  same network, read-only. It does not record: the person films with their
  own camera and **says the slate before each take** ("video three, scene
  two"; "video three, b-roll one").

Put the videos' shape in the plan (`"aspect": "9:16"` for shorts): the sheet
then tells the person to film upright, and `shoot make` measures any
recording filmed the other way. When it reports that the head would fill the
crop, do not crop into the face: in that video's storyboard keep the whole
recording in view with `"sections": [{"id": "all", "start": 0, "end":
<duration>, "layout": "stacked", "side": "bottom", "share": 0.45, "panel":
"bg"}]` and `"fit": "contain"` on the base. When it gives a point instead,
use it as `base.focus`.

Tell the person the estimate and which way of filming suits them. The studio
runs until stopped; start it in the background and leave it running.

## 5. Ingest

```bash
launchclip shoot ingest <block> [folder]     # default <block>/footage
```

It transcribes each file on the machine (once), cuts recordings at their
slates, and assigns each take: by slate, else by the words said, with B-roll
going to the request its slate, file name or spoken description fits. Takes
recorded in the teleprompter are already assigned.

A take that runs on through several scenes is cut between them, and a scene
started again inside one take keeps the attempt that says it best; the report
lists what was dropped ("Started again inside a take").

Read the report. **Never settle an ambiguous take by guessing**: tell the
person which takes are unclear and what was heard, and ask, or point them at
the **Takes** view of the studio, where each can be played and placed. Then:

```bash
launchclip shoot assign <block> <take> <video>/<scene>          # or <video>/broll/<id>, or none
launchclip shoot assign <block> <take> --mark good|redo|pickup  # which take of a scene is used
```

The last take of a scene is used unless one is marked `good`. Scenes listed
under "Still to film" need another take before their video can be made.

## 6. Make

```bash
launchclip shoot status <block>
launchclip shoot make <block> [--only <id>,<id>] [--aspect 9:16] [--style <name>] [--renderer remotion|hyperframes]
```

Each video is made in `videos/<id>/` by `launchclip make`: a filmed one from
its takes joined in scene order (the footage-led lane edits out pauses,
fillers and repeats), a faceless one from its script voiced as written. Flags
that are not `shoot make`'s own go to every make, so pass the brand's style
once. A video whose footage is not settled waits; the rest are made. If the
disk cannot hold the block the command refuses and says how much it needs:
tell the person, or make fewer with `--only`.

It makes several at a time and can take a while: run it in the background and
report as drafts land.

`shoot make` needs a model of its own for the plan of each video (`launchclip
doctor --models`). **When there is none, or the person wants you to direct the
videos, build them yourself:**

```bash
launchclip shoot make <block> --prepare
```

joins each filmed video's takes into `videos/<id>/assets/recording.mp4`
(voices a faceless script into `assets/voiceover.wav`), puts any B-roll and a
`brief.md` beside it, and stops: no model is called and nothing is rendered.
Then, in each `videos/<id>/`, follow the create-video skill for a recorded
video (`references/recorded-video.md`): `launchclip edit-recording
assets/recording.mp4 --out recording`, write `storyboard.json` on the edited
recording, and `launchclip finish`. Keep cards off the presenter's face.

## Review

The drafts are ordinary projects. `launchclip studio <block>` lists them on
its review page, and notes left there reach you as for any draft
(`launchclip notes list <block>`): apply each, render again, and answer it
with `launchclip notes done`. Ask before rendering finals.
