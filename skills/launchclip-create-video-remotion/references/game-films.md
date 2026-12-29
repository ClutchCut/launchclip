# Films made in a game

A short acted by a browser game's own characters, in its own places: funny,
dramatic, or a bit of both. The game plays the scene, LaunchClip moves the
camera and films it one frame at a time, so it is smooth on any machine.
Nothing here needs a paid model.

Pick this route when the person has a game that runs in a browser (three.js,
Babylon, plain WebGL or canvas) and wants its characters in a video. To show
how the game *plays*, use `launchclip demo` instead.

Worked example: `examples/game/last-stop`, 17 seconds in five shots written by
hand. Read its `film/shots/` before you write your own. The person's guide,
with a stage to copy, is docs/guide/game-films.md.

```
launchclip game look   <project>            the stage works; a picture of everybody and every place
launchclip game script <project>            somebody wants something, somebody does something, both seen
launchclip game voice  <project>            every line, each character in one go
launchclip game film   <project> --rough    a quarter size, in minutes
launchclip game rough  <project>            all of it with sound, and sheets for a stranger
launchclip game film   <project>            full size, once the rough holds
launchclip game cut    <project>            storyboard.json, voice track, captions' word times
launchclip finish      <project>            captions, music, effects, master, gates
```

More than one film, or a game whose people have no story yet: write the story
down first, [game-stories.md](game-stories.md).

**The checks find broken films, not bad ones.** The first films made this way
passed every check and nobody could watch them. What made the later ones
better was the loop in step 6: rough, a stranger, change it, again. Plan for
five rounds or more, and spend them before anything is filmed full size.

## 1. Is the game good enough to film?

Write `GAME.json` (how to open it) and a stage file: `window.launchclipStage`
with `describe`, `scene`, `camera`, `cue` and `where`, and `mouth` when people
talk. Keep it beside the game and name it as `adapter`, so the game does not
change. For shots written by hand, hand over the game's own parts too (`world`
in the example): its scene, its camera, its people. Then `game look`, and open
every picture. Ask a fresh reader: would you watch a film that looks like this?

Say no to the job, in plain words, when the places are bare, the characters
have no shape of their own, or nothing in the game can fall, fly, chase, break
or pile up. Say which art would have to come first. Never build a stand-in
game to film.

Characters made to be seen from behind are often blank close up. A film needs,
big enough to read on a phone: eyes that open, shut and look about, pupils
that grow, and a mouth that opens. If they cannot, build a better head in the
stage file in the same shapes and colours, for films only.

## 2. The idea

List what the game can do that is big: things falling, chases, crowds, weather,
machines, creatures, ships. Then list who in it could want something small.
A film needs both, and they work best as two layers in the same picture:

- **In front, close and sharp:** something small and tender between two
  people.
- **Behind, huge and soft:** the most outrageous things the game can do. Nobody
  in front looks at it or mentions it. The one time the two layers touch is the
  joke, or the turn of the story.

Write the story in four lines:

1. Who wants what. Small and clear enough to see on a face: a passenger, a cup
   of tea, a friend.
2. What is in the way. Best when it is in them: too proud, too polite, too
   slow.
3. What somebody **does** about it, for somebody else, that costs them a
   little. Something done with the body, not said.
4. What we see at the end that shows it worked, or didn't. The strongest is the
   first picture again, with one thing changed.

*A bus with no passengers meets a very slow tortoise who wants the number nine.
The bus is a seven. It turns its own sign over.*

If line 3 is somebody saying something, there is no story yet. Write at least
**three** ideas, different leads, and give only those lines to a reader who
knows nothing: a tired parent, and a six-year-old. Where would each laugh, feel
something, get lost? Film the one where somebody is a bit wrong or a bit brave.
If the person is there, let them pick.

The other shape that works is **tiny cause, huge effect**: somebody does the
smallest thing, the whole place comes down behind them, and they do not notice.
Three or more results, each caused by the one before, each bigger and sooner;
a quiet beat where they are pleased; then they are about to do it again. Write
it as one sentence with no dialogue. If that is not funny, stop.

Take nothing from a real show, film or game, not even as "in the style of".

## 3. `SCRIPT.json`

The shape is the animation route's, with `medium: "game"`, a `tone` and a
`build` of two things. This is the example's, cut short:

```json
{"schema_version": "launchclip.make-script.v2", "medium": "game", "tone": "warm",
 "title": "Is this the number nine?",
 "characters": [{"id": "bus", "voice": "am_puck"}, {"id": "tortoise", "voice": "bf_isabella", "speed": 0.85}],
 "build": {"wish": {"who": "bus", "wants": "one passenger", "shown": "a1"},
           "act": {"who": "bus", "does": "changes its own number so the tortoise can ride", "line": "a3"}},
 "beats": [
  {"beat": "setup", "lines": [
    {"id": "a1", "speaker": null, "action": "A small bus waits with enormous hopeful eyes. The sky behind it is exploding.", "seconds": 1.6},
    {"id": "l1", "speaker": "bus", "text": "Anybody?"}]},
  {"beat": "turn", "lines": [
    {"id": "l2", "speaker": "tortoise", "text": "Is this the number nine?", "playing": "old, polite"},
    {"id": "a2", "speaker": null, "action": "The bus looks up at its own sign. It is a seven.", "seconds": 1.8, "reaction": "bus"}]},
  {"beat": "resolution", "lines": [
    {"id": "a3", "speaker": null, "action": "The bus tips its sign over. Now it is a nine.", "seconds": 1.2},
    {"id": "l3", "speaker": "bus", "text": "It is now."},
    {"id": "a4", "speaker": null, "action": "Off they go. A meteor flattens the empty bus stop.", "seconds": 3.4}]}]}
```

- **15 to 30 seconds.** Longer only when a stranger asked for more.
- **The wish is on a face in the first two seconds**, close. Not a wide shot of
  tiny people under a busy sky.
- **Somebody goes somewhere.** Two people sitting and talking for half a minute
  is dull whatever is behind them. They run, climb, carry, hand over, hide.
- **One object carries the feeling**, and it changes: a candle that is lit, goes
  out, and is lit again. Get close every time it changes.
- **Few words**, about one a second or fewer, that a six-year-old says. Cut
  every line that says what the picture shows. The best line is five words or
  fewer and turns the whole story round.
- **End on something we see somebody do.** Not a line, not a count, not a
  character explaining. Then stop within three seconds, or give one last small
  surprise.
- An action is a silent line with `seconds`. `playing` holds only how a line is
  said.

`game script` says whether it can be filmed. Whether it is good, ask the reader
from step 2, with the script alone: tell me the story back. Rewrite what they
could not tell back. With the person there, stop here and show them.

## 4. Voices

- One voice a character in `characters[].voice`, kept for every film. Choose by
  contrast: high against low, quick against slow. The lead must not be the
  quiet one.
- `game voice` speaks a character's lines in one go and cuts them apart, so
  they belong together. A person's own recording wins: `voice/<line id>.wav`.
- Sneezes, gasps and giggles are best recorded, or left to a sound: speech
  engines read them out as words.
- Listen to the takes in order before you film, or ask the person to. The shots
  take their length from them.

## 5. Shots, written by hand

A shot in `GAME-SHOTS.json` with a `file` is a small module in the film's
folder. Everything in the picture is a function of time:

```js
// shots/2-sign.js      {"id": "sign", "file": "shots/2-sign.js", "lines": ["l3"], "lead": 2.6, "tail": 0.6}
import { ramp, ring, handheld } from "/__launchclip/kit/motion.mjs";
import { makeChaos } from "/__launchclip/kit/chaos.mjs";

let w, chaos;
export async function setup({ stage, run }) {
  stage.scene({ place: "road", actors: { bus: { at: [0, 0, 0] } } });
  await run(0.2);
  w = stage.world;
  chaos = makeChaos(w.THREE, w.scene);
  chaos.war({ middle: [0, 34, -120], wide: 60, tall: 24, every: 0.16, size: [4, 10] });
  stage.cinema.focus = [0, 2.4, 1.9];
}
export function act(t, { camera, hit, once, said }) {
  const answer = said("l3");                                   // answer.t is below 0 until the line begins
  const flip = ramp(answer.t, -0.85, -0.42);
  w.bus.card.rotation.x = Math.PI * flip + ring(answer.t, -0.42, { size: 0.22, rate: 4, dies: 7 });
  once("clack", flip >= 1, () => hit("tick"));                 // the sound lands when the picture does
  chaos.step(1 / 60);                                          // act runs 60 times a second
  camera(handheld({ position: [0.5, 1.7, 8], target: [-0.2, 2.5, 1.8], fov: 32 }, t));
}
```

Each file starts on a fresh page, so set up all it needs. `said(line)` ties an
action to a word; when a voice changes length, the action moves with it.
`hit(name)` names a sound (`pop`, `tick`, `impact`, `thud`, `whoosh`…) at that
moment, and `game cut` puts it in the film.

What the kit gives a three.js game (`kit/game/`, each file says how):

| | |
|---|---|
| `motion.mjs` | `ramp`, `along`, `hop`, `ring`, `tip`, `fall`, `blink`, `handheld`: timing and weight |
| `cinema.mjs` | the lens: `focus` a point, everything else goes soft; glow; a colour grade |
| `chaos.mjs` | `bang`, `war`, `beam`, `smoke`, `fly`: the end of the world, for the back |

The JSON shots (`scene`, `camera` keys, `cues`) are still there and are quicker
for two people talking. Do not try to direct a joke with them.

**In every shot**
- Something near, somebody, then the far thing. Clear sky or haze behind
  whatever the story needs seen.
- Wide, middle, close: never two the same size in a row. A face that matters is
  a quarter of a tall picture or more, clear of the captions, with nothing in
  front of it.
- When somebody speaks, we see their face, not the back of their head. Give
  the second person their own shot from the other side, with their own light.
- Everything has weight: a lean, a hang, then the fall, then dust, then the
  camera shakes.
- The picture that explains the story has nothing else going on in it. If they
  run from her, there is no explosion behind her: the bangs start afterwards.
- People walk towards a camera that stands still. With a camera that travels
  with them they march on the spot.
- Sad, happy and frightened must be three different shapes, not the same face
  with other eyebrows. Film the three side by side, small, before anything
  else, and ask somebody which is which. If they hesitate, change the shape:
  eyes that shut in arches for joy work on almost any head.
- A choice takes three pictures: what they could have, what they would leave
  behind, and them turning away from it.
- A big gag takes five: it is coming, it arrives, nothing happens, it happens,
  and somebody is polite about it. "Nothing happens" is where people laugh.
- Never land a loud sound on a word. Wait for `line.done`.
- Eyes move first, then the head, then the body, then the line. Pupils grow
  when somebody is happy.
- The background never stops, and one thing in it keeps developing from shot
  to shot.

**The moment it all rests on gets its own close shot:** the object alone, with
nothing behind it, a second before and a second and a half after. Give it time
in four parts: they see it, they think, they do it, it lands. The bangs slow
down or stop for it. Viewers miss this moment more than any other.

## 6. Rough, a stranger, again

`game film --rough --workers 4`, then `game rough`. Look at every sheet
yourself first and fix what is plainly wrong. Then give `WATCH.md` and the
sheets to a **fresh** reader, one who has seen neither the script nor an
earlier round. It asks for the story back, the moment they would laugh or feel
something, what confused them, and a score each from a parent and a child.

- They cannot tell the story back: fix that before anything else. Nearly always
  a moment was too short, too small, or had something in front of it.
- They tell it back and feel nothing: the act is not clear or costs nothing. Go
  back to step 2.
- They ask why somebody did something: they missed the cause, so show it.
  Often that is one more shot of a second and a half.
- One shot is weak: change it, film only that one (`--shot <id> --rough`).

Show them a film the person already likes beside it, not saying which is which,
and ask which they would watch again. Stop when a stranger tells the story
back unprompted, names the same best moment you meant, and picks yours or
cannot choose. If five rounds do not get there, the idea is wrong: take the next
one.

A stranger made of a model is a stand-in. It has liked films that people found
only okay. When the person can watch the rough, their word outranks all of it.

## 7. Full size and finish

`game film`, then open every sheet again: things that flicker, faces cut off,
two solid things in one place. Then `game cut` and `launchclip finish`. Fix what
a gate names in the shots, never in the gate.

Say in `GAME-SHOTS.json` what it sounds like. If there is chaos behind them we
have to hear it, or it is wallpaper:

```json
"sound": {"ambience": "far-battle", "music": {"genre": "acoustic-pluck"}, "sfx_density": 1}
```

Music runs under everything and stops only for the biggest moment. Outdoor air
never stops. Over 4 seconds of nothing at all sounds broken, and `game cut`
says where.

Tell the person what you could not check. You have not heard it.
