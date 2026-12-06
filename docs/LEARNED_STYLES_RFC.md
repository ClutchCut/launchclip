# RFC: Learned styles: measure a set, close the gap, keep the kit

Status: draft, open for review
Date: 2026-12-07
Builds on: [VIDEO_QUALITY_RFC.md](VIDEO_QUALITY_RFC.md) (cadence profiles,
styles from references, gates against profiles),
[ANIMATION_MEASUREMENT.md](ANIMATION_MEASUREMENT.md) (`review-motion`),
[FORMATS_CATALOGUE_RFC.md](FORMATS_CATALOGUE_RFC.md) and the format cards
(`launchclip format`), [SCENE_LOOKS_RFC.md](SCENE_LOOKS_RFC.md)

## 1. Summary

LaunchClip can study a video that did well and remake its structure. It
cannot yet learn a *style*: the look, the motion and the script formula that
a whole set of videos shares, measured closely enough to rebuild it and to
tell when the rebuild is there.

A public tutorial showed what that takes. An agent was given 20 shorts of
one style (about 18 minutes, over 32,000 frames), measured every frame with
tools it wrote, turned the counts into a rule book, built an original short,
and then closed the gap to the references in rounds: one measuring owner per
area (colour, outlines, light, textures, characters, depth, motion), one
building owner per set of files, side-by-side sheets and scores until the
numbers matched. Everything it learned was saved as one reusable kit. Its
lesson, in one line: *you can't recreate an opinion; you can recreate a
number.*

None of that is specific to animation. The same loop learns a talking-head
edit, a product promo, a data explainer or a cartoon. Only the measures
change. This RFC makes it LaunchClip's way to learn any style:

1. **Learn from a set.** `launchclip style learn <folder>` measures 5–20
   references of one style, every frame, and writes rules with counts ("14 of
   20 pivot into the explanation here") and numeric ranges per area.
2. **Measure the look, not only the cadence.** Colour, light by story beat,
   outlines, depth, textures, drawn proportions and the camera's small moves
   join the cadence measures that exist.
3. **Check the measures.** Every measure is run on calibration clips with
   known answers before its numbers are trusted.
4. **Targets come from the set.** When a story uses a learned style, gates
   judge against the style's ranges, not fixed limits.
5. **Close the gap in rounds.** `launchclip style gap` puts the render beside
   the references per area, scores each area, and maps each gap to the files
   or storyboard fields that own it. Owners fix, the gap is re-measured, and
   the loop stops when every area sits in its range or the round budget ends.
6. **Keep the kit.** The script formula, the measured ranges, a starting
   template and every fix found along the way are saved together, so the next
   video in that style starts where the last one ended.

## 2. What exists, and what is missing

| Piece | Exists | Missing |
|---|---|---|
| Measure a set of references | `profile measure <folder>`: pacing, motion, coverage, face time as p10/p50/p90 (`src/cadence_measures.js`); coverage sampled at 1 fps | Look measures; motion read at the full frame rate everywhere it matters |
| A style from references | `style create --from-reference`: palette, captions, sound, drawing traits (`src/style_reference.js`, `src/drawing_traits.js`), mapped to the nearest built-in drawing style (`src/drawing_match.js`) | Learning a look that no built-in style matches; script formula from the set |
| Script structure from a reference | Breakdowns (`BREAKDOWN.json` beats, hook kinds, measured pace) and format cards from one breakdown | Rules with counts across a set: which beats every reference has, the pivot, the pace and pause budget |
| Compare a render with a style | `style compare` (distance per drawing trait), `style check` (palette, captions, layout, cadence band), `reference compare` | Per-area gaps with numbers and side-by-side sheets; a fix owner per gap |
| Review against a reference | `review-motion`: shots beside reference excerpts, six questions, a measured limb weight | Measured answers to most of the questions; rounds that carry the gap forward |
| Before building | Research verifies claims; the prototype step (VIDEO_QUALITY_RFC §11.1) | A novelty check against the set's topics; how the reference was built, and whether LaunchClip can build that way |
| Keep what was learned | Format cards, style packs, the look precedence | One kit holding formula, ranges, template and fixes |

## 3. Goals and non-goals

Goals:

- Any style a person can point at with a folder of videos can be learned,
  rebuilt with original content, and checked with numbers.
- The make path and the skill path use the same kit, measures and gap report.
- A learned style is reusable from a one-line prompt, like a format card.
- Every number a gate trusts comes from a measure that passed calibration.

Non-goals:

- Copying. A kit never holds a reference's frames, audio, words, characters
  or shots; only measurements, counts and structure (VIDEO_QUALITY_RFC §5.4).
- Matching a style LaunchClip cannot build. When the set is built a way no
  module supports (for example a lit 3D world with drawn characters inside
  it), `style learn` says so and names the gap instead of approximating.
- Automatic downloading. References come from the person, or from `reference
  watch` with their consent and rights stated, as today.

## 4. Learning from a set

```bash
launchclip style learn <folder> --id <name> --rights own|licensed|public-statistics [--transcripts <dir>] [--fps 30]
```

`<folder>` holds 5–20 videos of one style. Fewer than 5 gives a draft kit
marked `thin`; the tutorial's result needed 20 to tell a rule from a habit.

### 4.1 Script layer

- Words come from each reference's original-language audio (a dubbed track is
  detected by language and refused), transcribed with word times.
- Each transcript is split into beats with the breakdown's roles. The kit
  keeps, per role, how many references have it and where it falls
  (p10/p50/p90 of its start as a share of the runtime).
- Pace: words per second, total pause time over 0.25 s, and the longest
  pause, as ranges.
- Recurring moves are kept as functions with counts, never as quotes: "a
  two-word pivot opens the explanation (14 of 20)", "a deadpan doubled line
  before the turn (6 of 20)". Whether a pivot phrase itself may be stored is
  open question 1.
- Each reference's topic, as one plain line, for the novelty check (§7).

The result is a format card with counts: `card.json` gains `beats[].share`
(how many references have the beat) and `moves[]`.

### 4.2 Look layer

Measured per shot, then as ranges across the set. Captions are masked first
(the existing caption band detector), so their outlines never count as
drawing.

| Area | Measures |
|---|---|
| Colour | Luma p2, p50, p98 and spread; saturation p50 and p90; chroma of lit areas; the hue of shadows and of highlights; whether pure black occurs |
| Light by beat | Each beat's mean luma and colour temperature, so "warm while it sets up, deep blue when the explanation starts" becomes a timeline the planner can follow |
| Outlines | Share of strong edges carrying a dark line, line width in px at 1080, line colour, and whether drawn figures and the world are outlined differently |
| Depth | Share of the runtime with a blurred background, blur radius by shot size, and fog or haze against distance |
| Textures | Fine-detail energy in flat regions (painted grain against flat fill) |
| Drawn figures | Head height against body height, limb width against head width, head roundness, eye spacing, outline weight; extends `drawing-traits.v1` |
| Composition | Where the subject sits, its share of the frame, foreground framing share |

### 4.3 Motion layer

Read at the full frame rate, because the difference between good and cheap
is in moves too small to see at 1 fps.

- The share of frames where the camera moves, including push-ins too slow to
  pass the stillness threshold (see §5).
- Glide length in frames and its easing shape (where the peak speed falls).
- Push-in rate during holds (% of frame size a frame).
- Hard cuts per minute, and what replaces them (camera travel, whip, short
  dissolve, flash), with counts.
- Impact shakes: length and decay.
- Roll angles.

The existing measures (`render_motion_analysis.js`: bursts, holds,
phase-correlation shifts, optical flow) supply most of this; the new part is
classifying the moves and keeping their shapes, not just their counts.

### 4.4 Construction

From the frames, the set is classed by how it is built: footage, footage with
graphics, flat 2D, drawn figures on 2D sets, a 3D world, drawn figures in a
3D world, UI or screen capture, or mixed. The kit records the class and the
LaunchClip route that builds it (renderer, modules, cast style), or
`unsupported` with what is missing. The tutorial only found its route after
guessing how the references were made; this makes that guess a measured
step.

## 5. Checking the measures

The tutorial's own tool reported the camera "almost still in 80% of frames".
It was moving in 65% of them: slow push-ins below the tool's threshold. Our
stillness measure reads a 72×128 grey grid with a 0.4 grey-level threshold
(`STILLNESS` in `src/render_motion_analysis.js`); whether it sees a 0.2% a
frame push-in on soft content has not been tested.

So every measure ships with calibration clips: short renders with a known
answer, made by LaunchClip itself (no downloads).

| Clip | Known answer |
|---|---|
| A 0.15%, 0.25% and 0.35% a frame push-in on a soft painted scene | Moving in every frame; the push rate within 20% |
| A 23-frame symmetric glide | Glide length 23 ± 2 frames; peak at the middle |
| A 7-frame decaying shake | One impact; 7 ± 1 frames |
| A 6-frame dissolve and a 4-frame white flash | Not a hard cut; classed as dissolve and flash |
| A scene drawn with 3 px and 5 px outlines | Line width within 0.5 px |
| A scene with blurred and sharp backgrounds | Blur share and radius within 15% |
| A figure 3.5 heads tall | Head-heights within 0.2 |

`launchclip style calibrate` runs them. A measure that misses its answer is
marked `unreliable` in every kit and gate that reads it, with the miss, until
it is fixed. The first expected finding is the stillness measure on slow
push-ins.

## 6. The kit

A learned style is saved where format cards already live, so a prompt names
it the same way: `(format card: <id>)` or `--style <id>`.

```
$LAUNCHCLIP_HOME/formats/<id>/
  card.json        launchclip.format-card.v1, with counts (§4.1)
  profile.json     launchclip.cadence-profile.v1, measured from the set
  look.json        launchclip.look-targets.v1: §4.2 and §4.3 as p10/p50/p90, construction class
  template/        a starting project: storyboard skeleton, style pack, cast, camera grammar defaults
  fixes.md         what each gap round found and how it was fixed, newest first
  PROVENANCE.md    the references' sources and rights; measurements only
```

Precedence is unchanged from the look rules: a named style beats a style
pack, which beats a reference's look, which beats a format's own look, which
beats the chibi fallback. A kit is a named style when the prompt names it.

`fixes.md` is the part the tutorial valued most and LaunchClip has nowhere
to keep today: the traps found while closing the gap ("a single rope behind
a figure reads as a hanging"; "the blur pass wiped the outline pass") so they
are not found twice. The skill reads it before building; the critic checks
for its traps.

## 7. Before building

The skill and `make` gain three steps when a kit is in play:

1. **Novelty.** The topic is compared with the set's topics. If a reference
   already told it, the step says which one and asks for another angle or
   topic. The tutorial dropped its first topic because one of its 20
   references had covered it.
2. **Facts first.** Research runs before the script (it already does on
   both paths); the kit's `moves` say where a checked fact should carry a
   joke or the turn.
3. **A look test.** Five seconds in the kit's template, measured against
   `look.json` before the full build (the prototype step, VIDEO_QUALITY_RFC
   §11.1, with the kit's targets). Stills of every shot follow before any
   full render.

## 8. Closing the gap

```bash
launchclip style gap <project> --against <kit> [--round <n>] [--out qa/style-gap]
```

It measures the render with the same code as §4, compares each area with the
kit's range, and writes `qa/style-gap/gap.json` and a sheet per area: our
frames beside reference frames, matched by shot size and beat. Reference
frames are shown only on the person's own machine and never written into the
project (VIDEO_QUALITY_RFC §5.4).

```json
{
  "schema": "launchclip.style-gap.v1",
  "kit": "cartoon-world-story",
  "round": 2,
  "areas": {
    "outlines": {"score": 4, "measures": {"edge_line_share": {"ours": 0.0, "range": [0.62, 0.81]}},
      "owner": "post", "fixes": ["the outline pass runs before the blur pass, not merged with it"]},
    "motion":   {"score": 6, "measures": {"glide_frames": {"ours": 3, "range": [18, 28]}},
      "owner": "camera", "fixes": ["glides of 18–28 frames, eased in and out"]}
  },
  "unreliable": [],
  "done": false
}
```

- **Scores** run 0–10 per area, from how far each measure sits from its
  range, so rounds can be compared.
- **Owners** map an area to what controls it: on the make path, storyboard
  fields and module params; on the skill path, files. The tutorial's rule
  applies: split the files, not just the jobs. Each owner edits only what it
  owns, in its own copy, and the merge is file by file.
- **Rounds** stop when every area is in range, after `--max-rounds` (default
  4), or when two rounds in a row improve no score. What is left goes into
  the finish report as remaining gaps, never hidden.
- **Each round** appends its findings and fixes to the kit's `fixes.md`.
- The make path drives the rounds through the existing repair loop; the skill
  path runs them as owned sub-agents, as the tutorial did.

`review-motion` stays as the human check; its questions gain the measured
answers from `gap.json` beside the reviewer's notes.

## 9. Gates

When a story uses a kit:

- the cadence, coverage and motion gates read the kit's `profile.json`
  instead of the format's shipped profile;
- a new **look** gate reads `look.json` and fails an area outside its range,
  naming the measure, the value, the range and the owner;
- a measure marked `unreliable` reports `not-checked` with its reason; it
  never passes or fails a render;
- the critic gets the area sheets and the kit's `fixes.md` traps.

Without a kit, nothing changes.

## 10. By video type

The loop is the same; the measures that matter shift.

| Type | Areas that decide it |
|---|---|
| Talking head and footage | Cut rhythm, punch-ins, caption treatment, B-roll share, grade (colour layer on footage), face framing |
| Product promo and demo | UI motion, cursor and zoom grammar, colour of the brand frame, type scale, cut rhythm to the music |
| Data explainer | Chart entry motion, type, colour per meaning, hold time per number |
| Animated story and explainer | Everything in §4: outlines, light by beat, depth, drawn proportions, camera micro-motion, script formula |
| Long form | The same per chapter, plus how often the look resets attention |

## 11. Entry points

| Command | Does |
|---|---|
| `style learn <folder>` | Measures a set and writes a kit (§4, §6) |
| `style calibrate` | Runs the calibration clips and marks measures (§5) |
| `style gap <project> --against <kit>` | One round of the gap report (§8) |
| `format show <id>` | Shows a kit's card, ranges, construction and fixes |
| `make "<prompt>" --style <kit>` | Builds with the kit's template, targets and gates |

The create-video skills gain a short "learned style" route in the quick path
that points to one reference page, so the SKILL.md stays under its size
limit.

## 12. Phases and PRs

| Phase | Lands | Done when |
|---|---|---|
| 0 | This RFC | Reviewed and merged |
| 1 | Calibration clips and `style calibrate`; the stillness measure fixed if it misses slow push-ins | Every existing motion measure passes its clips or is marked `unreliable` |
| 2 | Script layer: transcripts, beats with counts, pace and pause ranges, moves; format cards with counts | A set of 5 of our own explainers yields a card whose beat shares match a hand count |
| 3 | Look layer: colour, light by beat, outlines, depth, textures, drawn proportions; each with calibration clips | Each look measure passes its clips; a set of our own renders in two styles yields two distinct, stable `look.json` files |
| 4 | Motion layer: move classes and shapes at the full frame rate; construction class | Calibration passes; construction classes our own test set correctly |
| 5 | The kit on disk, `style learn`, precedence, `--style <kit>` | A kit learned from our own renders rebuilds a new topic that passes `style check` against it |
| 6 | `style gap`, area sheets, scores, owners, rounds on both paths; `fixes.md` | A render made in the wrong style closes to within range in at most 4 rounds on a fixture set |
| 7 | Look gate and kit-driven cadence gates; critic sheets and traps | A render outside a kit's outline range fails the look gate with the owner named |
| 8 | Novelty check and the kit look test in both paths | A topic already in the set is caught before the script |

Phases 2, 3 and 4 can run side by side after phase 1. Phase 6 needs 3 and 4.

## 13. Open questions

1. **Pivot phrases.** A two-word spoken pivot is a structural device, not
   content, but storing it is storing words. Keep only its function and
   count, or allow phrases of at most three common words?
2. **Reference frames in sheets.** Showing reference frames beside ours on
   the person's machine is what makes the gap visible. Is that within
   "measurements only" if nothing is written to disk, or should sheets show
   only our frames with measured overlays?
3. **Cost.** Every-frame measuring of 20 references is minutes of local
   compute, and four gap rounds are four renders. Should rounds render only
   the shots an area's gap touches?
4. **Builds LaunchClip lacks.** The tutorial's style needs drawn figures
   lit inside a 3D world with an outline pass and lens blur, which no module
   draws today. Does that module come before `style learn`, or does `style
   learn` ship first and report it as `unsupported`?
5. **Sets of one creator.** Learning from one creator's videos teaches their
   habits as rules. Should a kit warn when a set comes from fewer than three
   creators?
