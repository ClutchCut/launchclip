# Provenance

Everything in this example was made on this machine by the repository's own
tools. No real person appears and no paid service was called.

- `assets/recording.mp4`: the stand-in presenter (flat shapes, no real
  person), the same synthetic clip as `examples/story/cutout-presenter`,
  made longer by `node scripts/make-subject-example.mjs --out <dir>
  --duration 32 --track --product`. Its sound is the narration below, so it
  plays like a presenter's own recording.
- `assets/subject/track.json`: that script's exact head track.
- `assets/app.png` (the laptop dashboard) and `assets/demo/flow.mp4` (the
  phone screen recording): stand-in product media from the same script
  (`--product`).
- Narration: the local Kokoro voice (`kokoro:af_heart`, speed 1.2), from the
  script in `story.json` notes; word times in `assets/words.json`.
- Music and sound effects: LaunchClip's procedural synth bed and sound kit
  only (`LAUNCHCLIP_SFX_HOME=<empty dir> launchclip finish --music synth
  --sfx kit`, so no personal SFX library is mixed in).
- `DIRECTION.json`: the direction map the render was checked against.

`example.mp4` is the story rendered by `launchclip finish` (Remotion, draft),
scaled to 720×1280. `story.json` is that story.
