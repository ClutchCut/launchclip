# Cadence profile provenance

<!-- Generated from kit/profiles/*.json by launchclip profile measure (src/profile_store.js provenanceMarkdown). test/profiles.test.js fails when it drifts. -->

Each shipped cadence profile is a set of ranges over measurements of reference videos. Only measurements are stored, never a reference's frames, audio or text. References are videos we have the right to analyse: our own, licensed, or public videos analysed for statistics only.

A seed profile has no references yet: its ranges were set by hand, conservatively, and `launchclip profile measure <folder> --replace <id> --rights …` replaces it with a measured one.

## animated-explainer-reel

Animated explainer reel: motion, 30–75 s, 9:16.

- Provenance: measured (measured 2026-11-07T09:59:19.607Z)
- References: 2
- Note: Measured from 2 reference videos (public-statistics). Only statistics are stored; coverage is estimated from pixels. With fewer than 10 references, p10 and p90 are the smallest and largest reference values. Left out: face_time, text_hold_seconds. Two public faceless animated explainer reels (9:16, 62–70 s). face_time is left out because the face probe reads the drawn host as a presenter; text_hold_seconds because the designed-region estimate sees the whole illustrated frame as one graphic. The pace fields (hook_rate_ratio, max_event_gap_seconds, cuts_on_beat_ratio) are not measured yet: the references were not at hand when they were added, so the format's pace band holds until launchclip profile measure runs on them again. Tightened by hand on 2026-12-02 from a third reference reel rated highly (30 fps, 72×128 grey, mean absolute change per frame; not stored): near-still frames under 2% with at most 0.3 s still, a whole-frame camera move about every 3 s and a host acting about twice as much as LaunchClip's default cast. still_share p90 is 0.03, a little room over the reel's 2%, and longest_still_seconds p90 is the reel's 0.3 s; camera_moves_per_min is 15–30 around the reel's 20; expression_changes_per_min (pose or expression changes of the cast) has a floor of 30 a minute, about one change every 2 s per scene.

| Source | Rights | Duration | SHA-256 |
| --- | --- | --- | --- |
| reel-a.mp4 | public-statistics | 70.2 s | `94c5be881cb7` |
| reel-b.mp4 | public-statistics | 62.577 s | `6e1f91562e9c` |

## explainer-motion

Explainer motion: motion, 20–180 s.

- Provenance: seed
- References: 0
- Note: Seed ranges, not measured: set conservatively wide from the RFC placeholders and the current gate floors until a reference set is measured with launchclip profile measure. Treat the bands as guard rails, not targets to tune to. The pace fields (hook_rate_ratio, max_event_gap_seconds, cuts_on_beat_ratio) are the pace table of docs/PLAN_AND_PACE_RFC.md §2 for this format.

## game-film

Film acted in a game: characters, 10–180 s, 9:16 or 16:9 or 1:1.

- Provenance: seed
- References: 0
- Note: Seed ranges: the Story with characters bands, changed where acted film differs. Picked by name only (the direction map launchclip game cut writes names it); its lane is no story lane, so it never replaces another profile. first_visual_seconds p90 3: the hook is something seen to happen, and the first word may come after it. longest_undressed_seconds and coverage are met by the picture itself, which is footage throughout. max_event_gap_seconds p90 5: a held look is part of the acting, and past about five seconds it needs a cut or an action. still_share p90 0.12 and longest_still_seconds p90 2.5: the silence before a payoff is nearly still on purpose. Checked against one film (examples/game/castle-hush), not measured from references.

## hardware-explainer

Hardware explainer: motion, 15–90 s, 9:16.

- Provenance: measured (measured 2026-12-02T21:06:16.284Z)
- References: 1
- Note: Measured from 1 reference video (public-statistics). Only statistics are stored; coverage is estimated from pixels. With fewer than 10 references, p10 and p90 are the smallest and largest reference values. Left out: face_time, text_hold_seconds. One public faceless tech explainer short (9:16, 70 s, fetched at 360p): a single continuous 3D world of devices and cables with UI cut-outs standing in it, the camera travelling between them with one hard cut in 70 s; top-third captions built word by word with a selected key word, a corner logo, a mid-video subscribe prompt and a small character cameo. face_time is left out because the face probe reads the cartoon cameo as a presenter; text_hold_seconds because the captions are on screen the whole time. Measured at 360p, so the sharpness and soft-frame measures read softer than a 1080p render.

| Source | Rights | Duration | SHA-256 |
| --- | --- | --- | --- |
| ref-01.mp4 | public-statistics | 69.632 s | `f70a88d89e4b` |

## object-explainer-reel

Object explainer reel: motion, 45–120 s, 9:16.

- Provenance: measured (measured 2026-12-04T22:53:02.686Z)
- References: 4
- Note: Measured from 4 reference videos (public-statistics). Only statistics are stored; coverage is estimated from pixels. With fewer than 10 references, p10 and p90 are the smallest and largest reference values. Left out: face_time, text_hold_seconds, shot_seconds, visual_changes_per_min. Four public faceless explainer reels from one series (9:16, 63 to 131 s; the longest measured over its first 110 s): drawn and photographed objects on a plain black ground, each arriving on the word that names it, a drawn presenter low in the frame. face_time is left out because the face probe reads the drawn presenter as a person; text_hold_seconds because the captions are on screen the whole time; shot_seconds because objects become one another instead of cutting, so a whole video measures as one or two shots; visual_changes_per_min for the same reason (a storyboard's count is of scenes, and these change inside one); motion_bursts_per_min carries the pace.

| Source | Rights | Duration | SHA-256 |
| --- | --- | --- | --- |
| ref-01.mp4 | public-statistics | 115.113 s | `6e7e83413cd9` |
| ref-02.mp4 | public-statistics | 110.041 s | `dfe7d4b13088` |
| ref-03.mp4 | public-statistics | 62.782 s | `4ad162bf2d2c` |
| ref-04.mp4 | public-statistics | 87.956 s | `807805ec3ecc` |

## paper-diorama

Paper diorama reel: motion, 30–75 s, 9:16.

- Provenance: measured (measured 2026-11-08T22:45:31.516Z)
- References: 1
- Note: Measured from one public reel, as statistics only, with bands at ±25% because one reference cannot show its own spread. Moving sharpness and soft-frame share are left out: they are unstable with few held frames. A target, not a survey. The pace fields (hook_rate_ratio, max_event_gap_seconds, cuts_on_beat_ratio) are not measured yet: the references were not at hand when they were added, so the format's pace band holds until launchclip profile measure runs on them again.

| Source | Rights | Duration | SHA-256 |
| --- | --- | --- | --- |
| reel-c.mp4 | public-statistics | 33.451 s | `c02b1c914cb4` |

## plain-yap

Plain yap: footage-led, 5–180 s, 9:16.

- Provenance: seed
- References: 0
- Note: Seed ranges. Picked by name only (the Plain yap editing style names it); its lane is no story lane, so it never replaces Short talking head for other footage. The floors are 0 and the ceilings open on purpose: the speaker's own movement is all the movement there is, so no band may ask for cuts, graphics, camera moves or time off the face.

## podcast-clip

Podcast clip: footage-led, 15–90 s, 9:16.

- Provenance: seed
- References: 0
- Note: Seed ranges: the Short talking head bands, changed where a conversation differs. Picked by name only (the Podcast clip editing style and its direction map name it); its lane is no story lane, so it never replaces Short talking head for other footage. face_time is 0.6–1: the faces are the video, and the graphics sit on them rather than cutting away. subject_effect_share reaches 0.95: the crop punches between wide and tight on most lines. longest_undressed_seconds p90 12: a guest's answer runs on the faces and captions alone between punches. Checked against one example (kit/recipes/story-podcast), not measured from references.

## product-demo

Product demo: demo-led, 20–120 s.

- Provenance: seed
- References: 0
- Note: Seed ranges, not measured: set conservatively wide from the RFC placeholders and the current gate floors until a reference set is measured with launchclip profile measure. Treat the bands as guard rails, not targets to tune to. The pace fields (hook_rate_ratio, max_event_gap_seconds, cuts_on_beat_ratio) are the pace table of docs/PLAN_AND_PACE_RFC.md §2 for this format.

## short-motion

Short motion: motion, 5–60 s, 9:16.

- Provenance: seed
- References: 0
- Note: Seed ranges; the render bands (still share, longest still, camera moves, hard changes) were tightened on 2026-12-02 to a fast short-form reel we rate highly (30 fps, 72×128 grey: 1.8% near-still frame pairs, longest still 0.1 s, about 3 hard changes a second, a whole-frame camera move about every 3 s). Its measurements are not stored as a reference yet, so this stays a seed: launchclip profile measure <folder> --replace short-motion --rights … replaces it with a measured one. The pace fields (hook_rate_ratio, max_event_gap_seconds, cuts_on_beat_ratio) are the pace table of docs/PLAN_AND_PACE_RFC.md §2 for this format. Motion graphics' own pace is its edit spec (kit/layouts/motion-graphics.json).

## short-talking-head

Short talking head: footage-led, 5–60 s, 9:16.

- Provenance: seed
- References: 0
- Note: Seed ranges, not measured: set conservatively wide from the RFC placeholders and the current gate floors until a reference set is measured with launchclip profile measure. Treat the bands as guard rails, not targets to tune to. face_time p90 0.85: a short that never cuts away from the presenter reads as static; lines that name something the viewer could see cut to full-frame inserts. The pace fields (hook_rate_ratio, max_event_gap_seconds, cuts_on_beat_ratio) are the pace table of docs/PLAN_AND_PACE_RFC.md §2 for this format.

## split-screen-reel

Split screen reel: footage-led, 5–60 s, 9:16.

- Provenance: seed
- References: 0
- Note: Seed ranges, not measured: short-talking-head's bands, except coverage and face time. A split screen dresses its panel the whole time and keeps the presenter in view most of it, so coverage runs to 100% (p10 0.6) and face time to 100% (p10 0.35: full-frame inserts and two-things-compared scenes hide the presenter). Ties with short-talking-head in automatic selection and loses (file order), so only a story with the Split screen editing style gets it.

## story-characters

Story with characters: characters, 20–180 s, 16:9 or 9:16.

- Provenance: seed
- References: 0
- Note: Seed ranges, not measured: set conservatively wide from the RFC placeholders and the current gate floors until a reference set is measured with launchclip profile measure. Treat the bands as guard rails, not targets to tune to. The four dialogue measures (speaker_turns_per_min, line_seconds, reaction_share, longest_framing_seconds) are provisional and were set by hand on 2026-11-10; no reference video was measured for them. They come from the script contract's arithmetic (150 words a minute and 0.3 s between lines, so a line of 3 to 12 words runs about 1 to 5 s and plain back-and-forth gives 12 to 30 turns a minute), widened downwards for narrated stretches and silent beats; reaction_share has a floor only, set low at 10%; longest_framing_seconds sits a little above the scene_seconds ceiling because two scenes in a row can share a framing. As a check that the bands are not absurd, not as a source, two of this repository's own example projects (a 20 s 9:16 dialogue and a 23 s 16:9 story, both hand-authored) read 15 and 10 turns a minute, median lines of 2.0 and 3.4 s, 25% and 44% reaction, and 6.4 and 6.8 s on one framing. profile measure reads pixels and cannot hear who speaks, so replacing these four needs references annotated by hand (speaker per line, shot per framing) or our own approved renders measured from their project files. The pace fields (hook_rate_ratio, max_event_gap_seconds, cuts_on_beat_ratio) are the pace table of docs/PLAN_AND_PACE_RFC.md §2 for this format. expression_changes_per_min was raised by hand on 2026-12-02 (p10 3 → 6, p50 8 → 20, p90 20 → 90): a short-form host acts about twice as much as the old default cast, and a lively cast changing pose about every second must not read as over-acting.

## ui-explainer-reel

UI explainer reel: motion, 30–75 s, 9:16.

- Provenance: measured (measured 2026-11-08T00:33:01.997Z)
- References: 1
- Note: Measured from 1 reference video (public-statistics). Only statistics are stored; coverage is estimated from pixels. With one reference, p50 is its value and p10 and p90 are set 15% either side so the gate holds a band, not an exact match. Left out: face_time, text_hold_seconds, shot_seconds. One public faceless explainer reel (9:16, 46 s) that walks through software tools on dark animated interface panels with a small sprite host. face_time is left out because the face probe reads the sprite host as a presenter; text_hold_seconds because the designed-region estimate sees the whole interface as one graphic. shot_seconds is left out because the reference changes scene with whip-pans and wipes, which the cut detector does not see, so it measured one 46 s shot. The look measures (moving_sharpness_ratio, soft_frame_share, change_p99, top_light_ratio, midtone_share, burst_change_mean) are read on a fixed 360×640 grey grid, the sharpness ones against the reference's own held frames, so its 720p platform compression shifts them little. first_motion_seconds p90 is 0.35 s, not the reference's 0: the reference opens mid-move, while a reel that opens on a built frame needs a fraction of a second before whole-frame motion registers. The pace fields (hook_rate_ratio, max_event_gap_seconds, cuts_on_beat_ratio) are not measured yet: the references were not at hand when they were added, so the format's pace band holds until launchclip profile measure runs on them again.

| Source | Rights | Duration | SHA-256 |
| --- | --- | --- | --- |
| reel-c.mp4 | public-statistics | 45.833 s | `22142d685096` |

## ui-steady-reel

UI reel, steady camera: motion, 30–75 s, 9:16.

- Provenance: measured (measured 2026-11-08T20:02:35.348Z)
- References: 1
- Note: Bands from ui-explainer-reel, with frame-change energy and camera moves re-centred (±15%) on one of our own renders with the steady camera, approved by eye: a target, not a survey. Moving sharpness and soft-frame share are left out: a steady camera has few held frames to compare, and they swung widely between renders. The pace fields (hook_rate_ratio, max_event_gap_seconds, cuts_on_beat_ratio) are not measured yet: the references were not at hand when they were added, so the format's pace band holds until launchclip profile measure runs on them again.

| Source | Rights | Duration | SHA-256 |
| --- | --- | --- | --- |
| steady-reel.mp4 | own | 46.8 s | `2dc6f7196dae` |

## youtube-long-form

YouTube long form: footage-led, 300–1800 s, 16:9 or 1:1.

- Provenance: seed
- References: 0
- Note: Seed ranges, not measured: set conservatively wide from the RFC placeholders and the current gate floors until a reference set is measured with launchclip profile measure. Treat the bands as guard rails, not targets to tune to. The attention-reset interval (a reset about every minute, never more than two) is a seed from the long-form RFC row, not a measurement. The pace fields (hook_rate_ratio, max_event_gap_seconds, cuts_on_beat_ratio) are the pace table of docs/PLAN_AND_PACE_RFC.md §2 for this format.

## youtube-talking-head-launch

YouTube talking-head launch: footage-led, 60–300 s, 16:9 or 1:1.

- Provenance: seed
- References: 0
- Note: Seed ranges, not measured: set conservatively wide from the RFC placeholders and the current gate floors until a reference set is measured with launchclip profile measure. Treat the bands as guard rails, not targets to tune to. The pace fields (hook_rate_ratio, max_event_gap_seconds, cuts_on_beat_ratio) are the pace table of docs/PLAN_AND_PACE_RFC.md §2 for this format.
