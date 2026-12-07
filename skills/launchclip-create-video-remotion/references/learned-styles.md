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
   and the kit has no grade. `--only script|look|motion|sound` learns one
   layer of an existing kit again.

The kit is written to `$LAUNCHCLIP_HOME/formats/<id>/` (default
`~/.launchclip`) and stays on this machine:

| File | Holds |
|---|---|
| `card.json` | the script formula with counts: beats, moves, mode, ending, ranges, pace, length, aspect |
| `profile.json` | the cadence profile measured from the set |
| `look.json` | look, motion, acting and sound ranges with rule-or-habit counts (a rule in 90% of the set, a habit in 60%), the construction class, contradictions, and `unreliable`: the measures that failed calibration when it was learned |
| `template/style.json` | the style pack: palette, captions, the learned camera grammar (drift, creep, glides, cut, kicks), acting, grade and the trusted sound settings |
| `fixes.md` | traps (a generic list to start), fixes and corrected beliefs: read it before building |
| `PROVENANCE.md` | sources, rights, what was left out as unreliable; measurements only |

An unreliable measure never reaches the template; it is listed instead. Do
not argue with a range a measure marked unreliable read (measure-calibration.md).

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

A kit with no hand-held float (`drift: "none"`) renders with none: the
modules' hold drift stops too, unless a scene asks for it
(`ambient: {drift: true}`).

## Finding a kit

A name is looked up in the project (`.launchclip/styles/<id>/`, a kit copied
there keeps its `template/`), then the person's own (`~/.launchclip/styles`,
then `~/.launchclip/formats/<id>`), then community kits (`kit/community/<id>`),
then the built-in styles. Precedence is unchanged: a named style beats a
style pack, a reference's look, a format's own look and the fallback.

Not yet: `style gap` rounds against a kit, `style submit` to share one, and a
kit's own modules.
