# Renderer parity inventory

Everything the library offers, whether both renderers draw it, and the parity check that proves it. Generated: do not edit by hand.

```bash
node scripts/parity-inventory.mjs > docs/PARITY_INVENTORY.md
node scripts/parity-inventory.mjs --run <id> > docs/PARITY_INVENTORY.md   # with what that "Parity corpus" workflow run measured (needs gh)
```

A parity check renders the same story with HyperFrames and with Remotion and compares the frames (SSIM, 0.97 unless the check says otherwise). The suites: `module` is test/fixtures/parity/ (twelve CI shards on a pull request that touches the kit, and nightly), `footage` is test/fixtures/parity-footage/ and `caption` is test/fixtures/parity-captions/ (the same), `background` is test/fixtures/parity-backgrounds/, `finish` is test/fixtures/parity-finish/, `story` and `camera` are the lists in test/parity.test.js and test/parity_camera.test.js (nightly). `npm test` fails (test/module_coverage.test.js) when a module, a designed variant or an id in one of the families below has no check.

## Counts

- 182 modules: 182 in both renderers, 180 with a per-module fixture, 2 allowlisted, 175 with every fixture at 0.97, 130 drawn in portrait and landscape.
- 332 named variants on 102 modules: 0 with no fixture.
- 288 other capabilities in 16 families: 286 drawn by at least one parity check, 2 allowlisted, 0 by none.
- 927 parity checks in all; 9 below 0.97; 2 per-module fixtures on the Linux known-failures list; 0 pointing at a project that is not in the repo.

## Lowered thresholds

| Check | Threshold | Recorded reason |
|---|---|---|
| module: b-media-window-video | 0.93 | hyperframes snapshot seeks <video> loosely (up to ~5 frames behind the requested time on this 2 s-GOP clip), while real HyperFrames renders land on the same source frame as Remotion (checked: both show testsrc frame 165 at 5.033 s). The remainder is Chrome upscaling the 320x180 clip differently in each renderer. |
| module: d-clip-video | 0.87 | Every sample matches at PSNR 36-44 dB (frame, crop, push, settle and callouts). SSIM sits at 0.885-0.893 at every sample, not only during the moves: the 800x500 static BT.709 clip (evidence-static.mp4) is cropped to 9:16 about x 30%, so Chrome upscales about 3.8x and filters the <video> differently in each renderer, the same cause as d-evidence-clip and b-media-window-video with more upscaling. A moving testsrc would add seek lag (a different decoded frame per renderer), so the fixture uses the static clip. |
| module: d-evidence-clip | 0.9 | The frame, cursor and source tag match (PSNR 35-46 dB at every sample, colours equal once the clip is tagged BT.709). The SSIM dip (min 0.919, during the 1.4x focus) is Chrome scaling the <video>, which fills most of the frame, differently in each renderer through the push and zoom; the same cause as b-media-window-video (0.93), with more scaled video on screen. The clip is a static BT.709 testsrc frame, so seek lag plays no part. |
| footage: s-light-low-key | 0.87 | Open bug, not an accepted difference. The frame is almost all near-black and the stills look the same; measured on macOS 2026-11-29 with BT.709-tagged assets, SSIM 0.911 to 0.914 through the hold (PSNR 46.5 to 48.7 dB), 0.884 before the assets were tagged. Two causes found: Remotion draws every video frame two levels darker than HyperFrames, which reproduces the source colours exactly (unlit torso 34,52,80 against 36,54,82), and under the 90-96% dark wash that is the difference between levels 0, 1 and 2 on the red plane (R SSIM 0.80 to 0.85, G and B 0.94 to 0.96). On Linux the hold measured 0.726 before the assets were tagged. |
| footage: s-light-under | 0.94 | Open bug, not an accepted difference. Measured on macOS 2026-11-29 with BT.709-tagged assets: 0.964 to 0.967 through the hold, 0.953 before the assets were tagged. The presenter's head matches to a level. The dark navy clothing does not: HyperFrames draws 23,36,42, which is this light's tone matrix applied to the source colour exactly; Remotion draws 12,31,40, eight levels of red below what the same matrix gives from Remotion's own unlit pixels (34,52,80). Not the colour tags, not the operating system and not Chrome's GL backend (swiftshader and angle measure the same). On Linux the hold measured 0.867 before the assets were tagged. |
| camera: cinematic-transitions-9x16 | 0.94 | see the comment above this story in test/parity_camera.test.js |
| camera: footage-transitions-9x16 | 0.95 | see the comment above this story in test/parity_camera.test.js |
| camera: before-after-9x16 | 0.95 | see the comment above this story in test/parity_camera.test.js |
| camera: evidence-world-16x9 | 0.9 | see the comment above this story in test/parity_camera.test.js |

## Exemptions

| What | Kind | Reason |
|---|---|---|
| sprite-scene | no per-module fixture (FIXTURE_ALLOWLIST) | owned by the character and sprite work |
| sprout | no per-module fixture (FIXTURE_ALLOWLIST) | covered by the story parity fixture sprout-ad-card-9x16 |
| h-commit-card-glass-landscape.json | fails on Linux, not counted (parity-known-failures.json) | hold and exit 0.967 (threshold 0.97): the glass card |
| h-diff-view-glass-landscape.json | fails on Linux, not counted (parity-known-failures.json) | hold, events and exit 0.952 to 0.959 (threshold 0.97): the code rows sit about a pixel apart |

## Modules

"Variants without a fixture" lists the designed variants no per-module fixture draws. Run with --run <id> to add what CI measured.

| Module | HyperFrames | Remotion | Fixtures | Portrait | Landscape | Lowest threshold | Variants without a fixture | Notes |
|---|---|---|---|---|---|---|---|---|
| media-window | yes | yes | 2 | **no** | yes | **0.93** |  |  |
| checklist | yes | yes | 7 | yes | yes | 0.97 |  |  |
| step-rail | yes | yes | 5 | yes | yes | 0.97 |  |  |
| callout | yes | yes | 7 | yes | yes | 0.97 |  |  |
| audience-grid | yes | yes | 2 | **no** | yes | 0.97 |  |  |
| trend-chart | yes | yes | 2 | yes | yes | 0.97 |  |  |
| metric | yes | yes | 5 | yes | yes | 0.97 |  |  |
| progress | yes | yes | 2 | yes | yes | 0.97 |  |  |
| date-card | yes | yes | 2 | **no** | yes | 0.97 |  |  |
| status-rack | yes | yes | 3 | **no** | yes | 0.97 |  |  |
| code-snippet | yes | yes | 3 | yes | yes | 0.97 |  |  |
| excerpt-window | yes | yes | 2 | yes | yes | 0.97 |  |  |
| focus-flow | yes | yes | 3 | yes | yes | 0.97 |  |  |
| growth-chart | yes | yes | 2 | yes | yes | 0.97 |  |  |
| hook-title | yes | yes | 4 | yes | yes | 0.97 |  |  |
| kinetic-words | yes | yes | 2 | yes | **no** | 0.97 |  |  |
| count-up | yes | yes | 2 | yes | **no** | 0.97 |  |  |
| equation-lockup | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| cta | yes | yes | 4 | yes | yes | 0.97 |  |  |
| function-chart | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| gauge-compare | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| flow-compare | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| process-steps | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| archive-card | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| logo-row | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| brand-lockup | yes | yes | 2 | yes | yes | 0.97 |  |  |
| end-card | yes | yes | 2 | yes | **no** | 0.97 |  |  |
| punch-in | yes | yes | 2 | yes | **no** | 0.97 |  |  |
| zoom-through | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| footage-callout | yes | yes | 2 | yes | **no** | 0.97 |  |  |
| lower-third | yes | yes | 4 | yes | **no** | 0.97 |  |  |
| emphasis-caption | yes | yes | 2 | yes | **no** | 0.97 |  |  |
| masthead | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| dolly-zoom | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| cinema-bars | yes | yes | 3 | yes | yes | 0.97 |  |  |
| frame | yes | yes | 11 | yes | yes | 0.97 |  |  |
| corner-notes | yes | yes | 3 | yes | yes | 0.97 |  |  |
| edge-type | yes | yes | 3 | yes | yes | 0.97 |  |  |
| bar-word | yes | yes | 3 | yes | yes | 0.97 |  |  |
| comic-panels | yes | yes | 3 | yes | yes | 0.97 |  |  |
| comic-burst | yes | yes | 2 | yes | yes | 0.97 |  |  |
| comic-caption | yes | yes | 2 | yes | yes | 0.97 |  |  |
| product-demo | yes | yes | 1 | **no** | yes | 0.97 |  |  |
| photo-scene | yes | yes | 3 | yes | yes | 0.97 |  |  |
| evidence-clip | yes | yes | 1 | **no** | yes | **0.9** |  |  |
| clip | yes | yes | 2 | yes | yes | **0.87** |  |  |
| reaction-clip | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| set-prop | yes | yes | 3 | yes | **no** | 0.97 |  |  |
| split-screen | yes | yes | 2 | yes | yes | 0.97 |  |  |
| landscape-card | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| picture-in-picture | yes | yes | 2 | yes | yes | 0.97 |  |  |
| media-compare | yes | yes | 2 | yes | yes | 0.97 |  |  |
| media-stat | yes | yes | 2 | yes | **no** | 0.97 |  |  |
| media-list | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| media-grid | yes | yes | 2 | yes | yes | 0.97 |  |  |
| before-after | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| feed-frame | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| pull-back | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| backdrop-swap | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| app-stage | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| phone-stage | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| growth-line | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| glass-word | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| orbit-cards | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| proof-wall | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| scrapbook | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| doodle-outline | yes | yes | 2 | yes | **no** | 0.97 |  |  |
| light-spot | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| light-rim | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| light-low-key | yes | yes | 1 | yes | **no** | **0.87** |  |  |
| light-neon | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| light-golden-hour | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| light-silhouette | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| light-under | yes | yes | 1 | yes | **no** | **0.94** |  |  |
| light-flash | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| concept-card | yes | yes | 11 | yes | yes | 0.97 |  |  |
| icon-row | yes | yes | 11 | yes | yes | 0.97 |  |  |
| section-card | yes | yes | 7 | yes | yes | 0.97 |  |  |
| object-card | yes | yes | 7 | yes | yes | 0.97 |  |  |
| stat-card | yes | yes | 8 | yes | yes | 0.97 |  |  |
| quote-card | yes | yes | 7 | yes | yes | 0.97 |  |  |
| excerpt | yes | yes | 6 | yes | yes | 0.97 |  |  |
| compare | yes | yes | 11 | yes | yes | 0.97 |  |  |
| timeline | yes | yes | 6 | yes | yes | 0.97 |  |  |
| bar-chart | yes | yes | 6 | yes | yes | 0.97 |  |  |
| stacked-bar | yes | yes | 3 | yes | yes | 0.97 |  |  |
| pie-chart | yes | yes | 4 | yes | yes | 0.97 |  |  |
| area-chart | yes | yes | 4 | yes | yes | 0.97 |  |  |
| radar-chart | yes | yes | 4 | yes | yes | 0.97 |  |  |
| sparkline | yes | yes | 4 | yes | yes | 0.97 |  |  |
| progress-ring | yes | yes | 5 | yes | yes | 0.97 |  |  |
| funnel-chart | yes | yes | 4 | yes | yes | 0.97 |  |  |
| waterfall | yes | yes | 6 | yes | yes | 0.97 |  |  |
| sankey | yes | yes | 3 | yes | yes | 0.97 |  |  |
| heatmap | yes | yes | 4 | yes | yes | 0.97 |  |  |
| leaderboard | yes | yes | 4 | yes | yes | 0.97 |  |  |
| comparison-table | yes | yes | 8 | yes | yes | 0.97 |  |  |
| odometer | yes | yes | 4 | yes | yes | 0.97 |  |  |
| flip-clock | yes | yes | 4 | yes | yes | 0.97 |  |  |
| ticker-tape | yes | yes | 4 | yes | yes | 0.97 |  |  |
| slot-roll | yes | yes | 4 | yes | yes | 0.97 |  |  |
| countdown | yes | yes | 4 | yes | yes | 0.97 |  |  |
| percent-fill | yes | yes | 4 | yes | yes | 0.97 |  |  |
| device-frame | yes | yes | 5 | yes | yes | 0.97 |  |  |
| window-chrome | yes | yes | 4 | yes | yes | 0.97 |  |  |
| polaroid | yes | yes | 4 | yes | yes | 0.97 |  |  |
| sticker | yes | yes | 4 | yes | yes | 0.97 |  |  |
| torn-paper | yes | yes | 4 | yes | yes | 0.97 |  |  |
| tape-note | yes | yes | 4 | yes | yes | 0.97 |  |  |
| badge | yes | yes | 4 | yes | yes | 0.97 |  |  |
| ribbon | yes | yes | 4 | yes | yes | 0.97 |  |  |
| speech-bubble | yes | yes | 5 | yes | yes | 0.97 |  |  |
| tooltip | yes | yes | 4 | yes | yes | 0.97 |  |  |
| callout-arrow | yes | yes | 4 | yes | yes | 0.97 |  |  |
| motion-title | yes | yes | 31 | yes | yes | 0.97 |  |  |
| icon-grid | yes | yes | 11 | yes | yes | 0.97 |  |  |
| map-highlight | yes | yes | 13 | yes | yes | 0.97 |  |  |
| unit-grid | yes | yes | 5 | yes | yes | 0.97 |  |  |
| number-line | yes | yes | 5 | yes | yes | 0.97 |  |  |
| social-post | yes | yes | 4 | yes | yes | 0.97 |  |  |
| social-stack | yes | yes | 3 | yes | yes | 0.97 |  |  |
| social-sort | yes | yes | 2 | yes | yes | 0.97 |  |  |
| social-wall | yes | yes | 4 | yes | yes | 0.97 |  |  |
| logo-sting | yes | yes | 4 | yes | yes | 0.97 |  |  |
| subscribe-cta | yes | yes | 3 | yes | yes | 0.97 |  |  |
| channel-watermark | yes | yes | 3 | yes | yes | 0.97 |  |  |
| repo-pr-card | yes | yes | 3 | yes | yes | 0.97 |  |  |
| commit-card | yes | yes | 3 | yes | yes | 0.97 |  | known to fail on Linux: h-commit-card-glass-landscape |
| diff-view | yes | yes | 3 | yes | yes | 0.97 |  | known to fail on Linux: h-diff-view-glass-landscape |
| evidence-chain | yes | yes | 4 | yes | yes | 0.97 |  |  |
| date-pinned-timeline | yes | yes | 4 | yes | yes | 0.97 |  |  |
| terminal-session | yes | yes | 3 | yes | yes | 0.97 |  |  |
| dot-field | yes | yes | 3 | yes | yes | 0.97 |  |  |
| particle-text | yes | yes | 4 | yes | yes | 0.97 |  |  |
| particle-logo | yes | yes | 3 | yes | yes | 0.97 |  |  |
| particle-cloud | yes | yes | 3 | yes | yes | 0.97 |  |  |
| grid-race | yes | yes | 3 | yes | yes | 0.97 |  |  |
| cell-grid | yes | yes | 6 | yes | yes | 0.97 |  |  |
| tokenizer | yes | yes | 3 | yes | yes | 0.97 |  |  |
| glass-bars-3d | yes | yes | 4 | yes | yes | 0.97 |  |  |
| coin-stack | yes | yes | 4 | yes | yes | 0.97 |  |  |
| rack-shelf | yes | yes | 4 | yes | yes | 0.97 |  |  |
| device-box | yes | yes | 3 | yes | yes | 0.97 |  |  |
| paper-stack | yes | yes | 4 | yes | yes | 0.97 |  |  |
| planet-family | yes | yes | 3 | yes | yes | 0.97 |  |  |
| strip-flip | yes | yes | 5 | yes | yes | 0.97 |  |  |
| picture-deck | yes | yes | 5 | yes | yes | 0.97 |  |  |
| picture-ring | yes | yes | 5 | yes | yes | 0.97 |  |  |
| picture-hall | yes | yes | 5 | yes | yes | 0.97 |  |  |
| bokeh-sweep | yes | yes | 4 | yes | yes | 0.97 |  |  |
| column-word | yes | yes | 4 | yes | yes | 0.97 |  |  |
| hardware-world | yes | yes | 4 | yes | yes | 0.97 |  |  |
| toon-world | yes | yes | 2 | yes | yes | 0.97 |  |  |
| body-world | yes | yes | 4 | yes | yes | 0.97 |  |  |
| exploded-view | yes | yes | 4 | yes | yes | 0.97 |  |  |
| layer-stack | yes | yes | 2 | yes | yes | 0.97 |  |  |
| scatter-plot | yes | yes | 6 | yes | yes | 0.97 |  |  |
| race-bars | yes | yes | 3 | yes | yes | 0.97 |  |  |
| small-multiples | yes | yes | 3 | yes | yes | 0.97 |  |  |
| date-carousel | yes | yes | 3 | yes | yes | 0.97 |  |  |
| month-grid | yes | yes | 3 | yes | yes | 0.97 |  |  |
| person-id | yes | yes | 3 | yes | yes | 0.97 |  |  |
| lineage-graph | yes | yes | 3 | yes | yes | 0.97 |  |  |
| equation | yes | yes | 3 | yes | yes | 0.97 |  |  |
| title-decompose | yes | yes | 3 | yes | yes | 0.97 |  |  |
| feynman-diagram | yes | yes | 3 | yes | yes | 0.97 |  |  |
| line-diagram | yes | yes | 3 | yes | yes | 0.97 |  |  |
| node-graph | yes | yes | 10 | yes | yes | 0.97 |  |  |
| sprout | yes | yes | **0** |  |  |  |  | allowlisted: covered by the story parity fixture sprout-ad-card-9x16 |
| illustration | yes | yes | 9 | yes | yes | 0.97 |  |  |
| hand-drawn | yes | yes | 1 | yes | **no** | 0.97 |  |  |
| drop-grid | yes | yes | 4 | yes | yes | 0.97 |  |  |
| live-counter | yes | yes | 3 | yes | yes | 0.97 |  |  |
| live-bars | yes | yes | 2 | yes | yes | 0.97 |  |  |
| ui-scene | yes | yes | 7 | yes | yes | 0.97 |  |  |
| item-list | yes | yes | 8 | yes | yes | 0.97 |  |  |
| audio-visualizer | yes | yes | 3 | yes | yes | 0.97 |  |  |
| page-scroll | yes | yes | 2 | yes | yes | 0.97 |  |  |
| cast-scene | yes | yes | 41 | yes | yes | 0.97 |  |  |
| character-cameo | yes | yes | 2 | yes | **no** | 0.97 |  |  |
| sprite-scene | yes | yes | **0** |  |  |  |  | allowlisted: owned by the character and sprite work |
| world | yes | yes | 12 | yes | yes | 0.97 |  |  |

## Transitions

| Id | Parity checks that draw it |
|---|---|
| cut | module:c-comic-burst-wide, module:c-comic-burst, module:c-comic-caption-wide and 257 more |
| fade | footage:c-emphasis-caption, footage:c-footage-callout-dark, footage:c-footage-callout and 155 more |
| push | footage:f-frame-chapters, footage:f-frame-figure, footage:f-frame-promo and 8 more |
| whip | footage:f-frame-chapters, footage:f-frame-figure, footage:f-frame-promo and 2 more |
| zoom | footage:f-frame-chapters, footage:f-frame-figure, footage:f-frame-promo and 4 more |
| iris | camera:footage-transitions-9x16 |
| morph | footage:f-frame-chapters, footage:f-frame-figure, footage:f-frame-promo and 3 more |
| pan | background:look-anime-cel, background:look-ascii-terminal, background:look-blueprint and 26 more |
| pull | story:flow-zoom-9x16, camera:footage-transitions-9x16, camera:evidence-world-16x9 |
| orbit | story:flow-orbit-9x16, camera:world-camera-9x16, camera:camera-grammar-9x16 |
| whip-pan | story:flow-camera-9x16, camera:world-camera-9x16, camera:kinetic-feel-9x16 and 1 more |
| rack-focus | story:behaviours-9x16 |
| glow-wipe | story:behaviours-9x16 |
| card-to-card | story:behaviours-9x16 |
| overview | story:flow-overview-9x16, camera:overview-world-9x16, camera:evidence-world-16x9 |
| dot-wipe | camera:kinetic-feel-9x16 |
| light-sweep | story:ui-parity-9x16, camera:cinematic-transitions-9x16 |
| push-blur | story:presenter-9x16, story:ui-parity-9x16, camera:cinematic-transitions-9x16 |
| light-leak | story:behaviours-9x16 |
| before-after | camera:before-after-9x16 |
| burn-away | story:vfx-transitions-9x16, story:vfx-arcade-9x16 |
| slash-wipe | story:vfx-transitions-9x16 |
| shatter | story:vfx-transitions-9x16, story:vfx-arcade-9x16 |
| crt-off | story:vfx-transitions-9x16 |
| glitch-wipe | story:vfx-transitions-9x16 |
| blinds | story:vfx-transitions-9x16 |
| diamond-wipe | story:vfx-transitions-9x16 |
| star-iris | story:vfx-transitions-9x16, story:vfx-arcade-9x16 |
| pixel-dissolve | story:vfx-transitions-9x16 |
| wipe | story:css-transitions-9x16 |
| clock-wipe | story:css-transitions-9x16 |
| card-flip | story:css-transitions-9x16 |
| panel-slide | module:c-comic-burst |

## Behaviours

| Id | Parity checks that draw it |
|---|---|
| wiggle | story:css-transitions-9x16 |
| jitter | story:behaviours-9x16 |
| orbit | story:css-transitions-9x16 |
| lissajous | story:behaviours-9x16 |
| drift | story:behaviours-9x16 |
| pendulum | story:css-transitions-9x16 |
| wobble | story:behaviours-9x16 |
| spin | story:css-transitions-9x16 |
| pulse | story:behaviours-9x16 |
| heartbeat | story:css-transitions-9x16 |
| breathe | story:behaviours-9x16 |
| squash | story:css-transitions-9x16 |
| flicker | story:css-transitions-9x16 |
| fade-pulse | story:behaviours-9x16 |

## Caption presets

| Id | Parity checks that draw it |
|---|---|
| word-highlight | module:b-cat-archive-card, module:b-cat-flow-compare, module:b-cat-function-chart and 155 more |
| karaoke-fill | caption:karaoke-fill |
| pop-word | caption:pop-word |
| seam-word | caption:seam-word |
| bounce | caption:bounce |
| typewriter | caption:typewriter |
| box-highlight | caption:box-highlight |
| underline-sweep | caption:underline-sweep |
| kinetic-stack | caption:kinetic-stack |
| minimal-line | caption:minimal-line |
| glow | caption:glow |
| outline-heavy | caption:outline-heavy |
| split-color | caption:split-color |
| lower-band | caption:lower-band |
| word-chip | caption:word-chip, story:ui-parity-9x16 |
| bubble | caption:bubble |
| quiet-accent | caption:quiet-accent, story:world-captions-9x16 |
| kinetic-hierarchy | caption:kinetic-hierarchy-surface, caption:kinetic-hierarchy, story:caption-plates-9x16 |
| soft-card | caption:soft-card |
| tag-chips | caption:tag-chips |
| serif-accent | caption:serif-accent |
| selection-box | caption:selection-box, story:presenter-9x16 |

## Caption positions

| Id | Parity checks that draw it |
|---|---|
| bottom | caption:word-highlight-bottom |
| lower-third | caption:kinetic-hierarchy-surface, caption:word-highlight-lower-third |
| middle | caption:bounce |
| low | caption:word-highlight-low, story:ui-parity-9x16 |
| top | module:characters-chibi-captions-top, caption:minimal-line |
| auto | footage:s-layout-captions-tall, caption:box-highlight, caption:bubble and 21 more |
| seam | footage:s-layout-captions-tall-seam |
| chest | footage:s-layout-captions-tall-chest |

## Backgrounds

| Id | Parity checks that draw it |
|---|---|
| flat | background:bg-flat, background:panel-fill-card-dark, story:presenter-9x16 |
| gradient | background:bg-gradient |
| grain-gradient | background:bg-grain-gradient |
| paper | background:bg-paper |
| geometric | background:bg-geometric |
| blobs | background:bg-blobs |
| dot-grid | background:bg-dot-grid, background:panel-fill-card-light, story:ui-parity-9x16 |
| mesh | background:bg-mesh, background:light-soft, background:light-spot and 11 more |
| stripes | background:bg-stripes |
| topographic | background:bg-topographic |
| halftone | module:c-comic-burst-wide, module:c-comic-burst, module:c-comic-caption-wide and 4 more |
| light-rays | background:bg-light-rays-sweep, background:bg-light-rays |
| icon-pattern | background:bg-icon-pattern-fade-light, background:bg-icon-pattern, background:layout-panel-fill and 1 more |
| icon-scatter | background:bg-icon-scatter |
| logo-pattern | background:bg-logo-pattern |
| motif | background:bg-motif-checker, background:bg-motif-chevron, background:bg-motif-circle and 5 more |
| texture | background:bg-texture-canvas, background:bg-texture-fibre, background:bg-texture-linen and 2 more |
| weather | background:bg-weather-aurora, background:bg-weather-blizzard, background:bg-weather-cherry-blossoms and 9 more |
| rings | background:bg-rings |
| bokeh | background:bg-bokeh, story:css-transitions-9x16, story:behaviours-9x16 |
| flow-field | background:bg-flow-field |
| aurora | background:bg-aurora |
| fog | background:bg-fog-ember, background:bg-fog |
| plasma | background:bg-plasma-silk, background:bg-plasma |
| cells | background:bg-cells-hex, background:bg-cells |
| caustics | background:bg-caustics |

## Background motifs

| Id | Parity checks that draw it |
|---|---|
| plus | background:bg-motif-plus |
| circle | background:bg-motif-circle |
| chevron | background:bg-motif-chevron |
| wave | background:bg-motif-wave |
| hatch | background:bg-motif-hatch |
| crosshatch | background:bg-motif-crosshatch |
| checker | background:bg-motif-checker |
| grid | background:bg-motif-grid |

## Background textures

| Id | Parity checks that draw it |
|---|---|
| noise | background:bg-texture-noise |
| fibre | background:bg-texture-fibre |
| canvas | background:bg-texture-canvas |
| linen | background:bg-texture-linen, background:panel-fill-card-light |

## Background weather

| Id | Parity checks that draw it |
|---|---|
| aurora | background:bg-weather-aurora |
| blizzard | background:bg-weather-blizzard |
| cherry-blossoms | background:bg-weather-cherry-blossoms |
| clouds | background:bg-weather-clouds |
| falling-leaves | background:bg-weather-falling-leaves |
| fireflies | background:bg-weather-fireflies |
| fog | background:bg-weather-fog |
| god-rays | background:bg-weather-god-rays |
| rain | background:bg-weather-rain |
| shooting-stars | background:bg-weather-shooting-stars |
| snow | background:bg-weather-snow |
| storm | background:bg-weather-storm |

## Backdrop plates

| Id | Parity checks that draw it |
|---|---|
| silk | background:plate-silk |
| smoke | background:plate-smoke |
| bokeh | background:plate-bokeh |
| veil | background:plate-glass-example, background:plate-veil, background:world-backdrops |
| facets | background:plate-facets |
| halftone | background:plate-halftone |
| grain | background:plate-grain |
| blooms | background:plate-blooms |
| light-leak | background:plate-light-leak |
| spotlight | background:plate-spotlight |
| studio | background:plate-studio |
| beams | background:plate-beams |
| prism | background:plate-prism |
| bands | background:plate-bands |
| panes | background:plate-panes |
| arcs | background:plate-arcs |
| ripples | background:plate-ripples |
| flow-lines | background:plate-flow-lines |
| pinstripe | background:plate-pinstripe |
| dot-field | background:plate-dot-field |
| linen | background:plate-linen |
| brush | background:plate-brush |
| wash | background:plate-wash |
| image | background:plate-image |
| video | background:plate-video |

## Panel treatments

| Id | Parity checks that draw it |
|---|---|
| solid | background:layout-panel-fill, background:panel-solid-dark, background:panel-solid-light |
| glass | background:panel-glass-dark, background:panel-glass-light |
| paper | background:panel-fill-card-light, background:panel-paper-dark, background:panel-paper-light |
| outline | background:panel-outline-dark, background:panel-outline-light |
| soft-shadow | background:panel-fill-card-dark, background:panel-soft-shadow-dark, background:panel-soft-shadow-light |
| rim-glass | background:plate-arcs, background:plate-bands, background:plate-beams and 24 more |

## Looks

| Id | Parity checks that draw it |
|---|---|
| blueprint | background:look-blueprint |
| hologram | background:look-hologram |
| thermal | background:look-thermal |
| neon-night | background:look-neon-night |
| paper-cutout | background:look-paper-cutout |
| watercolour | background:look-watercolour |
| anime-cel | background:look-anime-cel |
| ascii-terminal | background:look-ascii-terminal |
| clay-2d | background:look-clay-2d |
| isometric-layers | background:look-isometric-layers |
| pixel-arcade | background:look-pixel-arcade |
| risograph | background:look-risograph |
| one-bit | background:look-one-bit |
| pen-plotter | background:look-pen-plotter |
| lidar | background:look-lidar |
| stained-glass | background:look-stained-glass |
| silkscreen | background:look-silkscreen |

## Grade presets

| Id | Parity checks that draw it |
|---|---|
| clean | finish:grade-clean |
| warm-film | finish:grade-warm-film |
| teal-amber | finish:grade |
| cool-tech | finish:grade-cool-tech |
| neon-crush | finish:grade-neon-crush |
| bleach | finish:grade-bleach |
| ink-mono | finish:grade-ink-mono |

## Finish passes

| Id | Parity checks that draw it |
|---|---|
| stained-glass | background:look-stained-glass |
| silkscreen | background:look-silkscreen |
| bloom | finish:bloom |
| aberration | finish:aberration |
| zoom-blur | finish:zoom-blur |
| burn | finish:burn |
| light-leak | finish:light-leak |
| crt | finish:crt |
| halftone | finish:halftone |
| photocopy | finish:photocopy |
| grade | finish:grade-bleach, finish:grade-clean, finish:grade-cool-tech and 4 more |
| scratches | finish:scratches |
| dust | finish:dust |
| grain | finish:grade-bleach, finish:grade-clean, finish:grade-cool-tech and 6 more |

## Canvas VFX

| Id | Parity checks that draw it |
|---|---|
| hit-spark | story:vfx-impacts-9x16 |
| crit-hit | story:vfx-impacts-9x16 |
| impact-frame | story:vfx-batch2-9x16 |
| ground-slam | story:vfx-impacts-9x16 |
| small-explosion | story:vfx-batch2-9x16 |
| smoke-bomb | story:vfx-batch2-9x16 |
| firework-burst | story:vfx-impacts-9x16, story:vfx-arcade-9x16 |
| poof | story:vfx-impacts-9x16 |
| sunburst | story:vfx-batch2-9x16 |
| collect-burst | story:vfx-impacts-9x16 |
| combo-counter | story:vfx-hits-9x16, story:vfx-arcade-9x16 |
| crit-number | story:vfx-hits-9x16, story:vfx-arcade-9x16 |
| level-up | story:vfx-hits-9x16, story:vfx-arcade-9x16 |
| achievement | story:vfx-hits-9x16, story:vfx-arcade-9x16 |
| confetti | story:vfx-hits-9x16, story:vfx-arcade-9x16 |
| firework-rocket | story:vfx-hits-9x16 |
| electrified | story:vfx-masks-9x16 |
| glitch | story:vfx-batch2-9x16 |
| scanner | story:vfx-masks-9x16 |
| halo | story:vfx-masks-9x16 |
| hit-flash | story:vfx-masks-9x16 |
| confused | story:vfx-batch2-9x16 |
| sleep | story:vfx-batch2-9x16 |
| stunned | story:vfx-masks-9x16 |
| charmed | story:vfx-batch2-9x16 |
| rage | story:vfx-batch2-9x16 |
| haste | story:vfx-batch2-9x16 |
| slowed | story:vfx-batch2-9x16 |
| frozen | story:vfx-masks-9x16 |
| burning | story:vfx-batch2-9x16 |
| blunt-hit | story:vfx-batch1-9x16 |
| plasma-explosion | story:vfx-batch1-9x16 |
| implosion | story:vfx-batch1-9x16 |
| spark-arc | story:vfx-batch1-9x16 |
| zap-hit | story:vfx-batch1-9x16 |
| ball-lightning | story:vfx-batch1-9x16 |
| holy-pillar | story:vfx-batch1-9x16 |
| feather-burst | story:vfx-batch1-9x16 |
| heal-aoe | story:vfx-batch1-9x16 |
| mana-burst | story:vfx-batch1-9x16 |
| star-fall | story:vfx-batch1-9x16 |
| chest-open | story:vfx-batch1-9x16 |
| power-star | story:vfx-batch1-9x16 |
| key-glint | story:vfx-batch1-9x16 |
| gem-spin | story:vfx-batch1-9x16 |
| quake | story:vfx-batch1-9x16 |
| earth-spike | story:vfx-batch1-9x16 |
| spawn-portal | story:vfx-batch1-9x16 |
| coin-drop | story:vfx-batch1-9x16 |
| splash | story:vfx-batch1-9x16 |

## Lighting presets

| Id | Parity checks that draw it |
|---|---|
| studio | background:light-studio, story:ui-parity-9x16 |
| spot | background:light-spot |
| soft | background:light-soft |

## Fonts

| Id | Parity checks that draw it |
|---|---|
| Abril Fatface | background:fonts-bodoni-moda |
| Anton | module:a-cat-count-up, module:a-cat-cta, module:a-cat-equation-lockup and 819 more |
| Archivo Black | background:fonts-archivo-black |
| Bangers | module:c-comic-burst-wide, module:c-comic-burst, module:c-comic-caption-wide and 5 more |
| Bebas Neue | background:fonts-archivo-black |
| Big Shoulders Display | background:fonts-archivo-black |
| Bodoni Moda | module:c-frame-hairline, background:fonts-bodoni-moda |
| Bricolage Grotesque | camera:world-camera-9x16, camera:zoom-world-9x16, camera:zoom-cuts-9x16 and 4 more |
| Caveat Brush | background:fonts-saira-stencil-one |
| Comic Neue | module:c-comic-burst-wide, module:c-comic-burst, module:c-comic-caption-wide and 5 more |
| DM Sans | background:fonts-dm-sans |
| DM Serif Display | background:fonts-dm-sans |
| Fira Code | background:fonts-dm-sans |
| Fraunces | background:fonts-fraunces |
| IBM Plex Mono | module:c-frame-hairline, background:fonts-bodoni-moda |
| Instrument Serif | background:fonts-fraunces |
| Inter | module:c-frame-brackets, module:c-frame-hairline, module:c-frame-letterbox and 16 more |
| Inter Tight | background:fonts-montserrat |
| JetBrains Mono | module:a-cat-count-up, module:a-cat-cta, module:a-cat-equation-lockup and 840 more |
| Krona One | module:c-frame-brackets, module:c-frame-notched, background:fonts-krona-one |
| Lexend | background:fonts-fraunces |
| Manrope | background:fonts-manrope |
| Montserrat | background:fonts-montserrat |
| Oswald | module:g-compare-halves-landscape, module:g-compare-halves, module:g-compare-verdict and 5 more |
| Outfit | module:g-compare-halves-landscape, module:g-compare-halves, module:g-compare-verdict and 5 more |
| Playfair Display | background:fonts-manrope |
| Plus Jakarta Sans | background:plate-glass-example |
| Press Start 2P | background:fonts-bangers |
| Saira Stencil One | background:fonts-saira-stencil-one |
| Share Tech Mono | module:c-frame-brackets, module:c-frame-notched, background:fonts-krona-one and 1 more |
| Silkscreen | background:fonts-krona-one |
| Sora | background:fonts-manrope |
| Space Grotesk | module:a-cat-count-up, module:a-cat-cta, module:a-cat-equation-lockup and 815 more |
| Space Mono | background:fonts-montserrat |
| STIX Two Math | none named; the math role default, drawn by the equation-lockup fixtures (a-cat-equation-lockup is in the pull-request smoke) |
| STIX Two Text | none named; the math role default, drawn by the equation-lockup fixtures (a-cat-equation-lockup is in the pull-request smoke) |
| Syne | background:fonts-syne |
| Unbounded | background:fonts-syne |
| Young Serif | background:fonts-syne |
