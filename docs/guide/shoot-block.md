# A shoot block: film several videos in one sitting

A shoot block is one folder for one sitting: a handful of videos, one plan of
what to film, and one sheet that orders the filming so you set up each place
once. Everything runs on your machine.

```text
my-block/
  shoot-plan.json     the videos, their scripts, and the scenes to film
  SHOOT-SHEET.md      the sheet, written by `launchclip shoot sheet`
  videos/<id>/        one project per video
```

## The plan

`shoot-plan.json` is written by your agent (or by hand) and checked by
LaunchClip:

```bash
launchclip shoot plan my-block
```

```text
Stable week: the plan can be filmed.
  video 1  filmed   short-form     Three feeding mistakes (3 scenes)
  video 2  faceless data-explainer What a vet bill hides
  video 3  filmed   short-form     The gate latch trick (2 scenes)
2 to film in 2 setups, about 12 minutes; 1 faceless.
```

A video is **filmed** (you talk to the camera) or **faceless** (voiceover and
graphics; nothing to film). A filmed video is cut into **scenes**, and each
scene is filmed in one of the block's **setups**.

```json
{
  "schema": "launchclip.shoot-plan.v1",
  "title": "Stable week",
  "setups": [
    {
      "id": "desk",
      "where": "Desk by the window",
      "lighting": "Window light from the left",
      "camera": "Phone on a tripod at eye level, upright",
      "audio": "Clip-on microphone"
    }
  ],
  "videos": [
    {
      "id": "feed",
      "title": "Three feeding mistakes",
      "kind": "filmed",
      "format": "short-form",
      "hook": "Most people overfeed in winter.",
      "script": "Most people overfeed in winter. Weigh the hay, don't guess it.",
      "scenes": [
        {
          "id": "s1",
          "setup": "desk",
          "lines": "Most people overfeed in winter.",
          "cue": "Flat and certain, straight to the lens",
          "framing": "Centre, eyes on the upper third",
          "shot": "medium-close",
          "seconds": 3
        },
        {
          "id": "s2",
          "setup": "desk",
          "lines": "Weigh the hay, don't guess it.",
          "cue": "Slower; hold up the scales on \"weigh\"",
          "framing": "Left of centre, room for the scales",
          "shot": "medium",
          "broll": [
            {
              "what": "Hay net on the hanging scales",
              "why": "the number is the proof",
              "under": "Weigh the hay",
              "source": "film"
            }
          ]
        }
      ]
    },
    {
      "id": "numbers",
      "title": "What a vet bill hides",
      "kind": "faceless",
      "format": "data-explainer",
      "script": "A vet bill has four parts, and only one of them is the vet."
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `setups[]` | `id`, `where`, `lighting`, `camera`, `audio`, and an optional `notes`. Each is a few words to the person filming. |
| `videos[].kind` | `filmed` or `faceless`. |
| `videos[].format` | `short-form`, `promo`, `explainer`, `data-explainer` or `story`: the same script formats as `launchclip make --format`. |
| `videos[].script` | The whole script. |
| `scenes[].lines` | The words to say in this scene. |
| `scenes[].cue` | How to say it. |
| `scenes[].framing`, `shot` | Where you sit in the frame, and the shot size: `wide`, `medium`, `medium-close` or `close`. |
| `scenes[].seconds` | The target length. Left out, it follows from the words at 2.5 words a second. |
| `scenes[].broll[]` | Optional. `what` to capture, `why`, the spoken phrase it plays `under`, and its `source`: `film` (real footage you must shoot), `library` (footage you already have) or `draw` (LaunchClip draws it). |

The check that matters: **a filmed video's scenes say its script word for
word, in order**. Punctuation and capitals are ignored; a dropped, changed or
added word is not, and the message says where:

```text
shoot-plan.json cannot be filmed yet (1 problem):
  - video feed: the scenes do not say the script word for word: at word 11
    the script says "… told us after ninety days …" and scene s2 says
    "… showed us after ninety days …"
```

Every other mistake (a scene in a setup that does not exist, a B-roll phrase
that is not in its scene, too many words for the seconds given) is listed in
the same pass. A block holds up to 20 videos.

## The shoot sheet

```bash
launchclip shoot sheet my-block
```

merges every video's scenes into one sheet **ordered by setup**: everything
filmed at the desk, then everything filmed at the gate, whichever videos the
scenes belong to. It prints the sheet and writes `SHOOT-SHEET.md`.

Each scene has a **slate**, the words to say out loud before the take:
`"video one, scene three"`. Videos and scenes keep their number from the plan,
so the slate is enough to sort the footage afterwards. B-roll you film has one
too: `"video one, b-roll one"`.

The time estimate is the speaking time three times over (a slate, two takes
and a breath), five minutes for each setup and a minute for each B-roll shot
to film.

## On your phone, and on paper

```bash
launchclip studio my-block --lan
```

```text
shoot:   http://127.0.0.1:4400/shoot?b=my-block
phone:   http://192.168.0.20:4400/shoot?b=my-block (the shoot sheet only, for devices on this network)
```

Open the `phone:` address on a phone or tablet on the same Wi-Fi and stand it
beside the camera.

- **Cards** shows one scene a screen: the slate, the lines in large type, how
  to say it, the framing. A card for each setup comes first, with its light,
  camera and sound. **Filmed, next** ticks the scene off (remembered on that
  device) and moves on; the arrow keys work on a computer.
- **Sheet** is the whole block on one page, with a box to tick for each scene.
  **Print** prints it, a setup to a page.

Without `--lan` the studio answers on `127.0.0.1` only. With it, another
device is given the shoot sheet and nothing else: it cannot open the gallery,
a project or a render, and it cannot change anything.

The phone page shows the sheet; it does not record. A phone's browser does not
allow camera access on a plain local address, so film with your own camera
app.
