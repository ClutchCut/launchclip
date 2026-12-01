# A shoot block: film several videos in one sitting

A shoot block is one folder for one sitting: a handful of videos, one plan of
what to film, and one sheet that orders the filming so you set up each place
once. Everything runs on your machine.

```text
my-block/
  ideas.json          the ideas proposed, their scores, and which are picked
  shoot-plan.json     the videos, their scripts, and the scenes to film
  SHOT-LIST.md      the sheet, written by `launchclip shoot list`
  footage/            the files from your camera
  takes.json          every take, and the video and scene it belongs to
  INGEST-REPORT.md    what matched, what is unclear, what is still to film
  videos/<id>/        one project per video: its footage, its draft, its review notes
```

## Start from a theme

With your agent, say what the block is about and it does the rest of this
page with you: the `launchclip-shoot-block` skill
(`launchclip skills install --agent claude --skill launchclip-shoot-block`).
Headless, three commands get you to a plan:

```bash
launchclip shoot ideas my-block "A week at the yard in winter" --brand "A small livery yard; for owners of one or two horses"
```

```text
A week at the yard in winter: 10 ideas, 5 picked

[x] what-a-vet-bill-hides  passed  faceless, data-explainer
    What a vet bill hides
    "A vet bill has 4 parts, and only 1 of them is the vet."
[x] the-gate-latch-trick  passed  filmed, short-form
    …
[ ] why-we-stopped-rugging  failed  filmed, story
    Why we stopped rugging
    "We stopped rugging."
    fails specific_claim
```

Each idea is **filmed** or **faceless**, has one of the
script formats of `launchclip make --format`, and a hook. Every hook is scored by the same
[scorer](scoring.md) as `launchclip score`, against the starter rubric or your
own (`--rubric`); the rubric's questions are also what the writer is told to
meet. The best five that did not fail are picked. `--collection <id>` takes
the brand from a [collection](collections.md): its title and its `RULES.md`.
Without the scorer's key the ideas are still written, and say plainly that
they are not scored.

Choose your own five to ten, in the order you want them numbered:

```bash
launchclip shoot pick my-block the-gate-latch-trick,what-a-vet-bill-hides,three-feeding-mistakes
```

Then say where you can film, in your own words:

```bash
launchclip shoot plan my-block --write --duration 40 \
  --setups "My desk by the window, phone on a tripod, clip-on microphone. Also the yard gate, handheld."
```

This writes a script for each picked idea with the same script pass and
checks as `launchclip make`, then cuts each filmed script into scenes: where
each scene starts and ends, its setup, how to say it, the framing, and any
B-roll worth filming. The lines of a scene are cut from the script itself, so
they cannot drift from it. The scripts are kept in `ideas.json`; read them
before you film, and edit `shoot-plan.json` freely: the check below tells you
if a scene and its script fall out of step.

Ideas and scripts need a model, as `launchclip make` does (`launchclip doctor
--models`); a local one works (`--model ollama:<model>`).

## The plan

`shoot-plan.json` is written by `shoot plan --write`, by your agent, or by
hand, and checked by LaunchClip:

```bash
launchclip shoot plan my-block
```

```text
Stable week: the plan can be filmed.
  video 1  filmed   short-form     Three feeding mistakes (3 scenes)
  video 2  faceless data-explainer What a vet bill hides
  video 3  filmed   short-form     The gate latch trick (2 scenes)
2 to film in 2 setups, about 12 minutes; 1 faceless.
```

A video is **filmed** (you talk to the camera) or **faceless** (voiceover and
graphics; nothing to film). A filmed video is cut into **scenes**, and each
scene is filmed in one of the block's **setups**.

```json
{
  "schema": "launchclip.shoot-plan.v1",
  "title": "Stable week",
  "setups": [
    {
      "id": "desk",
      "where": "Desk by the window",
      "lighting": "Window light from the left",
      "camera": "Phone on a tripod at eye level, upright",
      "audio": "Clip-on microphone"
    }
  ],
  "videos": [
    {
      "id": "feed",
      "title": "Three feeding mistakes",
      "kind": "filmed",
      "format": "short-form",
      "hook": "Most people overfeed in winter.",
      "script": "Most people overfeed in winter. Weigh the hay, don't guess it.",
      "scenes": [
        {
          "id": "s1",
          "setup": "desk",
          "lines": "Most people overfeed in winter.",
          "cue": "Flat and certain, straight to the lens",
          "framing": "Centre, eyes on the upper third",
          "shot": "medium-close",
          "seconds": 3
        },
        {
          "id": "s2",
          "setup": "desk",
          "lines": "Weigh the hay, don't guess it.",
          "cue": "Slower; hold up the scales on \"weigh\"",
          "framing": "Left of centre, room for the scales",
          "shot": "medium",
          "broll": [
            {
              "what": "Hay net on the hanging scales",
              "why": "the number is the proof",
              "under": "Weigh the hay",
              "source": "film"
            }
          ]
        }
      ]
    },
    {
      "id": "numbers",
      "title": "What a vet bill hides",
      "kind": "faceless",
      "format": "data-explainer",
      "script": "A vet bill has four parts, and only one of them is the vet."
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `aspect` | Optional: `9:16`, `16:9` or `1:1`, the shape the block's videos are made in. The sheet then says how to hold the camera, and `shoot make` gives it to every video. |
| `setups[]` | `id`, `where`, `lighting`, `camera`, `audio`, and an optional `notes`. Each is a few words to the person filming. |
| `videos[].kind` | `filmed` or `faceless`. |
| `videos[].format` | `short-form`, `promo`, `explainer`, `data-explainer` or `story`: the same script formats as `launchclip make --format`. |
| `videos[].script` | The whole script. |
| `scenes[].lines` | The words to say in this scene. |
| `scenes[].cue` | How to say it. |
| `scenes[].framing`, `shot` | Where you sit in the frame, and the shot size: `wide`, `medium`, `medium-close` or `close`. |
| `scenes[].seconds` | The target length. Left out, it follows from the words at 2.5 words a second. |
| `scenes[].broll[]` | Optional. `what` to capture, `why`, the spoken phrase it plays `under` (ten words at most, said in that scene), and its `source`: `film` (real footage you must shoot), `library` (footage you already have) or `draw` (LaunchClip draws it). |

The check that matters: **a filmed video's scenes say its script word for
word, in order**. Punctuation and capitals are ignored; a dropped, changed or
added word is not, and the message says where:

```text
shoot-plan.json cannot be filmed yet (1 problem):
  - video feed: the scenes do not say the script word for word: at word 11
    the script says "… told us after ninety days …" and scene s2 says
    "… showed us after ninety days …"
```

Every other mistake (a scene in a setup that does not exist, a B-roll phrase
that is not in its scene, too many words for the seconds given) is listed in
the same pass. A block holds up to 20 videos.

## The shot list

```bash
launchclip shoot list my-block
```

merges every video's scenes into one sheet **ordered by setup**: everything
filmed at the desk, then everything filmed at the gate, whichever videos the
scenes belong to. It prints the sheet and writes `SHOT-LIST.md`.

Each scene has a **slate**, the words to say out loud before the take:
`"video one, scene three"`. Videos and scenes keep their number from the plan,
so the slate is enough to sort the footage afterwards. B-roll you film has one
too: `"video one, b-roll one"`.

When the plan says the videos' shape (`"aspect": "9:16"`), the sheet and the
cue cards say how to hold the camera, once for each setup: **film upright**
for a tall video. A camera held sideways keeps a third of its picture in a
9:16 video, and a close-up then has no room for anything beside the face.

The time estimate is the speaking time three times over (a slate, two takes
and a breath), five minutes for each setup and a minute for each B-roll shot
to film.

## On your phone, and on paper

```bash
launchclip studio my-block --lan
```

```text
shoot:   http://127.0.0.1:4400/shoot?b=my-block
phone:   http://192.168.0.20:4400/shoot?b=my-block (the shot list only, for devices on this network)
```

Open the `phone:` address on a phone or tablet on the same Wi-Fi and stand it
beside the camera.

- **Cards** shows one scene a screen: the slate, the lines in large type, how
  to say it, the framing. A card for each setup comes first, with its light,
  camera and sound. **Filmed, next** ticks the scene off (remembered on that
  device) and moves on; the arrow keys work on a computer.
- **Sheet** is the whole block on one page, with a box to tick for each scene.
  **Print** prints it, a setup to a page.

Without `--lan` the studio answers on `127.0.0.1` only. With it, another
device is given the shot list and nothing else: it cannot open the gallery,
a project or a render, and it cannot change anything.

The phone page shows the sheet; it does not record. A phone's browser does not
allow camera access on a plain local address, so film with your own camera
app, or start the studio with `--tailscale` and record in the phone's browser
([Film on your phone](film-on-your-phone.md)). Say each take's slate first, and the footage sorts itself
([Hand over the footage](#hand-over-the-footage)).

## Or film at your computer: the teleprompter

```bash
launchclip studio my-block
```

The studio's **Shoot** section has two steps a video: **Storyboard** (each
video as cards: what is said, what is on screen, how it is captured) and
**Review**. You capture on the storyboard's cards ("2 of 3 captured" beside
the title). B-roll on a computer has **Capture** under its card: the browser
asks which window, tab or screen, and the recording is filed under that shot
when you press Stop. Every card to capture has **Add file**. **Capture** under
a line to camera opens the teleprompter on its scene, and it takes the whole
window:

1. Press `Space` to turn on the camera. The browser asks once for the camera
   and microphone. The picture fills the window, behind the lines, darkened
   where the words are so they read over a bright room. For a vertical video
   two dashed lines mark the part that is kept: stay inside them.
2. Press `Space` to record. After a count of three in the middle of the
   window the scene's lines move at your pace, the sentence to say now at
   full brightness. While it records the window has a red border and a `REC`
   badge with the time.
3. Press `Space` again to **keep the take and move to the next scene**. The
   take is saved while you carry on. `R` throws the take away and starts the
   scene again; `P` keeps it as a pickup (a part said again, used after the
   main take) and stays on the scene; `Esc` stops without keeping.
4. `[` and `]` change the speed, `-` and `+` the text size, the up and down
   arrows move the current sentence, the left and right arrows change scene.

**On a prompter's display.** Drag the window to the display in front of the
lens. `F` is the clean view: only the picture, the lines, the recording state
and the scene; the controls come back while the mouse moves, or with `F` or
`Esc`. `Shift` `F` makes that window full screen. The text and the picture
follow the window's size and shape; in a tall window the kept part of a
vertical video fills it.

**Settings** (`S`) open at the side and close again: speed, text size, how
the lines move (`T`), what is behind the text (`B`: the picture, or plain
black for beam-splitter glass in a bright room), mirrored text for a glass
(`M`), a mirrored picture (`V`), the camera and microphone, and the takes of
the scene. The recording itself is never mirrored. Every setting, and the
scene you were on, is still there after a refresh.

A kept take is saved to `my-block/takes/` as an MP4 and filed under its video
and scene straight away: no slate, no ingest. The scroll is **timed** or **by
hand**. It does not follow your voice: browsers recognise speech by sending
the sound to an online service, and everything here stays on your machine.

It needs FFmpeg (`launchclip doctor`), and works at the `127.0.0.1` address
only: that is where a browser allows a camera, and the studio accepts a take
from its own page and nowhere else. You can mix both ways in one block, some
scenes at the computer and some on a camera.

## Hand over the footage

Copy the files from your camera into `my-block/footage/` (or name any folder,
a camera card included) and run:

```bash
launchclip shoot ingest my-block
```

Each file is transcribed on your machine with Whisper, once. A long recording
is cut at its slates, and every take is given to a video and scene:

1. **By slate.** "Video one, scene three" settles it. Numbers are understood
   as words or digits, and "b-roll" however it is transcribed.
2. **By its words**, when there is no slate: the take goes to the scene whose
   lines it says. One take that runs through several scenes of a video holds
   all of them.
3. **B-roll** with no scene goes to the request its slate names, or the one
   its file name or spoken description fits (`hay-net-scales.mov`). A clip
   with no sound (a screen recording, a muted shot) is not transcribed: it is
   sorted by its name.

```text
# Takes: 7 of 8 assigned

Video 1 (feed) Three feeding mistakes: every scene has a take
  scene 1 (s1)  uses t2 of t1, t2
  scene 2 (s2)  uses t6
  scene 3 (s3)  uses t3
Video 3 (gate) The gate latch trick: every scene has a take
  scene 1 (s1)  uses t4
  scene 2 (s2)  uses t5

## Unmatched (1): not used unless you assign them

- t8  footage/IMG_05.m4a 0:00–0:03  "Right, lunch is at 1, and then we do the paddock."
  the words fit no scene of this block

Ready to make: feed, gate.
```

**Forgot the slate, or ran straight on?** A take that runs through several
scenes of a video is cut between them, in the pause, and each part goes to
its own scene. If it cannot be cut cleanly (a scene trails off half said), the
whole take is listed as ambiguous for you to place.

**Talked before or after the scene?** Words at the ends of a take that are
not the scene's ("okay, going again", a sentence you began and dropped) are
cut off, and the report lists what was cut. One stray word is left alone: it
may be a mishearing.

**Started a scene again?** When a take holds two attempts at its scene (you
stumble, stop, and start the scene from its first words), the attempt that
says the scene best is kept and the other is cut off. The report and the
storyboard say which was dropped and what it said. A stumble you correct
mid-sentence, without going back to the start of the scene, is left in the
take: the recording edit inside `launchclip shoot make` removes repeated
phrases and false starts, as it does for any raw recording. Takes recorded in
the teleprompter are not transcribed here, so they rely on that edit too.

**Nothing is guessed.** A take is *ambiguous* when two videos say the same
line, when only part of a scene was heard, or when the slate names one scene
and the words are plainly another. An ambiguous or unmatched take is used for
nothing until you place it:

```bash
launchclip shoot assign my-block t6 feed/s2        # a scene
launchclip shoot assign my-block t9 feed/broll/b1  # a B-roll request
launchclip shoot assign my-block t8 none           # leave it out
```

or open the **Storyboard** of `launchclip studio my-block`: each one shows on
the card it most likely belongs to, with **Use this** and **Leave out**.

**Which take is used.** The last take of a scene, the same way the recording
edit keeps the later attempt inside one file. To choose another, mark it:
`--mark good` uses that take, `--mark redo` rules one out, and `--mark pickup`
adds a partial retake after the scene's main take.

`launchclip shoot status my-block` prints the report again at any time. Run
`ingest` again after adding footage: only new files are transcribed, and take
ids, marks and anything you assigned by hand stay as they are.

## Make the block

```bash
launchclip shoot make my-block --aspect 9:16
```

```text
made     feed     my-block/videos/feed/renders/draft.mp4
made     numbers  my-block/videos/numbers/renders/draft.mp4
waiting  gate     no take yet for scene s2
review the drafts: launchclip studio my-block
```

Every video goes through [`launchclip make`](headless.md) in its own project
under `videos/`:

- **A filmed video.** Its chosen takes are joined in scene order, slates and
  spare takes left out, into one recording. Make treats it like any
  [raw recording](raw-footage.md): pauses, fillers and repeated lines are
  edited out, and the video is built on what you said. B-roll you filmed is
  put beside it with a note of the phrase it plays under.
- **A faceless video.** Its script is voiced exactly as written, and make
  builds the pictures on that voiceover. It needs no footage, so it can be
  made before you film anything: `launchclip shoot make my-block --only numbers`.

A filmed video **waits** while a scene has no take, or while an ambiguous take
may belong to it. The rest of the block is made.

Flags that are not `shoot make`'s own go to every make, so the block shares a
look: `--aspect`, `--style`, `--renderer`, `--model`, `--voice`, `--quality`.

**Filmed the other way round?** When the plan says the videos' shape and a
recording does not have it, `shoot make` measures what a crop would keep and,
with the local subject probe, how much of it the presenter's head would fill:

```text
recording.mp4 was filmed sideways (1920×1080) for a 9:16 video: a 9:16 crop
keeps 32% of the picture, and the head would fill 81% of its width, with no
room for anything beside it. Keep the whole recording in view instead of
cropping into the face: …
```

A wider shot is cropped, centred on the head (the note gives the point). A
close-up should not be: the whole recording is kept in view in the stacked
layout with the footage contained in its window, which an agent building the
video writes in its storyboard; `launchclip make` fills its presenter window
and cannot do this yet. The cheap fix is at the shoot: film upright.

**How many at once.** Videos are planned a few at a time (`--jobs`, by default
the machine's plan slots). Renders, the voice and local models take their turn
in the [machine queue](capacity-and-queue.md), so a block never asks more of
the machine than one make would: `launchclip queue` shows what is running.

**Disk.** Before anything starts, the free disk is checked against what the
block needs: 0.4 GB for each video, the footage it uses twice over, and 2 GB
spare. A block that does not fit is refused, and says so:

```text
This block needs about 4.1 GB free (4 videos at 0.4 GB, 0.3 GB of footage 2
times over, 2 GB spare) and my-block has 1.5 GB. Nothing was started. Free
2.6 GB, or make fewer at a time: --only feed
```

**Running it again** makes only the videos whose takes or script have changed
since their draft; `--again` makes them all anew.

**With your agent directing.** `launchclip make` plans each video with a model
of its own. If you would rather your agent build the videos (or no model is
set up for the CLI), stop one step earlier:

```bash
launchclip shoot make my-block --prepare
```

Each project gets its joined recording (or voiceover), any B-roll and a
`brief.md` in `assets/`; no model is called and nothing is rendered. Your
agent then makes each video in its folder the way it makes any video from a
recording.

In the studio this is the main way: **Make my video** on the storyboard hands the video
to your own agent, after asking once and showing the command it starts
([The studio](studio.md#your-agent-started-from-the-page)). With no agent on
the computer the page gives you the sentence to paste into yours.

## The storyboard: the whole video, from the plan to the draft

Every video of a block has a **Storyboard** from the moment it is planned. It
is the video card by card, in the order the viewer sees it. Each card says
what is said, what is on screen, and where the picture comes from:

| Card | Means |
|---|---|
| You, to camera | A scene you film. It shows its take once there is one. |
| B-roll you film | A shot you collect, under the phrase it plays over. |
| B-roll from the library | Found for you. |
| Graphic | A motion or drawn scene, made for you. |
| Voice and pictures | A line of a faceless video. |

The **shot list** is the same cards, those you film or collect, grouped by
where you film them. The storyboard says how many are done and opens it.

Click a card to **Keep** it (`K`) or **Change** it (`C`): a change is a note
on that card, the same notes the review page keeps, and your agent reads it
with `launchclip notes list`. One button follows the video: **Film these**
while a scene is still to film, then **Make my video**, then **Open the
draft**. B-roll still to collect never holds the video back.

Before the video is planned the cards are the plan in words. Once it is
planned (`launchclip make ... --stop-after storyboard`, or an agent ending
its build with `launchclip finish <project> --plan-only`) each card is a
frame of the live preview, and the scenes the plan added (a title, a list, a
figure) are cards too. When the agent has changed the plan and answered a
note, the reply and the changed frame appear by themselves, with **Looks
right** and **Undo**; undo puts the plan back as it was before that change
(and before any change made after it). Nothing is rendered on this screen at
any stage, so a round of changes takes seconds.

**Plan it before you film.** A filmed video can be planned from its script
alone, so you see and change the whole video before recording anything.
**Plan it first** on the storyboard hands it to your agent, or:

```bash
launchclip shoot draft my-block --only feed
```

writes the script's words at the plan's pace (2.5 words a second) and a
stand-in for you: your own presenter clip from the gallery, or a drawn
presenter. Your agent writes the storyboard on them and plans it with
`launchclip finish <project> --plan-only`: free, nothing rendered. **Play
it** plays the whole video live, each card marked **You film** or **Made for
you**, B-roll still to film as a labelled card. Once you have filmed and the
take is cut, the same plan moves onto your real words:

```bash
launchclip shoot retime my-block --only feed
```

Scenes, their choices and your notes on them carry over; nothing is planned
again.

## The draft and its timeline

A rendered video opens from **Review** with **Open the draft**: the video,
what the selected scene holds (your take, the graphic, anything over it, the
captions), and a timeline with a row for scenes, one for graphics and one for
the voice. Click a block to open that scene, click empty time to move there,
`Space` plays and pauses. Click anything in the scene's list to start a note
about it, and send it. Your agent changes that scene and renders it alone
(`launchclip finish <project> --scene <id>`, which splices it into the draft
and reuses every other scene); the new draft and the reply appear on the page
where you were watching. **Undo** puts the plan back and asks the agent to
render the scene again. Blocks cannot be dragged yet: timing changes go
through a note.

## Review

The drafts are ordinary projects, so they appear on the
[studio's review page](studio.md):

```bash
launchclip studio my-block
```

Leave notes on a scene or a time range; your agent picks them up and answers
them, as for any other draft. `launchclip shoot status my-block` shows where
every video stands.
