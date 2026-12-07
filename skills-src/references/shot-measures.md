# Shot measures

What kinds of shot a style uses, in what mix, how long it stays on one kind,
where its cuts fall against the words, and whether the figures it says are
shown (docs/LEARNED_STYLES_RFC.md §4.3, §9). `style learn` measures them into
a kit's `look.json` (`motion.ranges`); `style check`, `finish` and
`stills --measure` check a story against them.

## The shot types

| Type | Read from a reference's pixels | Planned in our own story |
|---|---|---|
| `wide`, `medium`, `close` | how much of the frame the subject fills (under 35%, to 70%, over), **on a flat ground only** | a cast or toon scene's framing (`params.shot`, the camera's `distance`) |
| `title` | one to three lines of large type | `hook-title`, `kinetic-words`, `section-card` and the other title modules |
| `data` | four or more lines of text: a card, chart, UI or diagram | charts, stats, `ui-scene`, code, lists, flows and diagrams |
| `freeze` | a picture that does not change for half a second or more | none planned yet |
| `end` | a title or data card as the last shot | `end-card`, `cta`, `logo-sting`, or a last title or data card |

Over-the-shoulder, insert, 3D orbit, and a diagram told apart from data
have no measure: they stay `unreliable` and are never learned or checked. On
a drawn set or footage a reference's shot size reads as untyped (not wrong,
not counted): the kit's notes say what share of its shots were typed. A
type counts only when its `style calibrate` clip passes
(`motion.shot_type.<type>`).

## What a kit holds

- `shot_mix.<type>`: the share of each type per video (p10, p50, p90).
- `longest_run`: the most shots of one type in a row, per video.
- `shot_lead`: how far each cut comes before the phrase it illustrates, in
  seconds (positive: the cut leads; read from the cuts and the transcripts'
  phrase starts).
- Numbers on screen are **not** learned from references (no local OCR): it is
  listed as `numbers_on_screen` in `unreliable`. To make it a kit rule, add
  `{"id": "numbers.on_screen", "says": "every spoken figure is on screen", "rule": "rule"}`
  to `motion.rules` in the kit's `look.json`.

## The checks

With a kit (`"style": "<id>"`): the planned shot mix inside each type's
p10–p90 (warning), no run of one type longer than the kit's p90 (error: change
the framing or the kind of shot), the median lead-in inside the kit's range
(warning), and with the rule, every spoken figure on screen (error).

Without a kit, the `number-unseen` tell (finish's tells gate, `--plan-only`
and the storyboard check) warns when the narration says a figure ("forty per
cent", "$2.5m", "1,200") and no scene up from 0.5 s before the word to 1 s
after it shows that value, in its text or its params (a `count-up`'s `to`).
Small counts ("three things") are left out. Fix it on the plan: a count-up,
a label on the thing, or a card.
