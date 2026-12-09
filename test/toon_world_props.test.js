// Acting props in a 3D set (toon-world params.props) and under a moving
// camera: a robot is a lit card at its real size that reaches and strokes on
// its cues, and a world plate's robot passes the physics gate.
import test from "node:test";
import assert from "node:assert/strict";
import { MODULES } from "@launchclip/core/catalog-h.mjs";
import { lwToonShown } from "@launchclip/core/world3d-toon.mjs";
import { rectPath, toonCardOps } from "@launchclip/core/toon-card.mjs";
import { physicsGate } from "../src/direction_guardrails.js";

const brand = { colors: { bg: "#0a0c0f", primary: "#3b82f6", accent: "#19e0c0", ink: "#0a0c0f", paper: "#f4f6f8" }, fonts: {} };
const resolve = (params) => MODULES["toon-world"].resolve(params, { id: "w", format: { width: 1080, height: 1920, fps: 30 }, start: 10, duration: 4, brand });
const ROBOT = { id: "robot-foam", cues: [{ at: 0.5, action: "reach" }, { at: 1.5, action: "stroke" }] };

test("a robot stands in a toon-world set as a card at its real size and acts on its cues", () => {
  const model = resolve({ set: { place: "room" }, cast: [{ id: "maya" }], props: [ROBOT], camera: [{ at: 0 }, { at: 1.6, on: "robot-foam", distance: "mid" }] });
  const plan = model.content.paint["w-world"];
  const robot = plan.cast.find((card) => card.id === "robot-foam");
  assert.equal(robot.height, 1.45, "metres are world units: as tall as it is in a flat world");
  assert.deepEqual([robot.x, robot.z], [1.5, -0.6], "beside its spot by default");
  // At rest before its first cue; a new drawing once it reaches; the stroke sweeps through several.
  const shown = (t) => lwToonShown(robot, t);
  assert.equal(shown(10.4), shown(10));
  assert.notEqual(shown(11), shown(10));
  assert.ok(new Set([11.7, 11.9, 12.1, 12.3, 12.5].map(shown)).size >= 3, "the stroke moves");
  assert.ok(robot.views.left.pool.length === robot.views.right.pool.length && robot.views.right.ops.length > 50);
  // It faces Maya (to its left), so every key shows its left view; a key can frame it.
  for (const key of plan.camera) assert.equal(key.views["robot-foam"], "left");
  assert.ok(Math.abs(plan.camera[1].target[0] - 1.5) < 1e-6);
  assert.deepEqual(model.events.filter((e) => /act/.test(e.name)).map((e) => [e.name, e.time]), [["robot-foam-act-0", 10.5], ["robot-foam-act-1", 11.5]]);
});

test("toon-world props refuse what they cannot do, naming the path", () => {
  assert.throws(() => resolve({ cast: [{ id: "maya" }], props: [{ id: "bench", cues: [{ at: 1, action: "wave" }] }] }), /params\.props\[0\]\.cues bench has no actions/);
  assert.throws(() => resolve({ cast: [{ id: "maya" }], props: [{ id: "robot", cues: [{ at: 1, action: "reach" }, { at: 1.2, action: "wave" }] }] }), /0\.45 s between cues/);
  assert.throws(() => resolve({ cast: [{ id: "maya" }], props: [{ id: "robot" }, { id: "robot" }] }), /params\.props\[1\]\.id/);
});

test("a prop's boxes flatten to card ops, rounded corners and shading washes kept", () => {
  assert.equal(rectPath({ x: 0, y: 0, width: 4, height: 2 }), "M0 0h4v2h-4Z");
  assert.match(rectPath({ x: 0, y: 0, width: 4, height: 2, rx: 1 }), /^M1 0h2a1 1 0 0 1 1 1/);
  const [op] = toonCardOps({ tag: "g", children: [
    { tag: "linearGradient", id: "g", children: [{ tag: "stop", attrs: { stopColor: "#000" } }, { tag: "stop", attrs: { stopColor: "#123456", stopOpacity: 0.2 } }] },
    { tag: "rect", attrs: { x: 0, y: 0, width: 2, height: 2, fill: "url(#g)" } }] });
  assert.deepEqual([op.f, op.a], ["#123456", 0.2]);
});

test("a world plate's robot turns its joints on cues and passes the physics gate", () => {
  const story = { schema: "launchclip.story.v1", lane: "motion", brand, format: { width: 1080, height: 1920, fps: 30, duration: 6 },
    scenes: [{ id: "lab", module: "world", start: 0, end: 6, params: { kind: "workshop", camera: { move: "push", amount: 0.6 }, props: [{ id: "robot", cues: [{ at: 1, action: "reach" }, { at: 2, action: "stroke", dur: 2 }] }] } }] };
  assert.deepEqual(physicsGate(story).findings, []);
});

// One world inside and out: a bedroom on the street, the street, and a lab along it.
const WORLD = { set: { place: "street", spots: 3, inside: [0, 2], seed: 10 }, cast: [{ id: "maya", spot: 0 }, { id: "theo", spot: 0, x: 1.5 }, { id: "sam", spot: 2 }], props: [{ id: "robot-foam", spot: 2 }] };

test("a street's inside spots are rooms open to the pavement, and the town makes room for them", () => {
  const plan = resolve({ ...WORLD, camera: [{ at: 0, on: "maya" }, { at: 1, on: "both", distance: "reveal" }, { at: 2.2, spot: 1, distance: "reveal", travel: 1 }, { at: 3.4, spot: 2 }] }).content.paint["w-world"];
  const maya = plan.cast.find((c) => c.id === "maya");
  assert.deepEqual([maya.x, maya.z], [-1.5, -6], "inside spots stand back off the pavement, in the house row");
  // The rooms' walls and roofs are solid boxes; nothing from the town stands in them.
  const roofs = plan.set.parts.filter((p) => p.k === "box" && p.p[1] > 5.6);
  assert.ok(roofs.some((p) => Math.abs(p.p[0]) < 1e-6) && roofs.some((p) => Math.abs(p.p[0] - 36) < 1e-6), "a roof over each interior");
  const inRoom = (x, z) => [0, 36].some((sx) => Math.abs(x - sx) < 6 && z > -11.4 && z < -3.4);
  for (const key of ["trees", "bushes", "lamps"]) assert.ok(!plan.town[key].some((t) => inRoom(t.x, t.z)), key);
  assert.ok(!plan.town.houses.some((h) => inRoom(h.x, h.z) || inRoom(h.x - h.w / 2, h.z) || inRoom(h.x + h.w / 2, h.z)), "houses");
  // Close inside the room; the reveal pulls back out across the road; then it travels on along the street.
  const [close, reveal, street, lab] = plan.camera;
  const camZ = (k) => k.target[2] + Math.cos(k.yaw * Math.PI / 180) * k.distance;
  assert.ok(camZ(close) < -3.4, "the close shot is inside the room");
  assert.ok(camZ(reveal) > 2.2, "the reveal stands out past the pavement");
  assert.deepEqual([street.target[0], lab.target[0]], [18, 36]);
  assert.throws(() => resolve({ ...WORLD, set: { place: "room", spots: 2, inside: [0] } }), /params\.set\.inside/);
});

test("a both shot frames the cast and props where the camera is, and a prop turns to whoever comes nearest", () => {
  const plan = resolve({ ...WORLD, camera: [{ at: 0, on: "both" }, { at: 1, spot: 2 }, { at: 2.4, on: "both" }] }).content.paint["w-world"];
  // At the bedroom: Maya and Theo (not Sam, 36 away); at the lab: Sam and the robot.
  assert.ok(Math.abs(plan.camera[0].target[0] - 0) < 1, "centred on the pair in the bedroom");
  assert.ok(plan.camera[0].distance < 10, "not pulled back to take in the lab");
  assert.ok(Math.abs(plan.camera[2].target[0] - 37.5) < 1e-6, "Sam and the robot");
  // Theo faces Maya, the nearest, not Sam, the next in the list.
  const theo = plan.cast.find((c) => c.id === "theo");
  assert.equal(plan.camera[0].views.theo, "left");
  assert.ok(theo);
});
