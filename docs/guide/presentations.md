# Meeting presentations

LaunchClip makes 16:9 meeting decks, teaching slides, investor updates, and
information-rich slides without treating them as social posts or imposing
Shorts pacing. The design is shared by the browser deck, PDF and slide PNGs.

## Headless
```bash
launchclip make "A quarterly review for the engineering team. Use these facts: ..." --format presentation --out quarterly-review
```
This selects the usual configured make model for two stages (creative direction, then slide layout; metered calls unless local).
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
The renderer checks text and layout overflow before exporting. On failure,
`presentation-layout-issues.json` lists the affected slide, layer, actual
bounds and repair suggestion. Enlarge or reposition a layer within free
space, or split its content without losing the facts; rerun the source. An exported deck still needs a human to check factual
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

Select an optional `designWorld` to give the whole deck an original brand
identity, fonts, image style and composition language:

| ID | Direction |
|---|---|
| tidepool | illustrated natural-history field guide; warm paper and ocean colours |
| salt-and-linen | refined coastal travel and luxury editorial |
| harbour-modern | modern enterprise, infrastructure and climate |
| operating-room | dense operations with disciplined typography and chart colours |
| orchard-letterpress | warm personal stories and milestones |
| signal-lab | technical/research diagrams and clear evidence |
| gallery-noir | cinematic culture and luxury dark editorial |
| citrine-studio | bold, creative indie collage |
| terracotta-field | human-centred community and nature |
| electric-press | energetic posters and sport |

A world is **not** a rigid layout. The agent directs distinct covers,
illustrations, evidence spreads, tables and closings with a common visual
language. A custom `brand.colors` (bg, paper, ink, primary, secondary,
accent; six-digit hex) and bundled `brand.fonts` (display, body, meta)
override the world's palette and typography. An explicit `--style <name|path>`
takes precedence. The resolved brand is frozen in the output plan, so a
re-render does not require the original style pack. Legacy themes are
supported unchanged in old plans.

Canvas backgrounds, text colours, shape fills/strokes and chart/table
colours accept literal hex or semantic colour roles: `@bg`/`@ink`,
`@paper`/`@on-paper`, `@panel`/`@on-panel`,
`@primary`/`@on-primary`, `@secondary`/`@on-secondary`,
`@accent`/`@on-accent`, `@cover`/`@on-cover`, `@accent-text`,
`@muted` and `@line`. Foreground roles are derived for text contrast;
decorative accent fills are not automatically legible as text.
Use linked roles instead of arbitrary repeated hex values, so the offline
editor can adjust a brand palette across all slides. Exact hex overrides and
raster images stay unchanged. Avoid reading meaning from colour alone.

Any slide may use a supplied image:
```json
{
  "layout": "content", "title": "What customers see", "items": ["Review the chart"],
  "image": {"src": "dashboard.png", "alt": "Analytics dashboard", "position": "right", "size": "half", "fit": "contain"}
}
```
Use `--assets ./pictures` for local PNG, JPEG, WebP, and GIF files. The source path
must be relative to that directory (or the authored plan's directory when
`--assets` is omitted). The planner sees the available filenames and may
use them when relevant. `position` is left or right, `size` is third or
half, and `fit` is contain (the default; preserve diagrams and screenshots)
or cover (crop a photographic illustration). A `visual` slide gives a
picture the full content region. Assets are copied into the deck and embedded
in the offline HTML.

### Animated and playable media

Use GIFs directly as image layers or slide images; they animate in the offline
HTML. A canvas can also contain a playable movie, including a full-slide film:

```json
{
  "layout": "canvas", "title": "Demonstration",
  "background": "#101820",
  "elements": [
    {"type": "video", "x": 0, "y": 0, "w": 1920, "h": 1080,
     "video": {"src": "demo.mp4", "alt": "Recorded demonstration", "fit": "contain",
               "poster": {"src": "demo-poster.png", "alt": "Demonstration preview"}}}
  ]
}
```

Use supplied local MP4 (prefer H.264 video/AAC audio) or WebM (e.g. VP8/VP9
and Opus) files, up to 64 MB each and 128 MB per deck. Browser codec support
varies. Convert MOV, AVI, MKV or an unsupported codec to a browser-compatible
MP4 first, for example using FFmpeg:

```bash
ffmpeg -i input.mov -c:v libx264 -pix_fmt yuv420p -c:a aac -movflags +faststart demo.mp4
ffmpeg -ss 0 -i demo.mp4 -frames:v 1 demo-poster.png
```

Videos are copied into the presentation project and embedded in the HTML.
Click the centered Play video button or native player controls while presenting to play (with sound,
if the supplied clip has audio), pause or seek. Leaving the slide pauses
playback; playback is not automatic. Use Page Up/Down or Home/End to navigate
when the player has keyboard focus. In canvas edit mode, use **Layers → Add →
Video…** or select an existing video to replace it, set its description,
change fit, choose a poster, move, resize, and undo. Replacing a clip clears
its old poster; choose a new one if needed.

The optional poster is a local raster image. Omit it to use a descriptive
placeholder in editor previews, PNG/PDF, and the silent `--with-video`
slideshow export. Static exports use the poster for video and the first
frame for GIF; they do not play or include the inserted movie/audio. Present
the HTML to play actual media. Save HTML and source JSON preserve both the
movie and poster for offline reuse.

Emoji are ordinary editable Unicode text. Native platform emoji fonts are
fallbacks for characters not covered by the authored fonts; glyph appearance
may vary by platform. Inspect the actual exports before delivery.

### Live presentation soundtracks

Use **Edit deck → Soundtracks → Add soundtrack** to supply a local MP3, WAV,
Ogg (Vorbis/Opus) or M4A (AAC) track, or add a `soundtracks` array to the
authored presentation plan. Files must be within the supplied assets directory
(24 MB each, 64 MB total, at most 12 tracks). Browser codec support varies;
convert unsupported audio with FFmpeg, for example
`ffmpeg -i track.flac -vn -c:a libmp3lame -b:a 128k track.mp3`.

```json
{
  "title": "A celebration",
  "soundtracks": [
    {"title": "Room music", "src": "room.mp3", "volume": 0.25, "loop": true},
    {"title": "Closing song", "src": "closing.mp3", "slides": [3, 4], "volume": 0.8, "loop": false, "startSeconds": 75}
  ],
  "slides": [
    {"layout":"title","title":"Welcome"},
    {"layout":"section","title":"Our journey"},
    {"layout":"section","title":"The celebration"},
    {"layout":"title","title":"Thank you"}
  ]
}
```

Omit `slides` for one deck-wide bed. Lists of 1-based slide numbers select a
section or individual slide and override the bed. Scoped memberships cannot
overlap; use the editor's comma-separated range input (e.g. `2-4, 7`). Moving,
duplicating and deleting slides preserves their music membership, and new blank
slides use the deck bed. Undo/redo and both Save HTML and Save source JSON preserve
the tracks. Track volume is 0–1 (default 0.35); loop defaults to true. Set **Start time (seconds)** in the editor, or optional `startSeconds` in the plan (default 0), to start at a cue point such as 75 for 1:15. The value must be nonnegative and earlier than the end of the track. Looping returns to the cue point, and pauses resume without resetting it.

In Present mode, click **Play music** to enable sound; nothing autoplays on
opening the deck. A track continues across consecutive slides in its scope and
pauses outside it, resuming when re-entered. An audible playing video pauses
the soundtrack, which resumes when the video stops or the presenter advances.
Adjust the live master music volume or pause music at any time. Leaving Present
mode or hiding the browser tab pauses music and asks for a new click. Audio
is embedded in the self-contained offline HTML; PDF/PNG and `--with-video`
held-still MP4 exports remain silent.

For custom original songs, you can request ElevenLabs explicitly in an
**authored plan** by replacing a track's `src` with e.g.:

```json
{
  "title": "Our original song",
  "volume": 0.65,
  "slides": [3, 4],
  "loop": false,
  "generate": {
    "provider": "elevenlabs",
    "prompt": "Create an uplifting acoustic song for the closing celebration, warm intimate vocals.",
    "lyrics": "Here is an original beginning / We are writing it together",
    "seconds": 45
  }
}
```

Omit `lyrics` for instrumental output. Lyrics are supplied to the music model
as guidance, not guaranteed verbatim. With the key available in your environment,
run (explicit paid opt-in and finite music preflight budget required):

```bash
launchclip make "A celebration" --format presentation --slide-plan deck.json \
  --assets ./assets --music elevenlabs --max-cost-usd 1 --out celebration
```

The duration is 3–600 seconds, and the brief plus original lyrics may contain up
to 3900 characters. No paid generation occurs simply because a key is present;
`--plan-only` refuses unresolved music generation. LaunchClip preflights its
configured estimated ElevenLabs price, uses the existing music cache, and
copies the resulting local track into the output plan. Real provider billing
may differ; approve an appropriate budget. Review the song before presenting.
Use only audio you own or have permission to play, and only original briefs
and lyrics for generation. The offline viewer never contacts a music provider.

For original pictures, an agent can generate them with its available tools
and reference the actual local image files. Headless generation is opt-in:
use `image: {"prompt": "an original abstract mountain illustration", "alt":
"Abstract mountains"}` instead of `src`. Example provider flags (no provider
is selected just because a key exists):

```bash
# fal hosted image model with a quoted budget
launchclip make "A field guide" --format presentation --slide-plan plan.json --generate-image fal:fal-ai/flux/dev --budget 3usd
# OpenAI Images API, key OPENAI_API_KEY; explicitly bound unpriced calls
launchclip make "A field guide" --format presentation --slide-plan plan.json --generate-image openai:gpt-image-1 --max-generations 5
# OpenRouter unified Images API, key OPENROUTER_API_KEY; select a supported model
launchclip make "A field guide" --format presentation --slide-plan plan.json --generate-image openrouter:bytedance-seed/seedream-4.5 --max-generations 5
```

For unpriced models a dollar budget alone cannot guarantee a dollar ceiling:
set the explicit call cap; costs returned by the provider are logged. No live
generation runs without opt-in. The prompt is a presentation-specific
art brief with the world, palette and actual image footprint, not a video
footage prompt forced into photography and an empty lower third. Exact
scientific diagrams, labels, data and text remain native/editable. LaunchClip's usual generator quotes and checks the budget and
produces stills, not video. `--plan-only` leaves a labelled placeholder for
an ungenerated image; final export refuses missing images. Do not fabricate
product images, people, locations or data as evidence. The HTML embeds the
raster pictures, supplied videos, soundtracks and the registered font files, so assets need no external
network connection at presentation time.

Keep units, caveats and sources on the slide. Use an explicit dash for a blank
table cell. Split content across slides before sacrificing reading size.

## Outputs
- `PRESENTATION.json`: editable source plan.
- `presentation.html`: offline, keyboard-controlled deck.
- `presentation.pdf`: one 16:9 page per slide, selectable text.
- `presentation-assets/`: copied slide images, video clips and audio tracks for editing and reuse.
- `slides/slide-NN.png`: 1920×1080 stills.
- `presentation.mp4`: optional, silent timed playback.
- `MAKE.json`: reports the deck and output paths.

No editable PPTX export, video storyboard, narrated track or social posting
in this lane.

## Creative direction and bespoke compositions

For impact, begin with the audience and the intended response. Choose a preset or specify custom `brand.colors` (hex bg, paper, ink, primary, secondary, accent) and registered `brand.fonts` (display, body, meta); an explicit style pack overrides these. The optional
`direction` object records six non-empty strings: `audience`, `objective`,
`response`, `thesis`, `narrative`, and `artDirection`. A slide can have
`intent`, `notes` (speaker cues), and, for non-canvas layouts only, `moment` (`normal`, `dark`, `quiet`).
Keep the story and design coherent; tell the truth and preserve supplied facts.

For layouts beyond the presets, use `layout: "composition"` and `blocks`
(1–10). The content region has 12 columns and six rows. Each block uses
integer `x`, `y`, `w`, `h` (one-based, positive spans, no overlap).
Choose `tone` of plain, panel or accent. Optionally assign `reveal` 1–6
to a block for sequential appearance in live reveal mode.

| Block type | Fields |
|---|---|
| statement | text |
| text | text, optional heading |
| list | items (1–8 non-empty strings), optional heading |
| metric | value (string), label, optional detail |
| quote | text, optional attribution |
| flow | steps (2–5 objects with label, optional detail) |
| chart | bars (2–6 objects with label, nonnegative numeric value), optional unit |

The slide's normal image slot is available alongside the composition.
The renderer checks actual geometry within blocks as well as slide bounds.
Try the [creative-direction example](../../examples/presentations/creative-direction.json):
```bash
launchclip make "A city for walking" --format presentation --slide-plan examples/presentations/creative-direction.json --out city-deck
```
Inspect `contact-sheet.png` for narrative flow and the full-size PNGs for
detail; the make receipt explicitly marks visual review required. Geometry
checks are not a subjective design or factual review.

Every checked export (including scoped revisions) includes
`presentation-review.json`: a pending offline review packet with SHA-256
identities of the editable plan, full-size slide PNGs and contact sheet.
Review visual craft separately from fidelity to the supplied content, and
do not equate successful export with premium design.

An optional headless second opinion sends those actual images to the
configured image-capable model, in batches of four full-size slides (the
first batch includes the contact sheet):

```bash
launchclip make "Quarterly review" --format presentation --slide-plan slides.json --critic --critic-model openai:gpt-5.6-luna --max-cost-usd 2 --out reviewed
```

No model is called for the review unless `--critic` is explicit **and** a
positive finite `--max-cost-usd` or `LAUNCHCLIP_MAX_COST_USD` is provided.
It makes
at most ten sequential structured requests; the CLI's existing estimated
cost guard applies (a last already-started call can overshoot, and a model
whose usage cannot be priced will not get another batch). The receipt
records which slides were actually reviewed, separate visual and fidelity
findings, and a concrete suggested repair for each issue. A failed or
partial review is not a successful model review. It never changes the
source plan or exports, never independently verifies factual claims, and
still requires human/agent confirmation. Use the offline editor or an
authored `revise-presentation --slides <n> --patch <patch.json>` to apply
only the approved changes; rerender and review the new evidence. For
visual-only fixes, restrict the authored patch to layout geometry, palette
roles and type styling. Do not change visible text, numbers, image sources
or evidence without separate user permission.

## Edit directly in the browser

Open the self-contained `presentation.html` in a modern browser. No
server, network connection or editor installation is required. Select
**Edit deck** (E) to open the workspace with slide thumbnails, fit/zoom controls, a large slide canvas and contextual inspector. Select a thumbnail or use Previous/Next; click text to change it. For an existing image, click
the picture to replace with a local PNG, JPEG, WebP or GIF (12 MB max), choose
contain or crop, and edit its alternative text. Choose Present to leave the editor and view the clean deck. Numeric chart values and canvas layers can be edited with the inspector.
When a brand is present, the **Brand colours** section updates linked roles
across the deck with undo/redo; save the portable source or edited HTML.

**Save HTML** downloads the updated, offline deck for immediate
playback. **Save source JSON** in the inspector downloads the editable plan with the current
raster images, video clips and audio tracks embedded (80 MB aggregate images, 128 MB aggregate videos, 64 MB aggregate soundtracks), so it can be re-rendered:
```bash
launchclip make "A city for walking" --format presentation --slide-plan PRESENTATION-edited.json --out city-deck-v2
```
This reruns the overflow checks and regenerates PDF, PNG, contact sheet and
optional video; downloading HTML alone does not update any prior exports.
Use Notes (N) for speaker notes on the same display, Reveal mode (P) for
authored block reveals, and Fullscreen for playback. Normal exports always
show all blocks and omit notes or editing controls. Use the narrative plan
and contact sheet to guide revisions, not just the pass/fail geometry gate.

## Freeform canvas for art-directed decks

Use `layout: "canvas"` when the brief is creative, visual, editorial,
cinematic, branded or needs a composition a template cannot express. A
canvas is a 1920×1080 editable, layered slide without forced headers or
footers. `title` is metadata; include the actual visible titles, required
facts, citations and labels as text layers. Do not combine this layout
with the older slide body/image/source fields.

- `background`: six-digit hex or gradient object `{from,to,angle}`.
- `elements`: 1–36 ordered back-to-front, each with type, x, y, w, h
  (pixel coordinates constrained to the canvas); opacity 0–1 and reveal
  1–6 optional.
- Text: `text,fontSize` (22–220), optional `font` display/body/meta,
  `color` hex, `weight` 400/500/600/700/800, `align` left/center/right,
  `valign` top/center/bottom, `leading` 0.8–1.7 and `tracking` −8–12.
- Connector: `type:"connector"`, `points:[{x:5,y:50},{x:95,y:50}]`
  (2–8 ordered points, 0–100% of the layer). `arrow` is `end` (default),
  `start`, `both`, or `none`; `dash` is `solid` or `dashed`; `color`
  accepts a palette role or hex, and `strokeWidth` is 2–16 px. Optional
  `label:{text,x,y,fontSize,color}` is positioned as percentages, with font
  size 22–56 px. Leave clearance for stroke and arrowheads and use separate
  short labels for each direction. Routes are independent editable layers:
  attach their endpoints manually to the appropriate node boundary; duplicate
  slides to reuse topology. The [cache demo](../../examples/presentations/cache-connectors.json)
  keeps the client, service, cache and source in the same place across hit
  and miss diagrams. Geometry validates route/arrow clearance and rendered
  label overflow, not the semantic truth of your diagram.
- Shape: `shape` rect/ellipse/triangle/diamond/ring, `fill` (hex or
  gradient), optional stroke, strokeWidth (0–20), radius (0–250).
  Layer shapes intentionally with photos and type, e.g. a contrast tint.
- Image: `image` with src relative to asset folder or explicitly budgeted
  prompt, alt, fit contain/cover; optional radius. Multiple images and
  independent crops are supported. Source JSON remains portable.
- Chart: `bars` (2–8 label/nonnegative value pairs), optional unit,
  color, ink, fontSize 22–56. Table: `headers` (2–6 strings), `rows`
  (1–10 matching rows), optional color/ink/fontSize. All values, labels and
  cells remain editable in the source; charts have a zero baseline.
  For a fixed scale rather than normalizing to the largest observation,
  use `axisMax` and optionally `target: {value, label}`. All values and
  the target must be within 0..axisMax. A dashed target marker and labelled
  endpoints show the true scale. Highlight individual bars with
  `highlight: "@primary" | "@secondary" | "@accent"`. Tables can mark
  selected rows with `emphasisRows: [2]` (one-based data rows, excluding
  headers) and optional `emphasisColor` using those same palette roles.
  The marker, highlights and tinted/bold table rows follow the brand,
  while the original numeric values and cell text remain unchanged.
  These options apply to native **canvas** charts/tables; preset and
  composition chart scaling is unchanged.

  Try the checked [service-level review example](../../examples/presentations/honest-data.json) or author native components directly:
  ```json
  {"type":"chart","x":100,"y":200,"w":800,"h":420,"unit":"%","axisMax":100,"target":{"value":95,"label":"Service target"},"bars":[{"label":"North","value":98},{"label":"West","value":89,"highlight":"@secondary"}]}
  ```
  ```json
  {"type":"table","x":950,"y":200,"w":860,"h":420,"headers":["Site","On time"],"rows":[["North","98%"],["West","89%"]],"emphasisRows":[2],"emphasisColor":"@accent"}
  ```
- Browser editor: select a canvas text/image/data layer to adjust
  position and size using the inspector or visible drag/resize handles (Alt-drag remains available); text size is editable for
  text layers. Click inside text to edit copy; click a specific image to
  replace it independently or adjust fit/alt. Save checked HTML or a
  portable source JSON. Shapes and numeric chart data are authored in
  the source plan. Select a canvas chart in the inspector to change its
  fixed maximum, target, units, values, or individual bar emphasis.
  Clear the target first to return to automatic scaling. Select a native
  table to toggle emphasized rows and their palette role; actual cells
  remain editable in place. The editor refuses out-of-domain numbers
  and preserves data on save. Layers outside the canvas, overflowing content or
  overlapping text regions fail checked export.

The examples use existing repository artwork/mock fixtures; run them
from a repository checkout (not bundled asset paths in a global install):

```bash
launchclip make "Field notes" --format presentation --slide-plan examples/presentations/canvas-editorial.json --assets examples/story/cinematic-16x9/assets --out field-notes
launchclip make "Signal" --format presentation --slide-plan examples/presentations/canvas-product.json --assets examples/story/cinematic-16x9/assets --out signal
```

These illustrate distinct art directions, not templates to repeat:
poster/magazine with full-bleed illustration and geometric visual motif,
and a high-contrast product concept with native diagram, chart and screen
collage. User data and images must replace the illustrative examples.
Design a new visual system around each brief. For an agent in chat,
preserve untouched slides and assets when the user asks for a targeted
change; edit only the relevant source elements and re-render. Review
the contact sheet and inspect the full-size rendered slides for contrast,
font hierarchy, crop, intentional whitespace and every required claim.

## Visual quality benchmark

Geometry passing is necessary but not enough. A 20-case fixed suite covers
board and finance decisions, engineering, research, product screens,
education, editorial, family, community, training, brand and other briefs.

From a repository checkout:

```bash
npm run eval:presentation                       # print the briefs, no calls
npm run eval:presentation -- --run --out runs/presentations/authored-v1
npm run eval:presentation -- --run --only research-results,fractions-class --out runs/presentations/probe
```

The default render evaluates **hand-authored reference plans** through the actual
make CLI: no API or image-generation calls. It does not measure an LLM's
ability to design a deck. For that, generate plans independently from the
same brief and supplied assets, name each `<brief-id>.json`, and render them
with the same runner using `--plans-dir DIR --label "model/agent/version"`.
Compare the rendered slides using the rubric, not just the receipt; preserve
the benchmark brief and exact probe set across releases. The full
[briefs, reference plans, evaluation protocol and rubric](../../eval/presentations/rubric.md)
live in the repository. Public Gamma/Slidesgo previews are qualitative
reference points, not matched-input or blinded results.

### Canvas text tools

In Edit deck, the canvas toolbar exposes **+ Text** directly above every canvas slide. Select a text box to change its theme font (Heading, Body, Caption), size, bold, alignment and colour. Use Duplicate or Delete on the selected layer. These controls format a whole text layer, not individual characters. Drag a corner normally to resize the box; hold Shift while dragging a text corner to scale the font and box proportionally. Undo and Save HTML/JSON retain the same semantic layer properties.
