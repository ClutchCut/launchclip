# Measure calibration

A number about a style is only as good as the measure that read it. Before
you trust a measure for a style decision or a gate, check it passed
calibration (docs/LEARNED_STYLES_RFC.md §4.0, §5).

## Run it

```bash
launchclip style calibrate [--out style-calibration.json] [--work <dir>]
```

It draws clips with a known answer in code (nothing is downloaded), encodes
them to H.264 yuv420p Rec.709 like real uploads, runs every motion and look
measure on them, and writes one entry per measure: `pass`, or `unreliable`
with the miss (clip, expected, measured). It takes about a minute. `--work`
keeps the clips to look at.

| Clip | Known answer |
|---|---|
| RGB patches | every channel and Rec.709 Y' within 1 level after decode |
| Push-ins of 0.15%, 0.25%, 0.35% a frame | camera moving every frame, rate within 20%, not still, no zoom kick |
| A 0.6 px-a-frame pan (at 1080) | moving every frame, rate within 20% |
| A held scene under moving grain | camera not moving, still, no cut, no burst |
| A ×1.06 zoom kick over 4 frames | one kick, scale within 0.015 |
| A cut, a 6-frame dissolve, a 4-frame white flash | each classed correctly; only the cut is a hard cut |
| Flat fills with 3 px and 5 px ink (and 3 px blurred) | outline weight within 0.5 px, palette contrast without the ink, fill flat, a palette cluster per fill |
| Stand-in captions over the 5 px drawing | caption band at the bottom; the drawing reads the same with and without the captions |
| Transcripts with known modes, endings and moves (text only) | the script layer's detectors read each right |
| A voice over a ducked noise bed with known stems (in memory) | margin per section within 1 LU, duck depth within 1 dB, duck timing, the silent section out |

Measures with no clip yet are listed `unreliable` with "no calibration clip
yet". Today the misses are: stillness on grain (mean frame difference reads
moving grain as motion), the hard-cut detector on a 4-frame flash, outline
weight under blur (it reads the blurred width), and optical-flow velocity on
a slow pan (too slow for its 10 fps blocks; the camera track sees it).

## What it means for you

- Do not set a style rule or argue with a gate from a measure marked
  `unreliable` for that kind of footage: look at the frames yourself (for
  example `launchclip review-motion`).
- Slow camera moves are measured now: `analyze-render` and `profile measure`
  report `motion.camera_moving_share` and `motion.camera_track_moves`
  (push-in, pull-out, pan, roll, with a rate a frame), and a pair the camera
  track sees moving no longer counts as still.
- Frames are decoded with the Rec.709 matrix and range stated, grey is
  Rec.709 Y', and the drawing traits read 2 frames a second (10 to 30 a
  reference) with the caption band left out and ink left out of the palette
  numbers. A style drafted before this reads a little differently: redraft it
  (`style create --from-reference`) before comparing a new render with it.
