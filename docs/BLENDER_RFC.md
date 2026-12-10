# RFC: Blender layout for generated shots

Status: phases 1 and 2 built: `launchclip layout build|approve` (sets, stand-ins, storyboard camera, layout clips, id passes, voice slices, the layout animatic), the brief's reference half and the fal.ai reference call (seedance-2.5 schema checked 2026-12-07). Phase 0 (a paid test shot), anchors (phase 3), the checks (phase 4) and the tracked and performed cameras are open. The first version renders with Workbench, not Eevee, and the starter set comes from the bible's world kind and props, not a model
Date: 2026-12-07
Builds on: [ANIMATION_PIPELINE_RFC.md](ANIMATION_PIPELINE_RFC.md) (the
bible, the animatic, the hand-in contract and its fallback),
[GENERATED_FOOTAGE_RFC.md](GENERATED_FOOTAGE_RFC.md) (the generator, the
fal.ai adapter, the ledger and the money gate),
[GENERATED_PRESENTER_RFC.md](GENERATED_PRESENTER_RFC.md) (voice first, takes
checked and retried), [LOCAL_GENERATION.md](LOCAL_GENERATION.md) (what a Mac
can and cannot generate), [WEBGL_SCENES_RFC.md](WEBGL_SCENES_RFC.md)

## 1. Summary

A video model told "slow push-in, then pan left to the dog" guesses. It
guesses differently every time, and each guess is paid for. A video model
given a **reference video** of that exact move follows it. Public tutorials
show the method working (§13): block the scene out in Blender with plain
low-poly shapes, animate the action, set the camera, render a rough clip, and
hand that clip to a reference-to-video model together with stills of the
characters and the place. The model keeps the camera, the staging and the
timing, and paints in everything else.

This RFC adds that method to LaunchClip as a **layout stage** between the
animatic and the generator:

- every place in the bible is built once as a 3D **set**, so every shot there
  shares one geography;
- every shot gets its action and camera in that set, timed to the voice the
  animatic already locked;
- Blender renders each shot headless into a **layout clip**, and the layout
  clips are cut into a **layout animatic** for review before anything is
  paid for;
- the generator sends each shot's layout clip, its reference stills and its
  slice of the voice to a reference-to-video model on fal.ai;
- checks decide whether the generated clip followed the layout and the
  voice; a shot that never passes falls back to its layout render, then to
  the code-drawn shot, as hand-in does today.

The run is automated end to end. It stops for a person at one place by
default (the layout animatic, which costs nothing to make) and otherwise only
when a budget or a check says so.

## 2. Goals and non-goals

**Goals**

- Camera, staging and timing fixed in 3D, not in prompt words.
- One set per place, reused by every shot there.
- The voice the user chose (Kokoro, an ElevenLabs voice id including their own
  clone, or their own recording) is the master track; generated clips match
  it, never replace it.
- Unattended by default, with stops a user can turn on at every stage.
- No money spent before the layout animatic is approved, and none without a
  quote that fits the budget (the existing money gate).
- Every shot can always be rendered: generated, else layout render, else the
  code-drawn shot.
- Sets are text (`SET.json`), so they are diffable, testable and rebuildable
  headless in CI.

**Non-goals**

- Real 3D characters. Stand-ins are blocks with a colour id; the video model
  paints the people from the character sheets. Rigged 3D characters are a
  separate project.
- Local video generation as the default finish. On a 24 GB Mac it is a night's
  work for a Short and below the quality of hosted models
  ([LOCAL_GENERATION.md](LOCAL_GENERATION.md)). The provider contract keeps it
  possible (§7.5).
- Bundling Blender, or any Blender code inside the MIT package (§10).
- An interactive Blender editor inside the studio. Editing a set by chat is an
  agent skill (§5.6).

## 3. Where it plugs in

```
script → bible → voice → storyboard → animatic                      (exists)
                                          │
                                          ▼
        SET.json per place → .blend   (§5.1, headless Blender)
        action + camera per shot      (§5.2, §5.3)
        layout clips + stills         (§5.4)
        layout animatic               (§5.5)  ── stop: approve layout
                                          │
                                          ▼
        anchors: layout stills → image edit → reference stills  (§7.2)
        quote → budget                                           (exists)
        drafts: reference-to-video per shot                      (§7.3)
        checks: follows layout? matches voice?                   (§8)
        finals for passing drafts                                (exists: tiers)
                                          │
                                          ▼
        HANDIN.json → hand-in check → sound, captions → gates → critic  (exists)
```

The layout stage writes the same things the generator already reads. Today
`storyBrief` (`src/generate/brief.js`) sends one animatic frame per shot as a
layout reference. With a set, that frame becomes a Blender still, and the
brief gains a third step, `reference`, carrying the layout clip.

New stage flags follow the existing pattern: `make --animation
--stop-after layout` and `--approve layout`, beside `bible`, `animatic` and
`drafts`.

## 4. Contracts

### 4.1 `sets/<place>.set.json`

One per place in the bible's world. Units are metres; up is +Z, as in
Blender.

```json
{
  "schema": "launchclip.set.v1",
  "place": "apartment",
  "bible_hash": "sha256:…",
  "bounds": [12, 8, 3],
  "blocks": [
    { "id": "door", "shape": "box", "at": [0, -4, 1], "size": [1, 0.1, 2.1], "colour": "#6b4f3a" },
    { "id": "desk", "shape": "box", "at": [3, 2, 0.4], "size": [1.6, 0.8, 0.8], "colour": "#3a3a3a" }
  ],
  "lights": [ { "kind": "area", "at": [0, 0, 2.9], "power": 300, "colour": "#ffd9a8" } ],
  "marks": { "doorway": [0, -3.5, 0], "desk_chair": [3, 1.2, 0] },
  "locked_blend": null
}
```

- `blocks` are primitives only (box, cylinder, sphere, plane). The tutorials
  agree that detail in the layout hurts: the video model copies blocky
  texture instead of replacing it.
- `marks` are named floor positions the shots stage to, so a shot says
  "walks from doorway to desk_chair", not coordinates.
- `locked_blend`: a hand-edited `.blend` can replace the build. It is pinned
  by its hash; when it changes, every layout clip from it is stale.

### 4.2 Stand-ins

Each cast member in a shot is a stand-in: body block, head block, no arms,
sized from the bible (height, build), coloured from a fixed palette that is
also written to a colour-id table, so a check can find each character in a
frame. Props the action names are blocks too.

### 4.3 `layout/<shot>.layout.json`

```json
{
  "schema": "launchclip.layout.v1",
  "shot": "s3",
  "set": "apartment",
  "seconds": 4.2, "pad_seconds": 0.5, "fps": 24,
  "camera": { "source": "storyboard", "lens_mm": 35, "keys": [ { "t": 0, "at": [0, -6, 1.6], "look_at": "doorway" } ] },
  "action": [ { "who": "wife", "from": "doorway", "to": "desk_chair", "start": "word:late", "end": 3.1 } ],
  "files": { "clip": "layout/s3.mp4", "first": "layout/s3.first.png", "ids": "layout/s3.ids.mp4" },
  "layout_hash": "sha256:…"
}
```

`start` and `end` take the same anchors the storyboard does (`word:<text>`,
seconds), resolved against `NARRATION.json`. `layout_hash` covers the set, the
shot's action and camera, and the Blender version; it joins the brief hash,
so a changed layout is a new brief and is never matched to an old paid clip.

### 4.4 The brief's `reference` step

`storyBrief` gains, for a shot with a layout:

```json
"reference": {
  "video": "layout/s3.mp4",
  "images": [ { "file": "bible/sheets/wife.png", "tag": "the wife" }, { "file": "anchors/apartment.png", "tag": "the apartment" } ],
  "audio": { "file": "layout/s3.voice.wav", "tag": "the wife's line" },
  "follow": "camera path, framing, staging and timing of the video"
}
```

The prompt names each reference by position and tag ("Video 1 is the camera
path and staging; Image 1 is the wife; Audio 1 is her line"). Tagging every
reference is what the tutorials single out as the step that makes this work.

## 5. The layout stage

### 5.1 Building a set

`launchclip layout build <project>` writes each place's `SET.json` from the
bible's world (a model call with the existing planning route, or by hand) and
builds it with Blender run as a separate program:

```
blender -b --factory-startup --python <launchclip-blender>/build_set.py -- sets/apartment.set.json sets/apartment.blend
```

`launchclip doctor` finds Blender (`PATH`, then `/Applications/Blender.app`
on macOS) and reports its version. No Blender, no layout stage: the story
falls back to today's animatic-frame references, with a notice.

### 5.2 Action

One camera key on the first frame unless the shot's camera says otherwise;
stand-ins move between marks on the timings in `layout.json`, eased
slow-fast-slow. Gestures the blocks cannot show (a frown, rocking a baby) stay
in the prompt; the layout only carries where things are and when.

### 5.3 Camera

Three sources, chosen per shot by `camera.source`:

1. **`storyboard`** (default): the shot's framing and move become keys, using
   the kit's measured motion curves.
2. **`tracked`**: a phone clip of a real walk-through is solved with
   Blender's camera tracker, and the solved path drives the shot's camera.
   Human movement, no new device code.
3. **`performed`** (later, §11 phase 6): a phone in the studio drives the
   camera live while the shot plays, and the take is saved as keys.

### 5.4 Layout render

Per shot, headless, at the animatic's exact frames plus padding:

- `layout/<shot>.mp4`: Eevee, flat lighting, the reference clip;
- `layout/<shot>.first.png`: its first frame, which replaces the animatic
  frame as the image reference;
- `layout/<shot>.ids.mp4`: flat colour ids, emission only, for the checks in
  §8.

Depth and line-art passes are out of scope until a local or hosted model
needs them (§7.5).

### 5.5 Layout animatic

The layout clips are cut into `renders/layout-animatic.mp4` with the real
voice and captions, exactly as the animatic is, and shown in the studio. This
is the one default stop: approving it is approving every camera and every
staging decision while they are still free to change. A note on a shot
(`"tighter on the desk"`) is a retake of that shot's layout only.

### 5.6 Editing a set by chat (agent skill)

A skill for an agent with the Blender MCP add-on: open the set's `.blend`,
change it by conversation ("bigger, emptier, move the desk to the window"),
and write the result back to `SET.json` (or save it as `locked_blend`). The
CLI path never needs it.

## 6. Voice is the master track

The voice is made before the animatic, as today, by any of the existing
providers:

| Voice | Provider | Word timings |
|---|---|---|
| Kokoro | `src/voice/kokoro.js` | the model's own |
| ElevenLabs, any voice id (a user's own clone included) | `src/voice/elevenlabs.js` | ElevenLabs' character alignment |
| The user's recording | `src/voice/supplied.js` | local Whisper, aligned to the script |

Its word timings fix every shot's length, which fixes the layout clip's
length and the length requested from the video model; no one matches
durations by hand.

Each shot's slice of the voice (with the shot's padding) is written to
`layout/<shot>.voice.wav` and sent as the audio reference, so the model's
mouths follow the real line. **The model's own audio is always discarded.**
The mix is LaunchClip's, as it already is for generated shots
(`audio: "none"` in the brief), so the voice is identical in every shot
whichever model drew it.

For a recorded voice there are two orders, both already supported for
filmed videos: record first and lay out on the real timings, or lay out on a
stand-in voice (`shoot draft`) and move the layout onto the recording
afterwards (`shoot retime`), which re-renders only the layout clips whose
timing changed.

## 7. Generation

### 7.1 Provider

The fal.ai adapter (`src/generate/providers/fal.js`) gains a reference call.
Candidate endpoints, read 2026-12-07 and to be confirmed in phase 0:

- `bytedance/seedance-2.5/reference-to-video`: reference videos, images and
  audio in one call, addressed by position in the prompt; draft tier then
  1080p.
- `kling/v4/reference-to-video` and
  `fal-ai/kling-video/o3/…/video-to-video/reference`: a second family on the
  same contract, for price and fallback.

Models stay the user's choice (`--generate-video fal:<endpoint>`,
`--generate-draft-video fal:<endpoint>`); nothing is chosen for them.

### 7.2 Anchors

A layout still of each place goes through the image step as an edit ("this
reference, as a realistic, cinematic live-action still"), with the bible's
place description. The result is checked against the bible with the existing
keyframe check (`generate check`) and becomes that place's reference still
for every shot there. Character sheets come from the bible unchanged.

### 7.3 Drafts, then finals

Unchanged from the generator: the batch is quoted, held to `--budget`, three
attempts per shot, drafts for every shot, finals only for drafts that pass.
Every call is logged in `qa/generation-log.jsonl` with the brief and layout
hashes.

### 7.4 Uploads

The adapter inlines local files as base64 `data:` URIs today. That is fine for
stills and risky for a ten-second clip; reference videos and audio go to fal's
storage upload first, and the brief records the uploaded URL with the file's
hash, so a retry does not upload again.

### 7.5 Local

The contract does not depend on fal. A ComfyUI workflow that takes a
reference video (and, if it wants them, depth or line-art passes, added to
§5.4 then) plugs in as `local:<workflow.json>`, as other local models do.
It is not the default (§2).

## 8. Checks and fallbacks

| Check | When | How (first version) | On failure |
|---|---|---|---|
| Anchor matches the bible | after each anchor | existing keyframe check | retry, then stop for a person |
| **Follows the layout** | after each draft | camera: global motion per frame of the draft against the layout clip; staging: each character's position against `ids.mp4` at sampled frames, via the vision judge | retry with the failure as one prompt line; after three, fall back |
| **Matches the voice** | after each draft with a speaker on screen | mouth open/closed over time against the voice's energy, at sampled frames, via the vision judge | as above |
| Hand-in check | after finals | existing | existing fallback |
| Critic | whole video | existing | existing retakes |

Fallback for a shot, in order: the generated clip, else the layout render
styled with the bible's colours (Eevee, no model), else the code-drawn shot.
A video never fails to render because a model did.

Measured versions of the two new checks (motion fields, face landmarks)
replace the vision judge once phase 0 shows how far a passing clip drifts.

## 9. Automation and stops

Unattended by default:

```
launchclip make "<prompt>" --animation \
  --generate-video fal:<endpoint> --generate-draft-video fal:<endpoint> \
  --budget 20usd --approve layout
```

| Stop | Default | Turn on / off |
|---|---|---|
| Bible | off | `--stop-after bible` / `--approve bible` |
| Layout animatic | **on** | `--approve layout` to skip it |
| Quote over budget | on | always: no budget, no paid call |
| Anchor fails twice | on | — |
| Drafts | off | `--stop-after drafts` / `--approve drafts` |
| Many shots fell back | on when more than a third did | `--allow-fallback` (new) |

In the studio, each stop is an item on the project; everything not waiting on
it keeps going. Scheduled runs (`launchclip unattended`) treat a stop as the
end of that run, as they do today.

## 10. Licensing

Blender is GPL, and Blender's FAQ says Python scripts that use its API must
be GPL when they are shared. LaunchClip is MIT. So:

- the scripts Blender runs (`build_set.py`, `render_layout.py`, the camera
  solve) live in a **separate package, `launchclip-blender`, licensed
  GPL-3.0-or-later**, installed alongside, never bundled into the MIT package;
- LaunchClip talks to them only by running Blender as a separate program with
  files in and files out (`SET.json`, `layout.json`, `.blend`, `.mp4`);
- `THIRD_PARTY_NOTICES.md` names the package and its licence;
- what users make with it (sets, layout clips, videos) is theirs, as the same
  FAQ says of anything made with Blender.

The boundary should be confirmed before phase 1; nothing GPL lands in this
repository.

## 11. Delivery plan

Each phase is useful alone.

0. **The test shot (no code).** One dialogue shot by hand: a Blender layout
   clip, two reference stills and a Kokoro line, sent to Seedance 2.5
   reference-to-video on fal. Measure: does it follow the camera, do the
   mouths follow the line with its audio dropped, what does a draft and a
   final cost, how long does a call take. Repeat on one Kling endpoint.
   The answers set §7.1 and the thresholds in §8. If mouths do not follow,
   phase 4 adds a lip-sync pass (the presenter's fal lip-sync route) before
   anything else.
   **Run 2026-12-10** on one shot (Foal speaks, Mare answers off screen;
   2.5 s, a 3.1 s layout clip, a Kokoro voice slice). Start frame by
   `fal-ai/nano-banana/edit`; video by `bytedance/seedance-2.5/reference-to-video`
   (draft mode, then 480p) and `kling/v4/reference-to-video` (1080p, 4 s at
   $0.157 a second, the only one of the two with a listed price).
   - **Voice:** Seedance spoke the reference line word for word (Whisper
     matches it), Foal's mouth moved on Foal's line and closed for Mare's
     off-screen line. Kling has no audio input and invented speech; muted in
     the edit, but its mouths do not match the voice. Voice-first works on
     Seedance; Kling needs the lip-sync pass for any speaking shot.
   - **Camera and staging:** both kept the character, the style and the turn
     toward the off-screen speaker. Seedance kept the start frame's framing
     over the layout's and pushed in; Kling kept the full figure closer to the
     layout's framing.
   - **Start frame:** kept the characters but not the layout's framing, and
     dropped the starting gate. Fixed in the brief: the keyframe is told to
     compose as the layout and the props are named.
   - **Run 2, same day:** with the keyframe told to compose as the layout,
     the start frame matched the layout's framing (full figure, left of
     centre, the prop on the right). "The grey block is the starting gate"
     made it draw a grey slab; naming the thing to draw in the block's place,
     and forbidding grey shapes, drew a real gate. The Seedance draft kept
     the gate and the line (word for word again), but pushed in much further
     than the layout's slow push: camera fidelity is the next thing to
     measure.
   - **Follow check built** (`src/layout/follow.js`): the clip's camera,
     measured by aligning frames six times a second, against the layout's
     camera keys. On the test clips: the layout clip itself measured a 6%
     push against 10% planned (passes); run 2's draft a 46% push and a drift
     (fails, retried with the planned move in the prompt); Kling and the
     Seedance final held still (pass: within the 12% tolerance of a 10%
     push). The repo's camera tracker, built for real footage, could not
     follow these flat cartoon frames.
   - **Motion test, same day:** a handheld follow of a gallop and a
     selfie, 4.6 s each, through `fal-ai/wan-vace-14b/depth` (depth from the
     layout clip, the start frame, the character sheet) and
     `fal-ai/kling-video/o3/standard/video-to-video/edit` (the layout clip
     restyled). VACE kept the camera (the selfie passed the follow check; the
     follow slid the scenery further than planned) but drew each block as
     what it looks like: Foal became a pale post, the selfie block a camera.
     Kling kept Foal, his gallop and the look, but held the follow camera
     nearly still (Foal ran on the spot) and kept the blocks as objects:
     trees as green poles, a gate as a crate, a spare post beside Foal.
     Seedance costs about $2.50 a draft, not the $1 assumed; fal lists no
     price for it, which is what `--assume-cost` is for.
     Next: stand-ins and scenery that read as what they are (a low-poly
     horse in the character's colours, trees with crowns), so a model that
     keeps the motion also keeps the cast.
   - **Figures, same day:** with rough figures in the cast's colours, eyes,
     trees with crowns and a path, VACE kept Foal as Foal and kept the
     camera: both shots passed the follow check (the run: 66% and -0.84
     against the layout's 60% and -0.72). Left over: the gallop came out as a
     stiff trot, the grey block came back as a dark green box, the selfie
     face barely moves and took a dark mark on the muzzle, and the light
     stays as grey as the render. About $0.80 (two start frames, two VACE
     clips).
   - **Gallop and light, same day:** legs in pairs a beat apart (diagonal
     pairs had read as a trot), the body rising and rocking, a sunny sky and
     standard colour. The run now gallops, with all four feet off the ground
     at times, and passed the follow check again; the grey block came back
     as a bench. The selfie lost the muzzle mark and looks like the sheet,
     but failed the check (it drifted 0.29 down and 21% in against a near
     still plan), and the mouth still barely moves: speech belongs to the
     voice line, not the layout. About $0.83.
   - **Lip-sync, same day:** a 4.1 s Kokoro line on the VACE selfie.
     `fal-ai/sync-lipsync/v2` ($3/min) returned the clip with the voice and
     the face all but unchanged: VACE had drawn Foal with no mouth (it kept
     the figure's plain muzzle, not the start frame's open smile), so there
     was nothing to move. `fal-ai/kling-video/lipsync/audio-to-video` found
     no face on a cartoon foal. Both take hosted URLs only, not data: URIs.
     A talking shot is better made where the voice drives the generation
     (Seedance with audio, which synced Foal's mouth in the scene run).
   - Not yet measured: the mouth check (§8), Seedance's real cost
     per call (see the fal dashboard), a 720p or 1080p Seedance final.
1. **Sets and layout.** `SET.json`, the GPL package, `layout build`, layout
   clips and stills, the layout animatic in the studio, `--stop-after
   layout`. Useful alone: better image references for today's generator.
2. **Reference generation.** The `reference` step in the brief, fal uploads,
   tagged prompts, voice slices, the Seedance adapter.
3. **Anchors.** Layout stills through the image edit, checked against the
   bible.
4. **Checks and fallback.** Follows-the-layout and matches-the-voice, the
   styled layout render as fallback.
5. **Tracked camera** and the set-editing agent skill.
6. **Performed camera** from a phone in the studio.

## 12. Risks and open questions

1. **Mouths with the audio dropped.** The whole voice-first design assumes
   the model follows an audio reference closely enough. Phase 0 answers it.
2. **Cost.** Reference calls with several inputs may price above image to
   video. The quote is read live; phase 0 records real figures.
3. **Stand-ins read as characters.** The model may keep a block where a person
   should be. The tutorials say plain blocks work; the ids check catches it.
4. **Set drift between shots.** Anchors fix the look per place, but a model
   can still redress a room between shots. Measure in phase 0 with two shots in
   one set.
5. **Blender versions.** Scripts are tested against one Blender major
   version; `doctor` warns on others, and `layout_hash` includes the version.
6. **Who writes `SET.json`.** A model from the bible, the user by hand, or the
   agent skill. The first version is the model; quality is unmeasured.

## 13. Sources

- [Claude + Blender Is The Best Way To Make AI Videos (Full Course)](https://www.youtube.com/watch?v=OO6J2w_FBnE):
  low-poly layout, render, realistic stills from layout screenshots, tagged
  references, duration matched to the reference.
- [Claude + Blender Got Even Better for Making AI Videos](https://www.youtube.com/watch?v=p6ieQXvH-bw):
  one camera key, the camera performed by a phone, blocks for bodies.
- [Seedance 2.5 workflows (fal)](https://fal.ai/learn/tools/seedance-2-5-workflows),
  [Kling 4.0 vs Seedance 2.5 (fal)](https://fal.ai/learn/devs/kling-4-0-vs-seedance-2-5),
  [Kling 4.0 reference-to-video](https://fal.ai/models/kling/v4/reference-to-video/api),
  [Kling O3 video-to-video reference](https://fal.ai/models/fal-ai/kling-video/o3/4k/video-to-video/reference/api).
- [Blender FAQ (licensing of scripts)](https://www.blender.org/support/faq/),
  [Blender extension licences](https://docs.blender.org/manual/en/dev/extensions/licenses.html).
