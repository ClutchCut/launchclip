# Frame faults

A rendered video can carry faults no plan shows: a black frame between two
scenes, a white frame, a run of frozen frames, or a pop (one frame unlike both
its neighbours, such as a scene that shows for a single frame). Check every
render you will show, and every short clip you test, the same way the make
path does:

```bash
launchclip frame-faults renders/draft.mp4 --project <project>
```

- `--project` writes `<project>/qa/shots.json` from the story first: every
  planned event the picture should show, with its time and frames. A fault
  that matches one (within 2 frames) is listed as planned, not as a fault.
  - `cut`: a track-0 scene starts; excuses a pop.
  - `transition`: a scene's `in` (or `ending.in`); excuses a pop, a black or
    white frame and a frozen run inside it.
  - `flash`: a `vfx` cue, a `light.pulses` entry or a `light-flash` scene;
    excuses a white frame and a pop.
  - `kick`: a `camera.kicks` entry or a scene hit; excuses a pop.
  - `fade`: `ending.final: "fade"` (the last second); excuses black and frozen.
  - `hold`: a span the plan keeps still, and a settled ending (the last
    second); excuses a frozen run.
- Without `--project` (or `--shots qa/shots.json`) it works on any MP4 and
  nothing is exempt.
- Each fault has its kind, time in seconds and frame numbers. The command
  exits 1 when one is found; `--json` prints the report.

What counts (luma decoded as Rec.709, full range 0–1):

| Fault | Rule |
|---|---|
| black | mean under 0.06 with almost no spread |
| white | mean over 0.94 with almost no spread |
| frozen | mean change under 0.0002 (a repeated frame; the slowest hold drift is above it) for 12 frames or more |
| pop | the change into and out of one frame both above 3× the local median (and above 0.03), with the frames either side steady (a whip or pan is not a pop) |

`launchclip finish` runs the same check as its `frame_faults` gate and writes
`qa/shots.json` and `qa/finish/frame-faults.json`.

Fixing one: a black or white frame at a scene boundary is usually a gap or an
overlap in scene times (make each scene start where the one before it ends);
a pop is a scene or state that lasts a single frame; a frozen run that is not
planned is a scene whose motion stopped early (give it a hold drift or a live
mover). If the event is meant, put it in the story (a transition, a `vfx`
flash, a hold) so it is planned, rather than ignoring the fault.
