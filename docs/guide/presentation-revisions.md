# Targeted presentation revisions

When a user asks “make slide 4 more dramatic”, “correct the number on slide 3”, or “swap the photo on slide 2”, revise the deck instead of creating a new one. `launchclip revise-presentation` works with a generated presentation project (or a `PRESENTATION.json` / authored JSON plan, including the browser editor's saved source JSON). It writes a **new** project. The original deck, its referenced image bytes, deck-wide metadata, order, and every unselected slide remain intact. This is the same static 16:9 presentation lane, not the video planner.

## In chat: the agent authors the exact patch (no model call)

1. Read the user's requested changes, then read the original `PRESENTATION.json`, contact sheet and target slide PNG(s). Use the actual visual evidence and existing creative direction. If the target slide is ambiguous, resolve it before proceeding; do not infer scope by rewriting the entire deck.
2. Write `revision.json` with one entry for each target slide. Slide numbers are **1-based**; path indexes within arrays are **0-based**. For literal copy or geometry changes, replace an existing field with `edits`. For a structural redesign, use `replace` with the complete slide object in the same presentation schema. Preserve meaningful content, supplied facts, citations, reading time, and speaker notes unless the user specifically asks for changes.
3. Run the command and inspect the result. The default renders and geometry-checks the complete new deck, then reports just the changed slide paths for visual review. Full-deck rendering keeps export pagination and layout checks consistent; it does not redesign untargeted slides.

```json
{
  "slides": [
    {"slide": 2, "edits": [{"path": ["title"], "value": "A better headline"}]},
    {"slide": 4, "edits": [{"path": ["elements", 0, "text"], "value": "A sharper message"}]}
  ]
}
```

This second path assumes slide 4 is a canvas whose first element is text. Always inspect the original plan before authoring paths. An edit can also replace a whole existing image or a layer array; use `replace` to add missing fields or switch layouts. The top-level patch must contain only `slides`; each entry must be a unique selected slide and contain **exactly one** of `edits` or `replace`. Missing, extra, duplicate, invalid, or no-op changes fail rather than silently modifying the wrong slide.

```sh
launchclip revise-presentation ./original --slides 2,4 --patch revision.json --out ./revision-01 --json
```

Changing only the photo on slide 2, when the layout already has a regular image field:

```json
{"slides":[{"slide":2,"edits":[{"path":["image"],"value":{"src":"new:team/photo.jpg","alt":"The team at the workshop","fit":"cover","position":"right","size":"half"}}]}]}
```

```sh
launchclip revise-presentation ./original --slides 2 --patch new-photo.json --assets ./new-pictures --out ./revision-photo
```

`new:` names a relative PNG/JPEG/WebP inside `--assets`. Existing asset references may be reused exactly from the source plan (paths resolve relative to that plan). New pictures are copied under a content-addressed `revision-assets/` path; the original is not changed. Browser-exported embedded source images are also supported. Local assets are validated and confined to their authorized folders: remote URLs, arbitrary paths outside these folders, `..` traversal, non-raster images, and unresolved generation prompts are refused. If the user supplied a source JSON outside its original generated project, copy its referenced asset folders beside it (or use a browser-exported JSON with embedded images). No image generation is implicit. Use provided or approved images.

For a slide redesign, use a complete replacement instead of guessing edits. Example for a selected title slide:

```json
{"slides":[{"slide":1,"replace":{"layout":"title","title":"Make this matter","body":"Focus the discussion on the decision we need.","seconds":12}}]}
```

## Optional headless model

The local agent-authored patch above is preferable for chat-based work. To deliberately opt into a configured model call instead, give `--prompt` *and* `--model` (mutually exclusive with `--patch`). The model receives the source deck context, selected slide plans, an outline, and image filenames/opaque embedded aliases, not original image bytes. Its returned patch is validated against the same target allowlist and geometry checks. Model calls may incur charges unless local; use your configured route and a cost limit. There is no implicit model fallback or image generation.

```sh
launchclip revise-presentation ./original --slides 4 --prompt "Make the fourth slide more dramatic but keep the original figures and evidence" --model ollama:qwen2.5-coder:latest --out ./revision-drama --json
```

## Preview and delivery

- `--out` is required and must name a **new** directory outside the original generated project, with an existing parent. Existing output is never overwritten. Each iteration can target the previous revision as its source.
- `--plan-only` writes the new plan and offline HTML for inspection but does **not** claim geometry is checked or create PDF/PNGs/video. Render the same patch into another fresh directory when satisfied. Default output runs the same browser geometry gate as `make`; `--with-video` adds its silent checked 16:9 slideshow MP4. It cannot be combined with `--plan-only`.
- `PRESENTATION.json` and `presentation.html` contain the revised, editable deck; retained file-based images are copied to the same relative paths. `presentation.pdf`, `slides/slide-NN.png`, and `contact-sheet.png` are written on successful render.
- `REVISION-PATCH.json` is the submitted patch (with new-asset names relative to the original `--assets`, if any). `REVISION.json` records source and output plan SHA-256, selected, changed and unchanged slide numbers, per-slide fingerprints, asset digests, `checked`, and `target_previews` pointing to the changed slides' PNGs. `MAKE.json` is a normal presentation receipt for downstream tools. The agent must review actual changed slides and full contact sheet, not call a geometry pass a high-quality design review.
- A layout/render failure leaves the new directory's plan/HTML and a failed `REVISION.json`; it does not publish stale PDF/video files or alter the source. Repair the scoped patch and run again with a fresh output folder.

The enforced guarantee is **scope and source/asset preservation**; a free-text model does not guarantee factual or aesthetic quality. Read the changed slides to verify that the requested edit was actually achieved and no facts were lost.

## Insert new AI-designed slides without recreating the deck

For “add a slide after slide 3 explaining the benefit,” use `--insert-after 3` instead of `--slides`. `--insert-after 0` inserts before the first slide; `--insert-after N` appends after the final source slide. The default is one new slide; `--count` explicitly asks for multiple. The new slide objects use the original presentation schema and inherit the deck-level creative direction, style, and brand. Original slide JSON, relative asset paths and bytes remain identical, in the same order; their output slide numbers (and generated slide-number footers) shift as required by insertion.

Agent-authored `insert.json` (no model call):

```json
{"insert":[{"layout":"content","title":"Why it matters","items":["A new point belongs here."],"seconds":12}]}
```

```sh
launchclip revise-presentation ./original --insert-after 3 --patch insert.json --out ./revision-added
```

Or explicitly request a configured local/remote model to design the new slide only:

```sh
launchclip revise-presentation ./original --insert-after 3 --count 2 --prompt "Add two slides explaining these specific benefits: X and Y. Keep the deck's style." --model ollama:qwen2.5-coder:latest --out ./revision-added
```

The patch must contain exactly `--count` complete slide objects and cannot also modify existing slides. The receipt records `operation: "insert"`, `insert_after`, `inserted` output slide numbers and `source_slide` mapping for every output slide (`null` for newly inserted slides). `changed` and `target_previews` refer to the inserted output slides, while `unchanged` names output positions of original slides.

From the local editor, save the portable source JSON and hand that file plus your requested insertion point and slide brief to the chat agent; return the revised HTML to the editor afterwards. The browser itself does not need credentials or call model APIs. Reordering existing slides is an editor operation, separate from this scoped insertion/revision command.
