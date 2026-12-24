# The fixed test set

One good video proves little. `npm run eval:briefs` makes the same ten briefs
several times and counts how often they come out right, so a change to the
engine, or a different model, is judged on results.

```sh
npm run eval:briefs                                        # what it would make; free, makes nothing
npm run eval:briefs -- --run --max-cost 20 --out runs/before   # makes them: PAID model and voice calls
npm run eval:briefs -- --score --out runs/after --baseline runs/before/report.json   # free
```

- **Models:** `--model openai:gpt-5.6 --model anthropic:claude-opus-5` makes a
  set for each. With no `--model`, make's own choice is used.
- **Size:** `--runs 3` is the default. `--only numbers,story` makes some of the
  briefs. `--plan-only` stops at the storyboard, which is cheaper and compares
  planning alone.
- **Make's own flags** go after a second `--`:
  `npm run eval:briefs -- --run --max-cost 20 -- --style bold-creator`.
- **Cost:** `--max-cost` is required. It stops before the next run once make's
  own estimates reach it; the run in flight finishes, so allow for one more.
  The same command carries on where it stopped.

## What it counts

| Column | What it says |
| --- | --- |
| usable | Runs to show as they came out: every check passed, no scene was replaced with a plain card or dropped, and the critic, if it ran, would ship it |
| every time | Briefs whose every run was usable |
| first try | Plans that passed their checks with no repair |
| replaced | Runs where tooling put a text card in place of a scene the planner could not make work, or merged it away (`MAKE.json` `repairs.fallbacks`) |
| critic ships | Reviewed runs the critic would ship |
| looks | Different styles across the set |
| changes/min | Scenes a minute, at the median |
| cost, seconds | Make's own estimates, at the median |
| by eye | The mean of the scores you give |

Watch the videos too: a check cannot tell a dull video from a good one. Put a
score from 1 to 5 for each in `<out>/scores.json`
(`{"default/numbers/1": 4}`) and score again. Give scores without looking at
which model made the video.

With three runs a brief, a set has 30 videos, so a few points either way is
chance. Look for a gap that holds across most briefs.

The briefs are in `eval/briefs.json`. When a kind of video goes wrong, add a
brief for it. Do not reword one: give it a new id, so old reports still compare.
