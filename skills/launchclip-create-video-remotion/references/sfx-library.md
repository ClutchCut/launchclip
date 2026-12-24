# SFX library and seeding workflow

LaunchClip resolves every sound effect through a locked **SFX library**, so a
project sounds the same in every video until you decide to change it.

## For open-source users: the short version

1. Add your key (optional): put `ELEVENLABS_API_KEY` in the process
   environment. Without a key everything still works with the original
   procedural kit.
2. Run `launchclip sfx seed`. With a key this makes about 24 ElevenLabs sound
   generations from the checked-in prompt set; without one it seeds from the
   procedural kit at no cost.
3. Listen: `launchclip sfx audition keystroke` (or any family) writes a contact
   WAV of every variant. `launchclip sfx list` shows what each family uses.
4. Reroll what you don't like: `launchclip sfx seed --reroll typing` (or
   `launchclip sfx reroll whoosh`) replaces just that family.
5. Done. `launchclip finish` uses the library from now on.

Missing families: `launchclip sfx list` names the families of the prompt set
that no library has (`missing`); they fall back to the procedural kit, and
`finish` says so in one `sfx:` warning line. `launchclip sfx seed --missing`
fills only those families (paid only with a key and an uncached request; add
`--provider synth` to stay free) and leaves every other family locked.

Refused clips: every cue file is measured before mixing, and one whose
energy is mostly above 5 kHz (hiss: an air burst, not a click) or that is a
sustained noise wash is refused, and the cue takes a passing variant or the
kit's. Seeding refuses such clips too, but a library seeded before that guard
can still hold one, refused on every render (`sfx tick at 3.2s: tick-1.wav
refused (hiss: 98% of its energy is above 5 kHz)`). `sfx seed --missing`
counts a family whose every variant is refused as missing and replaces it
(`--provider synth` for the free, original procedural sound).

## Families

| Family | Use | Kept length |
| --- | --- | --- |
| `whoosh` | spatial travel, push, whip pan, transitions | ≤ 1.2 s |
| `impact` | big reveal, headline lock, scene slam | ≤ 1.6 s |
| `riser` | tension into a payoff; ends on its loudest point | ≤ 2.6 s |
| `tick` | counter step, data point lands | ≤ 150 ms |
| `pop` | object or label appears | ≤ 300 ms |
| `shimmer` | insight, resolve | ≤ 2.2 s |
| `subdrop` | final payoff weight | ≤ 2.2 s |
| `click` | UI click, toggle; soft word ticks | ≤ 100 ms |
| `keystroke` | one mechanical key press (typing track) | ≤ 120 ms |
| `keystroke-space` | space bar: heavier, with stabiliser rattle | ≤ 180 ms |
| `keystroke-enter` | enter/return: firmer | ≤ 170 ms |

The procedural kit has 32 more families. They are not in the ElevenLabs
prompt set, so they always come from the kit:

| Family | Use |
| --- | --- |
| `swipe` | a quick card or screen swipe |
| `slide` | an object slides into place |
| `snap` | a snap into place, a quick lock |
| `thud` | something heavy lands softly |
| `chime` | a little arpeggio: idea, unlock, welcome |
| `ding` | one bell note: done, correct, attention |
| `ping` | a short bright ping: highlight, location |
| `glitch` | a digital stutter: error, hack, corruption |
| `tape-stop` | everything grinds to a halt |
| `page-turn` | paper turns: a new chapter, a document |
| `pen-scribble` | writing or signing |
| `camera-shutter` | a photo or a screenshot |
| `cash` | money in: a sale, revenue, a price |
| `notification` | a message arrives |
| `error-buzz` | wrong, denied, failed |
| `success` | it worked: a win, a check mark |
| `boing` | a springy bounce |
| `sparkle` | magic, polish, something shiny |
| `footstep` | someone walks in |
| `door` | a door closes: an exit or an ending |
| `creak` | friction: a door or floorboard creaks, a hull groans, a rubber squeak |
| `water` | bubbles rise, a drop falls, a pipe gurgles |
| `break` | something breaks: the crack, the break, the debris settling (glass, wood or ceramic) |
| `crowd` | people: a room murmurs, a crowd cheers, a group laughs |
| `reaction` | one voice reacts: ooh, aah, huh?, wow, uh-oh |
| `whip` | a fast whip pan, quicker than a swipe: a sweep, a crack or a zing |
| `footsteps` | three or four steps on wood, concrete, grass or gravel, left and right feet |
| `hover` | UI hover: a soft, tiny blip |
| `toggle` | UI toggle: a switch flips on (rising) or off (falling), or a mechanical switch |
| `knock` | a knock by material: wood knock, metal clang, glass tink, cardboard thump, soft cloth |
| `slide-whistle` | a cartoon slide whistle: up, down, or up and back down |
| `zip` | a cartoon zip: something dashes off |

The last five are the synthesis families: each is built from physical parts
(a stick-slip pulse train through material resonators for friction, rising
Minnaert bubbles for water, a crack, a break and scattered debris for a
break, formant voices for crowds and reactions), seeded like every family,
with three variants of different constructions per kit, original code under
the MIT licence. They pass the hiss and wash guard in every palette. With a
palette, event names reach them: `door-creak`, `splash`, `glass-shatter`,
`crowd-cheer`, `laugh`, `gasp`, `uh-oh`.

The last seven are the everyday families, built the same way: whoosh speed
now runs from the slow `whoosh` (0.4 to 0.95 s) through the `swipe` (0.22 to
0.38 s) to the `whip` (0.13 to 0.2 s). Each `footsteps` variant draws one
surface (a wood heel with a ring, a hard concrete scuff, a soft grass swish,
a gravel crunch of small grains) and alternates the feet: every step sits on
its own side of the stereo and lands a little differently. Each `knock`
variant draws one material; the error buzz, success, notification, pop and
boing the other lists ask for were already in the kit. Variants are drawn
from the seed, so a surface or material is not chosen by name (shortcut:
one family per kind; hear them with `launchclip sfx audition knock`). With a palette, event names reach them: `whip-pan`,
`walk-in`, `footsteps`, `button-hover`, `toggle-on`, `switch-off`,
`door-knock`, `metal-clang`, `glass-tink`, `slide-whistle`, `zip-away`,
`zoom-off`. Nature beds (wind, rain, birds) are ambience beds below; a fire
bed is not in the kit yet.

Name any of them as a hit's `cue` (`"cue": "page-turn"`, `"cash-soft"`).

Aliases for `--only` and `--reroll`: `typing` (the three keystroke families)
and `ui` (click, tick, pop). Cue names in a storyboard keep their modifiers:
`whoosh-soft` plays a whoosh at 60% level.

## Where finish looks

1. an explicit library: `finish --sfx-library <dir>`, or a style pack's
   `sound.sfx_library`
2. the project library: `<project>/.launchclip/sfx/library.json`
3. the user library: `~/.launchclip/sfx/library.json` (or
   `$LAUNCHCLIP_SFX_HOME`), shared by all your projects
4. the procedural kit (`scripts/synth-audio-kit.mjs`), always available

## Earshot sounds (optional)

`finish --sfx earshot` (or `make --sfx earshot`) replaces the cue sounds
with takes rendered from the [Earshot](https://github.com/Leonxlnx/earshot)
sound bank (MIT; install it with
`uv tool install "earshot @ git+https://github.com/Leonxlnx/earshot"`). Only
the bank is used: its sounds render from code recipes, offline and free; no
Earshot model or LLM feature is called. finish finds `earshot` on `PATH` (or
`$LAUNCHCLIP_EARSHOT`); without it the kit plays and one warning says so.

- Each mapped family takes the bank's members in turn
  (`src/sfx/earshot.js`, `EARSHOT_FAMILIES`): whoosh, swipe, slide,
  page-turn, impact, thud, subdrop, riser, shimmer, sparkle, tick, click,
  snap, pop, camera-shutter, chime, ding, ping, notification, success,
  glitch and tape-stop. Tally, typing, cash, door, footstep, error-buzz,
  boing, pen-scribble, the synthesis families (creak, water, break, crowd,
  reaction) and the everyday families (whip, footsteps, hover, toggle, knock,
  slide-whistle, zip) keep their kit or library sound.
- A take's sync point lands on its event: a hit's onset on the frame, a
  whoosh's loudest moment 37 ms after it, a thump 30 ms after (Earshot's
  launch-preset medians), a riser's peak on its landing. Bells are tuned to
  the music bed's key.
- Its level matches the loudest 10 ms of the file it replaces (±6 dB), and
  it passes the same timbre guard (no hiss, no noise wash) or the next
  member plays.
- Takes are cached in `~/.cache/launchclip/earshot` and copied into
  `.launchclip/sfx-earshot/`; `qa/sfx.json` lists each take's id, event and
  sync time. Fitted bank sounds (recipes measured from CC0 recordings) are
  credited in `AUDIO-MANIFEST.json` `sfx_credits`.

## Sonic palettes

A style's `sound.palette` (or a storyboard's `audio.sound.palette`) draws
the procedural kit in one of 12 palettes: `cinematic`, `glassy`, `organic`,
`cartoon`, `lofi`, `retro-8bit`, `analog`, `minimal`, `documentary`,
`synthwave`, `soft`, `industrial`. A palette sets the timbre of every family
(pitch range, envelopes, waveform, the material a struck sound rings like,
drive, bit-crush, tape wobble, chorus and a convolution room), and the
style's seed draws each family's variants inside it, so `(family, palette,
seed)` always gives the same sound and a new seed gives fresh ones. With a
palette, hit events whose names say what they are also reach the new
families (`sale` → `cash`, `error` → `error-buzz`, `task-done` →
`success`); without one the cue table is the historic one. Libraries still
win over the kit for the families they have. Option lists:
`kit/core/sound/options.mjs` (`SOUND_PALETTES`, `SFX_FAMILY_NAMES`,
`AMBIENCE_BEDS`, `MUSIC_GENRES`).

```bash
node scripts/synth-audio-kit.mjs out --palette organic --seed 7f3a91c2
node scripts/synth-audio-kit.mjs out --bed 30 --genre lo-fi --key D --progression 2 --kick-from 6 --kick-to 24
node scripts/synth-audio-kit.mjs out --ambience street-night --seed 7f3a91c2
```

A family missing from one source falls through to the next. Each event picks
a variant from a hash of the story and the event, so repeats vary and a
re-render is identical. `--sfx-density low|normal|high` or a number from 0
to 1 (or a style pack's `sound.sfx_density`) thins cues deterministically:
`normal` (0.6) and above keep every cue, `low` (0.25) keeps the hits and
about half of the optional cues, values between scale linearly, and below
0.25 the hits thin too (about a third remain at 0). Then the cues are paced:
at most 2 (low), 3 (normal) or 5 (high) in any 10 s window, starts at least
2.6, 1.76 or 0.8 s apart, hits kept before module events and transitions. No
family group plays twice running and an air sweep (whoosh, shimmer, swipe,
riser) plays at most every 4 s: a repeat becomes a pop or a tick (an impact
on a narration hit), or drops. Typing sounds and hits with an explicit `cue`
are never thinned. With no density set, a footage-led story, or one whose
runtime is at least 40% full-frame clips, defaults to `low`.

## The mix: stems, ducking from the words, margin and picture lock

Both paths mix with `scripts/build-mix.mjs` (`src/scripts/build-mix.mjs`;
the measures are in `kit/core/sound/levels.mjs`).

- **Stems at mix gain.** `finish` writes `assets/audio/stems/voice.wav`,
  `music.wav` (the bed with the ambience and the score's room) and
  `effects.wav` beside the mix: each after its level, duck and reverb, before
  the master limiter. `AUDIO-MANIFEST.json` lists them under `stems`.
- **Ducking keyed from the words.** With a narration and its words the bed
  ducks from the word times, not from a sidechain that hears a word only
  once it has started: down 80 ms before a phrase, back up 180 ms after it,
  held across pauses under 0.45 s, so it blooms in the gaps between
  sentences. The level under speech is solved per section (track-0 scene)
  so the bed sits 10 LU under the voice there; `--music-duck` sets one
  fixed share instead. The ambience keeps its sidechain; footage speech with
  no narration still keys the sidechain. `AUDIO-MANIFEST.json` says
  `"ducking": "word-keyed under voice"` and lists `music_levels`.
- **Music out.** A scene's `"sound": {"music": "out"}` drops the music (not
  the ambience or the room) for that scene, crossfaded at its cuts: under a
  joke or the turn.
- **Voice-over-bed margin per section.** Measured from the stems: for each
  word, the voice's momentary loudness (K-weighted, 400 ms, centred on the
  word) minus the bed's (music + effects); per section the integrated
  margin, the median and the p10. A section whose p10 is under 4 LU is a
  buried line, and the `voice_margin` gate fails with its time and words
  (`qa/finish/voice-margin.json`). It replaces the audio gate's single
  voice-to-music estimate, which left the effects out. Fix: lower the bed or
  the effect on that line, or move the effect off the words.
- **What a listener hears.** The `sound` gate reads the take's word times and
  the mix, before a render too. It fails a pause over 0.8 s that nobody
  planned (1.5 s in a long video), talking that is more than a quarter pauses, a short under 125 words
  a minute (100 when the story asks to be calm), a computer's built-in voice,
  another voice than the one asked for, a short with no music, and more than
  12 s with no effect. A pause for a beat with no words passes when it is
  written: a `gap` on that line in `audio.narration.lines`, or a scene's
  `sound.hush`. `--music none` and `--sfx off` are choices, so they only leave
  a note. A person's own recording is held only for a pause over 1.5 s.
- **Picture lock.** `AUDIO-MANIFEST.json` and `qa/sfx.json` record
  `picture_lock`, a hash of the resolved story's cut (duration, fps, scenes).
  A story that supplies `audio.mix` with a manifest made for another cut is
  refused at the sound stage: rebuild the sound for the new cut.

Skill path, the same with the script:

```bash
node scripts/build-mix.mjs --cues cues.json --out assets/audio/mix.wav --duration 32.4 \
  --voice assets/audio/narration.wav --music assets/audio/music.wav \
  --words NARRATION.json --story story.resolved.json \
  --stems assets/audio/stems --sfx-manifest qa/sfx.json
# exits 1 and prints "voice buried at 12.4–13.1 s (...)" for a buried line
node scripts/build-mix.mjs --verify-lock --story story.resolved.json --sfx-manifest qa/sfx.json
# exits 1 when the cut changed after the mix: rebuild it before rendering
```

## Seeding details

- **Prompts.** `src/sfx/prompts.json` holds one carefully written prompt per
  family with its duration, prompt influence and variant count (for example
  "single mechanical keyboard key press, cherry blue switch, close mic, dry,
  one keystroke only"). Requests go to `POST /v1/sound-generation`.
- **Cost boundary.** Seeding is a one-time, opt-in spend. Every download is
  cached under `<dir>/cache/` by the hash of its request and never requested
  again; `--force` re-processes from the cache for free. Only `--reroll`
  makes new generations, and only for the families named.
- **Processing.** Each clip is converted to 48 kHz WAV, DC-corrected, trimmed
  so its transient starts within 5 ms (onset detection), tail-trimmed with a
  fade, capped to its family length and peak-normalised. Silent, clipped and
  messy multi-hit clips are rejected; for single-hit families the cleanest hit
  is kept. Measurements (onset, duration, peak, loudness) are recorded in
  `library.json`.
- **Key safety.** The key is read from the environment only and is never
  printed, logged, written or included in an error. Never paste it into a
  brief or a manifest.
- **Licensing.** The procedural kit is original synthesis with no samples.
  ElevenLabs output is governed by the ElevenLabs terms of service; finish
  records which source each cue used in `qa/sfx.json` and the licence line in
  `AUDIO-MANIFEST.json`.

## Typing track

Typed code (`code-snippet` with `typing: true`) gets one keystroke on each
character's visible time, the space-bar key on spaces and the enter key between
lines, with small seeded level and pitch variation and a 25 keys per second
cap. Kinetic text that reveals word by word gets a soft click per word.
