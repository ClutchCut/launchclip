# The Long Bell

A small, dark three.js game made for this example, its story, and a dramatic
50-second film acted in it. A bell brings boats home and takes ten years from
whoever rings it.

- `index.html`, `game.js`: the game. Space rings the bell.
- `stage.js`: the adapter that lets LaunchClip film it.
- `GAME-STORY.json`: the world, the people and the films worth making.
- `film/`: `GAME.json`, `SCRIPT.json`, `GAME-SHOTS.json` for "One More".

```bash
launchclip game look   examples/game/long-bell/film
launchclip game story  examples/game/long-bell/film
launchclip game script examples/game/long-bell/film --duration 50
launchclip game voice  examples/game/long-bell/film
launchclip game film   examples/game/long-bell/film --draft --workers 3
launchclip game cut    examples/game/long-bell/film
launchclip finish      examples/game/long-bell/film
```

How it works: [docs/guide/game-films.md](../../../docs/guide/game-films.md).
