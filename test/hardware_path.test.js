import test from "node:test";
import assert from "node:assert/strict";
import { MODULES } from "@launchclip/core/catalog-h.mjs";
import { WORLD_RUNTIME, worldShotCamera } from "@launchclip/core/world3d.mjs";
import { lwPathAt, lwPathS, lwPathSet } from "@launchclip/core/world3d-path.mjs";

const brand = { colors: { bg: "#05070b", primary: "#4f8cff", accent: "#2fd0c8", ink: "#000000", paper: "#ffffff" }, fonts: {} };
const CAMERA = [{ at: 0, on: "path" }, { at: 2, on: "stop.1" }, { at: 4, on: "stop.2", travel: 1.5 }, { at: 6, on: "path" }];
const resolve = (params = {}) => {
  const model = MODULES["hardware-world"].resolve({ finish: "cinematic", stage: "neon", path: { stops: [{}, {}, {}, {}] }, camera: CAMERA, ...params }, { id: "w", format: { width: 1080, height: 1920, fps: 30 }, start: 10, duration: 8, brand });
  return { plan: model.content.paint["w-world"], model };
};
// How far a point [x, z] is from the road's centre line.
const offRoad = (path, [x, z]) => Math.min(...Array.from({ length: 400 }, (_, i) => { const p = lwPathAt(path, (i / 400) * path.total); return Math.hypot(p.x - x, p.z - z); }));

test("a path needs no devices: its stops are spaced evenly along the road and wake as the camera first lands", () => {
  const { plan, model } = resolve();
  assert.deepEqual(plan.devices, []);
  assert.equal(plan.path.stops.length, 4);
  const gaps = plan.path.stops.map((s, i, all) => ((all[(i + 1) % 4].s - s.s + plan.path.total) % plan.path.total));
  for (const g of gaps) assert.ok(Math.abs(g - plan.path.total / 4) < 0.02);
  for (const s of plan.path.stops) assert.ok(offRoad(plan.path, [s.pos[0], s.pos[2]]) < 0.05);
  assert.deepEqual(plan.path.stops.map((s) => s.t), [12, 14, null, null]);
  assert.deepEqual(model.events.filter((e) => e.name === "stop").map((e) => e.time), [12, 14]);
  assert.deepEqual(plan.path.stops.map((s) => s.label), ["1", "2", "3", "4"]);
});

test("between two stops the camera drives the road, forward, and lands looking the way it runs", () => {
  const { plan } = resolve();
  // Mid-move the look point is on the road, not on the straight line between the stops.
  for (const t of [12.9, 13.2, 13.5]) assert.ok(offRoad(plan.path, [worldShotCamera(plan, t).look[0], worldShotCamera(plan, t).look[2]]) < 0.06, `on the road at ${t}`);
  const [a, b] = plan.path.stops, landed = worldShotCamera(plan, 14);
  assert.deepEqual([landed.look[0], landed.look[2]], [b.pos[0], b.pos[2]]);
  // The camera stands behind the stop: the road runs from the camera through the stop.
  const p = lwPathAt(plan.path, b.s), back = [landed.pos[0] - b.pos[0], landed.pos[2] - b.pos[2]];
  assert.ok(back[0] * p.tx + back[1] * p.tz < 0);
  // A move from a stop to the overview is an ordinary blend: it leaves the road.
  assert.ok(worldShotCamera(plan, 15.5).pos[1] > worldShotCamera(plan, 14).pos[1]);
  assert.ok(a.s < b.s);
});

test("the overview frames the whole road, and wide means the overview when the path is all there is", () => {
  const { plan } = resolve({ camera: [{ at: 0, on: "wide" }, { at: 3, on: "path" }] });
  assert.deepEqual(plan.camera[0].look, plan.camera[1].look);
  assert.equal(plan.camera[0].dist, 15.75);
  assert.ok(Math.abs(plan.camera[1].rise - (66 * Math.PI) / 180) < 1e-6);
});

test("a move to or from the path turns the short way round", () => {
  const { plan } = resolve({ camera: [{ at: 0, on: "stop.3" }, { at: 2, on: "path", angle: 170 }, { at: 4, on: "stop.1" }] });
  for (let i = 1; i < plan.camera.length; i++) assert.ok(Math.abs(plan.camera[i].yaw - plan.camera[i - 1].yaw) <= Math.PI + 1e-9);
});

test("the neon stage is near-black whatever the brand; the grid stage is unchanged", () => {
  const { plan } = resolve();
  assert.deepEqual([plan.stage, plan.bg, plan.floor, plan.glow, plan.bloom], ["neon", "#020202", "#050505", "#ffffff", [0.12, 0.7]]);
  const grid = MODULES["hardware-world"].resolve({ devices: [{ id: "a" }] }, { id: "g", format: { width: 1080, height: 1920, fps: 30 }, start: 0, duration: 4, brand }).content.paint["g-world"];
  assert.equal(grid.stage, undefined);
  assert.equal(grid.bloom, undefined);
  assert.equal(grid.glow, brand.colors.accent);
});

test("a path refuses what is not there", () => {
  assert.throws(() => resolve({ camera: [{ at: 0, on: "path" }, { at: 2, on: "stop.5" }] }), /names nothing in the world/);
  assert.throws(() => resolve({ path: { stops: [{}] } }), /params\.path\.stops/);
  assert.throws(() => resolve({ path: { shape: "spiral", stops: [{}, {}] } }), /params\.path\.shape/);
  assert.throws(() => resolve({ stage: "glow" }), /params\.stage/);
  assert.throws(() => MODULES["hardware-world"].resolve({ path: { stops: [{}, {}] } }, { id: "w", format: { width: 1080, height: 1920, fps: 30 }, start: 0, duration: 4, brand }), /needs finish "cinematic"/);
});

test("the painter carries the path into the inline runtime", () => {
  assert.match(WORLD_RUNTIME, /function lwPath\(/);
  assert.match(WORLD_RUNTIME, /function lwPathAt\(/);
  for (const fn of ["lwPathS", "lwPathSet", "lwProps", "lwMascot", "uiHostGrid", "uiHostMix"]) assert.match(WORLD_RUNTIME, new RegExp(`function ${fn}\\(`));
  assert.doesNotThrow(() => new Function("window", WORLD_RUNTIME));
});

test("props stand beside their stop on the side asked, draw on at their time, and the camera can look at one", () => {
  const props = [{ id: "phone", icon: "smartphone", near: "stop.1", side: "left", at: 1 }, { text: "?", near: "stop.1", side: "right", at: 1.5, tone: "accent", label: "the question" }, { icon: "heart", x: 1, z: -2, at: 3, out: 5 }];
  const { plan, model } = resolve({ props, camera: [...CAMERA.slice(0, 2), { at: 3, on: "phone" }, { at: 6, on: "path" }] });
  const stop = plan.path.stops[0], q = lwPathAt(plan.path, stop.s);
  const side = (pr) => Math.sign((pr.pos[0] - stop.pos[0]) * -q.tz + (pr.pos[2] - stop.pos[2]) * q.tx);
  assert.equal(side(plan.props[0]), -1);
  assert.equal(side(plan.props[1]), 1);
  for (const pr of plan.props.slice(0, 2)) assert.ok(Math.hypot(pr.pos[0] - stop.pos[0], pr.pos[2] - stop.pos[2]) < 1.6);
  assert.ok(plan.props[0].d.startsWith("M"));
  assert.deepEqual([plan.props[1].text, plan.props[1].label, plan.props[1].color], ["?", "the question", brand.colors.accent]);
  assert.deepEqual([plan.props[2].id, plan.props[2].pos, plan.props[2].t, plan.props[2].out], ["prop3", [1, 0, -2], 13, 15]);
  assert.deepEqual(model.events.filter((e) => e.name === "prop").map((e) => e.time), [11, 11.5, 13]);
  assert.deepEqual(plan.camera[2].look, [plan.props[0].pos[0], 0.66, plan.props[0].pos[2]]);
});

test("the mascot rides the road where the camera looks: it waits at the first stop and drives with the camera", () => {
  const { plan } = resolve({ mascot: { poses: [{ at: 5, pose: "surprised" }] } });
  assert.deepEqual([plan.mascot.t, plan.mascot.color, plan.mascot.size], [10, brand.colors.accent, 0.5]);
  assert.deepEqual(plan.mascot.poses, [{ t: 15, pose: "surprised", until: 16.6 }]);
  // Before the first stop shot it waits at that stop; landed, it holds it.
  assert.equal(lwPathS(plan, 10.5), plan.path.stops[0].s);
  assert.equal(lwPathS(plan, 12.2), plan.path.stops[0].s);
  // Mid-drive it is on the road exactly where the camera looks.
  for (const t of [13.2, 13.6, 13.9]) {
    const at = lwPathAt(plan.path, lwPathS(plan, t)), look = worldShotCamera(plan, t).look;
    assert.ok(Math.hypot(at.x - look[0], at.z - look[2]) < 1e-6);
  }
  // Pulled back to the whole road, it stays at the last stop.
  assert.equal(lwPathS(plan, 16.5), plan.path.stops[1].s);
});

test("a panel builds its lines, stamp and pill at their times; a free one is a set the road fades behind and the mascot stands beside", () => {
  const panel = { title: "Stakes", lines: [{ text: "A person", at: 3 }, { text: "Something to lose" }, { text: "A clock", mark: "check", tone: "accent" }], stamp: { text: "Go", at: 4.5 }, pill: { text: "14 days" } };
  const props = [{ id: "card", icon: "spade", x: 0, z: 10, size: 2, at: 2.5, out: 5.5, panel }];
  const { plan, model } = resolve({ props, mascot: {}, camera: [{ at: 0, on: "stop.1" }, { at: 3, on: "card", travel: 1 }, { at: 6, on: "stop.1", travel: 1 }] });
  const [pr] = plan.props, P = pr.panel;
  assert.equal(P.style, "list");
  assert.deepEqual(P.lines.map((l) => [l.t, l.mark]), [[13, "num"], [13.55, "num"], [14.1, "check"]]);
  assert.equal(P.lines[2].color, brand.colors.accent);
  assert.deepEqual([P.stamp.t, P.stamp.text, P.pill.t], [14.5, "Go", 14.65]);
  assert.deepEqual(model.events.filter((e) => e.name === "prop").map((e) => e.time), [12.5, 13, 13.55, 14.1, 14.5, 14.65]);
  // Faced from the middle outwards: the camera stands between the road and the set.
  const key = plan.camera[1];
  assert.equal(key.set, true);
  assert.ok(worldShotCamera(plan, 13).pos[2] < pr.pos[2]);
  // The road is lit on the stop, dark at the set, and fades over the moves.
  assert.deepEqual([10, 13, 14.9, 16].map((t) => lwPathSet(plan, t)), [0, 1, 1, 0]);
  assert.ok(lwPathSet(plan, 12.5) > 0 && lwPathSet(plan, 12.5) < 1);
  // The mascot stands at the set's front left: nearer the camera than the card, and to the frame's left.
  const cam = worldShotCamera(plan, 13), [bx, bz] = key.beside;
  assert.ok(Math.hypot(bx - cam.pos[0], bz - cam.pos[2]) < Math.hypot(pr.pos[0] - cam.pos[0], pr.pos[2] - cam.pos[2]));
  assert.ok(bx > pr.pos[0]); // looking along +z, the frame's left is +x
});

test("a panel refuses what is not there", () => {
  const bad = (panel, re) => assert.throws(() => resolve({ props: [{ x: 0, z: 9, at: 1, panel }] }), re);
  bad({ style: "slide" }, /style/);
  bad({ lines: [{ text: "x".repeat(35) }] }, /lines\[0\]\.text/);
  bad({ lines: [{ text: "a", mark: "star" }] }, /mark/);
  bad({ stamp: { text: "x".repeat(15) } }, /stamp\.text/);
  bad({ lines: [{ text: "a", at: 0.5 }] }, /lines\[0\]\.at/);
  assert.throws(() => resolve({ props: [{ x: 0, z: 9, at: 1, text: "A", panel: {} }] }), /panel/);
});

test("props and the mascot refuse what is not there", () => {
  assert.throws(() => resolve({ props: [{ icon: "not-an-icon", near: "stop.1", at: 1 }] }), /unknown icon/);
  assert.throws(() => resolve({ props: [{ icon: "heart", text: "A", near: "stop.1", at: 1 }] }), /an icon or a text/);
  assert.throws(() => resolve({ props: [{ icon: "heart", near: "stop.9", at: 1 }] }), /names no stop/);
  assert.throws(() => resolve({ props: [{ icon: "heart", at: 1 }] }), /near \(a stop\) or x and z/);
  assert.throws(() => resolve({ props: [{ id: "a", icon: "heart", x: 0, z: 0, at: 1 }, { id: "a", icon: "user", x: 1, z: 0, at: 1 }] }), /used twice/);
  assert.throws(() => resolve({ mascot: { poses: [{ at: 1, pose: "dance" }] } }), /params\.mascot\.poses\[0\]\.pose/);
  assert.throws(() => MODULES["hardware-world"].resolve({ finish: "cinematic", devices: [{ id: "a" }], mascot: {}, camera: [{ at: 0 }, { at: 1 }] }, { id: "w", format: { width: 1080, height: 1920, fps: 30 }, start: 0, duration: 4, brand }), /needs params\.path/);
});
