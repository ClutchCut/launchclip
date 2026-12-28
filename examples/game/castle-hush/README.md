# Castle Hush

A small three.js game made for this example, and a 38-second funny film acted
in it. A tin knight has to get past the queen's bed without a sound.

- `index.html`, `game.js`: the game. Arrow keys tiptoe; moving makes noise.
- `stage.js`: the adapter that lets LaunchClip film it.
- `film/`: `GAME.json`, `SCRIPT.json`, `GAME-SHOTS.json`.

```bash
launchclip game look  examples/game/castle-hush/film
launchclip game voice examples/game/castle-hush/film
launchclip game film  examples/game/castle-hush/film --draft --workers 3
launchclip game cut   examples/game/castle-hush/film
launchclip finish     examples/game/castle-hush/film
```

How it works: [docs/guide/game-films.md](../../../docs/guide/game-films.md).
