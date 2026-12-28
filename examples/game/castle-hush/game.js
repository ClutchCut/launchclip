// Castle Hush: a very small game made up for LaunchClip's docs. You are a tin
// knight. Cross the queen's bedroom without waking her. You will not manage it.
import * as THREE from "three";

const toon = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });
const tin = (color = "#aeb9cc") => new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.55 });
const mesh = (geometry, material, at = [0, 0, 0], scale = [1, 1, 1]) => {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(...at); part.scale.set(...scale); part.castShadow = part.receiveShadow = true;
  return part;
};
const ball = (r) => new THREE.SphereGeometry(r, 32, 24);
const tube = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 32);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const pill = (r, h) => new THREE.CapsuleGeometry(r, h, 8, 20);
const group = (...parts) => { const g = new THREE.Group(); g.add(...parts); return g; };

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
document.body.append(renderer.domElement);
export const scene = new THREE.Scene();
scene.background = new THREE.Color("#0d1030");
scene.fog = new THREE.Fog("#141845", 14, 34);
export const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);

// ---- the bedroom -------------------------------------------------------
const room = new THREE.Group();
scene.add(room);
const floorA = toon("#6b4a78"), floorB = toon("#5b3d69");
for (let x = -7; x <= 7; x += 1) for (let z = -5; z <= 6; z += 1) room.add(mesh(box(1.46, 0.2, 1.46), (x + z) % 2 ? floorA : floorB, [x * 1.5, -0.1, z * 1.5]));
const stone = [toon("#4d5b94"), toon("#465389"), toon("#54639f")];
for (let row = 0; row < 9; row += 1) for (let i = -8; i <= 8; i += 1) {
  const x = i * 1.5 + (row % 2) * 0.75;
  if (Math.abs(x - 3.6) < 1.25 && row > 2 && row < 7) continue;
  room.add(mesh(box(1.44, 0.94, 0.5), stone[(i * 7 + row * 3 + 99) % 3], [x, row * 1 + 0.5, -5.2]));
}
const moon = mesh(ball(1.1), new THREE.MeshBasicMaterial({ color: "#fff3c4" }), [4.3, 6.2, -14]);
room.add(moon, mesh(box(2.9, 0.2, 0.9), toon("#8b97cf"), [3.6, 2.95, -5]), mesh(box(0.12, 4, 0.12), toon("#2c3465"), [3.6, 5, -5.2]));
room.add(mesh(box(3.6, 0.05, 7), toon("#c4425d"), [-1.2, 0.02, 1.5]), mesh(box(3.2, 0.06, 6.6), toon("#dd5a6e"), [-1.2, 0.025, 1.5]));

// The side wall, a tapestry and a torch, so the room has a corner to be in.
for (let row = 0; row < 9; row += 1) for (let i = -3; i <= 5; i += 1) room.add(mesh(box(0.5, 0.94, 1.44), stone[(i * 5 + row * 3 + 99) % 3], [-6.4, row + 0.5, i * 1.5 + (row % 2) * 0.75]));
room.add(mesh(box(2.2, 3.4, 0.08), toon("#c98a3c"), [-3, 4.1, -4.88]), mesh(box(1.8, 3, 0.1), toon("#2f7f86"), [-3, 4.1, -4.86]), mesh(ball(0.55), toon("#f3cf6b"), [-3, 4.4, -4.8], [1, 1, 0.2]));
const torch = new THREE.PointLight("#ff9a4a", 22, 11, 1.7); torch.position.set(-0.4, 4.3, -4.1);
room.add(torch, mesh(tube(0.09, 0.06, 0.7), toon("#5a3422"), [-0.4, 3.6, -4.7]), mesh(ball(0.17), new THREE.MeshBasicMaterial({ color: "#ffc061" }), [-0.4, 4.1, -4.65], [1, 1.6, 1]));

// ---- faces -------------------------------------------------------------
// Two eyes with lids and brows and a mouth that opens: enough to read across a phone.
function face({ size = 1, iris = "#2b2140", skin = "#f2b98f", brow = "#5a3524", lip = "#7a2438" } = {}) {
  const g = new THREE.Group();
  const eyes = [-1, 1].map((side) => {
    const white = mesh(ball(0.17 * size), new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.25 }), [side * 0.2 * size, 0.06 * size, 0], [1, 1.18, 0.55]);
    const pupil = mesh(ball(0.085 * size), new THREE.MeshStandardMaterial({ color: iris, roughness: 0.15 }), [side * 0.2 * size, 0.06 * size, 0.075 * size], [1, 1.1, 0.5]);
    const shine = mesh(ball(0.026 * size), new THREE.MeshBasicMaterial({ color: "#ffffff" }), [side * 0.2 * size + 0.03 * size, 0.1 * size, 0.118 * size]);
    // The lid turns inside the eye's own shape, so it still covers the eye when it is shut; its edge is the line of lashes.
    const socket = new THREE.Group(); socket.position.set(side * 0.2 * size, 0.06 * size, 0); socket.scale.set(1, 1.18, 0.66);
    const lid = mesh(new THREE.SphereGeometry(0.182 * size, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), toon(skin));
    const lash = mesh(new THREE.TorusGeometry(0.184 * size, 0.017 * size, 8, 48), toon("#3b2430")); lash.rotation.x = Math.PI / 2;
    lid.add(lash); lid.userData.lash = lash; socket.add(lid);
    const line = mesh(pill(0.03 * size, 0.2 * size), toon(brow), [side * 0.2 * size, 0.32 * size, 0.06 * size]);
    g.add(white, pupil, shine, socket, line);
    return { side, white, pupil, shine, lid, line };
  });
  const mouth = mesh(ball(0.12 * size), new THREE.MeshStandardMaterial({ color: lip, roughness: 0.6 }), [0, -0.25 * size, 0.03 * size], [1, 0.2, 0.4]);
  const tongue = mesh(ball(0.07 * size), toon("#ff8f9d"), [0, -0.3 * size, 0.055 * size], [1, 0.4, 0.4]);
  // A shut mouth is a line that turns up or down.
  const arc = 2.2, smile = mesh(new THREE.TorusGeometry(0.17 * size, 0.024 * size, 8, 32, arc), mouth.material, [0, -0.25 * size, 0.05 * size]);
  smile.geometry.rotateZ(-Math.PI / 2 - arc / 2); smile.geometry.translate(0, 0.13 * size, 0);
  g.add(mouth, tongue, smile);
  // open: lids up (1) or down (0); brow: height; slant: + worried, - cross; smile: mouth width; curve: + smile, - frown
  g.userData = { now: { open: 0.85, brow: 0, slant: 0, smile: 1, curve: 0, x: 0, y: 0 }, want: { open: 0.85, brow: 0, slant: 0, smile: 1, curve: 0, x: 0, y: 0 }, talk: 0, blink: 1.4 };
  g.userData.draw = (dt) => {
    const u = g.userData;
    for (const key of Object.keys(u.now)) u.now[key] += ((u.want[key] ?? u.now[key]) - u.now[key]) * Math.min(1, dt * 16);
    u.blink -= dt;
    const shut = u.want.open > 0.4 && u.blink < 0.12 ? 0 : u.now.open;
    if (u.blink < 0) u.blink = 2.2 + Math.random() * 2;
    for (const eye of eyes) {
      eye.lid.rotation.x = Math.max(-1.25, -1.2 + (1 - shut) * 2.35);
      eye.shine.visible = shut > 0.25; eye.pupil.visible = shut > 0.12;
      // Wide open, the lash line would frown, so it sinks into the lid as the eye opens.
      eye.lid.userData.lash.scale.setScalar(1 - 0.12 * Math.min(1, Math.max(0, (shut - 0.6) / 0.3)));
      const wide = 1 + Math.max(0, u.now.open - 1) * 0.6;
      eye.white.scale.set(wide, 1.18 * wide, 0.55);
      eye.pupil.position.x = eye.side * 0.2 * size + u.now.x * 0.07 * size; eye.pupil.position.y = (0.06 + u.now.y * 0.07) * size;
      eye.shine.position.x = eye.pupil.position.x + 0.03 * size; eye.shine.position.y = eye.pupil.position.y + 0.04 * size;
      eye.line.rotation.z = Math.PI / 2 + eye.side * u.now.slant * -0.5;
      eye.line.position.y = (0.32 + u.now.brow * 0.055) * size;
    }
    const o = Math.max(u.talk, u.want.gape ?? 0);
    mouth.scale.set(u.now.smile * (1 - o * 0.25), 0.2 + o * 1.15, 0.4);
    tongue.visible = o > 0.25;
    smile.visible = o < 0.12 && Math.abs(u.now.curve) > 0.2; mouth.visible = !smile.visible;
    smile.scale.set(0.75 + u.now.smile * 0.2, u.now.curve, 1);
    tongue.scale.set(1, 0.3 + o * 0.5, 0.4);
  };
  return g;
}
export const FACES = {
  calm: { open: 0.8, brow: 0, slant: 0, smile: 1, gape: 0, curve: 0.4 },
  sure: { open: 0.55, brow: 0.5, slant: 0, smile: 1.5, gape: 0, curve: 1 },
  wince: { open: 0, brow: -0.4, slant: 0.9, smile: 1.5, gape: 0, curve: -0.9 },
  shock: { open: 1.5, brow: 1.7, slant: 0.4, smile: 0.7, gape: 0.7, curve: 0 },
  worry: { open: 1.1, brow: 0.8, slant: 1.1, smile: 0.7, gape: 0, curve: -0.7 },
  flat: { open: 0.45, brow: -0.2, slant: -0.1, smile: 0.9, gape: 0, curve: 0 },
  cross: { open: 0.75, brow: -0.8, slant: -1.1, smile: 0.8, gape: 0, curve: -0.8 },
  joy: { open: 0.95, brow: 1.1, slant: 0.2, smile: 1.7, gape: 0.6, curve: 1.2 },
  asleep: { open: 0, brow: 0.1, slant: 0.2, smile: 0.8, gape: 0, curve: 0.4 },
  bliss: { open: 0, brow: 0.8, slant: 0.4, smile: 1.7, gape: 0, curve: 1.1 }
};

// ---- the people --------------------------------------------------------
const pyjama = toon("#ff9fb6"), skin = toon("#f2b98f");
function knight() {
  const body = group(mesh(pill(0.42, 0.45), pyjama, [0, 0.95, 0]));
  for (let i = 0; i < 14; i += 1) { const a = i * 2.4, y = 0.62 + (i % 5) * 0.17; body.add(mesh(ball(0.055), toon("#ffffff"), [Math.sin(a) * 0.4, y, Math.cos(a) * 0.4], [1, 1, 0.5])); }
  const head = group(mesh(ball(0.46), skin, [0, 0, 0], [1, 0.96, 0.95]), mesh(ball(0.09), toon("#e79a76"), [0, -0.06, 0.46]));
  for (const x of [-0.42, 0.42]) head.add(mesh(ball(0.1), skin, [x, 0, 0]));
  for (let i = 0; i < 5; i += 1) head.add(mesh(new THREE.ConeGeometry(0.09, 0.26, 10), toon("#b5522f"), [(i - 2) * 0.12, 0.47 - Math.abs(i - 2) * 0.05, 0]));
  const look = face({ size: 0.92 }); look.position.set(0, 0.02, 0.38); head.add(look); head.position.y = 1.78;
  const limb = (x, y, long, r = 0.13, material = pyjama) => { const g = group(mesh(pill(r, long), material, [0, -long / 2, 0])); g.position.set(x, y, 0); return g; };
  const arms = [limb(-0.47, 1.28, 0.5), limb(0.47, 1.28, 0.5)]; arms.forEach((arm) => arm.add(mesh(ball(0.15), skin, [0, -0.62, 0])));
  const legs = [limb(-0.2, 0.62, 0.3, 0.15), limb(0.2, 0.62, 0.3, 0.15)]; legs.forEach((leg) => leg.add(mesh(ball(0.2), toon("#7ec8e3"), [0, -0.48, 0.07], [0.9, 0.6, 1.3])));
  // The armour: each piece can come off by itself.
  const plume = mesh(pill(0.09, 0.42), toon("#ff5a5f"), [0, 0.68, -0.12]); plume.rotation.x = -0.5;
  const helmet = group(mesh(new THREE.SphereGeometry(0.55, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.5), tin(), [0, 0.02, 0]), mesh(new THREE.TorusGeometry(0.54, 0.05, 12, 40), tin("#d8b25a"), [0, 0.04, 0]), plume);
  helmet.children[1].rotation.x = Math.PI / 2; helmet.position.set(0, 0.27, -0.05); helmet.rotation.x = -0.14; head.add(helmet);
  const chest = group(mesh(tube(0.5, 0.46, 0.62), tin(), [0, 0, 0]), mesh(new THREE.TorusGeometry(0.47, 0.045, 10, 36), tin("#d8b25a"), [0, -0.3, 0]), mesh(ball(0.1), tin("#d8b25a"), [0, 0.05, 0.47]));
  chest.children[1].rotation.x = Math.PI / 2; chest.position.y = 1.08; body.add(chest);
  const pads = [-1, 1].map((side) => { const pad = mesh(new THREE.SphereGeometry(0.26, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), tin(), [side * 0.5, 1.33, 0], [1, 0.9, 1.1]); pad.rotation.z = side * -0.5; body.add(pad); return pad; });
  const boots = legs.map((leg) => { const boot = group(mesh(tube(0.21, 0.23, 0.3), tin(), [0, -0.36, 0]), mesh(ball(0.25), tin(), [0, -0.5, 0.12], [0.95, 0.62, 1.35])); leg.add(boot); return boot; });
  const g = group(body, head, ...arms, ...legs);
  return { g, body, head, arms, legs, look, tall: 2.3, armour: { helmet, chest, "left-pad": pads[0], "right-pad": pads[1], "left-boot": boots[0], "right-boot": boots[1] } };
}
function page() {
  const gown = toon("#5fb3a1");
  const body = group(mesh(tube(0.2, 0.42, 0.85), gown, [0, 0.52, 0]), mesh(ball(0.2), gown, [0, 0.93, 0]));
  const head = group(mesh(ball(0.4), toon("#8a5a3c"), [0, 0, 0], [1, 0.96, 0.95]), mesh(ball(0.07), toon("#70462d"), [0, -0.06, 0.39]));
  const look = face({ size: 0.84, skin: "#8a5a3c", brow: "#2a1710" }); look.position.set(0, 0.02, 0.33); head.add(look); head.position.y = 1.32;
  const cap = group(mesh(new THREE.SphereGeometry(0.43, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.45), toon("#f5e4a8"), [0, 0.04, -0.03]), mesh(new THREE.ConeGeometry(0.22, 0.62, 20), toon("#f5e4a8"), [0.16, 0.56, -0.08]), mesh(ball(0.1), toon("#ffffff"), [0.34, 0.84, -0.08])); cap.children[1].rotation.z = -0.5; head.add(cap);
  const arm = (x) => { const g = group(mesh(pill(0.085, 0.3), gown, [0, -0.17, 0]), mesh(ball(0.1), toon("#8a5a3c"), [0, -0.4, 0])); g.position.set(x, 0.92, 0); return g; };
  const arms = [arm(-0.27), arm(0.27)];
  return { g: group(body, head, ...arms), body, head, arms, legs: [], look, tall: 1.75 };
}
function queen() {
  // She only exists from the covers up, propped on her pillow, bed and all.
  const wood = toon("#8a4b32"), gold = tin("#e0b957");
  const bed = group(mesh(box(4.4, 0.8, 3), wood, [0, 0.4, 0]), mesh(box(0.35, 3.4, 3.3), wood, [-2.2, 1.7, 0]), mesh(box(4.2, 0.5, 2.8), toon("#fff4e0"), [0.05, 1, 0]));
  for (const z of [-1.55, 1.55]) bed.add(mesh(ball(0.26), gold, [-2.2, 3.5, z]), mesh(ball(0.2), gold, [2.1, 1, z]));
  const cover = mesh(ball(1.5), toon("#7b5cd6"), [0.75, 1.05, 0], [1.05, 0.5, 0.92]);
  const pillow = mesh(ball(0.95), toon("#ffffff"), [-1.55, 1.75, 0], [0.42, 0.75, 1.15]);
  const head = group(mesh(ball(0.62), toon("#f6c9a8"), [0, 0, 0], [1, 1, 0.95]), mesh(ball(0.12), toon("#ea9c84"), [0, -0.1, 0.6]));
  for (let i = 0; i < 9; i += 1) { const a = (i / 8) * Math.PI; head.add(mesh(ball(0.24), toon("#e9e4f4"), [Math.cos(a) * 0.6, Math.sin(a) * 0.52 + 0.06, -0.12])); }
  const crown = group(mesh(tube(0.3, 0.27, 0.16), gold, [0, 0, 0])); for (let i = 0; i < 6; i += 1) crown.add(mesh(ball(0.075), gold, [Math.sin(i * 1.047) * 0.29, 0.14, Math.cos(i * 1.047) * 0.29])); crown.position.set(0.1, 0.68, 0); crown.rotation.z = -0.16; head.add(crown);
  const look = face({ size: 1.3, skin: "#f6c9a8", brow: "#cfc6e6", iris: "#3c5a8a" }); look.position.set(0, 0.02, 0.5); head.add(look);
  head.position.set(-1.05, 1.95, 0.1); head.rotation.y = 0.5;
  return { g: group(bed, cover, pillow, head), body: cover, head, arms: [], legs: [], look, tall: 2.6, inBed: true };
}
export const people = { clank: knight(), wick: page(), queen: queen() };
for (const [id, person] of Object.entries(people)) {
  person.id = id; person.move = null; person.pose = {}; person.homes = [person.head.position.clone(), person.head.rotation.clone()];
  scene.add(person.g);
}
// A pan and a ladle each, for when quiet is not wanted.
for (const who of [people.clank, people.wick]) who.pots = who.arms.map((arm, i) => {
  const small = who === people.wick ? 0.72 : 1, y = small === 1 ? -0.68 : -0.44;
  const pot = i ? group(mesh(pill(0.045, 0.6), tin("#d8b25a"), [0, -0.3, 0]), mesh(ball(0.15), tin("#d8b25a"), [0, -0.66, 0], [1, 0.7, 1])) : group(mesh(tube(0.36, 0.3, 0.26), tin(), [0, -0.34, 0]), mesh(pill(0.04, 0.4), tin("#8a93a8"), [0, -0.05, 0]));
  pot.position.set(0, y, 0); pot.scale.setScalar(small); pot.visible = false; arm.add(pot); return pot;
});
const candle = new THREE.PointLight("#ffb45e", 3.5, 8, 1.6); candle.position.set(0.15, 0.95, 0.6);
const stick = group(mesh(tube(0.05, 0.05, 0.22), toon("#fff4d6"), [0, 0.08, 0]), mesh(tube(0.16, 0.16, 0.03), tin("#d8b25a"), [0, -0.04, 0]), mesh(ball(0.055), new THREE.MeshBasicMaterial({ color: "#ffe9a8", toneMapped: false }), [0, 0.25, 0], [1, 1.7, 1]));
stick.position.set(0, -0.42, 0.1); people.wick.arms[1].add(stick); people.wick.g.add(candle);
scene.add(new THREE.HemisphereLight("#8ea2ff", "#59325e", 1.5));
const moonlight = new THREE.DirectionalLight("#b9c8ff", 2.6); moonlight.position.set(5, 9, 5); moonlight.castShadow = true;
moonlight.shadow.mapSize.set(1536, 1536); Object.assign(moonlight.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 }); moonlight.shadow.bias = -0.0006; moonlight.shadow.normalBias = 0.04;
const warm = new THREE.DirectionalLight("#ffb27a", 1.3); warm.position.set(-6, 4, 6);
scene.add(moonlight, warm);

// ---- things that fall ----------------------------------------------------
// Loose things have a place, a speed and a spin, and bounce on the floor.
export const loose = [];
export function drop(thing, { push = [0, 1.5, 1], spin = [4, 1, 3], bounce = 0.42, floor = 0.16 } = {}) {
  scene.attach(thing);
  loose.push({ thing, v: new THREE.Vector3(...push), spin: new THREE.Vector3(...spin), bounce, floor });
}
function fall(dt) {
  for (const it of loose) {
    it.v.y -= 12 * dt;
    it.thing.position.addScaledVector(it.v, dt);
    it.thing.rotation.x += it.spin.x * dt; it.thing.rotation.y += it.spin.y * dt; it.thing.rotation.z += it.spin.z * dt;
    if (it.thing.position.y < it.floor) {
      it.thing.position.y = it.floor;
      if (Math.abs(it.v.y) > 0.8) noise(Math.min(1, Math.abs(it.v.y) / 6));
      it.v.y = Math.abs(it.v.y) > 0.8 ? -it.v.y * it.bounce : 0;
      it.v.x *= 0.72; it.v.z *= 0.72; it.spin.multiplyScalar(0.62);
    }
  }
}

// ---- moving --------------------------------------------------------------
export const smooth = (p) => { const q = Math.min(1, Math.max(0, p)); return q * q * (3 - 2 * q); };
export const state = { t: 0, noise: 0, playing: true, bang: false };
export function noise(amount) { state.noise = Math.min(1, state.noise + amount); }
export function place(person, at, facing = 0) { person.g.position.set(...at); person.g.rotation.y = (facing * Math.PI) / 180; person.facing = person.g.rotation.y; person.move = null; }
export function pose(person, wanted) { Object.assign(person.pose, wanted); }

function act(person, dt) {
  const { t } = state;
  const m = person.move;
  let stride = 0;
  if (m) {
    m.p += dt / m.seconds;
    const p = smooth(m.p);
    if (m.to) { person.g.position.lerpVectors(m.from, m.to, m.tiptoe ? Math.min(1, m.p) : p); stride = Math.sin(m.p * m.steps * Math.PI); person.g.position.y = m.from.y + Math.abs(stride) * (m.tiptoe ? 0.1 : 0.06); }
    if (m.turn !== undefined) person.g.rotation.y = m.start + (m.turn - m.start) * smooth(m.p * (m.to ? 3 : 1));
    if (m.p >= 1) { person.move = null; person.facing = person.g.rotation.y; person.g.position.y = m.to?.y ?? person.g.position.y; }
  }
  const p = person.pose, ease = Math.min(1, dt * 14), breathe = Math.sin(t * (person.inBed ? 1.6 : 2.6) + person.tall);
  const [homeAt, homeTurn] = person.homes;
  person.head.position.y += (homeAt.y + (p.duck ?? 0) * -0.22 + breathe * 0.012 + (person.inBed && !p.awake ? breathe * 0.05 : 0) + (p.sit ?? 0) * 0.45 - person.head.position.y) * ease;
  person.head.rotation.x += ((p.nod ?? 0) - person.head.rotation.x) * ease;
  person.head.rotation.y += (homeTurn.y + (p.turn ?? 0) - person.head.rotation.y) * ease;
  person.head.rotation.z += ((p.tilt ?? 0) + (person.inBed && !p.awake ? 0.18 : 0) - person.head.rotation.z) * ease;
  person.pots?.forEach((pot) => { pot.visible = state.bang; });
  const bang = state.bang && !person.inBed ? Math.sin(t * 19 + person.tall) : 0;
  person.arms.forEach((arm, i) => {
    const side = i ? 1 : -1;
    arm.rotation.x += ((bang ? -1.7 + bang * side * 0.5 : (p.reach ?? 0) * -1.5 + stride * side * 0.5) - arm.rotation.x) * ease;
    arm.rotation.z += ((p.out ?? 0) * side * 1.2 + side * (bang ? -0.35 + bang * side * 0.25 : 0.12) - arm.rotation.z) * ease;
  });
  // Whatever the arm does, the candle stays upright.
  if (person === people.wick) stick.rotation.set(-person.arms[1].rotation.x, 0, -person.arms[1].rotation.z);
  person.legs.forEach((leg, i) => {
    // A foot swings: slow to start, then down with its own weight.
    const to = stride * (i ? 1 : -1) * 0.75 + (i === 1 ? (p.oneleg ?? 0) * -1.1 : 0);
    const step = Math.min(dt, 0.03);
    leg.userData.speed = (leg.userData.speed ?? 0) + ((to - leg.rotation.x) * 420 - (leg.userData.speed ?? 0) * 38) * step;
    leg.rotation.x += leg.userData.speed * step;
  });
  if (person.inBed) person.body.scale.y = 0.5 + breathe * 0.025;
  if (bang) person.g.position.y = Math.abs(Math.sin(t * 9.5 + person.tall)) * 0.16; else if (!m && person.g.position.y > 0) person.g.position.y = 0;
  person.look.userData.draw(dt);
}

// ---- the little game -------------------------------------------------------
const keys = new Set();
addEventListener("keydown", (event) => keys.add(event.key));
addEventListener("keyup", (event) => keys.delete(event.key));
place(people.queen, [2.6, 0, -2.6]); people.queen.look.userData.want = { ...FACES.asleep };
place(people.clank, [-4, 0, 3], 60); place(people.wick, [-5.2, 0, 1.6], 60);
function play(dt) {
  const { clank, queen: her } = people;
  const x = keys.has("ArrowRight") - keys.has("ArrowLeft"), z = keys.has("ArrowDown") - keys.has("ArrowUp");
  if ((x || z) && !clank.move) {
    const to = clank.g.position.clone().add(new THREE.Vector3(x * 0.6, 0, z * 0.6));
    clank.move = { p: 0, seconds: 0.4, from: clank.g.position.clone().setY(0), to: to.setY(0), steps: 2, start: clank.g.rotation.y, turn: Math.atan2(x, z) };
    noise(0.07);
    const left = Object.entries(clank.armour).filter(([, piece]) => piece.parent !== scene);
    if (left.length && Math.random() < 0.06) drop(left[0][1]);
  }
  state.noise = Math.max(0, state.noise - dt * 0.16);
  document.querySelector("#noise i").style.width = `${state.noise * 100}%`;
  her.look.userData.want = { ...(state.noise > 0.95 ? FACES.shock : FACES.asleep) };
  camera.position.set(clank.g.position.x - 1.5, 5.4, clank.g.position.z + 8.5); camera.lookAt(clank.g.position.x + 1, 1.2, clank.g.position.z - 1);
}

let last = performance.now();
export function size() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener("resize", size); size();
export const show = { on: true };
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now; state.t += dt;
  if (state.playing) play(dt);
  for (const person of Object.values(people)) act(person, dt);
  fall(dt);
  if (show.on) renderer.render(scene, camera);
}
requestAnimationFrame(frame);
export { THREE };
