# Frame furniture

Four footage-led overlays over one recording: `cinema-bars`, `corner-notes`,
`edge-type` and `bar-word` (docs/KIT_CONTRACTS.md, "Catalogue C").

`assets/recording.mp4` is the first 16 seconds of the stand-in recording that
`node scripts/make-footage-example.mjs` generates, without its audio:

```bash
ffmpeg -i examples/story/footage/assets/recording.mp4 -t 16 -an -c:v libx264 -preset slow -crf 30 \
  -pix_fmt yuv420p -movflags +faststart examples/story/frame-furniture/assets/recording.mp4
```

The parity fixtures `test/fixtures/parity-footage/c-cinema-bars*.json`,
`c-corner-notes*.json`, `c-edge-type*.json` and `c-bar-word*.json` render each
scene in both renderers; the `-wide` ones patch the format to 16:9.
