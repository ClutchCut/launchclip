<!-- include: renderers/{renderer}/intro.md -->

<!-- include: shared/quick-path.md -->

## Existing recordings

<!-- include: shared/recorded-route.md -->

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
<!-- include: renderers/{renderer}/runtime-contract.md -->
- [references/storyboard-modules.md](references/storyboard-modules.md): every
  module, its params and events, transitions, grammar and camera, anchors and
  the safe-zone and caption rules.
- [references/direction-map.md](references/direction-map.md): the
  `DIRECTION.json` you write before the storyboard: an intent and a treatment
  for every narration line, the shared intent rules, and what `story validate`
  checks.
- [references/research.md](references/research.md): sourcing facts.
- [references/animation.md](references/animation.md): the animation branch:
  script, show bible, shot list, animatic, retakes and the approval stops.
- [references/profiles.md](references/profiles.md): the cadence profiles
  (coverage, face time, pacing and motion bands per format) that the map and
  the gates measure against.
- [references/long-form.md](references/long-form.md): videos of five minutes
  or more: chapters (`launchclip story long-form`), attention resets,
  `finish --chapter` and Shorts from a section (`launchclip cutdown`).
- [references/subject-effects.md](references/subject-effects.md): effects that
  use the presenter cut out of a recording (a word behind their head, a dolly
  zoom): probing and matting the recording, the behind layer and its rules.
- [references/shorts-delivery.md](references/shorts-delivery.md): the
  delivery floor for portrait videos of 60 s or less: captions, safe zone,
  −14 LUFS master, local SFX/music kit, texture and loop endings.
- [references/demo-setup.md](references/demo-setup.md): a SaaS repo's demo
  recipe (`launchclip demo doctor`): the setup ladder and the check loop.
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
