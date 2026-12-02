---
name: launchclip-shoot-block
description: Plan, film and make several short videos in one sitting with LaunchClip. Use when someone wants a batch of videos from one topic or theme, asks what to film, wants a shoot plan, a shot list, cue cards or a teleprompter, hands over a folder of footage for several videos at once, or asks for some of a batch to be faceless. Covers `launchclip shoot ideas`, `pick`, `plan`, `sheet`, `ingest`, `assign`, `make`, `draft`, `retime` and `status`, the `shoot-plan.json` schema, and the studio's Shoot pages. Everything runs on the person's machine.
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
  SHOT-LIST.md      the sheet, ordered by setup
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
3. **Plan, then the sheet.** Plan every filmed video before you hand it
   over ("Planning before filming" below), without asking: the storyboard
   then opens with the whole video playing on a stand-in, every scene on its
   card, and the person leaves notes and fills in the blanks (Capture, and
   the storyboard's "To capture" filter for what is left). A storyboard of
   empty "Tap to film" cards is not a hand-over. Then `launchclip shoot list
   <block>` for the pages to film from.
4. **Filming.** The person films. Faceless videos need no footage: start
   them now (step 6 with `--only`).
5. **Ingest.** Sort the footage into videos and scenes; settle what is
   unclear with the person.
6. **Make.** `launchclip shoot make <block>`, or build each video yourself
   (below).
7. **Review in the studio.** The person reviews every video in the studio,
   not in this chat: first the storyboard, then the draft. See "The review
   loop" below; it applies to filmed and faceless videos alike.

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
- **Plan the graphics too.** A `draw` request is a graphic scene of the
  finished video, planned before anything is filmed: write one for every
  list, number, step or comparison a scene says (`what`: "the three steps as a
  numbered list", `under`: the phrase it lands on). The storyboard then shows
  the whole video at the plan stage, not only the lines to say, and whoever
  builds the video makes each one the insert or panel scene on that phrase.
- A faceless video has a script and no scenes.

Good scenes: one to four sentences, short enough to say without a slip. Vary
shot size and framing between a video's scenes so each cut reads as meant.

### A demo talked over live: Screen + camera

Pick the **Screen + camera** editing style when the person shows something on
their screen and talks over it as they go: a demo, a walkthrough, a tutorial,
"show them how it works". Their screen fills most of the frame in a rounded
window on a soft gradient, their camera sits in a round bubble in the
bottom-right corner the whole way through, captions run along the bottom, and
the picture zooms into what they type or click, then back out. Not for a video
to camera with screenshots in it (that is a talking head with inserts), nor a
screen recording with a voice added later (Screen recording).

Plan it with `"style": "screen-camera"` on the video. Each scene is the screen
and the person's voice and camera over it, so make a scene a whole section (30 s to 2 min), not a sentence, and give it `shows`:
what is on the screen while its lines are said, as short steps separated by
semicolons, which the person follows while recording the screen ("Claude Code
in an empty folder: type the setup line; the steps scroll; click the studio
link"). `lines` stay the script word for word, as for any filmed
video; they are the prompt the person reads from, not words to recite to the
lens, and the take keeps what they actually said. `shot` and `framing`
describe the camera in the bubble (`medium-close`, "head and shoulders,
centred"). A scene said straight to camera with nothing on the screen
(a hook, why it matters, the sign-off) takes `"to_camera": true`: it is
filmed with the teleprompter like any line to camera and shown full frame, not
in the window.

```json
{ "id": "setup", "setup": "desk", "lines": "Open Claude Code in an empty folder and paste this one line. …",
  "shows": "Claude Code in an empty folder: type the setup line; the steps scroll by; click the studio link",
  "cue": "Talk it through as you go; pause while it runs", "framing": "Head and shoulders, centred", "shot": "medium-close" }
```

Record it **do, then say**, the default, so nobody has to read a script while
driving a demo. The storyboard lists the steps under its header, each with
how far it has got ("1 Record the screens · 2 of 6 ✓"), and its main button
is always the next one:

1. **Record the screens**: the browser shares
   one window or another tab, never the whole screen nor the studio (a
   browser that ignores those options offers its usual choice: pick a
   window). No talking. The scene's steps float beside it with **Next scene**
   and **Stop**, and a clock against the scene's aim (its voice at 2.5 words
   a second, or the plan's `seconds`): under, about right or long, a guide
   only. Each scene's screen is saved on its card, which shows it at once.
2. **Add your voice**: the studio plays each screen recording back full
   width, the scene's lines in a band at the top under the camera, while the
   camera and the microphone record. **→** or space saves the scene and goes
   on, **R** records the voice again (the screen is kept), **Esc** saves and
   stops. The studio has focus throughout, so the keys always work. The voice
   is lined up with the screen by the playback clock; a voice that runs past
   the screen holds its last frame.

Each card shows its two steps (**① Screen ✓ 17 s**, **② Voice: to add**); an
open card is those two parts, **Visual** (the screen recording: what to show,
the aim, **Record again**) and **Voice + camera** (on this computer or on your
phone, the script folded under **Script**), and is marked done once both are.
A scene is named by its first few words, not its whole script. A bar over the steps counts them
("4 of 15 steps done").

The voice can be added **on a phone**, whose front camera sits by the lines:
the voice tile's **On your phone** shows a code that opens the teleprompter on
that scene (with the studio started with `--tailscale`). It plays the screen
recording muted under the lines and records the front camera and microphone;
Space keeps it and goes to the next scene, R redoes it, Esc keeps it and
stops. The voice is filed as the screen recording's camera, lined up by the
playback clock, as on the computer. Scenes said to camera (`to_camera`) are a third step, **Film to
camera**. A recording that cannot be saved is kept on the page with **Try
again**, and a page older than its studio offers **Reload**. **Record live (talk over it)**, under More, is the second way:
one take of the screen, the camera and the voice together, the scenes stepped
through with → / R / Esc, the prompter showing each sentence's first words
rather than the script. A phone cannot share its screen: its main button
adds the voices waiting, then records the camera alone, in one take.

Another recorder (OBS, Screen Studio, Loom, QuickTime) works too: drop the
files in (**Add camera files**, or the block's `footage/` and `launchclip
shoot ingest`), and the long recording is cut into the scenes by its words.
A webcam saved as its own file goes with the screen recording when its name
says camera (`webcam`, `cam`, `camera`, `face`), lined up by the sound both
picked up; in OBS that is the Source Record filter on the camera, or a second
recording of the camera alone. One file with the camera already in it is
used as it is, with no bubble added.
`shoot make` composes every take into the look (`launchclip screen-camera`)
before joining them, so `assets/recording.mp4` is already the finished
picture: set `"editing_style": "screen-camera"` in `storyboard.json`, add no
camera moves of your own (no `punch-in`, no feel camera), and keep the
bubble's corner clear. Captions, chapter cards and the odd full-frame insert
go on top. The zooms come from where the screen changes; when one is wrong,
re-compose the take with a zoom list (`launchclip screen-camera --zooms
<zooms.json>`) rather than adding a camera move.

## 3 and 4. The sheet, and filming

```bash
launchclip shoot list <block>
launchclip studio <block> --lan
```

`shoot list` prints the sheet (every scene, grouped by setup, with the slate
to say before each take and a time estimate) and writes `SHOT-LIST.md`.
`studio` prints the addresses to give the person:

- `shoot:` on the computer, in two steps. **Storyboard** shows each video
  as cards from the plan, and everything is captured on them: under a card
  to capture, **Capture** opens the teleprompter at its scene or records the
  screen for B-roll, **Add file** takes a file; a take that could not be
  placed shows on the card it most likely is. **Make my video** is at the
  top. **Review** lists the drafts.
- `phone:` (with `--lan`) is the same cue cards on a phone or tablet on the
  same network, read-only. It does not record: the person films with their
  own camera and **says the slate before each take** ("video three, scene
  two"; "video three, b-roll one").

Put the videos' shape in the plan (`"aspect": "9:16"` for shorts): the sheet
then tells the person to film upright, and `shoot make` measures any
recording filmed the other way (the teleprompter records with the computer's
camera, which is sideways). When it reports that the head would fill the
crop, do not crop into the face: build that video stacked, as "A recording
filmed sideways" below says. When it gives a point instead, use it as
`base.focus`.

Tell the person the estimate and which way of filming suits them. The studio
runs until stopped; start it in the background and leave it running.

### Filming on a phone (Tailscale)

When the person wants their phone to film ("set up filming on my phone",
"film on my phone"), the phone needs the studio at an `https://` address, and
that is Tailscale. Check before you guide:

1. `tailscale version`. Missing: they install it on this computer and on the
   phone from <https://tailscale.com/download> (on a Mac, the App Store app or
   `brew install --cask tailscale`; ask before installing anything), then
   sign both in to the same account. Wait for them.
2. `tailscale status --json`: `BackendState` must be `Running` (else they
   open Tailscale and sign in), and `CertDomains` must list this computer's
   name. Empty: in the Tailscale admin console, DNS page, they turn on
   **MagicDNS** and **HTTPS Certificates**
   (<https://tailscale.com/kb/1153/enabling-https>). Wait for them, check
   again.
3. Stop the running studio and start it again with `--tailscale` in the
   background. Give them the `phone:` address it prints, and say the
   storyboard's **More** menu has it as a QR code to scan with the phone.

The full guide is `docs/guide/film-on-your-phone.md`. Never turn on Funnel or
change their Tailscale settings yourself.

## Planning before filming

A filmed video can be planned, and played, from its script alone, before
anything is filmed. It is free: no model call, nothing rendered.

```bash
launchclip shoot draft <block> --only <id>
```

writes, in `videos/<id>/`:

- `NARRATION.json`: the script's words at the plan's pace (2.5 words a
  second, a breath after each sentence), `"provider": "estimate"`;
- `assets/recording.mp4`: a stand-in for the presenter as long as the
  script (the person's own presenter clip from the studio gallery when there
  is one, else a drawn presenter);
- `assets/brief.md`, naming each B-roll shot still to film;
- `shoot/draft.json`, which marks the plan as made before filming.

Then write `storyboard.json` and `DIRECTION.json` on them exactly as step 3
of "Building a filmed video yourself" says, with no `base.edl` (there is no
cut yet), then `launchclip layout-check <project>` and `launchclip finish
<project> --plan-only` until its checks pass. Two differences:

- **B-roll still to film is a labelled card**: a full-frame `callout` insert
  with id `broll-<request id>`, `"title": "B-roll to film"` and the shot in
  `body`, on its phrase. Never a made-up screen or clip standing in for it.
- **Do not use `subject` commands**: the stand-in is not the person. Keep
  cards beside where a head would be.
- **Screen + camera** (`"style": "screen-camera"`): the stand-in is already
  the whole look, a looped product flow in the window with the stand-in in
  the bubble, so plan only what goes on top: captions, chapter cards and the
  odd insert, clear of the bubble's corner. The brief lists what each scene
  shows on the screen.

The studio's storyboard plays it (**Play it**) and shows each scene marked
**You film** or **Made for you**. Work the person's notes on it as "The
storyboard, before a render" says. Do not render it: an approval waits for
the real take.

**After filming: re-time, do not plan again.** When the take is cut (step 1
of "Building a filmed video yourself", `NARRATION.json` written from the real
words):

```bash
launchclip shoot retime <block> --only <id>
```

moves every scene, section and hidden caption stretch in `storyboard.json`
onto the words as they were said, sets `base.edl` to the cut and the length
to the take. The scenes keep their ids, so the person's notes stay on them.
Then replace each `broll-<id>` card with the clip that was filmed (a `clip`
insert on the same phrase) or, when none was, the row of step 3's table that
fits; check it with `layout-check` and `finish --plan-only` as usual. Skip
step 3's writing: the plan is the one the person already looked at.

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
the studio's **Capture** step, where each can be played and placed. Then:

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
doctor --models` says which keys it finds and where it looked;
`~/.launchclip/.env` is read wherever the command is started). With no key,
or when the person works with you, build the videos yourself, as below: that
needs no key at all. For each filmed video it prints what the recording edit did
to the takes: reviewed, cut but not reviewed (make cannot review its own cut,
with or without a key: it uses the cut and says so), or unedited because the
edit stopped. Pass that on to the person; never hand over a draft as edited
when it is not.

## Building a filmed video yourself

When there is no model for the CLI, or the person wants you to direct, you are
the editor and the reviewer. This is the whole path; it calls no model. The
studio's **Make**, **Approve** and scene notes start you on it with a task on
standard input: do what the task names, by these steps.

```bash
launchclip shoot status <block>
launchclip shoot make <block> --prepare [--only <id>,<id>] [--aspect 9:16]
```

joins each filmed video's takes into `videos/<id>/assets/recording.mp4`
(voices a faceless script into `assets/voiceover.wav`), with any B-roll and a
`brief.md`. Pass `--aspect 9:16` when the plan names no `aspect`: without a
shape nothing is measured, and `brief.md` will not say that a recording was
filmed sideways. Read each `brief.md`: it says how the recording was framed
and which B-roll was asked for and not filmed.

A project folder that already holds a `recording/` from other footage (an
earlier join) is not cleared: move the old folder aside before you edit the
new recording, never over it. Never delete, move or overwrite anything in
`takes/` or `footage/`.

Then, in each `videos/<id>/` of a filmed video:

**1. Edit the recording, and review the cut.**

```bash
launchclip edit-recording assets/recording.mp4 --out recording --aspect 9:16
```

It cuts pauses, fillers and repeated lines and stops at
`needs-semantic-review`: the cut is made, and it wants a reader. Read
`recording/recording-qa.json` and, in `recording/qa/attempt-N/`,
`rendered-transcript.json` (what the cut says), `plan.json` (what was removed
and why) and `joins.json` (each join, measured).

- Compare the rendered transcript with the video's script in
  `shoot-plan.json`. Every sentence whole, in order, nothing said twice,
  nothing begun and dropped. A word the person said differently from the
  script ("shot list" for "shoot sheet", two sentences joined with "and") is
  in `recording/source-transcript.json` too: that is their delivery, not a
  fault of the cut, and no finding. The captions follow what was said.
- `issues` marked `"blocking": false` (timing differences between the two
  transcribers) need nothing. A blocking `asr-disagreement` is two
  transcribers hearing different words: settle it from the script, as a
  `transcript_resolutions` entry.
- If the cut is wrong (a sentence clipped, a fragment left in), say so as a
  finding (`orphan-fragment`, `broken-sentence`, `unintended-repetition`,
  `missing-context`, `unclear-audio`, each with `start_seconds`,
  `end_seconds` and an explanation). The edit is then not published, which is
  right: fix the take (`launchclip shoot assign … --mark redo`, or ask for
  another) instead of approving it.

Write the receipt outside `recording/`, copying `evidence_hash` from the
report, and run the same command again with it:

```json
{"reviews":[{"evidence_hash":"<from recording-qa.json>","coverage_complete":true,
  "findings":[],"transcript_resolutions":[],"acoustic_resolutions":[]}]}
```

```bash
launchclip edit-recording assets/recording.mp4 --out recording --aspect 9:16 --qa-decisions shoot/qa-review.json
```

`"status": "ready"` publishes `recording/edit-plan.json` and
`recording/words.json` (the words on the edited timeline, a bare list of
`{"word", "start", "end"}`). Write them into `NARRATION.json` with each
`word` renamed `text`
(`{"schema_version":"launchclip.narration.v1","provider":"recording","words":[{"text","start","end"}]}`).
Their last `end` is the video's `format.duration`.

**2. Find the presenter.**

```bash
launchclip subject probe assets/recording.mp4 --json      # usable: true → effects on the person are allowed
launchclip subject track assets/recording.mp4 --project . # where the face is: cards are kept off it
launchclip subject matte assets/recording.mp4 --range <in>-<out> --project .   # only for a passage you will light
```

The matte range is in seconds of `assets/recording.mp4` (before the cut);
`recording/edit-plan.json` maps them.

A project with `shoot/draft.json` was planned before filming: after step 1,
run `launchclip shoot retime` ("Planning before filming") instead of writing
step 3's storyboard anew.

**3. Write `storyboard.json` on the edited recording**, the way the
create-video skill does for any recording (`references/recorded-video.md`):
`"lane": "footage-led"`, `"base": {"src": "assets/recording.mp4", "edl":
"recording/edit-plan.json", "fit": "cover"}`, `"audio": {"words":
"NARRATION.json"}`, captions as an overlay (`{"type": "captions", "style":
"word-highlight", "position": "lower-third"}`; in a stacked video the
position is `"seam"`, see below).

Choose each scene from what is being said at that moment, not from a
template. What the library has for a person on camera:

| When the line is | Use | Notes |
|---|---|---|
| the hook, or one word that carries the claim | `bar-word`, `emphasis-caption` | `bar-word` keeps captions; `emphasis-caption` hides them, so keep it short |
| a stressed word, a verdict | `punch-in` | on the word; it is a presenter effect |
| a turn, a warning, a change of mood | a light on the person: `light-low-key`, `light-rim`, `light-spot`, `light-golden-hour`, … | needs the matte; one at a time |
| a place, a date, a label for the scene | `corner-notes`, `cinema-bars`, `lower-third` | quiet; they dress, they do not explain |
| a phrase to sit beside the person | `edge-type`, `footage-callout` | at the edge, off the face |
| a list of things named one by one | a full-frame **insert** (`"insert": true`): `icon-row` with `"variant": "list"` and `"surface": "plate"` (large numerals, a rule under each row, free type), or `item-list` | one item for each thing said, each `at` its word; a title that finishes the sentence ("AI is moving into") |
| a number, a comparison | an insert: `count-up`, `compare` … | the figure lands on its word |
| B-roll the plan asked for that was not filmed (`brief.md` says so) | the row above that fits the phrase: a list row, a card, a drawn insert on the phrase's words | never a made-up screen or clip standing in for the real thing; tell the person the shot is missing and what covers its line |
| B-roll the person filmed | a `clip` insert (`{"id": "broll-1", "module": "clip", "insert": true, "start": 3.2, "end": 5, "params": {"media": {"src": "assets/broll-1.mp4"}}}`), or a `media-window` when there is room beside the person | `brief.md` names each file and the phrase it plays under: start the scene on the phrase's first word and end it on its last, so the cut away and the cut back land on the words. Captions stay on over it |

Rules that decide whether it passes:

- **Cut away from the face.** A short on a talking head needs full-frame
  inserts for 15% to 65% of its length, and something on screen besides the
  person and the captions for 35% to 92% (profile `short-talking-head`).
- **Presenter effects are rare.** Punch-ins and lights together under 35% of
  the length, at least 3 seconds apart: each one should land.
- **Nothing on the face.** Cards go beside, above or below the head; a module
  that places itself (`bar-word`, `edge-type`, `lower-third`) is put where its
  `position` or `side` says.
- **Every third of the frame gets something** at least every 4 seconds: a
  lower card, a side card and an insert in turn do it.
- **Open faster than the rest.** `finish` measures pace on the rendered
  picture: the first 3 seconds need at least two changes it can see, and more
  a minute than the rest of the video. What it sees reliably is a cut (to or
  from an insert) and a push-in. A small card arriving over a moving person
  often does not register, however it is timed. So put a cut or a `punch-in`
  inside the first 3 seconds: a title card over the opening words that cuts
  to the face is one way.
- **A card and the captions should not say the same words at once.** When a
  card's own text is what is being said (a list landing row by row on its
  words), take the captions off for that stretch with the captions overlay's
  `"hide": [[start, end]]`, as long as everything hidden stays within the 15%
  below; when the list runs longer than that, leave the captions on. The
  `caption-echoes-headline` finding reads a card's headline, not a list's
  rows, so check a list yourself.
- **Captions stay on.** Modules that hide the captions (`hook-title`,
  `emphasis-caption`) may cover at most 15% of the narration in total.
- **Text stays long enough to read.** A card must be fully shown for 0.22 s a
  word and at least 1.2 s, between its reveal and its exit; make the scene
  long enough or cut the words.
- **A moment must fit its scene.** A module's reveal has to fall inside a
  window after the scene starts (`launchclip layout-check` names the window);
  start the scene a beat before the word.

**A recording filmed sideways (stacked).** When `brief.md` says a 9:16 crop
would fill the frame with the head, the presenter goes in the lower half
under a graphics panel, and the storyboard changes in five places:

- **The base keeps the whole head.** `"fit": "cover"` is worked out against
  the whole canvas and cuts the forehead; `"fit": "contain"` alone leaves a
  small letterboxed picture. Crop the sides of the recording to the window's
  shape instead: for a 16:9 recording `"base": {…, "fit": "contain", "crop":
  {"left": 0.184, "right": 0.184}}` with sections of `"share": 0.5`. The head
  is whole and about 40% of the width. Shift the two crops when
  `subject probe` puts the head off centre.
- **Stacked sections cover only the stretches where the face shows**:
  `{"id": "open", "start": 0, "end": 3, "layout": "stacked", "side":
  "bottom", "share": 0.5, "panel": "bg", "transition": {"type": "cut"}}`.
  Leave the time of each full-frame insert outside every section: an insert
  inside a stacked section is laid out for the panel and leaves the lower
  half of the frame empty.
- **Captions go on the seam**: `{"type": "captions", "style":
  "word-highlight", "position": "seam"}`. `lower-third` lands on the face.
- **A panel scene is an overlay with a `rect` in the panel**, above the
  captions: `"track": 1` and `"rect": {"x": 80, "y": 280, "width": 860,
  "height": 520}` at share 0.5. Without a rect a card can land on the face.
  `hook-title`, `concept-card`, `icon-row` and a three-row `checklist` fit;
  `count-up` and a four-row checklist do not (put those in an insert). Give
  an insert's own card a rect in the middle of the frame (`"y": 420,
  "height": 660`), so it does not sit at the top with nothing under it.
- **A flat panel reads as bland.** Give every full-frame insert a moving
  backdrop: `"backdrop": {"kind": "bokeh", "params": {"tint": "primary"}}`
  together with `"ambient": {"background": true}` on the scene (a footage-led
  story draws no backdrop without the second). The panel above the presenter
  takes a flat brand colour only, so put the scenes that carry the look in
  inserts, and prefer a scene that moves on the words (`terminal-session`
  typing a command, a list landing row by row) to a static card.
- **A caption line can outlive its sentence.** Where a pause follows an
  insert, the last caption stays up over the face: hide it for the pause with
  the captions overlay's `"hide": [[from, to]]`, and look at a still there.
- **The gates measure a full-frame presenter**, and a stacked video passes
  them like this: no stretch of face longer than 4 seconds without an insert
  (the density gate does not count the presenter's window, so their third of
  the frame reads as empty); inserts for at least 15% of the length; and the
  panel left empty across the pauses between sentences, about 8% of the
  length in all (coverage tops out at 92%). Opening changes: two `punch-in`
  steps inside the first 3 seconds do it.

Never put a figure on screen that the person did not say or the brief does
not give: "a few minutes" is not "4 min".

**4. Write `DIRECTION.json`**: every word of the narration in a line, each
line with what it is (`intent`) and how it is treated (`dress` and `insert`
name their scenes; `face` and `camera` say why):

```json
{"schema":"launchclip.direction-map.v1","profile":"short-talking-head","sections":[{"id":"s1","layout":"full","lines":[
  {"words":[0,9],"intent":"hook","treatment":"dress","scenes":["competing"]},
  {"words":[10,15],"intent":"claim","treatment":"dress","scenes":["every-industry"]},
  {"words":[16,23],"intent":"list","treatment":"insert","scenes":["roles"]},
  {"words":[24,27],"intent":"claim","treatment":"face","why":"the verdict is said eye to eye"}]}]}
```

**5. Check, then plan.**

```bash
launchclip layout-check .     # fix every error it names; read its warnings
launchclip finish . --plan-only
```

Then follow "The review loop" below: the person approves the storyboard in
the studio before anything renders.

## Building a faceless video yourself

After `--prepare`, `videos/<id>/assets/voiceover.wav` is the script said as
written by a local voice (not the person's: tell them), and
`shoot/voiceover.json` has its words. Copy that file to `NARRATION.json`,
then write the storyboard the way the create-video skill writes any
voiceover video: `"lane": "voiceover-motion"`, `"audio": {"voice":
"assets/voiceover.wav", "words": "NARRATION.json"}`, a scene for each
sentence from the module table of `references/storyboard-modules.md`,
captions on, and a `DIRECTION.json` with profile `animated-explainer-reel`.
Then `launchclip layout-check .` and `launchclip finish . --plan-only`, and
follow "The review loop" below.

## The review loop

The studio is where the person reviews. Do not review the video for them in
this chat, do not run a critic they did not ask for, and do not render again
and again on your own judgement: each round goes through their notes.

1. **Plan.** `launchclip finish <project> --plan-only` (seconds, renders
   nothing). Fix what `layout-check` and the plan's checks name.
2. **Hand over the storyboard.** Make sure the studio is running
   (`launchclip studio <block>`, with `--tailscale` when they use a phone) and
   give them the link to the video's **Storyboard** step.
   Stop and wait for their notes; work them as below.
3. **Render once**, on their approval: `launchclip finish <project> --quality
   draft` with the same flags. Fix a failed gate before you hand it over; do
   not report a draft as done with a failed gate.
4. **Hand over the draft**: the link to **Open the draft**. Stop and wait.
   Work each note on the scene it names (`--scene <id>`), and answer it with
   `launchclip notes done`.
5. **Finals** only when they approve the draft, and ask first.

Music: `finish` uses the free synth bed unless told otherwise. Pass `--music
elevenlabs` only when the person has asked for paid music in this
conversation; a key in `.env` is not a yes.

## The storyboard, before a render

A project you have planned (`launchclip finish <project> --plan-only`) shows
in the studio under **Storyboard**: the person sees
each scene as a live frame and leaves notes on a scene. Work the notes
without rendering:

1. `launchclip notes list <project>` shows each note with its scene.
2. Change `storyboard.json`, then `launchclip finish <project> --plan-only`
   again (the flags you planned with). It takes about a second and renders
   nothing; the page shows the changed frame by itself.
3. `launchclip notes done <id> <project> --reply "what changed"`. The reply
   appears beside the note, with Looks right and Undo. Undo restores the
   plan files from before your change, so read `storyboard.json` again
   before the next edit.
4. A note marked `approve` saying the storyboard is approved is the go-ahead
   to render: `launchclip finish <project>` with the same flags, without
   `--plan-only`.

## A note on a rendered draft

**Open the draft** shows the render with its timeline, and a note left there
names its scene. Change that scene in `storyboard.json`, then render it alone:
`launchclip finish <project> --scene <id>` with the flags of the draft (it
re-renders that scene, splices it into the draft and reuses the rest; about
half a minute). Answer with `launchclip notes done`. The page picks up the
new render by itself. A note saying a change was undone means the plan files
were restored: read `storyboard.json` again and render that scene from it.

## Review page

The drafts are ordinary projects. `launchclip studio <block>` lists them on
its review page too, and notes left there reach you as for any draft
(`launchclip notes list <block>`): apply each, render the scene again, and
answer it with `launchclip notes done`.
