# Renderer parity inventory

Everything the library offers, whether both renderers draw it, and the parity check that proves it. Generated: do not edit by hand.

```bash
node scripts/parity-inventory.mjs > docs/PARITY_INVENTORY.md
node scripts/parity-inventory.mjs --run <id> > docs/PARITY_INVENTORY.md   # with what that "Parity corpus" workflow run measured (needs gh)
```

A parity check renders the same story with HyperFrames and with Remotion and compares the frames (SSIM, 0.97 unless the check says otherwise). The suites: `module` is test/fixtures/parity/ (twelve CI shards on a pull request that touches the kit, and nightly), `footage` is test/fixtures/parity-footage/ and `caption` is test/fixtures/parity-captions/ (the same), `background` is test/fixtures/parity-backgrounds/, `finish` is test/fixtures/parity-finish/, `story` and `camera` are the lists in test/parity.test.js and test/parity_camera.test.js (nightly). `npm test` fails (test/module_coverage.test.js) when a module, a designed variant or an id in one of the families below has no check.

## Counts

- 173 modules: 173 in both renderers, 171 with a per-module fixture, 2 allowlisted, 166 with every fixture at 0.97, 122 drawn in portrait and landscape.
- 327 named variants on 101 modules: 0 with no fixture.
- 271 other capabilities in 16 families: 269 drawn by at least one parity check, 2 allowlisted, 0 by none.
- 869 parity checks in all; 9 below 0.97; 2 per-module fixtures on the Linux known-failures list; 0 pointing at a project that is not in the repo.

## Workflow run 46214558967

869 of 869 checks ran: 865 passed, 4 failed, 0 did not run.

| Failed or did not run | Threshold | Measured |
|---|---|---|
| module: h-commit-card-glass-landscape | 0.97 | 0.9682 **FAIL** |
| module: h-diff-view-glass-landscape | 0.97 | 0.9537 **FAIL** |
| footage: s-light-low-key | 0.87 | 0.7365 **FAIL** |
| footage: s-light-under | 0.94 | 0.8836 **FAIL** |

## Lowered thresholds

| Check | Threshold | Recorded reason | CI |
|---|---|---|---|
| module: b-media-window-video | 0.93 | hyperframes snapshot seeks <video> loosely (up to ~5 frames behind the requested time on this 2 s-GOP clip), while real HyperFrames renders land on the same source frame as Remotion (checked: both show testsrc frame 165 at 5.033 s). The remainder is Chrome upscaling the 320x180 clip differently in each renderer. | 0.9548 pass |
| module: d-clip-video | 0.87 | Every sample matches at PSNR 36-44 dB (frame, crop, push, settle and callouts). SSIM sits at 0.885-0.893 at every sample, not only during the moves: the 800x500 static BT.709 clip (evidence-static.mp4) is cropped to 9:16 about x 30%, so Chrome upscales about 3.8x and filters the <video> differently in each renderer, the same cause as d-evidence-clip and b-media-window-video with more upscaling. A moving testsrc would add seek lag (a different decoded frame per renderer), so the fixture uses the static clip. | 0.9774 pass |
| module: d-evidence-clip | 0.9 | The frame, cursor and source tag match (PSNR 35-46 dB at every sample, colours equal once the clip is tagged BT.709). The SSIM dip (min 0.919, during the 1.4x focus) is Chrome scaling the <video>, which fills most of the frame, differently in each renderer through the push and zoom; the same cause as b-media-window-video (0.93), with more scaled video on screen. The clip is a static BT.709 testsrc frame, so seek lag plays no part. | 0.9910 pass |
| footage: s-light-low-key | 0.87 | Open bug, not an accepted difference. The frame is almost all near-black and the stills look the same; measured on macOS 2026-11-29 with BT.709-tagged assets, SSIM 0.911 to 0.914 through the hold (PSNR 46.5 to 48.7 dB), 0.884 before the assets were tagged. Two causes found: Remotion draws every video frame two levels darker than HyperFrames, which reproduces the source colours exactly (unlit torso 34,52,80 against 36,54,82), and under the 90-96% dark wash that is the difference between levels 0, 1 and 2 on the red plane (R SSIM 0.80 to 0.85, G and B 0.94 to 0.96). On Linux the hold measured 0.726 before the assets were tagged. | 0.7365 **FAIL** |
| footage: s-light-under | 0.94 | Open bug, not an accepted difference. Measured on macOS 2026-11-29 with BT.709-tagged assets: 0.964 to 0.967 through the hold, 0.953 before the assets were tagged. The presenter's head matches to a level. The dark navy clothing does not: HyperFrames draws 23,36,42, which is this light's tone matrix applied to the source colour exactly; Remotion draws 12,31,40, eight levels of red below what the same matrix gives from Remotion's own unlit pixels (34,52,80). Not the colour tags, not the operating system and not Chrome's GL backend (swiftshader and angle measure the same). On Linux the hold measured 0.867 before the assets were tagged. | 0.8836 **FAIL** |
| camera: cinematic-transitions-9x16 | 0.94 | see the comment above this story in test/parity_camera.test.js | 0.9939 pass |
| camera: footage-transitions-9x16 | 0.95 | see the comment above this story in test/parity_camera.test.js | 0.9929 pass |
| camera: before-after-9x16 | 0.95 | see the comment above this story in test/parity_camera.test.js | 0.9955 pass |
| camera: evidence-world-16x9 | 0.9 | see the comment above this story in test/parity_camera.test.js | 0.9956 pass |

## Exemptions

| What | Kind | Reason |
|---|---|---|
| sprite-scene | no per-module fixture (FIXTURE_ALLOWLIST) | owned by the character and sprite work |
| sprout | no per-module fixture (FIXTURE_ALLOWLIST) | covered by the story parity fixture sprout-ad-card-9x16 |
| h-commit-card-glass-landscape.json | fails on Linux, not counted (parity-known-failures.json) | hold and exit 0.967 (threshold 0.97): the glass card |
| h-diff-view-glass-landscape.json | fails on Linux, not counted (parity-known-failures.json) | hold, events and exit 0.952 to 0.959 (threshold 0.97): the code rows sit about a pixel apart |

## Modules

"Variants without a fixture" lists the designed variants no per-module fixture draws. "CI" is the lowest SSIM over the module's fixtures in workflow run 46214558967 (per-module corpus only; a footage fixture reports pass or fail).

| Module | HyperFrames | Remotion | Fixtures | Portrait | Landscape | Lowest threshold | Variants without a fixture | Notes | CI |
|---|---|---|---|---|---|---|---|---|---|
| media-window | yes | yes | 2 | **no** | yes | **0.93** |  |  | 0.9548 |
| checklist | yes | yes | 7 | yes | yes | 0.97 |  |  | 0.9845 |
| step-rail | yes | yes | 5 | yes | yes | 0.97 |  |  | 0.9919 |
| callout | yes | yes | 7 | yes | yes | 0.97 |  |  | 0.9842 |
| audience-grid | yes | yes | 2 | **no** | yes | 0.97 |  |  | 0.9985 |
| trend-chart | yes | yes | 2 | yes | yes | 0.97 |  |  | 0.9979 |
| metric | yes | yes | 5 | yes | yes | 0.97 |  |  | 0.9890 |
| progress | yes | yes | 2 | yes | yes | 0.97 |  |  | 0.9914 |
| date-card | yes | yes | 2 | **no** | yes | 0.97 |  |  | 0.9989 |
| status-rack | yes | yes | 3 | **no** | yes | 0.97 |  |  | 0.9992 |
| code-snippet | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9970 |
| excerpt-window | yes | yes | 2 | yes | yes | 0.97 |  |  | 0.9926 |
| focus-flow | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9975 |
| growth-chart | yes | yes | 2 | yes | yes | 0.97 |  |  | 0.9988 |
| hook-title | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9910 |
| kinetic-words | yes | yes | 2 | yes | **no** | 0.97 |  |  | 0.9974 |
| count-up | yes | yes | 2 | yes | **no** | 0.97 |  |  | 0.9919 |
| equation-lockup | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9947 |
| cta | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9933 |
| function-chart | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9925 |
| gauge-compare | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9767 |
| flow-compare | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9949 |
| process-steps | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9992 |
| archive-card | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9882 |
| logo-row | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9976 |
| brand-lockup | yes | yes | 2 | yes | yes | 0.97 |  |  | 0.9926 |
| end-card | yes | yes | 2 | yes | **no** | 0.97 |  |  | 0.9884 |
| punch-in | yes | yes | 2 | yes | **no** | 0.97 |  |  | 0.9785 |
| zoom-through | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9956 |
| footage-callout | yes | yes | 2 | yes | **no** | 0.97 |  |  | 0.9946 |
| lower-third | yes | yes | 4 | yes | **no** | 0.97 |  |  | 0.9944 |
| emphasis-caption | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9938 |
| masthead | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9936 |
| dolly-zoom | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9946 |
| cinema-bars | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9938 |
| corner-notes | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9919 |
| edge-type | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9917 |
| bar-word | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9944 |
| product-demo | yes | yes | 1 | **no** | yes | 0.97 |  |  | 0.9967 |
| photo-scene | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9949 |
| evidence-clip | yes | yes | 1 | **no** | yes | **0.9** |  |  | 0.9910 |
| clip | yes | yes | 2 | yes | yes | **0.87** |  |  | 0.9774 |
| set-prop | yes | yes | 3 | yes | **no** | 0.97 |  |  | 0.9953 |
| split-screen | yes | yes | 2 | yes | yes | 0.97 |  |  | 0.9954 |
| landscape-card | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9980 |
| picture-in-picture | yes | yes | 2 | yes | yes | 0.97 |  |  | 0.9975 |
| media-compare | yes | yes | 2 | yes | yes | 0.97 |  |  | 0.9936 |
| media-stat | yes | yes | 2 | yes | **no** | 0.97 |  |  | 0.9943 |
| media-list | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9922 |
| media-grid | yes | yes | 2 | yes | yes | 0.97 |  |  | 0.9947 |
| before-after | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9926 |
| feed-frame | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9920 |
| pull-back | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9982 |
| backdrop-swap | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9943 |
| app-stage | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9934 |
| phone-stage | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9948 |
| growth-line | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9942 |
| glass-word | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9925 |
| orbit-cards | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9951 |
| proof-wall | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9931 |
| scrapbook | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9941 |
| doodle-outline | yes | yes | 2 | yes | **no** | 0.97 |  |  | 0.9990 |
| light-spot | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9916 |
| light-rim | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9943 |
| light-low-key | yes | yes | 1 | yes | **no** | **0.87** |  |  | 0.7365 **failing: s-light-low-key** |
| light-neon | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9962 |
| light-golden-hour | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9962 |
| light-silhouette | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9980 |
| light-under | yes | yes | 1 | yes | **no** | **0.94** |  |  | 0.8836 **failing: s-light-under** |
| light-flash | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9964 |
| concept-card | yes | yes | 11 | yes | yes | 0.97 |  |  | 0.9795 |
| icon-row | yes | yes | 11 | yes | yes | 0.97 |  |  | 0.9894 |
| section-card | yes | yes | 7 | yes | yes | 0.97 |  |  | 0.9961 |
| object-card | yes | yes | 7 | yes | yes | 0.97 |  |  | 0.9926 |
| stat-card | yes | yes | 8 | yes | yes | 0.97 |  |  | 0.9914 |
| quote-card | yes | yes | 7 | yes | yes | 0.97 |  |  | 0.9896 |
| excerpt | yes | yes | 6 | yes | yes | 0.97 |  |  | 0.9933 |
| compare | yes | yes | 11 | yes | yes | 0.97 |  |  | 0.9871 |
| timeline | yes | yes | 6 | yes | yes | 0.97 |  |  | 0.9943 |
| bar-chart | yes | yes | 6 | yes | yes | 0.97 |  |  | 0.9930 |
| stacked-bar | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9963 |
| pie-chart | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9978 |
| area-chart | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9984 |
| radar-chart | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9967 |
| sparkline | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9971 |
| progress-ring | yes | yes | 5 | yes | yes | 0.97 |  |  | 0.9961 |
| funnel-chart | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9973 |
| waterfall | yes | yes | 6 | yes | yes | 0.97 |  |  | 0.9951 |
| sankey | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9991 |
| heatmap | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9951 |
| leaderboard | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9962 |
| comparison-table | yes | yes | 8 | yes | yes | 0.97 |  |  | 0.9919 |
| odometer | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9952 |
| flip-clock | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9996 |
| ticker-tape | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9978 |
| slot-roll | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9987 |
| countdown | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9999 |
| percent-fill | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9977 |
| device-frame | yes | yes | 5 | yes | yes | 0.97 |  |  | 0.9952 |
| window-chrome | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9888 |
| polaroid | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9921 |
| sticker | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9983 |
| torn-paper | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9972 |
| tape-note | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9966 |
| badge | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9987 |
| ribbon | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9982 |
| speech-bubble | yes | yes | 5 | yes | yes | 0.97 |  |  | 0.9965 |
| tooltip | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9959 |
| callout-arrow | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9983 |
| motion-title | yes | yes | 31 | yes | yes | 0.97 |  |  | 0.9909 |
| icon-grid | yes | yes | 11 | yes | yes | 0.97 |  |  | 0.9957 |
| map-highlight | yes | yes | 13 | yes | yes | 0.97 |  |  | 0.9955 |
| unit-grid | yes | yes | 5 | yes | yes | 0.97 |  |  | 0.9951 |
| number-line | yes | yes | 5 | yes | yes | 0.97 |  |  | 0.9942 |
| social-post | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9889 |
| social-stack | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9913 |
| social-sort | yes | yes | 2 | yes | yes | 0.97 |  |  | 0.9894 |
| social-wall | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9879 |
| logo-sting | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9960 |
| subscribe-cta | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9968 |
| channel-watermark | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9999 |
| repo-pr-card | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9791 |
| commit-card | yes | yes | 3 | yes | yes | 0.97 |  | known to fail on Linux: h-commit-card-glass-landscape | 0.9682 **failing: h-commit-card-glass-landscape** |
| diff-view | yes | yes | 3 | yes | yes | 0.97 |  | known to fail on Linux: h-diff-view-glass-landscape | 0.9537 **failing: h-diff-view-glass-landscape** |
| evidence-chain | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9806 |
| date-pinned-timeline | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9881 |
| terminal-session | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9997 |
| dot-field | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9980 |
| particle-text | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9980 |
| particle-logo | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9978 |
| particle-cloud | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9952 |
| grid-race | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9901 |
| cell-grid | yes | yes | 6 | yes | yes | 0.97 |  |  | 0.9947 |
| tokenizer | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9955 |
| glass-bars-3d | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9962 |
| coin-stack | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9990 |
| rack-shelf | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9968 |
| device-box | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9966 |
| paper-stack | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9956 |
| planet-family | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9957 |
| strip-flip | yes | yes | 5 | yes | yes | 0.97 |  |  | 0.9977 |
| picture-deck | yes | yes | 5 | yes | yes | 0.97 |  |  | 0.9999 |
| picture-ring | yes | yes | 5 | yes | yes | 0.97 |  |  | 0.9956 |
| picture-hall | yes | yes | 5 | yes | yes | 0.97 |  |  | 0.9974 |
| bokeh-sweep | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9900 |
| column-word | yes | yes | 4 | yes | yes | 0.97 |  |  | 1.0000 |
| exploded-view | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9953 |
| layer-stack | yes | yes | 2 | yes | yes | 0.97 |  |  | 0.9958 |
| scatter-plot | yes | yes | 6 | yes | yes | 0.97 |  |  | 0.9959 |
| race-bars | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9954 |
| small-multiples | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9988 |
| date-carousel | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9899 |
| month-grid | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9926 |
| person-id | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9987 |
| lineage-graph | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9979 |
| equation | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9991 |
| title-decompose | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9866 |
| feynman-diagram | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9992 |
| line-diagram | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9958 |
| node-graph | yes | yes | 10 | yes | yes | 0.97 |  |  | 0.9924 |
| sprout | yes | yes | **0** |  |  |  |  | allowlisted: covered by the story parity fixture sprout-ad-card-9x16 | not run |
| illustration | yes | yes | 9 | yes | yes | 0.97 |  |  | 0.9858 |
| hand-drawn | yes | yes | 1 | yes | **no** | 0.97 |  |  | 0.9995 |
| drop-grid | yes | yes | 4 | yes | yes | 0.97 |  |  | 0.9896 |
| live-counter | yes | yes | 3 | yes | yes | 0.97 |  |  | 0.9956 |
| live-bars | yes | yes | 2 | yes | yes | 0.97 |  |  | 0.9982 |
| ui-scene | yes | yes | 2 | yes | yes | 0.97 |  |  | 0.9963 |
| item-list | yes | yes | 8 | yes | yes | 0.97 |  |  | 0.9864 |
| audio-visualizer | yes | yes | 3 | yes | yes | 0.97 |  |  | 1.0000 |
| cast-scene | yes | yes | 34 | yes | yes | 0.97 |  |  | 0.9969 |
| character-cameo | yes | yes | 2 | yes | **no** | 0.97 |  |  | 0.9963 |
| sprite-scene | yes | yes | **0** |  |  |  |  | allowlisted: owned by the character and sprite work | not run |
| world | yes | yes | 11 | yes | yes | 0.97 |  |  | 0.9846 |

## Transitions

| Id | Parity checks that draw it |
|---|---|
| cut | footage:c-bar-word, footage:c-cinema-bars, footage:c-corner-notes and 233 more |
| fade | footage:c-emphasis-caption, footage:c-footage-callout-dark, footage:c-footage-callout and 146 more |
| push | footage:f-frame-chapters, footage:f-frame-figure, footage:f-frame-promo and 7 more |
| whip | footage:f-frame-chapters, footage:f-frame-figure, footage:f-frame-promo and 2 more |
| zoom | footage:f-frame-chapters, footage:f-frame-figure, footage:f-frame-promo and 4 more |
| iris | camera:footage-transitions-9x16 |
| morph | footage:f-frame-chapters, footage:f-frame-figure, footage:f-frame-promo and 3 more |
| pan | background:look-anime-cel, background:look-ascii-terminal, background:look-blueprint and 25 more |
| pull | story:flow-zoom-9x16, camera:footage-transitions-9x16, camera:evidence-world-16x9 |
| orbit | story:flow-orbit-9x16, camera:world-camera-9x16 |
| whip-pan | story:flow-camera-9x16, camera:world-camera-9x16, camera:kinetic-feel-9x16 |
| rack-focus | story:behaviours-9x16 |
| glow-wipe | story:behaviours-9x16 |
| card-to-card | story:behaviours-9x16 |
| overview | story:flow-overview-9x16, camera:overview-world-9x16, camera:evidence-world-16x9 |
| dot-wipe | camera:kinetic-feel-9x16 |
| light-sweep | story:ui-parity-9x16, camera:cinematic-transitions-9x16 |
| push-blur | story:ui-parity-9x16, camera:cinematic-transitions-9x16 |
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
| word-highlight | module:b-cat-archive-card, module:b-cat-flow-compare, module:b-cat-function-chart and 145 more |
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

## Caption positions

| Id | Parity checks that draw it |
|---|---|
| bottom | caption:word-highlight-bottom |
| lower-third | caption:kinetic-hierarchy-surface, caption:word-highlight-lower-third |
| middle | caption:bounce |
| low | caption:word-highlight-low, story:ui-parity-9x16 |
| top | caption:minimal-line |
| auto | footage:s-layout-captions-tall, caption:box-highlight, caption:bubble and 19 more |
| seam | footage:s-layout-captions-tall-seam |
| chest | footage:s-layout-captions-tall-chest |

## Backgrounds

| Id | Parity checks that draw it |
|---|---|
| flat | background:bg-flat, background:panel-fill-card-dark |
| gradient | background:bg-gradient |
| grain-gradient | background:bg-grain-gradient |
| paper | background:bg-paper |
| geometric | background:bg-geometric |
| blobs | background:bg-blobs |
| dot-grid | background:bg-dot-grid, background:panel-fill-card-light, story:ui-parity-9x16 |
| mesh | background:bg-mesh, background:light-soft, background:light-spot and 11 more |
| stripes | background:bg-stripes |
| topographic | background:bg-topographic |
| halftone | background:bg-halftone |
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
| crt | finish:crt |
| halftone | finish:halftone |
| grade | finish:grade-bleach, finish:grade-clean, finish:grade-cool-tech and 4 more |
| grain | finish:grade-bleach, finish:grade-clean, finish:grade-cool-tech and 5 more |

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
| Anton | module:a-cat-count-up, module:a-cat-cta, module:a-cat-equation-lockup and 782 more |
| Archivo Black | background:fonts-archivo-black |
| Bebas Neue | background:fonts-archivo-black |
| Big Shoulders Display | background:fonts-archivo-black |
| Bricolage Grotesque | camera:world-camera-9x16, camera:zoom-world-9x16, camera:zoom-cuts-9x16 and 3 more |
| DM Sans | background:fonts-dm-sans |
| DM Serif Display | background:fonts-dm-sans |
| Fira Code | background:fonts-dm-sans |
| Fraunces | background:fonts-fraunces |
| Instrument Serif | background:fonts-fraunces |
| Inter | module:characters-rig-rubber-hose-world, module:characters-rig-stick-classic-void, camera:world-camera-9x16 and 6 more |
| Inter Tight | background:fonts-montserrat |
| JetBrains Mono | module:a-cat-count-up, module:a-cat-cta, module:a-cat-equation-lockup and 797 more |
| Lexend | background:fonts-fraunces |
| Manrope | background:fonts-manrope |
| Montserrat | background:fonts-montserrat |
| Oswald | module:g-compare-halves-landscape, module:g-compare-halves, module:g-compare-verdict and 5 more |
| Outfit | module:g-compare-halves-landscape, module:g-compare-halves, module:g-compare-verdict and 5 more |
| Playfair Display | background:fonts-manrope |
| Plus Jakarta Sans | background:plate-glass-example |
| Sora | background:fonts-manrope |
| Space Grotesk | module:a-cat-count-up, module:a-cat-cta, module:a-cat-equation-lockup and 779 more |
| Space Mono | background:fonts-montserrat |
| STIX Two Math | none named; the math role default, drawn by the equation-lockup fixtures (a-cat-equation-lockup is in the pull-request smoke) |
| STIX Two Text | none named; the math role default, drawn by the equation-lockup fixtures (a-cat-equation-lockup is in the pull-request smoke) |
| Syne | background:fonts-syne |
| Unbounded | background:fonts-syne |
| Young Serif | background:fonts-syne |
