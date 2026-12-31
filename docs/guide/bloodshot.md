# Bloodshot (experimental, optional local 3D plates)

Use Bloodshot when the idea needs a repeatable physical camera move, original
procedural product geometry, lighting/material studies, a safe exploded view,
or stylised simulation. This is an optional *source of footage*: LaunchClip
still composes, edits and delivers with its normal renderers. It does not
replace Remotion/HyperFrames, automatically author/compile films, or claim
feature parity with the upstream renderer.

## Prepare an approved film

Compatibility target:
[Bloodshot 0.1.1](https://github.com/anomalyco/bloodshot/tree/v0.1.1),
Blood 0.0.23. Read its
[setup](https://github.com/anomalyco/bloodshot/blob/v0.1.1/docs/setup.md) and
[first-film guide](https://github.com/anomalyco/bloodshot/blob/v0.1.1/skills/bloodshot/references/first-film.md).
Install and verify the pinned upstream toolchain separately if desired;
there are **no** downloads, installs, updates or compiler launches in this
adapter. The standalone viewer is not the film compiler. Windows and other
upstream versions are outside the preview's compatibility target.

With an agent, design a *new* .blood film in the user's approved local
Bloodshot checkout. Use its own authoring skill/compile tools, physical
camera, lighting and material instructions for the shot. Expose a few typed
numeric parameters (e.g. roughness, key light angle); review the source, its
local inputs and the first frames. Compile the explicitly named film using
upstream's source-checkout build command (`./scripts/bloodshot build <id>`).
Keep the native executable in `target/<id>`. Do not execute an unreviewed
download or arbitrary generated code. An approved manifest pins the source
and executable bytes; it cannot prove how the binary was built or sandbox
native code. Only use trusted code and assets in a user-approved working
directory. The upstream engine is MIT, but preserve separate third-party
notices and verify rights to all inputs/outputs.

Place a manifest beside the Bloodshot checkout's `src` and `target` folders.
Use SHA-256 hashes of the actual reviewed files, not the example values:

```json
{
  "schemaVersion": "launchclip.bloodshot.v1",
  "bloodshotVersion": "0.1.1",
  "bloodVersion": "0.0.23",
  "timeoutMs": 120000,
  "scenes": [{
    "id": "cup",
    "description": "A fictional ceramic cup, dolly across soft studio lighting",
    "source": "src/examples/flagship/cup.blood",
    "sourceSha256": "<64 lowercase hex characters>",
    "binary": "target/cup",
    "binarySha256": "<64 lowercase hex characters>",
    "inputs": [],
    "width": 640, "height": 360, "fps": 24,
    "from": 0, "to": 72, "stillFrame": 36,
    "shutterSamples": 1, "spp": 8,
    "parameters": {"glaze": 0.4},
    "license": "user-authored"
  }]
}
```

Optional `inputs` lists reviewed local runtime files as objects
`{"path":"assets/texture.png","sha256":"<digest>"}`. Pin every relevant
runtime input, including additional source/assets when needed; this isn't
a dependency-discovery system. The declared version is an explicit
compatibility pin, not a verified build attestation. A change to a pinned
file requires review and a new digest; paths may not escape the checkout
or use symlinks. The manifest is user-approved, never a model-generated
shell command. Params are fixed bounded numbers; no free-form flag or
command values from the planner. Rendering a new variant means editing
and reviewing the manifest (and rebuilding if its source changes).

Preview settings are bounded: up to 1080p pixels (even dimensions), 12–60fps,
up to 15 seconds including the start frame but excluding the end frame,
1–8 outer shutter samples and 1–128 samples per pixel. Lower resolution,
8 spp and 1 shutter sample are useful for first inspection, not a claim of
final quality; inspect motion, revise and use higher approved quality
where the film needs it. The movie command uses upstream's `master` preset
with explicit width, height, scale 1, fps and shutter-sample overrides.
Every output is checked with FFprobe and FFmpeg. Clips are silent picture
plates (audio, if present, is stripped without re-encoding the video).
Only PNG and H.264 MP4 are accepted.

## Doctor, render, use in the storyboard

```sh
launchclip bloodshot doctor /local/bloodshot/approved.json
launchclip bloodshot render /local/bloodshot/approved.json --scene cup --kind image --out ./plates
launchclip bloodshot render /local/bloodshot/approved.json --scene cup --kind video --out ./plates
```

Doctor verifies file fingerprints and FFmpeg/FFprobe availability, not a
native render. Render writes a new directory under the chosen output root
with the checked file and a receipt (JSON on stdout). It never overwrites
an earlier successful result; on failure it removes its partial output.
The receipt records exact settings, manifest/source/binary/output hashes,
native render wall time and total checked wall time (neither includes
authoring or compiling). It records $0 paid provider cost; electricity,
computer time and the agent itself still have a cost. Compare repeat runs
at the same settings and hardware, separate compilation, cold/warm native
render and media checks, and judge actual decoded pictures. The receipt
does not establish cross-backend deterministic equality or visual quality.

The subscription-agent route can simply hand the checked still/clip to the
existing asset workflow; this needs no headless API. The headless planner
can also opt into the local provider:

```sh
launchclip make "A short story about a fictional cup, featuring the approved cup scene" \
  --asset-provider bloodshot --bloodshot-manifest /local/bloodshot/approved.json \
  --music none --sfx off --out ./film
```

Headless make still uses its normal explicitly configured model for
direction, script and planning. Native assets themselves never make an API
call. The planner sees the catalogue and can request the *exact* approved
identifier: `{"kind":"shot","shows":"bloodshot:cup","type":"video"}`.
It can't create a binary, choose an arbitrary executable, or pass command
arguments. It may opt for graphics or existing media instead when no scene
fits. Unknown scenes, failed rendering and too-short clips are reported as
unavailable, so the ordinary repair/fallback path applies; inspect
`MAKE.json` and `qa/bloodshot/` for checked results and provenance. The
provider is serial, at most twelve attempted renders per planning pass;
standard make only (fast draft deadlines are unsuitable for native 3D).
No automatic background plates, external asset command, or `--generate`
combination. For presentations, render the still separately and provide its
actual image file.

## Compose 3D with HTML, not in place of HTML

Native 3D is for the physical picture: camera, light, material, geometry and
motion. Author a clean source shot with sufficient negative space. Keep
typography, labels, diagrams, UI and transitions as separate LaunchClip
layers. They remain editable, including after the plate has been rendered.

Place the returned file inside the project's assets directory and retain its
checked receipt. For a 24 fps plate of 72 rendered frames, source time begins
at zero in the MP4, even if the original .blood scene began at a nonzero
frame. The following 2.5-second scene begins at file frame 6 and ends
exclusively at frame 66. Match the story fps to the native fps when exact
frame cuts matter; allow more source handles for crossfades.

```json
{
  "id": "material", "module": "clip", "start": 0, "end": 2.5,
  "params": {
    "media": {"src":"assets/aurum.mp4","sourceStart":0.25,"sourceEnd":2.75},
    "fit":"contain", "move":"none", "enter":"cut",
    "callouts":[{"text":"Material study","at":0.3,"until":2.1}]
  }
}
```

Choose `fit: contain` to retain the native camera composition, even across
aspect ratios; black letterboxing leaves room for a separate track-1
`motion-title` or other HTML layer. It does not apply another zoom/settle.
Choose `cover` only if the crop and motion are intentionally reframed.
Use the existing higher-track layout and occlusion checks, or the clip's
callout overlay. The native footage stays silent and the HTML typography
stays independent. The headless provider preserves its checked MP4 endpoint
on `clip` scenes so transitions cannot consume unavailable handles.

### Genuine transparency, where the native renderer provides it

Bloodshot v0.1.1's `--transparent` switch was verified on an original 2D
shape (real native PNG and ProRes 4444 MOV with transparent, opaque and
partial-alpha pixels). An original path-traced 3D geometry study, even after
removing its floor/plinth and CinemaGrade, produced alpha 255 everywhere.
Do **not** promise transparent 3D meshes. An alpha-capable container or
RGBA pixel format alone is insufficient.

For stills, set `"transparent": true` on the reviewed manifest scene, then
render with `--kind image`. LaunchClip passes the pinned native transparency
flag, decodes the alpha channel with FFmpeg, requires both clear and visible
pixels, and records pixel counts and min/max in the checked receipt. Purely
opaque/empty images are rejected. The PNG itself is not re-encoded.
This opt-in mode does **not** accept video. Use the checked PNG with
`{"module":"clip","track":1,"params":{"media":"assets/cutout.png","fit":"contain","alpha":true}}`
and normal scene start/end fields over a base scene. Preserve the receipt;
the storyboard's boolean is a compositing instruction, not itself proof of
transparency. Do not use black-pixel removal as a fake matte. ProRes 4444 or
VP9 WebM upstream transparency needs separately verified browser playback
and conversion before adding alpha-video integration.

The optional offline integration evaluators use real locally supplied assets,
not bundled marketing footage:

`node eval/bloodshot-compositing.mjs <folder of aurum.mp4,optica.mp4,orbit.mp4> <new-output-directory>`

`node eval/bloodshot-alpha-composite.mjs <checked-transparent.png> <new-output-directory>`

Both use normal Remotion rendering and check decoded pixels; a verified
native plate is still needed as input. They are not a replacement for
subject-specific visual inspection.

## Optional generative finish

Only if the user requests it, hand an approved Bloodshot still or motion
reference to an image/video model that explicitly supports that reference
type. It is a synthetic illustration or previs plate, not evidence of a
real person, place, object or event. The render adapter neither calls nor
selects a generative model, and doesn't bypass the existing approval/cost
gates. Keep the native version as a fallback, verify the generated version
visually and preserve both provenance records.
