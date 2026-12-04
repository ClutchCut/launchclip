# RFC: Formats catalogue — format × editing style × hook

Status: draft, open for review
Date: 2026-12-02
Builds on: [VIRAL_FORMATS_RFC.md](VIRAL_FORMATS_RFC.md) (library skeletons),
[SUBJECT_EFFECTS_RFC.md](SUBJECT_EFFECTS_RFC.md) (the subject matte),
[COLLECTIONS_RFC.md](COLLECTIONS_RFC.md) (recipes),
[KIT_CONTRACTS.md](KIT_CONTRACTS.md) (lanes)

## 1. Summary

The gallery shows what LaunchClip *can draw*: modules, looks, transitions,
characters. It does not show what a finished video *can be*. Someone new
asks "can it make one of those videos where the person is cut out over the
footage?", and today no page answers that.

Kallaway Marketing has one of the strongest results records in short-form. Its
structure separates the decisions most people blur together. We adopt the
same separation, in our own words:

- **Topic and angle** come first and matter most. A strong topic survives
  almost any format; a weak one survives none.
- **Format**: the story structure. "A vs B", "myth vs fact", "3 things
  to check". What the argument is.
- **Hook**: the first seconds, in three parts that must agree: the
  **visual** hook (what the first frame shows), the **spoken** hook (the
  first line) and the **text** hook (the words on screen). Most of the
  effort goes here.
- **Editing style**: how the screen is laid out. "Talking head", "cutout
  over footage", "split screen", "faceless". What is on screen.
- **Series**: a repeatable combination of the above that a channel runs
  again and again.

Short-form analysis tools file videos under "story structure" and "visual
layout" as separate tabs, with visual hooks as a third set. Vendor
listicles that merge them ("voiceover and B-roll" next to "mythbusting")
produce lists that cannot be combined. Any format should work with any
editing style.

**The person never needs this vocabulary.** Someone typing "make a video
about my camper's payload", with no idea what a hook or an A-roll is, must
get the same quality of decisions as an expert who names all of it. These
are LaunchClip's decisions, made and checked by the tool (§6). The person's
words can steer them but are never required.

LaunchClip already has the format axis: the library skeletons and script
formats. It has half of the editing-style axis: lanes and profiles. It has
one third of the hook: the first-frame rule. This RFC:

1. Names the **editing styles** as first-class data (`kit/layouts/`), each
   saying what it needs (a recording, a matte, a source clip, a screen
   capture) and which lane renders it.
2. Puts user-facing **format names** over the existing skeletons and script
   formats, without renaming their ids.
3. Makes the **hook** a three-part object the script writer and the art
   director fill together, checked for agreement.
4. Has the planner **choose all three by itself** from the topic and what
   the person has to work with, in plain words.
5. Ships **starter recipes**. A recipe is a format, an editing style, a hook,
   a look and a profile packaged together, with a rendered example. The
   studio gets a **Formats** page that plays them.
6. Lists the missing editing styles in build order. The first is **Cutout
   presenter**, which unlocks four of them.

No paid API. Catalogue entries are data; examples render locally.

Naming note: in the UI the axis is **Editing style**, the field
practitioners' word. In data it is `layout`, because "style" already names a
look (colours, fonts, motion) in the gallery and in style packs.

## 2. Goals and non-goals

Goals:

- Answer "what kinds of video can it make?" in one page, with a playing
  example for each.
- Plain names first, slang as searchable aliases ("yap", "greenscreen",
  "faceless" find the right entry).
- Any format × any layout the kit can render; the catalogue says when a
  pair is blocked and why.
- Start a video from a recipe in one tap: "make this, about my topic".

Non-goals:

- Copying anyone's catalogue. Names here are common usage; definitions are
  written fresh. Examples are our own renders, never someone else's videos.
- Trend tracking or view predictions. A recipe raises the floor; it promises
  no views (same rule as [VIRAL_FORMATS_RFC.md](VIRAL_FORMATS_RFC.md) §7).
- Long-form structures (chapters, cold opens). Short-form first; open
  question §11.

## 3. Formats (story structure)

User-facing names over what exists. A format is a **name, aliases and a
definition**; the beats live in the skeleton or script format it points to.
Where nothing exists yet, the row says so and the format is listed as
`planned`, not offered.

| Format | Definition | Aliases | Backed by today |
|---|---|---|---|
| Breakdown | Takes one thing apart and explains how it works. | explainer, deep dive | `explainer`, `data-explainer` |
| Listicle | A counted set of points, in order. | list, "N things", countdown | `countdown`, `stakes-list` |
| Tutorial | The steps to do one task, in order. | how-to, walkthrough | `tutorial`, `how-its-made` |
| Case study | One real example: what happened and why. | teardown | `case-study` |
| A vs B | Two options compared on clear criteria. | versus, comparison, matchup | `versus`, `fair-test` |
| Tier list | Several items ranked against each other. | ranking, best to worst | `countdown` (variant) |
| Levels | The same thing at rising levels of cost or skill. | "$1 vs $100", tiers | `levels` |
| Scale | An abstract number made concrete. | "if X were Y", "$1 a second" | `dollar-a-second`, `if-it-were` |
| Myth vs fact | Names a common belief, then corrects it. | mistake, mythbusting | `myth-check`, `misconception-first` |
| Hidden cost | The thing nobody tells you about X. | nobody tells you | `nobody-tells` |
| Problem and solution | A pain, then the fix. | pain and fix | `call-out-pas` |
| Before and after | A change between two states. | transformation | `before-after`, `before-after-bridge` |
| Q&A | Answers one real question from the audience. | FAQ, reply to comment | `question-answer` |
| Personal story | A first-person story with a turn. | storytime, epiphany | `story-spine`, `last-time` |
| Scenario | Walks the viewer through a situation. | POV, "imagine this" | `pov` |
| About us | Who the maker is and why it matters. | about me, origin story | `launch` (partial) |
| Reaction | Responds to someone else's clip or claim. | response, stitch, hot take | `reaction` (a clip in the corner needs the §4 Reaction layout) |
| Challenge | Sets a test with stakes, shows the result. | experiment, "I tried X" | `challenge` |

Notes:

- **Skeleton and script-format ids do not change.** `kit/formats/catalogue.json`
  (data only) maps each name to its ids; `launchclip skeletons list` gains a
  `--by-format` view.
- **Series is not a format.** A recurring series is a recipe saved in a
  collection ([COLLECTIONS_RFC.md](COLLECTIONS_RFC.md)).
- **Skit** and **Day in the life** depend on what is filmed, not on structure
  the tool can supply. They stay out until someone asks.

## 4. Editing styles (what is on screen)

Shown as **Editing style**, stored as a layout in `kit/layouts/<id>.json`:

```json
{
  "schema": "launchclip.layout.v1",
  "id": "cutout-presenter",
  "title": "Cutout presenter",
  "aliases": ["greenscreen", "green screen", "cutout", "visual greenscreen"],
  "definition": "You, cut out of your room, over visuals that change behind you.",
  "needs": ["recording", "subject-matte"],
  "lanes": ["footage"],
  "aspects": ["9:16", "1:1", "16:9"],
  "status": "planned",
  "pairs_with": ["motion-graphics", "faceless-footage"],
  "example": "examples/recipes/cutout-presenter-a-vs-b/"
}
```

`needs` is what the person must supply. The planner offers a layout only
when its needs are met or can be captured. The storyboard's capture list
reads it, so a cutout recipe asks for "you, to camera, plain wall behind".
`status` is `ready`, `partial` or `planned`, and the Formats page shows it.

A style named in the prompt by title or alias pins it (`src/editing_style.js`):
`make` records it as `story.editing_style` and plans against the style's own
cadence profile, and `launchclip skeletons choose` reports the same choice
for the skills. Its `edit` block (pace, busyness, motion, sound) is the
binding spec the tool applies and checks.

| Layout | Definition | Aliases | Needs | Status |
|---|---|---|---|---|
| Talking head | You to camera, captions, little else. | A-roll | recording | ready (`short-talking-head`) |
| Plain yap | One unbroken phone take, a short white label, small plain captions, nothing else. | yap, room yap, car yap, one take video | recording | ready |
| Talking head edit | You to camera, cut with B-roll, graphics and zooms. | hybrid, A-roll + B-roll | recording | ready (`short-talking-head` with cutaways) |
| Cutout presenter | You, cut out, over visuals that change. | greenscreen, cutout | recording, matte | **planned**: matte exists (`src/subject`), layout does not |
| Notes presenter | You, cut out, over a page, article or screenshot you talk through. | article greenscreen, notes greenscreen | recording, matte, a page | ready (`page-scroll` behind the cutout; recipe `notes-breakdown`) |
| Split screen | Two panels: you and the subject, or two things compared. | duo, side by side | recording | ready (`split-screen-reel`) |
| Reaction | You, cut out, reacting to a clip that plays above you and pauses on your lines. | duet, stitch, react, PiP | recording, matte, source clip | ready (`reaction-clip` behind the cutout; rights rule §7; recipe `reaction-myth`) |
| Podcast clip | An excerpt of a conversation, the crop following who speaks. | clip, interview clip, podcast | recording with 2+ speakers | ready (`short-talking-head`; `subject speakers` + `subject follow`) |
| Faceless footage | A voice over real footage, no presenter. | faceless, B-roll, editorial | footage | ready (footage lane, `product-demo`) |
| Motion graphics | A voice over kinetic text, diagrams and charts. | faceless animation, kinetic type | nothing | ready (`short-motion`, `explainer-motion`) |
| Animated explainer | Drawn scenes or characters tell the whole story. | cartoon, animated story | nothing | ready (`animated-explainer-reel`, `story-characters`) |
| Screen recording | A screen capture, with voice or captions. | screencast, UI walkthrough | screen capture | ready (`ui-explainer-reel`, `ui-steady-reel`) |
| Paper diorama | Printed paper cut-outs on a moving camera. | stop motion, papercraft | nothing | ready (`paper-diorama`) |

Layouts **stack**: a recipe names one primary layout, and scenes may switch.
A talking head edit that cuts to motion graphics for its proof beat is the
normal case. The storyboard card shows the scene's layout.

### 4.1 Common names mapped to layouts

| What people ask for | Layout |
|---|---|
| Faceless editorial | Faceless footage |
| Talking head with cutout | Cutout presenter |
| Animated talking head with cutout | Cutout presenter, motion-graphics scenes behind |
| Faceless animation | Motion graphics |
| Clean editorial with lots of footage | Talking head edit (with you) or Faceless footage (without) |
| Fully animated explainer | Animated explainer |
| Reaction video | Reaction layout + Reaction format |

### 4.2 The edit spec: cadence, busyness, motion and sound (decided 2026-12-02)

A written rule does not make an agent follow it. The first starter examples
showed this. They were written by hand with no camera, no sound and a flat
background, and nothing stopped them. The kit already had every piece:

- motion grammars (editorial, snappy, smooth, playful, documentary, cinematic);
- feels (kinetic, snap, steady);
- camera modes and zoom kicks;
- transitions such as whip, push-blur and dot-wipe;
- the sound kit, the pace bands and the pace check.

What was missing was a binding. These were optional fields on a story, the
pace bands were unmeasured seeds (a 1 s still allowed in motion graphics,
about 20 changes a minute), and nothing tied them to the kind of video.

**Cadence belongs to the editing style, not the format.** Motion graphics is
fast whether it runs an A vs B or a Scale. The format only places the peaks:
a denser hook, the key shot, the share beat. Length and platform scale it
through `energy`.

Each editing style carries an `edit` block in `kit/layouts/<id>.json`:

```json
"edit": {
  "energy": "high",
  "pace": { "per_min": {"min": 30, "target": 45, "max": 90}, "hook_window": 3, "hook_events": 4, "hook_ratio": 1.3, "gap_warn": 1.5, "gap_fail": 3, "max_still": 0.3, "cuts_on_beat": 0.6 },
  "busyness": { "min_elements": 4, "type_sizes": 3, "background": "mesh" },
  "motion": { "grammar": "snappy", "grammars": ["snappy", "playful", "smooth"], "feel": "kinetic", "camera": "cuts", "transitions": ["whip", "push-blur", "zoom"], "entrances": ["spring-scale-in"] },
  "sound": { "sfx": "every-hit", "music": "house" }
}
```

- **pace**: the pace check's own keys (`kit/core/cadence.mjs`), so the check
  reads them unchanged. The values are for `high` energy. `balanced` and
  `calm` loosen them: the rate falls to 0.75× and 0.5×, and the seconds grow
  1.35× and 1.8×.
- **busyness**: how much is on screen. This is the motion level (light,
  balanced, full) under another name. `background` may be a list of moving
  backgrounds; list only ones measured to keep still frames low.
- **motion**: the motion vocabulary. Bounce-in is the playful grammar's
  overshoot. A slow push is the cinematic grammar with the steady feel. Motion
  blur is push-blur. A roll is the camera's orbit. A brand style may change
  the grammar only within `grammars`. `treatments` may list camera
  treatments, `{name, feel, camera?}` (kinetic drift, snap cuts with kicks,
  world camera, locked-off with punch-ins).
- **looks**: so a style's videos do not all look alike, the tool picks one
  background and one treatment per video from the story's seed and title
  (`chooseLook`), and records them in `meta.look`, which pins them. `make`
  skips the looks the last three videos in the same parent folder used.
- **sound**: effects on every hit, on accents or none, plus the music genre.

A story names its style with `editing_style` (and, optionally, `energy`).
This is a separate field from `layout`, which is the footage layout and a
style pack's settings.

**How agents are made to follow it**, strongest first:

1. **The tool applies it, not the agent.** When a story loads
   (`readProjectStory`), the spec fills what the story leaves open: grammar,
   feel, camera, background, sound and the footage layout. A grammar outside
   the style's range is replaced. The spec is stamped on `meta.edit`.
   Leaving it out is no longer possible.
2. **Checks block the work.** The pace check, on the plan and on the render,
   uses the editing style's pace. The render check measures still frames from
   the pixels against `max_still`. A new edit check reports a grammar outside
   the range (error), transitions outside the vocabulary and sound turned off
   (warnings). `launchclip edit-check <project>` runs both on the plan and
   exits 1 on failure.
3. **A hook stops the agent in Claude Code.** The plugin's Stop hook runs
   `edit-check` on storyboards changed in the last three hours. A failing plan
   blocks the end of the turn once, with the findings. It never blocks twice,
   so nobody is trapped. Codex and other agents get the same check through the
   CLI, and the skills tell them to run it.
4. **An eval proves it.** The prompt-independence eval (§6) compares measured
   pace between plain and expert prompts.

Ownership: the numbers in each `edit` block come from measured reference reels
(`launchclip profile measure`), never from taste alone. The first two,
Motion graphics and Animated explainer, are tuned against a reference reel:
under 2% still frames, no hold over about 0.1 s, a camera move about every 3 s.

## 5. Hooks (the first seconds, in three parts)

The hook is three parts written together, not one line. The script writer
drafts the spoken and text parts. The art director picks the visual part.
A check makes sure all three tell the same story: the image shows what the
line claims, and the on-screen words sharpen the line rather than repeat it.
The first-frame rule of [VIRAL_FORMATS_RFC.md](VIRAL_FORMATS_RFC.md) §5 becomes
the visual part's floor.

`storyboard.json` (and `STORY.json`) gain:

```json
"hook": {
  "visual": { "kind": "subject-motion", "describe": "crash zoom onto the bathroom scale as the number jumps" },
  "spoken": { "kind": "curiosity-gap", "line": "One number on your bike decides if it's safe to ride." },
  "text":   { "kind": "claim", "words": "The number nobody checks" },
  "agree": "all three point at the one number"
}
```

Kinds, each with how it is checked:

| Part | Kind | Definition | Checked by |
|---|---|---|---|
| Visual | Subject motion | The first frame moves: crash zoom, whip, fast action. | motion energy in the first 0.5 s |
| Visual | Unusual image | An opening shot that does not fit the feed. | frame 0 is not a title card or a plain presenter |
| Visual | Pattern interrupt | A cut on a beat that breaks the scroll. | a cut within 1 s on a detected beat |
| Visual | The thing itself | The subject of the video, close and concrete. | the planned subject is in frame 0 |
| Spoken | Bold claim | A line that takes a strong position. | critic; needs evidence like any claim |
| Spoken | Curiosity gap | A line that withholds the answer. | the answer lands after 40% of runtime |
| Spoken | Personal stake | "You", and something the viewer stands to lose or gain. | second person in the first line |
| Spoken | Contrast | Two things set against each other. | both named in the first line |
| Text | Claim | The promise in 8 words or fewer. | on screen by 0.5 s, ≤ 8 words |
| Text | Question | The question the video answers. | on screen by 0.5 s |
| Text | Label | Names what the image shows. | on screen by 0.5 s |

The planner writes **three hook candidates** and the tournament judge picks
one ([VIRAL_FORMATS_RFC.md](VIRAL_FORMATS_RFC.md) §4.3), with an `agreement`
criterion added. Across a batch, the planner varies the hook kinds so ten
videos don't open the same way.

## 6. Chosen for you: quality that does not depend on the prompt

The person's prompt and skill set the topic. They do not set the craft.
`make`, the studio's New video and the skills run the same decision step
before the concept tournament, whether the prompt is "video about my
bakery" or a full brief:

1. **Topic and angle.** The existing `ANGLE.json` step: the crowded take, the
   subject inventory, three fresh angles. This gets the most effort, because
   topic matters most.
2. **What the person has.** Read from the project and the brief: a
   recording, footage, screen captures, nothing. If they have nothing, ask
   one plain question ("Will you be on camera?") or pick faceless.
3. **Format.** Chosen from the angle (`fits` on each format, as skeletons do
   today), so the story has a named structure the script writer follows.
4. **Editing style.** Chosen from what the person has and the format's
   needs. A to-camera recording defaults to talking head edit, or cutout
   presenter once it ships. Nothing to film defaults to motion graphics or
   animated explainer.
5. **Hook.** Three candidates in three parts, judged (§5).

What the person sees is plain words, never the field's jargon:

> **You, talking, cut out over pictures of the thing**: an "A vs B" with a
> bold opening line. *Change*

Each choice is a tap to change, and every option is shown as its example
playing. Experts can still name things in the prompt. "Greenscreen", "yap",
"tier list" and "crash zoom hook" all resolve through the aliases and pin
that choice. Naming them is never required.

**The bar is checked, not hoped for.** A prompt-independence eval in
`qa/` runs the same ten topics twice, once as a one-line naive prompt and
once as an expert brief. It compares the plans: format fit, hook agreement
and the judge's scores. The naive plans must score within a set margin of
the expert ones. A regression fails CI on the data and planning steps;
rendering is not needed for it.

The script writer and the art director also get the vocabulary in their
own prompts: the format's beats, the hook parts and the editing style's
rules. Then their output follows the structure even when the person never
asked for it.

## 7. Recipes and the Formats page

A **starter recipe** is a packaged example of a whole video, which the gallery lacks today:

```json
{
  "schema": "launchclip.recipe.v1",
  "id": "cutout-a-vs-b",
  "title": "You vs the alternative, cut out over the proof",
  "format": "a-vs-b",
  "layout": "cutout-presenter",
  "hook": ["text-claim"],
  "look": "clean-editorial",
  "profile": "short-talking-head",
  "aspect": "9:16",
  "duration": 40,
  "capture": ["you, to camera, plain wall, one take"],
  "example": { "video": "example.mp4", "poster": "poster.jpg", "brief": "Renting vs buying a camera for a one-off shoot" }
}
```

- **Example videos are not in git or the npm package** (decided 2026-12-02: 17 videos were 55 MB of an 84 MB package, and every re-render stayed in git history). They are files on the `examples-v1` GitHub release, listed with their sha256 and size in `kit/recipes/examples.json`. The studio fetches one the first time its card is shown, checks it and keeps it in `~/.launchclip/examples/<release>/`. Offline, a card plays its live preview. A render in the recipe's folder (`example.mp4`, ignored by git) wins locally; `node scripts/publish-examples.mjs` uploads the changed ones and updates the manifest.
- Built in: `kit/recipes/`. In a collection, the same schema
  ([COLLECTIONS_RFC.md](COLLECTIONS_RFC.md) recipes gain `layout` and
  `hook`).
- **Examples are LaunchClip's own renders**, made from generic briefs. Every
  presenter example uses a **stand-in presenter**, so no real person's face
  ships in the repo. That is the storyboard's stand-in, or a licensed CC0
  clip recorded in `PROVENANCE.md`. Real footage of a user never goes in an
  example.
- **Reaction** recipes play only a clip the user supplies and states they may
  use. The tool never downloads one. The source clip's on-screen share stays
  under the presenter's, and the review step says the rights are the
  user's call.

**The studio Formats page** (a new top-level entry in the sidebar, mobile
first):

- A grid of recipe cards. Each plays its example in place, muted, with the
  format, layout and hook as three small tags underneath.
- Filter chips for **Layout** ("with me", "faceless", "animated") and
  **Format**. Search matches aliases, so "greenscreen" finds Cutout
  presenter.
- `planned` recipes show greyed, with the reason ("needs the Cutout presenter
  layout").
- **Make this** opens New video with the recipe pinned. The person types the
  topic, and the storyboard shows what to film.

CLI: `launchclip recipes list|show <id>`, `launchclip make "<topic>" --recipe <id>`.
Skills: the create-video and shoot-block skills read the same files, so an
agent asked for "a greenscreen A vs B about X" resolves it the same way.

## 8. Build order for the missing editing styles

1. **Cutout presenter.** The matte exists (`src/subject`). Add a layout
   that places the matted presenter in a band, the lower 45% by default, over
   any scene module, with a soft edge shadow, on a 9:16 canvas. The scene
   behind can be a module, footage or a screenshot. This unlocks Cutout
   presenter and its animated variant, and is most of Notes presenter and
   Reaction.
2. **Notes presenter.** Cutout presenter over a page-scroll module, with
   highlight marks synced to the words.
3. **Split screen.** Two regions, top and bottom in 9:16 and left and right
   in 16:9. Either region holds the presenter, footage or a module.
   Built: `layout: "split-screen"` resolves to `stacked` or `split-left`/
   `split-right` sections that cut; a `clip` in the panel plays in it; two
   things compared is a `media-compare` scene with `layout: "insert"`. The
   layout check errors on a panel left empty over a second. Recipe
   `kit/recipes/split-a-vs-b`.
4. **Reaction.** Cutout or rounded-corner presenter over a supplied clip.
   The clip pauses and resumes on the presenter's lines. Includes the rights
   rule above.
5. **Podcast clip.** Speaker turns from the transcript, with the crop
   following the active face from the subject track. Needs diarisation,
   locally: open question §11.

Each is a normal PR with a layout file, the renderer change, a recipe with
its example and tests. Each also ships the layout check that its stand-in
example passes.

## 9. Gates

- **Layout needs met:** `make` refuses a layout whose `needs` are missing.
  It names what to capture, and does not quietly fall back to another
  layout.
- **Layout delivered:** `finish` checks that the planned layout is what
  rendered. For Cutout presenter, the matte is present and the presenter's
  share of the frame is within the layout's band. For Split screen, two
  regions are present.
- **Hook delivered:** the checks in §5's table, as warnings first.

## 10. Phases and PRs

1. **Data.** `kit/layouts/` covering the 12 rows above, with status and
   needs. `kit/formats/catalogue.json` holding format names to ids.
   `launchclip layouts list` and `skeletons list --by-format`. No behaviour
   change.
2. **Chosen for you** (§6), the biggest lever and with no new renderer:
   - the decision step in `make`, the studio and the skills;
   - the three-part hook in the script writer and the art director;
   - three hook candidates judged for agreement;
   - the prompt-independence eval in CI.
3. **Formats page and three ready recipes**, rendered with editing styles
   that exist today:
   - Motion graphics + Scale;
   - Faceless footage + Before and after;
   - Animated explainer + Personal story.
4. **Cutout presenter** (§8, step 1) with two recipes: Cutout + A vs B, and
   Cutout + Myth vs fact.
5. **Hook gates** as warnings, and hook variety across a batch.
6. **Notes presenter, Split screen, Reaction, Podcast clip**, one PR each.
7. **Planned formats**: Case study, Levels, Q&A, Challenge as skeletons.

## 11. Open questions

- **Stand-in presenter for examples.** Use the storyboard silhouette (honest,
  but it looks unfinished), or a CC0 clip (looks real, needs provenance)?
- **Local diarisation** for Podcast clip: which model fits the "no paid API,
  runs on a laptop" rule? **Decided (2026-12-02): no model yet; turns from
  the transcript plus voice features** (`launchclip subject speakers`,
  `src/subject/speakers.js`). The transcript the clip already needs is split
  at pauses and sentence ends; each stretch is described by its voice (the
  mean and spread of 12 MFCCs over its louder frames, so loudness does not
  count) and the stretches are grouped into the given number of voices
  (k-means). Why: it adds no dependency and no download, runs in about a
  second for a minute of talk, and the units it labels are the caption
  words, so a turn never splits a word. Podcasts put each person on their own
  microphone, which this separates well. Where two similar voices share a
  microphone it does not, so the agent checks the turns (they are a plain
  file) before the follow pass. The upgrade, when that matters: a
  speaker-embedding ONNX model (pyannote segmentation with a WeSpeaker or
  3D-Speaker embedding, both MIT/Apache and laptop-sized) on the
  onnxruntime the matte already uses, in place of the MFCC description;
  pyannote's own pipeline is ruled out because its models are gated behind
  an account token. Where the face is comes from the face track, which now
  keeps each person's head, left to right, when several are in view; a seat
  (left, right, centre) says which person a speaker is in a group shot.
- **Format names in the UI vs ids.** Show "A vs B" and keep `versus` as the
  id, or rename ids now while there are few users?
- **Long form.** Same three axes with chapters as a format, or a separate
  catalogue?
- **Where recipes live.** Studio sidebar entry "Formats", or a tab in the
  existing Library?
