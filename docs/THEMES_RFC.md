# RFC: Themes, one look for a whole video

Status: draft, open for review
Date: 2026-11-30
Builds on: [SEEDED_STYLES_RFC.md](SEEDED_STYLES_RFC.md) (style v3 packs),
[KIT_CONTRACTS.md](KIT_CONTRACTS.md), [SCENE_LOOKS_RFC.md](SCENE_LOOKS_RFC.md)

## 1. Summary

A **theme** is a style pack that owns everything a video shows: colours,
type, captions, transitions, backgrounds, sound, and a handful of pieces that
only make sense in that look. Pick one theme and every scene matches.

Today a style pack restyles shared modules (colours, fonts, caption preset,
preferred modules, sound palette). That is most of a theme already, and the
gallery can already draw every card in a style. What is missing:

1. **Theme-only pieces.** A comic theme wants panel borders and Ben-Day dots;
   a sci-fi theme wants corner brackets and readouts. Restyling a shared
   module cannot make those.
2. **Texture and finish per theme.** Grain, scratches, paper fibre, glow:
   today these are scene-level choices, not part of the look.
3. **Fonts and accents the looks need.** 28 fonts and no Lottie-style vector
   accents.

The rule for growing the library: **a theme at a time, not a count at a
time.** Ten matching pieces in one theme make better videos than fifty
unrelated ones.

## 2. The contract

A theme is a style v3 pack plus three optional fields. Nothing else changes:
a pack without them keeps working.

```json
{
  "schema": "launchclip.style.v3",
  "name": "comic-print",
  "theme": {
    "texture": { "finish": ["halftone"], "grain": 0.2, "paper": "newsprint" },
    "transitions": ["slash-wipe", "card-flip", "iris"],
    "pieces": ["comic/panel-border", "comic/sfx-word", "comic/caption-box"]
  }
}
```

- `theme.texture`: finish passes and backdrop texture applied to every scene
  unless the story overrides them.
- `theme.transitions`: the only transitions direction may pick in this theme.
- `theme.pieces`: modules that live in `kit/core/themes/<theme>.mjs` (inside the
  published core package, which both renderers and the validator import) and are offered
  only when this theme is active. They follow the ordinary module contract and
  must pass the same parity fixtures in both renderers.

Shared modules stay the default. A theme-only piece is justified only when the
look cannot be reached by restyling a shared module.

## 3. The themes

Twelve. Eight promote the existing packs; four are new. Each row lists what
already fits and the gaps to close before the theme is "complete" (every scene
type of a typical short has a piece that looks right).

### 3.1 Promoted from today's packs

| Theme | From pack | Look | Already fits | Gaps |
|---|---|---|---|---|
| **creator** | bold-creator | Black and white, hot yellow and pink, condensed caps, dense SFX | outline-heavy, pop-word captions; hit-spark, crit-number effects; slash-wipe, whip; scrapbook, sticker | Marker scribble underline and circle; arrow and emoji-style stickers; a "subscribe" lower bar in the look |
| **editorial** | editorial-dark | Magazine: near-black paper, gold, literary serif | masthead, excerpt, quote-card, serif-accent captions, archive-card | Hairline frame with registration marks; drop-cap and pull-quote layouts; folio/page-number corner; a condensed high-contrast serif |
| **glass** | glass-explainer | Frosted cards with a bright rim over blurred footage | glass-word, glass-bars-3d, bokeh, soft-card captions, rack-focus | Frosted callout over footage that tracks the subject; glass chips list; glass lower third; sheen sweep transition |
| **minimal** | minimal-tech | Off-white, electric blue, one hero object | device-frame, product-demo, phone-stage, minimal-line captions | Hero-object turntable (3D); one-line top reveal title; quiet spec-row callouts on the object |
| **neon** | neon-explainer | Deep violet night, cyan and magenta neon | light-neon, glow captions, neon-night look, synthwave sound | Neon tube lettering that flickers on; neon frame and arrow signs; light-leak in the palette |
| **paper** | paper-collage | Printed paper diorama in 3D | torn-paper, tape-note, polaroid, paper-cutout look, organic sound | Paper-fold and paper-tear transitions; hand-cut letter title; stamp and label stickers |
| **signal** | signal-ui | Dark animated interface panels, one signal lime | terminal-session, ui-scene, code-snippet, diff-view, window-chrome | Cursor-and-click choreography piece; toast and notification stack; keyboard-shortcut chips |
| **archive** | warm-documentary | Warm umber, cream serif, broadcast band | archive-card, date-card, timeline, lower-band captions, documentary sound | Film scratches and dust finish; torn photo on paper sheet; dry brush-stroke label bar; date stamp |

### 3.2 New

| Theme | Look | Already fits | Gaps |
|---|---|---|---|
| **comic-print** | Flat primary panels in ink boxes on cream, Ben-Day dots, shouted lettering | halftone background and finish, speech-bubble, risograph look, cartoon sound, game-hit effects | Panel border and gutter layout; onomatopoeia word (POW-style, our own words); caption box; a comic display font; panel-slide transition |
| **street-poster** | Photocopied, torn street poster: soot black, bone paper, one hot orange, highlighter lime | torn-paper, tape-note, sticker, silkscreen and one-bit finishes, industrial sound | Photocopy-noise finish; stencil and marker fonts; stamp and wheat-paste reveal; highlighter swipe on a word |
| **sci-fi-hud** | Thin glowing line-work, notched frames, brackets, mono readouts in cyan | hologram and lidar looks, scanner effect, node-graph, dot-field, glitch-wipe, crt-off | Corner brackets and notched frames; reticle and target lock; data readout column; scan-line sweep transition; boot-up title |
| **footage-first** | The footage carries everything: one short white word at a time, letterbox, hairline frames | cinema-bars, edge-type, light-golden-hour, minimal-line captions, warm-film and bleach grades | Single-word blur-in centre title; split strips and 2×2 mosaic of the footage; hairline frame; film-burn and light-leak overlays on footage |

Two more were considered and left out for now: **horror / true crime** (fog,
storm, grain and the cinematic palette cover most of it; revisit with demand)
and **bright lifestyle** (mostly covered by `minimal` with a light palette and
`paper` pieces).

## 4. Gaps across all themes

Ranked by how many themes they unblock.

1. **Texture and finish as part of a theme** (all twelve). Grain, scratches,
   dust, paper fibre, photocopy noise, glow. Most exist as finish passes; the
   gap is the `theme.texture` field and four new passes (scratches, dust,
   photocopy, light-leak overlay).
2. **Frames and borders** (editorial, comic-print, sci-fi-hud, footage-first,
   archive). Hairline frame with registration marks, panel gutters, notched
   frames, corner brackets, letterbox with labels. One `frame` module with
   variants covers most of it.
3. **Fonts** (comic-print, street-poster, editorial, creator, sci-fi-hud).
   28 today. Add about twelve OFL faces: a comic display, a stencil, a marker
   or handwriting face, a condensed high-contrast serif, a wide grotesque, a
   pixel face, a second mono with a technical feel.
4. **Vector accents** (every theme). We ship no Lottie-style accents: small
   looping marks such as sparkles, arrows, underlines, circles, ticks and
   bursts drawn in the theme's kit. One `accent` module with about twenty
   seed-safe shapes, each restyled by the theme, beats importing Lottie files.
5. **Theme transitions** (paper, comic-print, sci-fi-hud, glass). Paper fold,
   paper tear, panel slide, scan-line sweep, sheen sweep. We have 32
   transitions; these five are the ones a theme cannot borrow.
6. **Footage layouts** (footage-first, glass, creator). Split strips, a 2×2
   mosaic and a slot reveal of the footage itself. `media-grid` and
   `split-screen` are close; they need a footage-first variant.

## 5. Phases

Each phase is one PR, reviewed in the gallery with its theme picked.

1. **Contract.** `theme.texture`, `theme.transitions`, `theme.pieces`;
   `kit/core/themes/<theme>.mjs` loading; the eight packs promoted with texture and
   transitions filled in. No new pieces.
2. **Cross-theme gaps 1–3**: four finish passes, the `frame` module, twelve
   fonts.
3. **One new theme end to end: comic-print.** Its pieces, its gaps closed,
   a sample video in each renderer, parity fixtures.
4. **Accents** (gap 4), then **sci-fi-hud** and **footage-first**.
5. **street-poster**, then the per-theme gaps of the promoted eight, in
   order of use.

## 6. Open questions

- Should a story be allowed to mix themes per scene? Proposal: no; a theme is
  the video's. Scene looks (`SCENE_LOOKS_RFC.md`) stay the way to change one
  scene.
- Do seeded styles draw a theme first and vary inside it? Proposal: yes, so a
  bare prompt still gets a coherent look.
- Theme inheritance (a child theme keeping its parent's pieces and changing
  the kit): useful once there are two similar themes; not needed for phase 1.
