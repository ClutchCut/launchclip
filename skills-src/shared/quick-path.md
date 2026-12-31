## Quick path

The default is **storyboard first**, with two stops for the person: the
script, then a playable storyboard (about two minutes later). You render only
on approval. Details and a worked storyboard:
[references/storyboard-first.md](references/storyboard-first.md).
`launchclip <command> --help` prints any command's usage.

**Headless, no review** ("just make it", "no need to show me", or no agent
session): `launchclip make "<prompt>" [--assets <dir>]` writes the script and
storyboard with an API model and runs finish ("Make a video headlessly" in the
launchclip-cli reference). In a session with no key, run the steps below and
go straight from 5 to the render.

**Characters acting out a story** take the animation branch; a
narrated explainer with drawn characters stays here (`animated-explainer`). See [references/animation.md](references/animation.md) (`SCRIPT.json` with
speakers, `BIBLE.json`, the shot list, `ANIMATIC.json`; stop after the bible and
after the animatic). Headless: `launchclip make "<prompt>" --animation`.
**A format card** (`(format card: <id>)`): `launchclip format show <id>`; build
on its beats, hook and pace (`script check --wpm <its rate>`;
[references/skeleton-library.md](references/skeleton-library.md) step 2).
**A learned style** (a folder of videos to match, a link whose creator to match, a niche, or a kit's name): learn (`style learn --from <link>` for a link), or discover from a niche, build, close the gap from the plan: [references/learned-styles.md](references/learned-styles.md).
**Meeting deck (16:9):** [presentation workflow](references/presentations.md), not video or carousel. For a requested change to an existing deck, use the [targeted slide revision workflow](references/presentation-revisions.md).
**A carousel** (slides, not a video): `launchclip carousel make "<brief>"`;
rules in docs/CAROUSELS_RFC.md.

1. Make `.launchclip/agent-<slug>` and run
   `launchclip timings <project> --mark start`. In `BRIEF.md` record the
   audience, prior knowledge, intended change, proof, length, aspect,
   delivery and last image or sound. Skip questions the brief answers.
2. Compare two approaches in one sentence each. Choose one. Honor named
   formats, styles, scripts and references (`launchclip reference add <link>`
   for a remix). Otherwise run `launchclip reference auto --prompt "<prompt>"`.
   Borrow structure only if audience, evidence and pace fit. Otherwise
   build from the brief. Then pick skeleton and look. Hold for observation,
   show the check in a demo, delay a comic reveal and hold the reaction.
3. Budget with [script-formats.md](references/script-formats.md), allowing
   action, pauses and location sound. Write `audio.narration.text` in
   `storyboard.json` or use lines with gaps. End on the result or reaction
   unless an action is requested. Use the script stop in storyboard-first.
4. Run `launchclip voice <project>` (local Kokoro). Set `format.duration`
   to the take plus a short tail.
5. Write `DIRECTION.json` per [direction-map.md](references/direction-map.md);
   a vertical Short follows its *Short-form pace*.
   Map each section's `sequence` to scenes. Keep place, light, props and
   type hierarchy consistent. Change state within a scene where possible.
   Then select [modules](references/storyboard-modules.md) and a compatible
   `editing_style`. Anchor to `word:<text>` or `word:<text>#2`. Move to
   reveal, cut on a shift of attention and sync sound to its cause. Encode
   states, camera, transitions and `scene.sound` in the storyboard.
   Run `launchclip finish <project> --plan-only --music synth` for the
   player with captions, music and SFX. It records the storyboard time.
6. **Hand over, then stop.** Run `launchclip studio .` in the background:
   it joins the studio already running (one per machine) or starts it. Give the person the link it
   prints, as the Storyboard page (`…/shoot?b=<project relative to the
   folder>&view=storyboard&v=video`), and "storyboard in Xm Ys" from
   `launchclip timings <project>`. Say what to do: play the cards, note one,
   swap a scene for their own with Capture or Add file, press **Approve →
   render**. End your turn. Plan checks that
   failed (`plan.checks.failed` in `finish.json`) you name and fix after the
   hand-over, as a plan change the page shows.
7. **Notes.** `launchclip notes list <project>` (a note naming a file in
   `takes/` is the person's own picture for that scene: the storyboard-first
   reference says how to put it in); change the storyboard, run
   `--plan-only` again (the page plays the new plan), answer each with
   `launchclip notes done <id> --reply "..."`, and stop again. Before the
   approval nothing renders: `launchclip stills <project> --measure` checks
   it ("Iterate without a render", storyboard-first reference).
8. **On approval** (the approval note, or "render it" in chat):
<!-- renderer: hyperframes -->
   `launchclip finish <project> --renderer hyperframes`
<!-- /renderer -->
<!-- renderer: remotion -->
   `launchclip finish <project> --renderer remotion`
<!-- /renderer -->
   renders `renders/draft.mp4` with the −14 LUFS master and the gates (it
   records the video time). A failing
   guardrail names the fix; repair the storyboard, never the gate, and
   re-render only that scene (`--scene <id>`), at most three passes. Deliver the review link to the video; `--quality high` only
   once the person approves the draft.

**The full cinematic path** (long-form, a flagship, or when asked): `BRIEF.md`,
`EVIDENCE.md` and `SOURCE.md` from
[references/workflow.md](references/workflow.md); five concepts judged in a
fresh context → `CONCEPTS.json`, `STORY.json`, `SCRIPT.md`
([references/cinematic-production.md](references/cinematic-production.md));
`launchclip voice` → `NARRATION.json`; `DIRECTION.json`
([references/direction-map.md](references/direction-map.md)) then the
storyboard from
[references/storyboard-modules.md](references/storyboard-modules.md), with
`STORYBOARD.md`, `DESIGN.md`, `QUALITY.md`, `AUDIO-MANIFEST.json`; the same
storyboard stop; then candidates
(`launchclip finish <candidate> --candidate <id> --into <project>`, scored in
`qa/rendered-candidates.json`), the draft
<!-- renderer: hyperframes -->
(`launchclip finish <project> --renderer hyperframes`, which writes
`qa/temporal-evidence/manifest.json`), a fresh-context critic
(`qa/critic.json`) and
`launchclip cinematic-check <project> --renderer hyperframes --video renders/draft.mp4 --critique qa/critic.json --expect-audio`
→ `CINEMATIC-READINESS.json`. Hand-authoring HTML? Put
`data-launchclip-cinematic-contract="phase-2"` on the composition root and
follow "Author and repair" in [references/workflow.md](references/workflow.md).
<!-- /renderer -->
<!-- renderer: remotion -->
(`launchclip finish <project> --renderer remotion`, which writes
`qa/temporal-evidence/manifest.json`), a fresh-context critic
(`qa/critic.json`) and
`launchclip cinematic-check <project> --renderer remotion --video renders/draft.mp4 --critique qa/critic.json --expect-audio`
→ `CINEMATIC-READINESS.json`.
<!-- /renderer -->
Characters on screen follow "Direction guardrails" in
[references/workflow.md](references/workflow.md).

Essential rules:

- Do not run `launchclip produce`, `creative-plan`, `direct-frames`,
  `production-critique` or `production-repair` (metered model stages); you are
  the director and critic. Use `launchclip cinematic-check` as the local gate.
- Never spend provider credits silently: with `ELEVENLABS_API_KEY` set, pass
  `--music synth` until the person opts in to paid music.
- Supplied narration is authoritative; never invent capabilities, numbers or
  testimonials.
- Catalogue modules first; bespoke code only for flagship work.
- Never weaken a gate; report `needs-repair` after three passes.
- Publish or upload nothing unless asked.
