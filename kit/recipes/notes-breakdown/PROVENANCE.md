# Provenance

`example.mp4` was made by `launchclip finish` (Remotion, draft) as the agent, with no paid calls. Nothing in it is a real person or someone else's work.

- **Presenter**: a synthetic stand-in (flat shapes, no real person) with its exact matte, made by `node scripts/make-subject-example.mjs --duration 30 --track`, the same generator as `examples/story/cutout-presenter`.
- **Voice**: the local Kokoro voice `af_bella`, muxed onto the stand-in recording as a filmed take carries its own voice.
- **The page**: an HTML notes page written for this example and screenshotted locally with headless Chrome (1080 × 2617). CC0.
- **Sound**: the procedural SFX kit on every mark, and the synth house bed ducked under the voice.

`story.json` is the rendered story without its media (the recording, matte and page are not shipped); the Formats card plays `example.mp4`.
