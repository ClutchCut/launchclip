// Last Stop: a very small game made up for LaunchClip's docs. You are the only
// bus on a little planet where it rains meteors. Pick up whoever is waiting.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export { THREE };
const paint = (color, more = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3, ...more });
const matt = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
const lit = (color) => new THREE.MeshBasicMaterial({ color });
const part = (geometry, material, at = [0, 0, 0], scale = [1, 1, 1], turn = [0, 0, 0]) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...at); mesh.scale.set(...scale); mesh.rotation.set(...turn);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};
const ball = (r) => new THREE.SphereGeometry(r, 48, 32);
const block = (x, y, z, r = 0.1) => new RoundedBoxGeometry(x, y, z, 6, r);
const tube = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 40);
const group = (...parts) => { const g = new THREE.Group(); g.add(...parts); return g; };

export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.body.append(renderer.domElement);
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
scene.fog = new THREE.Fog("#c9608c", 40, 210);

// ---- the planet --------------------------------------------------------
const ROUND = 90;
/** The height of the ground: the planet is small, so the road falls away. */
export const ground = (x, z) => Math.sqrt(Math.max(0, ROUND ** 2 - x ** 2 - z ** 2)) - ROUND;
const chance = (() => { let seed = 7; return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; })();
scene.add(part(new THREE.SphereGeometry(ROUND, 160, 120), matt("#7a4a9e"), [0, -ROUND, 0]));
const road = new THREE.BufferGeometry();
{
  const at = [], faces = [];
  for (let i = 0; i <= 160; i += 1) { const z = 60 - i; for (const x of [-2.3, 2.3]) at.push(x, ground(x, z) + 0.07, z); if (i) { const k = i * 2; faces.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
  road.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); road.setIndex(faces); road.computeVertexNormals();
}
scene.add(part(road, matt("#4a3a6e")));
for (let z = -56; z < 56; z += 4) scene.add(part(block(0.16, 0.04, 1.6, 0.02), matt("#ffd98a"), [0, ground(0, z) + 0.08, z], [1, 1, 1], [z / ROUND, 0, 0]));
const rock = new THREE.IcosahedronGeometry(1, 2);
for (let i = 0; i < 150; i += 1) {
  const x = (3.6 + chance() ** 1.6 * 46) * (i % 2 ? 1 : -1), z = 40 - chance() * 105, size = 0.15 + chance() ** 3 * (Math.abs(x) > 10 ? 4 : 0.7);
  scene.add(part(rock, matt(["#8d57b5", "#6b3f8d", "#a5639f"][i % 3]), [x, ground(x, z), z], [size * 1.2, size * (0.6 + chance()), size], [0, chance() * 6, chance() * 0.4]));
  if (i % 3 === 0) { const y = 0.5 + chance() * 1.1, px = x * 0.8 + 1.2 * Math.sign(x), pz = z + 1.5; scene.add(part(tube(0.05, 0.09, y), matt("#3f8f84"), [px, ground(px, pz) + y / 2, pz]), part(ball(0.2 + chance() * 0.3), matt(i % 2 ? "#ff8f6b" : "#ffd36b"), [px, ground(px, pz) + y, pz], [1, 0.8, 1])); }
}
const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: "varying vec3 p; void main() { p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: "varying vec3 p; void main() { float h = clamp(p.y * 1.5 + 0.12, 0.0, 1.0); vec3 c = mix(vec3(1.0, 0.36, 0.26), mix(vec3(0.55, 0.14, 0.42), vec3(0.05, 0.03, 0.18), smoothstep(0.25, 0.8, h)), smoothstep(0.0, 0.32, h)); gl_FragColor = vec4(c, 1.0); }"
}));
scene.add(sky);
const giant = group(part(ball(26), new THREE.MeshStandardMaterial({ color: "#ffb27a", roughness: 1, fog: false })), part(new THREE.RingGeometry(33, 47, 96), new THREE.MeshBasicMaterial({ color: "#ffd9a8", side: THREE.DoubleSide, transparent: true, opacity: 0.55, fog: false }), [0, 0, 0], [1, 1, 1], [1.25, 0.3, 0]));
giant.traverse((one) => { one.castShadow = one.receiveShadow = false; });
giant.position.set(-62, 74, -230);
scene.add(giant);
const sun = new THREE.DirectionalLight("#ffd9b0", 3.4);
sun.position.set(7, 11, 9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 4; sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, far: 50 });
const rim = new THREE.DirectionalLight("#ff6fae", 3);
rim.position.set(-6, 6, -9);
scene.add(sun, sun.target, rim, new THREE.HemisphereLight("#8f7bff", "#5a3a5e", 1.1));
/** Keep the shadows sharp around whoever is being looked at; `behind` puts the sun on the other side of the road. */
export const lightAt = (x, z, behind = false) => { const side = behind ? -1 : 1; sun.target.position.set(x, ground(x, z), z); sun.position.set(x + 7 * side, ground(x, z) + 11, z + 9 * side); rim.position.set(-6 * side, 6, -9 * side); };

export const stop = group(part(tube(0.06, 0.06, 2.6), paint("#e8e0ff"), [0, 1.3, 0]), part(tube(0.42, 0.42, 0.08), paint("#38c6c0"), [0, 2.6, 0], [1, 1, 1], [Math.PI / 2, 0, 0]), part(block(1.5, 0.12, 0.5, 0.05), paint("#c98a5a"), [1.1, 0.5, 0]), part(block(0.1, 0.5, 0.4, 0.03), matt("#5a4a7e"), [0.6, 0.25, 0]), part(block(0.1, 0.5, 0.4, 0.03), matt("#5a4a7e"), [1.6, 0.25, 0]));
stop.position.set(3, ground(3, -1.5), -1.5);
scene.add(stop);

// ---- faces -------------------------------------------------------------
const eyeball = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.12, clearcoat: 1 });
/** Two eyes that open, shut, look about and grow: set({x, y: -1 to 1, shut: 0 to 1, big: pupils, sad: -1 to 1}). */
function eyes({ size, apart, iris, skin }) {
  const g = new THREE.Group();
  const pair = [-1, 1].map((side) => {
    const eye = group(part(ball(size), eyeball));
    const look = group(part(ball(size * 0.56), paint(iris, { roughness: 0.2 }), [0, 0, size * 0.76], [1, 1, 0.5]), part(ball(size * 0.36), paint("#140c22", { roughness: 0.1 }), [0, 0, size * 0.88], [1, 1, 0.5]), part(ball(size * 0.13), lit("#ffffff"), [size * 0.18, size * 0.22, size * 1.02]), part(ball(size * 0.06), lit("#ffffff"), [-size * 0.16, -size * 0.14, size * 1.03]));
    const lid = part(new THREE.SphereGeometry(size * 1.07, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), paint(skin));
    eye.add(look, lid);
    eye.position.x = side * apart;
    g.add(eye);
    return { side, look, lid };
  });
  const set = ({ x = 0, y = 0, shut = 0, big = 1, sad = 0 } = {}) => { for (const { side, look, lid } of pair) { look.rotation.set(-y * 0.5, x * 0.6, 0); look.children[1].scale.set(big, big, 0.5); lid.rotation.set(-0.95 + shut * 1.95, 0, -side * sad * 0.35); } };
  set();
  return { g, set };
}
/** A mouth: set({open: 0 to 1, smile: -1 to 1}). */
function mouth({ width, lip }) {
  const g = new THREE.Group();
  const line = part(new THREE.BufferGeometry(), paint(lip));
  const round = ball(1), grin = new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const inside = part(round, matt("#4a1430"));
  inside.material.side = THREE.DoubleSide;
  const tongue = part(ball(1), matt("#ff7f8f"));
  g.add(line, inside, tongue);
  let last = "";
  const set = ({ open = 0, smile = 0.4 } = {}) => {
    const now = `${open.toFixed(2)} ${smile.toFixed(2)}`;
    if (now === last) return;
    last = now;
    line.geometry.dispose();
    const at = (p) => new THREE.Vector3(p * width, smile * width * 0.55 * p * p - smile * width * 0.2, -0.05 * p * p);
    line.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([-1, -0.5, 0, 0.5, 1].map(at)), 24, width * 0.085, 10);
    inside.visible = tongue.visible = open > 0.05;
    line.visible = open <= 0.05;
    // A happy mouth is flat on top; a talking one is round.
    const grins = smile > 0.85;
    inside.geometry = grins ? grin : round;
    inside.position.y = grins ? width * 0.1 : -width * 0.12 * (1 + open);
    inside.scale.set(width * (grins ? 0.85 : 0.5 + 0.2 * smile), width * (grins ? 1.3 : 0.6) * open + 0.001, width * 0.12);
    tongue.position.set(0, inside.position.y - width * (grins ? 0.95 : 0.32) * open, width * 0.07); tongue.scale.set(width * 0.3, width * 0.22 * open + 0.001, width * 0.08);
  };
  set();
  return { g, set };
}

// ---- the bus -----------------------------------------------------------
const digit = (text) => { const c = document.createElement("canvas"); c.width = c.height = 256; const d = c.getContext("2d"); d.fillStyle = "#1d1740"; d.fillRect(0, 0, 256, 256); d.fillStyle = "#ffe07a"; d.font = "900 220px system-ui, sans-serif"; d.textAlign = "center"; d.textBaseline = "middle"; d.fillText(text, 128, 140); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return new THREE.MeshBasicMaterial({ map }); };
function makeBus() {
  const g = new THREE.Group(), body = new THREE.Group();
  const yellow = "#ffb51f";
  body.add(part(block(2.5, 2.1, 4, 0.62), paint(yellow), [0, 1.65, 0]), part(block(2.56, 0.5, 4.06, 0.24), paint("#fff1d6"), [0, 1.05, 0]), part(block(1.9, 0.3, 3.2, 0.14), paint("#ff7a3c"), [0, 2.72, -0.1]));
  const glass = new THREE.MeshPhysicalMaterial({ color: "#7fd8ff", roughness: 0.08, clearcoat: 1, emissive: "#ffb45a", emissiveIntensity: 0.22 });
  for (const side of [-1, 1]) for (const z of [-1.1, -0.15, 0.8]) body.add(part(block(0.08, 0.68, 0.72, 0.04), glass, [side * 1.24, 1.95, z]));
  for (const side of [-1, 1]) body.add(part(ball(0.17), lit("#fff3c8"), [side * 0.86, 1.07, 1.98], [1, 1, 0.5]), part(ball(0.2), paint("#ff8f6b"), [side * 0.93, 1.42, 1.93], [1, 0.62, 0.3]));
  const look = eyes({ size: 0.44, apart: 0.47, iris: "#2f9fd0", skin: "#f39a12" });
  look.g.position.set(0, 2.05, 1.84);
  const talk = mouth({ width: 0.4, lip: "#7a3418" });
  talk.g.position.set(0, 1.32, 2.05);
  const sign = new THREE.Group();
  const card = group(part(new THREE.PlaneGeometry(0.62, 0.62), digit("7"), [0, 0, 0.075]), part(new THREE.PlaneGeometry(0.62, 0.62), digit("9"), [0, 0, -0.075], [1, 1, 1], [Math.PI, 0, 0]), part(block(0.7, 0.7, 0.13, 0.04), paint("#1d1740")));
  sign.add(card, part(block(0.1, 0.5, 0.14, 0.04), paint("#8a5a2a"), [-0.42, -0.2, 0]), part(block(0.1, 0.5, 0.14, 0.04), paint("#8a5a2a"), [0.42, -0.2, 0]));
  sign.position.set(0, 3.2, 1.25);
  body.add(look.g, talk.g, sign);
  const wheels = [[-1.12, 1.25], [1.12, 1.25], [-1.12, -1.25], [1.12, -1.25]].map(([x, z]) => { const wheel = group(part(tube(0.52, 0.52, 0.42), matt("#2a2140"), [0, 0, 0], [1, 1, 1], [0, 0, Math.PI / 2]), part(tube(0.25, 0.25, 0.46), paint("#fff1d6"), [0, 0, 0], [1, 1, 1], [0, 0, Math.PI / 2]), part(block(0.48, 0.12, 0.34, 0.03), paint("#ff7a3c"))); wheel.position.set(x, 0.52, z); g.add(wheel); return wheel; });
  g.add(body);
  scene.add(g);
  return { g, body, wheels, card, eyes: look, mouth: talk, seat: (thing) => { body.add(thing); } };
}

// ---- the tortoise ------------------------------------------------------
function makeTortoise() {
  const g = new THREE.Group();
  const skin = "#8fcf6a";
  const shell = group(part(new THREE.SphereGeometry(0.72, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), paint("#b5653a"), [0, 0.34, 0], [1, 0.98, 1.2]), part(new THREE.TorusGeometry(0.72, 0.1, 16, 48), paint("#f0c27a"), [0, 0.36, 0], [1, 1.2, 1], [Math.PI / 2, 0, 0]));
  for (const [a, up] of [[0, 1.35], [0.4, 0.75], [1.45, 0.75], [2.5, 0.75], [3.55, 0.75], [4.6, 0.75], [5.6, 0.75]]) { const r = Math.cos(up), n = new THREE.Vector3(Math.sin(a) * r, Math.sin(up), Math.cos(a) * r); const patch = part(tube(0.17, 0.21, 0.07), paint("#d98a4e"), [n.x * 0.71, 0.34 + n.y * 0.7, n.z * 0.85]); patch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); shell.add(patch); }
  // Everything it owns, tied on with string.
  const bag = group(part(block(0.5, 0.34, 0.24, 0.05), paint("#c23b4e")), part(new THREE.TorusGeometry(0.09, 0.022, 10, 24, Math.PI), paint("#5a2a2a"), [0, 0.17, 0]), part(block(0.05, 0.36, 0.26, 0.01), matt("#f6e7c8"), [0.13, 0, 0]), part(block(0.05, 0.36, 0.26, 0.01), matt("#f6e7c8"), [-0.13, 0, 0]));
  bag.position.set(0, 1.22, -0.12); bag.rotation.set(0, 0.2, 0.05);
  shell.add(bag);
  const head = new THREE.Group();
  head.add(part(ball(0.3), paint(skin), [0, 0, 0], [1, 0.94, 1.05]), part(ball(0.2), paint("#a9dd83"), [0, -0.08, 0.17], [1.1, 0.72, 0.9]));
  const look = eyes({ size: 0.135, apart: 0.145, iris: "#8a5a2a", skin: "#74b552" });
  look.g.position.set(0, 0.13, 0.2);
  const talk = mouth({ width: 0.12, lip: "#3f6a2c" });
  talk.g.position.set(0, -0.1, 0.36);
  const hat = group(part(tube(0.3, 0.32, 0.035), paint("#6a5acd"), [0, 0.24, -0.04]), part(tube(0.17, 0.2, 0.2), paint("#6a5acd"), [0, 0.34, -0.04]), part(ball(0.07), paint("#ff9ac0"), [0.17, 0.3, 0.09]));
  hat.rotation.z = -0.08;
  head.add(look.g, talk.g, hat);
  const neck = part(new THREE.CapsuleGeometry(0.13, 0.5, 8, 20), paint(skin));
  const legs = [[-0.48, 0.5], [0.48, 0.5], [-0.48, -0.52], [0.48, -0.52]].map(([x, z]) => { const leg = part(new THREE.CapsuleGeometry(0.15, 0.2, 8, 20), paint(skin), [x, 0.22, z]); g.add(leg); return leg; });
  g.add(shell, neck, head);
  /** Where the head is held: how far out, how high, and which way it looks. */
  const hold = ({ out = 1.05, up = 0.95, turn = 0, nod = 0, tilt = 0 } = {}) => {
    head.position.set(0, up, out); head.rotation.set(-nod, turn, tilt);
    const from = new THREE.Vector3(0, 0.5, 0.62), to = new THREE.Vector3(0, up - 0.12, out - 0.08), line = to.clone().sub(from);
    neck.position.copy(from).addScaledVector(line, 0.5); neck.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), line.clone().normalize()); neck.scale.y = line.length() / 0.6;
  };
  hold();
  scene.add(g);
  return { g, shell, head, legs, hold, eyes: look, mouth: talk };
}

export const bus = makeBus();
export const tortoise = makeTortoise();

// ---- the game ----------------------------------------------------------
export const state = { playing: true, speed: 0, passengers: 0, time: 0 };
const keys = {};
addEventListener("keydown", (event) => { keys[event.key] = true; });
addEventListener("keyup", (event) => { keys[event.key] = false; });
const fit = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener("resize", fit);
fit();
/** Set something down on the ground. */
export const put = (who, x, z, facing = 0) => { who.g.position.set(x, ground(x, z), z); who.g.rotation.set(z / ROUND, facing, 0); };
put(bus, 0, -20);
put(tortoise, 1.6, 6, Math.PI);
/** Turn the wheels as far as the bus has come. */
export const roll = (distance) => { for (const wheel of bus.wheels) wheel.rotation.x = distance / 0.52; };
export const show = { on: true };
let before = 0;
function loop(now) {
  const step = Math.min(0.05, (now - before) / 1000);
  before = now;
  if (state.playing) {
    state.time += step;
    state.speed += ((keys.ArrowUp ? 9 : 0) - state.speed) * step * (keys.ArrowDown ? 6 : 1.5);
    const z = bus.g.position.z + state.speed * step;
    put(bus, 0, z > 40 ? -40 : z);
    roll(bus.g.position.z);
    if (tortoise.g.visible && Math.abs(bus.g.position.z - tortoise.g.position.z) < 3 && state.speed < 1) { tortoise.g.visible = false; state.passengers += 1; document.querySelector("#count").textContent = state.passengers; }
    if (!tortoise.g.visible && bus.g.position.z < -30) tortoise.g.visible = true;
    lightAt(0, bus.g.position.z);
    camera.position.set(6, 5, bus.g.position.z + 10); camera.lookAt(0, 1, bus.g.position.z + 2);
  }
  if (show.on) renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
