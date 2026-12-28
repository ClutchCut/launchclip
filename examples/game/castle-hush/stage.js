// The stage: what LaunchClip needs to film Castle Hush. It is loaded into the
// page by LaunchClip and is not part of the game, though it could be.
import { FACES, camera, drop, loose, noise, people, place, pose, show, state, THREE } from "/game.js";

// Where each piece of armour sits when it is on, so a scene can dress him again.
const worn = Object.fromEntries(Object.entries(people.clank.armour).map(([id, piece]) => [id, { parent: piece.parent, at: piece.position.clone(), turn: piece.rotation.clone() }]));
const dress = (id) => { const piece = people.clank.armour[id]; worn[id].parent.add(piece); piece.position.copy(worn[id].at); piece.rotation.copy(worn[id].turn); piece.visible = true; };
const seconds = (cue, usual) => cue.seconds ?? usual;
const head = new THREE.Vector3();

const cues = {
  face: { about: `change a face: {actor, face: ${Object.keys(FACES).join(" | ")}}`, run: ({ actor, face }) => { people[actor].look.userData.want = { ...people[actor].look.userData.want, ...FACES[face] }; } },
  look: { about: "eyes and head: {actor, x: -1 left to 1 right, y: -1 down to 1 up, head: how far the head follows, 0 to 1}", run: ({ actor, x = 0, y = 0, head: follow = 0.5 }) => { const who = people[actor]; Object.assign(who.look.userData.want, { x, y }); pose(who, { turn: x * follow, nod: -y * follow * 0.5 }); } },
  walk: { about: "{actor, to: [x, y, z], seconds, tiptoe?}", run: (cue) => { const who = people[cue.actor]; const from = who.g.position.clone().setY(0), to = new THREE.Vector3(...cue.to); who.move = { p: 0, seconds: seconds(cue, 1), from, to, steps: cue.steps ?? Math.max(2, Math.round(from.distanceTo(to) / (cue.tiptoe ? 0.35 : 0.6))), tiptoe: cue.tiptoe, start: who.g.rotation.y, turn: cue.facing === undefined ? Math.atan2(to.x - from.x, to.z - from.z) : (cue.facing * Math.PI) / 180 }; } },
  turn: { about: "{actor, facing: degrees, seconds}", run: (cue) => { const who = people[cue.actor]; who.move = { p: 0, seconds: seconds(cue, 0.3), start: who.g.rotation.y, turn: (cue.facing * Math.PI) / 180 }; } },
  pose: { about: "hold the body some way: {actor, duck, out, reach, oneleg, tilt, sit: each 0 to 1}", run: ({ actor, do: _do, ...how }) => pose(people[actor], how) },
  shed: { about: `a piece of armour drops off him: {piece: ${Object.keys(worn).join(" | ")}, push, spin}`, loud: true, run: ({ piece, ...how }) => drop(people.clank.armour[piece], how) },
  "pots-down": { about: "the tower of armour he carries comes down", loud: true, run: () => { let i = 0; for (const piece of Object.values(people.clank.armour)) { i += 1; drop(piece, { push: [Math.sin(i * 2.2) * 1.3, 0.6 + i * 0.2, 0.9 + Math.cos(i * 1.7) * 0.7], spin: [4 + i, i * 1.5, 5 - i], bounce: 0.5 }); } } },
  bang: { about: "everybody bangs pots: {on}", loud: true, run: ({ on = true }) => { state.bang = on; } }
};

window.launchclipStage = {
  describe: () => ({
    title: "Castle Hush",
    places: [{ id: "bedroom", about: "the queen's bedroom at night: moonlight, a red rug, a huge bed" }],
    actors: [
      { id: "clank", name: "Clank", about: "a tin knight in armour that comes off, with spotty pink pyjamas under it", faces: Object.keys(FACES), talks: true },
      { id: "wick", name: "Wick", about: "a small page in a nightcap, holding a candle", faces: Object.keys(FACES), talks: true },
      { id: "queen", name: "the Queen", about: "in her bed, crown on, only her head shows", faces: Object.keys(FACES), talks: true }
    ],
    cues: Object.entries(cues).map(([id, { about, loud }]) => ({ do: id, about, ...(loud ? { loud } : {}) }))
  }),
  scene({ actors = {}, wearing = Object.keys(worn), stack = false }) {
    state.playing = false; state.bang = false; state.noise = 0;
    loose.length = 0;
    document.querySelector("#hud").style.display = "none";
    for (const [id, who] of Object.entries(people)) {
      who.g.visible = id in actors; who.pose = {}; who.look.userData.talk = 0; who.look.userData.blink = 1.5;
      who.look.userData.want = { x: 0, y: 0, ...FACES[actors[id]?.face ?? "calm"] }; Object.assign(who.look.userData.now, who.look.userData.want);
      if (actors[id]) { place(who, actors[id].at, actors[id].facing); pose(who, actors[id].pose ?? {}); }
    }
    for (const id of Object.keys(worn)) { dress(id); people.clank.armour[id].visible = wearing.includes(id) || stack; }
    // Or he carries the lot in front of him, one piece on another.
    if (stack) { let y = 1.12; for (const [id, high] of [["chest", 0.62], ["left-boot", 0.4], ["right-boot", 0.4], ["left-pad", 0.24], ["right-pad", 0.24], ["helmet", 0.3]]) { const piece = people.clank.armour[id]; people.clank.g.add(piece); piece.position.set(Math.sin(y * 9) * 0.05, y + high / 2 + (id.includes("boot") ? 0.42 : 0), 0.72); piece.rotation.set(0, y, 0); y += high; } }
  },
  camera({ position, target, fov }) { camera.position.set(...position); camera.lookAt(...target); camera.fov = fov; camera.updateProjectionMatrix(); },
  cue(cue) { cues[cue.do].run(cue); if (cues[cue.do].loud) noise(1); },
  mouth(actor, open) { people[actor].look.userData.talk = open; },
  where(actor) {
    const who = people[actor];
    who.head.getWorldPosition(head);
    const top = head.y + (who.inBed ? 0.7 : 0.55);
    return { feet: who.inBed ? [head.x, head.y - 1.3, head.z] : who.g.position.toArray(), head: [head.x, top - (who.inBed ? 0.6 : 0.5), head.z] };
  },
  draw(on) { show.on = on; }
};
