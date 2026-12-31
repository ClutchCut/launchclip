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
3. Establish **one art direction**: theme, brand palette, typography,
   alignment, image treatment and visual rhythm. Reuse existing style packs
   with `--style <name|path>`. Alternate spacious, striking moments with
   information-rich pages where appropriate; use `moment: "dark"` or
   `"quiet"` for deliberate changes, not randomly. Use pictures, diagrams,
   charts and typography to carry meaning, not decoration. No fake evidence,
   invented claims, unlabeled hypothetical data or fabricated quotations.
4. Author a structured JSON plan with `direction` (audience, objective,
   response, thesis, narrative, artDirection) and slide `intent`, optional
   `notes`, `moment`, `seconds`. Use the simple preset layouts for familiar
   slide jobs. For designed asymmetry, editorial typography, a process or
   bespoke composition, use `layout: "composition"` with the non-overlapping
   12×6 block grid; vary block scale and spacing. Mix statements, body copy,
   lists, metrics, quotes, labeled flows and zero-baseline bars. Do not use
   arbitrary HTML/JS or fake chart values. See the
   [guide](../../../docs/guide/presentations.md) and
   [worked composition](../../../examples/presentations/creative-direction.json).
5. Use actual supplied photos, screenshots and diagrams. Crop only when
   appropriate; default to contain for evidence. For original illustrations,
   use the available image generation tool and local asset paths, maintaining
   consistent art direction. Headless generation requires explicit provider
   and budget. Do not spend without approval or generate fake product evidence.
6. Run `launchclip make "<brief>" --format presentation --slide-plan <plan.json> --out <project>`.
   This renders HTML, PDF, PNGs and a contact sheet without an additional
   model call. `--plan-only` creates HTML and source only. Inspect the
   **contact-sheet.png** for sequence, monotony, pacing and deliberate visual
   contrast, then inspect every full-size slide for readability, clipping,
   factual fidelity and image quality. Do not equate passing geometry checks
   with good design. Revise the source and re-render; check the final outputs.
   Keep dense information legible; use compact density or split, never
   silently truncate.
7. Give the user the editable HTML and source, not only a PDF. Open
   `presentation.html` and select **Edit deck** (or E): click outlined text
   to edit, select an existing picture to replace it with a local raster
   or choose contain/crop and edit alt text. Save edited HTML for immediate
   offline playback, or save portable source JSON for a checked re-render
   of PDF/PNG/video. Files are downloaded, not overwritten; existing exports
   remain unchanged until re-rendered. Chart numbers and layout coordinates
   are source-plan edits, not free text. Use Notes/N for visible speaker cues
   and Reveal mode/P to advance authored progressive reveals. Notes are
   visible on the same screen; don't expose them on a shared projector.
8. Only on request, add `--with-video`. Set each slide's seconds for reading
   time (15–30 seconds for dense material). The video holds the settled
   slides without narration, music, automatic social pacing or live reveals.

Headless make uses the configured make model to direct and plan the deck
from the supplied brief. Prefer agent-authored JSON when the subscription
agent already has the content and can visually review. The editable offline
HTML is the native presentation format, not a PowerPoint file.
