# RFC: Generated presenter ("yap" and UGC videos)

Status: phases 1 and 3 built (`launchclip presenter`, [guide](guide/presenter.md)); phase 2 (the model shoot-out) and phase 4 (persona tooling in the studio) are open. The next step for realism (motion from reference clips, Blender camera physics, reactions, the phone finish, a blind test) is [AUTHENTIC_UGC_RFC.md](AUTHENTIC_UGC_RFC.md)
Date: 2026-12-04
Builds on: [GENERATED_FOOTAGE_RFC.md](GENERATED_FOOTAGE_RFC.md) (the
generator, the fal.ai adapter, the ledger and the money gate),
[FORMATS_CATALOGUE_RFC.md](FORMATS_CATALOGUE_RFC.md) (talking head, talking
head edit, cutout presenter), the `launchclip.talking-head.v1` contract
(`talkingHeadAdapter` in `src/pipeline.js`), the `ugc-split` and
`ugc-demo-punchy` styles ([guide](guide/advanced.md#ugc-split-style))

## 1. Summary

A "yap" video (also sold as UGC, creator-style or talking-head ads) is one
person talking to a phone camera: a bedroom, a car, a kitchen, an armchair
at night. No cuts or a few jump cuts, captions on top, sometimes B-roll.
Video models can now make that person and that take from one reference
image and a script, for around a dollar per 15 seconds.

LaunchClip already edits this format well when someone films it. It has
the layouts (`talking-head`, aliases "yap", "room yap", "car yap"), the
profile (`short-talking-head`), captions, cutaways, zooms, the cutout
matte and the speaker-following crop. What it lacks is the footage itself
when nobody wants to be on camera.

This RFC proposes a **generated presenter**: a provider that turns a
script and a saved *persona* into to-camera takes and hands them to the
existing talking-head path **as if they were a recording**. Nothing after
the hand-off changes: captions, cutaways, zooms, gates and finish are the
same code that runs on a real recording.

## 2. What exists today

| Piece | Where | State |
|---|---|---|
| Talking-head contract (`launchclip.talking-head.v1`: provider, avatar and voice ids, script segments, B-roll slots, consent fields) | `talkingHeadAdapter`, `src/pipeline.js` | planned only: emitted into `video.json`, nothing generates footage |
| HeyGen as first presenter target | same; `--talking-head heygen` | named, no adapter; renders use a placeholder |
| UGC styles (`ugc-split`, `ugc-demo-punchy`) | `src/pipeline.js`, guide | plan and preview; presenter slot empty |
| Generator: brief, ledger, quote, budget, approval, drafts | `src/generate/` | built for story and footage shots |
| fal.ai adapter (queue API, model schema read from fal) | `src/generate/providers/fal.js` | built; image and image-to-video steps |
| ElevenLabs adapter | `src/generate/providers/elevenlabs.js` | built |
| Talking-head layout and profile, captions from a recording | `kit/layouts/talking-head.json`, `short-talking-head` | built; needs a recording |

The gap is one provider and one step: script plus persona in, a recording
out. The generator RFC explicitly left lip sync out (§2 non-goals); this
RFC is where it goes instead, as a separate provider so the footage
generator keeps its "no people, no speech" defaults.

## 3. Two routes on fal.ai

Both run through the existing fal adapter: the model is a flag, and the
adapter reads each model's input schema from fal, so neither route needs
model-specific code beyond a new step kind (`presenter`).

**Route A: one pass, native speech.** An image-to-video model that writes
its own voice and lip sync from the script in the prompt (Wan 3.0 on fal,
`alibaba/wan-3.0/image-to-video`, up to 30 s with native audio). One call,
cheapest, and the most "alive" acting in our early examples. Weaknesses:
a new voice on every take, words can be dropped or invented, and we only
learn the word timings by transcribing the result.

**Route B: voice first, then lip sync (the default).** Make the audio
first, then animate the face to it:

1. Voice: ElevenLabs (existing adapter) with the persona's fixed voice id,
   or the user's own recorded voice, or a handed-in audio file.
2. Face: an audio-driven image-to-video model from the persona's keyframe,
   for example MiniMax H3 Max Lip Sync
   (`minimax/h3-max/lip-sync/image-to-video`, up to 15 s a call), Kling AI
   Avatar v2 (`fal-ai/kling-video/ai-avatar/v2/standard`), VEED Fabric 1.0
   (`veed/fabric-1.0`) or OmniHuman.

Route B costs one more call but gives a **consistent voice across videos**
(a recurring persona needs that), the exact words, and exact word timings
before any video is paid for, so captions and cut points are planned from
the audio. A take that fails can be remade without changing the voice.

**First live run (2026-12-04).** One 13 s take of the same 31-word script
from the same start frame (a generated persona, `owned`), through
`launchclip presenter`:

| | Wan 3.0, native | H3 Max, lipsync |
|---|---|---|
| Fields (live schema) | `start_image_url`, `prompt`, `duration` (integer 2–30), `audio` (boolean switch), `enable_prompt_expansion` (on by default; we turn it off), `aspect_ratio`, `resolution` | `image_url`, `audio_url`, `resolution` (`480P`–`2K`); no prompt |
| Price | $0.05 a second: $0.65 | $0.05 a second: $0.6475 |
| Time | about 5 min | about 1 min |
| Checks | all pass; fal whisper heard 31 of 31 words | all pass |
| Look | expressive: brows, smiles, pinch and open-palm gestures as prompted | the face and mouth move; the hands stay still (no prompt to ask for gestures) |

So for yap videos, where the gestures are half the effect, the native route
looks more alive; the lipsync route keeps a fixed voice and is faster.
Kling AI Avatar v2 takes a prompt and is the next to try for lipsync with
gestures.

Model names and prices above are as found on fal in 2026-12 and move
often. As in the generator, the adapter reads them from fal at run time
and never from a table in code. Phase 2 (§10) picks defaults by measured
lip-sync accuracy, identity hold over 15 s, hands, and price per finished
second.

## 4. The flow

```
script ─► split into takes ─► voice (route B) ─► keyframe ─► takes ─► checks ─► recording ─► talking-head path
             (≤ 15 s each)     (fixed voice)     (persona)   (fal)               (as handed in)  (captions, cutaways,
                                                                                                  zooms, gates, finish)
```

1. **Script to takes.** Split at sentence ends into takes of at most the
   model's per-call limit (15 s by default). Budget about 2.5 spoken words
   a second: a 15 s take is 35–40 words. A sentence that does not fit is
   flagged to the planner, not cut mid-sentence. Jump cuts between takes
   are native to the format, so a multi-take video needs no continuity
   chaining: each take starts from the same keyframe.
2. **Voice (route B).** One audio file per take, from the persona's voice.
   Word timings come back with it.
3. **Keyframe.** The persona's approved keyframe: the person on the set,
   in frame, mouth closed. Made once per persona and set, with the
   generator's text-to-image step or from a handed-in image, and reused
   for every take. Approving this still is the cheap draft before any
   video is paid for.
4. **Takes.** One call per take, built from the prompt in §6.
5. **Checks** (§7). A failed take is retried, up to three attempts and
   within the budget. A take that never passes ends the run `failed` with
   no recording (exit 1), so the video is made without a presenter
   (motion-graphics or faceless), as a failed story shot falls back to
   code-drawn; choosing that fallback automatically inside `make` is not
   built yet.
6. **Hand-off.** Takes are joined into one recording with the audio, and
   written into the workspace exactly where a filmed recording goes, with
   `source: {made_with, licence, generated: true, persona}`. From here the
   `short-talking-head` profile, the `talking-head` layout, the UGC styles
   and the cutout presenter run unchanged.

## 5. The persona

A persona is a saved, reusable presenter, so the same person appears in
every video of a series:

```json
{
  "id": "maya-armchair",
  "identity_image": "personas/maya/identity.png",
  "identity_rights": "owned",
  "description": "woman in her late twenties, shoulder-length dark brown hair, warm olive skin",
  "voice": { "provider": "elevenlabs", "voice_id": "…", "language": "en" },
  "set": "armchair-night",
  "wardrobe": "oversized cream knitted sweater, loose grey trousers",
  "prop": "small white wired earphone microphone held near the mouth",
  "energy": "expressive, charismatic, confident, slightly playful",
  "keyframes": { "armchair-night": "personas/maya/armchair-night.png" }
}
```

`identity_rights` is required and is one of `owned` (generated for us, or
our own likeness), `licensed` (paid model release on file) or
`consented` (a real person who agreed in writing). There is no default;
a persona without it does not run. `public_figure: true` is refused.
Built in `src/presenter/persona.js`; `presenter persona init|check`. This maps onto the contract's existing
`require_owned_or_licensed_avatar` and `clone_real_person_only_with_consent`.

## 6. Our prompt

The template below comes from a prompt circulating for Wan 3.0 (a woman
in an armchair at night with an earphone mic), reworked so every part is
a field: the persona, the set and the script change; the performance,
camera, realism and never-list stay fixed because they are what makes it
read as a real phone recording.

Changes from the original: the scene is a set preset instead of fixed
text; the length comes from the take, not a hard "exactly 15 seconds"
that the script may not fit; the never-list is also sent as
`negative_prompt` where the model takes one; and route B drops the voice
section because the audio is supplied.

### 6.1 Template

```text
Hyper-realistic {seconds}-second vertical 9:16 iPhone front-camera video of the person in the reference image.

IDENTITY: Use the reference image as the only identity reference. Keep their face, hairstyle, skin tone and build exactly the same for the whole video. {persona.description}.

SET: {set.scene} They wear {persona.wardrobe}. {persona.prop}.

PERFORMANCE: They talk as if telling a close friend something interesting. Personality: {persona.energy}. Natural blinking, frequent eyebrow movement, small eye widening, quick spontaneous smiles, head tilts, small nods, the odd glance away from the camera. The free hand makes natural gestures in time with the words: pinches, open palms, small points. Head, shoulders and upper body stay naturally animated. No static posture, no repeated gestures, no robotic movement, no exaggerated acting.

CAMERA: Handheld-steady iPhone front camera, {set.framing}. Camera slightly below eye level with space above the head. {set.light} Realistic skin texture with visible pores, natural shadows, slight low-light noise, phone compression, natural motion blur.

{route A only}
SCRIPT (say exactly this, word for word, starting immediately):
"{take.script}"

VOICE: {persona.voice_brief}. Natural conversational pace, varied intonation, small breaths, spontaneous pitch changes. Talking to a friend, not reading or recording an ad. Expressions, eyebrows, gestures and intensity follow the meaning of each line.
{/route A only}

{route B only}
Lip sync to the supplied audio. Expressions, eyebrows, gestures and intensity follow the speech.
{/route B only}

It must feel like a spontaneous Instagram Reel a real creator filmed themselves. Prefer natural expressiveness and imperfect phone quality over polish.

NEVER: on-screen text, subtitles or captions; cuts, transitions, graphics or B-roll; background music; beauty filters or skin smoothing; identity drift; distorted hands or extra fingers; invented, repeated or skipped words; exaggerated acting.
```

Captions, B-roll and music are left out of the take on purpose:
LaunchClip adds them afterwards from the script and word timings, so they
stay editable, on brand and inside the safe areas.

### 6.2 Set presets

Each preset fills `{set.scene}`, `{set.framing}` and `{set.light}`. The
first is the original prompt's set.

| Preset | Scene | Framing | Light |
|---|---|---|---|
| `armchair-night` | Sitting casually in a textured beige armchair, one knee raised toward the chest. Floor-to-ceiling grey curtains, dark wood wall panels. Cosy, intimate, slightly dim. | medium-wide seated: head, upper body, hands and raised knee | Warm amber LED lighting. |
| `car-yap` | Sitting in the driver's seat of a parked car, seatbelt on, one hand resting on the wheel. | medium close-up from the dashboard, phone propped near the windscreen | Soft daylight through the windscreen, gentle shadows. |
| `kitchen-counter` | Leaning on a kitchen counter at home, a mug beside them, lived-in kitchen behind. | medium shot, waist up | Morning window light from one side. |
| `bed-sitting` | Sitting cross-legged on an unmade bed, pillows behind, plain bedroom wall. | medium-wide, head to knees | Warm bedside lamp, rest of the room dim. |
| `desk-setup` | At a home desk, monitor glow behind, a plant and a few objects on the desk. | medium shot, chest up | Cool monitor light mixed with a warm desk lamp. |
| `walk-and-talk` | Walking slowly along a quiet residential street, holding the phone out at arm's length. | selfie arm's length, head and shoulders, gentle walking bob | Late-afternoon sun, soft backlight. |

Presets live in the kit as data (`kit/presenter/sets.json`), so adding one
is a data change; a persona can also give its own `{scene, framing, light}`.
Built: the six above plus `getting-ready` (bathroom counter, mirror out of
frame) and `couch-casual`.

## 7. Checks on each take

Run before the hand-off. A failed check retries the take, within budget.

- **Length**: within ±0.5 s of the take's planned seconds (route B: of
  the audio).
- **Words**: transcribe the take (the transcription recordings already
  get) and compare with the script. Any
  invented, repeated or skipped word fails a route A take. Route B
  inherits the words from the audio, so this only catches a silent
  stretch.
- **Lip sync**: not built. The existing `lip-sync` gate
  (`src/quality_gates.js`) only checks drawn mouths against their words. A
  filmed-face audio/visual offset check is still needed; until it exists,
  human review of the recording.
- **Look** (built as one vision check, `--judge <provider:model>`): the
  identity image beside frames from the start, middle and end of the take;
  fails on a different person, text or captions in the frame, or malformed
  hands or face. Without `--judge` it is `not-checked`. A measured face
  similarity (no model) would be cheaper and is left for later.

Built in `src/presenter/checks.js`: `shape`, `audio`, `length`, `words`
(whisper when installed; numbers and their spoken words match) and
`look`. A check that cannot run reports `not-checked`, never `pass`.

## 8. Rules

- **Disclosure stays on.** `source.generated` is set on every take, and
  `finish` writes the platform AI-content label flags into the export
  (Instagram, TikTok and YouTube require them on realistic generated
  people). The prompt aims for footage that *looks* like a phone
  recording; the export never claims it *is* one.
- **No fake customers.** A generated presenter can introduce, explain and
  demo. It cannot be presented as a real customer, user or reviewer, and
  the planner does not write first-person testimonial or review lines
  ("I've used this for six months and…") for a generated persona. This
  follows the not-evidence rule in GENERATED_FOOTAGE_RFC.md §4.2 and the
  rules on fake reviews and testimonials in ad law (for example the US FTC
  rule on fake reviews, 2024).
- **Rights on the face.** `identity_rights` is required (§5). Celebrities
  and public figures are refused at the persona step, whatever the field
  says.
- **Money.** The generator's quote, budget and approval apply unchanged:
  one quote for all takes (and the voice), drafts before finals.

## 9. Where this plugs in

- Built: `launchclip presenter sets | persona init|check | plan |
  keyframe | make | record | join` (`src/presenter/cli.js`).
- `--talking-head <provider>` already existed. New values: `fal-presenter`
  (route B) and `fal-presenter-native` (route A), with `--persona <file>`,
  write the contract with the `presenter make` command in its adapter
  notes; `heygen` stays a named target for a later adapter on the same
  contract.
- The contract's `script_segments` become takes; its `b_roll_slots` are
  already answered by the footage generator or the media library.
- The skill path (no API key in LaunchClip) works as it does for footage:
  the agent reads the takes and prompts from `presenter plan --json`, makes
  each take with its own tool, hands it in with `presenter record` (same
  checks, same ledger) and builds the recording with `presenter join`.

## 10. Phases

1. **Prompt and presets as data** (built): the template
   (`src/presenter/prompt.js`), set presets (`kit/presenter/sets.json`),
   persona schema and its validation, the script checks and take split.
   `presenter plan` prints every prompt; no calls.
2. **Model shoot-out on fixtures**: three personas, three sets, the same
   five scripts, through Wan 3.0 (route A) and two or three lip-sync
   models (route B). Score by the checks in §7 and price per finished
   second. Pick defaults.
3. **Provider** (built): the fal presenter adapter
   (`src/presenter/fal.js`, fields read from each model's schema), voice
   first, quote and budget, the checks and retries, the join and the
   hand-off as a recording (`--align`). Not yet run against the live fal
   API: the field names were read from no live schema, so phase 2 is also
   the first real run. Rendering `ugc-split` and `ugc-demo-punchy` with the
   recording in the presenter slot is still to do.
4. **Persona tooling and the studio**: `launchclip persona`, keyframe
   approval in the studio, personas reused across a series.

## 11. Open questions

- Whether route A's acting is clearly better than route B's in the
  shoot-out; if so, a hybrid: voice from route B, then a route A model
  that accepts an audio input, if one does.
- Whether one keyframe for every take reads as natural jump cuts or as a
  loop; the alternative is two or three keyframes per set (small framing
  changes) chosen in turn.
- How strict the identity threshold should be; it must come from
  fixtures.
- Whether the AI-label flags can be written into the files themselves
  (C2PA) or only passed to the uploader.
