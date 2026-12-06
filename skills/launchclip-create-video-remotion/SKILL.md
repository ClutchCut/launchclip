---
name: launchclip-create-video-remotion
description: Create an end-to-end cinematic Remotion video, authored in React and TSX from a storyboard.json file, with the current subscription agent as the creative, editorial and orchestration layer. Use when a user wants a portrait or landscape video, promo, explainer, product story, repository walkthrough, YouTube video, Short, Reel or social clip from an idea, a video link to remix, URL, repository, topic, brief, script, supplied media, a project style pack or a downloaded HeyGen avatar, and wants Remotion rather than HyperFrames as the renderer. storyboard.json is the primary artefact, rendered by catalogue modules from the bundled Remotion kit; bespoke TSX modules are for flagship work. Existing footage uses the recorded-video direction workflow. A new story goes storyboard first: a playable storyboard in the studio in about two minutes, rendered on approval; the five-concept tournament and cinematic readiness gate are for long-form or when asked. Verify the rendered result.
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

**Characters telling a story** (an animated short, a skit) take the animation
branch: [references/animation.md](references/animation.md) (`SCRIPT.json` with
speakers, `BIBLE.json`, the shot list, `ANIMATIC.json`; stop after the bible and
after the animatic). Headless: `launchclip make "<prompt>" --animation`.
**A carousel** (slides, not a video): `launchclip carousel make "<brief>"`;
rules in docs/CAROUSELS_RFC.md.

1. **Start the clock.** Make `.launchclip/agent-<slug>` and run
   `launchclip timings <project> --mark start`. Ask nothing a prompt already
   answers; write a three-line `BRIEF.md` (topic, length and aspect, delivery).
2. **Pick, don't deliberate.** One concept, not a tournament (the five-concept
   tournament is for long-form or when asked). Editing style from the prompt
   (`launchclip layouts`; a faceless video with no footage is
   `motion-graphics`), format from the formats catalogue (a how-it-works
   prompt is a breakdown). First run
   `launchclip reference auto --prompt "<prompt>"` and do what its `next`
   says: it gives a proven video to build like. A link to remix: `launchclip
   reference add <link>`. Structure only, never its words. No style given: set `"style"` to the designed
   theme that fits ("No style given" in the style reference); a seeded
   style only when the user asks for a new look.
3. **Script, once.** Write the narration in one pass (about 2.6 words a
   second) straight into `storyboard.json` `audio.narration.text`; never
   invent numbers or claims. Run the self-check in the script formats
   reference (a 16-year-old at 2 s and 10 s). **Then the script stop**
   (storyboard-first reference): people write better openings than you.
4. **Voice.** `launchclip voice <project>` (local Kokoro, cached); set
   `format.duration` to the take plus a short tail.
5. **Storyboard.** Scenes from the format's skeleton, one catalogue module a
   beat ([references/storyboard-modules.md](references/storyboard-modules.md)),
   `editing_style` set (it brings the pace, motion and sound), starts anchored
   to words (`word:<text>`, `word:<text>#2` for a repeat). Write
   `DIRECTION.json` too (format: [references/direction-map.md](references/direction-map.md));
   the direction plan check fails without it. Run
   `launchclip finish <project> --plan-only --music synth` (voice, captions,
   music bed and SFX, the player; seconds, no render). It records the storyboard time.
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
   approval nothing renders: look with `launchclip stills <project>` ("Iterate
   without a render" in the storyboard-first reference).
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
  the quick path: cost boundary, intake defaults, style packs, reference
  mimicry, HeyGen avatars, music and SFX decisions, the planning artifacts,
  media analysis, generating footage with your own image or video tool, the
  design and retention floor, the step-by-step author and
  repair order, review, approval and the final render.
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
  `DIRECTION.json` you write before the storyboard: an intent and a treatment
  for every narration line, the shared intent rules, and what `story validate`
  checks.
- [references/animation.md](references/animation.md): the animation branch:
  script, show bible, shot list, animatic, retakes and the approval stops.
- [references/profiles.md](references/profiles.md): the cadence profiles
  (coverage, face time, pacing and motion bands per format) that the map and
  the gates measure against.
- [references/long-form.md](references/long-form.md): videos of five minutes
  or more: chapters and section cards (`launchclip story long-form`),
  attention resets, recurring segment formats, re-rendering one chapter
  (`finish --chapter`) and cutting Shorts from a section (`launchclip cutdown`).
- [references/subject-effects.md](references/subject-effects.md): effects that
  use the presenter cut out of a recording (a word behind their head, a dolly
  zoom): probing and matting the recording, the behind layer and its rules.
- [references/shorts-delivery.md](references/shorts-delivery.md): the
  delivery floor for portrait videos of 60 seconds or less: default
  word-highlight captions, the Shorts safe zone, −14 LUFS / −1 dBTP mastering,
  a local synthesized SFX/music kit, grain and vignette texture, and loop
  endings.
- [references/demo-setup.md](references/demo-setup.md): writing a SaaS
  repo's demo recipe with `launchclip demo doctor`. It covers the setup ladder
  (a plan only, a test session, or fixtures reused from e2e mocks), what to
  show the person, the check loop and flows drafted from docs placeholders.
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
