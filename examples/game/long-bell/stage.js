// The stage: what LaunchClip needs to film The Long Bell. LaunchClip loads it
// into the page; the game does not know about it.
import { FACES, THREE, boats, camera, people, place, ring, sail, scene, show, state } from "/game.js";

const head = new THREE.Vector3();
const cues = {
  face: { about: `{actor, face: ${Object.keys(FACES).join(" | ")}}`, run: ({ actor, face }) => Object.assign(people[actor].look.userData.want, FACES[face]) },
  look: { about: "{actor, x: -1 to 1, y: -1 down to 1 up, head: how far the head goes too, 0 to 1}", run: ({ actor, x = 0, y = 0, head: follow = 0.5 }) => { Object.assign(people[actor].look.userData.want, { x, y }); Object.assign(people[actor].pose, { turn: x * follow, nod: -y * follow * 0.5 }); } },
  pose: { about: "{actor, pull: both hands on the rope, left, right: one hand on it, haul: how far down it they pull, lean, kneel, shake, tilt: each 0 to 1}", run: ({ actor, do: _do, ...how }) => Object.assign(people[actor].pose, how) },
  walk: { about: "{actor, to: [x, y, z], facing, seconds, steps}", run: ({ actor, to, facing, seconds = 1, steps = 2 }) => { const who = people[actor], from = who.g.position.clone(); who.move = { p: 0, seconds, steps, from, to: new THREE.Vector3(...to), start: who.g.rotation.y, turn: facing === undefined ? who.g.rotation.y : (facing * Math.PI) / 180 }; } },
  ring: { about: "the bell swings, a pale ring runs out over the sea, and it takes years from {actor}: {years}", run: ({ actor, years = 1 }) => ring(people[actor], years) },
  boat: { about: "{boat: 0 to 3, from: [x, z], to: [x, z], seconds}: the tower is at 0, 0 and the open sea is z -20 to -90", run: ({ boat, ...how }) => sail(boat, how) },
  "boat-gone": { about: "{boat}", run: ({ boat }) => { boats[boat].visible = false; } }
};

window.launchclipStage = {
  describe: () => ({
    title: "The Long Bell",
    places: [{ id: "tower", about: "the top of a stone bell tower at night, open to a black sea with rocks in it; a bowl of coals by the wall" }],
    actors: [
      { id: "corin", name: "Corin", about: "the bell keeper: dark hair and a beard that go grey, then white; he bends as he ages", faces: Object.keys(FACES), talks: true },
      { id: "wren", name: "Wren", about: "his apprentice, in a red coat", faces: Object.keys(FACES), talks: true }
    ],
    cues: Object.entries(cues).map(([id, { about }]) => ({ do: id, about }))
  }),
  // boats: [[x, z], …] already out there; an actor may start at an age (0 to 3) and with a pose.
  scene({ actors = {}, boats: afloat = [] }) {
    state.playing = false; state.swing = 0; document.querySelector("#hud").style.display = "none";
    for (const line of state.rings) scene.remove(line); state.rings.length = 0;
    boats.forEach((boat, i) => { boat.visible = false; if (afloat[i]) sail(i, { from: afloat[i] }); });
    for (const [id, who] of Object.entries(people)) {
      const mark = actors[id]; who.g.visible = Boolean(mark); if (!mark) continue;
      place(who, mark.at, mark.facing); who.pose = { ...(mark.pose ?? {}) }; who.age = who.aged = mark.age ?? 0;
      const look = who.look.userData; look.talk = 0; look.blink = 2; Object.assign(look.want, { x: 0, y: 0 }, FACES[mark.face ?? "still"]); Object.assign(look.now, look.want);
    }
  },
  camera({ position, target, fov }) { camera.position.set(...position); camera.lookAt(...target); camera.fov = fov; camera.updateProjectionMatrix(); },
  cue(cue) { cues[cue.do].run(cue); },
  mouth(actor, open) { people[actor].look.userData.talk = open; },
  where(actor) { const who = people[actor]; who.head.getWorldPosition(head); return { feet: who.g.position.toArray(), head: head.toArray() }; },
  draw(on) { show.on = on; }
};
