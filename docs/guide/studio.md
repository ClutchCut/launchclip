# The studio: browse the library, review a draft

`launchclip studio` starts one small web server on your own machine with two
pages:

- the **gallery**, every piece LaunchClip can put in a video, each with a
  sample you can play;
- the **review page**, where you watch a draft and mark what should change.
  Your agent picks the notes up; you do not retype them in the chat.

```bash
launchclip studio                 # the folder you are in
launchclip studio out/my-video    # one project
launchclip studio --port 4500 --no-open
```

It prints two addresses and opens the first in your browser:

```text
gallery: http://127.0.0.1:4400/
review:  http://127.0.0.1:4400/review?p=my-video
```

It listens on `127.0.0.1` only, so nothing outside your machine can reach it.
If port 4400 is taken it uses the next free one. `Ctrl+C` stops it. Nothing is
rendered and no model is called.

## The gallery

![The gallery: tall cards for each module, each a live sample](../images/studio-gallery.jpg)

Each section of the library is a tab, and only the open one is on the page:
**Modules** (what a scene draws), **Styles**, **Text effects**,
**Transitions**, **Captions**, **Backgrounds** (the WebGL ones included),
**End cards**, **Looks**, **Effects**, **Characters**, **Fonts**, **Grades and
finish**, **Profiles** and **Sound**. Type in the filter (press `/`) to narrow
by name, description, variant or param: try `chart`, `quote`, `glitch` or
`typewriter`. The count on each tab shows where the matches are.

- A card rests on a still frame. Hover it (or tab to it) to play it. Only the
  cards on screen hold a preview, and at most 18 at once, so a long section
  stays light.
- Click a card for the detail view. Its sample always starts from the
  beginning, with play, pause and a scrub bar under the picture and a
  **Restart** button beside it, next to the full description, every param and
  the module's variants (click one to see it).
- A piece that cannot be drawn says why instead of showing a broken picture.
  Grades and finish passes are applied to rendered frames, so they are listed
  without a preview.

![A module's detail view: the sample from the start, its variants and its params](../images/studio-detail.jpg)

### Card shape, style, colours and background

The bar under the tabs changes how every preview is drawn, and the gallery
remembers your choices in the browser:

- **9:16 / 16:9** switches the cards between tall and wide. A sample is
  redrawn in that shape where the piece supports it.
- **Style** draws the previews in one of the built-in styles
  (`bold-creator`, `minimal-tech`, …): its colours, fonts and background.
  Choose **My colours…** for five colour pickers (background, primary,
  accent, ink, paper) to see a module in a brand's own palette.
- **Background** puts every preview on one background kind.

Nothing is rendered for any of this: the preview is a live page, redrawn with
the new story. Looks, effects, characters and the style reels keep their own
colours.

![The same modules drawn in a built-in style on another background](../images/studio-styled.jpg)

### Sound

Every row in **Sound** plays: effect families, the twelve palettes (each on a
short run of tick, pop, chime, whoosh and impact, so its character is heard),
ambience beds and eight seconds of each music genre. A sound is made the first
time it is needed and kept while the studio runs. They need FFmpeg; without it
each row says so.

Each row shows two things besides the name:

- **Use for** (effect families): when the sound is meant to be used. It is not
  a description of how it sounds.
- **Measured**: what the sound actually is, taken from the audio itself: its
  length, whether it is one hit, several or a swell, where its energy sits
  (low, mid, bright), whether it is a tone or noise, and whether its pitch
  rises or falls. A line in amber means the measurement contradicts the label
  (a riser that does not rise, a tick that is not short).

**If one sounds wrong, say so with one click.** The tick and the cross on each
row mark it as sounding right or wrong; after a cross you can add a few words
("this is a click, not a thud"). Flags are saved in the folder the studio was
started in, as `GALLERY-FLAGS.json`, and your agent reads them with:

```bash
launchclip notes flags
```

```text
1 flagged as wrong
[wrong] sfx/snap: a soft bloop, not a snap
    measured: 520 ms · one hit · mid · mixed
```

### Your own presenter

LaunchClip ships no footage of a real person, so the presenter formats and the
modules that sit over a recording show a drawn stand-in. To see them on you,
open **Your presenter** in the side bar (on a phone, in the menu) and choose a
photo or a short clip; a phone offers its camera too.

The studio frames it 9:16 and removes the background on your machine with the
local subject matte (no upload anywhere, no paid call). A photo becomes a
gently moving still and takes a few seconds; a clip keeps its first 6 seconds
and takes about a minute, since every frame is cut out. Then:

- the Formats cards filmed on a person (talking head, talking head edit,
  cutout presenter, notes presenter, split screen, reaction, podcast clip)
  play their story live with you in it, with the example's sound (tap for
  sound). Faceless formats stay the rendered videos.
- the module cards tagged "over footage" play over you, and the ones that put
  graphics behind the presenter use your cut-out.

**Reset** goes back to the stand-in. The files are kept in
`~/.launchclip/studio/` (`$LAUNCHCLIP_HOME/studio/` if you set
`LAUNCHCLIP_HOME`): `presenter-9x16.mp4` and its cut-out
`presenter-9x16.matte.webm`. A clip you save there yourself works too; without
a cut-out beside it, the cards that need one keep the stand-in.

### For an agent

The same list is available as data at `http://127.0.0.1:4400/api/catalogue`.

The samples are the stories LaunchClip's own tests draw, so they come with a
source checkout (`git clone`). They are kept in a temporary folder while the
server runs and removed when it stops.

## On a phone

Both pages are laid out for a phone as well as a laptop. In the gallery the
section tabs scroll sideways, cards are two to a row (one when wide), and the
shape, style and background controls sit in a bar at the bottom. There is no
hover on a touch screen, so **tap a card's picture to play it** (one plays at
a time; tap again to stop) and **tap its name to open it**. The detail view
fills the screen, with its own play, scrub and restart sized for a thumb. A
phone keeps at most six previews alive.

On the review page the video comes first. Tap a scene on the timeline or in
the strip of scene buttons under it, swipe along the timeline to scrub, and
set a time range with **Start here** and **End here**. The note box moves
back into view when the keyboard opens.

![On a phone: the detail view, the review page and its notes](../images/studio-phone-detail-review.jpg)

## The review page

![The review page: the draft, its scene timeline, and notes with the agent's reply](../images/studio-review.jpg)

Open the review link after a render. The page shows the newest video in the
project's `renders/` folder, with the scenes of `storyboard.json` on a
timeline under it.

1. **Point at something.** Click a scene, or drag across the timeline for a
   time range. With neither, a note is about the moment under the playhead.
2. **Say what should change** in the box and press **Add note** (or
   `Cmd`/`Ctrl` + `Enter`). **Attach frame** adds a screenshot of the frame
   on screen.
3. **Or give a verdict.** **Approve** and **Reject** mark the scene or range
   you picked, or the whole video when you picked nothing.

Notes appear on the right and as marks on the timeline. When your agent has
dealt with one, it moves to **Answered** with the agent's reply under it. The
page checks every few seconds, and offers a newer render when one appears.
**Reopen** sends a note back if the fix was not right.

A workspace with several projects gets a project menu at the top right.

## How your agent gets the notes

Notes are saved in the project as `REVIEW-NOTES.json`, with screenshots in
`review-shots/`.

**Claude Code.** Install the LaunchClip plugin once:

```text
/plugin install launchclip --marketplace ClutchCut/launchclip
```

From then on, the next time you send a message (or start a session) in that
folder, Claude is told about any notes it has not seen. Each note is told
once.

**Codex and other agents.** Ask the agent to check the notes, or have it run
this before each change:

```bash
launchclip notes list out/my-video
```

```text
out/my-video (1 open)
[n1] change · scene s3, 0:11.2–0:16.2
    The chart finishes before the voice gets to it. Hold it a beat longer.
    screenshot: out/my-video/review-shots/20261129-101502.jpg
```

Either way, the agent answers each note when it is done, and the page shows
the reply:

```bash
launchclip notes done n1 out/my-video --reply "Chart now builds under the line that names it."
```

The file format, and how to feed notes in from somewhere else, are in
[REVIEW_NOTES.md](../REVIEW_NOTES.md).

## The shot list

A workspace with a [shoot block](shoot-block.md) gets a third section,
**Shoot**. The block's title and its two steps sit under the studio's bar:
**Storyboard** (each video as cards from the plan: what is said, what is on
screen and how it is captured, with "2 of 3 captured" beside the title) and
**Review** (the drafts). Capturing happens on the cards: under each card that
needs something from you, **Capture** opens the teleprompter at its scene for
a line to camera (a scene split into sentence cards is filmed once, from its
first line) or records a window, tab or screen in the browser for B-roll;
**Add file** takes a file for either. A captured card shows the take and
reads Captured, with **Retake**. A take that could not be placed shows on the
card it most likely belongs to, with **Use this** and **Leave out**. A phone
has no screen capture and keeps Add file. Addresses with the old
`view=overview`, `film`, `takes`, `capture` or `drafts` land on the step that
took their place. A video that is planned and not
yet rendered opens as its **storyboard**: scenes as live frames, notes on a
scene, the agent's change back on the page with keep and undo, and one
button to approve and render. A rendered one opens as its **draft**: the
video over a timeline of scenes, graphics and voice, with the same notes on a
scene. Start the studio with `--lan` to
open the cue cards on a phone beside the camera; another device gets the cue
cards and the sheet, and nothing else.

## Your agent, started from the page

On the Shoot pages, **Make**, **Approve** and a note on a scene are work for
your coding agent: it reads LaunchClip's shoot-block skill and builds the
video, on your own subscription. LaunchClip needs no model key for this.

The first time, the page looks for an agent program on this computer and asks.
It shows the exact command it would start:

```text
claude -p "Do the task given on standard input." --permission-mode acceptEdits --allowedTools "Bash(launchclip *),Read,Edit,Write,Glob,Grep" --output-format stream-json --verbose
codex exec --sandbox workspace-write -
```

Nothing is started until you press **Yes** on that page. The yes is kept for
your user account in `~/.launchclip/agent.json`, and **Stop using it** on the
page takes it back.

- **What the agent may do.** It is started in the block's folder. With the
  first command it may read and change files there and run `launchclip`, and
  nothing else: no other program, no web. With the second it works in its
  workspace sandbox, with no network. LaunchClip passes no wider permission
  and never a flag that skips the agent's own checks.
- **What it is told.** The block, the video, the note, the skill file to read,
  the commands to start from, and three rules: nothing leaves the computer,
  the footage is not deleted or overwritten, and no paid call is made.
- **Storyboard first.** **Make** has the agent plan each video up to its
  storyboard and stop: nothing is rendered. You look at the storyboard, and
  **Approve** renders the plan you approved. An approval carries the plan's
  fingerprint; if the plan changed since the page showed it, the approval is
  refused and you look again.
- **One note, one scene.** A note you send names its scene; the agent changes
  that scene only. Before a render that takes seconds; on a rendered draft
  that scene is rendered alone and spliced in, never the whole video.
- **While it works** the page shows what it is doing in plain words (what it
  says, the command it runs, the file it writes), with a **Stop** button.
  Stop ends the agent and everything it started; what it had finished stays.
  Each run keeps its full output in `.launchclip/agent-runs/` in the block.
- **One job a block.** While an agent, a sort or a make is running on a block,
  a second request is refused and says so. A note you send meanwhile is saved;
  send it again, or ask, when the job ends.
- **A different agent.** Start the studio with your own headless command, one
  that takes its task on standard input:
  `launchclip studio my-block --agent "<command>"`. It is kept the same way.
  A page can only say yes to a command from the list above; no request to the
  server carries a command of its own.
- **No agent on this computer?** The page shows the one sentence to paste into
  your agent, with a copy button, and updates by itself when the work is done.
- **A model key and no agent?** The page offers `launchclip make` instead and
  labels it as using your API key. Keys go in `~/.launchclip/.env`
  ([Headless](headless.md)).

The server listens on this computer only, and starts an agent only for a
request from its own page: another site open in your browser, or another
device on the network with `--lan`, cannot. With `--tailscale`, your own
phone on your tailnet has the Shoot pages, so it can start and stop the agent
you agreed to; the yes itself is given, and taken back, on the computer only.

## Away from the machine

To review from your phone, `launchclip notes send` sends the draft to a chat
and turns your replies into the same notes:
[Review a draft from your phone](remote-review.md). To have a machine make
drafts on a schedule and apply your notes by itself:
[Run unattended](unattended.md).

## Good to know

- An **Approve** on the page approves that draft. Your agent still asks
  before it renders the final.
- The server serves a project's `renders/` videos and note screenshots and
  nothing else from it. It refuses writes that do not come from its own
  pages.
- An agent started from the page bills however your agent does. LaunchClip
  itself makes no paid call for it.
- No render yet? The page still shows the scenes, and you can leave notes on
  them.
