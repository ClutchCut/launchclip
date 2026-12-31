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
A JSON object with `title`, optional `theme` (light, dark, warm, professional, playful, indie; defaults to
light), and 1–40 `slides`. Each slide has `layout`, `title` and optionally
`eyebrow`, `body`, `source` (visible footer), `seconds`, `density` and `image`. Use these
layout-specific fields:

| Layout | Additional fields |
|---|---|
| title / section | none; optional body is the subtitle |
| content | `items`: 1–8 strings (12 compact) |
| columns | `columns`: 2–3 objects, each `heading` and 1–6 string `items` (8 compact) |
| metrics | `metrics`: 2–4 objects with string `value`, `label`, optional `detail` |
| table | `headers`: 2–6 strings; `rows`: 1–8 equal-length arrays of strings (10 compact) |
| visual | `image` required; large single picture |
| bars | `bars`: 2–6 objects with string `label` and nonnegative numeric `value`; optional `unit` |

## Themes, brand and images

Pick a theme in the plan: professional uses minimal-tech, playful uses
comic-print, and indie uses paper-collage. Themes change the composition,
type and palette; use the existing `--style <name|path>` to override the
brand colours and bundled LaunchClip typefaces from a style pack. Motion,
captions, and video-only treatments do not apply to the deck. The brand
tokens are frozen in the output plan, so re-rendering does not require the
original pack. Use `density: "compact"` only where a slide must carry more
information; the renderer still enforces actual fit.

Any slide may use a supplied image:
```json
{
  "layout": "content", "title": "What customers see", "items": ["Review the chart"],
  "image": {"src": "dashboard.png", "alt": "Analytics dashboard", "position": "right", "size": "half", "fit": "contain"}
}
```
Use `--assets ./pictures` for local PNG, JPEG, WebP files. The source path
must be relative to that directory (or the authored plan's directory when
`--assets` is omitted). The planner sees the available filenames and may
use them when relevant. `position` is left or right, `size` is third or
half, and `fit` is contain (the default; preserve diagrams and screenshots)
or cover (crop a photographic illustration). A `visual` slide gives a
picture the full content region. Assets are copied into the deck and embedded
in the offline HTML.

For original pictures, an agent can generate them with its available tools
and reference the actual local image files. Headless generation is opt-in:
use `image: {"prompt": "an original abstract mountain illustration", "alt":
"Abstract mountains"}` instead of `src` and pass `--generate fal --budget
<n>usd` (or your supported local/other generation provider and its applicable
budget/cap). LaunchClip's usual generator quotes and checks the budget and
produces stills, not video. `--plan-only` leaves a labelled placeholder for
an ungenerated image; final export refuses missing images. Do not fabricate
product images, people, locations or data as evidence. The HTML embeds the
raster pictures and the registered font files, so assets need no external
network connection at presentation time.

Keep units, caveats and sources on the slide. Use an explicit dash for a blank
table cell. Split content across slides before sacrificing reading size.

## Outputs
- `PRESENTATION.json`: editable source plan.
- `presentation.html`: offline, keyboard-controlled deck.
- `presentation.pdf`: one 16:9 page per slide, selectable text.
- `presentation-assets/`: copied slide images for editing and reuse.
- `slides/slide-NN.png`: 1920×1080 stills.
- `presentation.mp4`: optional, silent timed playback.
- `MAKE.json`: reports the deck and output paths.

No editable PPTX export, video storyboard, narrated track or social posting
in this lane.
