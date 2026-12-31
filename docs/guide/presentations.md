# Meeting presentations

LaunchClip makes 16:9 meeting decks, teaching slides, investor updates, and
information-rich slides without treating them as social posts or imposing
Shorts pacing. The design is shared by the browser deck, PDF and slide PNGs.

## Headless
```bash
launchclip make "A quarterly review for the engineering team. Use these facts: ..." --format presentation --out quarterly-review
```
This selects the usual configured make model (a metered call unless local).
Give it the meeting purpose, audience, content, figures and sources.
Do not expect it to research or verify new claims; check the generated plan.

## From exact content (no API calls)
An agent or person can author the plan below, or use
[the example](../../examples/presentations/meeting.json). Run:

```bash
launchclip make "Quarterly review" --format presentation --slide-plan examples/presentations/meeting.json --out quarterly-review
```

Use `--plan-only` to generate the JSON and browser deck without browser export.
Open `presentation.html` locally; use arrow keys, Page Up/Down, Home/End,
or scroll to navigate. The canvas scales to the viewport. The deck is
self-contained and works offline, with no external network requests.

Default export requires Playwright and an installed Chromium (see
`launchclip doctor`; use `LAUNCHCLIP_CHROMIUM` to point at a local executable).
The renderer checks text and layout overflow before exporting. If a slide
fails, split it or redesign it in `PRESENTATION.json` and rerun with that
file as `--slide-plan`. An exported deck still needs a human to check factual
accuracy and aesthetics.

Add `--with-video` to export a silent 1080p MP4 of the same slides (FFmpeg
required). The default hold is 10 seconds, 18 for columns, tables and bars.
Set each slide's `seconds` (1–120) for more precise reading time.

## Plan contract
A JSON object with `title`, optional `theme` (light, dark, warm; defaults to
light), and 1–40 `slides`. Each slide has `layout`, `title` and optionally
`eyebrow`, `body`, `source` (visible footer), and `seconds`. Use these
layout-specific fields:

| Layout | Additional fields |
|---|---|
| title / section | none; optional body is the subtitle |
| content | `items`: 1–8 strings |
| columns | `columns`: 2–3 objects, each `heading` and 1–6 string `items` |
| metrics | `metrics`: 2–4 objects with string `value`, `label`, optional `detail` |
| table | `headers`: 2–6 strings; `rows`: 1–8 equal-length arrays of strings |
| bars | `bars`: 2–6 objects with string `label` and nonnegative numeric `value`; optional `unit` |

Keep units, caveats and sources on the slide. Use an explicit dash for a blank
table cell. Split content across slides before sacrificing reading size.

## Outputs
- `PRESENTATION.json`: editable source plan.
- `presentation.html`: offline, keyboard-controlled deck.
- `presentation.pdf`: one 16:9 page per slide, selectable text.
- `slides/slide-NN.png`: 1920×1080 stills.
- `presentation.mp4`: optional, silent timed playback.
- `MAKE.json`: reports the deck and output paths.

No editable PPTX export, video storyboard, narrated track or social posting
in this lane.
