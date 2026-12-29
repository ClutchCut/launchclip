# Films made in your game

Make shorts, funny or dramatic, with the characters and places of your own
browser game. The game acts, LaunchClip holds the camera, and `finish` adds
captions, music and sound.

Ask your agent, in the folder of your game:

> Make a funny 20-second short with the characters in my game.

It connects the game, writes a few ideas and a script, voices it, films it
roughly for you to watch, changes what you say, films it properly and finishes
it. It is new, and nobody has made a film with it yet that they were happy to
show, so expect to send a rough back more than once. The rest of this page is what it does, for when you want to do or
change a part yourself. A whole example is in
[`examples/game/last-stop`](../../examples/game/last-stop).

## What you need

- A game that runs in a browser and draws with WebGL, WebGPU or canvas.
- Chrome or Chromium (`launchclip doctor` says whether it is found) and FFmpeg.
- Nothing paid. The free Kokoro voices are the default.

Filming takes the game's clock away and moves it one frame at a time, so the
film is smooth on a slow computer; it only takes longer. With a graphics card
a 20-second film takes minutes. Without one, allow half an hour or more for the
full size, and work in `--rough`, which takes a minute or two.

## Connect your game

`GAME.json` in the film's folder says how to open it:

```json
{
  "schema": "launchclip.game.v1",
  "title": "Last Stop",
  "serve": { "dir": "../my-game" },
  "adapter": "../my-game/stage.js"
}
```

`serve` is a folder with an `index.html`. If your game needs its own server,
start it and give `"url": "http://localhost:5173"` instead. Only addresses on
your own machine are opened.

The `adapter` is one small file that LaunchClip loads into the page. It is how
the camera talks to your game, and your game does not have to change for it:

```js
import { camera, characters, loadRoom } from "/game.js"; // your own game's code

window.launchclipStage = {
  // Who and what there is.
  describe: () => ({
    places: [{ id: "kitchen", about: "morning light, a long table" }],
    actors: [{ id: "bo", about: "a small round robot", faces: ["calm", "shock"], talks: true }],
    cues: [{ do: "face", about: "{actor, face}" }, { do: "walk", about: "{actor, to, seconds}" }]
  }),
  // Put a scene up: the place, and each actor on their mark. Hide menus and scores.
  scene({ place, actors }) {
    loadRoom(place);
    for (const [id, who] of Object.entries(characters)) {
      who.visible = id in actors;
      if (actors[id]) { who.position.set(...actors[id].at); who.rotation.y = (actors[id].facing ?? 0) * Math.PI / 180; }
    }
  },
  camera({ position, target, fov }) { camera.position.set(...position); camera.lookAt(...target); camera.fov = fov; camera.updateProjectionMatrix(); },
  // Start something. It then plays by itself as the game runs.
  cue({ do: what, actor, ...how }) { characters[actor][what](how); },
  // Where somebody is now: the ground under them and the middle of their face.
  where(actor) { const p = characters[actor].position; return { feet: [p.x, p.y, p.z], head: [p.x, p.y + 1.5, p.z] }; },
  // Optional.
  mouth(actor, open) { characters[actor].jaw = open; }, // 0 to 1, every frame while they speak
  ready: () => Boolean(characters.bo)                    // true once models have loaded
};
```

Up is `y`. `facing` is degrees, 0 looks along `+z`. Then check it:

```bash
launchclip game look my-film
```

It pictures every character and place in `my-film/qa/game/look/`. **Look at the
faces.** Characters that work from behind a shoulder are often blank close up.
If eyes, brows and a mouth cannot be read, draw a better head in the adapter
for films only.

If your game moves by `requestAnimationFrame`, timers, `performance.now()` or
CSS, it will film correctly as it is. Physics in a worker, `<video>` and Web
Audio keep their own time: step those by hand from the adapter.

## The film

| File | What it is |
|---|---|
| `SCRIPT.json` | who says what, what happens, who wants something and what somebody does about it |
| `voice/<line id>.wav` | a line you recorded yourself (optional; it wins) |
| `GAME-SHOTS.json` | the shots, in order |
| `shots/*.js` | the shots written by hand |

```bash
launchclip game script my-film
launchclip game voice  my-film
launchclip game film   my-film --rough --workers 4   # a quarter size, in minutes
launchclip game rough  my-film                       # watch qa/game/rough/rough.mp4
launchclip game film   my-film --rough --shot nine   # one shot again
launchclip game film   my-film --workers 4           # full size
launchclip game cut    my-film
launchclip finish      my-film
```

**Watch the rough and say what you think of it.** That is where films get good.
The checks find a film that is broken, never one that is dull.

`game rough` also makes contact sheets and `WATCH.md`, a page of questions for
somebody who has not heard the idea. `game film` says when whoever is speaking
is out of the picture, cut off by its side, too small, or under the captions.

### A shot written by hand

`{"id": "nine", "file": "shots/4-nine.js", "lines": ["l3"], "lead": 2.6}` in
`GAME-SHOTS.json`, and a small module where everything in the picture is a
function of time:

```js
import { ramp, handheld } from "/__launchclip/kit/motion.mjs";

let bus;
export async function setup({ stage, run }) {
  stage.scene({ place: "road", actors: { bus: { at: [0, 0, 0] } } });
  bus = stage.world.bus;
  await run(0.2);                              // let the game settle, unfilmed
}
export function act(t, { camera, hit, once, said }) {
  const answer = said("l3");                   // seconds since the line began: answer.t
  const flip = ramp(answer.t, -0.8, -0.4);     // so the sign goes over just before it
  bus.sign.rotation.x = Math.PI * flip;
  once("clack", flip >= 1, () => hit("tick")); // a sound, where the picture lands
  camera(handheld({ position: [0.5, 1.7, 8], target: [0, 2.5, 2], fov: 32 }, t));
}
```

`/__launchclip/kit/` holds what comes with LaunchClip for three.js games
([`kit/game`](../../kit/game)): timing and weight (`motion.mjs`), a lens that
keeps one thing sharp and lets the rest go soft (`cinema.mjs`), and explosions,
beams and smoke for the background (`chaos.mjs`). `/__launchclip/film/` is your
film's own folder. Your game does not have to serve either.

### A shot in JSON

Quicker, for two people talking:

```json
{
  "id": "clang",
  "lines": ["l3", { "id": "l4", "gap": 0.8 }],
  "scene": { "place": "kitchen", "actors": { "bo": { "at": [0, 0, 1], "facing": 10 } } },
  "camera": [
    { "at": 0, "position": [0.4, 1.4, 5], "target": [0, 1.3, 1], "fov": 32 },
    { "at": "l4", "position": [0.4, 1.4, 4], "target": { "of": "bo", "head": true }, "fov": 30 }
  ],
  "cues": [
    { "at": 0.6, "do": "face", "actor": "bo", "face": "shock", "sound": "impact", "shake": 0.5 }
  ],
  "tail": 0.6
}
```

- `at` is seconds from the start of the shot, or a moment in it: `"l4"`,
  `"l4.end+0.3"`, `"l4:bakery"` (that word), `"end"`.
- `"continues": true` instead of a scene carries on from the shot before.

For both kinds:

- `lead`, `gap` and `tail` are the pauses before, between and after the lines.
- `"mix": {"music": "out"}` takes the music away for that shot. `game cut`
  lists any stretch over 4 seconds where nothing at all can be heard.
- `"sudden": [{"at": 4.1, "why": "the light comes on"}]` says that a change in
  one frame is meant. `game cut` refuses a jump nobody has explained.
- `"title"` puts a few words (up to 36 letters) over the shot.

Tall films are 1080 × 1920; set `format` to 1920 × 1080 for a wide one and place
people and cameras again, because a wide picture is not a tall one cropped.

## One story for all your films

If you want more than one film, ask your agent to write your game's story down
first:

> Work out the story of my game: the world, the characters and what they want, and the films worth making.

It reads your game and what you have told it, and writes `GAME-STORY.json`: the
world, the trouble that keeps coming back, each lead's want, flaw, voice and way
of talking, and five or more films. `launchclip game story my-film` checks it
and writes it as one page, `qa/game/STORY.md`, with everything it made up in a
list at the end for you to correct. Name it in each film's `GAME.json` as
`"story": "../GAME-STORY.json"`.

After that, voices and colours come from it, and a line somebody would never
say is stopped before it is voiced. The example has one:
[`GAME-STORY.json`](../../examples/game/last-stop/GAME-STORY.json).

## Cutscenes, talk in the game, an ad, a longer story

`SCRIPT.json` says what it is with `kind`. A short needs none.

| `kind` | What it is | What it must do |
|---|---|---|
| `short` | a whole small story | somebody wants something and somebody does something |
| `cutscene` | between two bits of play | end on what the player does next: `"leads_to": {"line": "l4", "do": "find the key"}` |
| `dialogue` | somebody talks to the player; no filming | the same, and lines may have `choices` |
| `ad` | for somebody who has never heard of it | show real play early (`"play": ["a2"]`) and end on the name (`"name": "a9"`) |
| `story` | one scene of a longer film | the same as a short |

**Into your game.** `launchclip game pack my-film --to ../my-game/scenes` writes
one JSON file, an mp3 a line, and the film with its subtitles if there is one. A
cutscene has no captions in the picture, so your game can show or translate them.
This is all the code a talk needs:

```js
const talk = await (await fetch("scenes/ticket.json")).json();
let at = talk.lines[0];
while (at) {
  if (at.action) await wait(at.seconds);           // or play your own animation
  else {
    showLine(at.speaker, at.text);
    const sound = new Audio(`scenes/${at.sound}`);
    sound.ontimeupdate = () => openMouth(at.speaker, at.mouth[Math.floor(sound.currentTime * talk.mouth_fps)] ?? 0);
    await new Promise((done) => { sound.onended = done; sound.play(); });
  }
  const answer = at.choices && await askPlayer(at.choices); // your buttons; gives back the one they pressed
  at = answer ? talk.lines.find((line) => line.id === answer.to) : talk.lines[talk.lines.indexOf(at) + 1];
}
startMission(talk.leads_to.do);
```

A line without choices goes on to the next one in the list.
[`examples/game/last-stop/ticket`](../../examples/game/last-stop/ticket)
is one.

**A longer story.** Make each scene as a film of its own, then:

```bash
launchclip game join my-story --films ../scene-1,../scene-2,../scene-3
```

It writes `renders/story.mp4` and the chapter times for its description.

## How to make one worth watching

The short version; the agent's full recipe is the skill's
`references/game-films.md`.

1. **Is the game good enough to look at?** A film cannot hide bare walls.
2. **Somebody wants something small**, and we see it on their face at once.
3. **Somebody does something about it**, for somebody else. Done, not said.
4. **Two layers:** that story close and sharp in front, the wildest things your
   game can do big and blurred behind, and nobody in front mentions them.
5. **Give the most important moment its own close shot**, and time.
6. **End on what the deed changed**, then stop.
7. **Rough first, and watch it yourself.** The checks find what is broken and an
   agent finds what is unclear. Only you can say whether it is funny.
8. **Watch it move.** `--rough --smooth` draws every frame and names jumps and
   rattles, which no still picture shows.
