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

![The gallery: tiles for each module with a live sample](../images/studio-gallery.jpg)

Six sections: **Modules** (what a scene draws), **Effects**, **Transitions**,
**Caption presets**, **Looks** and **Sound**. Type in the filter (press `/`)
to narrow all of them at once by name, description, variant or param: try
`chart`, `quote`, `glitch` or `typewriter`.

- Hover a tile to play it. A sample is made the first time its tile comes on
  screen, so the page opens straight away.
- Click a tile for the detail view: a larger player, the full description,
  every param with its type and meaning, and the module's variants (click one
  to see it).
- Sound rows have a play button. They need FFmpeg.
- A tile with no sample says why instead of showing a broken picture.

![A module's detail view: the sample, its variants and its params](../images/studio-detail.jpg)

The same list is available to an agent as data at
`http://127.0.0.1:4400/api/catalogue`.

The samples are the stories LaunchClip's own tests draw, so they come with a
source checkout (`git clone`). They are kept in a temporary folder while the
server runs and removed when it stops.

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

## The shoot sheet

A workspace with a [shoot block](shoot-block.md) gets a third page, **Shoot**:
the block's shoot sheet as cue cards and as a page that prints, a
teleprompter that records with the computer's camera, and the takes of the
block. Start the studio with `--lan` to open the cue cards on a phone beside
the camera.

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
- No render yet? The page still shows the scenes, and you can leave notes on
  them.
