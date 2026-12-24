# RFC: Learned styles: measure a set, close the gap, keep the kit

Status: draft, open for review
Date: 2026-12-07
Builds on: [VIDEO_QUALITY_RFC.md](VIDEO_QUALITY_RFC.md) (cadence profiles,
styles from references, gates against profiles),
[ANIMATION_MEASUREMENT.md](ANIMATION_MEASUREMENT.md) (`review-motion`),
[FORMATS_CATALOGUE_RFC.md](FORMATS_CATALOGUE_RFC.md) and the format cards
(`launchclip format`), [SCENE_LOOKS_RFC.md](SCENE_LOOKS_RFC.md),
[WEBGL_SCENES_RFC.md](WEBGL_SCENES_RFC.md),
[IMMERSIVE_SOUND_RFC.md](IMMERSIVE_SOUND_RFC.md),
[FLUID_MOTION_RFC.md](FLUID_MOTION_RFC.md)

## 1. Summary

### 1.1 The goal

LaunchClip is a swiss army knife for any style. Its job is to recreate a
style authentically, including one nobody has programmed yet, not to fit
every video into the elements already built. Concretely:

1. **From a link, another video in that style.** Given a link to a video that
   did well, make a new one in the same style that can do as well, for any
   format: faceless animation, faceless explainers, talking heads with a
   generated presenter (UGC), guided talking heads where the person films the
   real scenes through the studio, and every other format.
2. **From a niche, what to make.** Research a niche, find the formats that
   are working in it, recommend what to make, or make it from the brand's
   context.
3. **New formats as they surface.** Notice a format that is new, and capture
   accurately what makes it work, so it can be replicated.
4. **From a creator, their style.** Analyse 10–20 of one creator's videos
   frame by frame (script, sound design, visuals, voice, pacing) and keep
   what makes them work.

**The bar is a one-shot.** Once the engine is in place, the first video a
person sees should already be close to finished and good enough to post: the
gap rounds run inside the make, so the person sees the closed result, not
round one.

**What is built in, and what keys add.** The method needs no key: learning a
style, the script formula, replicating structure and pacing, the look,
motion and acting, rendering, and sound design from a large free sound
library (§10.5). Keys only enhance: a generated presenter for UGC, generated
music, generated footage, a premium voice or extra sound generations. (The
words themselves still need a model: the person's own agent on the skill
path, a metered model on the make path, as today.)

All four rest on the same engine: measure a set, keep the result as a kit,
build what the kit needs, and close the gap in measured rounds. This RFC
designs that engine; §2.1 shows how each goal uses it.

### 1.2 The engine

LaunchClip can study a video that did well and remake its structure. It
cannot yet learn a *style*: the script formula, look, motion, acting and sound
that a whole set of videos shares, measured closely enough to rebuild it and
to tell when the rebuild is there.

A public tutorial showed what that takes, with an MIT-licensed skill as its
record. An agent was given 20 shorts of one style (about 18 minutes, over
32,000 frames), measured every frame with tools it wrote, turned the counts
into a rule book, built an original short, and closed the gap to the
references in rounds: one measuring owner per area (colour, outlines, light,
textures, characters, depth, motion, sound), one building owner per set of
files, side-by-side sheets and scores until the numbers matched. Everything it
learned was saved as one reusable kit. Its lesson: *you can't recreate an
opinion; you can recreate a number.* Two of its own early beliefs (the
characters' heads were "too round"; the camera was "still 80% of the time")
turned out to be wrong once measured, and the second came from a measuring
tool that could not see slow push-ins.

None of that is specific to animation. The same loop learns a talking-head
edit, a product promo, a data explainer or a cartoon; only the measures that
matter change. This RFC makes it LaunchClip's way to learn any style:

1. **Learn from a set.** `launchclip style learn <folder>` measures 5–20
   references of one style and writes rules with counts ("14 of 20 pivot into
   the explanation here") and ranges per area.
2. **Measure everything that makes the style:** script, look, motion, acting
   and sound, with methods that survive blur, encoding and captions (§4).
3. **Check the measures.** Every measure runs on calibration clips with known
   answers before its numbers are trusted (§5).
4. **Keep the kit:** formula, ranges, a starting template (grade, camera,
   acting and sound settings) and every fix and corrected belief (§6).
5. **Close the gap in rounds** with one owner per area, measured fixes and a
   stop rule (§8), judged by gates that read the kit's ranges (§9).
6. **Build what the kit asks for, even when nothing is programmed for it.**
   Where no module draws a style's parts, the style gets its own build,
   written for it and measured against its references, and kept with the kit
   (§10.0). Parts that several kits need are promoted into the catalogue.

## 2. What exists, and what is missing

| Piece | Exists | Missing |
|---|---|---|
| Measure a set of references | `profile measure <folder>`: pacing, motion, coverage, face time as p10/p50/p90 (`src/cadence_measures.js`) | Look, acting and sound measures; coverage is sampled at 1 fps; motion measures cannot see slow moves (§5.1) |
| A style from references | `style create --from-reference`: palette, captions, sound, drawing traits (`src/style_reference.js`, `src/drawing_traits.js`, 10 frames a reference), nearest built-in drawing style (`src/drawing_match.js`) | A new look learned when nothing matches; the script formula from a set; correct decoding and masks (§4.0) |
| Script structure | Breakdowns (`BREAKDOWN.json` beats, hook kinds, measured pace), format cards from one breakdown, verified facts per beat | Rules with counts across a set; hook and sentence lengths; pause budget; modes and moves |
| Compare a render with a style | `style compare` (distance per drawing trait), `style check` (palette, captions, layout, cadence band), `reference compare` | Per-area gaps with numbers, sheets and an owner per gap |
| Review against a reference | `review-motion`: shots beside reference excerpts, six questions, a measured limb weight | Measured answers to most of the questions; rounds that carry the gap forward |
| Before building | Research, the prototype step (`finish --prototype`), `stills` | Novelty against the set's topics; how the reference was built |
| Checks on the render | Stillness, single-frame jump ceiling, loudness, one voice-to-music margin estimate | Black, white, frozen and pop frames with planned-event exemptions; voice-over-bed margin per section |
| Keep what was learned | Format cards, style packs, the look precedence | One kit holding formula, ranges, template and fixes |
| Build an unbuilt style | Catalogue modules; bespoke TSX modules on the Remotion skill path for flagship work | A build written for the style, kept in its kit, held to its references, in both renderers (§10.0) |

### 2.1 How each goal uses the engine

| Goal | Exists today | This RFC adds |
|---|---|---|
| 1. From a link | `reference add <link>` breaks down one video; format cards build on its beats | `style learn --from <link>`: the link's creator becomes the set (their 10–20 best, with rights stated), the kit is learned, and the new video is built and closed against it. The format decides the route: drawn or 3D animation and explainers by code (§10.0, §10.4); a generated presenter for UGC ([GENERATED_PRESENTER_RFC.md](GENERATED_PRESENTER_RFC.md)); a guided talking head through the shoot plan and the studio's filming pages (`launchclip shoot`), edited to the kit's cut rhythm, captions, grade and sound |
| 2. From a niche | `reference watch <niche>` follows creators and keeps winners; `score library discover` finds a niche's creators (paid search); format cards ranked by proof; viral-format skeletons ([VIRAL_FORMATS_RFC.md](VIRAL_FORMATS_RFC.md)) | `style discover <niche>`: the niche's winners grouped by style (their measures cluster), one kit per cluster, each ranked by how far its videos outperform their channels; a recommendation per brand from its context, or a video made from the top kit |
| 3. New formats | `reference watch` flags outliers | A new outlier whose measures fall outside every known kit's ranges is flagged as a new format and gets a draft kit from it and its nearest look-alikes; the kit library grows by itself |
| 4. From a creator | `reference watch --accounts` collects a creator's posts | `style learn` on the creator's 10–20 videos, every layer of §4 |

## 3. Goals and non-goals

Goals:

- Any style a person can point at with a folder of videos can be learned,
  rebuilt with original content, and checked with numbers.
- The make path and the skill path use the same kit, measures and gap report.
- A learned style is reusable from a one-line prompt, like a format card.
- Every number a gate trusts comes from a measure that passed calibration.
- Both renderers draw whatever a kit needs within parity, as everything else.
- A person's styles are theirs: learned and built on their machine, kept in
  their own folder and used there, with no need to share them. Sharing one
  with the community is a separate, deliberate step (§6.1).

Non-goals:

- Copying. A kit never holds a reference's frames, audio, words, characters
  or shots; only measurements, counts and structure (VIDEO_QUALITY_RFC §5.4).
- Pigeonholing. A style is never forced into the nearest built-in module.
  When the set is built a way no module supports, the kit records what is
  missing and the style gets its own build (§10.0); a stand-in from the
  catalogue is allowed only as a labelled draft while that build is made.
- Downloading. References come from the person, or from `reference watch`
  with their consent and rights stated, as today. Nothing a kit builds with is
  downloaded: models, textures and sounds are drawn or synthesised in code.

## 4. Learning from a set

```bash
launchclip style learn <folder> --id <name> --rights own|licensed|public-statistics [--transcripts <dir>]
```

`<folder>` holds 5–20 videos of one style. Fewer than 5 gives a draft kit
marked `thin`; the tutorial needed 20 to tell a rule from a habit.

### 4.0 Reading frames correctly

Every look measure goes through one shared reader. Three things are wrong or
missing in LaunchClip's readers today and are fixed first:

- **Decode.** Frames are decoded with the Rec.709 matrix and range stated
  (`in_color_matrix=bt709:in_range=tv:out_range=pc`,
  `flags=accurate_rnd+full_chroma_int`). The default conversion used by
  `sampleFrames` and `sampleDrawingFrames` is one level off; `src/grade.js`
  already passes bt709 and is the model. Luma is Rec.709 Y' on encoded values.
- **Every frame where it matters.** Motion and acting are read at the full
  frame rate. Look measures read every 15th frame (2 a second at 30 fps)
  instead of 10 frames a reference, and every frame of short spans when a
  measure needs it. Our own renders are measured at render size, never from
  upscaled previews (they add about 2 px of blur).
- **Masks before statistics.**
  - *Caption band*: detected (`detectCaptions`), removed with 5 rows extra
    for local-contrast measures. `drawing_traits` does not mask captions
    today, so text counts as line work.
  - *Ink mask*: a black top-hat (7×7 grey closing minus Y' above 0.12) where
    Y' is under 0.30, dilated 1 px. Colour statistics are taken on non-ink
    pixels; "non-ink p5" is the measure that says whether a style has true
    blacks.
  - *Figure mask*: drawn figures separated from the world (pale blobs inside
    a dark outline, confirmed by a vision check), so outline, value and
    shading are measured for each separately.
- **Light classes.** Frames are clustered into classes (day, golden, night,
  interior, excluded for graphics, documents and flashes): proposed
  automatically, confirmed by the person on a timeline strip. Look ranges are
  kept per class; a style that goes warm for the setup and blue for the
  explanation is two classes, not one muddy average.
- **Rule or habit.** Every measure stores its range *and* whether its
  direction holds across the set ("darks lean warm in 13 of 13 day videos")
  alongside its p10–p90, for look measures as for script counts.

### 4.1 Script layer

- Words come from each reference's original-language audio. A dubbed track
  is detected by language and refused (the tutorial's first download was a
  dub).
- Each transcript is split into beats with the breakdown's roles. Per role
  the kit keeps how many references have it and where it falls (p10/p50/p90
  of its start as a share of the runtime).
- Lengths and pace as ranges: hook words, sentence words (the reference
  set's median was 13.5), words per second, total pause over 0.25 s, the
  longest pause, the first word's time.
- Mode and ending, with counts: story about a named everyman, second person
  ("Imagine you're…"), or presenter; ends on the last word, or with a call to
  action.
- Moves, kept as functions with counts, never as quotes: a short pivot into
  the explanation (14 of 20), a mystery question (about 1 a video), an
  exaggeration joke (1–2 a video), a deadpan doubled line before the turn, a
  single everyday analogy at the explanation, a callback ending. Whether a
  pivot phrase itself may be stored is open question 1.
- Picture rules the set obeys, with counts where they can be measured: every
  sentence illustrated literally; no line that only describes what is on
  screen (checked by `script check` and the critic against the storyboard).
- Topic fit: what the set's topics have in common (for the tutorial's set, a
  true story with a visible physical cause and effect that one everyday
  analogy explains), so the topic step can apply it.
- Each reference's topic as one plain line, for the novelty check (§7).

The result is a format card with counts: `card.json` gains `beats[].share`,
`moves[]`, `pace` ranges and `mode` and `ending` counts. A shipped starter
skeleton, *true absurd story* (paradox hook, setting, escalation, snap,
deadpan double, pivot with one analogy, consequence, callback), is written
from the general pattern, not from any reference.

### 4.2 Look layer

Per shot, then as ranges per light class (§4.0).

| Area | Measures (method) |
|---|---|
| Colour | Non-ink Y' p1/5/25/50/75/95/99, mean and spread; p99.9 (peak white; a bloom only shows if highlights reach it); saturation p50/p90 over V above 0.15; Hasler–Süsstrunk colourfulness; local contrast (std of Y' minus its 9×9 mean); black point and white point (mean RGB of the darkest and brightest 0.5%); lit chroma C* p50/p90 over L* 40–85; tints and hue shares per zone (shadows, mids, highlights), so a missing hue family shows; per-hue lit colour (the brightest 30% of saturated pixels in each 30° hue bin); radial vignette profile (10 bins, corner over centre); ink fraction |
| Light | Same-surface lit and shade pairs per material: an Otsu split of log luminance inside flat regions, averaged in linear light, ratios per channel. A ratio above 1 in any channel means a painted shadow colour, not a darker one. Key direction class per shot (front, side, back) from cast shadows. Pale figure regions as a probe of each beat's light colour. Light by beat: each beat's class, mean luma and light colour as a timeline the planner can follow |
| Shadows and contact | Penumbra width from a logistic edge fit (10–90% = 4.394σ), with very soft shadows routed to Depth when they sit in blurred areas; contact darkening at object bases (ink plus a blob, or occlusion); figure ground-shadow class per light (blob, blob with a tail away from the sun, long shadow) |
| Outlines | Width as equivalent width: dip area over (background minus ink), from perpendicular scans; it does not change with blur, so it survives depth of field and encoding (FWHM is kept only as softness). Crispness against each video's own caption edges. Colour from the darkest line core only (4:2:0 subsampling tints thin lines). Presence and width by edge type: depth jump, silhouette, convex crease, contact, wall-floor join, horizon. Width against distance. Figures and world separately. One pinned definition of line share (a whole-frame strong-edge share and a per-type rate are both kept, named) |
| Drawn figures | Height in heads; limb width against head width; head contour (height over width, crown and jaw exponents, taper, asymmetry, tilt), split by view (front, three-quarter, side), with bad fits dropped; outline width as a share of head width, thick-to-thin ratio around one contour and the angle of the thickest side against the light; inner-line width against the outline; face layout against head width (eye spacing, brow and mouth heights, features shifted toward the facing side); blush and eye highlights present or not; face value and its gradient (a plane fit of linear luminance); shading shape (a soft crescent, its depth and falloff radius, or a hard edge); torso silhouette and gradient; rim on the lit or the shadow side |
| Depth | Share of the runtime with a blurred background; blur by shot size (edge-spread fit, validated on synthetic edges); whether blur changes inside a shot or only at cuts and with moves; fog or haze against distance and its colour per class; sky gradient stops by elevation and the lowest chroma along them (a grey middle band shows); glows (core, radius at 50% and 10%) |
| Textures | Fine-detail energy in flat regions; autocorrelation length (broad painted variation against fine noise); painted-line width and contrast as a ratio to the ink (the tutorial's set: 0.7–0.9× the width at half the contrast); texel magnification from painted-edge ramps; value floor per surface; variation from board to board within one material |
| Composition | Shot-size mix (close, medium, full, wide, extreme wide, inserts); head-top height by shot size; horizon height; subject share of the frame; foreground framing share and its blur; camera height against figure height |

`style learn` also fits each light class's grade (a monotone curve through 7
knots, saturation by zone, capped and regularised tints, vignette) and writes
it as `template/grade-<class>.cube`, which `story.grade` already applies.
Fits are capped and terms fitted on small samples are dropped (an uncapped
fit of the tutorial's sunset class produced a magenta shadow tint).

### 4.3 Motion layer

Read at the full frame rate.

- Camera tracking: a sub-pixel similarity fit (translation, zoom and roll)
  over a 3×3 grid of tiles at 360×640, smoothed over about a frame, so moves
  under 1 px a frame are seen. Today's tracking (integer phase-correlation
  peaks, a shift counted only from 2 grid pixels, about 30 px at 1080; zoom
  detected from about 0.4% a frame) cannot see them (§5.1).
- Share of frames with the camera moving, held, or drifting, and the drift's
  residual float (hand-held wobble), so a kit can say "no float".
- Moves classified (glide, push-in, pull-out, crane, whip, roll, snap zoom,
  shake) with counts per 10 s and their shapes: duration, peak speed, attack
  and release, symmetry, size in px and in zoom.
- Push-in rate during holds (% of frame size a frame) and on punch words.
- What a big reframe becomes: a cut, or a move; the threshold where the set
  switches.
- Hard cuts per minute and what replaces them (camera travel, following an
  object, a fly-through, a whip, a short dissolve, a flash), with counts.
- Impact shakes: length, sign flips, decay, roll, and whether a push stops at
  the hit.
- Whole-frame blur pulses at transitions.
- Move timing against word onsets.

### 4.4 Acting layer

For styles with characters. Most can be read from the figure mask at the full
frame rate; some need a vision check.

- Frame stepping (on ones or twos), squash and stretch, smears, line boil.
- Holds: whether figures idle (breath, sway) or freeze; extras still except
  on cues.
- Blinks: interval range, length and shape (half, shut, shut, half), and
  whether a blink covers every expression change.
- Reaction lead: how many frames an expression or action change lands before
  its word.
- Anticipation and contact: wind-up length, hold at the top, strike length,
  overshoot or none.
- Walks: frames per step, bob, lean at contact and passing, planted feet.
- Turns: frames to turn, how the face moves round the head.
- Mouths: shapes per frame and lead against the voice.

### 4.5 Sound layer

The tutorial's set was mastered loud and dense: about −14 LUFS, a loudness
range of about 2.4 LU, the bed only 5–10 dB under the voice. Per reference,
then as ranges:

- Integrated loudness, loudness range, true peak, momentary and short-term
  series.
- Voice-over-bed margin per section: integrated margin, and the median and
  p10 of the 400 ms momentary margin over windows centred on words. It needs
  stems, so for references it is estimated by separating speech (a local
  model, if present) and marked `estimated`.
- Music: present or not per section; dropouts (a section-long silence under
  a joke or the turn) with counts; whether its tempo follows on-screen action
  (footsteps, a swing, a sway) or is free.
- Effects per minute, by kind (impacts, whooshes on camera moves, ambience
  beds per place); silences with their spans.

### 4.6 Construction

From the frames, the set is classed by how it is built: footage, footage with
graphics, flat 2D, drawn figures on 2D sets, a 3D world, drawn figures lit in
a 3D world, UI or screen capture, or mixed. The kit records the class and the
LaunchClip route that builds it (renderer, modules, cast style), or the parts
no module draws, which become the kit's own build (§10.0). The tutorial found
its route only after guessing how the references were made; this makes the
guess a measured step.

### 4.7 Contradictions

Two areas sometimes measure the same thing differently (the tutorial's depth
report put camera rolls in 2% of frames while its motion report counted 3.2
rolls in 10 s). `style learn` compares overlapping measures and lists
disagreements for the person before the kit is saved, rather than letting the
later number win.

## 5. Checking the measures

### 5.1 Known blind spots

The tutorial's own tool reported the camera "almost still in 80% of frames";
it was moving in 65% of them. LaunchClip's measures have the same kind of
blind spots, found by this RFC's audit and fixed in phase 1:

| Measure | Constant today | What it misses |
|---|---|---|
| Stillness (`STILLNESS` in `src/render_motion_analysis.js`) | 0.4 grey levels on a 72×128 grid | Slow push-ins and drifts on soft painted scenes |
| Camera shift (`STILLNESS.shiftPixels`, integer phase correlation) | 2 grid px, about 30 px at 1080 | Every drift under 1 px a frame |
| Zoom (`ZOOM_DETECT.minScale`) | 0.025 over 0.2 s, about 0.4% a frame | Push-ins of 0.15–0.35% a frame |
| Flash (`classifyTransitions`, `flash.minSpan`) | 0.15 s | A 4-frame flash (0.133 s) |
| Drawing traits (`measureDrawing`) | 10 frames, default decode, captions not masked | Colour by a level; text read as line work |

### 5.2 Calibration clips

Every measure ships with clips that have a known answer, rendered by
LaunchClip itself (no downloads), in both renderers, encoded to yuv420p like
real uploads:

| Clip | Known answer |
|---|---|
| Push-ins of 0.15%, 0.25% and 0.35% a frame on a soft painted scene | Moving every frame; rate within 20% |
| A 23-frame symmetric glide, and one with its peak early | Length 23 ± 2 frames; shape told apart |
| A 7-frame shake flipping every frame | One impact; 7 ± 1 frames |
| A 6-frame dissolve and a 4-frame white flash | Neither a hard cut; classed correctly |
| Known RGB patches | Every channel within 1 level after decode |
| 3 px and 5 px ink lines, sharp and under 4 px of blur | Equivalent width within 0.5 px in both |
| Blurred and sharp backgrounds by shot size | Blur share and radius within 15% |
| A figure 3.5 heads tall with known head contour, taper and face layout | Each within its tolerance |
| A painted wall in a known light: lit and shade colours | Ratios within 5% |
| A mix with known stems and margins | Margin per section within 1 LU |

`launchclip style calibrate` runs them. A measure that misses its answer is
marked `unreliable` in every kit and gate that reads it, with the miss, until
it is fixed. A measure that cannot be made reliable is dropped, as the
tutorial dropped its field-of-view estimate (25° measured against a true
42°).

## 6. The kit

A learned style is saved where format cards already live, so a prompt names
it the same way: `(format card: <id>)` or `--style <id>`.

```
$LAUNCHCLIP_HOME/formats/<id>/
  card.json        launchclip.format-card.v1, with counts (§4.1)
  profile.json     launchclip.cadence-profile.v1, measured from the set
  look.json        launchclip.look-targets.v1: §4.2–4.5 as ranges per light class, rule-or-habit counts,
                   construction class, measures marked unreliable
  template/        a starting project: storyboard skeleton, style pack, cast style, grade-<class>.cube,
                   camera grammar (creep and glide rates, cut threshold, kick shape, drift),
                   acting profile (idles, blink range, reaction lead), sound settings (bed margin,
                   dropouts, loudness), lens table by shot size
  fixes.md         traps, fixes and corrected beliefs, newest first, with the owner map of each round
  PROVENANCE.md    the references' sources and rights; measurements only
  kit.json         launchclip.kit.v1: every layer learned, a gap or unreliable, and its file (§6.2)
  story.json, shots.json, cast/cast.json, sets.json, sfx.json
                   the story, shots, cast, sets and sfx layers (§6.2), each once its learner lands
```

Precedence is unchanged: a named style beats a style pack, which beats a
reference's look, which beats a format's own look, which beats the chibi
fallback. A kit is a named style when the prompt names it.

`fixes.md` holds three kinds of entry, read by the skill before building and
checked by the critic:

- **Traps** found while closing the gap, written generally: "a single rope
  behind a figure reads as a hanging", "a cut-off foreground bush reads as a
  ball", "a sign lit from the side goes unreadable", "props within about 2 m
  of the lens become blobs".
- **Fixes** with the measure that proved them: "the outline pass must run
  before the blur pass, not merged with it"; "blend ink in display gamma
  (linear blending made lines read about 30% thinner)".
- **Corrected beliefs**, where a measure overturned a note: "the heads are
  rounder than ours, not less round"; "the coloured line cores were chroma
  subsampling, the ink is neutral"; "soft shadows came from depth of field,
  not the light".

LaunchClip also ships a generic traps list that every kit starts with.

### 6.1 Your styles, and community styles

Most people want their channel to keep one look. A kit is how that look
stays: learned or built once, then used for every video. Kits live in three
places, the same three that style packs already use (`src/style_store.js`):

| Where | Whose | How it gets there |
|---|---|---|
| `$LAUNCHCLIP_HOME/formats/<id>/` (default `~/.launchclip`) | The person's own styles | `style learn`, a kit build, or editing a kit. Never leaves the machine unless they submit it |
| `<project>/styles/<id>/` | One project's style | Copied from the person's own, for a project that pins it |
| `kit/community/<id>/` in the LaunchClip repo | Community styles, shipped with LaunchClip | Submitted by anyone and merged after review |

Built-in styles (`kit/styles`, `kit/formats`) stay as they are. A name is
looked up project first, then the person's own, then community, then
built-in, so a person's own kit always wins over a shipped one of the same
name.

**Submitting a style.** `launchclip style submit <id>` prepares a kit for the
community and checks it before anything is shared:

- **Measurements only.** No reference frames, audio, transcripts, words,
  characters or shots; the provenance states sources and rights.
- **A style, not a person.** A community kit is named for what it looks and
  sounds like, never for a creator or brand. A kit learned only from one
  creator's videos stays local, unless the person submitting is that creator.
- **Builds hold their contracts.** Every module in `template/modules/` passes
  its fixture and parity in both renderers, and downloads nothing.
- **Proof it works.** A sample made with the kit on a new topic passes
  `style check` within the kit's ranges; the sample and its gap report go with
  the submission.

It then writes the kit into a branch as `kit/community/<id>/` with a PR body
listing those checks; opening the PR is the person's choice. Maintainers
review the sample, not just the files. A community kit's modules are promoted
into `kit/core` by the usual rule (§10.0), so the shared catalogue grows from
styles people actually used.

### 6.2 The complete kit

A kit that holds pacing and look numbers but no story, staging, characters,
sets or sound effects does not replicate a channel: a build fills the missing
layers with LaunchClip's defaults, and the video matches the numbers but
looks nothing like the channel. A trial on a channel of drawn round-headed
characters in lit 3D sets failed this way: its drawing measures were
unreliable at 360p, so the cast was dropped, and the build drew the default
characters in the default street without saying so.

So a kit carries every layer, or names the gap. `kit.json`
(`launchclip.kit.v1`) lists each layer with `status: learned | gap |
unreliable`, the file holding it, and a `reason` when it is not learned:

| Layer | File | What it must hold to replicate a channel |
|---|---|---|
| `script` | `card.json` | The script formula: beats with counts, hook kinds, moves, words a second, length (§4.1) |
| `look` | `look.json` | Lightness, colour, contrast, outline and grade per light class (§4.2) |
| `motion` | `look.json` | Cut rhythm, camera grammar, acting (§4.3, §4.4) |
| `sound` | `look.json` | Music, ducking, margins, density (§4.5) |
| `story` | `story.json` | The story pattern: what happens, in what order, how it turns and ends |
| `shots` | `shots.json` | The staging shot by shot: shot sizes, framing, who stands where, how a shot follows the one before |
| `cast` | `cast/cast.json` | The characters: drawing style, proportions, palette, faces, how they move and act |
| `sets` | `sets.json` | The places: what they are built of, their props, light and depth |
| `sfx` | `sfx.json` | The sound effects: which, how often, on what action |

Each layer is learned by its own `src/learn/<layer>.js`, registered by one
line in `KIT_LAYERS` (`src/learn/index.js`). A layer with no learner yet is a
gap, "not learned yet". A learner that cannot read its layer reliably (the
cast at 360p) returns `unreliable` with the reason, never a guess.

**The stop rule.** A build with a kit stops on a gap or unreliable layer the
storyboard uses, naming the layer and the fix:

```
cast: no character style learned (not learned yet); run launchclip style learn <set folder> --only cast --id <id>, or pass --allow-gap cast
```

The stop applies to `finish` with a storyboard whose `"style"` is a kit,
`make --style <kit>` (before any model call), `style learn --from … --make`,
and `style gap`. `cast` counts only when the story has characters, and
`sets` only when it has a set or a world. Every other layer always counts.
`--allow-gap <layer>[,<layer>]` is the explicit opt-out: the build goes on
with defaults for that layer, and the person said so. `style learn` ends its
report with the gap list. An older kit with no `kit.json` counts every layer
after the first four as a gap, with a warning that names them; it still
builds, and learning it again gives it a `kit.json`.

**The process, the same for any channel:**

1. **Learn** the set (`style learn <folder>` or `--from <link>`).
2. **Every layer or a named gap.** Read the gap list at the end of the
   report. Nothing is filled silently.
3. **Build from the layers.** The story from `story.json`, the staging from
   `shots.json`, the characters from the cast, the places from the sets, the
   effects from `sfx.json`, the rest as before. What no module draws is built
   (§10.0), never squeezed into a default module.
4. **Close the gap.** Learn the missing layer (`--only <layer>`, from a
   sharper set when a measure was unreliable), build what it needs, or pass
   `--allow-gap` knowing the build uses defaults there.

## 7. Before building

The skill and `make` gain these steps when a kit is in play:

1. **Novelty.** The topic is compared with the set's topics. If a reference
   already told it, the step says which and asks for another angle or topic.
2. **Topic fit.** The topic is checked against the kit's topic fit (§4.1).
3. **Facts first.** Research runs before the script (it does on both paths);
   the kit's moves say where a checked fact should carry a joke or the turn.
4. **Script check against the card:** hook and sentence lengths, pace and
   pause budget, beats, moves and ending inside the card's ranges.
5. **A look test.** Five seconds in the kit's template, measured against
   `look.json` before the full build (`finish --prototype` with the kit's
   targets). Stills of every shot follow before any full render.

## 8. Closing the gap

```bash
launchclip style gap <project> --against <kit> [--round <n>] [--from-plan] [--out qa/style-gap]
```

It measures the render with the same code as §4, compares each area with the
kit's range, and writes `qa/style-gap/gap.json`, a sheet per area (our frames
beside reference frames matched by shot size and beat; reference frames shown
on the person's machine only, never written into the project) and a round
brief. `--from-plan` reads the motion, camera and acting measures from the
resolved storyboard before any render, which makes early rounds cheap.

```json
{
  "schema": "launchclip.style-gap.v1",
  "kit": "cartoon-world-story",
  "round": 2,
  "areas": {
    "outlines": {"score": 4,
      "measures": {"ink_equivalent_width_px": {"ours": 0.0, "range": [2.9, 3.4], "class": "day"}},
      "owner": "post", "reads": ["NOINK layer", "lens table"],
      "fixes": [{"rank": 1, "value": "outline pass before the blur pass", "target": "2.9–3.4 px",
                 "basis": "measured"}]},
    "motion": {"score": 6,
      "measures": {"glide_frames": {"ours": 3, "range": [18, 28]}},
      "owner": "camera", "reads": ["camera keys"],
      "fixes": [{"rank": 1, "value": "glides of 18–28 frames, symmetric", "target": "18–28 f", "basis": "measured"}]}
  },
  "unreliable": [],
  "done": false
}
```

- **Scores** run 0–10 per area from how far each measure sits from its range,
  so rounds can be compared.
- **Owners** map an area to what controls it: storyboard fields and module
  params on the make path, files on the skill path. Each owner lists the
  contracts it reads (named fields shared with other owners); changing one
  tells every owner that reads it.
- **Fixes** carry a rank by visual impact, an exact value, the target, and
  whether the basis is measured or a judgement call.
- **Order.** Materials and albedo, then light, then textures and effects, and
  the grade last, re-fitted after the others (a grade fitted first
  over-corrects and cannot fix pastel albedo, black shadows or missing hues).
- **Method for owners.** Predict before re-rendering: model the render path
  (light, tone map, display) and solve for the input that lands on the
  target; keep screen targets and back-solve inputs when the light or grade
  change; scale a channel by target over measured and repeat (two rounds
  usually settle it).
- **Skill path.** Each owner is a sub-agent with its own copy (a worktree),
  its own stills entry and only its own files; the main copy is backed up,
  owned files are merged one by one, the project is type-checked, and every
  copy is re-synced from main before the next round. Fixes go back to the same
  owner, resumed with its context, not to a fresh agent. Every owner gets the
  round brief: goal, references, current state, stack, the rules (no edits
  outside its files, no installs), and the deliverable (numbers, the gap, a
  recipe with exact values, the top 5 fixes by impact).
- **Make path.** The rounds drive the existing repair loop, with area owners
  mapped to repair scopes.
- **Rounds** stop when every area is in range, after `--max-rounds` (default
  4) or a time budget, or when two rounds in a row improve no score. What is
  left goes into the finish report as remaining gaps, never hidden.
- **Each round** appends its findings, fixes, corrected beliefs and owner map
  to the kit's `fixes.md`.

`review-motion` stays as the human check; its questions gain the measured
answers from `gap.json` beside the reviewer's notes.

## 9. Gates and checks

When a story uses a kit:

- the cadence, coverage and motion gates read the kit's `profile.json`
  instead of the format's shipped profile;
- a **look** gate reads `look.json` per light class and fails an area outside
  its range, naming the measure, value, range and owner;
- an **acting** gate checks idles, blinks, reaction lead and stepping against
  the kit;
- a **sound** gate checks loudness, loudness range and the voice-over-bed
  margin per section (median and p10);
- a measure marked `unreliable` reports `not-checked` with its reason; it
  never passes or fails a render;
- the critic gets the area sheets, the kit's traps and a `misread` category
  (a prop or shape that reads as something else).

For every story, kit or not, two checks are added:

- **Frame faults** on the finished video: black frames, unplanned white
  frames, frozen spans (near-zero change for 12 frames or more) and pops (a
  one-frame change above 3× its local median), with the story's planned cuts,
  dissolves, flashes and kicks exempted from `qa/shots.json`, which
  `src/story_shots.js` writes from the resolved story.
- **Voice-over-bed margin per section**, measured from stems at mix gain,
  replacing today's single estimate that leaves effects out.

## 10. Building what a kit asks for

A kit is only as good as LaunchClip's ability to build what it measured.

### 10.0 Building what no module draws

The tutorial's agent did not pick from a catalogue: it wrote the world, the
characters, the outline pass and the score for that one style, then measured
them against the references until they matched. LaunchClip does the same
whenever a kit needs something its catalogue cannot draw.

- **Where it lives.** The build is part of the kit: `template/modules/<name>/`
  holds its code, its params schema and a fixture, written to the kit's
  contracts (frame-pure, a function of the plan and time, both renderers, no
  downloaded assets; drawn, painted or synthesised in code). A story using the
  kit can use its modules like catalogue modules.
- **Who writes it.** On the skill path, the agent writes it (as the
  Remotion skill's bespoke modules are written today), one owner per part as
  in §8. On the make path, a code model writes it under the same contracts,
  validated by the same fixtures; a build that fails its contracts is not
  used.
- **How it is judged.** Like everything else in the kit: rendered, measured
  against `look.json`, and closed in gap rounds. A build that cannot reach the
  kit's ranges is reported with its gaps, never passed off as the style.
- **Both renderers.** A kit module renders in HyperFrames and Remotion with a
  parity fixture. Where a part cannot be drawn the same in both yet (for
  example a three.js scene before §10.4's parity is measured), the kit names
  its renderer and the other one refuses it with that reason.
- **Generated footage as a route.** Some styles are footage, not drawing: a
  person talking to a phone, a realistic 3D render. When the construction
  class is footage, the kit's route is generation (a generated presenter, a
  generated shot) or the person's own filming, guided by a shoot plan built
  from the kit, and the gap loop measures the result the same way. Paid
  generation keeps today's money gate.
- **Promotion.** When two or more kits carry the same kind of module, it is
  promoted into the catalogue (`kit/core`), with the kits' fixtures as its
  tests, so the catalogue grows from real styles rather than ahead of them.
- **Not a dead end.** A stand-in from the catalogue is allowed only as a
  labelled draft while the kit's own build is made; the finish report says
  which parts are stand-ins.

The audit of the tutorial's skill found these further gaps on the build side.
Each is independent of `style learn` and useful on its own, and each is a
candidate for promotion once kits need it.

### 10.1 Camera grammar

- A **creep** camera: every hold pushes in monotonically at the kit's rate
  (0.15–0.35% a frame in the tutorial's set; LaunchClip's character camera
  pushes at about 0.08% and `driftOps` pushes and returns), faster on punch
  words.
- **Symmetric glides** of the kit's length (18–40 frames), with a peak-speed
  cap (duration at least 0.075× the distance in px at 720p) and a cut when a
  reframe is larger than the kit's threshold (half a frame, or 40% zoom, in
  the tutorial's set). `grammarTravel` stretches moves but never caps speed or
  turns one into a cut.
- **Kicks** that flip sign every frame and decay over the kit's length, with a
  small roll, stopping any push at the hit (`shakeOps` flips every 2 frames
  and has no roll).
- **Drift and sway set by the kit**, down to none. The world cameras' sine
  sway and the grammar's `drift` and `breathe` are the measured "hand-held
  float" the tutorial's set does not have.
- **Rolls** on emphasis beats, over at least 18 frames, from the kit.
- **Transitions** `follow` (the camera follows an object into the next
  moment), `fly-through` and a 4-frame `flash`.
- **A lens per shot**: depth of field by shot size, focus on a named point,
  changing only at cuts or ramped with a move.

### 10.2 Acting

- An acting profile `still` beside today's defaults (breath, sway, glances),
  chosen by the kit; extras still except on cues.
- Blinks from the kit's range, in the 4-frame shape, and one across every
  expression change (`acting.mjs` blinks every 3.4 s and as big moves start).
- A reaction lead (default 2 frames before the word) in `resolveCastCues`.
- Anticipation timing from the kit (wind-up, hold at the top, a 1-frame
  strike).
- Missing expressions: dazed, whistling, pained, nervous with a sweat drop.

### 10.3 Look

- **A grade per scene or light class**, not one LUT for the whole video:
  `grade.mjs` applies one `.cube` video-wide, so day and golden shots cannot
  be graded differently.
- **Neutral tone mapping** as an option beside ACES, and a helper that inverts
  it so a sky or fog lands on a measured screen colour.
- **Defaults that fight measured styles**, made kit-selectable: the night
  world palette shades with pure black; the depth pass adds occlusion where
  walls meet floors; the cinematic character style rims the lit side;
  `MIN_LIMB_WEIGHT` is a fixed floor, though the tutorial's set sits right at
  it.
- **Character drawing**: an ink taper set by the light (thick side away from
  it), seeded head contours, a 3.5-head build, a soft (blurred) shading
  crescent, face layout parameters, blush and eye highlights as options.
- Film grain warns from 2.5% up (2.5% grain made a 67 s file 910 MB instead of
  about 250 MB; the finish encode now bounds the file, see
  `src/delivery_encode.js`).

### 10.4 Drawn figures in a lit 3D world

The tutorial's style needs a construction LaunchClip does not have: drawn
characters standing in a lit, outlined 3D world. It is the largest piece and
answers the cold-test finding that topics without a module fall back to thin
icon cards. It would be a new painter, `kit/core/world3d-toon.mjs`, built the
way `world3d.mjs` is: plain three.js handed in, frame-pure, inlined for
HyperFrames and listed in `kit/remotion/webgl.ts`, with parity fixtures.

- **The cast as cards**: a Canvas2D backend for the existing rig, so a cast
  frame becomes a texture without SVG round-trips; cards turned to the camera
  on yaw only, front or side view fixed per camera key, a pool of drawings
  with distance tiers, crowds.
- **Cards lit by the scene**: tint from the key light, a floor in shadow, a
  gradient toward the sun, no emissive glow; contact pools and a soft tail
  away from the sun by day.
- **Two-tone world shading**: lit and shade colours with a terminator and the
  sun fixed per shot relative to the camera, computed at resolve time and
  stored in the plan.
- **An ink pass** from depth and normals, before depth of field: depth jumps
  (near side), convex creases, no ink on wall-floor joins or the horizon,
  width from near to far, never on the cards (they carry their own), blended
  in display gamma.
- **Thin-lens depth of field** per shot (a fixed-pattern gather, no noise),
  then bloom on emissive sources only, tone mapping and the per-scene grade.
- **A code-built set**: houses, trees, bushes, hedges, props, banners, a sky
  dome by elevation, water, painted clouds, smoke and flags. The tutorial's
  skill downloads 26 free models and silently drops any that fail to load;
  LaunchClip builds all of them in code.
- **Painted textures** with texel-density targets and seamless wrapping.
- **Resolve-time passes**: sight-line culling of anything between a camera and
  its subject, lens clearance for nearby props, framing objects per shot,
  story physics as closed-form functions of time.
- **Cost**: merged static meshes, one WebGL context (both crossfading shots
  rendered to targets and mixed, not two canvases), shadow maps only on a
  quality tier. Parity between the two renderers for three.js has never been
  measured (WEBGL_SCENES_RFC §7); this module is where it is measured first.

### 10.5 Sound

Most of this extends [IMMERSIVE_SOUND_RFC.md](IMMERSIVE_SOUND_RFC.md):

- **A large free sound library**, so nobody has to pay for sound effects.
  Today the library has 11 seeded families (ElevenLabs with a key, the
  procedural kit without) and 20 more procedural ones (`src/sfx/`). It grows
  the same way as everything else: synthesis recipes in code, MIT-licensed
  and seeded so they sound the same every render, added family by family
  (the synthesis families below first), each with variants and the existing
  hiss and wash checks. A kit's sound layer names the families it needs; one
  the library lacks becomes a recipe the kit builds (§10.0) and a candidate
  for promotion. A key adds generated variants, never replaces the free ones.

- **Ducking keyed from word times** (a level curve with pre- and post-margins
  built from the words), replacing the audio sidechain that cannot duck before
  a word; small rides under quiet sentence ends, so the bed blooms in the gap
  after them.
- **Music level per section, solved against the voice** in LU, instead of
  fixed gains; section-long dropouts (`sound.music: "out"`) for a joke or the
  turn.
- **Stems at mix gain** (voice, music, effects), which the margin measure,
  the cue sheet and the sound gate need.
- **Picture lock**: a hash of the resolved story recorded with the sound plan,
  so a stale sound plan is refused.
- **An event table from the picture's continuous state**: footsteps from walk
  contacts, distance from the camera driving gain, low-pass and reverb send,
  whooshes on camera moves inside a shot, ambience beds per scene.
- **A score built from story events**: sections and hits on named events, a
  motif with variations, tempo taken from on-screen motion when the kit says
  the set does that (the reverse of today's `beat_sync`, which fits cuts to
  the music), characters performing the motif.
- **Synthesis families** the kit lacks: friction creaks and groans
  (stick-slip into material resonators), crowds built from parts, formant
  voices (reactions, cheers, babble), water and bubbles, multi-stage breaks.
- **Reports**: a cue sheet with each cue's measured level in the mix, the
  limiter's gain reduction, momentary and short-term loudness series.

### 10.6 Export

A 2K export preset (1440×2560 from 1080×1920 at scale 1.333) and render-temp
hygiene for long gap loops (bundles in the project's temp folder, cleaned when
the project finishes).

## 11. By video type

The loop is the same; the areas that decide it shift.

| Type | Areas that decide it |
|---|---|
| Talking head and footage | Cut rhythm, punch-ins, caption treatment, B-roll share, grade on footage, face framing, voice-over-bed margin |
| Product promo and demo | UI motion, cursor and zoom grammar, brand-frame colour, type scale, cut rhythm to the music |
| Data explainer | Chart entry motion, type, colour per meaning, hold time per number |
| Animated story and explainer | Everything in §4: outlines, light by beat, depth, drawn figures, camera micro-motion, acting, script formula, sound |
| Long form | The same per chapter, plus how often the look resets attention |

## 12. Entry points

| Command | Does |
|---|---|
| `style learn <folder>` | Measures a set and writes a kit (§4, §6) |
| `style learn --from <link>` | Takes the link's creator's 10–20 best videos as the set, rights stated (§2.1) |
| `style discover <niche>` | Groups a niche's winners into styles, one kit each, ranked by outperformance; flags new formats (§2.1) |
| `style calibrate` | Runs the calibration clips and marks measures (§5) |
| `style gap <project> --against <kit>` | One round of the gap report (§8) |
| `format show <id>` | Shows a kit's card, ranges, construction and fixes |
| `make "<prompt>" --style <kit>` | Builds with the kit's template, targets and gates |
| `style submit <id>` | Checks a kit for sharing and writes it as a community kit on a branch (§6.1) |

`style discover` (built, phase 14): winners from a search when `APIFY_TOKEN`
is set, named `--accounts` listed free, or, with no key, `--links <file>` or
`--videos <folder>`; each video's cheap measures (shot length, changes a
minute, stillness, captions, lightness, aspect, length) grouped by average
linkage at a fixed distance (deterministic, no dependency); a kit for each
group of 2 or more, ranked by median outperformance in `discover.json` and
`DISCOVER.md`; a group whose measures no card's cadence profile and no
skeleton's aspect, length and media profiles hold is a new format, learned
with the nearest card's format and layout; `--brand` names one kit with its
reason, `--make` hands it to `make --style`.

The create-video skills gain a short "learned style" route in the quick path
that points to one reference page (`references/learned-styles.md`), so
SKILL.md stays under its size limit; the page carries the owner workflow of
§8.

### 12.1 Results, topics and structures

A kit learns how winners look and sound; it does not yet learn why a topic
won, or what a person's own channel says. Six additions, on both paths:

- **`style results <channel stats>`**: reads the person's own exported stats
  (the share who stayed to watch rather than swiped, average percentage
  viewed, and the retention curve per video; a file export first, an API with
  the person's key later). Each drop in the curve is mapped to the sentence and
  shot on screen at that second, from the project's word timings and
  `qa/shots.json`, and written as fixes the next script reads. A low stayed
  share points at the first second; an average under 100% on a loop points at
  the ending.
- **Best against worst**: `style learn --best <n> --worst <n>` learns from a
  channel's top videos and its bottom ones, and keeps the measures that tell
  them apart as the kit's rules. Today `score library video --best --worst`
  only samples both ends.
- **Topic checks before the script** (extending phase 10's novelty check):
  - the topic is something the audience has seen, used or lived;
  - it is not a story most people already know;
  - it has not already been made in the niche (`style discover`'s library);
  - the title opens a question rather than naming a topic.

  Each check gives a reason. None blocks a topic on its own.
- **Story over explainer**: when a topic can be told as a story with a problem,
  a twist and the answer at the end, the planner prefers it to a "how it works"
  walk-through, and the critic flags a video that is a story plus a separate
  lesson.
- **Structures**: two skeletons join the library, both as recipes that take
  the person's own ingredients.
  - A place or world with one strange rule. The rule is shown in the first
    second, grows with each beat and ends on a twist.
  - Then, now and the future.
- **Timing**: a date-aware topic hint (holidays, seasons, known launches in
  the brand's context) that ranks a topic higher in the weeks before its date.

## 13. Phases and PRs

| Phase | Lands | Done when |
|---|---|---|
| 0 | This RFC | Reviewed and merged |
| 1 | Correct reading (§4.0: decode, masks, sampling); calibration clips and `style calibrate`; the §5.1 blind spots fixed | Every existing motion and look measure passes its clips or is marked `unreliable` |
| 2 | Frame-fault check with `qa/shots.json`; stems at mix gain and the per-section margin check | A fixture with a planted black frame, a pop and a buried line fails with timestamps; planned flashes pass |
| 3 | Script layer: transcripts, beats with counts, lengths, pace and pauses, modes, moves; the *true absurd story* skeleton | A set of 5 of our own explainers yields a card whose counts match a hand count |
| 4 | Look layer (§4.2) with its clips, light classes, rule-or-habit counts; grade fitting to `.cube` | Two sets of our own renders in two styles yield two distinct, stable `look.json` files |
| 5 | Motion and acting layers (§4.3, §4.4); construction class; contradiction check | Calibration passes; construction classes our test set correctly |
| 6 | Sound layer (§4.5) | A set of our own renders yields margins within 1 LU of their stems |
| 7 | The kit on disk, `style learn`, precedence, `--style <kit>`, the generic traps list | A kit learned from our own renders rebuilds a new topic that passes `style check` against it |
| 8 | `style gap`, sheets, scores, owners, briefs, rounds on both paths, `--from-plan`; `fixes.md` | A render made in the wrong style closes to within range in at most 4 rounds on a fixture set |
| 9 | Look, acting and sound gates; critic sheets, traps and `misread` | A render outside a kit's outline range fails the look gate with the owner named |
| 10 | Novelty, topic fit and the kit look test in both paths | A topic already in the set is caught before the script |
| 11 | Build side: camera grammar (§10.1), acting (§10.2), look defaults and per-scene grade (§10.3), sound (§10.5), export (§10.6) | Each lands with its own tests and parity fixtures; a kit that sets drift to none renders with no float |
| 12 | Drawn figures in a lit 3D world (§10.4) | A two-character story in a code-built town renders in both renderers within parity, with ink, lens blur and lit cards |
| 13 | Kit builds (§10.0): kit modules, contracts and fixtures, writing them on both paths, stand-in labelling, promotion | A kit whose style no catalogue module draws gets its own module, which passes its fixture and closes to within the kit's ranges |
| 14 | The goals' entry points: `style learn --from <link>`, `style discover <niche>`, new-format flagging, recommendations from brand context, the footage routes (generated presenter, guided filming) driven by a kit | From one link, a new video in that creator's style; from one niche, ranked kits and a recommendation for a brand |
| 15 | Sharing and sound: `kit/community`, the lookup order, `style submit` and its checks; the sound library grown by synthesis recipes (§10.5) | A kit learned from our own renders passes `style submit` and loads by name from `kit/community`; one with a reference frame or a creator's name is refused |
| 16 | Results, topics and structures (§12.1): `style results`, best against worst, topic checks, story over explainer, the one-strange-rule and then-now-future skeletons, timing hints | A retention drop in a fixture export is traced to its sentence and fixed in the next script; a known story is flagged before the script |
| 17 | The complete kit (§6.2): `kit.json`, the story, shots, cast, sets and sfx layers, the stop rule and `--allow-gap` | A kit missing a layer a story uses stops the build with the layer named; a kit learned from a set of drawn characters in 3D sets builds its own cast and sets, not the defaults |

Phases 3–6 can run side by side after phase 1. Phase 8 needs 4 and 5. Phase
2 and the parts of phase 11 can start at any time; phase 12 can start beside
phase 1 and is the longest. Phase 13 needs 7 and 8; phase 14 needs 13. Phase 15 needs 7; its sound half can start at any time. Phase 16 needs 10 and 14; its skeletons and timing hints can start at any time. Phase 17 needs 7; its contract lands first, and its five layers then run side by side.

## 14. Open questions

1. **Pivot phrases.** A two-word spoken pivot is a structural device, not
   content, but storing it is storing words. Keep only its function and
   count, or allow phrases of at most three common words?
2. **Reference frames in sheets.** Showing reference frames beside ours on
   the person's machine is what makes the gap visible. Is that within
   "measurements only" if nothing is written to disk, or should sheets show
   only our frames with measured overlays?
3. **Cost.** Measuring 20 references every frame is minutes of local compute;
   four gap rounds are four renders. `--from-plan` makes early rounds cheap;
   should later rounds render only the shots an area's gap touches?
4. **Order.** Does §10.4 (drawn figures in a lit 3D world) come before
   `style learn`, or does `style learn` ship first, with kits building their
   own world (§10.0) until §10.4 is promoted into the catalogue?
5. **Sets of one creator.** A set from one creator teaches their habits as
   rules. Should a kit warn when a set comes from fewer than three creators?
6. **Reference stems.** The sound margin needs speech separated from the bed
   in references. Is an estimate good enough, or should the margin be
   measured only on our own renders?
   *Measured (phase 6):* not good enough. Against the true stems of 7 of our
   own renders (31 sections), the mix-only estimate is off by a median of
   2.0 LU and up to 9.1 LU, reading low; music that is not steady and a bed
   that recovers in pauses defeat it. A reference's margin stays
   `unreliable` unless a local separator supplies stems; our own renders
   measure it from their stems.
7. **Code models on the make path.** Writing a kit module needs a strong code
   model and costs money on the metered path. Should kit builds be skill-path
   only at first, with the make path using a kit's modules once written?
   *Decided (Roger, phase 16):* on the skill path the subscription agent
   writes the labels (each video's beats and hook) and the kit's modules; a
   model key only lets the unattended `make` path do them alone. No step of
   learning a kit needs a key: `style learn --from` stops with
   `labels-needed.md` when there is none (`--labels agent`), the agent fills
   in each breakdown, `style labels check` holds it to the schema the paid
   breakdown fills, and `style learn <set> --only script` learns the script
   layer from it. The same breakdown gives the same script layer on both
   paths (test/style_labels.test.js).
8. **Recorded sounds.** Synthesis covers clicks, whooshes and hits well, but
   some sounds (a real crowd, a specific engine) are hard to synthesise. Ship
   an optional pack of public-domain (CC0) recordings, or stay code-only?
9. **Community kits from one creator.** §6.1 keeps a kit learned only from
   one creator local unless that creator submits it. Is that the right line,
   or should community kits need a set from at least three creators?

## Appendix: coverage of the tutorial's skill

The skill's files (its workflow, style bible, seven measured reports, the
finished short's source, its sound code and its check scripts) and the
tutorial's transcript were audited item by item against LaunchClip and this
RFC, about 200 items in all. Every item that carries a general lesson lands in
a section above; items specific to that one story (its facts, shot tables,
cast, props and per-key fixes) were left out.

| Source | Items | Where they land |
|---|---|---|
| Workflow: measure first, sets, contact sheets, original audio, novelty, facts first, approval, look test, stills, guessing the construction, owners per area and per file, sandboxes, merge loop, contracts, resuming owners, briefs, deliverable format, verifier scores, wrong notes, contradictions, measuring ours from code, validating measures, caption masks, privacy, judgement calls, saving, time budget | 29 | §1, §4.0, §4.1, §4.6, §4.7, §5, §6, §7, §8 |
| Script formula: hook, setting, escalation, mystery, pivot, analogy, deadpan double, consequence and callback, modes, sentence length, pace and pauses, first word, length, researched jokes, never narrating what is seen, literal illustration, topic fit, delivery, word timing | 20 | §4.1, §7 |
| Camera and motion: moving share, sub-pixel tracking, push-ins, creep, no float, symmetric glides, peak speed, big reframes as cuts, moves per 10 s, cuts, flashes and dissolves, follow and fly-through, whips, kicks, rolls, snap zooms and cranes, blur pulses, crowd beats, stable billboard views, move-to-word timing | 20 | §4.3, §5.1, §10.1, §10.4 |
| Acting: stepping, no idle loops, still extras, blinks, reaction lead, anticipation, walks, planted feet, mouths, turns, proportions, lit figures, figure ink, expressions | 14 | §4.2, §4.4, §10.2, §10.3 |
| Look reports (characters, outlines, lighting, grade, textures): sampling and decode, masks, equivalent width, caption crispness, line colour, edge types, figure outline shape, face layout and value, shading shape, same-surface light pairs, key direction, penumbra, contact, ground shadows, light probe, glows, colour measures, light classes, rule or habit, per-hue colour, fitted grade, sky stops, texture scale, texel magnification, painted lines, value floor, the corrected beliefs | 74 | §4.0, §4.2, §5, §6, §8, §10.3 |
| Depth and composition: blur share and by shot size, thin-lens growth, no rack focus, foreground framing, aerial perspective, sky gradient, glows, peak white, textures, grain, shot mix, headroom, camera height, resolution-scaled parameters, figures in a 3D world, effect sprites | 21 | §4.2, §10.1, §10.3, §10.4 |
| Rendering code: world, shot remap, batching, strands, deforming geometry, town, vegetation, downloaded models, banners, sky, water, clouds, smoke, flags, signs, textures, light presets, camera-relative sun, shadow fitting, two-tone shading, tone-map inversion, sun disc, fog, drawing API, ink taper, heads, builds, faces, outfits, shading ratios, cards, views, card shading, light quantising, pools, crowds, walks, blinks, lead, timing, swings, effects, contact shadows, sight lines, framing, ink pass, lens blur, bloom, tone map, grade, grain, scaling, post order, camera, transitions, physics, determinism, debug toggles | 69 | §10.1, §10.3, §10.4 |
| Sound: picture lock, event table, distance, pan, cue levels, ambience beds, whooshes, stops, dropouts, synthesis recipes, seeds, reverb, tempo from action, scoring to events, motif, diegetic music, instruments, band balance, word-keyed ducking, section levels, rides, margins, loudness, limiter, meter, stems, cue sheet, voice handling, caching, tails | 35 | §4.5, §9, §10.5 |
| Checks and tooling: specs, loudness, silences, black, white, frozen and pop frames, planned-event exemptions, held share, per-shot colour, every-frame sheets, side-by-side sheets, shot lists, stills, merge by owner, backups, changing owners | 17 | §4.0, §8, §9 |
| Delivery: 2K export, render temp, silent audio track, saving notes | 4 | §10.6 (the rest exist) |

Rows overlap where one item appears in two sources. Items LaunchClip already
does (pan from position, seeded synthesis, reverb per space, loudness
mastering, tail handling, specs and loudness checks, stills, render temp,
muxing, expressions, planted feet, wardrobe, word-timed shots, frame-pure
rendering) need no change and are not repeated above.
