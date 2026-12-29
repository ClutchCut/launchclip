# Films made in a game

A short acted by a browser game's own characters, in its own places: a funny
one, a dramatic one, a trailer beat. The game plays the scene, LaunchClip
moves the camera and films it one frame at a time, so it is smooth on any
machine. Nothing here needs a paid model.

Pick this route when the person has a game that runs in a browser (three.js,
Babylon, Phaser 3D, plain WebGL or canvas) and wants its characters in a
video. To show how the game *plays*, use `launchclip demo` instead.

Worked example: `examples/game/castle-hush` (the game, its stage file and the
film's three JSON files). The person's guide, with a stage to copy, is
docs/guide/game-films.md.

```
launchclip game look   <project>                  the stage works; a picture of everybody and every place
launchclip game script <project> --duration 40    the script builds, and fits
launchclip game voice  <project>                  every line, each character in one go
launchclip game film   <project> --draft          half size; a sheet of six pictures per shot
launchclip game cut    <project>                  storyboard.json, voice track, captions' word times
launchclip finish      <project>                  captions, music, effects, master, gates
```

More than one film, or a game whose people have no story yet: write the story
down first, [game-stories.md](game-stories.md).

## 1. Connect the game

Write `GAME.json` (how to open it) and a stage file: `window.launchclipStage`
with `describe`, `scene`, `camera`, `cue` and `where`, and `mouth` when people
talk. Keep it beside the game and name it as `adapter`, so the game itself
does not change. Load the game's own models, faces and animations; never
redraw a character.

A film needs more from a face than play does. Before anything is written, run
`game look` and **look at every picture**. Each speaker needs, big enough to
read on a phone: eyes that open, shut and look sideways, brows, and a mouth
that opens. If the game's faces cannot do that, build a close-up head in the
stage file in the same shapes and colours, and show it only in films. Give
each character five or six named faces (`calm`, `worry`, `shock`, `sure`,
`cross`, `joy`) and let one cue change them.

## 2. The idea, before the script

Read the game: who is in it, what they want, what goes wrong for them when
people play. Then write **six loglines** of one sentence each, in this shape:

> Somebody wants a small clear thing, but every time they ___, ___ happens,
> until ___.

Throw out any where the "every time" part is empty: that is a string of
moments, not a story. Then ask of each: what happens after "until" when
**somebody else** plays by the same wrong idea, and it works? The best second
half is usually there. Throw out any that need the game explained. Choose the
one where you can already see the last picture. If the person is there, show
the best three and let them pick.

- **Funny:** one person is completely sure and completely wrong, and somebody
  else can see it. The cause is their own character, never bad luck, and never
  looks like they broke things on purpose. The last beat makes the first one
  mean something else.
- **Dramatic:** the thing costs more each time, and we see the price in a face
  or an object before anyone says it. The turn is a choice, not a rescue. The
  last beat is quiet.

If a number or a thing is promised in words ("a hundred ducks"), it must
be seen in the picture.

## 3. `SCRIPT.json`

A complete one, for a game about a crab who runs a hotel in a bucket:

```json
{"schema_version": "launchclip.make-script.v2", "medium": "game", "tone": "funny",
 "title": "No Vacancies",
 "characters": [{"id": "crab"}, {"id": "whale"}],
 "build": {"promise": "l1", "rule": "Every guest he lets in is bigger than the last.",
           "steps": ["a2", "a3", "a4"], "turn": "a5", "payoff": "l5",
           "plants": [{"id": "l1", "returns": "l5"}], "again": "a7"},
 "beats": [
  {"beat": "setup", "lines": [
    {"id": "a1", "speaker": null, "action": "A crab squeezes out of a very full bucket and hangs up a sign.", "seconds": 2},
    {"id": "l1", "speaker": "crab", "text": "Full. Not one more!", "playing": "proud"}]},
  {"beat": "attempt", "lines": [
    {"id": "a2", "speaker": null, "action": "A shrimp with a suitcase looks up at him. He lets it in.", "seconds": 1.6},
    {"id": "a3", "speaker": null, "action": "An octopus pours itself in, one leg at a time. The sides creak.", "seconds": 2.2},
    {"id": "a4", "speaker": null, "action": "A tuba goes in. Then whoever was playing it.", "seconds": 2},
    {"id": "l3", "speaker": "crab", "text": "Breathe in, everyone."}]},
  {"beat": "turn", "lines": [
    {"id": "a5", "speaker": null, "action": "Everything goes dark. The crab looks up, and up.", "seconds": 2.6, "reaction": "crab"},
    {"id": "l4", "speaker": "whale", "text": "Is there a pool?"}]},
  {"beat": "resolution", "lines": [
    {"id": "a6", "speaker": null, "action": "The crab looks at the sign for a long time.", "seconds": 2.2, "reaction": "crab"},
    {"id": "l5", "speaker": "crab", "text": "One more."},
    {"id": "a7", "speaker": null, "action": "The whale wears the bucket as a hat. The crab hangs up his sign. A shrimp looks up at him.", "seconds": 3}]}]}
```

The shape is the animation route's, but its rules about narrators, set lists,
short silences and a problem by a set second do not hold here. `beat` is one of
setup, problem, attempt, turn and resolution. The script is timed one thing
after another; words on top of an action are made in the shot list, with a
`lead` or a `gap` below zero.

For a funny film, these made the difference when one premise was written twice
and the two were put side by side:

- **A promise.** In the first nine seconds somebody says, in a few plain words,
  what must not happen ("Not one more!"), or what they are completely sure of.
  Now every second is a test, and nobody has to explain the film. Name the line
  in `build.promise`. A good ending can keep the promise to the letter and
  break everything around it.
- **A run, not a series.** The first three steps come close together, with a
  word or two between them. Give each step its own scene and its own
  conversation, and by the second one everybody knows the third.
- **Never the same way twice.** Keep the cause, change how it happens. The
  *answer* may be the same words every time ("Found you."), and that is what
  makes the time it changes funny. After the
  run, try a near miss: hold the big one back, let them breathe out, then let it
  go somewhere else. Then let the smallest thing do the most damage.
- **Teach the wrong idea.** Before the turn, a six-year-old can say what this
  person believes. One word for it, used once before, is enough.
- **Trouble in the body.** An itch, a hiccup, a stuck boot, knees that knock. A
  body needs no words. If a step only works because of what somebody says, it
  is a joke for the page.
- **Few words, few people.** About one word a second over the whole film, three
  people talking at most, no narrator. Cut every line that names what we can
  see, and every line where somebody works out the joke for us.
- **The end starts it again.** The last picture is the first one over again, or
  bigger, and the last line sends them back into the same trouble. Name it in
  `build.again`. A tender last line is a good end for another film.

And for any tone:

- **The visual hook.** An action in the first second, big in the frame, odd
  enough to stop a thumb with the sound off. No title, no wide shot of the
  place, no greeting. The first words land on top of it.
- **At least three steps**, each *seen*, each bigger, more wrong or more
  costly than the last, then a
  break in the pattern.
- **Reactions.** Most of the laugh, or the dread, is in the face of whoever
  sees it. Write them as their own silent lines with `reaction: "<who>"`, one
  of them next to the payoff.
- **Silence.** Before the payoff, take everything away: no talk, no music, one
  face. Give it real seconds.
- **Lines.** Under 12 words, words a six-year-old says, each one wanting
  something. Give each character a way of talking you could recognise with the
  names hidden.
- **An action is a silent line** with `seconds`. `playing` holds only how a
  line is said.

Run `game script`. It checks the shape; it cannot tell whether it is funny.
So give the script alone to a fresh reader (a sub-agent that has not seen the
brief) and ask: tell me the story back; where did you smile, or hold your
breath; where did you drift; what did you not follow;
after which step did you know what the next would be? Ask it once as a parent
and once as a child. Rewrite what they could not tell back. With the person
there, stop here and show them the script.

## 4. Voices

- One voice per character in `characters[].voice`, kept for every film. Choose
  by contrast: high against low, quick against slow. The lead must not be the
  quiet one.
- `game voice` speaks all of a character's lines in one go and cuts them
  apart, because a voice given five words at a time says each as if it had just
  walked in. Kokoro is free and flat on shouts; ElevenLabs acts more.
- A person's own recording wins: `voice/<line id>.wav`. Sneezes, gasps and
  giggles are best recorded, or left to a sound cue: speech engines read them
  out as words.
- Listen to the takes in order before filming. The shots take their length
  from them.

## 5. `GAME-SHOTS.json`

Each shot has the lines it plays, the scene or `"continues": true`, camera
keys and cues. `at` is seconds, or a moment: `"l2"`, `"l2.end+0.3"`,
`"l2:bakery"`, `"end"`.

- One idea a shot, 1 to 4 seconds. A new shot when we need to look at someone
  else.
- **Whoever matters is big.** In a tall picture a face is a quarter to a third
  of the height, in the upper half, clear of the captions. Two people fit in a
  tall frame only when they stand close.
- **Nothing in front of a face** in the first shot or the last: no prop, no
  hand, no other head. The last word belongs to one clear face.
- The first line says what everybody is doing, or somebody off screen does
  ("Seven... eight..."). A viewer who is still working out the game misses the
  joke. Off-screen voices need `"off_screen": true` on the camera key.
- Let the body lead: eyes move, then head, then body, then the line. Change a
  face just before the word it belongs to.
- Put the sound on the picture: a cue with `sound` where the thing lands, and
  a small `shake` when it is heavy.
- Hold after the payoff. `lead`, `tail` and `gap` are where timing lives: make
  the pause before the answer longer than feels safe.
- `"mix": {"music": "out"}` on a shot takes the music away. Keep it for the
  one moment it is for: over 4 s of nothing at all sounds broken, and
  `game cut` says where.
- `"title": "Every toll costs a year"` puts up to 36 letters over a shot. When
  nobody speaks in the first 3 s, the rule of the story belongs there.
- Tall is 1080 × 1920, wide is 1920 × 1080. Wide is not a crop: copy the shot
  list, set the format, and move people apart and cameras in.

Run `game film --draft` and **open every sheet**. Ask of each: who is this
about, what are they feeling, what just happened? Refilm one with
`--shot <id>`. Then film without `--draft`.

## 6. Finish

`game cut`, then `launchclip finish`. Fix what a gate names in the shots or
the script, never in the gate. Then have a fresh reader watch it: three
frames a second in sheets, no script, no brief. Ask them for the story, the
seconds where a child and a parent would laugh, where it drags, whether it
reads with no sound, and what looks broken. Fix the worst thing they name and
film those shots again. Expect to do this at least once.

It is ready when a stranger can say who wanted what, what kept going wrong and
how it ended, and there is one moment they would show somebody.
