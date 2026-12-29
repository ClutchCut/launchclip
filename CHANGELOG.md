# Changelog

## Unreleased

### Cutscenes, dialogue, ads and longer stories from a game

- `SCRIPT.json` takes `kind`: `short`, `cutscene`, `dialogue`, `ad` or `story`,
  each checked for what it has to do: a cutscene and a talk end on what the
  player does next, an ad shows real play early and ends on the name.
- New `launchclip game pack <project> [--to <folder>]`: what the game itself can
  load. Each line as text and an mp3, with word times and mouth shapes, the
  player's choices, and the finished film with subtitles.
- New `launchclip game join <project> --films a,b,c`: finished scenes as one
  longer story, with chapters.

### One story for every film in a game

- New `launchclip game story <project>` and `GAME-STORY.json`: the world, the
  trouble that keeps coming back, each lead's want, flaw, voice and way of
  talking, what returns from film to film, the look, and five or more films
  worth making. It is written as one page for the person to correct.
- `game script` then stops a line somebody would never say and a voice that
  changed; `game voice` and `game cut` take voices and colours from it.
- New skill reference `game-stories.md`; the example game has a story,
  `examples/game/last-stop/GAME-STORY.json`.

### Films made in a browser game

- New `launchclip game look | script | voice | film | rough | cut <project>`: a short
  acted by a browser game's own characters, in its own places. A small stage
  file beside the game says who is in it, puts a scene up, moves the camera and
  starts an action; the game itself does not change. The game's clocks are
  taken over and moved one frame at a time, so the film is smooth on any
  machine. `finish` then adds captions, music and sound as for any video.
- A shot can be written by hand: a small module where everything in the picture
  is a function of time, tied to the words with `said(line)`, with a sound at
  the moment something lands. `kit/game` gives a three.js game timing and
  weight, a lens that blurs what is far away, and explosions for the back.
- `game film --rough` films a quarter size in a minute or two, and `game rough`
  joins it with the voices and makes contact sheets and questions for somebody
  who has not heard the idea.
- `game script` checks that somebody is seen to want something in the first
  three seconds and that somebody is seen to do something about it.
  `game film` names a shot that came out blank, and a speaker who is out of the picture, cut off, too small or
  under the captions.
- `game film` measures how each shot moves and names a `leap` (much of a still
  picture is different in the next frame) and a `rattle` (it goes back and forth
  frame after frame), with a strip of pictures. `game cut` refuses the serious
  ones unless the shot says they are meant (`sudden`). `--rough --smooth` draws
  every frame at a quarter size, to look at the movement before full size.
- The kit's camera shake and `ring` go back and forth no more than four times a
  second. They used to be somewhere else in every frame.
- `finish`: a sound on a clip that keeps still no longer excuses a broken frame.
- Every page being filmed has its own browser, so `--workers` helps on a machine
  without a graphics card (1.7 times as fast here with four). A shot replaces the
  last good one only once it is whole.
- Captions over a game are 1.4 times the usual size on a phone-shaped film;
  `captions.size` in `GAME-SHOTS.json` changes it.
- New ambience bed `far-battle`: soft booms and rumbling a long way off.
- `game voice` speaks all of a character's lines in one go and cuts them apart,
  so short lines no longer sound as if each were said on a different day. The
  Kokoro provider takes `whole: true` for this; nothing else asks for it.
- New cadence profile `game-film`, guide `docs/guide/game-films.md`, skill
  reference `game-films.md` and example `examples/game/last-stop`.

### Patterned backgrounds keep quiet behind text

- The dots, lines and shapes of a patterned background (`halftone`, `dot-grid`,
  `stripes`, `topographic` and the other kinds that draw marks) now fade where
  each scene shows text and stay whole around it. In `bold-creator` the gold
  dots ran straight behind a chart's labels and small notes.
- New layout error `pattern-behind-text`: text over marks that stand off the
  background far enough to break up small type. The contrast check could not
  see this, because every colour under the text passed its own ratio.

### Shorts hold a faster pace

- The pace gate now fails a Short with fewer than 30 visual changes a minute
  (`slow-pace`), on the plan and on the render, and aims for 40. The editing
  styles already named a rate, but nothing checked it. An editing style's own
  `per_min` still wins, and a story with `energy: "calm"` is asked for less.
- A fast body no longer fails a hook that is itself at the target rate
  (`flat-hook`).
- A vertical video of up to three minutes is held to the short-form pace.
  Before, one over 75 s was held to the slower motion-graphics pace. A
  profile measured from references keeps the pace of those references.
- The direction map has a **Short-form pace** section, for the skills and for
  `make`: one open question, a cause, a hit and a reaction for each claim,
  layers that land on the same word, and one planned quiet.

### Mastering no longer turns a good mix down on FFmpeg 9

- FFmpeg 9 changed its default AAC coder, which can turn one sharp sound into a
  peak several dB over full scale. The master answered by lowering its limiter,
  and the whole video came out too quiet. The delivery encode now names the
  `twoloop` coder.

### A plan is repaired, and looked at, before anyone sees it

- **`--plan-repairs N`** (default 1, up to 3): with `--stop-after storyboard`,
  a planned story whose checks fail goes back to the planner with what failed,
  and the better of the two plans is kept. A run that renders keeps
  `--critic-repairs`. `--plan-repairs 0` is the old behaviour.
- **`--plan-review`** (off by default) also draws a still of every scene and
  has the model look at them, so problems no check measures are repaired too.
  Needs a browser and a model that takes images.

### A road of light: the neon stage and the path in `hardware-world`

- **`stage: "neon"`** makes the 3D world near-black whatever the brand: black
  air, a matte black floor with no grid, white light, a wider glow and film
  grain. Tuned against a measured reference: median brightness 0.082
  (reference 0.081) and a glow that keeps a quarter of its core 15 px out.
- **`path`** lays a closed road of light on the floor, an eight or a ring,
  with 2–8 numbered stops (one per chapter); no devices are needed. The camera
  takes `on: "path"` for the whole road from above and `on: "stop.N"` for a
  stop, and between two stops it drives the road instead of cutting across. A
  stop's number is an outline until the camera first arrives, then a filled
  disc, with a `stop` event for sound.
- **`props`** stand up to 48 outline icons or short words in light beside the
  stops (or anywhere on the floor). Each draws itself on at its time, and the
  camera can take a prop's id for a close look.
- **Panels and sets.** A prop can be a `panel`: a dark card edged in light
  whose title, lines (numbered, ticked, crossed or typed), stamp and pill build
  in with the voice. A prop placed by `x` and `z` is a set of its own: the
  camera faces it with the road behind the lens, the road dims while the camera
  is there, and the mascot stands beside it. One idea is on screen at a time and
  nothing bright sits behind the text.
- **`mascot`** brings LaunchClip's pixel host into the world, in the accent
  colour. It rides the road where the camera looks, hops along while the camera
  drives, cheers as a stop wakes, and takes poses on cue.
- The built-in sound effects now play the `hit` cues that many modules use,
  which were silent before.

### Repair rounds fix failed checks too

- A repair round after the render now gets what the failed checks said (pace,
  holds, hook, layout and the like) with the critic's findings. A cut the
  critic ships with a failed check gets one round; before, it was delivered as
  needs-repair with nothing tried. Checks a storyboard cannot fix, such as
  loudness, stay out of it.

### Presenter ads: the voice on the lips, phone apps in a phone

- **The voice where the lips say it.** On the reference route the model
  returns its own copy of the line, up to 0.6 s late and sometimes slowed part
  way through. The clean voice is now placed phrase by phrase, and word by
  word through a phrase whose halves sit at different lags, instead of at one
  delay for the whole take. Every take is levelled to -16 LUFS.
- **`--voice-isolation elevenlabs`** on `presenter make` and `presenter join`
  takes the recorded room out of a cloned voice. Short lines are padded to
  ElevenLabs' 4.6 s minimum, and the result is kept.
- **Inline sets keep their `camera`**, as the built-in sets do.
- **The words check hears compounds either way**: "blacktype" and "black
  type" no longer fail a take.
- **Phone recordings.** `demo record` takes a phone viewport (scale up to 3,
  `touch: true` for a tapped phone with a tap dot instead of the arrow).
- **`demo phone <clip>`** puts an app recording inside a modern phone,
  tilted and floating smoothly over a blurred background: a cutaway for a
  talking-head ad.

### Captions that end where a reader would pause

- **`chunking: "phrase"`** on the captions overlay cuts lines at the sense
  instead of the limit: no "So," or last word alone on a line, no line ending
  on "the". `launchclip make` sets it on the stories it plans; everything else
  keeps `"fill"`.

### Seedance 2.5 on fal is quoted

- **Per-token prices.** fal prices Seedance 2.5 per 1000 tokens, which the
  quote used to treat as unpriced, so `--budget` could not cap it. The quote
  now counts the tokens the clip will use, from the model's resolution (480p
  in its own draft mode), the aspect ratio and the length. A 15 s portrait
  draft quotes about $3.08.

### Generated presenter: real-looking personas and the reference route

- **`presenter persona make`.** It makes a persona that looks like a real
  person: an iPhone selfie portrait with one or two marks and one accessory,
  plain clothes and a lived-in room. Details you don't give are seeded by the
  persona's id. It makes portrait candidates (with `--judge fal`, the least
  AI-looking is kept) and a six-view character sheet, checked for the same
  person and no skin smoothing. `presenter persona import-kit` turns ready
  characters into personas.
- **Personas carry `portrait`, `sheet`, `marks` and `accessory`.** The marks
  and accessory go into every route's prompt. A persona without them keeps
  its prompts and its takes.
- **`--route reference`.** The voice comes first. Each take's start frame is
  then moved by a simulated phone camera into a reference clip. The clip, the
  sheet, the portrait and the voice go to a reference-to-video model
  (`alibaba/wan-3.0-prime/reference-to-video`), and the clean voice is laid
  back on at the model's measured lag. Sets name how the phone is held:
  `selfie-handheld`, `selfie-walking`, `propped`, `tripod` or
  `held-by-friend`. `--camera` picks one, and `presenter layout` makes the
  clips on the skill path.
- `presenter record` takes `--judge`.
- **`launchclip make "<prompt>" --persona <persona.json> --budget <n>usd`.**
  make writes the script and the persona says it on the reference route.
  The recording is then edited like a filmed take. The takes are counted in
  the video's costs and reused on a rerun.

### A reviewer of its own, that sees movement

- **`--critic-model provider:model`** (or `LAUNCHCLIP_CRITIC_MODEL`): the model
  that reviews the render, and the plan with `--plan-review`. The default is
  still the run's own model.
- The headless critic also gets motion strips: eight moments of the opening
  two seconds and of up to three transitions, in `qa/motion-strips/`.

### AI sitcom shorts

- **A recipe for a recurring generated cast.** The create-video skills now
  carry `references/ai-sitcom.md`: cast turnaround sheets, empty locations,
  the episode shape, reference-to-video prompts where the video model speaks
  the lines, the checks before finishing and a retro-game finish with yellow
  subtitles. It runs with your agent's own image and video tools.

### A fixed test set (`npm run eval:briefs`)

- Ten briefs, made several times per model up to a stated cost, and scored on
  how often a video could be shown as it came out. See
  [the guide](docs/guide/brief-eval.md).
- `MAKE.json` `repairs.fallbacks` lists the scenes tooling replaced with a
  text card or merged away.

### Generated presenter: scenes and a fal voice

- **Several scenes in one video.** `presenter plan|make --set
  armchair-night,car-yap,kitchen-counter` makes one scene per paragraph of the
  script, each from its own keyframe, quoted, checked and joined as one video.
- **`--voice fal`.** ElevenLabs speech through fal with the same `FAL_KEY`,
  with word timings from the provider's alignment; the persona template now
  uses it.

### Empty and top-heavy frames get a second look

- With `--plan-review`, the reviewer is told where the layout check measured an
  empty lower half or a top-heavy frame, and says whether it looks empty or
  calm. Before, both were warnings nothing acted on. A repair round gets the
  same notes. Neither costs a round on its own.

### Learned styles: the groundwork

- **Measures read frames correctly.** One shared reader decodes with the
  Rec.709 matrix and range and masks the caption band and ink. A sub-pixel
  camera track sees slow push-ins, pans and drift, and 4-frame flashes are
  found. `launchclip style calibrate` runs every measure on clips drawn in
  code with known answers and marks each pass or `unreliable`.
- **Frame faults.** `launchclip frame-faults <video>` and finish's
  `frame_faults` gate find black, white, frozen and single-frame pop frames
  with times; the story's planned cuts, flashes, fades and holds in
  `qa/shots.json` are exempt.
- **Feedback without a render.** `launchclip stills <project> --measure`
  measures motion, stillness, look and style on the plan's live page (or any
  video with `stills <file> --measure`) in seconds, caching unchanged scenes;
  a trust table says which measures need a render. Retake rounds undo a
  retake it finds worse before rendering it.
- **Camera and acting a style can set:** drift down to none, creep, glide
  length with a speed cap, cut threshold, kick shape, lens by shot size, a
  `still` acting profile, a blink range and a reaction lead. Left out, videos
  are unchanged.
- **Look a style can set:** the world shadow colour, wall-floor occlusion and
  the cinematic rim side; each scene can have its own colour grade
  (`scene.grade`); `--export 2k` writes a 1440×2560 copy; finish warns when
  grain will inflate the file.
- **Sound:** stems at mix gain (voice, music, effects) with a per-scene
  `voice_margin` gate that names buried words; ducking keyed from word times
  and solved per scene; `sound.music: "out"`; a picture lock that refuses a
  stale mix; five new free synthesis families (creak, water, break, crowd,
  reaction).
- **Drawn characters in a 3D town:** the `toon-world` module stands the cast
  in a lit, ink-outlined town built in code, with soft shadows, lens blur and
  shot and reverse shot, the same in HyperFrames and Remotion.

### Research fills the reference's beats

- With a reference, research looks for a verified, sourced fact for each of
  its beats on this video's subject (never the reference's own claims or
  words): `make` asks the model for candidates per beat and checks each
  against the page it names; on the skill path `claims.json` carries the
  beats, a `beat` on each claim and a substitute per beat.
- `research/evidence.json` records `reference.beats`: each beat verified with
  its facts and sources, or `none verified` with an honest substitute.
  `RESEARCH.md` and the script notes list them, so a beat without a fact is a
  known gap, and make warns about it.
- `--research auto` turns on for an evergreen brief built on a reference.
  Paper hosts (PubMed Central, PubMed, bioRxiv, medRxiv and a few paper-only
  journals) count as primary sources, as arXiv does.

### Designed looks no longer make huge files

- Film grain, dust, scratches and photocopy change every pixel of every frame,
  so a fixed-quality encode spent the file on noise: a 26 second vertical video
  in `bold-creator` was 91 MB instead of 5 MB. A finish that draws noise is now
  encoded under a bitrate ceiling (8 Mbit/s at 1080p30), and so is its `2k`
  copy. A finish without noise encodes as before.
- The built-in styles use grain at 0.02 (it was 0.03 to 0.05), which leaves the
  bits to the picture.
- New `file_size` gate: a finished video over its ceiling fails when its finish
  draws noise, and warns otherwise.

### Chibi is the default character style

- A new cast or character with no drawing style named is drawn `chibi`
  (`DEFAULT_DRAWING_STYLE` in the characters kit, the one value make's show
  bible also uses): `cast create`, a story cast with no `style`, a style
  pack's cast with no `drawing_style` and a bible frozen with none. A style
  the story, the brief, the look or the pack names still wins, and a saved
  character or story that names `flat` keeps it.
- A chibi cast now fits every set. A cast that reaches out of the safe zone
  at rest is drawn in toward the middle first (faces stay whole, big hair may
  overlap a neighbour) and drawn smaller only as far as that cast needs, so a
  chibi pair in 9:16 keeps about 0.8–0.9 of a flat figure's height with faces
  about half as big again. A medium or close shot is never framed wider than
  the wide one, so a big-headed pair no longer sits small in the middle of
  the frame. Resting starter casts of one to three pass the cast gate in
  every set, in 9:16 and 16:9; a flat cast that fits is placed as before.

### Gates that misread drawn stories

- The visual density gate no longer scores a story drawn with `body-world`,
  `hardware-world` or `hand-drawn` as footage, so its drawn scenes are not
  failed as flat surface.
- The style palette gate reads the storyboard's own colours, not the
  render's pixels, when the world, `body-world` or the cast cover half the
  video or more: those modules fix their own colours, which the theme cannot
  change.
- Research counts government and national health bodies (nhs.uk, `.gov`,
  gov.uk, who.int and the like) as primary sources.
- Eight starter styles no longer set the cast's drawing style to `flat`, so a
  story's cast keeps the kit's default; comic-print and object-explainer keep
  `flat`, which their look is drawn in.
- The quick path says to write `DIRECTION.json`; the style guide says the
  theme's transitions win over the editing style's; the storyboard reference
  says `sound.hush.at` and `frame.sources` take video seconds; the
  `set-fades` error names its fix.

### Format cards from references

- `launchclip format save <breakdown>` keeps a checked reference as a format
  card of your own in `$LAUNCHCLIP_HOME/formats/<id>/card.json`: format,
  editing style, hook kinds, beats, measured pace, borrow notes and where it
  came from, never the video, transcript, captions, pictures or its words.
  `format list` and `format show <id>` print them.
- A prompt with "(format card: <id>)" finds your cards as well as the
  starters (yours win on the same id). It pins what a starter pins and builds
  on the card's beats exactly as `--reference` does, without the original
  folder.
- The studio's Formats tab lists your formats first, the most proven on top,
  with their beats, source link and copyable prompt.
- `reference auto --prompt` builds on the saved card a prompt names instead
  of asking you to follow creators, and the structure gate accepts a saved
  card's id in `storyboard.json` `skeleton.id`.
- `script check --wpm` lifts the word ceiling and the rate band to a measured
  rate above the pace's, so a fast card's pace fits; a rat or a mouse in the
  story no longer counts as a research caveat ("in mice" still does).
- The create-video skills explain format cards, link the research reference,
  and keep a narrated explainer with drawn characters on the quick path.

### Each channel sounds like its own

- `make` gives a channel its own Kokoro narrator, from a shortlist of eight
  narrator voices, instead of every video using `af_heart`. The channel is the
  user: a seed drawn once into `$LAUNCHCLIP_HOME/identity.json` (or
  `LAUNCHCLIP_IDENTITY_FILE`). Inside a library the seed is joined with the
  library's name, so each library is a channel of its own; nothing is written
  into the library. One channel's videos sound alike and unlike everyone else's.
  A new project copies the seed into `.launchclip/make-state.json`.
  `--voice-id`, `assets/voice.json` or an ElevenLabs voice still wins.
- On a designed theme, or a brand with no style pack, the seed also picks a
  sound palette and music genre that fit the tone, and seeds the bed's tempo,
  key and progression. Before this, every such video had the same pad-and-kick
  bed in A and the same 35 sound effects. Whatever the style pack, editing
  style or story sets still wins.
- Projects begun before this keep how they sounded. Delete `identity.json`
  for a fresh channel sound; run several channels as several libraries.

### Scripts follow the reference's beats

- With a reference, its beats drive the script: the angle and the feeling are
  chosen to fit them, the opening follows its hook kind, and each sentence
  records the reference beat it fills (`reference_beat` in make's script).
- The opening is picked by hook kind; a scenario is one kind, never the
  default. Beats are said as plain pictures, not chained "because/so" clauses.
- `script check` warns `qualifiers` (two or more research caveats),
  `steps-per-sentence`, `connectives` (more than four) and `framing-threads`
  in a short script; the turn note and the critic ask whether the stakes rise.

### Body world

- **`body-world`**: a catalogue module for health explainers, the inside of
  the body drawn flat and saturated and travelled through without a cut: a
  dive through a bite into a coral skin landscape of cells, a long violet
  nerve road, a teal switchboard at the spine, a magenta brain with a reward
  bloom. Signals travel the routes (an itch spark, a pain call, a calming
  signal), histamine and serotonin drift as particles, a walker overtakes a
  crawling signal, a stopwatch ticks, a lab mouse marks a finding in mice and
  a loop goes round. The itch spark can become a small creature with moods
  (it trudges, sleeps, wakes delighted, rides the loop), shared with other
  modules as `drawItchCritter`; giant nails rake the skin, the switchboard
  sits in a column of vertebrae and the whole leg shows from far away.
  `minPx` keeps the creature readable at any zoom; stops sweep in, and the
  loop's stations are big pictures that light as the creature passes.
  `cast-scene` takes a round `window` (a set seen small as an inset), and
  characters gain a `blissful` expression. `place: "hall"` is a
  lecture hall scratching in a wave, with big foreground people the camera
  tracks to one by one.
  One 2D painter draws it in both renderers.

### Plain yap

- **`plain-yap` editing style**: ask for a yap, a one-take video or a plain
  video and `launchclip make` keeps the recording as filmed: pauses cut, a
  short white label for the first seconds, small plain captions, and no zooms,
  music, sound effects or cutaways. With the label in quotes in the request it
  needs no model key. A reference measured as one plain shot chooses it.
  "Yap" used to mean the `talking-head` style, which is unchanged.

### Generated presenter (yap and UGC videos)

- **`launchclip presenter`**: a generated person talking to camera, for yap
  and UGC videos when nobody wants to be on camera. A saved persona (face,
  fixed voice, set, wardrobe), the script split into takes of up to 15 s at
  sentence ends, each take made on fal.ai with the model you choose, checked,
  retried, and joined into a 1080×1920 recording with word timings that the
  talking-head editing (`align`, `motion-render`, `direct`) takes like a
  filmed one. [Guide](docs/guide/presenter.md),
  [RFC](docs/GENERATED_PRESENTER_RFC.md).
- **Two routes**: voice first, then a lip-sync model (the same voice in
  every video, exact words), or a model that speaks the script itself
  (`--route native`, e.g. Wan 3.0), checked word for word by transcription.
- **Our prompt**: the phone-recording look (front camera, skin texture,
  natural gestures, no captions or music in the take) with eight set
  presets: armchair at night, parked car, kitchen counter, bed, desk, walk
  and talk, getting ready, couch.
- **Checks on every take**: vertical, has sound, covers its audio, the
  words against the script (with whisper), and with `--judge` the same
  person, no text and clean hands. Anything not checked says so.
- **Safe by default**: quoted and budgeted before anything is paid for;
  personas need identity rights (owned, licensed or consented) and no public
  figures; scripts with testimonials, "honest review" or professional claims
  are refused; `PRESENTER.json` marks the video AI-generated with the upload
  label each platform needs.
- `--talking-head fal-presenter` (or `fal-presenter-native`) with
  `--persona` in the `ugc-split` and `ugc-demo-punchy` styles.
- Not yet run against the live fal API; model fields are read from each
  model's schema at run time.

### Fixes

- **`reference add` and `reference watch` break down long videos** (over about
  two minutes they failed with "stdout maxBuffer length exceeded"). A failed
  breakdown leaves no empty folder, and `reference watch` says why it failed.
- **A reaction clip freezes on each pause in HyperFrames renders too.**
  HyperFrames moves from 0.7.111 to 0.8.231: 0.7.111 drew a video's frames
  at full speed whatever its playback rate, so the clip played on through
  every pause. Compiled stories waive 0.8's new advice to split one file
  into sub-compositions, as they already waive its other authoring advice.

## 0.4.2 - 2026-12-03

### Screen + camera, and long-form

- **Screen + camera editing style**: a screen recording in a rounded window
  with your webcam in a bubble, auto zooms and captions, for software demos
  and tutorials, in 16:9 or 9:16.
- **Recorded do, then say**: record the screen first (only a window or a
  tab can be shared, so the cues beside it stay out of the video), then add
  your voice while the recording plays back with your lines over it, on the
  computer or on your phone. Each card shows the two steps (Visual, then
  Voice + camera) with what to show, a target length, check marks and Record
  again. **Record live (talk over it)** is still there as a one-take option.
  Scenes can also be said straight to camera.
- **Long-form 16:9 up to 20 minutes**: the long-form pace, a chunked plan
  (`launchclip story lines`), and long storyboards that stay responsive.
- **Plan first, then capture**: filmed videos are planned on a stand-in
  before the shoot, and a **To capture** filter shows what's left to film.
- **One studio per machine**: a second `launchclip studio` joins the running
  one instead of opening another port.
- The sidebar shows each video's length and shape.
- Fixed: recording a voice again after Redo or Next could make the next
  recording unreadable; a recording that can't be converted is now kept
  instead of deleted.

### Hardware explainer

- **A real 3D world**: the `hardware-world` scene draws lit devices (a
  rounded box, a small aluminium mini, a rack of units) that fall in under
  gravity and send a glowing wave across the grid; cables that plug in with
  sparks (copper legacy ones; live, primary and power ones glowing, with
  light running along them in the direction of flow); trunk cables that split
  at a junction into a branch per device; and UI cards standing in the world:
  a glossy window, a real terminal, a counter, a document and a cutaway of a
  device's insides. The camera whips to each shot on time and never stops.
  One three.js painter draws it in both renderers; a 27 s portrait short
  renders in about 26 s on a Mac.
- **Selection-box captions**: the key word of each line sits in an editor
  selection box with corner handles.
- **A peeking host**: `character-cameo` with `peek: true` rises from the
  bottom corner, cut by the frame edge.
- **`hardware-explainer` profile**, measured from a reference and used only
  when a story names it (`match.named`).
- Fixed: the compact `subscribe-cta` failed its own choreography check.

## 0.4.1 - 2026-12-03

### First video, faster

- **Storyboard first**: a new video goes to a playable storyboard in the
  studio in about two minutes, and renders only after you approve it.
- **One Storyboard page for every video**: shoot blocks and agent-made
  videos share it. Each card can capture, record the screen, add a file or
  take a note, then Approve → render, and Review once the render is done.
  Notes sent while the agent is busy are all worked, not just the last one.
- **Iterate without a render**: `launchclip stills` takes frames from the
  live preview, and now seeks each recording to the scene's own time. The
  skills render once, after approval.
- **Faster renders**: segments render two at a time, checks run beside
  their evidence, and the studio marks the video as ready.
- **Designed theme by default**, and a stricter short-video script.
- **A scene can hide the captions** while it plays (`captions: false`), so
  a montage of clips with their own words can play full frame.
- `launchclip measure` now renders what `finish` renders: motion blur,
  captions, fitted scene timings, the draft encode, at a third of the size.
  Its motion verdicts now match the full render's, at the cost of a slower
  measure.

### Fixes

- Setup: snags found on a real first run (the studio creates its folder,
  and SETUP asks before installing skills). New guidance on filming with
  your phone over Tailscale.
- A video made from a prompt shows in the studio, opens, and shows its
  title.
- First-video engine fixes: broken headless Chrome is caught, plan checks
  match the render's, and the editing style beats a seeded camera.
- README: Formats instead of Themes.
- A video with many scenes mixes again: the sound level is a balanced
  expression, which ffmpeg accepts at any length.

## 0.4.0 - 2026-12-02

### Formats, editing styles and pace

- **Formats tab** in the studio Library, first: 17 starter recipes, each an
  editing style × a story format (Motion graphics · Scale, Cutout presenter ·
  Myth vs fact, Podcast clip · Personal story, a stick-figure Q&A, a SaaS
  product tour and more), each playing a rendered example with sound.
  **Copy format** copies the format, not the example: paste it and add a
  topic; `make` and the skills read it back to that card's settings.
- **Editing styles** (`kit/layouts/`, `launchclip layouts`): 12 of them,
  each with a binding **edit spec**: pace, busyness, motion (grammar range,
  feel, camera treatments, transitions, entrances), sound (effects density,
  music genres) and render targets (still frames, longest hold, camera
  moves, big changes). A story names one with `editing_style` (and
  `energy`: calm, balanced or high); the tool fills what the story leaves
  open, and a video picks its background, camera and music from the style's
  measured lists. New editing styles: Cutout presenter, Notes presenter,
  Split screen, Reaction, Podcast clip.
- **Story formats** as skeletons, named as people say them (A vs B, Myth vs
  fact, Case study, Levels, Q&A, Challenge, Reaction…), with aliases, in
  `kit/formats/catalogue.json`.
- **Three-part hook**: the visual, spoken and text hook are written
  together and checked for agreement.
- `launchclip edit-check <project>`: the plan against its editing style.
  The Claude Code plugin's Stop hook runs it, so an agent cannot finish on a
  plan that breaks its style (once; it never blocks twice).
- `launchclip measure <project>`: the render's pace from a silent render at
  a fifth of the size, against the editing style's targets, in about a
  minute; `finish` makes the video once.

### Rendering

- The render queue starts a render past the first only when the machine
  has room now (free memory and load), so a bigger machine runs more at
  once and a busy one is not pushed over. `launchclip doctor --capacity`
  shows the live numbers; `LAUNCHCLIP_QUEUE_ADMIT=off` turns it off.

### Studio

- **Your presenter**: upload a photo or a short clip; its background is
  removed locally and every presenter card plays live with you in it.
- **Delete** a video from the sidebar or its More menu, after a confirm; the
  folder moves to the Trash.
- Grades and finish passes have previews: one still, before and after
  (source checkout).
- Bigger Formats tiles; the Profiles tab is folded into the format cards
  ("Checked against: …"); a background's tile keeps its background when a
  style is picked.

### Packaging

- The Formats tab's example videos are files on the `examples-v1` GitHub
  release, not in git or the npm package; the studio fetches each on first
  view, checks its sha256 and keeps it in `~/.launchclip/examples/`.
  `scripts/publish-examples.mjs` publishes new ones. The npm package is
  27 MB (was 84 MB).
- The repository's history was rewritten to drop old rendered videos and a
  committed build cache: a clone is about 100 MB. Commit IDs from before
  2026-12-02 no longer exist on `main`.

### Earlier in this release

### Changed

- The shoot sheet is now the **shot list**, everywhere a person reads it:
  the studio's pages, `launchclip shoot list` (`shoot sheet` still runs it),
  the file it writes (`SHOT-LIST.md`; a `SHOOT-SHEET.md` from before is
  replaced by it), the guide and the skills.

### Added

- The studio's gallery and review page have a phone layout. Gallery: tabs
  that scroll sideways, two cards to a row, the shape, style and background
  controls in a bar at the bottom, tap a picture to play it (one at a time)
  and tap its name to open it, a full-screen detail view with play, scrub and
  restart for a thumb, and at most six live previews. Review: the video
  first, a swipe along the timeline to scrub, scene buttons, Start here and
  End here for a range, and a note box that stays above the keyboard. Touch
  targets are at least 44 px and nothing scrolls sideways, upright or on its
  side.
- `launchclip studio --tailscale`: the Shoot pages over HTTPS on your own
  tailnet, so a phone's browser can open them and film. The studio turns on
  one `tailscale serve` mapping and turns the same one off when it stops,
  never replaces a mapping that is already there, and never uses Funnel.
  The Film page shows the address as a QR code. On a phone the teleprompter
  picks the front or back camera and the microphone, keeps the screen on,
  works by touch upright or sideways, and sends each kept take to the
  computer with its progress, trying again after a dropped connection. See
  the guide, "Film on your phone".

- One storyboard per video, from the plan to the draft. Every video of a
  shoot block has a Storyboard from the moment it is planned: a card for
  each thing the viewer sees, saying what is said, what is on screen and
  where the picture comes from (you to camera, B-roll to collect, library,
  graphic, faceless voice). Cards show their take once filmed and become
  live frames once the video is planned. Each card has Keep and Change, and
  one button follows the stage: Film these, Make my video, Open the draft.
  The shot list is the same cards, those to film or collect.
- Teleprompter: the camera's picture fills the window behind the lines, so
  the window can sit on a prompter's display in front of the lens. A clean
  view (`F`) leaves only the picture, the lines, the recording state and the
  scene, and the browser's full screen is one key away (`Shift` `F`). The
  settings collapse to the side (`S`); plain black behind the text (`B`) is
  there for beam-splitter glass. Text and picture follow the window's size
  and shape, and a red border and a `REC` badge show a take is running.
- Studio, Shoot section: the draft with its timeline. A rendered video
  plays above rows of scenes, graphics and voice; the selected scene lists
  what is on screen, each item one click from a note about it. When the
  agent renders the changed scene alone (`finish --scene`), the new draft
  replaces the old one on the page at the same moment in the video.
- Studio, Shoot section: a storyboard before rendering. A planned video
  opens as its scenes, each a frame of the live preview with its time range.
  A note on a scene goes to the agent through the notes store; the reply and
  the changed frame come back without a reload, with Looks right and Undo on
  each change (undo restores the plan files kept from before it). Approve
  and make renders the plan in the project. `launchclip shoot make` passed
  `--stop-after storyboard` now reports the video as planned, not failed.
- Studio, Shoot section: one flow through a block. The block's title, state
  and tabs (Overview, Film, Takes, Drafts) sit under the studio's bar. The
  Overview shows the five steps with where each stands and one next action;
  Film puts the teleprompter and the cue cards side by side and takes
  footage dropped on the page; the teleprompter fills the window, keeps a
  take and moves to the next scene on `Space` (`R` redo, `P` pickup), saves
  in the background and shows the 9:16 guide; Takes puts what needs you
  first and says what is ready to make. Sorting and making run as jobs the
  page follows.
- Sound in the studio gallery says what each sound is. Every row shows what
  the audio measures as (length, hits, register, tone or noise, pitch
  movement) and marks a sound whose measurements contradict its label. An
  effect family's text is labelled "Use for", since it says when to use the
  sound, not how it sounds. A palette is heard on five families in a row
  where it used to play one low impact. A tick and a cross on each row flag a
  sound as right or wrong with an optional few words; flags are saved as
  `GALLERY-FLAGS.json` and `launchclip notes flags` lists them.
- Shoot blocks: a plan can say the shape of its videos (`"aspect": "9:16"`).
  The shoot sheet and cue cards then say how to hold the camera, `launchclip
  shoot make` gives the shape to every video, and a recording filmed the
  other way round is measured: how much of the picture a crop keeps and how
  much of it the presenter's head would fill, with what to do about it.

- The studio gallery covers more of the kit and is lighter to use. New
  sections: styles (each built-in style's preview reel), text effects,
  backgrounds (WebGL ones included), end-card layouts, characters, fonts,
  grades and finish passes, and profiles. Each section is a tab and only the
  open one is on the page; a card rests on a still frame, plays on hover or
  focus, and at most 18 previews are alive at once. Cards are tall 9:16 by
  default with a 16:9 switch, and the detail view always starts a sample from
  the beginning, with a Restart button. A bar above the cards redraws every
  live preview in a built-in style, in five colours of your own, or on a
  chosen background; the choices are remembered. Music genres and ambience
  beds now play. A presenter clip saved at
  `~/.launchclip/studio/presenter-9x16.mp4` replaces the drawn stand-in in the
  footage cards that need no cut-out. See docs/guide/studio.md.
- Shoot blocks: film several videos in one sitting. `launchclip shoot ideas
  <block> "<theme>"` proposes a batch of ideas for a brand, scores each hook
  with the scorer behind `launchclip score` and picks the best; `launchclip
  shoot plan <block> --write` writes each picked idea's script with make's
  script pass and cuts the filmed ones into scenes. The
  `launchclip-shoot-block` skill takes an agent through the same flow.
  `shoot-plan.json`
  (`launchclip.shoot-plan.v1`) holds a block's setups and, for each filmed
  video, its scenes: lines, cue, framing, shot size, seconds and B-roll
  requests. `launchclip shoot plan <block>` checks it (a filmed video's scenes
  must say its script word for word) and `launchclip shoot sheet <block>`
  merges every video's scenes into one sheet ordered by setup, with the slate
  to say before each take and a time estimate. The studio shows the sheet at
  `/shoot` as cue cards and as a page that prints; `launchclip studio --lan`
  gives that page, read-only and nothing else, to a phone on the local
  network. `launchclip shoot ingest <block> [folder]` transcribes the
  footage locally, cuts long recordings at their spoken slates and assigns
  each take to its video and scene: by slate, then by the words said, with
  B-roll going to the request it fits. A take that could be two things is
  reported as ambiguous and never used until it is settled with `launchclip
  shoot assign` or in the studio's Takes view; `launchclip shoot status`
  shows what is still to film. `launchclip shoot make <block>` takes every
  video through `launchclip make`, a few at a time and through the machine
  queue: a filmed video from its chosen takes joined in scene order, a
  faceless one from its script voiced as written. A video whose footage is
  not settled waits, and a block the free disk cannot hold is refused with
  the figure it needs. The studio's Record view is a teleprompter for
  filming at the computer: the lines scroll beside the lens at a set pace or
  by hand, a take is recorded with the browser's camera, and a kept take is
  saved as an MP4 under its video and scene. See docs/guide/shoot-block.md.
- Six 3D picture-panel scenes, drawn by both renderers on the CSS 3D rig.
  `strip-flip` (five tall picture strips flip on the beat while a word
  builds across them), `picture-deck` (a deck of picture cards fans open in
  depth, turns a notch a beat and closes), `picture-ring` (tall panels on a
  ring, one landing in a thin frame every bar), `picture-hall` (a slow dolly
  down a gallery corridor, a backdrop), `column-word` (a word built from
  tall slabs that drop in column by column and lock solid) and `bokeh-sweep`
  (out-of-focus lights lifted by a sweep of light, a backdrop). Each takes
  the user's own `images` where it shows pictures and otherwise draws
  plates in the style's palette, has three variants, lands on `params.bpm`,
  and paints no ground, so it sits over footage.
- Three more bundled font families: Montserrat and Inter Tight (variable)
  and Space Mono Bold, all OFL-1.1.
- `launchclip studio [workspace]`: a local web server on 127.0.0.1 with a
  gallery and a review page. The gallery lists every module with its
  description, params and variants, and the effects, transitions, caption
  presets, looks and sounds, read from the kit's own registries; each has a
  sample made the first time it is shown (a live page for modules, captions,
  looks and transitions; a frame strip for effects; a WAV for sounds), and a
  text filter. The review page plays a project's newest render over its scene
  timeline and takes notes on a scene or a time range, with a screenshot of
  the frame and approve or reject. See docs/guide/studio.md.
- Review notes. Notes from the review page are saved in the project as
  `REVIEW-NOTES.json` (`launchclip.notes.v1`, documented in
  docs/REVIEW_NOTES.md). `launchclip notes list` prints the open ones,
  `launchclip notes done <id> --reply "..."` answers one (the page shows the
  reply) and `launchclip notes add` adds one from another surface.
- Review from a phone. `launchclip notes send [folder]` sends each project's
  newest render to a Telegram chat, once, with Approve and Reject buttons,
  and records what comes back as review notes: a button is an `approve` or
  `reject` note, a text reply is a change note, and a reply that starts with
  a time (`0:12`, `0:12-0:15`) or a scene id is attached to that moment or
  scene. `launchclip notes watch` does the same until stopped and repeats
  nothing after a restart; `launchclip notes chats` lists the chats to
  allow-list. The agent's answer to a note from the chat is posted back under
  it. Long polling over the Bot HTTP API, no new dependency and no open port;
  only allow-listed chats are listened to; the token comes from the
  environment or a git-ignored `.env` and is cut out of every message. The
  video is uploaded to Telegram's servers; a render over Telegram's 50 MB
  limit goes as a compressed preview that says so. The channel is one
  implementation of a small interface (`src/studio/remote.js`). See
  docs/guide/remote-review.md.
- `launchclip unattended <workspace>`: one run for a scheduler on an
  always-on machine. It reads the replies waiting in the review chat, remakes
  each draft that has open change notes, makes a draft for each new
  `inbox/<name>/` folder (footage and `brief.md`) with `launchclip make` or
  with a coding agent in headless mode (`--agent`), and sends the new drafts
  for review. A lock keeps two runs from overlapping, a render is not started
  with less than 5 GB free (`--min-free-gb`), and `--stop` ends a run that is
  going. It publishes nothing: an approval is a note in the project. Setups
  for launchd, cron and Task Scheduler are in docs/guide/unattended.md.
- A Claude Code plugin: `.claude-plugin/` with a marketplace manifest, the
  existing skills, and a hook that tells a session about review notes it has
  not been shown. The create-video skill gives the review page link after a
  render.
- Person-aware lighting for the footage-led lane: eight modules that light
  the presenter while the room changes, using the local cut-out.
  `light-spot` (a warm pool from above, the room near-black), `light-rim` (a
  dark, cool room and a thin line of backlight round the presenter),
  `light-low-key` (shadow and one small key on the face), `light-neon` (the
  brand's primary from one side, its accent from the other),
  `light-golden-hour` (low sun and drifting leaf shadows),
  `light-silhouette` (bright haze, the presenter a dark shape), `light-under`
  (light from below) and `light-flash` (two colours take turns, never more
  than three flashes a second). Each takes `amount` 0–1 and eases in and out;
  both renderers draw them; the planner and the starter styles can choose
  them, and `launchclip fx clip.mp4 light-rim --at 2 --until 6` puts one on a
  clip. Without a cut-out the scene plays unlit.
  `examples/story/subject-light/` shows all eight.
- Frame furniture for the footage-led lane, four overlays that dress the
  frame and leave the presenter clear: `cinema-bars` (bars crop the top and
  bottom, with a small title and a running timecode or frame number; it can
  run a whole video), `corner-notes` (small labels type on in the corners in
  turn), `edge-type` (heavy capitals up one edge, letter by letter) and
  `bar-word` (a line opens into a bar the width of a word and closes again).
  Each has three variants, picked by the style's `variants` or
  `params.variant`, and takes its colours and fonts from the brand. Both
  renderers draw them; `examples/story/frame-furniture/` shows all four.
- A per-frame character rig, opt-in with `story.cast.rig: "frame"` (or a
  cast-scene's `params.rig`), for the `rubber-hose`, `stick` and
  `stick-classic` styles: each frame is drawn from a pure function of time,
  so walks plant their feet and bend their knees, limbs curve and trail on
  springs, hands follow arcs, and props stay in the hand that holds them,
  pass hand to hand and fly from the release hand into the catching one.
  Today's cues compile to it; Remotion and HyperFrames draw the same frames
  (one inlined runtime); `launchclip finish` runs a `rig` gate on such
  scenes (foot slide, bone drift, grip loss, prop teleports). Without the
  opt-in the op-list rig is unchanged. See docs/rd/per-frame-rig.md.
- `launchclip review-motion <project|video> --reference <clip>` makes a
  motion review pack (per-shot clips and frame strips at cuts and pose
  changes beside the reference's, an `index.html` contact sheet and
  `motion-review.json` with every check pending, bound to the files by
  sha256), and `review-motion check` validates the filled review: every
  check observed with evidence or a justified n/a, no pass with anything
  open, and an earlier review's failures each resolved in a repair log.
  Limb weight is measured from the frames as a guide; `--model` only
  suggests. See docs/ANIMATION_MEASUREMENT.md.
- Worlds: `void-stage`, the classic black-and-white stage for stick-figure
  explainers (a black void, a red-backlit void or white paper, with extruded
  red slabs in perspective, a spotlight and a glossy floor; the classic stick
  figure draws white on the dark stage), and two filled storytelling worlds,
  `parlour` and `cafe-terrace`. `depth: true` on a world scene or
  `story.world` fills any world with light and depth: haze toward the
  horizon, window and lamp pools, moonlight through a room's window, a
  contact band where the cast stands and a foreground occluder at the frame
  edge. `scripts/depth-sheet.mjs` renders them with a cast standing in them.
- `launchclip score niche` and `score library discover` take `--free`, which
  lists each creator's TikTok posts with yt-dlp at no charge, and
  `--accounts <name,name>`, which collects accounts you name without a search.
  Together they need no Apify token.
- `launchclip score niche "<keyword>"` goes from a keyword to a drafted rubric
  with its evidence, in one folder a niche: it finds creators, widens the
  keywords, reads each post's transcript, spoken hook and cover without
  downloading video, tags formats, drafts questions per part and writes a
  report. `--rubric <niche name>` then uses that niche's rubric. New steps, also
  on their own: `score library evidence`, `keywords`, `compare` and `video`.
  The rubric drafter now tests questions per part, reports facts such as
  length and pace, takes a `--second` library, and says when a draft is ready.
  For a brand with no results yet: `--formats-only` collects a niche to borrow
  formats from, the report lists formats that earn attention there and are
  rare in yours, and `score hooks --formats <niche>` writes hooks in them.
- **A rubric for your industry, from keywords.** `launchclip score library
  discover "<keywords>"` finds a niche's creators by search and collects
  their recent posts, ordinary ones included (Apify, your own token).
  `launchclip score rubric draft <library>` has a writing model propose closed
  questions from each creator's best and ordinary posts, asks them of every
  other post, and keeps as gates only the ones that separate winners there;
  the rest come back as tags to review. A question with `"gate": false` is
  recorded and never fails anything ([guide](docs/guide/scoring.md#build-a-rubric-for-your-industry)).
- **Scoring, end to end.** `launchclip score hooks` writes hundreds of hooks
  with the rubric's rules in hand, scores them and keeps a varied shortlist.
  `launchclip score library` imports real posts from your niche (a file, or
  Apify with your own token), tags each with a decision model that can watch
  video, measures each against its own channel's norm and prints a niche map.
  `launchclip score fit` learns which tags go with above-normal results and
  stays off until it beats chance on posts it has not seen. `launchclip score
  batch` turns a topic into a day's carousel plans, each held to the rubric.
  `npm run eval:scorer` measures a model against your own labels
  ([guides](docs/guide/scoring.md#what-builds-on-it)).
- **`launchclip score`: check hooks, scripts and slides against your own
  rules.** A fast decision model answers the closed questions in a rubric
  (yes/no, pick one, rate on a scale) about every item, and the command fails
  the ones that break a rule, marks the unsure ones for review and writes the
  passing ones as a shortlist. It reads a list of hooks, a script, or a
  project's carousel slides and script. It needs `OPENROUTER_API_KEY`
  ([guide](docs/guide/scoring.md)).
- **Sharper short-video scripts.** The script prompt for videos of 90 s or
  less now asks for a specific in place of every broad summary, each line
  earning the next, a first payoff by about 8 s, a new question at about
  60–70%, one short aside that answers the viewer's likely doubt, and a
  ten-word core idea checked with a subject-swap test. The script check adds
  `vague` and `late-loop` warnings, and the skills' script-formats reference
  now lists the short-video rules.

- **Carousels and single-image posts.** `launchclip carousel make "<brief>"`
  turns a brief into a carousel story (scenes are slides, `format.kind:
  "carousel"`), then `carousel render`, `check` and `export` make the files
  for each destination: Instagram, TikTok photo mode, LinkedIn (a PDF and
  images), Facebook, X, Threads and Meta carousel ads (with a card sheet).
  Each still slide is its scene's settled frame; video carousels are one
  short clip per card (2 to 10 s, footage or drawn, looping only when asked).
  Templates follow proven feed styles on your brand, laid out by six layout
  grammars; the check covers the cover's promise, type size, contrast on the
  rendered pixels, safe margins in pixels, alt text and copy quality; slides
  can sit on generated photos, backgrounds or a panorama under a
  brand-coloured reading gradient, and seams carry an element from one slide
  to the next. Both renderers draw it (docs/CAROUSELS_RFC.md,
  docs/guide/carousels.md).
- **Generation briefs.** `launchclip generate brief <project> [--shot <id>]
  [--json]` prints, for every footage shot request in a storyboard, the
  brief a generation provider would be given: a keyframe prompt (`shows`
  word for word, the story's look paragraph, the narration as context), a
  negative that forbids text, logos, UI and real people, a motion prompt
  with the shot's length and a 0.3 s pad for each end, and a hash.
  Nothing is called. Requests that
  name a real product, person or place are refused with the reason
  (`src/generate/brief.js`, docs/GENERATED_FOOTAGE_RFC.md §4.2).
- **Sets that arrive together and breathe.** `icon-grid` cells flock out of
  the middle of the grid; `drop-grid` items rock on their base once landed
  and the grid ripples when full; `social-wall`'s field arrives as one wave
  along its drift and the pulled posts breathe; `item-list` items breathe
  once in. The idle bob is capped at 4% of an element's height
  (`idleFor` in `kit/core/fluid-motion.mjs`). Both renderers, with long
  parity fixtures (`h-*-idle-portrait`) and the sample
  `examples/story/group-idle-9x16`. drop-grid's landing settles with no
  overshoot (`power3.out`), and its contact shadow spreads on impact.
- **A treatment block in the direction map.** `DIRECTION.json` may carry
  `treatment`: the film in one sentence, the one object that carries it,
  what it must never do, the brief's locked words and claims, a worked
  example's fixed numbers, what each transition shows and the one shot to
  remember. Validation checks every field against the storyboard (a banned
  crossfade, a reworded locked line, a forbidden phrase, an early logo). The
  planner asks for it, and requires it on the bespoke tier; a style may set
  `avoid` tokens to start the banned list.
- **A pace gate.** `launchclip finish` adds `pace`: the opening holds more
  events than the body, no gap after it passes the format's band, and
  nothing freezes past its limit (`kit/core/pace-check.mjs`; bands in each
  cadence format's `pace`). The motion check warns when a move starts on
  its beat and so lands late (`late-beat`).

### Fixed

- A talking head filmed close for a tall video no longer comes out as a bare
  face. The planner is told when the presenter's head fills the video's frame
  and plans full-frame inserts instead of cards over the presenter, and a
  list, figure, title or illustration that tooling would have dropped for
  covering the face takes the frame as an insert (`face: tooling … became a
  full-frame insert`). Cards drawn for the recording itself (a callout, a
  lower third) are still dropped.
- `launchclip shoot ingest` no longer stops on a clip with no sound (a screen
  recording, a muted B-roll shot): it is sorted by its file name instead of
  being sent to the transcriber.

- `launchclip shoot ingest`: a take that runs through several scenes with no
  slate between them is cut in the pause and each part filed under its own
  scene (it was filed whole under one, and the other scene reported missing);
  one that cannot be cut cleanly is listed as ambiguous. A scene started again
  inside one take keeps the attempt that says it best, and the report and the
  studio's Takes view say what was dropped. Numbers match whether they are
  written as words or digits. The Takes view lists where a take can go by
  video.

## 0.3.0 - 2026-11-16

### Highlights

- **Motion that is checked before you see it.** A motion check fails a plan
  whose entrances, exits, staggers or holds break the rules of good motion,
  and every grammar now sets travel, exit ratio, follow-through, parallax
  and hero dim.
- **More to draw with.** An exploded-view object scene, nineteen backdrop
  plates, hand-drawn marks on a title, a light leak over a cut, and scale
  that eases evenly to the eye.
- **More to find.** Research reads Openverse for openly licensed images,
  with no key.
- **Remotion 4.0.543**, with fixes for renders that hung.
- **First release on npm**, as four packages versioned together:
  `launchclip`, `@launchclip/core`, `@launchclip/remotion` and
  `@launchclip/engine`.

### Added

- `launchclip reel <project>`: the breakdown reel. A 10 s loop on a 120 BPM
  grid made from a finished project's own artefacts: a hook on the beat, the
  finished shot playing, the frame coming apart into labelled layers (bible
  sheet, animatic, final; or storyboard, style, the hero scene drawn plain,
  final), a snap back with a shake and a payoff line, ending on its first
  frame. `launchclip reel check <video>` measures the loop seam. The scene is
  the new `layer-stack` module, drawn the same in both renderers.
- Remotion draws catalogue H images with `<Img>`, so a still is on screen
  from frame 0 (a plain `<img>` could miss the first frame).
- `node-graph`: 3–8 icon cards (agents, tools, steps) flock out of a hub and
  fan above it on two staggered tiers, glowing wires draw into the hub with
  dots streaming down them, and pulses of light land in the hub on a beat
  grid (`bpm`), lighting each card as its pulse leaves and the hub as it
  lands. At `converge` (a bar line by default) every wire fires at once: the
  hub punches, the module's camera shakes and the cards ripple. Every card
  and the hub breathe while on screen. The patterns are in
  `kit/core/fluid-motion.mjs` (flock, wave, idle, impact shake, beat grid);
  docs/FLUID_MOTION_RFC.md is the plan for the rest. The motion check now
  reads an element that flashes on every beat as a flash, not an entrance.
- Every character can carry one small deliberate flaw (`flaw`: a plaster
  on one cheek, a scar through one eyebrow, scratches on one cheek), drawn
  on the face in every drawing style. `bible freeze` and `cast create` give
  one to a character that has none; it is kept in `must_keep`, and the
  critic checks it beside each reference sheet. Each bible character also
  gets a written `description` from its rig params (silhouette,
  proportions, colours as hex, signature item, gesture, `must_keep`, the
  flaw), the same words every time; `cast create` returns it too. A bible
  frozen before this keeps its hash until it is frozen with `--force`.
- A show bible can record a series `engine`: the problem that goes wrong
  every episode, with the episodes pitched from it (`bible freeze --engine
  "…" --episode "…"`). `make --animation --engine "…"` checks the premise
  before episode one: when the writers' room cannot pitch five distinct
  episodes from the engine, the run stops with a stronger engine proposed.
- A before-and-after wipe: a handle drags across the shot and the other
  version is revealed behind it, slow → fast → slow with no overshoot. As a
  transition (`before-after`, with an optional rest half-way and a label on
  each side) and as a media layout inside one scene (`before-after`: two
  sources, or one with a grade on one side, the handle resting and reversing
  at its stops). The planner reaches for it for redesigns, filters and grades
  and raw-versus-edited takes.
- A spring can be chosen by how it looks: `springByFeel(duration, bounce)`
  returns the `{damping, stiffness, mass}` for a spring that lands within 1 %
  of its target after `duration` seconds and first overshoots by `bounce` (0
  never passes the target). `springVisibleDuration(config)` is the inverse,
  so a follower can start as a spring lands (`kit/core/motion.mjs`).
- `exploded-view`: one object as an isometric drawing of solid parts, in
  four tones with a single lit part and ink outlines, that comes apart along
  its axes, holds with its labels beside it and snaps back. Three built-in
  objects (`server`, `phone`, `battery`) or a parts list of boxes and
  cylinders; the paint order is checked back to front for every frame.
- Research finds images on Openverse as well: openly licensed photographs
  and illustrations from Flickr, museums and other collections, limited to
  licences that allow commercial use and modification, each with the credit
  line Openverse writes. It needs no key. When Openverse's anonymous
  allowance (about 20 requests a minute, 200 a day) runs out, research
  carries on with its other sources; `OPENVERSE_CLIENT_ID` and
  `OPENVERSE_CLIENT_SECRET` raise the limits.
- A motion check runs with the other finish gates, before the render
  (`choreography` in `qa/finish/gates.json`, and with `--plan-only`). It
  fails a plan whose entrances ease in, whose exits ease out, that moves
  something on a linear ease, whose exits are slower than their entrances
  or whose cascade runs over two seconds; it warns when most of a settled
  scene moves at once or two states land with no still moment between
  them. Each finding names the scene, the element and the fix
  (`kit/core/motion-check.mjs`, docs/DIRECTION_GUARDRAILS.md §8).
- Nineteen backdrop plates that carry no subject of their own, drawn in code
  and lit in the brand's colours: `veil`, `facets`, `halftone`, `grain`,
  `blooms`, `light-leak`, `spotlight`, `studio`, `beams`, `prism`, `bands`,
  `panes`, `arcs`, `ripples`, `flow-lines`, `pinstripe`, `dot-field`, `linen`
  and `brush`. Each keeps paper text at 4.5:1, drifts as a function of
  absolute time and draws the same in HyperFrames and Remotion. The planning
  prompt lists them with a line on each look (`PLATE_NOTES`).
- The preview player can start silent and be unmuted by its host:
  `?muted` (with `?autoplay`, a player in a feed starts by itself), the
  `launchclip:mute` and `launchclip:unmute` messages, and a
  `launchclip:muted` answer.
- `preview.json` says why no poster was made (`poster_error`), and the
  export prints it as a warning.
- `LAUNCHCLIP_OPENROUTER_PRIORITY_MODELS` lists OpenRouter model ids whose
  calls ask the host for its priority tier (`service_tier: "priority"`).
  A standard-tier call can wait a minute or more before the host starts
  answering; the priority tier costs more per token and rarely queues.
  Models not listed are sent as before, and a listed model falls back to a
  standard host when the priority one cannot take the call.
- `motion-title` takes `mark`: a hand-drawn underline, circle, box, pair of
  brackets or marker stroke that draws on over the highlighted words. The
  stroke is generated from a seed (`kit/core/rough-mark.mjs`), so both
  renderers draw the same one.
- `scaleLerp`, `tweenScale`, `scaleTweenOps` and `scaleStepAt` in
  `kit/core/motion.mjs`: a scale change of 2× or more is interpolated in log
  space, so it eases evenly to the eye. A zoom inside a shot and a world
  camera move use it; smaller changes are as before.
- A `light-leak` transition: warm light floods in from one side, peaks at
  the cut and clears (0.6–1 s), seeded by the scene's id and built from
  gradients on a screen blend. It only adds light, where `light-sweep` dips
  the frame to near black.
- The visual explainer's layout check also reports text in the frame's outer
  margin (80 px from the sides, 100 px from the top and bottom at 1080), text
  under 44 px and a heading under 84 px, scaled with the frame. One alone is
  left; two ask for a redraw.
- `make --script-model <provider:model[@effort]>` (or `LAUNCHCLIP_SCRIPT_MODEL`)
  gives the script its own model. The script stage's calls (the concepts,
  the judge, the story, the script and its repairs) go to it and every other
  stage keeps `--model`, so a fast writer can be paired with the model that
  plans the storyboard. `MAKE.json` records it under `script_model`, and the
  script's costs carry its provider.
- A preview folder holds `poster.jpg`: a still of the video early on, half
  size, for a host to show before the player is loaded (a page of several
  previews mounts one player at a time). `preview.json` names it, or has
  `"poster": null` on a machine with no browser to draw it.
- `launchclip finish` prints machine-readable progress on stderr, as `make`
  does: a `launchclip:progress` line as each step starts (voice, validate,
  captions, sound, render, master, evidence, gates), the render's frames as
  they finish (`"done"`, `"total"`, `"unit":"frames"`), and a last line with
  the status and the seconds it took. A host that renders a saved plan on
  demand can show how far the render has got.
- A visual explainer's layout is measured before it is shown. The drawn
  scenes are played in a browser and every shape and piece of text is
  measured (two or three seconds, no model call): text off the frame or
  outside the readable area, a heading that anything passes over, text on
  other text, a label wider than its plate, a piece left unpositioned at the
  top-left corner, a scene that is close to empty. A scene with faults is
  drawn again with the measurements, and the redraw is kept only where it
  measures better. Scenes are also told to draw no wipes of their own and
  never to leave the frame empty at a cut.
- A visual explainer is what `make` plans when a video has nothing to show
  (no recording, no images, no asset provider). Every scene is a picture of
  what the narration says at that moment, drawn for the topic and timed to
  the spoken words, where the default had been a small cast of characters
  beside the captions. One call directs (the look, the scenes, the shared
  drawing props) and then every scene is drawn at once, one call each, as
  its own custom-module fragment under `hyperframes/visual/`. A scene whose
  code cannot be used is drawn once more, then shows its heading as a card.
  The run renders with HyperFrames; `--explainer characters` keeps the cast,
  as do `--renderer remotion`, `--speed draft` and `--refine`.
- Storyboard edit rounds: a plan that fails its checks on timing and value
  slips (overlapping scenes, an anchor that does not resolve, a cue outside
  its window, a card on screen too briefly, a scene held too long) is now
  corrected by small edits to the scenes the checks name. The model is shown
  the failing checks, where every scene sits, the named scenes and the
  narration's word times, and returns set, delete and remove-scene edits;
  tooling applies them and checks again, up to six rounds. Each call is a few
  thousand tokens, where a full repair resends the planning prompt and
  rewrites the storyboard. A round that leaves the plan no better is not
  kept, and a plan that needs a new scene or another module still goes to
  the full repair. `storyboard-plan.json` records each round as an `edit`
  attempt and counts them in `edit_rounds`.
- `launchclip preview <project>`: play a planned video in a browser before
  any render. The resolved story is compiled to the page the HyperFrames
  renderer draws and a player drives its timeline from the mix (play, pause,
  scrub, mute); nothing is rendered and no model is called. It is served on
  localhost, or written as a folder of static files with `--export <dir>`
  for a host to serve or embed in a frame (the page takes play, pause and
  seek messages and posts its time). Works after `--stop-after storyboard`,
  `--speed draft` and `--refine`.
- Plan-only mode: `launchclip make --stop-after storyboard` stops once the
  video is planned and renders nothing. The project then holds what a
  browser player needs (the resolved story, the narration and its word
  timings, the captions, the mix with the music bed and sound effects, and
  every media file), and `PLAYER-MANIFEST.json` lists each file with its
  role, size and sha256. The checks that need no rendered pixels are in
  `MAKE.json` `plan.checks`, the time planning took in `plan.timings`. The
  run ends `awaiting-approval` (exit 3); the same command with `--approve
  storyboard`, or `launchclip finish <project>`, renders the planned story
  and reuses every finished step. `launchclip finish --plan-only` does the
  same for any project with a storyboard. See docs/guide/headless.md, "Plan
  first, render on demand".
- `launchclip make --speed draft`: a fast draft for a first look. The script
  is one streamed model call on a hard word budget (each sentence is a
  progress line as it arrives), the voice is a take per sentence started
  while the script is still being written, the storyboard is made by rule
  (a small cast carries the lines) with at most one fast direction call
  beside it, every shot is asked of the asset provider at once with a short
  deadline (a late clip's scene is drawn), and the run stops at the plan-only
  stop: no candidates, render or critic. Every check that needs no pixels still
  runs. `--refine` continues a draft project to the full-quality plan on the
  same script and voice. `MAKE.json` then has `draft` (what was draft-made) and
  `milestones` (seconds to the script, the voice and the plan). See docs/guide/headless.md and benchmarks/MAKE_FAST_DRAFT.md.
- The OpenAI client streams a call that passes `onDelta`, and the cost
  tracker counts a streamed call when its stream ends.
- A captions overlay takes `zones: [{start, end, rect, scale?}]`: for those
  seconds its lines sit in the rect instead of the band, at `scale` (0.7–1)
  of their size. Tooling writes them; a storyboard may too.
- Racing worlds and story props. Three new worlds, drawn at the cast's
  scale: `racetrack` (turf, the running rail, a grandstand in the distance,
  the winning post), `stable-yard` (stalls with half doors, hay, a water
  bucket) and `paddock` (a parade ring). New props a story can turn on:
  `bucket`, `hay-bale`, `saddle`, `rosette`, `finish-post`, `jump`, `sign`
  and `starting-gate`, which has two states. A `cast-scene` or `world`
  scene places props with `params.props` and cues a state change
  (`{id: "starting-gate", cues: [{at: "word:opens", state: "open"}]}`); the
  state lasts into later scenes. A story can cue it once for the whole
  video in `story.world.props`. `node scripts/racing-sheet.mjs` draws stills
  of each world with a foal and a mare.
- `launchclip make --animation` keeps a story to what the kit can draw. The
  writers' room and the designer are given the list of worlds, sets, props
  and character kinds; the script names what it shows (`SCRIPT.json`
  `shows`), and the script check fails one that turns on anything else
  (`undrawable`), which takes the one repair pass. The show bible records
  the story's props (`world.props`, `world.shows`) and they are pinned into
  `story.world`, so they are on screen in every shot; a change the script
  plays ("The gate opens.") is cued on the narration's words. The `bible`
  gate in `finish` fails a story that never shows a prop its bible says it
  turns on. `MAKE.json` `script.shows` says what the story shows and what
  only the narrator carries. `launchclip bible freeze --props <ids>` does
  the same for a bible you freeze yourself.

- `launchclip make --animation` reviews its own work before the delivery
  render. After the shots are planned it renders an animatic
  (`renders/animatic.mp4`, `ANIMATIC.json`) and a vision model reviews it
  for story, staging and acting. While the review does not say `ship`, the
  shots its findings name are retaken and only those shots render again
  (`qa/animatic-retakes.json`). The critic's repair rounds on the finished
  video are retakes too (`qa/retakes.json`). `--critic-repairs` is one
  budget for both. `--stop-after animatic` ends the run `awaiting-approval`
  so you can watch the animatic, and `--approve animatic` goes on from
  there; in a terminal make asks instead. The run ends `ready` on a `ship`
  verdict and `needs-repair` once the rounds are spent, with the animation
  path's exit codes (0, 1, 2, 3 `awaiting-approval`, 4 `ready-for-review`).
- Measurement for character stories. `npm run eval:formats -- --animation`
  scores six character-Short briefs from finished projects (contracts,
  story, design, direction, cadence, gates, critic, cost) without rendering,
  and `npm run eval:animation-parity` writes the make-against-skill table to
  `benchmarks/ANIMATION_PARITY.md`. The briefs have not been run on either
  path yet, so the table says so and holds no numbers. The `story-characters`
  profile gains four dialogue measures (speaker turns per minute, seconds
  per line, the share of speech on a listener's reaction, the longest
  stretch on one framing); their bands are hand-set and marked provisional.
  `scriptGate` (`src/script_gate.js`) fails a project whose `SCRIPT.json`
  has an unknown speaker, a character who never speaks or acts, a script
  over its length or a problem that lands late; `finish` does not call it
  yet. See `docs/ANIMATION_MEASUREMENT.md`.
- `launchclip make --animation` now makes the whole video. After the script
  and the voice it designs the cast and the world in one model call, from
  the rig's own options (the set paths `cast create` takes), freezes
  `BIBLE.json` with a reference sheet per character, and plans the shots
  with that cast pinned: a repair or `--replan` cannot change who is in the
  story. The cast is drawn `chibi` unless a style pack or the prompt names
  another style. `--stop-after bible` ends the run `awaiting-approval` so
  you can look at the sheets, and `--approve bible` goes on from there. In
  a terminal make asks instead. A frozen `BIBLE.json` already in the
  project is used as it is. The run used to stop after the voice with
  status `stopped`.
- Shot fields for character stories. A direction-map line may name the
  script line it plays (`"line": "l3"`, checked against `SCRIPT.json`). In a
  story told in beats, a character who speaks must be in a scene on screen
  for those words, unless the line says why the picture stays elsewhere.
  `launchclip story shots <project> [--json]` prints the shot list from
  `storyboard.json` and `DIRECTION.json`: each character scene with its
  frames, who is in it, the set and framing, key actions, pose changes and
  the lines said. `examples/story/dialogue-9x16` is a two-character dialogue
  with a script.

- `launchclip doctor --models` reports what your keys cover before you
  spend anything: whether you have a model that can write (script, cast,
  storyboard) and one that can see (the critic), and what to set if not. It
  reads the environment and a local Ollama's model list and makes no paid
  call. `--json` for scripts, `--model provider:model` to check another
  model, `--agent` for the skill path. `make` records the same report in
  `MAKE.json` as `model_access`.
- The critic now runs with an Anthropic key. The Anthropic client sends the
  contact sheets as images, so `make` with only `ANTHROPIC_API_KEY` writes
  `qa/critic.json` instead of leaving the critic pending. This adds one
  paid call per critic pass to those runs; `--no-critic` skips it.

- Custom modules render in HyperFrames. A `custom` scene may name a form
  per renderer, `"source": {"remotion": "remotion/Label.tsx", "hyperframes":
  "hyperframes/label.html"}`: the HyperFrames form is an HTML fragment with
  its styles and a script that adds tweens to the story's timeline, given the
  same `scene`, `params`, `brand`, `format` and `model` as the React
  component. A fragment that reads a clock or a random number, sets a timer,
  animates with CSS or loads anything remote is refused. One path, as before,
  is the Remotion form alone. See KIT_CONTRACTS.md, "Custom modules".

- A coverage test in the fast suite (`test/module_coverage.test.js`) fails
  when a module has no HyperFrames emitter, no Remotion component or no
  per-module parity fixture. `node scripts/parity-coverage.mjs` prints what
  is covered, and CONTRIBUTING.md says how to add a fixture.
- CI renders much more of the renderer parity corpus. Every pull request
  renders a rotating twelfth of the per-module fixtures (about 4 minutes),
  and a new "Parity corpus" workflow renders all of it at every sample time
  in twelve shards, nightly and on a pull request that changes the kit, a
  fixture or the harness. `node scripts/parity-shard.mjs` renders a shard or
  a rotation locally. Fixtures that fail on one platform are listed in
  `test/fixtures/parity-known-failures.json` as open bugs.
- Parity fixtures for the twelve modules that had none: `brand-lockup`,
  `photo-scene`, `split-screen`, `landscape-card`, `picture-in-picture`,
  `media-compare`, `media-stat`, `media-list`, `media-grid`, `drop-grid`,
  `live-counter` and `live-bars`, with drawn and generated test media.

- Every short gets the short-form checks. The hook and card rules used to
  run only when an app supplied a footage library, so a Short made from a
  prompt alone skipped them. They now run on every video of 90 s or less, and
  a new `hook` gate in finish checks how it opens: a claim or question
  readable on screen early (in a scene or in the captions), no logo-only open,
  an opening scene that arrives quickly, and a first spoken word on time. The
  limits are the cadence profile's own `first_visual_seconds` and
  `first_motion_seconds` bands, and the gate says where each number came from.
  The checks read the storyboard and the narration, so both renderers get the
  same verdict.
- A loudness miss is repaired. A master that lands more than 1.5 LU off
  −14 LUFS, or peaks over −1 dBTP, is run again from the raw render, aimed
  past the target by the miss, up to twice. It used to ship with a warning;
  now the `loudness` gate fails only if the repairs miss too.

- make understands the files you hand in. Every image and clip in `--assets`
  gets a short description: what it is (a pricing page, a dashboard, an
  onboarding flow, a product photo, a person on camera), the key words on
  screen, the story beats it suits, its orientation and, for a clip, the time
  ranges worth showing. A model that can take images describes each new file
  once (PAID, cached by the file's content so it is never sent twice); without
  one, make guesses from the file name, the kind of file, where a clip moves
  and the words Tesseract reads when installed. An app or agent that already
  knows what its files show writes the same fields (`shows`, `text`, `fits`,
  `feature`) in the notes sidecar and no model is called. The script writer
  and the director read the descriptions in the asset list.
  `--asset-descriptions auto|local|off`.
- A featured file is not left out. When you hand in three files or fewer, name
  a file in the prompt, ask to show what one file is, or set `feature: true`
  in its notes, a storyboard that never shows it is repaired; if it is still
  missing after the repairs, `MAKE.json` lists it under
  `assets.unused_featured` with a `featured:` warning.

- The skill path gathers evidence the same way the headless path does.
  `claims.json` (`--claims`) can now name each claim's primary source
  (`source_url`, `sources`, and `urls` for the file) and the source's own
  words that state it (`passage`). Research fetches, freezes and checks
  every named source, and a passage verifies a claim only when the page
  holds it word for word with the claim's numbers and dates. The file's
  shape is checked. The research skill reference now tells an agent with
  web tools to find primary sources itself, write `claims.json`, and run
  `launchclip research` and `launchclip research capture`.

- The photos and footage research finds can now be placed. Licence-clear
  stock and archive items (Wikimedia Commons, NASA, Internet Archive,
  Library of Congress, and Pexels or Pixabay with a key) are downloaded
  into `assets/research/` and listed in the planner's asset manifest with
  what each shows, the verified claim it was found for, and its licence and
  credit, for `media-window` and `photo-scene`. Research also looks for
  media on what each verified claim is about. The licence is checked again
  before download, and nothing unknown or incompatible is staged or
  offered.
- `publish.json` gains `credits` (licence and attribution for every
  research item the storyboard uses, also appended to the description) and
  `sources` (every recorded source page shown), and warns about research
  media placed without a cleared licence.
- Capture requests list the verified claims they back (`claims`).

- A missing evidence capture is loud. When a verified claim wanted its
  source page on screen and none was recorded (no Playwright or Chromium, a
  paywall, a bot check, a sign-in wall), `make` now lists each claim with
  the kind of failure and its fix in `MAKE.json` (`captures.status`,
  `captures.claims_without_capture`), warns once per kind, and holds the
  `research` gate at `pending`. `launchclip research` says whether this
  machine can record the requests it wrote, and `launchclip doctor` reports
  the recorder under `tools.evidence_capture` with the fix.
- `launchclip research capture [research] [--root .]` records every capture
  request, writes `research/capture-status.json` and attaches the evidence
  data, so a run by hand ends with the same files as `make`.

- Current news with no search key. `launchclip research` (and `make` when
  it researches) now finds stories through public sources that need no key:
  a named company's own RSS or Atom feed (and any `--feed <url>`), Hacker
  News, the GDELT article list and Wikipedia's current events. Each is only
  a lead: the page is fetched and checked as before, a story is kept only
  when a primary source states it, and no index is ever named in the
  script. `research/news.json` lists every story found, kept or dropped,
  with the reason. `--news none` turns these sources off.
- Publish dates and old news. Every claim records its source's publish
  date. A brief that asks for the latest ("today", "this week", "latest") or
  `--fresh-days <n>` sets a freshness window: older stories are dropped,
  and a claim whose source is older or undated is flagged for the script.
- Research reads `robots.txt` before it fetches a page or feed and skips
  what a site closes to it.

- `launchclip make` researches a news brief without being asked.
  `--research` now defaults to `auto`: research turns on when the brief is
  news or research shaped (news wording such as "this week" or "just
  announced", a dated event, a named release, a question of fact) and stays
  off for a product video, an evergreen topic, or a brief that brings its own
  script or recording. `on` and `off` still decide it yourself. The run
  prints the decision, and `MAKE.json` records it with the words that led to
  it under `research_decision`.

- `make` renders candidates for the opening and one risky transition before
  the draft, as the create-video skill does. It designs a second opening in
  a call that never sees the first, tries a different kind of move at the
  riskiest transition in the first 30 seconds, renders each candidate as
  three stills, and has a model that can see score them from the frames.
  The higher mean wins and goes into `storyboard.json`; the frames and
  scores are kept in `qa/rendered-candidates.json`, which `cinematic-check`
  reads. For short motion videos; long form and footage-led videos skip it
  for now, and `--candidates off` skips it everywhere.
- The headless critic runs with an Anthropic model. `make`'s Anthropic
  adapter now sends the contact sheets as image content blocks, so a run
  with only `ANTHROPIC_API_KEY` gets the critic and its repair rounds by
  default instead of ending `ready-for-review` with the critic pending.
  The adapter also streams a request that asks for more than 16,000 output
  tokens, which the SDK refuses to send unstreamed.
- `make` chooses a concept and a story before it writes the script, as the
  create-video skill does: five concepts, a judge that sees only the brief
  and the concepts, then the winner written as a story and tightened by an
  editor. `CONCEPTS.json` and `STORY.json` are written beside the script,
  the script is written on the story, the storyboard planner is given the
  concept's visual world, and a long video's outline is derived from the
  story. It adds four model calls before the script. `--concepts off` skips
  it, and a concept stage that fails is a warning, not a failed video.
- A make-vs-skill parity harness: `npm run eval:make-parity -- <make-project>
  <skill-project> --kind news` scores two finished projects made from one
  brief (distinct modules a minute, the typography share, cuts and visual
  events a minute against the cadence profile, held and repeated cards, the
  critic's verdict, and hedging, meta-narration and repeated facts in the
  script) and says whether `make` is within 15% of the skill. It reads the
  storyboard, the narration and `qa/critic.json`, so it runs offline; with no
  arguments it runs on a fixture pair. See `docs/MAKE_SKILL_PARITY.md`.
- `set-prop` (catalogue D) puts one story object in the world a cast stands
  in: a drawn prop from the world kit, or a project image or video from
  `assets/`. It stands on the floor, against the back wall, on the counter or
  on the wall, at a share of the frame width and a size in metres that
  matches the cast. Its track sets whether it is behind or in front of the
  characters. It moves with the world camera (and rides its plate in world
  mode), and it can cut, fade, pop, slide or drop in. Both renderers draw it,
  with parity fixtures.
- The world kit draws a `fridge`, `washing-machine`, `bookshelf`,
  `microwave` and `toaster`.

- Sound effects that fit the moment. `--sfx generated` (`make`'s default
  when `ELEVENLABS_API_KEY` is set; `finish` and keyless runs stay on `kit`)
  gives the accent cues a sound described from the event, the words on
  screen and the narration around it ("a small handful of metal coins
  dropping onto a wooden table", "single heavy rubber stamp pressed hard onto
  a sheet of paper"), generated once with ElevenLabs sound effects (PAID,
  about $0.01 a sound) and reused from the cache and the project's
  `.launchclip/sfx-events-lock.json` after that. Rules name most sounds; a
  `describeSounds` adapter (a model) may name the rest. At most one per 6 s
  (2 to 12 a video) and only accents, never transitions, risers or typing.
  Each lands its peak on the event, is loudness-matched to the kit cue it
  replaces and sits about 3 dB lower inside a spoken word. A cue with no
  description, or whose generation fails, keeps its kit sound. `--sfx kit`
  and `--sfx off` keep the kit or silence the effects. The SFX manifest
  records each sound's prompt and the generated cost; `MAKE.json` costs list
  them under `sfx`.
- `make --layout stacked` lays a 9:16 talking head out as one stacked video:
  the presenter stays on screen in the lower 45% of the frame, under a
  graphics panel that the planner fills with a visual per sentence. The
  planner writes only the moments that leave it: close-ups (a `full` section,
  now framed on the head with its `zoom`, 1.5–4 s) on personal lines, and
  inserts (at most 5 s) for a visual that needs the frame. Tooling builds the
  stacked sections between them, cuts in and out, and puts the captions on
  the seam one word at a time (the new `seam` caption position and
  `seam-word` preset). A stacked section takes a `share` (0.35–0.6) of the
  height. Checks hold close-ups and inserts to their limits, warn when 20 s
  pass without a close-up, and warn when the face falls outside the
  presenter's window. `--layout` is an enum (`full`, `stacked`, `overlay`).
- `make --layout overlay` keeps a talking head as one continuous full-frame
  take: inserts become overlays, and every overlay without a rect is placed
  in the free space around the presenter (the headroom above them, in front
  of their hands, beside their body), measured from their head. The planner
  is asked for one structure that builds over the video (behind the presenter
  with `layer: "behind"`), a title in the headroom and small props for each
  idea. Captions sit at chest height, one word at a time (the new `chest`
  caption position). Checks refuse inserts and layout sections and warn when
  a prop covers the face.
- Short-form scripts are paced and built like explainer reels that travel.
  A narration pace (`--pace calm|standard|fast`) sets the word budget, the
  clock's ceiling and the ElevenLabs voice speed. Short-form defaults to
  fast (about 215 words a minute, ceiling 4.2 words a second, voice speed
  1.2); story and data explainers to calm (about 135); the rest to standard.
  Short-form's default skeleton is now `stakes-list`: a stakes hook, an open
  loop, a numbered list where each item lands a specific, a pattern
  interrupt, the payoff and a call to action that follows from the last
  idea. New short-video rules ask for specifics over hedging, an open loop
  with a mid-way re-hook, and a call to action built into the story.
- `--cta-keyword WORD` with `--cta-offer "..."` ends the script on "Comment
  WORD and I'll send you ...", and `--episode "Job 1" --choices A,B,C` makes
  one episode of a series ending on a viewer choice. A short video's script
  pass also writes the post caption (the hook, the list one item a line, the
  call to action, "Save this"), which publish.json uses as its description
  with the line breaks kept.
- Script checks: `hedging` (two or more hedges in a short video; one is a
  `hedge` warning), `cta-keyword` and `cta-choice` (errors that feed the
  repair pass), and the `open-loop` and `rehook-missing` warnings. The clock
  and the rate band follow the pace; "Comment WORD" counts as a comment call
  to action.
- Illustrated character stories. `sprite-scene` stages one to three
  illustrated characters in a painted plate: each is a generated sprite cast
  (a picture per pose, plus mouth-open and eyes-closed versions), so poses
  swap on cues, mouths lip-sync their own dialogue lines by swapping
  sprites, characters blink and breathe, and they move with parallax as the
  plate pushes or pans. Props slide in, and a name card (NAME and ROLE) can
  introduce a character. `launchclip cast sprites <project>` draws the cast
  from `cast.sprites.json` with an image model and cuts it out (an anchor
  picture, then edits of it, so the character stays the same person).
  Story-cast entries with `art` are illustrated characters, and a
  character's own non-Kokoro voice id is now used under ElevenLabs, so every
  character in a dialogue speaks in its own voice.
- A satisfying-motion kit: things that pile up as they are said, numbers
  that never stop climbing, and objects with weight.
  - `drop-grid`: 1–40 cards, coins or tiles drop into a grid one by one,
    each on its own word (`params.times`), with a gravity fall, a squash on
    contact, an overshoot settle, a contact shadow and a puff of dust over
    faint empty slots. An optional counter climbs with every landing, and
    confetti bursts when the grid fills.
  - `live-counter`: a big figure that ticks up for the whole scene (steady,
    accelerating or easing) on a plain, panel or ticket face. Milestones
    stamp the figure and burst as the count passes them, and a delta chip
    ("+2,312 today") stamps in under it.
  - `live-bars`: raised bars whose values tick up live, each number riding
    the end of its bar.
  - The brand frame's running counter, `frame.counter` (`label`, `format`
    {prefix, suffix, pad, decimals, separator}, `steps` [{scene | start,
    value | text}]): "DAY 03", "STEP 2/4" or "LIABILITY $53,000" in a top
    corner, rolling up through in-between values and pulsing as each step
    lands, without re-entering between scenes. `frame.progress.style:
    "scrubber"` puts a knob on the progress line that travels with it.
  - Caption presets `tag-chips` (the sentence builds word by word; key
    phrases land in solid chips, ink on a light brand and paper on a dark
    one) and `serif-accent` (one key word per line turns serif italic in the
    brand colour).
  - The physics are shared in `kit/core/tactile.mjs` (drops, contact
    shadows, a stamp press, pulses and seeded particle bursts), so both
    renderers and every seek draw the same frame. Every landing, tick, stamp
    and burst is a model event with a kit cue and an `sfx` name (`land`,
    `tick`, `stamp`, `burst`); `frameCues()` lists the counter's landings.
  - The planner gets a "Satisfying motion" rule group and phrase rows for
    each module and the frame counter.
- `make` repairs what its critic finds instead of only reporting it.
  `--critic-repairs <n>` (default 1, 0 to 3; 0 turns it off) gives the
  critic's findings back to the planner as known problems. A repair verdict
  fixes the scenes the findings point at, and only those scenes render again
  when the timeline holds. A replan verdict, or a blocking or major narrative
  finding on the opening scene, plans again with the findings in the brief.
  The critic then reviews the new cut. A round that fails, changes nothing,
  or doesn't lower the blocking and major findings is undone (the storyboard,
  render and reports go back to the earlier cut), and the rounds stop. Each
  round is recorded in `MAKE.json` `critic_repairs`.
- Seven media layouts that show your footage inside the motion design, so a
  photo or clip is not always a full-frame cut or a small polaroid:
  `split-screen` (footage on the top or bottom half, the line's title, stat
  or list on the other), `landscape-card` (a 16:9 clip in a rounded window
  with a title and a caption or chip), `picture-in-picture` (a clip card in a
  corner of a panel), `media-compare` (two options, each in its own footage),
  `media-stat` (a figure that counts up beside or over footage), `media-list`
  (rows with thumbnails) and `media-grid` (2–4 tiles revealed one by one).
  Each works at 9:16, 16:9 and 1:1, enters in the style's motion grammar,
  shows its footage from the first frame and keeps text clear of the
  captions and the logo. The planner offers them for footage lines, a scene
  may ask the asset provider for several shots (one per slot), and the
  insert-variety pass rotates their variants and may turn a repeated polaroid
  into a split-screen. See
  [KIT_CONTRACTS.md](docs/KIT_CONTRACTS.md#media-layouts-catalogue-d-kitcorecatalog-d-media-layoutsmjs).
- Two caption presets: `kinetic-hierarchy` (the line builds up word by word;
  small connecting words, one large hero word glowing in the active colour,
  no box) and `soft-card` (the line on a rounded card in the brand primary).
  Caption options `weight`, `letter_spacing`, `case: "lower"` and
  `plate_style` (`box` or `scrim`, so a box-less preset that needs help to
  read over footage gets a soft scrim rather than a box).
- A `clip` module: one full-frame shot of your footage cut to the narration,
  cropped to the frame about a focus point, played from a source window, with
  a gentle Ken Burns move on stills, an entrance in the style's motion grammar
  and up to three callouts above the captions. Clip-led planning lets a
  narrated video be carried mostly by your footage: with `--assets` footage
  (or an asset provider) and a low density dial (`launchclip make --density
  0.2`, or the style's `dials.density`), the planner cuts clips to the
  narration and keeps motion graphics for numbers and steps; high density
  keeps today's motion-graphics plan. See
  [KIT_CONTRACTS.md](docs/KIT_CONTRACTS.md#clip-catalogue-d-kitcorecatalog-d-clipmjs).
- Direction constraints: an app can give `make`, `story plan` and `story
  validate` hard rules in `constraints.json` (in `--assets`, or
  `--constraints <file>`): picture-hidden ranges that full-frame inserts must
  cover, media that must appear and media that never may. The planner tells
  the model, makes every direction line over a hidden range an insert line,
  and fixes what the model leaves broken itself (the best-matching clip over
  the range, a must-use file on the line it fits). never_use files are left
  out of the inventory and refused from the asset provider. `story validate`
  and finish's `constraints` gate fail on a broken rule. See
  [docs/KIT_CONTRACTS.md](docs/KIT_CONTRACTS.md#direction-constraints-srcconstraintsjs).
- Footage inventory notes: a `<file>.json` sidecar or one `inventory.json`
  describes supplied media (description, subjects, tags, usable windows,
  quality, orientation, people and faces, role). The planner reads them in
  the asset manifest, clips are ranked by quality and matched to the line,
  and video scenes start inside a usable window.
- The storyboard engine is its own npm package, `@launchclip/core`: the
  `launchclip.story.v1` contract, the module registry with a JSON Schema per
  module, story migrations, story patches (RFC 6902), captions, transitions,
  the camera, the layout check, cadence and profiles. It is pure ESM with no
  dependencies and no Node built-ins, runs in browsers and Node, ships
  TypeScript declarations, and is versioned in lockstep with the CLI. Editors
  can now embed the engine at an exact version instead of copying it.
  `diffSegments`, which says which render segments a chat edit invalidates,
  runs there too, with the same hashes `finish` caches segments under. See
  [kit/core/README.md](kit/core/README.md).
- The Remotion kit is its own npm package too, `@launchclip/remotion`:
  `StoryComposition`, every module component and registry, captions, the
  brand frame and the bundled fonts, for apps that render stories in their
  own Remotion bundle or `@remotion/player`. It renders from its props alone,
  takes the app's media through an asset resolver, lets the app supply font
  URLs, and is versioned in lockstep with the CLI. See
  [kit/remotion/README.md](kit/remotion/README.md).
- The Node engine is its own npm package, `@launchclip/engine`: the planner,
  finish (voice, music, SFX, mix, master), the gates and critic, the segment
  renderer, NLE export and the footage-led lane, for apps that embed
  LaunchClip. Every model and provider call goes through adapters the app
  can replace (an LLM with vision, TTS, music, transcription, matting, media),
  state stays in the folders the app passes, and an asset-provider hook lets
  the planner ask the app for "a shot that shows X" from its media library or
  a generated asset. See [packages/engine/README.md](packages/engine/README.md).
- `launchclip make --asset-provider-cmd "<command>"` lets the planner ask
  your own command for shots: one JSON request per line on its stdin, one
  answer per line on its stdout, from your media library or generated. Shots
  land in the project's `assets/shots/`, and what they cost shows up in
  `make --json` under `costs`.
- `launchclip make --min-shots <n>`, with an asset provider, makes the
  planner cut to real footage from your library as often as it keeps the
  video moving, with at least `n` shots, instead of drawing everything as
  motion graphics. A plan may ask for about one shot per 3 seconds (6 to 24). Too few is a repair note, never a
  failure: when the repairs run out make keeps the best storyboard and warns.
  `make --json` reports `shot_counts: {min, requested, answered}`.
- `launchclip make --base-edited` takes a talking-head or screen recording
  you have already edited (bad takes, pauses) as the final base: make skips
  its own recording edit and dresses your cut as is. Add
  `--base-transcript <word-timed.json>` to use your transcript instead of a
  fresh Whisper pass.

- Style packs and storyboards take a `medium`: `oil`, `watercolour`,
  `pastel`, `ink` or `gouache` paints every frame so it looks hand-animated,
  with wobbly edges, brush strokes or washes, paper grain and lines that boil
  on threes. Captions and the brand frame stay crisp above it, both renderers
  draw it, and `none` (the default) changes nothing. Describe it in plain
  words ("soft watercolour, dreamy") and a generated style picks it up. See
  [Make it look like you](docs/guide/styles.md#paint-every-frame).
- The script decides what kind of video it is. `launchclip make` now plans
  the script first, picking a format (`short-form`, `long-form`, `explainer`,
  `data-explainer`, `story`, `promo`), a goal (`reach` or `convert`) and the
  viewer's awareness, then writes against that format's beats and word budget
  (never more than 2.75 words a second). Choose them with `--format`, `--goal`
  and `--awareness`, or let the prompt decide. `SCRIPT.json` records the plan,
  the beats and three title options, and the storyboard follows the beats.
  The agent skills plan the same way (`references/script-formats.md`). See
  [Script formats](docs/guide/prompts.md#script-formats-goal-and-awareness).

- `launchclip script check <file>` lints a voiceover script before anything
  renders. It reports errors for a script that cannot fit its duration,
  numbers, quotes, ratings or deadlines that are not in the `--brief`, a
  greeting or overlong opener, no call to action or more than one, and
  sentences over 25 words. It warns about reading grade, sentence length,
  hype, number density, an unanswered hook and the narration rate. `make`
  runs the same checks on the script it writes and asks the model for one
  rewrite when they fail. The report is stored in `SCRIPT.json`. See
  [Check a script](docs/guide/headless.md#check-a-script).

- `launchclip fx <video> <module>` puts one effect on a clip: it cuts you out
  for that stretch when the effect needs it, renders the whole clip, and
  leaves an ordinary project you can keep editing. A new guide, [Effects
  around you on camera](docs/guide/effects.md), covers every effect and how
  LaunchClip picks them.
- `launchclip story plan --base` probes the presenter first, as `make` and
  the skills do, so the prompt offers subject effects only when the cut-out
  works (`--no-subject` skips it). A test now plans the footage fixture
  through the CLI and the skill's documented steps and checks they offer the
  same effects and land on the same choices.
- A designed cover: `cover: {text, number?, kicker?, frame?}` in the
  storyboard opens a Short on a 1.5 s title card that reads on its own in a
  profile grid, and `finish` renders the card to `video/cover.png` as the
  thumbnail with either renderer. The planner sets it for Shorts. Without
  `cover`, nothing changes.
- `publish.json` after every finished video, and `launchclip
  publish-manifest <project>`: titles, description, hashtags, the CTA, the
  cover and captions, whether the video fits each platform (YouTube Shorts,
  TikTok, Reels, YouTube, LinkedIn, X; App Store and Product Hunt on request),
  and per-platform UTM links with `--link` and `--utm`.
- `brand.colors.focus` gives the focus ring its own colour, in a story or a
  style pack, so a style can keep its accent for something else. It is used
  when it reads at 3:1 on the background; otherwise the ring keeps the
  accent, as before.
- `launchclip cutdown` cuts voiceover-motion videos too. It splices the
  Short's narration from the long form's voice, moves the shots, beats,
  states and captions onto the Short's clock, lets each module lay itself out
  again at 9:16 (dropping a source line or title that no longer fits before
  dropping a shot), and opens on an image rather than a title card, so the
  structure gate's first-frame check passes. `--lines 23-28` or
  `--lines 64,71-74,78` (direction-map lines) and `--range 120-150` (seconds)
  pick the narration by hand, several stretches at once.

### Changed

- `picture-in-picture` is drawn as a `split-screen` on a 9:16 or square
  frame (footage across the top for a top corner, the bottom for a bottom
  one). A corner card there shrank the footage to a thumbnail and left the
  panel beside it empty. The planner is told it is for 16:9; on 16:9 nothing
  changes, and a stored portrait plan that names it still builds.
- HyperFrames moves from 0.7.58 to 0.7.111, which clears its `adm-zip` and
  `@hono/node-server` advisories. That release copies a mono sound to both
  sides at full level, 3 dB above what Remotion renders, so the HyperFrames
  compiler now declares a mono mix, voice or base recording at 0.7071 of its
  volume and the two renders sit at the same loudness again.
  Known with this release: HyperFrames' audio is less exact than before in
  its first 21 ms and, on FFmpeg 8.0.1, for about 50 ms in one test story;
  and the older HyperFrames lane (`src/hyperframes_assembler.js`) plays a
  mono sound 3 dB louder. Remotion renders are not affected.
- `onnxruntime-node` moves to 1.31.1 (from 1.27.0), with compatible updates
  to the packages under the other dependencies. `npm audit --omit=dev` goes
  from fourteen findings to three, all one advisory: `sharp`, through
  `kokoro-js`, with no fix upstream.
- Remotion is pinned at 4.0.543 (from 4.0.536), for every `remotion` and
  `@remotion/*` package, and the kit and engine peer ranges follow it. The
  release fixes renders that hung after a browser crash or a failed
  download, and moves to Chrome 158.
- The create-video skills run `launchclip finish <project> --plan-only`
  before a hand-run render, so the direction and motion checks also apply to
  a project that never goes through `launchclip finish`.
- **Breaking for stored plans and exported schemas:** the backdrop plates
  that depicted a subject are removed: `strands` (a DNA helix), `hex-shell`
  (a globe of hex cells) and `starfield` (deep space). A picture behind a
  video changes what the video seems to be about. `PLATE_KINDS` and
  `STORY_PLATE_KINDS` no longer list them, so a host that exports those
  enums stops offering them on its next pin. A storyboard, cycle list or
  style pack that still names one validates and builds: `strands` draws as
  `silk`, `hex-shell` as `smoke`, `starfield` as `bokeh`
  (`RETIRED_PLATE_KINDS`), and `validateStory` warns at each place.
- `bokeh` spreads its points evenly instead of along a diagonal lane.
- `launchclip make` no longer picks plates by the brief's topic:
  `PLATE_MOTIFS`, `MOTIF_PLATE_KINDS` and `plateMotif` are gone,
  `fallbackPlates(story)` takes no text, and every brief rotates the same
  eight neutral, brand-lit plates. `plate.cycle: true` walks `silk`, `veil`,
  `smoke`, `bokeh`. The beat director, the seeded looks and the
  `glass-explainer` pack draw from the neutral kinds, so a given style seed
  now gives different plates.
- A visual explainer fills the frame. The picture now runs edge to edge and
  to the bottom, where every scene had stopped above the captions and left
  the lower 40% of a 9:16 frame empty. Captions sit on top of the picture,
  one or two words at a time, and the director may hide them in a scene
  whose own type carries the words (never the opening, at most half the
  scenes). The camera punches in on the director's hits as well as pushing
  through each scene, labels are larger, and headings keep a clear band.
- A visual explainer's planning wastes less: props code that cannot be used
  is corrected on its own instead of the whole plan being directed again,
  and a scene call the provider refused (a rate limit, an account's
  in-flight ceiling) is sent again once the other scenes are drawn instead
  of becoming a heading card.
- An exported preview is light enough to stream. `launchclip preview
  --export` now writes each clip as a small H.264 proxy (fitted in 960 pixels
  a side, a keyframe every half second) and a WAV soundtrack as AAC; a real
  plan with eight stock clips was 34 MB of media a host had to stream before
  it played smoothly. `--media original` keeps the files as they are, as a
  preview served on this machine does. The player also waits for a clip that
  has not buffered, where it ran on and then jumped the clip forward, and
  reports ready once the sound and the first clips can play.
- The storyboard planner corrects a plan's mechanical slips itself, before
  the checks and without a model call, and reports each one as a
  `normalise:` warning in `.launchclip/storyboard-plan.json`: a character
  alone in a cast scene with a side position stands in the centre; scenes
  overlapping on a track are trimmed to meet; a cue time just outside its
  scene moves to the scene's edge; a target naming a character who is not in
  the shot becomes the side they stand on (or they join a wide shot with
  room); a cut that leaves a speaker off screen for a small part of their
  line moves so their shot covers it; a direction line naming a scene that
  is not on its words names the one character scene that is. A speaker
  absent for most of a line, a cue far outside its scene and scenes that
  cannot both keep their minimum length still fail.
- A storyboard repair pass redoes only the scenes its findings reach (named
  in a finding, on a line a finding names, or on screen at a time a finding
  gives); every other scene keeps the params it had, so a pass no longer
  fixes one finding and breaks a shot that passed. Findings about the plan as
  a whole (cadence, the hook, the card mix) leave the whole storyboard open.
  A failed attempt's plan is saved with its errors (`attempts[].candidate`).
- `make --animation` delivers a character story as a Short: with no
  `--aspect` it is 9:16 (it was 16:9). Pass `--aspect 16:9` or `1:1`, or
  name the shape in the brief ("a landscape cartoon", "16:9", "widescreen").
  Every other video keeps 16:9.
- A character story (a story made with a show bible) no longer takes its
  style's caption preset, which could lay a full-width band over the
  characters. Its captions are white outlined lines in sentence case, up to
  four words a line, placed where no character reaches; a style sets its
  own with `captions.lanes.characters`. The style gate fails a band or a
  plate over the cast.
- Every cast scene of a character story moves the camera for as long as it
  is up (a slow push-in on a speaker, a gentle drift on a wide shot, a
  punch-in on a reaction), in both renderers. A scene's own `zooms` replace
  it and `"camera": {"moves": false}` turns it off.
- The style gate measures what a style governs in a character story: the
  colours the storyboard sets itself (captions, brand frame, cards) against
  the brand colours, in place of the render's colour clusters, which are the
  show bible's world and cast. The motion grammar's shot range is not
  reported there. Other stories are checked as before.
- A character story's captions keep a phrase's last word with its phrase: a
  line cut for size one word short of a full stop or a comma hands words to
  that word ("The foal watched the" / "starting gate." where it was "The
  foal watched the starting" / "gate."). Other videos' captions are chunked
  as before.
- A `wide` shot on the `standing` set moves a character in from the side of
  the safe zone when its reach passes it. In 9:16 the right-hand place of a
  two-shot reached under the platform's buttons, so a wide two-shot failed
  the cast check whatever the planner wrote. Such a scene failed the cast
  gate before, so no video that rendered changes.
- In a character story the captions count as content for the density gate
  in the third of the frame they sit in.
- Reference sheets, cast sheets and demo recordings also find the headless
  shell a renderer already installed (Remotion's, then HyperFrames'), after
  `LAUNCHCLIP_CHROMIUM`, Playwright's Chromium and a system Chrome. When no
  browser is found the error lists every place it looked.
- A one-prompt explainer from `launchclip make` is carried by characters.
  With no media in `--assets`, an explainer or short-form script and make's
  seeded style, the direction map casts one to three characters for the idea
  (the subject as an object with a face, its parts as mascots), the
  storyboard is built from `character-cameo` and `cast-scene` shots with
  diagrams and cards as support, and the plan is checked for a character on
  screen for at least half the runtime and in the opening. The seeded style
  takes a playful tone when the prompt names none. `MAKE.json` `explainer`
  records the cast. A style you choose, supplied footage, `--animation`,
  promos and long form are unchanged.
- The planner catches three finish-gate failures before the render: a card
  with more words than its time on screen allows (`reading:`), an opening
  that draws itself from an empty plate (`opening:`), and a video of only
  line diagrams, step rows and text cards (`variety:`; the `variety` gate
  fails it too, as `abstract-only`).
- `make`'s concept and story stage succeeds on a bare prompt: the story may
  cite general knowledge of the subject (never a figure, a date, a name or a
  quote), the writer is told the structure the check holds it to, and the
  stage stops at a 300 s budget instead of running on.
- `make`'s script fits its word ceiling and ends on a call to action: an
  overshoot is cut by whole sentences, and a narration with no call to
  action ends on the writer's own, or a plain one ("Save this for later.").
- `make` runs independent work at the same time: the descriptions of the
  files in `--assets`, the planner's opening while the second opening is
  designed, the two candidates of a comparison, and a show bible's reference
  sheets. The files a run writes and its progress lines are unchanged.
  `--model-concurrency <n>` (default 4, or `LAUNCHCLIP_MODEL_CONCURRENCY`)
  limits how many model calls are in flight; `1` sends one at a time. A
  rate-limit answer is waited out instead of failing the stage, and
  `MAKE.json` `model_calls` says where calls overlapped.
- An OpenAI model's answer is picked up sooner. A background response was
  polled every 5 s, so each finished answer waited 2.5 s on average to be
  seen; it is now polled after 1 s, 1 s, then every 2 s, and every 5 s once a
  call has run two minutes. That is about 1.5 s less per call, or about 18 s
  over the dozen calls of a `make` run, with the same answers.
- The spending limit (`--max-cost-usd`) holds when calls overlap: a paid call
  starts beside others only when the most they can all cost fits under the
  limit, and otherwise waits its turn.
- `make` treats `--duration` as a ceiling. It still trims a script or a
  chapter that runs more than 15% over, but it no longer asks the model to
  add words to one that runs short: the video is shorter instead. In a long
  video the outline is no longer stretched to the duration, and the seconds
  a short chapter did not use go to the later chapters with the most facts.
  `MAKE.json` notes it when a video runs well under its target.
- `launchclip make` exits 2 when the video rendered but a gate still fails
  (`MAKE.json` `status: "needs-repair"`), so a caller can tell it from a
  finished video (0) and a failed run (1). It used to exit 0.
  `--allow-needs-repair` keeps the old exit code.
- `make` gives the critic up to three repair rounds by default
  (`--critic-repairs`, was one). A round that is no better is still undone and
  stops the rounds.
- `launchclip finish` stops at the render stage, before anything renders,
  when a custom module has no form for the chosen renderer (or its
  HyperFrames fragment is missing or refused), and names the scene, the
  module and the renderer. It used to render the whole video with a "Missing
  module" card in it and fail the placeholder gate afterwards.

### Fixed

- A fast draft (`--speed draft`) keeps its direction call's plan when the
  look's captions stack a word a line. The cards would hide those captions,
  and the directed plan was dropped for it; it now takes one-line captions,
  as the rule-made plan already did. About one generated look in fifteen was
  affected.
- Two renders started in sibling project folders at the same moment no
  longer fail with `ENOENT` on the shared `.launchclip-tmp` folder.
- `springValue` with `overshootClamping` and `from` above `to` no longer
  returns its end value from the first frame. It matches Remotion's
  `spring()` again.
- The preview player no longer jerks a clip whose file ends before its scene
  does. The player asked the ended clip to play again, which started it
  over, then pulled it back to its end, on every frame. The clip now holds
  its last frame.
- While the preview waits for a clip to buffer, every clip on screen waits
  with it. A clip left running was ahead of the clock when it resumed and
  jumped back.
- A clip that is still to come waits at its first frame, so a cut to a clip
  that starts part-way into its file no longer begins with a seek.
- A fast draft (`--speed draft`) no longer fails when its seeded look has
  stacked captions (`kinetic-stack`). Those stand too tall to clear a
  character card, so tooling hid them and the captions gate failed the plan,
  on about one seed in ten. The draft now takes one-line captions
  (`word-highlight`), keeps the rest of the look and says so in a warning.
- Two plans that failed on arithmetic a model could not fix now pass.
  A zoom with under 1.2 s to hold after its move (squeezed against the
  shot's end, the next zoom or its own `until`) is taken out by the plan's
  tooling and the shot plays unzoomed; a storyboard failed five attempts on
  two such zooms. And `finish` settles a caption-band clash a step further
  each pass (the card moves, then the captions move, then they hide): it
  had moved the same card on every pass, cleared nothing, and failed the
  plan on a 0.6 s overlap when its passes ran out.

- The concept and story stage runs on Google's models. Their hosts answer
  400 "Request contains an invalid argument" to a response schema with array
  bounds (`minItems`, `maxItems`), which the router passes on as "Provider
  returned error". The stage failed in a second and the script was quietly
  written in one pass. The client now sends the request again without the
  bounds and keeps them off for that model; the stage still checks the
  answer against its own contract.

- `equation-lockup` sets an equation that is too long for one line on two,
  broken before the equals sign, or before the operator that leaves the two
  lines nearest in width. A planned video whose formula ran long failed its
  storyboard checks after every repair; in one run that left a draft that
  could not be refined. An equation that fits a line is set as before.

- The preview player runs inside a sandboxed frame. `index.html` held the
  video in a nested frame and read into it, which a host that embeds the
  preview as untrusted content (a sandbox with no origin of its own, a
  frame-ancestors policy) forbids: the player never started. It is now one
  document, the composition's own markup scaled to fit with the controls
  beside it, and is driven by postMessage alone. `composition.html` is still
  written.

- Model calls sent together through OpenRouter are answered together. Node's
  fetch sends later requests down the connection an earlier one opened, and
  OpenRouter answers the requests on one connection in turn, so from the
  second call of a run onwards work the model gate had in flight at once (a
  visual explainer's scenes, the long-form chunks, the asset descriptions)
  came back one call at a time: ten scenes took 260 s where the slowest took
  45 s. The CLI now gives each such call its own connection
  (`src/own_connection_fetch.js`); six calls that took 122 s take 20 s. A
  host that passes its own `fetch` keeps it.

- A hosted model that thinks by default no longer fails a stage by spending
  its whole output limit on reasoning: the call is made again with a small
  reasoning budget, which the run then keeps for that model.
- Storyboard: two slips that each cost a whole repair call are now tooling's
  to fix. A character scene a little under its module's shortest length is
  lengthened like any other scene (the cast check reports it under its own
  prefix, which the fit did not read), and a call to action that names an
  icon without a handle loses the icon. On real runs each repair resent the
  full storyboard prompt and took over a minute.
- Captions stay on screen when a style puts them in the middle of the frame
  (or at the top, low, or at a large size). Tooling used to hide them under
  every card that sat in their band, so a delivered video could have none
  for most of its narration. Hiding is now the last resort, scene by scene:
  the scene's own text or card moves out of the band (a card is moved or
  re-fitted above or below it; a clip's label takes its other slot); content
  that cannot move keeps its place and the captions move for that scene to
  the nearest free band, at their size; with no band tall enough they shrink,
  to 70% at least; only then are they hidden, and the warning says why
  (`layout: tooling cleared the caption band: …`, `layout: tooling placed
  captions …`, `layout: tooling hid captions …`). The planner, make's
  storyboard stage and finish all settle this way, and both renderers draw
  the moved captions from the same plan.
- A video whose captions are on but hidden under cards for more than 15% of
  its narration now fails: the storyboard check reports `captions: …` with
  the scenes (so a repair can fix it), and finish has a `captions` gate.
- The planner is told to plan scene text clear of the band the captions take.
- A transition between two full-frame footage scenes no longer drops the
  picture. On the world camera a `push` into a `clip` showed the new clip
  whole and inset for the first 40 % of the move, removed it, showed the
  empty background for a frame or two, then faded it up at full frame (both
  renderers); a `pull`, `fade`, `iris` and `glow-wipe` showed the background
  in the same way. A clip now counts as a full-frame picture, like a photo
  plate: it arrives over the outgoing scene, which stays whole under it, an
  incoming fade that starts late is hidden until it starts, and a push grows
  the new picture out of the old one on the camera's ease. Crossfades into a
  picture (morph, light-sweep, push-blur) no longer dip to the background.
  Between two footage scenes `card-to-card`, `rack-focus` and `morph` play as
  a fade, `story validate` warns, and the planner is told not to pick them.
  `kit/core/transition-frames.mjs` checks every transition type for a frame
  the two scenes do not cover, a scene that sits still mid-move, and a pop.
- `make` no longer fails the storyboard stage when a style puts the captions
  in the middle of the frame (or at the top, or low, or at a large size). A
  plan kept on a cadence near miss was never laid out, so every card in the
  caption band surfaced only when make checked the storyboard again, as "the
  storyboard failed its checks after make filled in audio". The layout check
  now runs whenever every module resolves and measures the band the captions
  really take; the planner is told where that band is; and the storyboard
  stage settles a card in the band, as the planner and finish do.
- A rerun or `--replan` no longer treats clips the asset provider wrote into
  `--assets` as handed-in media. They are recognised by content
  (`.launchclip/provided-files.json`), described from the provider's answer
  with no model call, and left out of routing (`routing.provided`), so the
  concept, the story, the script and the voice are reused.
- The ghosting gate counted a diagram's wiring (`from`, `to`, `point`,
  `weight`, `style` values) as words to read: a 10-word `line-diagram` failed
  as 33 words. Only copy is counted now.
- The script check did not know "Save this …" as a call to action, though
  the short-video rules ask the writer for it, and reported `cta-missing`.
- A take that ran short of its target was reported as words that "cannot be
  read" in the seconds the voice had just read them in (`fits-clock`).
- A `character-cameo` drew a wide character (a blob, a cup) or a wide
  gesture (a cheer) past the safe zone, failing the cast gate; it is moved
  and, where needed, drawn smaller to fit its area.
- Character stories: a cue anchored to a word (`at: "word:<text>"`) now means
  the word as it is said during the cue's scene, not the first time the
  narration says it, and a word that starts just outside the scene plays at
  the scene's edge. Cue times no longer come out negative, which had every
  critic retake undone. A retake the validator turns down is sent back once
  with the validator's messages and the plan's own checks, and
  `qa/retakes.json` records each attempt (`attempts`, `rejected`).
- A character moves its mouth on its own words in every scene it is in,
  whether or not the scene sets `says` (`says: []` keeps it shut), including
  a line a cut falls inside.
- A `walk-to` in a shot too short for the whole walk goes as far toward its
  target as the shot allows instead of failing the plan, and a plan for a
  character story is held to the acting and lip-sync gates before it renders:
  a line's action nobody on screen performs says whether the character needs
  a cue or a place in the shot.
- A character story's plan no longer fails outright when the planner leaves
  out the cue for an action its direction map names: when the character is
  already in the shot, tooling adds the cue on the line's words (a retake
  gets the same). A character turned to its target counts as looking at it,
  and a cameo's own card no longer counts as hiding a far look.
- A critic retake is told the actions its shots must keep and the targets a
  cue can take, gets two corrective passes in `make`, and when those run out
  keeps the shots that pass the checks on their own instead of losing all of
  them.

- HyperFrames drew a video in a media layout (`picture-in-picture`,
  `landscape-card`, `media-compare`, `media-grid`, `media-list`,
  `media-stat`, `split-screen`) without its drop shadow, and
  `picture-in-picture` without its paper ring. Both now match Remotion.
- `drop-grid` `times` is a list of seconds in the module schema. It read as a
  single number, so a storyboard that timed each drop failed validation.

- Critic repair rounds now work on long videos. The long-form storyboard
  stage returned its cached plan during a round, so every round failed with
  "the repair changed no scene". A round now re-directs the chunks that hold
  the scenes the critic named, starting from the cards they had.

- `photo-scene`, `evidence-clip` and `product-demo` honour their typed
  transitions instead of always fading over 0.4 s. A cut into or out of one
  no longer dips to the background under a character on a higher track, and
  one can open a video at full opacity on frame 0. They still fade where
  nothing carries them, and take `params.enter` / `params.exit` (`cut` |
  `fade`).

- An animated character story made from a prompt alone no longer fails
  `finish` with "cast check failed". The direction map's prompt now lists
  the cast ids and the kit's poses, expressions, sets and actions; free-text
  cues ("standing beside fridge", "hopeful, then wary", "shared kitchen")
  take the nearest kit value, each reported as a `cast: tooling mapped`
  warning; and cast cues are checked while planning (direction map and
  storyboard), so the repair loop sees what the cast gate would. A seeded
  style's generated default cast now takes the story's own character names
  (in order of first appearance, look and voice kept), written into the
  storyboard so the style does not re-apply its roster. A cast the story or
  a hand-written style defines is never renamed.

- Library-backed shorts open on stakes, cut to footage and stop mislabelling
  shots. The script's hook must carry a myth, a mistake, a number or a bold
  claim (a bare topic question such as "Choosing X for your Y?" is now the
  `opener-topic-question` script error). With an asset provider, the planner
  repairs an opening whose on-screen text is a bare topic ("Fence care?"),
  caps text and icon cards (concept-card, icon-row, icon-grid, checklist and
  the title cards) at one per 15 s, never two in a row and no module more
  than twice, and tooling drops a callout or grid label that the app's notes
  on the shot do not support, so the shot plays as B-roll under its line. A
  plan that misses only the hook or card limits still ships when the repairs
  run out.
- Library footage inside motion graphics no longer lands in the same tilted
  polaroid every time. A polaroid is a novelty frame: at most one a video
  (none when the style's playfulness dial is low, two when it is high) and
  never two inserts in a row in the same frame. The planner turns the rest
  into footage treatments that alternate: a Ken Burns `photo-scene` with the
  card's caption as its line, or a `clip` with it as a callout, fading in
  and out. Their shot requests may now come back as moving clips. A
  converted insert the library has no shot for goes back to its card.
- A polaroid holding a real photo shows it from its first visible frame,
  under a light veil that clears as it lands, instead of opening on a dark,
  empty frame for most of a second.
- The brand frame's logo reads at a glance. A logo with no label is now a
  logo mark: the logo alone at a visible size (a 22% × 6.5% box) in the
  canvas corner, 30 px in, instead of a 40 px icon inset in the safe zone with
  the story title beside it. A dark, mixed or unmeasured logo sits on a white
  rounded plate so it never disappears on a dark card or footage; a light one
  gets a dark plate unless every backdrop is dark (`brand_frame.kicker.plate`
  overrides). The logo's tone and aspect are measured from the file
  (`frame.logo_mark`), and modules keep clear of the mark. `style generate
  --logo` no longer adds the brand name beside the logo.

- Evergreen scripts say something again. When research sources confirm
  nothing on an evergreen topic ("3 common deck materials"), the script pass
  gets the general-knowledge notes instead of "state only facts listed here"
  with an empty list, which named the options and explained none. An
  evergreen topic with sourced facts may add well-established general
  knowledge; stories (quotes, dated claims, news only an aggregator carried)
  stay strict. The writer must say one usable thing about every option it
  names, and a new script check, `options-unexplained`, sends a script that
  lists three or more options and never comes back to them through the
  repair pass. Research also skips brand voice, copy brief, guardrails and
  brand facts notes: they direct the writer or are the brand's own account,
  and searching them looked up "carousel/image" as a model.

- Text no longer collides. The caption-band check counts a card's enter,
  exit and the time it is held under the next transition, reports every
  clash and grows the band to the preset's tallest line, and finish (and the
  planner) keep hiding captions until no clash is left. A caption line that
  repeats a title card on screen is hidden while the card is up. Text over
  footage (clip callouts, titles) keeps clear of the brand frame's logo
  kicker. An overview no longer holds a shot that the next shot landed on,
  so two cards never stack, and world-mode fades, pushes and pulls hand the
  plates over in turn instead of showing both cards' text at once.
- Remotion renders fit the container they run in: the `<OffthreadVideo>`
  frame cache is sized from the cgroup memory limit (Remotion's default is
  half the host's free memory, which a container may not have), and render
  tabs are capped by memory as well as cores, so an 8-core 7.5 GB container
  renders with 4 tabs, not 8. The `machine:` line shows the tabs and the cache.

- HyperFrames snapshots, evidence and gates work on long compositions. A
  page load had HyperFrames' 10 s navigation timeout, which an 8.5-minute
  explainer exceeds, so evidence failed although the render worked. Every
  HyperFrames call LaunchClip makes now sets
  `PRODUCER_PAGE_NAVIGATION_TIMEOUT_MS` to 3 minutes unless you set it.
- HyperFrames no longer warns at every shot start that the captions overlay
  fades out without a hard kill. Each time the captions dip out for a
  camera move, the compiler now ends the fade with a `tl.set` to opacity 0,
  so a seek past the fade finds them hidden. Frames are unchanged.
- `waterfall` draws a step's + or − half as large again. Condensed display
  faces like Anton draw them short and thin, and in a draft render of AI
  Rider's first episode a +0.5¢ step read as −0.5¢.
- `waterfall` keeps its values clear of the column labels: a loss that
  reaches the bottom of the chart used to print its value over the label
  below it, and a total below zero printed its value on the zero line instead
  of under the bar. Regression fixtures lock each step's sign and direction,
  for an all-positive build-up and for one that crosses zero, in both
  renderers.
- Evidence clips and other screen recordings move with the world camera in
  HyperFrames. Their video used to stay full-size on screen while the camera
  pushed, zoomed or pulled back for an overview; it now moves with its shot,
  and an overview shows it frozen on its last frame, as Remotion does.
- A screen recording shorter than its scene holds its last frame in
  HyperFrames, as in Remotion, instead of leaving an empty frame.

## 0.2.0 - 2026-10-23

### Highlights

- **One prompt to a finished video.** Through your AI agent with the
  create-video skills (Claude Code, or Codex on a ChatGPT plan), or headless
  with `launchclip make "<prompt>" --assets ./assets`. LaunchClip picks the
  kind of video from your inputs: a motion-graphics explainer, a
  voiceover-led piece, or an edit over your footage.
- **No API keys needed.** The voice (offline Kokoro), music, sound effects and
  rendering are built in and local. ElevenLabs, OpenAI and Anthropic keys are
  optional upgrades.
- **Demo autopilot.** Point it at your SaaS codebase: it starts the app,
  records the key flows in a real browser on safe demo data, and edits them in
  with zooms and callouts timed to every action (`launchclip demo …`).
- **Raw-footage base edit with audio clean-up.** Silences, bad takes and
  filler words are removed, and the voice is denoised, de-hummed, de-essed and
  levelled (`edit-recording --enhance`).
- **Looks like you.** Style packs v2, five starter styles, styles drafted from
  your previous videos, 14 caption presets, motion grammars, a world camera
  and ambient motion.
- **Two matched renderers** (HyperFrames and Remotion) from one
  `storyboard.json`, checked by parity tests and `npm run eval:renderers`.
- **Self-checking.** Layout, motion, audio and evidence gates, a critic step,
  and `finish --scene` partial re-renders when you ask for changes.
- **Finish in your editor.** Export to FCPXML, Premiere XML, EDL or OTIO.

The detailed list follows.

### Added

- The subject stage, the first step towards subject-aware effects
  ([RFC](docs/SUBJECT_EFFECTS_RFC.md)): `launchclip subject probe` reports
  whether one person can be cut out of a recording and how they are framed,
  and `launchclip subject matte --range` writes a cached alpha WebM of the
  person plus per-frame head and body boxes.
  - Runs locally in Node through the optional `onnxruntime-node`. The
    Apache-2.0 models download on first use (or with `launchclip subject
    setup`) into `~/.launchclip/models`, checked by sha256.
  - Mattes use MODNet's edges with holes filled from MediaPipe; the probe
    uses MediaPipe alone. `launchclip doctor` reports both.
- Scenes can sit behind the presenter in footage-led stories: `layer:
  "behind"` draws a scene under the cut-out subject, so their head covers it
  (both renderers, held to renderer parity).
  - `launchclip subject matte --project <dir>` files a matte in the project;
    `base.subject` (default `"auto"`) picks it up, or lists `mattes`
    explicitly, or turns the subject `"off"`.
  - Modules can also move the subject on its own (`subjectCamera`), hide,
    dim or blur the room around it (`room`), or draw on both sides of it
    (`split`). The first modules that use these arrive with the effects.
  - layout-check fails a front scene that covers the presenter's face for
    more than 0.3 s.
- The first subject effects, which the art director picks when the
  presenter can be cut out:
  - `masthead`: one huge word (a product name, the one idea) rises in
    behind the presenter's head, like a magazine cover.
  - `dolly-zoom`: the room pushes in or falls away while the presenter holds
    still. Matting a range now also builds a plate of the room without the
    presenter, which the dolly zooms.
  - `punch-in` gains `steps` (in, further in, back out on successive words)
    and `blur` (a few frames of zoom blur on each move).
  - The planner sees the presenter's framing and offers these only when the
    cut-out works; both create-video skills get a generated
    `subject-effects.md`.
- Five product moments around the presenter, which the art director picks
  from what you say:
  - `app-stage`: your product UI slides over the top of the frame and your
    head rises over its edge.
  - `phone-stage`: a phone beside you plays your screen recording or a
    demo-autopilot flow while the room pans away.
  - `backdrop-swap`: the room gives way to your brand colours or a product
    shot, and you glide down in front of it.
  - `feed-frame`: the video springs into a feed window and you break out
    over its edges (counts only when you give them).
  - `pull-back`: the video shrinks into an app window while real steps tick
    off and a counter reaches 100%.
- layout-check's face rule follows punch-ins and pans.
- A creative set for bolder styles: `glass-word` (one clear glass word on
  the wall behind your head, with a light sweep) and `orbit-cards` (your
  real screenshots, posts or quotes circling you, passing behind and in
  front), `proof-wall` (your real quotes and screenshots pin to the wall
  behind you, then a hero quote lands with a highlighter) and `scrapbook`
  (paper, boiling scribbles, you as a sticker, ransom-note letters) and
  `doodle-outline` (a boiling marker line traced round you, with doodles
  drawing on beside your head). `launchclip subject matte` now traces your
  outline per frame (`contours.json`) for it.
- The starter styles choose among the presenter effects: `bold-creator`
  reaches for the playful set, `minimal-tech` and `editorial-dark` prefer
  `masthead`, `phone-stage` and `backdrop-swap` and avoid the playful set,
  and `warm-documentary` keeps to punch-ins and `growth-line`.
- Checklists in footage place themselves beside you (above your head, or on
  your chest when there's no headroom), at a size that stays readable.
- `growth-line`: a line chart draws behind your head and kicks up into a
  glowing spike with a label, for "it doubled" moments (real figures need
  a source).
- `zoom-through` hides a cut in your edit: the frame rushes into it with
  zoom blur and bursts out of the next take. It finds the cut itself.
- `launchclip make` uses them on footage: it checks the presenter's
  framing after the base edit, plans with it, and cuts out only the stretches
  its subject effects cover. A missing model or a failed cut-out is a
  warning, never a failed video; `--no-subject` turns it off.
- A `photo-scene` module: one full-bleed `assets/` photo or video with a slow
  Ken Burns move (`push-in`, `pull-out` or a pan; `zoom` and `focus` set
  it).
  - The move is linear over the whole scene and keeps the canvas covered on
    every frame; the photo bleeds past the edges for a world camera's drift.
  - It takes an optional `scrim` and 1–3 short kinetic text `lines`. It keeps
    captions, so the lines sit above the caption band.
- A `brand-lockup` module for title and end cards built from the brand's
  artwork: a logo `mark` image beside or above a `wordmark` image (its
  `ratio` sets the width), with an optional `eyebrow` and `headline`.
  - `variant: "end"` stacks them over a `badge` image (such as an app-store
    badge) and a `url` pill.
  - `tint` / `markTint` recolour a dark wordmark or mark to paper (or any
    brand role or hex) on dark backgrounds.
  - A soft `glow` blooms behind the mark and keeps widening. `shine` sweeps
    light across the card as the mark lands at 0 s, then glints across the
    lockup once it has landed. An opener passes the motion gate's hook rule
    even with no headline and a dark brand colour.
  - It hides captions.
- A `cinematic` motion grammar (`"motion": {"grammar": "cinematic"}`).
  Every entrance, transition and camera move eases slow → fast → slow into
  its resting state (`power2.inOut`, enter 0.7 s, camera 1.3 s, no
  overshoot), and settled scenes keep moving:
  - editorial panels take the full 0.7 s to arrive (the other grammars cap
    them at 0.36 s);
  - every scene defaults to the `lively` hold drift;
  - `product-demo` lays a 4% push-in over its zooms, so a recorded clip never
    holds still between actions, and its fades follow the grammar;
  - the world camera drifts and breathes more.

  Art directions that say "cinematic", "filmic" or "Ken Burns" now suggest
  it, instead of `smooth` or `documentary`.
- Demo plans gain an `upload` step: `{type: "upload", text | selector, file}`.
  The recorder clicks the control (a button, a drop zone, a label, or an
  `input[type=file]` itself) and answers the file chooser with a sample file
  from the plan's folder. It's logged as a click, so the product-demo edit
  zooms to it like any other click. `demo doctor` checks the files exist and
  stay inside the plan's folder, and plays the step.
- `launchclip demo doctor <repo>` checks a demo recipe before recording.
  - **Without `--plan` (survey):** it reads the repo and recommends the
    cheapest setup rung (a plan, a test session, or fixtures). It reports what
    to reuse: the e2e `webServer`, `page.route` mocks and `addInitScript`
    sign-ins, MSW handlers, OpenAPI specs and HARs. It also reports the
    API-URL and analytics env vars, first-run flags and docs placeholders.
  - **With `--plan` (check):** it starts the app with consent and plays every
    flow at full speed with off-origin requests blocked. It reports each check
    with a fix:
    - steps that don't reach a visible element, with the closest texts and a
      screenshot;
    - ambiguous matches and covering overlays;
    - signed-out landings, telling a missing session apart from one the
      server rejected;
    - unanswered API requests, fixture errors and page errors;
    - requests a recording would let leave the app.

    It keeps a per-flow network ledger. `--json` prints the report for agents,
    and the exit code is 1 on any failure.
- `launchclip demo shots <docs>` lists `{/* video: … */}`, `<!-- video: … -->`
  and shot-list placeholders. `--draft` writes one flow per video into a
  `DEMO-PLAN.json`.
- The create-video skills gain a `demo-setup` reference. It teaches the setup
  ladder, what to show the person before anything runs, and the doctor loop.
- `examples/sso-app` is an SSO app with no seed data whose demo recipe reuses
  its e2e mocks and sign-in.

- Demo autopilot records apps with no seed data and apps that sign in through
  SSO. A `DEMO-PLAN.json` can name `app.fixtures` (an ES module whose
  `route({request, url, method, body})` answers the app's requests) or
  `app.har` (a recorded HAR), and with either, requests to other origins are
  blocked except `app.allowOrigins`. `app.session` starts every flow signed in
  from a Playwright storage state or from localStorage values and cookies;
  validation refuses values that look like real credentials, and they are
  masked in the action logs. `prepareContext` and `CURSOR_SCRIPT` are exported
  for scripts that build their own browser context, recording falls back to
  the Playwright the app's repo installs, and steps target the first visible
  match. See `examples/demo-app/demo`.
- Cap API spending at $50 per command by default. Once a command's tracked
  OpenAI, Anthropic and ElevenLabs spending reaches the limit, no new paid
  call starts (calls already running still finish, so the total can pass the
  limit by what they cost) and the command fails with
  `LAUNCHCLIP_COST_LIMIT` and its cost tally. Set the limit with
  `--max-cost-usd <amount>` or `LAUNCHCLIP_MAX_COST_USD`, or pass `none` to
  remove it. The limit applies per run, so a resumed production starts a new
  budget.
- Add partial rendering to `launchclip finish`: the render stage caches the
  timeline in segments (scene bodies and whole transition overlaps) hashed
  from everything that can change their pixels, and re-renders only the
  segments an edit touches. Remotion renders them by frame range as lossless
  segments, joins them with a stream copy and encodes once, frame-identical
  to a fresh full render; HyperFrames caches whole renders by hash. Add
  `--scene s3[,s4]` (force those scenes, re-run master, evidence and gates,
  before/after stills) and `--preview-scene s3` (just that scene to
  `renders/scene-s3.mp4`).
- Add ElevenLabs music and beat sync to `launchclip finish`. A music provider
  registry (`src/music/`: `synth`, `elevenlabs`, `file`) picks the music from
  `--music synth|elevenlabs|none`, `audio.music` (now also
  `{provider, prompt?, bpm?, file?, sync?}`) or, by default, ElevenLabs when
  `ELEVENLABS_API_KEY` is set. ElevenLabs tracks come from `POST /v1/music`
  with a composition plan that follows the story's energy arc, instrumental
  at the target BPM, cached by request hash under
  `$LAUNCHCLIP_CACHE/elevenlabs/music`. Beat analysis writes `BEATS.json`;
  narrated stories move the music (offset, tempo ≤ 3%) so downbeats land on
  key moments, motion stories snap cuts to downbeats and hits to beats within
  0.25 s with module and layout re-checks; `qa/beat-sync.json` records it.
- The CLI loads `.env` from the working and project directories at startup
  without overriding the shell (`process.loadEnvFile`); see `.env.example`.
- Add `launchclip export <project> --format fcpxml|premiere|edl|otio|all`: a
  finished storyboard project as an editable timeline for Final Cut Pro,
  Premiere Pro and DaVinci Resolve. V1 holds the base trim segments (with their
  source in points) or a plate, V2+ each overlay scene rendered as ProRes 4444
  with alpha (or a PNG sequence) from the new Remotion `SceneOverlay`
  composition, A1–A3+ the voice, music bed and per-cue SFX, plus captions and
  markers. FCPXML 1.10, xmeml v4, CMX 3600 EDL + SRT and OTIO writers share one
  frame-exact timeline model (`src/nle/`), with exact NTSC rates and drop-frame
  timecode, and every file is read back and checked against the model.

- Add the `launchclip-create-video-remotion` skill: the same subscription-agent
  cinematic workflow with Remotion 4.0.536 and React 19.3 as the renderer,
  `storyboard.json` as the primary artefact, and a new `standalone-remotion.md`
  runtime contract. Both create-video skills are now generated from shared
  sources in `skills-src/` by `scripts/sync-skills.mjs` (`npm run skills:sync`,
  checked by `npm run skills:check` and a test).
- Add a YouTube Shorts delivery floor (`resolveDeliveryProfile`): default
  word-highlight captions, a Shorts safe zone, loop endings, and a 25–35 s
  duration target for portrait videos of 60 s or less.
- Add subscription-skill scripts for word-synced burned-in captions
  (`word-captions.mjs`), an original procedural SFX and music-bed kit
  (`synth-audio-kit.mjs`), and two-pass loudness mastering
  (`master-loudness.mjs`).
- Add `build-mix.mjs` (narration, ducked bed and event-bound SFX from a cue
  list) and `build-evidence.mjs` (phase-2 temporal evidence, hashed manifest
  and paired critic contact sheets) so the post-authoring steps run without
  per-project scripts.

### Changed

- `demo record` names the plan's fixtures module when it asks before running
  anything, even with `--no-seed --no-start`.
- A HAR that still holds credential headers, cookies, token-like values or
  real email addresses is refused.
- Gate rendered narration at −14 LUFS ±1.5 LU and a −1 dBTP true-peak ceiling
  so platform normalization and re-encoding neither bury nor clip the mix.
- Portrait shorts in the metered director lane now burn in word-synced captions
  inside the safe zone instead of relying on typography alone.

### Fixed

- A partial render can no longer ship a video a frame short. Each Remotion
  segment must hold exactly its frame range before it is cached (a short one
  is re-rendered once, else the render fails naming it), a short segment left
  in the cache is re-rendered, the join stamps every frame from its index, the
  delivery encode passes frames through, the soundtrack mux is limited by
  frame count instead of `-shortest`/`-t`, and the joined, encoded and final
  files must each hold the story's frame count.

## 0.1.1 - 2026-07-18

### Added

- Add fit-for-purpose OpenRouter free-model discovery, benchmark-informed
  ranking, sticky local selection, automatic rotation, and bounded recovery.
- Add cost-aware local and free repair routes, compact repair capsules, native
  candidate verification, and blank-frame rejection.
- Add an interactive production review loop with human change requests,
  approval-gated rendering, and free independent critique routes.
- Add downloaded HeyGen avatar handoff support to the CLI and both packaged
  agent workflows while keeping the original source as factual evidence.
- Add a third-party licensing notice that distinguishes LaunchClip's MIT source
  from separately licensed rendering dependencies.

### Changed

- Update HyperFrames validation, font freezing, event sanitisation, motion
  gates, and narrated-music handling to match the current runtime contract.
- Expand the visual repair and verification pipeline with scoped source edits,
  exact anchors, visual snapshots, and resumable provider recovery.

### Fixed

- Keep provider request timeouts alive on Node.js 22 so silent responses and
  stalled response bodies abort cleanly instead of cancelling the test run.

## 0.1.0 - 2026-07-15

- Add a resumable, model-directed production lane for repository, product,
  topic, recording, narration, and presenter-video inputs.
- Add GPT-5.6 Responses planning, delegated HyperFrames frame authoring,
  independent multimodal critique, and selective bounded repair.
- Add ElevenLabs timed narration, Music v2, Scribe transcription, local SFX
  resolution, root-owned media assembly, and approval-gated rendering.
- Add HyperFrames lint/validate/inspect/snapshot gates and frame-by-frame motion,
  acceleration, cut, stillness, and reference-envelope analysis.
- Add directory resource expansion, authorized YouTube reference staging,
  Scribe word-timing propagation, and pitch-preserving narration conformance.
- Add model-output path containment, active-content/CSP isolation, native
  HyperFrames motion assertions, block-matched movement metrics, and rendered
  audio quality gates.
- Harden npm distribution with exact renderer versions, a complete runtime
  allowlist, and a clean consumer-install smoke test.
- Add `launchclip --version`, `launchclip doctor`, Node.js 22/macOS CI coverage,
  and npm/Homebrew/source release guidance.
- Keep runtime media writes inside user workspaces and expose the subscription
  skills through a validated Codex plugin manifest.
- Add release-readiness changelog packaging and README verification guidance.
