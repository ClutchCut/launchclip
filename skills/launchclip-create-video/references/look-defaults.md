# Look defaults a style can change, per-scene grades and the 2K export

Some built-in look defaults fight a measured style: night worlds shade with
pure black, the depth pass darkens where walls meet floors, and the cinematic
character style rims the lit side. A style (a style pack, or a learned kit's
template) can set each one. Unset, every video draws exactly as before.

## Look defaults

| Setting | Values | Default | What it changes |
|---|---|---|---|
| `world.shadow` | `#rrggbb` | the time's own (`#000000` at night) | the colour every world shadow is painted in: contact shadows, prop shadows, the depth pass's ground band. Use the set's measured shadow colour (a painted shadow is a colour, not a darker grey). |
| `world.occlusion` | `true` / `false` | `true` | `false` drops the depth pass's dark band where an inside wall meets the floor. |
| `cast.rim` | `lit` / `shadow` / `none` | `lit` | the cinematic drawing style's rim light: on the lit edge, on the shadow edge, or none. |

`world.*` goes in `storyboard.json`'s `world` or a style pack's `world`;
`cast.rim` in `storyboard.json`'s `cast` or a style pack's `cast`. The story's
own value wins over the pack's.

```json
"world": {"kind": "parlour", "time": "night", "depth": true, "shadow": "#2a1f4a", "occlusion": false},
"cast": {"style": "cinematic", "rim": "shadow", "characters": [{"id": "maya"}]}
```

## A grade per scene

`story.grade` grades the whole video. A track-0 scene may carry its own
`grade`, same shape (a preset name, `"off"`, or `{preset | cube, strength}`),
which replaces `story.grade` for that scene's time. A kit that fitted a grade
per light class gives each scene the cube for its class:

```json
{"id": "s4", "module": "world", "start": 9.2, "end": 13, "grade": {"cube": "template/grade-golden.cube"}}
```

The grade runs once over the finished video in ffmpeg, so HyperFrames and
Remotion match. A `--preview-scene` render is graded with its own scene's cube.
`launchclip stills` shows the ungraded plan; judge a grade on a render.

## Film grain

`finish` warns when the grain pass is at 0.025 or more: grain inflates the
H.264 file several times (2.5% grain made a 67 s video about 910 MB instead
of about 250 MB).

## 2K export

`launchclip finish <project> --export 2k` (also on `make`), or
`"format": {..., "export": "2k"}` in the storyboard, writes a second copy
beside the delivery video at 4/3 of its size: `renders/final-2k.mp4` at
1440×2560 from 1080×1920 (2560×1440 from landscape). It is scaled from the
mastered file with lanczos, so it keeps the loudness and chapters. Platforms
tend to give a 1440-wide upload a higher-quality encode.

## Temporary files during long loops

`finish` keeps its temporary render files in `.launchclip-tmp/` beside the
project and removes them when the run ends; Remotion bundles and webpack roots
are cached in the system temp folder and pruned to the six most recent. A long
round of re-renders does not need cleaning up by hand.
