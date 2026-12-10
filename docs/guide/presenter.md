# Generated presenter: yap and UGC videos

A "yap" video (also called UGC, creator-style or a talking-head ad) is one
person talking to their phone: in an armchair at night, in a parked car, at
the kitchen counter. LaunchClip already edits these well when you film them.
`launchclip presenter` makes the person and the take when nobody wants to be
on camera, then hands the result to the same talking-head editing a filmed
take gets: captions, zooms, cutaways, B-roll.

It is opt-in and paid: takes are made on [fal.ai](https://fal.ai) with the
model you choose, quoted first and held to your budget. The design is in
[GENERATED_PRESENTER_RFC.md](../GENERATED_PRESENTER_RFC.md).

## In five commands

```bash
# 1. A persona: the face, the voice, the set. Fill in the file it writes.
launchclip presenter persona init personas/maya/persona.json
launchclip presenter persona check personas/maya/persona.json

# 2. Optional but better: a start frame of the persona on their set.
launchclip presenter keyframe ws --persona personas/maya/persona.json --model fal-ai/nano-banana/edit

# 3. See the takes and prompts first (free).
launchclip presenter plan ws --script script.txt --persona personas/maya/persona.json

# 4. Make it: voice, takes, checks, the joined recording. One fal key covers
#    the face, the voice (persona voice.provider "fal") and the words check.
export FAL_KEY=...
launchclip presenter make ws --script script.txt --persona personas/maya/persona.json \
  --model minimax/h3-max/lip-sync/image-to-video --budget 5usd --align

# 5. The edit: captions and motion on top, as for a filmed take.
launchclip motion-render ws
```

`presenter make` writes `ws/presenter/recording.mp4` (1080×1920),
`ws/presenter/words.json` and `ws/PRESENTER.json`. With `--align` it also runs
`launchclip align` on the recording, so `motion-render` (or
`launchclip direct ws --voice record --take ws/presenter/recording.mp4
--words ws/presenter/words.json`) edits it straight away.

## The persona

```json
{
  "id": "maya",
  "identity_image": "identity.png",
  "identity_rights": "owned",
  "description": "woman in her late twenties, shoulder-length dark brown hair, warm olive skin, slim build",
  "voice": { "provider": "fal", "voice_id": "Jessica", "brief": "a warm, natural female voice" },
  "set": "armchair-night",
  "wardrobe": "an oversized cream knitted sweater and loose grey trousers",
  "prop": "She holds a small white wired earphone microphone close to her mouth.",
  "energy": "expressive, charismatic, confident and slightly playful",
  "keyframes": { "armchair-night": "keyframes/armchair-night.png" }
}
```

- **identity_rights** is required, and there is no default: `owned` (a face
  generated for you, or your own), `licensed` (a model release you paid for)
  or `consented` (a real person who agreed in writing). Public figures are
  refused.
- **voice** is the same in every video, so a series sounds like one person.
  `fal` (ElevenLabs v3 on fal with the same `FAL_KEY`, an ElevenLabs voice
  name or id, about $0.10 per 1,000 characters), `elevenlabs` (your own
  ElevenLabs key and voice id) or `kokoro` (local, free, less natural).
- **set** is a preset (`launchclip presenter sets`: armchair-night, car-yap,
  kitchen-counter, bed-sitting, desk-setup, walk-and-talk, getting-ready,
  couch-casual) or your own `{scene, framing, light}`. `--set` picks another
  for one video.
- **Several scenes:** `--set armchair-night,car-yap,kitchen-counter` makes one
  scene per paragraph of the script (paragraphs separated by a blank line).
  Each scene starts from its own keyframe, a take never crosses a scene, and
  the video has one hook and one close. Make a keyframe for each set from the
  same identity image so the face holds across scenes.
- **keyframes** are start frames per set. Without one, the identity image is
  the first frame and the set comes only from the prompt; `presenter
  keyframe` makes one and adds it here.

## Two routes

| | `--route lipsync` (default) | `--route native` |
|---|---|---|
| How | the persona's voice reads each take, then a lip-sync model animates the start frame to it | an image-to-video model speaks the script itself |
| Models (fal, 2026-12) | `minimax/h3-max/lip-sync/image-to-video`, `fal-ai/kling-video/ai-avatar/v2/standard`, `veed/fabric-1.0` | `alibaba/wan-3.0/image-to-video` |
| Voice | the same in every take and every video | a new voice each take |
| Words | exactly the script; timings from the voice | checked by transcription; a slipped word retries the take |
| Calls | voice + one per take | one per take |

In the first live run (13 s, same script and start frame) both cost about
$0.65. Wan 3.0 took about 5 minutes and gestured as the prompt asks; H3
Max took about a minute and moved only the face, since it takes no prompt.
For yap videos the native route looks more alive; lipsync keeps one voice.

Model names and prices change; the adapter reads each model's fields and
price from fal when it runs, so any image-plus-audio or image-to-video
endpoint can be named. `--draft-model` and `--tier draft` use a cheaper model
for a first look.

## What happens in `presenter make`

1. **The script is checked.** A generated presenter can introduce, explain
   and demo. It cannot say it used or bought the product, describe personal
   results, claim to be a customer, reviewer, doctor or other professional,
   or say "honest review" or "not sponsored": that is a fake testimonial in
   law in many places, and the run stops before anything is paid for. Stage
   directions in brackets and emoji are refused (the model would read them);
   a long hook and ad words ("game-changer", "unlock") are warned about.
2. **Takes.** The script is cut at sentence ends into takes of at most 15 s
   (`--max-take-seconds`), as evenly as possible. Jump cuts between takes are
   normal for the format; each take starts from the same frame. The first
   take opens mid-thought and leans in; the last ends on a smile and held
   eye contact.
3. **Voice** (lipsync): one audio file per take, kept in
   `presenter/audio/` and reused while the take's words and the voice stay
   the same (an ElevenLabs voice is billed by ElevenLabs, outside the fal
   quote). A take is only reused with the audio its lips were made to.
4. **Quote.** All takes are priced together. In a terminal you are asked;
   the yes covers the stated cap, retries included. Headless, the quote must
   fit `--budget` (and `--budget-daily`); a model with no price needs
   `--max-generations`.
5. **Each take** is made, then checked:
   - **shape**: vertical;
   - **audio**: it has sound;
   - **length**: it covers its audio (lipsync) or its last word (native);
   - **words**: the transcript against the script, from
     [whisper](https://github.com/openai/whisper) when it is installed
     (`pipx install openai-whisper`) or from fal's whisper with
     `--transcriber fal` (a few cents' worth of compute, not in the quote);
     a native take fails on any skipped, added or changed word;
   - **look**: with `--judge <provider:model>` (a model that takes images),
     frames from the start, middle and end against the identity image: same
     person, no text or captions, no malformed hands or face.

   A check that could not run says `not-checked`, never `pass`. A failed
   take is retried, up to three attempts; every attempt is a line in
   `qa/generation-log.jsonl` with its cost, checks and file. A take that
   never passes ends the run with status `failed` and no recording (exit 1),
   so the video can be made without a presenter instead.
6. **Join.** Accepted takes are trimmed to the speech and joined at
   1080×1920, 30 fps; lipsync takes keep the clean voice as their sound.
   Takes already made for the same plan are reused on the next run.

## Label it

`PRESENTER.json` carries `source.generated: true` and a `disclosure` block.
TikTok, Instagram, YouTube and Facebook require realistic AI people to be
labelled: switch on the platform's AI label when you upload. The prompt aims
for footage that looks like a phone recording; nothing claims it is one.

## With your agent's own tools (skill path)

When your agent has its own video tool instead of a fal key:

```bash
launchclip presenter plan ws --script script.txt --persona persona.json --json   # takes and prompts
launchclip presenter voice ws                                                     # lipsync: each take's audio
# make each take with your tool from presenter/prompts.md and presenter/audio/<take>.wav (lipsync)
launchclip presenter record ws --take t1 --file t1.mp4 --made-with "<tool/model>" --licence "<terms>" --cost 0.75usd
launchclip presenter join ws
```

`record` runs the same checks and logs the take; `join` builds the recording
once every take is accepted.

## In the UGC styles

`launchclip plan <workspace> --style ugc-split --talking-head fal-presenter
--persona persona.json` (or `fal-presenter-native`) writes the talking-head
contract with the commands above in its adapter notes; the presenter
recording fills the presenter slot that HeyGen was planned for.
