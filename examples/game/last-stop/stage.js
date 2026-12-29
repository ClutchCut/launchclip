// The stage: what LaunchClip needs to film Last Stop. LaunchClip loads it into
// the page; the game does not know it is there. The shots are written by hand
// (film/shots/), so it hands over the game's own parts as well.
import * as game from "/game.js";
import { makeCinema } from "/__launchclip/kit/cinema.mjs";

const { THREE, bus, tortoise, camera, put, state, show } = game;
const people = { bus, tortoise };
const point = new THREE.Vector3();
const cinema = makeCinema(THREE, { renderer: game.renderer, scene: game.scene, camera }).on();

window.launchclipStage = {
  describe: () => ({
    places: [{ id: "road", about: "a road over a very small planet, sunset, a bus stop" }],
    actors: [
      { id: "bus", name: "the bus", about: "small, round and yellow, its eyes are its windscreen, a number on its roof", talks: true },
      { id: "tortoise", name: "the tortoise", about: "very old, very slow, a hat, everything it owns tied on its back", talks: true }
    ],
    cues: [{ do: "look", about: "{actor, x, y, shut, big, sad}" }, { do: "smile", about: "{actor, smile: -1 to 1}" }]
  }),
  scene({ actors = {} }) {
    state.playing = false;
    document.querySelector("#hud").style.display = "none";
    for (const [id, who] of Object.entries(people)) { who.g.visible = id in actors; if (actors[id]) { put(who, actors[id].at[0], actors[id].at[2], ((actors[id].facing ?? 0) * Math.PI) / 180); game.lightAt(actors[id].at[0], actors[id].at[2]); } }
  },
  camera({ position, target, fov }) { camera.position.set(...position); camera.fov = fov; camera.lookAt(...target); camera.updateProjectionMatrix(); },
  cue({ do: what, actor, ...how }) { if (what === "look") people[actor].eyes.set(how); else people[actor].mouth.set(how); },
  mouth(actor, open) { people[actor].mouth.set({ open, smile: people[actor].smile ?? 0.4 }); },
  where(actor) { const who = people[actor]; (who.head ?? who.eyes.g).getWorldPosition(point); return { feet: who.g.position.toArray(), head: point.toArray() }; },
  draw(on) { show.on = on; },
  world: game, cinema
};
