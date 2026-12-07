# Learned styles

A learned style is a **kit**: what a set of 5–20 videos of one style share,
measured (script formula, look, motion, acting, sound), kept as a card, a
style pack and targets, and named in any prompt like a format card
(docs/LEARNED_STYLES_RFC.md §4, §6). Use it when the person points at a folder
of videos ("make it look and sound like these") or names a kit.

## Learn a kit

1. **The set.** One folder, 5–20 videos of one style (fewer gives a `thin`
   kit: habits read as rules). Rights stated: `own`, `licensed` or
   `public-statistics`. Put each video's word-timed transcript beside it as
   `<name>.json` (`NARRATION.json` shape or Whisper's), or pass
   `--transcripts <dir>`; with none, local Whisper runs (no paid call).
2. **Calibrate once** (about 40 s), so every layer reads the same report:
   `launchclip style calibrate --out style-calibration.json`.
3. **Learn:**

   ```bash
   launchclip style learn <folder> --id <id> --rights own \
     --format <format id> --layout <editing style id> \
     --calibration style-calibration.json [--base <folder of plain renders>]
   ```

   `--format` is from the formats catalogue (`launchclip format list`),
   `--layout` an editing style (`launchclip layouts`). `--base` is a few
   renders of the look you would build without the kit: the grade
   (`template/grade-<class>.cube`) takes that look to the set's. Leave it out
   and the kit has no grade. `--only <layer>` learns one layer of an
   existing kit again (any layer of `kit.json` with a learner).

The kit is written to `$LAUNCHCLIP_HOME/formats/<id>/` (default
`~/.launchclip`) and stays on this machine:

| File | Holds |
|---|---|
| `card.json` | the script formula with counts: beats, moves, mode, ending, ranges, pace, length, aspect |
| `profile.json` | the cadence profile measured from the set |
| `look.json` | look, motion, acting and sound ranges with rule-or-habit counts (a rule in 90% of the set, a habit in 60%), the construction class, contradictions, and `unreliable`: the measures that failed calibration when it was learned |
| `sfx.json` | the sound effects: families with rates and the library family or synthesis recipe that plays each, placement rules with counts, effects per minute by beat, ambience per place type (see Sound effects) |
| `template/style.json` | the style pack: palette, captions, the learned camera grammar (drift, creep, glides, cut, kicks), acting, grade and the trusted sound settings |
| `fixes.md` | traps (a generic list to start), fixes and corrected beliefs: read it before building |
| `PROVENANCE.md` | sources, rights, what was left out as unreliable; measurements only |
| `kit.json` | every layer `learned`, `gap` or `unreliable`, its file and the reason (The complete kit, below) |
| `story.json`, `shots.json`, `cast/cast.json`, `sets.json`, `sfx.json` | the story, shots, cast, sets and sfx layers, once each is learned |

**From a link.** When the person gives one video or channel link ("make one
like this"), the channel's best are the set:

```bash
launchclip style learn --from <link> --format <format id> --layout <editing style id> \
  [--count 10-20] [--calibration style-calibration.json] [--labels agent|model] [--keep-media] [--model provider:model] [--make "<topic>"]
```

A video's link resolves to its channel; the `--count` (15) videos furthest
above its usual views are fetched slowly into `$LAUNCHCLIP_HOME/sets/<id>/`,
learned with `--rights public-statistics`, listed with their links in
`PROVENANCE.md` and deleted (`--keep-media` keeps them). A 429 backs off and
stops; run the same command later and it resumes. Each video is transcribed
locally (Whisper) and broken down as `reference add` does, by `--model` or
the default for the key that is set, so the kit gets its beats and hook. With
no model key (`--labels agent`, the default then) you label the beats: the
command learns every other layer, keeps the media, writes `labels-needed.md`
into the set's folder and stops with `waiting-for-labels`, running no
`--make` (see Labelling a set). `--labels model` with no model learns the kit
with its beats `unreliable` instead; `--make` then fails and the command
exits 1 with the kit kept. Watch the link first to
pick `--format` and `--layout`. `--make` runs `make --style <id>` for
code-made layouts; for person-on-camera layouts it stops after the kit and
says so: then build on the skill path with the kit as the style.

An unreliable measure never reaches the template; it is listed instead. Do
not argue with a range a measure marked unreliable read (measure-calibration.md).

### Sound effects (sfx.json)

The sfx layer finds each video's effects (outside speech on the mix,
under words on what is left once the voice band is taken out), types them
with the SFX classifier into library families (whoosh, impact, ding,
click, pop, keystroke, boing, riser) with a confidence, and gives an
effect no family plays a synthesis sketch, marked `gap`. Each effect is
aligned to the nearest cut, camera move or on-screen action (a motion
burst) within 0.25 s, else a word start: a rule reads "a whoosh on 12/14
cuts, leading 2 frames". A `<video>.shots.json` beside a video (the story
and shots layer's) replaces the motion layer's cuts, moves and actions,
and names the places for the ambience beds.

With the kit named, `finish` places library effects by its cut and action
rules, and `style gap` checks the render's effects per minute (overall and
per family) against the set's (`effects_*` in the sound area).

Under a music bed the detector cannot tell an effect from a note (on our
own renders 1 detection in 11 was a planned cue), so a set with music
under the voice marks `sfx.effects` unreliable: its rules are kept as
`unreliable_rules` and neither placed nor checked. Read the counts; do
not build to them.

### Labelling a set

On the skill path you, not a paid model, label each video's beats and hook;
a model key only lets `make` do it unattended. The same breakdown file feeds
the same script layer either way. Open `labels-needed.md` in the set's folder:
it lists each video's transcript, frame strips (`hook.jpg`, the first three
seconds; `sheet.jpg`, the whole video), duration and breakdown file, and the
fields of `analysis` with their allowed values. For each video:

1. Read the transcript (`<id>.json`, word times) and look at both strips.
2. Fill in `analysis` in `<id>.breakdown.json`, leaving the rest as it is:
   `format`, `editing_style`; the hook's `visual`, `spoken` and `text` parts
   (each `{kind, …}` or null) with `agree` and `formula`; `script.strategy`
   and `script.beats`, each `{role, start, does}` in order, starting at 0 with
   the hook. Use the role names the paid breakdown is given, listed in
   `labels-needed.md` (`hook`, `setup`, `promise`, `mechanism`, `proof`,
   `rehook`, `escalation`, `payoff`, `closing_reframe`, `cta_or_loop`). A start is seconds inside the video, read from the
   transcript's word times or the strip.
3. Say what each part does, never its words: no sentence of the source, and
   `hook.spoken.line` as a short pattern, not the line. A field sharing 8 or
   more of the transcript's words in a row is refused.

Then check and finish:

```bash
launchclip style labels check <set folder>
launchclip style learn <set folder> --only script --id <id>
```

The check refuses a missing or malformed file, a beat outside the video or a
copied field, with the reason: fix those and run it again. The finish learns
the script layer into the kit (the card gains its hook and beats), adds the
sources to `PROVENANCE.md` and deletes the media unless `--keep-media` was
given. If `--make` was asked for, make the video yourself with
`launchclip-create-video` and the kit as the style (`--style <id>`).

### Story and shots

Pacing and look numbers do not carry a channel's story or its staging; two
more layers do, learned with the script layer from the same breakdowns:

- **`story.json`**: who the story is about (`named`, `typed`, `you`,
  `none`), where setup, conflict, stakes and reversal start, where the
  explanation lands (`payoff`, `twist`, `up-front`), the comic or tension
  moves (`comic-ladder`, `late-jolt`, `underdog-proven`, `dark-twist`) and
  the ending, each with its count in the set.
- **`shots.json`**: the staging, clause by clause, rolled up: staged ideas per
  minute (a new place, a new thing on screen or a new action; counted
  instead of cuts, which miss whip reframes and dissolves), literalness (the
  share of clauses that show what they name), places per video, the longest
  hold on one place and framing, and the camera grammar between places as
  runs of three with counts (`close → pull-out → travel`: close on the
  protagonist doing one thing, pull out to the wider world, travel without a
  cut to the next place).
- **`template/storyboard-skeleton.json`**: the story pattern as sections in
  order, with where each starts and how it is staged.

**Labelling them.** `labels-needed.md` lists each video's clauses (start and
end times) and clause frame sheets (`clauses-NNN-MMM.jpg`, one frame at each
clause's middle, 12 a sheet, left to right then down). Add to `analysis`:
`story` (`protagonist`, `setup`, `conflict`, `stakes`, `reversal` as seconds
or null, `explanation`, `moves`, `ending`) and `staging`, one entry a clause
in order: `{place, framing, shows, action, camera, transition, new_place,
literal}`. Name places by kind and reuse the same words for the same place;
`shows` lists kinds (`protagonist`, `boss`, `phone`), never names or lines.
Judge the camera against the frame before: the same set seen wider is
`pull-out`, another place reached without a cut is `travel`; one frame cannot
tell a cut from a whip, so the learn holds your transitions to the video's
hard cuts (a labelled cut with no frame jump becomes continuous, and a new
place reached that way a travel). Mark `literal`
false when the named thing is not in the frame. `style labels check` refuses
a wrong kind or a staging list that is not one entry a clause.

**Building with them.** Read the kit's `story.json` and the skeleton before
writing: write the script in the story pattern (the protagonist kind, the
beats in order, the explanation where the set puts it, its moves). Then
stage one idea a clause: each clause gets a new place, a new thing on screen
or a new action, and shows the thing it names (name the prop, set or cast
member in the scene's params so the check can see it). Move between places as
the grammar says, and hold no place and framing longer than the kit does.
`finish --plan-only` runs this as the `staging` gate when the story's style
is the kit: staged ideas per minute under the kit's p10, literalness under
its p10 (less 0.15) or a hold past its longest fails, naming the lines; a
missing camera pattern is a warning. A plan that holds two characters for
10 s while the narration names a robot and a brain fails all three.

## From a niche: which style wins

When the person names a niche ("what works for cooking shorts?") rather than a
set, let the niche's winners pick the styles:

```bash
launchclip style discover <niche> --rights public-statistics \
  [--links winners.txt | --videos <folder>] [--brand BRAND.md] [--make "<topic>"]
```

With `APIFY_TOKEN` set it searches the niche; with no key, give it the
winners yourself: `--links` (a link a line, then how many times its channel's
usual views it got) or `--videos` (ratios in `outperformance.json`). It
measures each video cheaply, groups those whose measures sit close, learns one
kit a group of 2 or more, and ranks the kits by median outperformance in
`DISCOVER.md`. A group no format card or skeleton fits is flagged as a **new
format**: say so, and check its kit's `--format` and `--layout` (taken from
the nearest card). With `--brand`, it names one kit for the brand and why;
show the person the ranking and that line, then build with that kit as below.

## The complete kit

A kit replicates a channel only when it carries every layer: script, look,
motion, sound, **story, shots, cast, sets and sfx**. `kit.json`
(`launchclip.kit.v1`) says, layer by layer, `learned`, `gap` or
`unreliable`, with the file and the reason. `style learn` ends its report
with the gaps.

**The stop rule.** `finish` (a storyboard whose `"style"` is the kit),
`make --style <kit>`, `style learn --from … --make` and `style gap` stop on a
gap or unreliable layer the story uses, naming it:

```
cast: no character style learned (not learned yet); run launchclip style learn <set folder> --only cast --id <id>, or pass --allow-gap cast
```

`cast` counts when the story has characters, `sets` when it has a set or a
world, the rest always. Never pass `--allow-gap` on your own: it builds that
layer from LaunchClip's defaults, which is how a video ends up matching the
numbers and looking nothing like the channel. Close the gap (learn the
layer, from a sharper set if a measure was unreliable, or build what it
needs), or ask the person and say what the defaults will look like. A kit
with no `kit.json` (learned before this) warns that its later layers are
gaps; learn it again (`--force`) before building with it.

The process, any channel: learn → every layer or a named gap → build from
the layers → close the gap.

### Story layer

Not learned yet.

### Shots layer

Not learned yet.

### Cast layer

Not learned yet.

### Sets layer

Not learned yet.

### Sfx layer

Not learned yet.

## Build with a kit

- **Skill path:** `launchclip format show <id>` for its beats, pace and
  length; set `"style": "<id>"` in `storyboard.json` and do not restate
  what the pack sets (camera, acting, grade, sound). Write the script inside
  the card's ranges (`script check --wpm <its rate>`). Read `fixes.md`
  first.
- **Make path:** `launchclip make "<prompt> (format card: <id>)"` or
  `launchclip make "<prompt>" --style <id>`: either brings the kit's card and
  its style.
- **Check without a render:** `launchclip finish <project> --plan-only`, then
  `launchclip stills <project> --measure` (motion, look and the style check
  against the story's style, on the live page). Render once on approval, then
  `launchclip style check <project> --against <id>`.

Shot mix, runs of one shot type, cut lead-in and spoken figures on screen: [shot-measures.md](shot-measures.md).

### Sets: the places a kit is built in

`sets.json` in the kit holds the set's places, measured from
full-resolution frames (texture energy, material count, haze, accent glows,
key position, value: pixel proxies, kept for checks and listed under
`sets.pixels` as uncalibrated) and from your place labels. When you label a
`--from` set (labels-needed.md, "Places"), also write `<id>.sets.json` beside
each video: `world` (`one` or `separate`) and each place with `from`, `to`,
`type`, `indoor`, `enters` (`start`, `travel`, `cut`), `layers`, `dressing`,
`time`, `key`, `glows`, `shafts`, `haze` and `figure` ([closest, widest]
figure height as a share of the frame height). `style labels check` checks
them; the finish step learns the sets layer from them (or run
`launchclip style learn <set> --only sets --id <id>` while the media is
there). With no labels, the places are `unreliable`.

It keeps place types with their share of places, rules (one world a video,
travel between places, indoor or outdoor, glows, shafts, reveal), ranges
(places a video, depth layers, dressing, haze, reveal heights, travel share)
and `picks`: toon-world `set` params, one a place type built in code. To
build in the kit's places, give each `toon-world` scene a pick's `set`
(toon-world.md, "Sets"), stand the cast at spot 0, open close, pull out
with `distance: "reveal"`, and travel to the next spot when the rules say
one world with travel.

A kit with no hand-held float (`drift: "none"`) renders with none: the
modules' hold drift stops too, unless a scene asks for it
(`ambient: {drift: true}`).

## Finding a kit

A name is looked up in the project (`.launchclip/styles/<id>/`, a kit copied
there keeps its `template/`), then the person's own (`~/.launchclip/styles`,
then `~/.launchclip/formats/<id>`), then community kits (`kit/community/<id>`),
then the built-in styles. Precedence is unchanged: a named style beats a
style pack, a reference's look, a format's own look and the fallback.

## Close the gap before the render

The first video the person sees should already be close to postable, so
close the gap from the plan before rendering (docs/LEARNED_STYLES_RFC.md §8).
Early rounds never render.

1. Plan, then measure against the kit (about 10 s):

   ```bash
   launchclip finish <project> --plan-only
   launchclip style gap <project> --against <id> --from-plan
   ```

   `qa/style-gap/` gets `gap.json` (each measure: ours, the kit's p10–p90,
   how far, the owner, what it reads, a fix; a 0–10 score per area and
   overall), `summary.md`, `brief.md` and `sheet.html` (our frames with the
   measures over them; no reference frame is ever written). An area is in
   range when 70% of its measures are (a kit's own videos land outside some).
   Audio and the finish pass (grade, shaders) read `needs-render` from the
   plan: they are not guessed.
2. **Rounds:** `launchclip style gap <project> --against <id> --from-plan
   --round <n>` (n = 1, 2, …). Each round applies the fixes the owner map
   makes mechanical (the kit as the style; the story's own look, camera and
   sound fields removed so the kit's apply; the voice's speed and the hold
   drift scaled toward the target; transitions counted to the kit's), plans
   again, measures, and keeps only what shrinks the gap: an area it left
   worse has its own fixes taken back. Stop at `within-range`, at a round
   with no progress or nothing mechanical left, or after 4 rounds.
3. **Act on `brief.md`.** It lists what needs judgement, by owner (look:
   backgrounds, module colours, light; camera: moves, transitions, scene
   lengths; sound: bed level, effects; script: the words). Change only that
   owner's storyboard fields, re-plan and run the next round. Do not chase a
   measure the kit marks `not-checked`.
4. **Render once on approval** (`launchclip finish <project>`). With a kit
   named in the story, finish runs the plan rounds itself, renders once,
   then measures the render; only the areas that needed a render (sound) get
   one more round, and only when it has a mechanical fix. What is left is in
   the finish report's warnings as `style gap (<owner>)`.

Every round, kept or undone, is appended to the kit's `fixes.md` with its
owners (kept fixes under Fixes, undone ones under Traps): read it before the
next story in that kit.

The make path does the same: `launchclip make "<prompt>" --style <id>` runs
the rounds inside its finish, so the person sees the closed result.

Not yet: `style submit` to share a kit.

## Write a kit module

When no catalogue module draws a part of the style (a character, a set, a
device such as a freeze-frame), the kit carries its own, in
`template/modules/<name>/` (docs/LEARNED_STYLES_RFC.md §10.0). A story that
uses the kit names it like any module (`"module": "<name>"`); both renderers
draw it from the same code, with no repo rebuild. The skill path writes
them; the make path only uses those a kit already has (whether it may
write them is RFC open question 7, undecided). Worked example:
`test/fixtures/kits/rimlit-stick/`.

- **`module.mjs`**: `export const schema` (JSON Schema for `params`, type
  `object`), `export function paint(ctx, f)` (a function declaration that
  paints one frame on a 2D canvas), and optional `helpers` (named function
  declarations, imported from the kit's `lib/` or `@launchclip/core`),
  `part` and `about`. `f` is `{t, duration, width, height, params, brand,
  modules}`: `t` is seconds into the scene, `modules` holds the kit's other
  painters by name, so one module can composite others.
- **Frame-pure**: everything from `f`. No `Math.random` (hash a seed), clock,
  timer, download, `window`/`document`, or state kept outside `paint`. The
  check paints each sample time twice, in reverse and in a fresh copy, and
  refuses a module whose frames differ.
- **`fixture.json`**: `{params, duration, times}`, params that pass the
  schema; it is both the purity sample and the parity render.
- **`template/parts.json`** (optional): `[{part, module} | {part, stand_in:
  "<catalogue module>"}]`. A stand-in is a labelled draft: `finish` warns
  `draft: …` and `style gap` lists it under "Draft: stand-ins".

Check, then close the gap:

```bash
launchclip module check <kit dir or id> --out qa/kit-parity  # contracts + both renderers, writes parity.json
launchclip finish <project> --plan-only
launchclip style gap <project> --against <kit> --from-plan
```

A module with no passing `parity.json` for its current code is refused when
the story loads (the reason is a style warning; the scene is not drawn), so
re-run `module check` after every change. Cute, rounded characters: no
squash, no hinge corners (bend limbs with a curve through the joint), no
jitter, every move eased slow-fast-slow. When two kits carry the same
module, `launchclip module promote <kit>/<name>` copies it into
`kit/core/kit-modules/` for every story; it must not import its kit's
`lib/` (inline those helpers first).
