# Provenance

`example.mp4` was made by `launchclip finish` (Remotion, draft) as the agent, with no paid calls. Nothing in it is a real person or someone else's work.

- **Presenter**: a synthetic stand-in (flat shapes, no real person) with its exact matte, made by `node scripts/make-subject-example.mjs --duration 30 --track --talking`, the same generator as `examples/story/cutout-presenter`.
- **Voice**: the local Kokoro voice `af_bella`, muxed onto the stand-in recording as a filmed take carries its own voice.
- **The clip reacted to**: a made-up "fun fact" clip rendered by LaunchClip for this example (1080×1080 kinetic type over a moving plasma field, Kokoro voice `am_puck`). CC0. It is credited on screen.
- **Sound**: the clip's own sound while it plays, the procedural SFX kit on each pause and hit, and the synth house bed ducked under the voice.

The Reaction style plays only a clip the person supplies and may use (`rights`: own, licensed or permission). LaunchClip never downloads one, and its layout check names the clip on every run.

`story.json` is the rendered story without its media (the recording, matte and clip are not shipped); the Formats card plays `example.mp4`.
