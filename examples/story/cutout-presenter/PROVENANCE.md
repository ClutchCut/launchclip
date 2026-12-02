# Provenance

- `assets/recording.mp4` and `assets/subject/*`: a synthetic stand-in presenter
  (flat shapes, no real person) with its exact matte and track, made by
  `node scripts/make-subject-example.mjs --out <dir> --duration 10 --track`.
  Copied from `examples/story/layouts-tall`.
- `assets/shots/dashboard.jpg`: the repository's own sample screenshot, copied
  from `examples/carousel/_photos/dashboard.jpg`.

Render it with `launchclip finish examples/story/cutout-presenter --renderer
remotion --quality draft --music none --sfx off`. Renders stay out of git.
