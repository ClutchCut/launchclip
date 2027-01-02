# Direct and design a meeting presentation

A presentation is a sequence of experiences for a particular audience, not a
social carousel or a pile of templates. The landscape 1920×1080 canvas must
work at human-controlled pace and from the back of a meeting room.

## Creative direction before layout

1. Identify the audience, occasion, duration, objective, central thesis and
   desired response (thought, feeling or action). Preserve the user's required
   slide boundaries, exact figures, quotes, units, source labels and ordering.
   Choose the narrative approach for this occasion: investigation, teaching,
   proposal, progress review, celebration, demonstration or another honest
   structure. Don't turn a report or family conversation into a sales pitch.
2. Write the sequence of slide claims and transitions before designing. Open
   with the right question, promise or context; develop it through evidence,
   contrasts, examples and decisions; earn the closing. Each slide should
   change what the audience knows or feels. Keep detailed supporting material
   visible when the brief requires it. Speaker notes are cues, not a dumping
   ground for required facts.
3. Explore three distinct creative routes before choosing **one art direction**.
   Compare the visual concept, emotional tone, art medium, typography,
   composition, visual motifs and image treatment of each, not just colours.
   Choose what uniquely serves the brief; avoid the default SaaS aesthetic.
   If the deck is high stakes or the direction is subjective, render two or
   three radically different **single-slide covers** first, compare their
   actual pixels and choose the strongest one before committing to the full
   deck. Do not use expensive generation merely to audition concepts:
   prototype with provided images and native shapes; generate only when
   the chosen concept calls for it and the user has approved the provider
   and budget.
   A fashion editorial, scientific lecture, family celebration, board review,
   product launch and illustrated children's lesson deserve different design
   languages. Build a bespoke visual world, not variations of a generic card.
   Establish theme, brand palette, typography,
   alignment, image treatment and visual rhythm. Reuse existing style packs
   with `--style <name|path>`. Alternate spacious, striking moments with
   information-rich pages where appropriate; use `moment: "dark"` or
   `"quiet"` for deliberate changes, not randomly. Use pictures, diagrams,
   charts and typography to carry meaning, not decoration. No fake evidence,
   invented claims, unlabeled hypothetical data or fabricated quotations.
   **Choose a visual world, then commission its art.** Use the existing
   `designWorld` catalogue (tidepool, salt-and-linen, harbour-modern,
   operating-room, orchard-letterpress, signal-lab, gallery-noir,
   citrine-studio, terracotta-field, electric-press) or an original custom
   brand. The guide describes each world. Use a coherent dominant neutral,
   primary, secondary and accent, appropriate typography and one
   consistent visual medium; do not invent a new palette for every slide.
   Make a mood board or reference cover when worthwhile. Native colours
   support semantic roles such as `@bg`/`@ink`,
   `@primary`/`@on-primary`, `@accent`/`@on-accent`;
   role-linked layers can be rebranded in the editor.
4. Author a structured JSON plan with `direction` (audience, objective,
   response, thesis, narrative, artDirection) and slide `intent`, optional
   `notes`, `seconds` and (non-canvas only) `moment`. Canvas expresses
   backgrounds, titles, sources and rhythm through explicit layers. Use the simple preset layouts for familiar
   slide jobs. Prefer `layout: "canvas"` for genuinely art-directed slides:
   freeform layered 1920×1080 native text, gradients, shapes, photographs,
   editable charts and tables. Use native canvas chart `axisMax` (e.g. 100
   for service percentages) and `target:{value,label}` when the absolute
   scale or threshold matters. All values must be within 0..axisMax;
   per-bar `highlight` can be `@primary`, `@secondary` or `@accent`.
   Emphasize meaningful table exceptions with `emphasisRows:[2]`
   (1-based data rows) and optional `emphasisColor` using the same roles.
   Use native `connector` layers for directional flows. Ordered percentage
   points define the route (2–8), with real arrowheads, solid/dashed styles
   and optional editable labels. Keep identical node positions across
   related diagrams, route around unrelated nodes, and label requests and
   replies separately. See [cache example](../../../examples/presentations/cache-connectors.json).
   Don't rely on colour alone: preserve the visible labels and exact data.
   Explicitly position and scale each element,
   including visible titles and sources. Use full-bleed visuals, dramatic
   type, designed diagram systems, deliberate visual motifs, custom
   photo crops and bento/editorial spreads only where they strengthen
   the claim. Use `layout: "composition"` for non-overlapping grid-based
   informational slides. Do not force every slide into a template. Mix statements, body copy,
   lists, metrics, quotes, labeled flows and zero-baseline bars. Do not use
   arbitrary HTML/JS or fake chart values. See the
   [guide](../../../docs/guide/presentations.md) and
   [worked composition](../../../examples/presentations/creative-direction.json),
   [editorial canvas](../../../examples/presentations/canvas-editorial.json) and
   [product canvas](../../../examples/presentations/canvas-product.json).
5. **Visual assets are first-class, not decoration.** Prioritise a strong
   original image family whenever the audience and message call for it.
   Commission visual assets before laying out their slots: medium, specific
   subject, lighting, composition, texture, palette, crop and common visual
   identity. When the subscription agent has an image tool, use it to make
   the needed original illustrations or editorial photography and reference
   the actual local files; don't settle for generic circles, icons or stock
   placeholders merely to avoid art direction. A good children's lesson
   may use expressive book illustrations; a professional operations report
   may need just one contextual hero and a precise table. Keep exact
   diagrams, facts, labels and charts native. Art-direct for the audience:
   children benefit from expressive, coherent illustrations of a concrete
   mechanism; technical and executive audiences need precise evidence.
   For supplied movies, use canvas layers
   `{type:"video",x:0,y:0,w:1920,h:1080,video:{src:"demo.mp4",alt:"Demonstration",fit:"contain",poster:{src:"poster.png",alt:"Preview"}}}`.
   Local MP4/H.264 or WebM/VP8/VP9 are recommended (64 MB per clip, 128 MB
   deck total); convert other containers/codecs first. Use GIF files in
   ordinary image slots for animation, and literal emoji in editable text
   (native fallback appearance varies by browser). The artwork and poster
   must be supplied local assets; don't invent filenames.
   In Present mode click the centered Play video button or player controls to play the clip/audio, pause
   or seek; navigating away pauses. Select or add video layers in Edit deck,
   replace video or poster, set fit/description and resize. Save HTML/JSON
   preserves the embedded media. PDF/PNG and `--with-video` remain static:
   GIF first frame and video poster (or descriptive placeholder), not the
   actual clip/audio. Inspect both the static exports and live playback.
   Only when requested, add local music via top-level
   `soundtracks:[{title:"Room music",src:"music.mp3",volume:0.25,loop:true},
   {title:"Closing song",src:"closing.wav",slides:[3,4],volume:0.7,loop:false,startSeconds:75}]`.
   Omit slides for the only deck-wide bed; explicit 1-based lists override
   the bed and cannot overlap. Files MP3, WAV, Ogg, M4A (24 MB each, 64 MB
   deck, max 12 tracks). In the browser, Edit deck → Soundtracks adds files,
   edits names, slide range (e.g. 2-4,7), volume, start time in seconds (optional `startSeconds`, defaults to 0), and looping; Save HTML/JSON
   retains bytes. Present mode requires a click on Play music; tracks pause
   outside scope and under audible video and resume when appropriate. Static
   exports are silent. For an explicitly requested original ElevenLabs music
   track only, an authored plan can replace src with
   `generate:{provider:"elevenlabs",prompt:"Original presentation song",
   lyrics:"Original lyrics here",seconds:45}`. Omit lyrics for instrumental.
   Use --music elevenlabs and finite --max-cost-usd; a key alone or
   --plan-only never authorizes generation. Review results; lyrics are
   guidance, not guaranteed verbatim. No copyrighted music or lyrics; only
   locally supplied authorized tracks or permitted original generation.
   Never merge different scientific specimens into one unlabeled organism;
   distinguish illustrative metaphor from anatomical or factual evidence. Use actual supplied product
   photos/screenshots as proof, never generated proof. Headless generation
   explicitly supports fal, OpenAI and OpenRouter image providers, with
   budget/call caps; a key alone is not consent to spend. When neither tools
   nor assets are available, use meaningful designed native visualisations
   and disclose the limitation rather than fake an asset.
6. Run `launchclip make "<brief>" --format presentation --slide-plan <plan.json> --out <project>`.
   This renders HTML, PDF, PNGs and a contact sheet without an additional
   model call. `--plan-only` creates HTML and source only. Inspect the
   **contact-sheet.png** for sequence, monotony, pacing and deliberate visual
   contrast, then inspect every full-size slide for readability, clipping,
   factual fidelity and image quality. Do not equate passing geometry checks
   with good design. Judge actual visual appeal for this audience independently
   from factual correctness and export success. A picture that weakens the
   message is not an improvement. Revise the source and re-render; check the
   final outputs. Use presentation-layout-issues.json to identify exact
   overflow layers and measured bounds; never weaken the gate.
   Keep dense information legible; use compact density or split, never
   silently truncate. The presentation benchmark (see
   [presentation guide](../../../docs/guide/presentations.md#visual-quality-benchmark)) found
   that legibility is not the same as taste: default cards and sparse
   tables can fit yet waste the canvas; a KPI summary followed by the same
   table repeats rather than progresses. Make the decisive value large,
   give the next slide a distinct job, use an exact proportional diagram
   for an educational area/timeline, or a readable table for evidence.
   A normalized bar chart's maximum observed value is not a known full
   scale: label the denominator and use an explicitly scaled graphic when
   necessary. Never use a screenshot of one view as evidence of a different
   feature; state if the requested view is not depicted. Deliberate
   low-contrast examples need legible external labels; don't leave key
   information in tiny type. Revise the exact failing slide and inspect it
   again at projected size and among neighboring slides.
7. Give the user the editable HTML and source, not only a PDF. Open
   `presentation.html` and select **Edit deck** (or E) to enter the local
   workspace. Use real slide thumbnails and zoom controls, click visible
   text or images and use the contextual inspector. Replace an image,
   crop/contain, or edit alt text; canvas text/image layers also support
   drag/resize handles, geometry fields, and text-size adjustment. For
   brand-linked decks, use Brand colours to recolour semantic roles; untouched
   raster assets and intentional literal colours remain unchanged. Save HTML
   for offline presentation or Save source JSON for a checked re-render. Save edited HTML for immediate
   offline playback, or save portable source JSON for a checked re-render
   of PDF/PNG/video. Files are downloaded, not overwritten; existing exports
   remain unchanged until re-rendered. Chart numbers, fixed axes, target labels/values, per-bar
   highlights and table-row emphasis are inspector edits, not free text.
   Preserve exact true values in the source; layout coordinates are editable
   in the inspector. Use Notes/N for visible speaker cues
   and Reveal mode/P to advance authored progressive reveals. Notes are
   visible on the same screen; don't expose them on a shared projector.
8. Only on request, add `--with-video`. Set each slide's seconds for reading
   time (15–30 seconds for dense material). The video holds the settled
   slides without narration, music, automatic social pacing or live reveals.

Headless make uses the configured make model to direct and plan the deck
from the supplied brief. Prefer agent-authored JSON when the subscription
agent already has the content and can visually review. The editable offline
HTML is the native presentation format, not a PowerPoint file.

### Rendered quality review

After checked export, use `presentation-review.json` as the offline
review packet; open its contact sheet for sequence and each full-sized
PNG for craft, readability, illustration and exact visible facts. The
evidence hashes bind the review to that specific source and export, not
future edits. Judge visual desirability and audience fit independently
from factual fidelity and deterministic geometry; a complete geometry
check is not creative approval. No paid critic runs by default.

Only when headless visual review is explicitly requested, use
`--critic --critic-model provider:model --max-cost-usd 2` (choose the actual
budget with the user, or use an explicitly configured
`LAUNCHCLIP_MAX_COST_USD`). No default or unlimited budget is accepted.
It sends real PNGs, with a bounded call count and
estimated cost guard. Treat visual and fidelity findings as separate
advice; inspect partial or unavailable reviews yourself. Keep the exact
supplied text, figures, units, evidence and caveats when making purely
visual fixes; restrict the authored revision to geometry, palette or
type styling, or use the editor and inspect
the fresh export. Never automatically replace images, invent data or
rewrite meaning from critic advice.

### Canvas text tools

In Edit deck, the canvas toolbar exposes **+ Text** directly above every canvas slide. Select a text box to change its theme font (Heading, Body, Caption), size, bold, alignment and colour. Use Duplicate or Delete on the selected layer. These controls format a whole text layer, not individual characters. Drag a corner normally to resize the box; hold Shift while dragging a text corner to scale the font and box proportionally. Undo and Save HTML/JSON retain the same semantic layer properties.
