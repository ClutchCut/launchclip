---
name: launchclip-create-video-remotion
description: Create an end-to-end cinematic Remotion video, authored in React and TSX from a storyboard.json file, with the current subscription agent as the creative, editorial and orchestration layer. Use when a user wants a portrait or landscape video, promo, meeting deck, explainer, product story, repository walkthrough, YouTube video, Short, Reel or social clip from an idea, a video link to remix, URL, repository, topic, brief, script, supplied media, a project style pack or a downloaded HeyGen avatar, and wants Remotion rather than HyperFrames as the renderer. storyboard.json is the primary artefact, rendered by catalogue modules from the bundled Remotion kit; bespoke TSX modules are for flagship work. Existing footage uses the recorded-video direction workflow. A new story goes storyboard first: a playable storyboard in the studio in about two minutes, rendered on approval; the five-concept tournament and cinematic readiness gate are for long-form or when asked. Verify the rendered result.
---

# LaunchClip Create Video (Remotion)

Create a reviewable video with the current agent's included reasoning and local
Remotion tooling. You author `storyboard.json`; the bundled `LaunchclipStory`
composition renders it in frame-pure React. This skill is the agent-native
counterpart to `launchclip produce`, not a wrapper around it. Its sibling
`launchclip-create-video` renders the same storyboard with HyperFrames,
through the same funnel and gates.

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
   `launchclip finish <project> --renderer remotion`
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
(`launchclip finish <project> --renderer remotion`, which writes
`qa/temporal-evidence/manifest.json`), a fresh-context critic
(`qa/critic.json`) and
`launchclip cinematic-check <project> --renderer remotion --video renders/draft.mp4 --critique qa/critic.json --expect-audio`
→ `CINEMATIC-READINESS.json`.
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

## Existing recordings

For an existing recording—community launch, product/app demonstration, topic
video, interview or presenter clip—read
[references/recorded-video.md](references/recorded-video.md). That route offers
fast base-edit-only cleanup and a full directed treatment with purposeful
curated UI modules, optional useful resources, motion choreography and sound
design. Select established browser/media windows, checklists, progress steps
and callouts before authoring bespoke geometry; the recorded reference defines
module selection and exceptions. Keep presenter placement stable across related
graphic beats and use meaningful visual accents rather than repeated text cards.
Preserve the recorded story; do not require a new concept tournament or rewrite
the speech. The full treatment must prove a short integrated audiovisual
prototype before expanding it. Apply the quick path above to new stories.

## References (load on demand)

Read a reference when its step comes up, not all at once.

- [references/workflow.md](references/workflow.md): the full workflow behind
  the quick path, from the cost boundary and intake to author, repair, review
  and the final render.
- [references/cinematic-production.md](references/cinematic-production.md):
  the creative funnel (concept tournament, retention story, candidates,
  critic) with the receipt schemas `cinematic-check` validates.
- [references/standalone-remotion.md](references/standalone-remotion.md) is
  the self-contained runtime contract: project layout, `storyboard.json` →
  `LaunchclipStory`, the frame-pure rule, and the check and render commands.
- [references/storyboard-modules.md](references/storyboard-modules.md): every
  module, its params and events, transitions, grammar and camera, anchors and
  the safe-zone and caption rules.
- [references/direction-map.md](references/direction-map.md): the
  `DIRECTION.json` written before the storyboard.
- [references/research.md](references/research.md): sourcing facts.
- [references/animation.md](references/animation.md): the animation branch:
  script, show bible, shot list, animatic, retakes and the approval stops.
- [references/profiles.md](references/profiles.md): the cadence profiles
  the gates measure against.
- [references/long-form.md](references/long-form.md): videos of five minutes
  or more: chapters (`launchclip story long-form`), attention resets,
  `finish --chapter` and Shorts from a section (`launchclip cutdown`).
- [references/subject-effects.md](references/subject-effects.md): effects
  using the presenter cut out of a recording (a word behind their head).
- [references/shorts-delivery.md](references/shorts-delivery.md): the
  delivery floor for portrait videos of 60 s or less: captions, safe zone,
  −14 LUFS master, local SFX/music kit, texture and loop endings.
- [references/demo-setup.md](references/demo-setup.md): a SaaS repo's demo
  recipe (`launchclip demo doctor`): the setup ladder and the check loop.
- [references/ai-sitcom.md](references/ai-sitcom.md): a recurring generated
  cast in short comedy episodes: cast sheets, empty locations, the episode
  shape, reference-to-video prompts with the model's own voices, and the finish.
- [references/sfx-library.md](references/sfx-library.md),
  [references/editorial-ui-modules.md](references/editorial-ui-modules.md),
  [references/recorded-video.md](references/recorded-video.md),
  [references/finishing-in-an-nle.md](references/finishing-in-an-nle.md): the
  SFX library, editorial modules, recorded footage and NLE export.
  A demo the person talks over live (their screen, their camera in a bubble)
  is the Screen + camera style: "Screen + camera" in recorded-video.md.

The planning artifacts `cinematic-check` expects for a new story:
`BRIEF.md`, `EVIDENCE.md`, `CONCEPTS.json`, `STORY.json`, `SCRIPT.md`,
`NARRATION.json`, `STORYBOARD.md`, `storyboard.json`, `DESIGN.md`,
`SOURCE.md`, `AUDIO-MANIFEST.json`, `QUALITY.md`,
`qa/rendered-candidates.json`, `qa/temporal-evidence/manifest.json` and, from
the gate itself, `CINEMATIC-READINESS.json` (a footage-led treatment of an
existing recording needs no `CONCEPTS.json` or `STORY.json`). Each is described in
[references/workflow.md](references/workflow.md).
