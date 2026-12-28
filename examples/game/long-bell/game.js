// The Long Bell: a very small game made up for LaunchClip's docs. Boats come
// home across black water, and they can only find the way by the bell. Each
// time it is rung, whoever pulls the rope gives it ten years.
import * as THREE from "three";

const stuff = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });
const mesh = (geometry, material, at = [0, 0, 0], scale = [1, 1, 1]) => {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(...at); part.scale.set(...scale); part.castShadow = part.receiveShadow = true;
  return part;
};
const ball = (r) => new THREE.SphereGeometry(r, 32, 24);
const tube = (a, b, h, sides = 28) => new THREE.CylinderGeometry(a, b, h, sides);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const pill = (r, h) => new THREE.CapsuleGeometry(r, h, 8, 20);
const turned = (points) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 40);
const group = (...parts) => { const g = new THREE.Group(); g.add(...parts); return g; };
const lerp = THREE.MathUtils.lerp;

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.35;
document.body.append(renderer.domElement);
export const scene = new THREE.Scene();
scene.background = new THREE.Color("#0d1a25");
scene.fog = new THREE.FogExp2("#13232f", 0.0125);
export const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 220);
export const state = { t: 0, playing: true, swing: 0, home: 0, rings: [] };

// ---- the sea: black, moving, with rocks in it ------------------------------
const water = new THREE.PlaneGeometry(200, 160, 150, 120); water.rotateX(-Math.PI / 2);
const sea = new THREE.Mesh(water, new THREE.MeshStandardMaterial({ color: "#1b3b4d", roughness: 0.38, metalness: 0.15, flatShading: true }));
sea.position.set(0, -9, -78); sea.receiveShadow = true; scene.add(sea);
const rest = water.attributes.position.array.slice();
const wave = (x, z, t) => Math.sin(x * 0.31 + t * 0.9) * 0.34 + Math.sin(z * 0.42 - t * 1.2 + x * 0.1) * 0.3 + Math.sin((x + z) * 0.9 + t * 1.7) * 0.09;
const rock = stuff("#0a1014", { flatShading: true });
for (let i = 0; i < 26; i += 1) {
  const x = Math.sin(i * 2.4) * (12 + (i * 7) % 30), z = -26 - (i * 11) % 60, high = 1.6 + (i * 5) % 4;
  if (Math.abs(x) < 6) continue;
  const spike = mesh(new THREE.ConeGeometry(1.2 + (i % 3) * 0.6, high * 2, 5), rock, [x, -9 + high * 0.6, z]); spike.rotation.set((i % 5) * 0.08, i, (i % 7) * 0.06 - 0.2); scene.add(spike);
}
const moon = mesh(ball(5), new THREE.MeshBasicMaterial({ color: "#d8e6ea", fog: false }), [-26, 30, -170]); moon.castShadow = false; scene.add(moon);

// Stars, and the moon's path on the water.
const stars = new Float32Array(900); for (let i = 0; i < 300; i += 1) { const a = i * 2.39996, high = 0.06 + ((i * 37) % 100) / 130; stars.set([Math.cos(a) * 180, high * 170, -Math.abs(Math.sin(a)) * 180 - 10], i * 3); }
const sky = new THREE.BufferGeometry(); sky.setAttribute("position", new THREE.BufferAttribute(stars, 3)); scene.add(new THREE.Points(sky, new THREE.PointsMaterial({ color: "#cfe0ea", size: 1.7, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.75 })));

// A ring of the bell, seen: a pale line that runs out over the water.
function ripple() { const line = mesh(new THREE.TorusGeometry(1, 0.011, 6, 120), new THREE.MeshBasicMaterial({ color: "#ffd9a0", transparent: true, opacity: 0.9, fog: false }), [0, -8.3, -12]); line.rotation.x = Math.PI / 2; line.castShadow = false; line.userData.age = 0; scene.add(line); state.rings.push(line); }

// ---- the tower -------------------------------------------------------------
const stone = [stuff("#3b444a"), stuff("#333b41"), stuff("#444d52")];
const floor = mesh(tube(4.2, 4.4, 0.5, 12), stone[1], [0, -0.25, 0]); scene.add(floor);
for (let ring = 0; ring < 14; ring += 1) scene.add(mesh(tube(4.0 + ring * 0.04, 4.05 + ring * 0.04, 0.7, 12), stone[ring % 3], [0, -0.85 - ring * 0.7, 0]));
for (const [x, z] of [[-2.9, -2.4], [2.9, -2.4], [-2.9, 2.4], [2.9, 2.4]]) for (let i = 0; i < 9; i += 1) scene.add(mesh(box(0.72 - (i % 2) * 0.05, 0.6, 0.72 - (i % 2) * 0.05), stone[(i + (x > 0 ? 1 : 0)) % 3], [x, 0.3 + i * 0.61, z]));
// A low wall to lean on, open to the sea.
for (let i = -3; i <= 3; i += 1) scene.add(mesh(box(0.78, 0.7, 0.4), stone[(i + 9) % 3], [i * 0.8, 0.35, -2.9]));
const wood = stuff("#3a2a1d");
scene.add(mesh(box(6.6, 0.42, 0.42), wood, [0, 5.4, 0]), mesh(box(6.6, 0.4, 0.5), stone[0], [0, 5.75, -2.4]), mesh(box(6.6, 0.4, 0.5), stone[0], [0, 5.75, 2.4]), mesh(new THREE.ConeGeometry(4.9, 2.6, 4), stuff("#1d262b"), [0, 7.2, 0]));
scene.children.at(-1).rotation.y = Math.PI / 4;

const bronze = new THREE.MeshStandardMaterial({ color: "#a8763c", roughness: 0.36, metalness: 0.72, side: THREE.DoubleSide });
const bell = group(mesh(turned([[0.12, 0], [0.42, -0.06], [0.56, -0.24], [0.62, -0.7], [0.72, -1.15], [0.95, -1.5], [1.02, -1.62], [0.94, -1.62], [0.66, -1.2], [0.5, -0.3], [0.1, -0.12]]), bronze), mesh(new THREE.TorusGeometry(0.76, 0.03, 8, 48), bronze, [0, -1.22, 0]), mesh(ball(0.17), stuff("#2b2520", { metalness: 0.6, roughness: 0.4 }), [0, -1.62, 0]));
bell.children[1].rotation.x = Math.PI / 2; bell.position.set(0, 5.2, 0); scene.add(bell);
const rope = mesh(tube(0.024, 0.024, 2.9, 8), stuff("#b39a6b"), [0.62, 2.2, 0.1]); scene.add(rope);

scene.add(new THREE.HemisphereLight("#86acbd", "#2a211a", 2.1));
const moonlight = new THREE.DirectionalLight("#a9cddd", 2.6); moonlight.position.set(-9, 13, -14); moonlight.castShadow = true;
moonlight.shadow.mapSize.set(2048, 2048); Object.assign(moonlight.shadow.camera, { left: -8, right: 8, top: 9, bottom: -5, near: 1, far: 50 }); moonlight.shadow.bias = -0.0006; scene.add(moonlight);
const coals = new THREE.PointLight("#ff8a3c", 34, 12, 1.7); coals.position.set(1.7, 1.25, -1.7); coals.castShadow = false; scene.add(coals);
const fire = mesh(ball(0.26), new THREE.MeshBasicMaterial({ color: "#ffb25a" }), [1.7, 0.98, -1.9], [1, 0.6, 1]);
scene.add(fire, mesh(turned([[0.05, 0], [0.36, 0.12], [0.44, 0.34], [0.4, 0.34], [0.3, 0.14]]), stuff("#1a1a1a", { metalness: 0.7, roughness: 0.5, side: THREE.DoubleSide }), [1.7, 0.66, -1.9]), mesh(tube(0.05, 0.12, 0.7), stuff("#1a1a1a"), [1.7, 0.35, -1.9]));

// ---- faces: small deep eyes, a heavy brow, a mouth that can stay shut -------
function face({ skin, brow, size = 1 }) {
  const g = new THREE.Group();
  const eyes = [-1, 1].map((side) => {
    const socket = new THREE.Group(); socket.position.set(side * 0.145 * size, 0.05 * size, 0);
    const white = mesh(ball(0.088 * size), stuff("#e8e2d2", { roughness: 0.3 }), [0, 0, 0], [1.1, 0.9, 0.7]);
    const iris = mesh(ball(0.045 * size), stuff("#2a4650", { roughness: 0.15 }), [0, 0, 0.042 * size], [1, 1, 0.55]);
    const dark = mesh(ball(0.024 * size), new THREE.MeshBasicMaterial({ color: "#06090b" }), [0, 0, 0.066 * size], [1, 1, 0.4]);
    const glint = mesh(ball(0.0095 * size), new THREE.MeshBasicMaterial({ color: "#ffffff" }), [0.014 * size, 0.018 * size, 0.074 * size]);
    const look = group(iris, dark, glint);
    const lids = new THREE.Group(); lids.scale.set(1.12, 0.94, 0.8);
    const upper = mesh(new THREE.SphereGeometry(0.094 * size, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    const lash = mesh(new THREE.TorusGeometry(0.0945 * size, 0.0062 * size, 6, 40), stuff("#1d1512")); lash.rotation.x = Math.PI / 2; upper.add(lash);
    const lower = mesh(new THREE.SphereGeometry(0.0935 * size, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skin); lower.rotation.x = 0.55;
    lids.add(upper, lower); socket.add(white, look, lids);
    const line = mesh(pill(0.02 * size, 0.13 * size), brow, [side * 0.15 * size, 0.165 * size, 0.05 * size]);
    g.add(socket, line);
    return { side, look, upper, lower, line };
  });
  const lip = stuff("#5e2f2c", { roughness: 0.6 });
  const inside = mesh(ball(0.085 * size), stuff("#2a0f10"), [0, -0.205 * size, 0.012 * size], [1, 0.1, 0.5]);
  const arc = 1.5, line = mesh(new THREE.TorusGeometry(0.13 * size, 0.0125 * size, 8, 28, arc), lip, [0, -0.205 * size, 0.045 * size]);
  line.geometry.rotateZ(-Math.PI / 2 - arc / 2); line.geometry.translate(0, 0.115 * size, 0);
  g.add(inside, line);
  const usual = { open: 0.7, brow: 0, slant: 0, curve: -0.15, x: 0, y: 0 };
  g.userData = { now: { ...usual }, want: { ...usual }, talk: 0, blink: 2, draw(dt) {
    const u = g.userData;
    for (const key of Object.keys(u.now)) u.now[key] += ((u.want[key] ?? u.now[key]) - u.now[key]) * Math.min(1, dt * 9);
    u.blink -= dt; const shut = u.want.open > 0.3 && u.blink < 0.13 ? 0 : u.now.open; if (u.blink < 0) u.blink = 2.6 + Math.random() * 3;
    for (const eye of eyes) {
      eye.upper.rotation.x = Math.max(-1.1, -1.1 + (1 - shut) * 1.75); eye.lower.rotation.x = 0.55 - Math.max(0, 0.4 - shut) * 0.9;
      eye.look.position.set(u.now.x * 0.036 * size, u.now.y * 0.03 * size, 0); eye.look.visible = shut > 0.12;
      eye.line.rotation.z = Math.PI / 2 + eye.side * u.now.slant * -0.5; eye.line.position.y = (0.165 + u.now.brow * 0.035) * size;
    }
    inside.scale.set(1 - u.talk * 0.3, 0.1 + u.talk * 0.85, 0.5); inside.visible = u.talk > 0.06;
    line.scale.set(1, inside.visible ? 0.2 : u.now.curve || 0.02, 1);
  } };
  return g;
}
export const FACES = {
  still: { open: 0.7, brow: 0, slant: 0, curve: -0.15 },
  tired: { open: 0.42, brow: -0.1, slant: 0.5, curve: -0.35 },
  hard: { open: 0.55, brow: -0.7, slant: -0.7, curve: -0.3 },
  afraid: { open: 1.15, brow: 0.9, slant: 1, curve: -0.6 },
  grief: { open: 0.5, brow: 0.5, slant: 1.2, curve: -0.9 },
  pain: { open: 0, brow: -0.6, slant: 0.7, curve: -0.8 },
  warm: { open: 0.55, brow: 0.4, slant: 0.4, curve: 0.55 },
  shut: { open: 0, brow: 0, slant: 0.2, curve: 0 }
};

// ---- the people --------------------------------------------------------------
function person({ tall, coat, trim, skin, hair, beard = false }) {
  const g = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(); scene.add(g); g.add(body); body.add(head);
  const cloth = stuff(coat, { side: THREE.DoubleSide }), flesh = stuff(skin, { roughness: 0.75 }), grown = stuff(hair, { roughness: 0.95 });
  body.add(mesh(turned([[0.5, 0], [0.44, 0.35], [0.33, 0.95], [0.3, 1.2], [0.33, 1.38], [0.2, 1.52], [0.1, 1.56]].map(([x, y]) => [x, y * tall])), cloth), mesh(new THREE.TorusGeometry(0.325, 0.035, 8, 32), stuff(trim), [0, 0.98 * tall, 0]));
  body.children.at(-1).rotation.x = Math.PI / 2;
  head.position.y = 1.72 * tall;
  // The jaw and nose make it a face from the side as well.
  const nose = mesh(new THREE.ConeGeometry(0.052, 0.17, 10), flesh, [0, -0.02, 0.3]); nose.rotation.x = -0.32;
  head.add(mesh(ball(0.29), flesh, [0, 0, 0], [0.92, 1.12, 0.95]), nose, mesh(ball(0.05), flesh, [0, -0.075, 0.315]), mesh(ball(0.06), flesh, [-0.27, -0.02, 0]), mesh(ball(0.06), flesh, [0.27, -0.02, 0]));
  const look = face({ skin: flesh, brow: grown }); look.position.set(0, 0.01, 0.222); look.scale.set(0.86, 0.9, 0.9); head.add(look);
  head.add(mesh(new THREE.SphereGeometry(0.315, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.48), grown, [0, 0.055, -0.035], [0.98, 1, 1.02]));
  const locks = group(...Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (0.06 + 0.11 * i) , lock = mesh(pill(0.06, beard ? 0.2 : 0.36), grown, [Math.cos(a) * 0.27, beard ? -0.06 : -0.13, -Math.sin(a) * 0.27 - 0.02]); return lock; })); head.add(locks);
  let chin = null;
  if (beard) { chin = group(mesh(ball(0.2), grown, [0, -0.3, 0.12], [1, 1.05, 0.72]), mesh(ball(0.11), grown, [0, -0.47, 0.15], [1, 1.3, 0.7]), mesh(pill(0.028, 0.12), grown, [-0.075, -0.135, 0.272]), mesh(pill(0.028, 0.12), grown, [0.075, -0.135, 0.272])); chin.children[2].rotation.z = -1.1; chin.children[3].rotation.z = 1.1; head.add(chin); }
  const arms = [-1, 1].map((side) => { const arm = new THREE.Group(); arm.position.set(side * 0.31, 1.33 * tall, 0); arm.add(mesh(pill(0.085, 0.44 * tall), cloth, [0, -0.27 * tall, 0]), mesh(ball(0.082), flesh, [0, -0.58 * tall, 0])); body.add(arm); return arm; });
  return { g, body, head, look, arms, chin, tall, grown, young: new THREE.Color(hair), pose: {}, age: 0, aged: 0, streak: null };
}
export const people = {
  corin: person({ tall: 1.06, coat: "#2f3f49", trim: "#8a6a3a", skin: "#b98a6c", hair: "#2a1c14", beard: true }),
  wren: person({ tall: 0.86, coat: "#6b2f2a", trim: "#caa25c", skin: "#c99b7c", hair: "#4a2413" })
};
const white = new THREE.Color("#dfe3e2");
people.wren.streak = mesh(pill(0.034, 0.26), stuff("#4a2413"), [0.1, 0.27, 0.16]); people.wren.streak.rotation.set(-0.95, 0, 0.3); people.wren.head.add(people.wren.streak);

export function place(who, at, facing = 0) { who.g.position.set(...at); who.g.rotation.y = (facing * Math.PI) / 180; who.move = null; }
const hand = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0), aim = new THREE.Quaternion();
export function act(who, dt) {
  const p = who.pose, ease = Math.min(1, dt * 7), t = state.t;
  if (who.move) { const m = who.move; m.p = Math.min(1, m.p + dt / m.seconds); const e = m.p * m.p * (3 - 2 * m.p); who.g.position.lerpVectors(m.from, m.to, e); who.g.rotation.y = lerp(m.start, m.turn, e); who.g.position.y = m.from.y + Math.abs(Math.sin(e * m.steps * Math.PI)) * 0.03; if (m.p === 1) who.move = null; }
  // Age: grey, then white, then bent.
  who.aged += (who.age - who.aged) * Math.min(1, dt * 1.25);
  const old = who.aged / 3;
  if (who.streak) who.streak.material.color.copy(who.young).lerp(white, Math.min(1, who.aged)); else who.grown.color.copy(who.young).lerp(white, Math.min(1, old * 1.15));
  const bent = who.streak ? 0 : old * 0.3;
  const breathe = Math.sin(t * 1.7 + who.tall * 9) * 0.008;
  who.body.rotation.x += (bent + (p.lean ?? 0) * 0.5 - who.body.rotation.x) * ease;
  who.body.position.y += (-(p.kneel ?? 0) * 0.62 * who.tall - bent * 0.12 - who.body.position.y) * ease;
  who.head.position.y = 1.72 * who.tall + breathe;
  who.head.position.z += (bent * 0.35 - who.head.position.z) * ease;
  who.head.rotation.x += ((p.nod ?? 0) - bent * 0.75 - who.head.rotation.x) * ease;
  who.head.rotation.y += ((p.turn ?? 0) - who.head.rotation.y) * ease;
  who.head.rotation.z += ((p.tilt ?? 0) - who.head.rotation.z) * ease;
  const pull = Math.max(0, p.pull ?? 0), shake = (p.shake ?? 0) * Math.sin(t * 31) * 0.05;
  who.g.updateMatrixWorld(true);
  who.arms.forEach((arm, i) => {
    const holds = Math.max(pull, (i ? p.right : p.left) ?? 0);
    if (holds > 0.4) {
      // The hand goes to the rope itself, and slides down it as they haul.
      hand.set(rope.position.x + bell.rotation.z * 0.05, lerp(1.62, 1.12, p.haul ?? 0) * who.tall - (p.kneel ?? 0) * 0.3 * who.tall + (i ? 0.1 : 0) + shake * 0.4, rope.position.z);
      who.body.worldToLocal(hand).sub(arm.position);
      const far = hand.length(); aim.setFromUnitVectors(down, hand.normalize());
      arm.quaternion.slerp(aim, Math.min(1, dt * 9)); arm.scale.y += (THREE.MathUtils.clamp(far / (0.58 * who.tall), 0.75, 1.45) - arm.scale.y) * ease;
      return;
    }
    arm.scale.y += (1 - arm.scale.y) * ease;
    arm.rotation.x += (shake - bent - arm.rotation.x) * ease; arm.rotation.y -= arm.rotation.y * ease; arm.rotation.z += ((i ? 1 : -1) * 0.09 - arm.rotation.z) * ease;
  });
  who.look.userData.draw(dt);
}

// ---- boats --------------------------------------------------------------------
export const boats = Array.from({ length: 4 }, (_, i) => {
  const hull = mesh(turned([[0, 0], [0.5, 0.08], [0.72, 0.42], [0.66, 0.42], [0.45, 0.14]]), stuff("#2a1f17", { side: THREE.DoubleSide }), [0, 0, 0], [1, 1, 2.3]);
  const lamp = mesh(ball(0.2), new THREE.MeshBasicMaterial({ color: "#ffcf87", fog: false }), [0, 1.75, 0.4]); lamp.castShadow = false;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: "#ffb860", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); halo.scale.setScalar(6.5); halo.position.copy(lamp.position);
  const g = group(hull, mesh(tube(0.05, 0.06, 1.8, 8), wood, [0, 0.9, 0.4]), lamp, halo, ...[-0.5, 0.2, 0.9].map((z) => mesh(pill(0.19, 0.4), stuff("#1b2126"), [0, 0.62, z - 0.3]))); g.scale.setScalar(1.35);
  g.visible = false; g.userData = { from: new THREE.Vector3(), to: new THREE.Vector3(), p: 0, seconds: 0, n: i }; scene.add(g); return g;
});
function glow() { const c = document.createElement("canvas"); c.width = c.height = 128; const d = c.getContext("2d"), fade = d.createRadialGradient(64, 64, 2, 64, 64, 64); fade.addColorStop(0, "rgba(255,255,255,.9)"); fade.addColorStop(0.25, "rgba(255,255,255,.28)"); fade.addColorStop(1, "rgba(255,255,255,0)"); d.fillStyle = fade; d.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); }
export function sail(i, { from, to, seconds = 0 }) { const b = boats[i], u = b.userData; b.visible = true; if (from) u.from.set(from[0], 0, from[1]); else u.from.set(b.position.x, 0, b.position.z); u.to.set(...(to ? [to[0], 0, to[1]] : u.from.toArray())); u.seconds = seconds; u.p = seconds ? 0 : 1; if (!seconds) b.rotation.y = Math.atan2(-u.to.x, 20); }

export function ring(who, years = 1) { state.swing = 1; ripple(); if (who) who.age += years; }

export function world(dt) {
  const t = state.t, spots = water.attributes.position;
  for (let i = 0; i < spots.count; i += 1) spots.setY(i, wave(rest[i * 3], rest[i * 3 + 2] - 78, t));
  spots.needsUpdate = true;
  state.swing = Math.max(0, state.swing - dt * 0.24);
  bell.rotation.z = Math.sin(t * 4.4) * 0.62 * state.swing ** 1.3;
  bell.children[2].position.x = -Math.sin(t * 4.4 - 0.5) * 0.5 * state.swing;
  rope.position.y = 2.2 + bell.rotation.z * 0.45; rope.rotation.z = bell.rotation.z * 0.08;
  coals.intensity = 32 + Math.sin(t * 13) * 2.5 + Math.sin(t * 7.3) * 3;
  for (const line of [...state.rings]) { const u = line.userData; u.age += dt; line.scale.set(2 + u.age * 19, 2 + u.age * 19, 5); line.material.opacity = Math.max(0, 0.95 - u.age * 0.2); if (u.age > 4.5) { scene.remove(line); state.rings.splice(state.rings.indexOf(line), 1); } }
  for (const b of boats) if (b.visible) {
    const u = b.userData; if (u.p < 1 && u.seconds) { u.p = Math.min(1, u.p + dt / u.seconds); const e = u.p * u.p * (3 - 2 * u.p); b.position.x = lerp(u.from.x, u.to.x, e); b.position.z = lerp(u.from.z, u.to.z, e); b.rotation.y += (Math.atan2(u.to.x - u.from.x, u.to.z - u.from.z) - b.rotation.y) * Math.min(1, dt * 1.5); } else { b.position.x = u.to.x; b.position.z = u.to.z; }
    b.position.y = -9 + wave(b.position.x, b.position.z, t) + 0.1; b.rotation.z = Math.sin(t * 1.3 + u.n) * 0.09; b.rotation.x = Math.sin(t * 1.1 + u.n * 2) * 0.05;
  }
}

// ---- the little game ------------------------------------------------------------
place(people.corin, [0.15, 0, 0.35], 180); place(people.wren, [-1.3, 0, 0.4], 160);
let next = 2, sunk = 0;
addEventListener("keydown", (event) => { if (event.key !== " " || !state.playing || people.corin.age >= 6 || state.swing > 0.5) return; ring(people.corin, 1); const b = boats.find((one) => one.visible && one.position.z < -20); if (b) { sail(b.userData.n, { to: [0, -7], seconds: 5 }); b.userData.saved = true; } });
function play(dt) {
  next -= dt;
  if (next < 0) { const b = boats.find((one) => !one.visible); if (b) { b.userData.saved = false; sail(b.userData.n, { from: [Math.sin(state.t * 3) * 14, -70], to: [Math.sin(state.t * 5) * 22, -30], seconds: 12 }); } next = 6; }
  for (const b of boats) if (b.visible && b.userData.p === 1) { if (b.userData.saved) state.home += 1; else sunk += 1; b.visible = false; }
  document.querySelector("#tally").textContent = `home ${state.home} · lost ${sunk}`;
  camera.position.set(2.6, 3.4, 7.2); camera.lookAt(-0.3, 0.6, -10);
}
let last = performance.now();
export function size() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener("resize", size); size();
export const show = { on: true };
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now; state.t += dt;
  if (state.playing) play(dt);
  world(dt);
  for (const who of Object.values(people)) act(who, dt);
  if (show.on) renderer.render(scene, camera);
}
requestAnimationFrame(frame);
export { THREE, bell };
