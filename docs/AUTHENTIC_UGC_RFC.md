# RFC: Authentic AI UGC (presenters that obey real physics)

Status: design. The groundwork is built and merged (#1017, §4). Phase 0 has run
(§13.1): the reference route works for talk shots. Everything else from §6 on is
proposed and not yet built.
Date: 2026-12-10
Builds on: [GENERATED_PRESENTER_RFC.md](GENERATED_PRESENTER_RFC.md) (`launchclip
presenter`: persona, voice first, takes checked and retried),
[BLENDER_RFC.md](BLENDER_RFC.md) (layout clips as references for
reference-to-video), [GENERATED_FOOTAGE_RFC.md](GENERATED_FOOTAGE_RFC.md) (the
fal adapter, the ledger, the money gate), the user's **ai-reactions kit**
(§5; outside the repo, at `~/launchclip-videos/ai-reactions-kit` on the user's Mac)

## 1. Summary

The first full end-to-end video ("Nia", 34 s, three scenes, 2026-12-10) passed
every automatic check and still failed the only test that matters: it does not
look like a real person filming herself. The user's review:

- **Eyes** make odd, unmotivated movements.
- **Skin** is too perfect.
- **The camera** is frozen: shots that look handheld do not move at all,
  so nothing obeys real physics.
- **No reactions.** She only talks; nothing happens to her.

The ai-reactions kit the user supplied shows why. Its realism does not come
from a better prompt. It comes from **not generating the motion**: a real phone
clip supplies the camera shake, hands, blinks and light, and a
reference-to-video model (Wan 3.0 Prime) replaces only the identity. The AI
part is short (2 to 3 s) and silent, so there is no lip sync to get wrong.

This RFC turns `launchclip presenter` from "animate a still" into **"perform,
then dress"**. The motion comes from a reference clip, and the model paints the
persona into it. It adds three motion sources, in order of realism:

1. **Real reference clips** (the kit's method): the user or a consenting
   performer films short front-camera clips, and Wan swaps the persona in.
2. **Blender layout clips** (the user's direction, and the BLENDER_RFC
   method): a stand-in and a phone camera with simulated hand physics,
   rendered headless and sent as the reference video. Full control, no filming.
3. **Generated from a still** (today's route): kept as the fallback, with
   per-shot camera language and the kit's skin and eye rules.

It also brings in the kit's character method, the phone finish, hook captions
and a blind "real or AI?" test. "Done" means a video that a blind judge and
five people who don't know cannot call AI, not just one that passes checks.

The user chose **generated only for now** (no filming) and pointed to
**Blender for camera control**. So the first build is source 2, with source 3
improved alongside it. Source 1 stays in the design for later.

## 2. Goals and non-goals

**Goals**

- Camera motion that obeys physics, chosen per shot: handheld at arm's
  length, handheld while walking, propped on a dashboard or shelf, or a
  tripod. It should be measurably non-zero where a phone is in a hand.
- People who look like people: uneven skin, marks, under-eye shadows, shine,
  a real messy room. No beauty filter, no smile held for a portrait.
- Natural eye behaviour: normal blinks, eyes on her own screen image more
  than the lens, glances away while thinking. No darting.
- Reactions as a first-class shot type (shock, laugh, "wait what", covering
  her mouth, hands on her head), short and silent.
- A finish that reads as a re-uploaded phone video.
- Verification before posting: a blind real-or-AI judge, plus the existing
  identity, text and hands look check.
- Everything still quoted, budgeted, logged and retried as today.

**Non-goals**

- Impersonating real people. Personas stay `owned`, `licensed` or
  `consented`, and public figures are refused (unchanged).
- Testimonials. The character never says she is a customer or uses the
  product (unchanged lint).
- Long continuous AI talking shots. Short shots are a feature.
- Hiding that it is AI. The AI label at upload stays required, and
  `PRESENTER.json` keeps the disclosure block.

## 3. What went wrong in draft 1 (evidence)

| Problem | Cause | Evidence |
|---|---|---|
| Frozen camera | Every take was image-to-video from one still. Lip-sync and avatar models keep the frame stable by design, and the prompt only said "handheld-steady". | Contact sheets: the background is fixed to the pixel across 12 s takes. |
| Odd eyes | The model invents eye motion with no physical cause. The original viral prompt also asked for "frequent eyebrow movement, small eye widening". | User review. |
| Skin too perfect | The identity image (Flux Ultra raw) was good. The keyframe edits (nano-banana-pro) and the video model both smoothed it. | Identity image against keyframes against video frames. |
| A portrait, not a person | Composed framing, a half-smile, a tidy room, no arm in shot. | §5.3 comparison with the kit's characters. |
| Fake subtitles | Kling Avatar v2 pro painted made-up Chinese-looking captions over the armchair scene, **in 2 of 2 attempts**. Probably the start frame (bare knee in the lower third) plus the "phone video" wording. | `look` check through the fal judge, contact-sheet tiles 7 to 12. |
| Fast hands smear | Kling smears every fast gesture at every tier. | §4.3 measurements. |
| Too clean | 1080p pristine output with no grade, grain or re-encode. | Compare the kit's `finish.py`. |

## 4. What is built (merged in #1017)

Six commits, merged into `main` as #1017:

| Commit | What |
|---|---|
| `1f619cd` | **Scenes**: `--set a,b,c` gives one set per paragraph of the script, each take starting from its scene's keyframe. **`--voice fal`**: ElevenLabs v3 on fal with the same `FAL_KEY`, with word timings from the provider's character alignment. |
| `9c787cf` | **Calm gestures** by default (`persona.gestures: "calm" \| "lively"`). "Natural motion blur" removed from the camera prompt. |
| `1b98349` | `--align` is a switch (the guide's quick start was broken). |
| `b23b2a5` | **Look check that sees the whole take**: three frames plus a 16-tile contact sheet. **`--judge fal[:<model>]`**: the look check through fal's `openrouter/router/vision` (default `anthropic/claude-haiku-5.5`, about $0.0001 a take). **Recheck on reuse**: a take made without a look check is judged before it is reused, and a failure is remade. `motion-render` passes LaunchClip's Remotion browser to the CLI. |
| `a50835c` | A look check that *cannot run* is `not-checked` and never a paid retake. The judge's answer is read even when the model echoes the schema first. |
| `f649ef8` | **`presenter captions`**: creator-style burned-in captions from the word timings (`clean`, `bold`, `plain`). |

All presenter, voice and CLI tests pass (`LAUNCHCLIP_MEDIA_TESTS=1 node --test
test/presenter.test.js test/voice_fal.test.js test/cli_help.test.js`).

### 4.1 Live findings (fal, 2026-12-04 to 12-10)

| Model | Route | Result | Price |
|---|---|---|---|
| `alibaba/wan-3.0/image-to-video` | native | Expressive gestures; a new voice every take; about 5 min a take. | $0.05/s |
| `minimax/h3-max/lip-sync/image-to-video` | lipsync | Face only, hands still, no prompt; about 1 min. | $0.05/s |
| `fal-ai/kling-video/ai-avatar/v2/standard` | lipsync | Gestures from the prompt, 720×1264, fast hands smear. | $0.0562/s |
| `fal-ai/kling-video/ai-avatar/v2/pro` | lipsync | 1072×1904, same motion as standard, sharper when still; **fake subtitles** in the armchair scene. | $0.115/s |
| `alibaba/wan-3.0-prime/reference-to-video` | reference | **Phase 0 run (§13.1):** lip-syncs to the reference audio and keeps the reference camera; about 2 min a shot at 720p. Schema: `reference_video_urls` (≤5, ≤15 s total, ≥16 fps, input seconds billed too), `reference_image_urls` (≤10), `reference_audio_urls` (≤5, ≤15 s), `audio`, `duration` (null = smart), `resolution` 480p/720p/1080p, `aspect_ratio` adaptive (follows the reference). | $0.05/s |
| `fal-ai/elevenlabs/tts/eleven-v3` | voice | Works; timestamps arrive as chunked character alignment. | $0.10 / 1k chars |
| `openrouter/router/vision` | judge | Claude Haiku 5.5 caught the fake subtitle in the right tiles. Gemini 2.5 Flash is retired on OpenRouter. | ~$0.0001 |
| `fal-ai/flux-pro/v1.1-ultra` (raw) | identity | Natural phone selfie. | $0.06 |
| `fal-ai/nano-banana-pro/edit` | keyframes | Identity held across three sets; smooths skin. | $0.15 |
| `openai/gpt-image-2` (+ `fal-ai/gpt-image-2/edit`) | identity | Available on fal; the kit uses gpt-image **2.6** (Arcads/Higgsfield). Not yet tested. | per image |

### 4.2 Gesture measurements (Kling Avatar v2, same clip)

Over the hands half of the frame: the calm prompt moved **about a third
less** (mean frame difference 3.6 against 5.3), so fewer frames smeared. Pro
moved exactly like standard. Even calm still smears at its fastest moments:
this is a model limit, not a prompt problem. ffmpeg's `blurdetect` did not
track visible smear (it read the knit texture) and must not be used as the
sharpness metric.

### 4.3 Spend so far

About $11.30 on fal across all tests (the takes, the A/B, voice, images, the
judge, and a third take 1 attempt still running when this was written). Every
call is in the workspace ledgers.

### 4.4 Known issues on the branch

- The two Remotion render tests in `test/pipeline.test.js` and `motion-render`
  fail in the cloud container because Remotion tries to download a browser
  from `remotion.media`. `motion-render` now honours
  `LAUNCHCLIP_REMOTION_BROWSER`; the pipeline path still does not. Use the full
  Chromium build, not the headless shell: the headless shell does not trust
  the proxy certificate for Google Fonts.
- `motion-render` (the paper-world engine) renders at 720×1280 and draws no
  captions by design. It is the wrong finish for UGC; `presenter captions` and
  the phone finish (§10) replace it for this format.
- `presenter record` (the skill path) does not take `--judge` yet.

## 5. The ai-reactions kit (the reference)

Files: `SKILL.md`, `prompts.md`, `characters/` (Mia, Nia, Ava, Lena: a 3:4
selfie portrait and a 6-view sheet each), `scripts/finish.py`,
`scripts/blind_test.py`.

### 5.1 Its rules

1. Reference clips you have the rights to (film them yourself, or written consent).
2. **Frame 0 is already mid-reaction.** No wind-up.
3. **2 to 3 s per hook, never past 4.** Chain 3 or 4 hooks for a 15 s video.
4. **Nobody talks in the hook.** Put a sound under it later.
5. 720p is enough. Compression hides small artifacts.
6. **Normal people, normal rooms**: freckles, acne marks, glasses, gap
   teeth; a messy bedroom, a kitchen at night; no studio light, no makeup
   look.
7. Label it, and never claim she is a customer.

### 5.2 Its pipeline

Character (gpt-image 2.6 portrait, then a 6-view sheet from it) → film a 4 s
reference clip (front camera, 1080p30, stabilisation off, arm's length,
slightly below eye level, a real lamp) → **Wan 3.0 Prime reference mode**
(Video 1 = clip, Image 1 = sheet, Image 2 = portrait, 9:16, 720p, duration =
the clip rounded up) → `finish.py` (trim, phone grade, grain, a sound under
it, hard cut to the app demo, TikTok caption, re-encode at 4 Mbps) →
`blind_test.py` (Gemini asked "real or AI?" per clip, not told it is AI).

The swap prompt (keep, verbatim in spirit):

> Replace only the person's identity in Video 1 with the woman from Image 1
> (character sheet) and Image 2 (face close-up). Use Video 1 as the strict
> reference for every frame: exact framing, camera angle and distance,
> handheld shake, motion blur, body position, hand movements ([the big
> moves]), facial expressions, mouth shapes, eye movements, blinks,
> background, lighting, auto-exposure changes and timing. Use Image 1 and
> Image 2 only for her face, [eyes], [marks], [eyebrows], [hair], skin tone,
> [accessory] and [top]. Ignore their pose, framing and background. Do not
> zoom, reframe, stabilize, add movements or reinterpret the scene. Do not add
> moles, marks or features that are not in the images. No text, captions or
> watermarks. Front-camera iPhone look: realistic skin texture with visible
> pores, slight noise, mild compression. No beauty filter, no skin smoothing.
> Audio: silent room tone only, no speech, no music.

### 5.3 Its characters against ours

| | Kit (Mia, Nia, Ava, Lena) | Our "Nia" (draft 1) |
|---|---|---|
| Framing | The selfie arm is in frame, a wide front-camera lens, slightly below eye level, off-centre | Centred, composed, no arm |
| Expression | Neutral, blank, mouth slightly open | A posed half-smile, lip balm |
| Skin | Uneven tone, under-eye shadows, a mole, acne marks, forehead shine | Clean and even |
| Distinctive detail | One signature accessory (hoops, thin glasses, nose ring, cross necklace) plus one or two marks | None |
| Room | Specific and lived-in (unmade bed, corkboard, fairy lights, kettle) | A generic tidy apartment |
| Identity references | Portrait **and** 6-view sheet (front, side, back × body and close-up) | One portrait |

The portrait prompt's key phrases: "Self-portrait selfie shot on an iPhone
front-facing camera, vertical 3:4, arm's length … [one or two real-looking
details: freckles, a small mole, a gap between her front teeth, faint acne
marks, a slightly crooked nose] … one signature accessory … [room] in [light],
[2 or 3 objects behind her]. Neutral relaxed expression, looking into the lens.
Phone-sensor grain, realistic skin pores and texture, natural imperfections,
slight shine on the forehead. No retouch, no smooth-skin filter, no beauty
filter, no makeup look, no AI look."

### 5.4 Its finish (`finish.py`)

Grade: `scale/crop 1080×1920, fps=30, eq=saturation=0.96:contrast=1.02,
noise=c0s=5:c0f=t+u:c1s=2:c1f=t, unsharp=3:3:0.2`. Audio: a 40 ms fade in and
50 ms fade out per hook. Concat, then the caption in white with a black
outline (fontsize 58, border 5) from y = 62 % of the height, wrapped at 31
characters, held through the demo. Last, a re-encode at 4 Mbps (max 4.5) so it
reads as re-uploaded. An optional "AI" corner tag.

### 5.5 Its captions (a different job from ours)

Hook captions are the hook's *voice*, in a Gen Z PSA tone ("WAIT you're
telling me you can [thing]???", "nobody told me you could [thing] 😭"): 2 or 3
lines, one or two words in CAPS, ending on ??? or 😭, no brand name. Twenty
patterns are in `prompts.md` §4. These are static overlays, not the
word-by-word captions `presenter captions` makes. Both are needed (§10.2).

## 6. Design principles

1. **Perform, then dress.** Motion (camera, body, timing) is decided before
   any paid call and comes from a reference clip. The model's job is identity,
   texture and light.
2. **Physics per shot.** Every shot declares how the phone is held, and the
   reference clip carries that motion. No shot is "handheld" in words only.
3. **Short and specific.** Reactions are 2 to 3 s and silent. Talking shots
   are one or two sentences. Many cuts are normal for the format and hide
   drift.
4. **Imperfect on purpose.** Character, room, framing, grade and compression
   all carry flaws a phone would have.
5. **Judged blind.** The bar is "a judge not told it is AI calls it real",
   checked per shot before the video is joined.

## 7. Motion sources

```
                 ┌────────────── persona: portrait + sheet + voice ───────────────┐
 shot list ──►   │  source 1: real clip ──┐                                       │
 (script,        │  source 2: Blender  ───┼─► Wan 3.0 Prime reference-to-video ──►│─► checks ─► finish
  reactions,     │  layout clip        ───┘   (Video 1 = motion, Image 1-2 = her,  │   (look,    (grade,
  camera mode)   │  source 3: still ─────────► image-to-video / avatar models      │    words,    captions,
                 └─────────────────────────────────────────────────────────────────┘    blind)    re-encode)
```

### 7.1 Source 1: real reference clips (later)

`presenter clip add <persona-or-library> <file> --kind reaction|talk
--rights own|consented [--move "hands over mouth, then on head"]` stores a clip
with its rights note and its big moves. Clips with burned-in text are refused
or cleaned first, because the model copies captions. A `talk` clip of someone
saying the take's line gives real mouth motion; its audio is replaced by the
persona's voice (fal speech-to-speech, to be tested) or kept if it is the
user's own voice for their own persona.

### 7.2 Source 2: Blender layout clips (build first)

A **presenter layout** is a short Blender render of a stand-in in a simple room
block, filmed by a phone camera rig whose motion is simulated from the shot's
camera mode. It is sent as Video 1. The point is control: the same take can be
re-rendered with a different hold, lens or reframe for free.

**Stand-in.** A seated or standing mannequin (head, neck, torso, upper arms,
forearms, hands as mittens). The BLENDER_RFC stand-in has no arms; a presenter
needs them, because the reference has to show where the hands go. It is keyed
from the shot's performance:
- head nods and tilts on stressed words (from the voice's word timings);
- the free hand lifting on key words (calm by default, §4.2);
- for reactions, the reaction's big move (§8.2) on a fixed curve, starting
  mid-move at frame 0;
- the phone arm's shoulder and elbow for handheld selfies, so the arm in
  frame matches the camera.

The stand-in is flat grey with a coloured face patch. The prompt says "Video 1
is the camera and the body blocking only; the person and room come from the
images", following the BLENDER_RFC tagging rule.

**Camera rig** (the physics model, shared by every renderer):

| Mode | How it is held | Motion (parameters are a starting point to tune against real clips) |
|---|---|---|
| `selfie-handheld` | Front camera at arm's length, slightly below eye level, 24–26 mm equivalent | Sway 0.2–0.4 Hz, ±10–15 px at 1080 wide; rotation ±0.4–0.8° at 0.25–0.9 Hz; tremor 6–9 Hz at ±1–2 px; breathing bob 0.2–0.3 Hz; a **reframe** (a quick 80–150 ms correction) every 3–6 s; the arm tires (a slow 1–2° droop over 10 s); a push in when she leans to the screen |
| `selfie-walking` | As above, while walking | Adds the step cycle: vertical bounce 1.6–2 Hz (±20–30 px), roll ±1.5° at half the step rate, forward travel |
| `propped` | Leaning on a dashboard, mug or books | Static apart from micro-vibration (engine idle 20–30 Hz sub-pixel in a car), one bump or settle when touched; slight tilt off level |
| `tripod` | Ring light or desk tripod | Locked, level; optional one-off nudge at the start |
| `held-by-friend` | Rear camera, someone else holding | Larger, slower sway (0.15–0.3 Hz, ±25 px), occasional follow pans, 26–35 mm |

Every mode also gets **phone camera behaviour** in the render: auto-exposure
breathing (±0.1 EV drifting over seconds, a step when a hand passes the lens),
a rolling-shutter skew on fast moves, a white-balance shift when the light
changes, and a small focus hunt when a hand comes close. These are cheap
compositor or post effects in the layout render, and they are exactly what
the kit's prompt asks Wan to copy ("auto-exposure changes").

Sets get a `camera` field (`car-yap` → `propped` or `selfie-handheld`,
`desk-setup` → `tripod`, `walk-and-talk` → `selfie-walking`, `armchair-night`
→ `selfie-handheld`), overridable per shot.

**Where the code lives.** Anything that imports `bpy` is GPL and lives in the
`launchclip-blender` package (BLENDER_RFC), not in LaunchClip. LaunchClip owns:
- the camera-rig maths (pure functions: mode + seed + duration → keyed
  transforms), so tests run without Blender and a non-Blender renderer can use
  them;
- the presenter layout contract (`presenter/layout/<take>.layout.json`);
- calling Blender headless.

`launchclip-blender` gains `presenter_layout.py` (stand-in with arms, the
phone rig, room blocks, the exposure and shutter effects).

**Fallback renderer** (no Blender): the same rig applied as a 2.5D warp of the
persona's keyframe (rotation, translation and scale per frame, ffmpeg).
Parallax is lost but the physics are kept. A 4 s test clip with this warp is
in the old session's container; the next session should rebuild it.

**Open access item:** `ClutchCut/launchclip-blender` was not reachable from
the cloud session (not found, or not shared with the Claude GitHub app). The
user's machine session should have it, or it needs adding to the app.
Blender 4.0.2 installs from apt in the cloud container; the Mac uses
`/Applications/Blender.app`.

### 7.3 Source 3: generated from a still (fallback, improved)

Kept for when no reference can be made. Improvements:
- Camera language per mode (§7.2 table, in words).
- The kit's skin and eye phrasing. Remove "frequent eyebrow movement, small
  eye widening"; add "eyes mostly on her own image on the screen just below
  the lens, natural blinks every 2–5 s, brief glances away while thinking, no
  rapid eye movements".
- Start frames from the kit-style portrait, re-checked for smoothing (§9.2).
- The model per route from §4.1: Kling Avatar v2 for lipsync with gestures,
  Wan 3.0 native for one-off voices. Avoid start frames with large empty or
  skin areas in the lower third (a fake-subtitle trigger, to be confirmed).

## 8. Shots: talking, reactions and the video shape

### 8.1 Shot list instead of paragraphs

The plan becomes a list of shots, each with a kind, a set, a camera mode, a
length and (for talk) its words:

```json
{ "shots": [
  { "id": "s1", "kind": "reaction", "reaction": "hand-over-mouth", "set": "bed-sitting", "camera": "selfie-handheld", "seconds": 2.6, "caption": "WAIT you're telling me you can [thing]???" },
  { "id": "s2", "kind": "talk", "set": "car-yap", "camera": "propped", "text": "Okay so nobody tells you this." },
  { "id": "s3", "kind": "demo", "file": "demo/app.mp4" },
  { "id": "s4", "kind": "talk", "set": "kitchen-counter", "camera": "selfie-handheld", "text": "Anyway. Save this." }
] }
```

The paragraph-per-scene syntax built in `1f619cd` stays as the short form; it
compiles to talk shots.

### 8.2 Reaction library (`kit/presenter/reactions.json`)

From the kit, each with its big moves (named in the prompt so the model does
not smooth them out) and the stand-in keys:

`hand-over-mouth` (hand slowly covers the mouth) · `jaw-drop-look` (jaw drop,
then a look into the lens) · `hands-on-head` · `gasp-cover-face` (gasp, then
both hands over the face) · `slow-no-way` (slow head shake) · `lean-in-wide`
(leans toward the phone, wide eyes) · `bed-overhead` (lying in bed, phone
above, eyes widen) · plus talk-adjacent beats: `laugh-break`, `okay-wait`
(hand up, pause), `hair-tuck`, `side-eye`.

Rules: frame 0 is mid-move, 2–3 s, never past 4, silent (room tone).

### 8.3 Video shapes

From the kit's §5 and the yap format:
- **Hook + demo:** a 2–3 s reaction, then 4–6 s of the app on a real phone
  (8–10 s).
- **Compilation:** 3–4 reactions (different personas, same caption), then the
  demo (15–20 s).
- **Yap:** a reaction hook, then 3–6 talk shots of 3–6 s across 2–3 sets
  with jump cuts, then a close. Talk shots stay short so drift and lip errors
  have no room.

## 9. Character pipeline

### 9.1 Persona v2 fields

```json
{
  "id": "mia",
  "portrait": "mia-portrait.jpg",
  "sheet": "mia-sheet.jpg",
  "identity_rights": "owned",
  "age": 22,
  "description": "fictional woman, olive skin, slightly asymmetric dark eyes, thick natural brows",
  "marks": ["light freckles across the nose", "a small mole on the left cheek"],
  "accessory": "small gold hoops",
  "hair": "long dark wavy hair, a little frizzy",
  "wardrobe": "a plain grey t-shirt",
  "rooms": { "bedroom": "messy bedroom in soft daylight, an unmade bed, a plant, a white door" },
  "voice": { "provider": "fal", "voice_id": "…" },
  "gestures": "calm"
}
```

`identity_image` stays as an alias of `portrait`. `marks` and `accessory` go
into every prompt ("do not add marks that are not in the images").

### 9.2 Making one: `presenter persona make`

1. **Portrait**: the kit's prompt, 3:4, two candidates. Model: gpt-image-2 on
   fal (closest available to the kit's 2.6), with Flux Ultra raw as the
   alternative; compare both once. The judge picks the one that looks least
   like AI (teeth, ears, hair edges, hands), and a person confirms.
2. **Sheet**: the kit's sheet prompt, 16:9, the portrait as reference.
3. **Room stills** per set, from the portrait, with a **smoothing check**: the
   judge compares skin texture against the portrait and rejects a smoothed
   edit.

The kit's four characters can be imported as ready personas (rights: the
user's, from their kit).

## 10. Finish

### 10.1 Phone finish (`presenter finish`)

Port `finish.py` into the pipeline (Node and ffmpeg, no Python):
- trim each shot to its length (models add frames at the end);
- the phone grade (§5.4), with grain strength per set (more at night);
- audio: the voice for talk shots, room tone or a chosen sound for reactions,
  fades at every cut;
- the hard cut to the demo;
- the re-encode at 4 Mbps so it reads as re-uploaded;
- an optional "AI" corner tag.

### 10.2 Captions

- **Hook caption** (static, kit style): 2–3 lines, white with a black
  outline, 62 % down, held through the hook or the whole video. Drafted from
  the 20 patterns with the product's one thing filled in, through the existing
  copy route, and linted for testimonials. Emoji are added in the editor
  (ffmpeg cannot draw colour emoji; Remotion can, if we render captions there).
- **Spoken captions** (talk shots): `presenter captions` as built, moved
  below the hook caption when both show.

## 11. Checks

| Check | How | Gate |
|---|---|---|
| Look (built) | Three frames plus a contact sheet against the portrait, through the fal judge: same person, no text, hands and face clean | Per take; a fail retries |
| Follows the reference (new) | Camera motion of output against the layout: global motion estimated from frames (phase correlation or optical flow on the background) must correlate with the rig's path; a "handheld" shot with motion below a floor fails | Per take |
| Eyes (new) | Blink rate in range (face landmarks, local), and no saccade bursts | Per take, warning first |
| Skin (new) | The judge compares a face crop to the portrait for smoothing | Per take, warning first |
| Words (built) | Transcript against the script | Talk shots |
| **Blind real-or-AI** (new) | The kit's prompt, not told it is AI, per shot, on the finished video: frames and contact sheets through the fal judge, or Gemini video when a key is set. Evidence is logged | Before join; a shot called AI with high confidence is remade or cut. People are the final check |

## 12. CLI

```
presenter persona make <dir> --brief "…" [--model fal:openai/gpt-image-2]   portrait ×2, sheet, rooms
presenter persona import-kit <kit>/characters                               the kit's four characters
presenter plan <ws> --shots shots.json | --script script.txt --set a,b,c
presenter layout <ws> [--renderer blender|warp]                              one reference clip per shot; free
presenter make <ws> --model alibaba/wan-3.0-prime/reference-to-video --route reference --judge fal --budget 5usd
presenter finish <ws> --demo demo.mp4 --caption caption.txt [--ai-tag]
presenter blind <ws>                                                          real-or-AI per shot
```

`--route reference` is the new default when a layout exists. The layout
animatic (layouts cut with the voice) is the free review stop before money is
spent, as in BLENDER_RFC.

## 13. Plan

| Phase | What | Exit test | Est. spend |
|---|---|---|---|
| 0 | **Prove the reference route.** One 4 s talk shot: the warp-rig clip of a kit character (Mia), her portrait and sheet, a 4 s slice of the fal voice, into Wan 3.0 Prime reference-to-video. Same again silent, as a reaction. | The output follows the camera path, lip-syncs to the audio, and passes the look check; a person cannot tell in a 5-person check. If lip sync fails, talk shots stay on Kling and only reactions use the reference route. | ~$1 |
| 1 | Persona v2 and `persona make` (kit prompts, sheet, smoothing check); import the kit's characters | A new character side by side with the kit's four: judged no worse | ~$1 |
| 2 | Camera-rig maths in LaunchClip with tests; the warp renderer; set camera modes; the `follows the reference` check | Measured motion matches the mode table; tripod shots measure still | $0 |
| 3 | `presenter_layout.py` in launchclip-blender (stand-in with arms, rig, room blocks, exposure and shutter effects); `presenter layout --renderer blender` | Layout animatic reviewed; the same shot through Wan from the Blender layout against the warp layout | ~$2 |
| 4 | Reactions library, shot list, `presenter finish`, hook captions | Hook + demo video end to end | ~$2 |
| 5 | Blind test, eye and skin checks | A 20 s yap video called real by the blind judge on every shot | ~$5 |
| 6 | Source 1: real clips (`presenter clip add`, rights, text removal, speech-to-speech) | A filmed reaction swapped to a persona | ~$1 |

### 13.1 Phase 0 results (2026-12-10)

One talk shot and one silent reaction of the kit's Mia through
`alibaba/wan-3.0-prime/reference-to-video` (720p, 9:16, prompt expansion on).
Video 1 was a warp-rig clip of her portrait (selfie-handheld: sway, tremor, one
reframe, exposure breathing); Image 1 her sheet, Image 2 her portrait. The talk
shot's Audio 1 was a 4.99 s fal ElevenLabs v3 line. Prompts follow the kit's
swap prompt (§5.2), with Video 1 named as "the camera only".

| | Talk (5 s, audio on) | Reaction (3 s, silent) |
|---|---|---|
| Time | 107 s | 119 s |
| Cost (estimated at $0.05/s, input and output) | about $0.50 | about $0.30 |
| Camera (`src/layout/follow.js` alignment, 6 fps) | 4.2 px a step against the rig's 3.6; 1 of 29 steps still (draft 1: every frame still) | 3.5 px a step against 3.2; 0 of 17 still |
| Words | Whisper hears the line word for word | — |
| Voice | The output's track is the reference line (envelope correlation 0.99, 70 ms late), with the lips on it | — |
| Identity | Face, freckles, mole, hoops and t-shirt held; no extra marks; no text | Same |
| Eyes | Blinks, two glances away while thinking | Glances down at the phone, then up to the lens |
| Hands | Out of frame, as asked | Hand over the mouth, no smear |
| Kit rules | — | **Fails frame 0**: starts neutral, mouths a word, the hand arrives at about 1 s |

What it decides:

1. **Talk shots use the reference route.** Wan does more than take timing from
   the audio: it lip-syncs to the line and plays it as its own track. No
   lip-sync pass is needed, and the Kling fallback in the exit test is not
   needed. To lay the clean voice file over it, delay the voice 70 ms (or keep
   Wan's track).
2. **The rig's camera survives the model.** A still moved by the rig came back
   just as handheld, and nothing was stabilised. This supports building
   phase 2 before Blender.
3. **A still cannot carry a reaction's move.** The prompt alone gave the move
   but added a wind-up. Trimming the first second is the cheap fix to try. The
   real fix is a reference with the move in it (phase 3's stand-in with arms,
   or phase 6's filmed clips).

Not yet done: the five-person check, the blind judge, and the cost confirmed on
fal's dashboard.

## 14. Risks and open questions

- **Wan 3.0 Prime reference mode with audio:** answered in phase 0
  (§13.1). It lip-syncs and plays the reference line as its own track.
  Still open: whether that holds for longer lines, other voices and other
  personas.
- **Reactions from a still:** the big move came from the prompt alone and the
  model added a wind-up before it (§13.1). The frame-0 rule needs a reference
  with the move in it (Blender stand-in with arms, or a filmed clip).
- **A grey stand-in as Video 1:** the model may copy the mannequin's flat look.
  Mitigations: tag it explicitly, add a rough texture pass, or render the
  stand-in with the persona's colours.
- **Fake subtitles:** seen twice on Kling in one scene. Keep the look check
  on by default whenever a judge is reachable, and record the trigger
  conditions as they recur.
- **Cost:** the reference route bills input seconds too ($0.05/s in and
  out), so a 3 s reaction with a 3 s reference is about $0.30; a 30 s yap with
  six talk shots is about $3–4 before retries.
- **Rights:** source 1 needs consent for every filmed person (kit rule 1). The
  disclosure label at upload stays required for every source.
- **Blender in CI:** layout rendering must stay optional (the warp renderer is
  the fallback) so tests run without Blender.

## 15. Handoff notes for the next session

- The groundwork is merged (#1017).
- The kit is at `~/launchclip-videos/ai-reactions-kit` on the user's Mac. The cloud copy
  was in an ephemeral container.
- Draft 1 assets (the Nia persona, keyframes, takes, `nia-draft-1.mp4`) lived
  in the old cloud container only. The user has the draft video. Nothing in
  this plan depends on them.
- In a cloud container: Node `fetch` through the proxy needs
  `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt` and
  `FAL_KEY=proxy-injected`; Remotion needs
  `LAUNCHCLIP_REMOTION_BROWSER=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`.
  On the Mac, a real `FAL_KEY` in the launchclip env file is enough.
- Phase 0 is done (§13.1). Next is phase 2: the camera-rig maths with tests,
  the warp renderer in LaunchClip, set camera modes and the follows-the-reference
  check. Phase 0's throwaway `rig.sh` (hand-tuned sines) is the starting point.
