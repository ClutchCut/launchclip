# Revise only the requested slides (local agent workflow)

When editing an existing presentation, do not regenerate it with `make`. Read the existing `PRESENTATION.json`, the target slide PNG(s) and the contact sheet. Resolve the user's target slide numbers; preserve the narrative, brand, other slides, source media and factual content. Author a patch locally (no API billing), with one entry per selected slide:

```json
{"slides":[{"slide":4,"edits":[{"path":["title"],"value":"A revised headline"}]}]}
```

Slide numbers are 1-based; array indexes within `path` are 0-based. For a redesign, replace the whole selected slide with `{"slide":4,"replace":{...complete slide object...}}` using the original presentation schema. For a new photo use an existing `image` or canvas image layer path and set its complete image object with `"src":"new:photo.jpg"`, meaningful `alt`, and the appropriate fit. Supply `--assets <folder>` for the new files. Existing image references can be retained from the original plan; do not invent file names or use URLs.

```sh
launchclip revise-presentation ./original --slides 4 --patch revision.json --out ./revision-01 --json
```

Use a fresh `--out` outside the original folder. Default output is geometry-checked HTML/PDF/PNGs and contact sheet; `--with-video` optionally adds silent MP4. `--plan-only` is unchecked preview HTML/JSON only. Read `REVISION.json` to verify `targets`, `changed`, `unchanged`, `checked`, and `target_previews`, then visually inspect those PNGs and the full-deck contact sheet. Repair the patch and rerun to another fresh directory if needed. No image generation or model billing occurs on the authored path. Only use the explicit `--prompt ... --model provider:model` headless lane if the user wants a model call; it still enforces the selected slide scope but requires factual and visual review.

Full contract and examples: [targeted presentation revisions](../../../docs/guide/presentation-revisions.md).

For “add a new slide after slide 3”, use `--insert-after 3` rather than `--slides` (0 means before the first slide); default one slide, or explicitly set `--count <n>`. Author `{"insert":[{...complete slide object...}]}` with exactly that count, or use explicit `--prompt ... --model ...` only when a configured model call is wanted. Match the surrounding deck and inspect the new slide(s). `REVISION.json` maps every output slide to `source_slide` (`null` for an insertion), preserving originals even when their slide numbers shift. The local editor can save portable JSON for an agent to read, then reopen the revised HTML; no provider credentials need to enter the browser.

Video canvas layers and GIF image layers are preserved in scoped revisions, including embedded media references. Use local authored media with `new:relative/path` from `--assets`; do not send raw embedded movie data to a text model. Live playback is in HTML, while PDF/PNG show the poster or static frame.

Deck soundtracks are preserved in scoped slide edits, excluded from model input except non-content metadata, and original slide memberships shift when inserting new slides. Resolve generated tracks to local files with make before revising. New slides inherit only the deck-wide bed; choose scoped tracks explicitly in the editor.
