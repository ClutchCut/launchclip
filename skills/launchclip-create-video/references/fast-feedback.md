# Fast feedback: measure while you iterate, render once

`launchclip stills <project> --measure` tells you what is off and where
without a render: the live preview page is captured at 30 fps and 360 px,
with no encode, no audio and no render slot, and measured with the render's
own code (motion, stillness and look against the cadence profile, and
`style check` against the story's style or `--against <style>`).

```bash
launchclip stills <project> --measure                 # the whole video
launchclip stills <project> --measure --scene ship    # one scene
launchclip stills <project> --measure --window 4-9    # a stretch, in seconds
launchclip stills <video.mp4> --window 2-6            # any video file, cut losslessly
```

It writes `qa/feedback/feedback.json` (`launchclip.feedback.v1`: findings
with `at` seconds and `scene`, the measures, the style result and what to
trust), `qa/feedback/summary.md` and `qa/feedback/sheet.jpg`. Frames are
cached by scene: after a change only the changed scenes (and their
neighbours) are captured again.

## The loop

1. Change the storyboard, run `launchclip finish <project> --plan-only`.
2. Run `stills --measure` on the scene you changed (or the whole video once).
3. Read `summary.md` and open `sheet.jpg`. Fix what it names, in the
   storyboard (a still span names its fix: push, drift, whip, dot-wipe or a
   new visual).
4. Repeat until nothing is off that the live page can see. Then render once,
   on the approval, and let the render's gates judge what the live page
   cannot.

`finish --retake` and make's retake rounds run the same check on each retake
before rendering it: a retake that adds measured faults to its own shots is
undone without a render or a review (`feedback` in `qa/retakes.json`).

## What the live page can and cannot tell you

Measured on three example stories against both renders:

- Trusted: camera moves, cuts and scene boundaries, palette, layouts,
  captions, change energy, flow velocity, top light.
- Close: still share and still spans (up to 0.09 less still than a render;
  the two renderers differ from each other by as much), midtone share,
  change p99.
- Needs a render: frame faults (black, white, frozen, pops: checked on video
  files only; the live page showed a false black first frame and missed a
  frozen run), motion blur and the sharpness it moves, motion bursts a
  minute, the finish pass (grade, shader looks), audio (loudness,
  voice-over-bed margin, beat sync), encode artefacts, footage that seeks
  slowly.

## Timings (example stories, this machine, seconds)

| | feedback, cold | feedback, cached | HyperFrames render | Remotion render |
|---|---|---|---|---|
| 12 s, three scenes | 11 | 2 | 23 | 34 |
| 12 s with camera kicks | 13 | | 24 | 39 |
| 8 s with motion blur | 8 | | 44 | 63 |
| one 4.4 s scene | 4 | 1 | 7 (`--preview-scene`) | 8 |

Feedback scales with the frames captured; a render with motion blur scales
with its sub-frames, so the gap grows with blur, length and footage.
