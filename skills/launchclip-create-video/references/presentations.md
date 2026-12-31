# Design a meeting presentation

A presentation has a human-controlled pace, a landscape canvas and an audience
that may need to study details. It is not a vertical video or a social carousel.
The default is 1920×1080 (16:9). The audience should be able to read it from
the back of a meeting room.

1. Establish audience, objective, supplied facts, decision and expected
   presentation context. Keep supplied slide boundaries where requested.
2. Choose a coherent visual system (light, dark or warm); use space, alignment,
   one typographic hierarchy and deliberate contrast. Choose layout by what
   the viewer must understand: a title/section for a change of topic, columns
   for comparison, metrics for a small set of KPIs, table for precise details,
   bars for comparable quantities, content for a concise argument or list.
   Vary layouts where the material calls for a change, not arbitrarily.
3. Author a JSON plan. Use the schema and runnable examples in the
   [presentation guide](../../../docs/guide/presentations.md). Preserve
   required content verbatim, including figures, units and source labels.
   A dense slide can be appropriate. Group related details, make labels explicit,
   split when needed; do not silently omit detail to fit a visual template.
4. Run `launchclip make "<brief>" --format presentation --slide-plan <plan.json> --out <project>`.
   No additional model call. Add `--plan-only` to preview the HTML without
   starting a browser. Open the HTML, use left/right or Page Up/Down to navigate.
   Default render produces PNGs and a PDF; it refuses overflowing slides.
5. Review every rendered slide at normal presentation scale, especially tables
   and columns: read every text block, verify values against the provided
   material, check whitespace, contrast, and shared alignment, and revise the
   plan rather than shrinking fonts or deleting content. Review exact slide
   ordering. Deliver HTML and PDF; PNGs are useful for reuse.
6. Only if requested, add `--with-video` to the same command. Set each slide's
   `seconds` by reading time (allow 15–30 seconds for dense content); no
   automatic music, narration or fast cuts. It is the same settled slides,
   sequenced into a silent MP4, not a newly written promotional video.

The headless route without `--slide-plan` uses the configured make model to
design the plan from a brief. Prefer agent-authored JSON when the subscription
agent already has the content. The output is a browser presentation and PDF,
not an editable PowerPoint .pptx file.
