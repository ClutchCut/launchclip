# `make` and the create-video skills: one library, one set of rules

There are two ways to make a video. On the skill path a coding agent follows
a create-video skill (one flavour renders with HyperFrames, one with
Remotion) and does the planning itself. On the make path
`launchclip make "<brief>"` plans with its own prompts. A user gets the same
library, the same rules and the same gates either way. This page says how
that is kept true, where the paths differ on purpose, and what is still
open. The RFC that brought `make` up to the skill is kept below.

## How parity is kept

Both paths read one registry and one set of rule text.

| What | One source | Make reads it as | The skills read it as |
| --- | --- | --- | --- |
| Modules, their params, variants and events | `knownModules()`, `moduleCatalogue()` | the "Modules" section of `planningPrompt()`; the long-form director's catalogue | `references/storyboard-modules.md`, generated |
| Presenter effects and lights | modules that `needs: ['subject']` | offered to a footage-led plan whose presenter can be cut out | `references/subject-effects.md`, generated |
| Rules: contract, lanes, clip-led footage, script beats, motion, guardrails, anchors, safe zone, captions, cover, effects, layouts | the `…Lines()` functions in `kit/core/planning-prompt.mjs` | sections of `planningPrompt()` | the same sections of `storyboard-modules.md` |
| Phrase to module | `PHRASE_MODULE_TABLE` | "Phrase → module" | the same table |
| Direction map, cadence profiles, long form, script formats, skeletons | their `…Reference()` functions | their prompts | generated references |
| Code | `kit/core`, `kit/hyperframes`, `kit/remotion`, `src/scripts` | imported | copied into each skill by `npm run skills:sync` |
| Gates on the result | `runFinish` (`src/finish.js`) | `make` calls it | `launchclip finish`, which both flavours require |

Tests fail when any of this drifts:

- `test/planning_prompt.test.js`: every module is in the prompt at every
  tier and in the generated references; every presenter effect has its row
  and params in `subject-effects.md`; every rule section of the planner
  prompt is in a skill reference or on a short list that says where the
  skill path gets it instead; every transition, caption preset and position,
  effect, plate, world, grammar, footage layout and ambient level is named
  in both.
- `test/module_schemas.test.js`: every `{"module": …}` example in the skill
  sources and the CLI skill names a registered module and passes
  `validateModuleParams`.
- `test/skills_sync.test.js`: the generated skills match `skills-src/` and
  the kit, including a copy left behind after its source was deleted.
- `test/fx.test.js`: `launchclip fx` builds the scene of every footage
  parity fixture, so a new overlay, light or presenter effect with a fixture
  is checked there too.

A new module needs nothing by hand on either path: register it, run
`npm run skills:sync`, and both paths have it. A new rule section in the
planner prompt fails the test until the reference has it.

## What each path can reach

Counted on 2026-11-29, after the footage overlays and the presenter lights
landed.

| Capability | Total | Make | Skill, HyperFrames | Skill, Remotion | `launchclip fx` |
| --- | --- | --- | --- | --- | --- |
| Modules (14 editorial, 153 catalogue; 95 with variants) | 167 | 167: 148 in every plan, the 19 presenter effects in a footage-led plan with a usable presenter | 167 | 167 | any by id; inserts cannot be made |
| Transitions | 32 | 32 | 32 | 32 | none |
| Caption presets, positions | 21, 8 | all | all | all | `--captions <style>` |
| Effects (VFX layer) | 50 | 50, when the brief or style asks for effects | 50 | 50 | none |
| Backdrop plates, worlds | 25, 28 | all | all | all | none |
| Motion grammars, footage layouts, ambient levels | 6, 6, 4 | all | all | all | none |
| Looks, grades, finish passes, backgrounds | 18, 7, 10, 26 | through the style pack only | through the style pack only | the same | `--style` |

The two skill flavours carry the same generated references and the same
`kit/core` copies, so they cannot differ in what they offer.

## Differences on purpose

- **Long-form `make` offers no presenter effects.** It has no recording, so
  its director is given the 148 modules that need no presenter.
- **Effects are opt-in in the planner prompt.** The prompt carries the VFX
  section only when the brief or the style asks for effects; the reference
  always has it, marked opt-in.
- **Looks, grades, finish passes and backgrounds belong to the style.** No
  planner or reference lists their names. Both paths set them with a style
  pack (`launchclip style generate --look …`), and `story validate` names
  the accepted values when one is wrong.
- **The planner's own checks run only when a model plans.** `story plan`
  and `make` check the plan for card count, list order, featured assets,
  minimum shots, the tier, clip share and reading time, and rewrite
  repeated cards. A hand-written storyboard meets the same rules as text in
  the reference, and then the same gates in `finish`.
- **A failed gate exits 2 from `make` and 0 from `finish`.** `make` is the
  headless entry, so its exit code is the verdict. `finish`,
  `story validate`, `layout-check` and `cinematic-check` report `status`;
  `references/cinematic-production.md` says to read it.
- **The final render.** The skills require the user's approval before
  `--quality high`. `make --quality high` is the user asking for it.
- **The readiness receipt.** The skills end on `launchclip cinematic-check`
  (receipts, the renderer's own check, a `ship` verdict from the critic).
  `make` runs its critic and repair rounds inside the run and does not write
  `CINEMATIC-READINESS.json`.

## Open

Found by the 2026-11-29 audit and not fixed there.

1. **The skills still describe renders that skip `finish`.**
   `skills-src/renderers/*/render.md` and "draft" in
   `references/cinematic-production.md` give a direct renderer command with
   `master-loudness.mjs`. A video rendered that way has passed no gate. The
   quick path and the review rules say `launchclip finish`.
2. **`cinematic-check` checks less than the skills say.** It validates
   rendered candidates, the evidence manifest and the critic's citations
   only for a story marked `phase: 2`; the skills never say to set it, and
   `standalone-remotion.md` says every storyboard project is phase 2. It
   reads none of the Markdown planning files `SKILL.md` lists as expected.
3. **Script checks.** Short `make` repairs the script once and then only
   warns; long-form and footage-led `make` run no script check. The skills
   name `launchclip script check`, which exits 1, in the runtime reference
   but not in the quick path.
4. **`make` with no model that can see has no critic.** It ends
   `ready-for-review` with exit 0. The skill path cannot reach `ready`
   without a `ship` verdict.
5. **Sixteen modules have no phrase row**, so nothing suggests them from a
   line of script on either path, though both list them: `set-prop`,
   `stacked-bar`, `radar-chart`, `sparkline`, `ticker-tape`, `percent-fill`,
   `polaroid`, `torn-paper`, `tape-note`, `ribbon`, `channel-watermark`,
   `layer-stack`, `sprout`, `illustration`, `hand-drawn`,
   `audio-visualizer`.
6. **`launchclip fx` cannot make an insert**, so a card too wide to sit
   beside the presenter has no way onto a clip through it.
7. **`references/animation.md` names `cinematic-check` with no renderer**
   for both flavours (it is generated from `src/animation_paths.js`).

# RFC: `make` at parity with the create-video skill

## Why

The create-video skill and `launchclip make` should produce the same quality
of video from the same brief. When this RFC was written they did not. A 5-minute `make` news
explainer came out as about 85% centred text cards over one backdrop, with a
hedging, padded script; the same kind of video made through the skill, with an
agent as director, reads and looks far better.

The difference is not mainly the model. It is what the model is allowed to
decide. In the skill the agent is the director and the critic. In long-form
`make` the model writes words and rules decide everything else.

## Where the paths differ

As of 2026-11-29, with the phases below landed.

| Skill step | Short `make` | Long `make` |
| --- | --- | --- |
| 1. Brief and evidence: sources read, claims frozen in `EVIDENCE.md` | research notes from a web search; primary sources and captures with `--research on` | the same |
| 2. Concept and story: skeleton, five concepts judged in a fresh context, an edited story, then the script | the same tournament and story (`--concepts off` skips it); a failed stage falls back to one script pass with a warning | the same, with the outline derived from the story |
| 3. Voice: the script resized to the measured take | a resize pass that only trims | the same per chapter; a short chapter is kept short |
| 4. Direction map, then storyboard: the model picks a treatment per line, then a catalogue module per scene | the model writes both, with repair passes | the model picks every clause's card per chunk; the rule-made card is the fallback (`--long-form-visuals rules` keeps the old path) |
| 5. Candidates for the opening and one risky transition, scored from pixels | two openings and one transition, from stills (motion videos only) | none |
| 6. Draft render with gates | same | same |
| 7. Fresh-context critic, then repair of the smallest responsible scene, up to three passes | critic and up to three repair rounds, when the model can see | the same, re-directing the chunks that hold the named scenes |
| 8. Gate: `needs-repair` after three passes is reported, not delivered | exit 2 (`--allow-needs-repair` exits 0) | the same |

The beat director's fallback (`decide` in `kit/core/beat-director.mjs`) is
where the text comes from: a clause with no number, date, list or capture gets
its own line as a `motion-title`, `kinetic-words` or `concept-card`, or holds
the card already on screen. Hedged prose has few facts, so nearly every line
falls through to typography.

## The plan

Each phase is one or two small PRs, measured against the skill on the same
briefs (see "Measuring parity").

1. **Model-directed long form** (landed). The beat director keeps the clock: clauses,
   shots, plates, camera and the cadence gate. One model call per ≤ 180 s
   chunk then picks every clause's card, as the skill's director does: any
   catalogue module and its params, or a hold on the card before. The
   director's rule-made card stays as the per-clause fallback, for a choice
   the module rejects or that names a file the video does not have. Directed
   chunks need no copy pass; `--long-form-visuals rules` keeps the old path.
2. **Critic, then repair.** The critic's findings name scenes; a repair pass
   re-plans those scenes only (storyboard planner, same chunk context), the
   affected scenes re-render, and the critic runs again, at most three passes.
   After three, the result is `needs-repair` and an app must not present it
   as finished.
   *Landed:* three rounds by default (`--critic-repairs`); long form
   re-directs the chunks that hold the named scenes; `launchclip make` exits 2
   for a `needs-repair` video (`--allow-needs-repair` exits 0). The animation
   path also exits 3 for `awaiting-approval` and 4 for `ready-for-review`
   (`makeExitCode` in `src/cli.js`).
3. **Concept and story.** Before the script: an angle, five concepts judged in
   a fresh context, the chosen story edited for retention, then the script.
   Long form keeps its chapters, but the outline comes from the story.
   *Landed:* `make` runs the concept tournament and the retention story that
   `produce` already had (`src/make/concept_story.js`), writes `CONCEPTS.json`
   and `STORY.json`, and writes the script on the story. A long video's story
   is a spine of at most three minutes; the outline is derived from its
   beats. `--concepts off` keeps the one-pass script. The skill also writes
   `ANGLE.json` before its concepts; `make` still finds the angle in the
   script pass.
   *Made to succeed on a bare prompt:* the story's claims must cite evidence,
   and a one-line prompt is all a bare `make` has, so the evidence also
   carries a `general-knowledge` item (what is widely taught about the
   subject; never a figure, a date, a name or a quote). The writer and the
   editor are given the checker's structure rules for the duration up front
   (`storyStructureRules`), tooling sets what a story or a judgment repeats
   from itself (the joined text, the pace, the timings, the winner's id), a
   repair is handed each failure word for word, and no call of the stage
   starts after 300 s (`CONCEPT_BUDGET_SECONDS`).
   *The script fits and ends on its call to action:* the word ceiling is
   stated as a hard limit, a narration over it is cut by whole sentences
   (`fitWordBudget`: the hook, every beat and the call to action stay), and
   `call_to_action` is a required field: a narration without one ends on it,
   or on a plain one (`ensureCallToAction`). "Save this …" counts as a call
   to action in the script checks, and a take that runs short is checked at
   the rate it was spoken at (`takeClock`).
4. **Length is a ceiling.** A chapter shorter than its slot is not padded; the
   video runs shorter, or the outline gives the time to the chapter with more
   material. No resize pass that adds words.
   *Landed:* the resize pass only trims a take that runs over; a short take
   or chapter is kept. Tooling no longer stretches an outline to the
   duration, a short chapter's spare seconds go to the later chapters with
   the most facts, and every script and chapter prompt states the ceiling.
5. **Primary sources and captures** (landed, opt-in with `--research on`). Research prefers the source of a claim
   (the company's announcement, docs or pricing page) over aggregator posts,
   drops a story with no primary source, and never names an aggregator in the
   narration. The pages used are captured, so the director can show them
   (`excerpt-window`, `media-window`, `evidence-clip`), and the companies'
   logos join the inventory (`logo-row`, `brand-lockup`).
6. **Candidates.** The opening and one risky boundary render as candidates
   from the pixels, as the skill does, before the draft.
   *Landed for short motion videos:* a second opening designed in a separate
   call that never sees the first, and a different kind of move at the
   riskiest transition in the first 30 seconds. Each candidate is three
   stills from the project's renderer, scored from the frames on the skill's
   ten fields; the winner goes into `storyboard.json` and the receipt is the
   skill's `qa/rendered-candidates.json`. *Not yet:* long form (its
   storyboard comes from the beat map, which a candidate would have to
   change) and footage-led videos. Stills show a move at three points inside it
   but not the motion itself; the skill may use encoded clips.

The model matters most in phases 1 to 3. `make` already takes an Anthropic
key; a stronger model there is a configuration choice, not a code change.

The critic needs a model that can see. The Anthropic adapter used to send
text only, so a run with only `ANTHROPIC_API_KEY` never ran the critic and
ended `ready-for-review`. *Landed:* the adapter sends the contact sheets as
image blocks, so the critic and its repair rounds run by default there too.

## Measuring parity

A fixed set of briefs (a news roundup, a product explainer, a research topic;
one short and one long each) runs through both paths. Per video, from the
storyboard and the critic sheets:

- module variety (distinct modules per minute) and the share of typography
  modules (`motion-title`, `kinetic-words`, `concept-card`, `glass-word`,
  `icon-row`, `object-card`);
- cuts and visual events per minute against the cadence profile;
- held or repeated cards in a row;
- the critic's verdict and blocking findings;
- script checks: hedging phrases, meta-narration ("one of four stories"),
  repeated facts.

`make` is at parity when every metric is within 15% of the skill's on the same
brief, and its typography share is at most 30% for a news or research video.

### The harness

`npm run eval:make-parity -- <make-project> <skill-project> --kind news`
(`eval/make-parity.mjs`) computes these from two finished projects and
prints the comparison. It reads each project's `storyboard.json`,
`NARRATION.json` (or `SCRIPT.json`, or `SCRIPT.md`) and `qa/critic.json`,
so it runs offline and renders nothing.

- A metric passes when it is within 15% of the skill's, or on the better side
  of it: fewer hedges than the skill is not a miss.
- Both videos are judged against one cadence profile (`--format`, else the
  one the make video's length and shape imply).
- A held card is a base scene on screen longer than the profile's longest
  static run with no state of its own. A repeated card has the module and
  the words of the card before it.
- Script rates are per 100 words, so a short and a long script compare. A
  repeated fact is a figure stated in more than one sentence, or a sentence
  that says what an earlier one said.
- `--kind news` or `--kind research` adds the 30% typography ceiling.
- A project with no critique or no script leaves those rows `n/a`; they do
  not count for or against parity.
- `--json` prints both projects' metrics; `--strict` exits 1 when make is
  not at parity. With one project it prints that project's metrics.

With no arguments it runs on the fixture pair in
`eval/fixtures/make-parity`. The fixed set of real briefs is not in the repo
yet: each needs a keyed run through both paths.

## Non-goals

- Changing the skill. It is the reference.
- Removing the beat director. It remains the deterministic validator and the
  fallback that keeps a video from failing.
