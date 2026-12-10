# AI sitcom shorts

A recurring cast in short comedy episodes, every frame made by an image and a
video model: one or two 15-second clips, a few deadpan lines, burned-in
subtitles. The cast is the point: people come back for characters they know,
so the same three faces must hold across every episode.

Pick this route when the person wants generated footage with the video
model's own voices and acting. For a drawn cast talking in a place, with
LaunchClip's voices and no generation cost, use the `toon-world` module
instead ([storyboard-modules.md](storyboard-modules.md)).

This route runs with your agent's own image and video tools (or fal
directly), outside a LaunchClip project: the engine plans nothing here. The
look is a choice, not part of the format: an early-2000s console cutscene
(low polygon, blurry textures, flat baked light) is one well-tested look;
claymation, a 90s cartoon or a puppet show work the same way.

## Cost first

Images are cheap and video is not, so settle every still before the first
clip. Before each paid call, tell the person what it is and the price, and
wait for a yes. There is no project here, so `launchclip generate allow` has
no shots to gate.

Seedance on fal is priced per 1000 tokens, where tokens ≈ width × height ×
fps × seconds / 1024. At 24 fps a 15 s clip is about 145k tokens at 480p
(480 × 854) and about 325k at 720p. Read the rate from
`GET https://api.fal.ai/v1/models/pricing?endpoint_id=<id>`. The endpoint ids
carry a tier, for example `bytedance/seedance-2.5/us/reference-to-video` or
`.../flash/reference-to-video`. A pixelated look throws away the extra detail
of 720p, so generate it at 480p.

## 1. The cast, once per show

Three fixed roles carry most episodes: someone who announces or buys
something absurd, someone who backs it with total calm, and the one person
using logic. Write each as a role line, then the look:

- An adult with an age range, a build, skin tone, hair, face and eye colour,
  and the full outfit. "Adult" and an age range avoid most false
  content-filter blocks.
- Two differences you can see at phone size (hair, the colour of the top),
  so viewers tell them apart in one frame.
- No real people, no brand names, no characters from existing shows or games.

Make one turnaround sheet per character (4:3, 2K, white background): full
body front, side and back, plus a large chest-up portrait, the look paragraph
first. Ask for no text, labels, numbers or logos, and **check the sheet for
lettering anyway**: printed shirts and jerseys come back with numbers and
garbled words, and the video model copies them into every shot. Regenerate
until it is clean. Keep the sheets in `cast/` and reuse them in every episode.

## 2. Each location, empty

One 16:9 still per place, with nobody in it: the characters come from their
sheets, and people drawn into the location fight them. Name three to six
things from left to right, and put the prop the joke needs in the frame, big
enough to read at phone size. Screens stay dark and signs blank, because
generated lettering comes out garbled.

## 3. The episode

Two clips of 15 seconds, at most two speaking characters each (a third may
stand silent). About 2.5 words a second, so 30 to 35 words per clip and every
line under 8 words. The first line is spoken at 0 s: no establishing shot.

A shape that works:

1. The one with logic asks the obvious question.
2. The calm one answers with something absurd, flat.
3. Logic pushes back; the calm one tops it.
4. Clip 2: the excited one arrives and loves it.
5. The two agree completely.
6. Logic reacts in silence. Cut.

Everyday subjects carry it: shopping, money, driving, moving, phones, family.

## 4. Each clip

A reference-to-video model that speaks dialogue (Seedance reference-to-video
on fal: `image_urls`, `duration: "15"`, `aspect_ratio: "9:16"`,
`generate_audio: true`). Send the character sheets first and the location
last, and name them in the prompt in that order (`@Image1`, `@Image2`, ...).
Write the prompt in sections:

- **Opening**: the length, the number of shots with clean cuts, the look,
  "match the faces and style of the references exactly".
- **Characters**: each name = its image, an outfit recap, one line of
  personality and a voice (pitch, accent, pace). A silent one says so.
- **Setting**: the location image, the time of day, the joke prop.
- **Shots**: `[0-3s] Close-up: NAME, action, says: "line"`, one per shot.
  Ask for close-ups on every line that matters: a line delivered in a wide
  shot leaves the speaker too small to see. End with the reaction and "cut
  to black".
- **Audio**: three ambient sounds, quieter under dialogue; every line spoken
  on screen with visible lip movement, no voice-over.
- **Avoid**: subtitles, readable text or numbers anywhere, logos, music,
  extra dialogue.

The model writes the voices, the lip-sync and the cuts itself. Check every
clip before finishing:

- Transcribe it (Whisper with word timestamps): every scripted line spoken,
  in order, by the right person.
- Look at a frame from every shot: faces and outfits match the sheets, no
  stray text, no generation artefacts.
- A flaw in one corner of one shot is cheaper to crop than to regenerate:
  punch in on that shot alone (crop, scale back, overlay it for its time
  span) when the shot still frames well. Regenerate when a line is missing,
  a face drifts or the flaw sits on a face.

## 5. Finish

1. Cut the fade to black off each clip's end (`blackdetect`) and join them.
2. The look, if it is a retro game: scale to 480 × 854 and back up with
   nearest-neighbour (`flags=neighbor`) so edges go jagged.
3. Speed up 1.5× (`setpts=PTS/1.5`, `atempo=1.5`, which keeps the voices at
   their pitch): video models leave long pauses between lines. Two clips land
   near 20 s.
4. Subtitles: one cue per spoken line with the script's words (names and
   numbers spelled as intended) and Whisper's times from the finished file.
   Bold sans, yellow with a thin black outline, centred, about 13% up from
   the bottom. ffmpeg's `subtitles` filter needs libass; when
   `ffmpeg -filters` lists no `subtitles`, draw each cue as a transparent PNG
   (ImageMagick: a black stroked layer under a plain yellow layer, so the
   outline does not eat the fill) and overlay it with
   `enable='between(t,start,end)'`.

## 6. Posting

Open mid-line, caption with the first line or the punchline plus a question,
post the same file to every short-form platform, and make episodes in batches
of five: the cast pays off after viewers have seen them a few times.
