# Last Stop

A small three.js game made for this example, and a 17-second film acted in it.
A bus with no passengers meets somebody very slow. The sky is falling, and
neither of them brings it up.

- `index.html`, `game.js`: the game. Up to drive, down to brake.
- `stage.js`: what LaunchClip needs to film it.
- `film/`: `GAME.json`, `SCRIPT.json`, `GAME-SHOTS.json`, and `shots/`, where
  every shot is a small function of time.

```bash
launchclip game look  examples/game/last-stop/film
launchclip game voice examples/game/last-stop/film
launchclip game film  examples/game/last-stop/film --rough --workers 4
launchclip game rough examples/game/last-stop/film   # watch qa/game/rough/rough.mp4
launchclip game film  examples/game/last-stop/film --workers 4
launchclip game cut   examples/game/last-stop/film
launchclip finish     examples/game/last-stop/film
```

How it works: [docs/guide/game-films.md](../../../docs/guide/game-films.md).
