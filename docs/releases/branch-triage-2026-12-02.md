# Branch triage, 2026-12-02

After the history rewrite, 24 local work branches still had commits that `git cherry` did not find on main. This note checks each one by content instead of by patch. For every file a branch added or changed, it asks whether the lines the branch added are in main's copy of that file today.

**Result: nothing is missing.** Every branch is on main. Most went in as squash merges, and main has changed the code since. A few experimental files were retired on purpose. No port PRs were needed.

Old main is `49ba9e6` in `launchclip-pre-rewrite.bundle`. It is the same tree as new main `e2437d6`. "Lines on main" counts added lines over 12 characters, leaving out the mirrored `skills/` copies.

## Scoring

| Branch (worktree) | Verdict | Where / why |
|---|---|---|
| `scoring/measure` (agent-a05f619d) | in main | #790. 100% of lines on main. |
| `scoring/keywords` (agent-a14513c2) | in main | #790. 100%. |
| `scoring/funnel` (agent-a2f57676) | in main | #786. 96%. The rest is "no command yet" wording, replaced once `score hooks` was added. |
| `scoring/discover` (agent-a49e2316) | in main | #787. 95%. Only the header comment changed. |
| `scoring/draft-parts` (agent-a55c33ba) | in main | #790. 100%. |
| `scoring/fit` (agent-a9d5448d) | in main | #786. 98%. The rest is "no command yet" wording, replaced by `score fit`/`predict`. |
| `scoring/evidence` (agent-ab180ad7) | in main | #790. 92%. Signatures were extended later. |
| `scoring/rubric-draft` (agent-adffbd94) | in main | #787, then reworked by draft-parts in #790. `contrastSets` now takes a `part`. |
| `scoring/video-signals` (agent-aef84557) | in main | #790. 100%. |
| `scoring/library` (agent-af9a8669) | in main | #786. 98%. |
| `scoring/compare` (agent-affbab83) | in main | #790. 98%. |
| `feat/scoring-pipeline` (scoring-pipeline) | in main | #786, merged. 99%. The rest are lines main has edited since (CLI command lists, roadmap status). |
| `feat/approval-pack` (scoring-rubric) | in main | #796 (RFC) and #797, merged. 99%. |

## Characters, worlds and motion

| Branch (worktree) | Verdict | Where / why |
|---|---|---|
| worktree-agent-a26a4e85 (rubber-hose, contact, worlds, landings, motion review, generate RFC) | in main | #802. 97%. Main's `contact.mjs` and `landing.mjs` are later versions: kicks, and landings that follow the character. |
| worktree-agent-a42ca648 (same, plus proportions, gloves, painted worlds) | in main | #802. 98%. |
| worktree-agent-aa9d9365 (contact acting, props, gag squash) | in main | #802. 94%. Same later `contact.mjs`. |
| worktree-agent-ab5482e4 (void stage, parlour, cafe terrace, depth pass) | in main | #802. 99%. |
| worktree-agent-ab755d80 (motion review, limb weight) | in main | #802. 98%. |
| worktree-agent-a74ad0bc (generated-footage brief lines, clip chaining, RFC) | in main | #802. 99%. |
| worktree-agent-a6724b99 (per-frame rig R&D prototype) | superseded | #805 rebuilt the prototype as the production rig (`cast.rig: "frame"`). The `EXPERIMENTAL` rig files and `kit/remotion/experimental/PerFrameRig.tsx` were dropped on purpose. |
| worktree-agent-a2c8b6a7 (rig compiler) | in main / superseded | Compiler is in #805. Its stand-in `rig-scene.mjs` stub was meant to be replaced, and was. |
| worktree-agent-a337f626 (rig-scene contract, props in hand) | in main | #805. 93%. The rest is prototype wording and metrics code that #805 replaced. |
| worktree-agent-a4519f8e (rig metrics, rig gate, review-motion evidence) | in main | #805: `rig-metrics.mjs`, `src/rig_gate.js`, `src/rig_thresholds.json`. |
| worktree-agent-a7310c40 (rig layer in both renderers, parity fixtures) | in main / superseded | `rig-scene-layer.mjs` is in #805. Its temporary `rig-scene-adapter.mjs` was marked "deleted once rig-scene.mjs lands", and it was. |

## Left over, not ported

- `agent-a337f626` and `agent-a6724b99` each hold an untracked `qa/per-frame-rig/` folder of about 3 MB. It is renders and strips from the rig R&D, not source. Don't commit it.
- No worktree, branch or the bundle was deleted. All 24 can go whenever you're ready, but keep the bundle until you're sure.
