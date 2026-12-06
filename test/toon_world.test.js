import test from "node:test";
import assert from "node:assert/strict";
import { MODULES } from "@launchclip/core/catalog-h.mjs";
import { WORLD_RUNTIME } from "@launchclip/core/world3d.mjs";
import { lwToonCamera } from "@launchclip/core/world3d-toon.mjs";
import { svgMatrix, toonCardOps } from "@launchclip/core/toon-card.mjs";

const brand = { colors: { bg: "#0a0c0f", primary: "#3b82f6", accent: "#19e0c0", ink: "#0a0c0f", paper: "#f4f6f8" }, fonts: {} };
const resolve = (params, extra = {}) => MODULES["toon-world"].resolve(params, { id: "w", format: { width: 1080, height: 1920, fps: 30 }, start: 10, duration: 4, brand, ...extra });
const PARAMS = { cast: [{ id: "maya" }, { id: "theo" }], camera: [{ at: 0 }, { at: 1.6, on: "maya" }, { at: 2.8, on: "theo" }] };

test("toon-world resolves a full-frame plan: two cards facing each other, shot and reverse shot on the line", () => {
  const model = resolve(PARAMS);
  const plan = model.content.paint["w-world"];
  assert.equal(plan.kind, "world");
  assert.equal(plan.toon, true);
  assert.equal(model.layout.role, "media");
  const [maya, theo] = plan.cast;
  assert.deepEqual([maya.yaw, theo.yaw], [90, -90], "each faces the other");
  assert.ok(maya.views.left.length > 10 && maya.views.right.length > 10, "both views are drawn");
  assert.deepEqual(plan.camera.map((key) => key.t), [10, 11.6, 12.8], "keys in composition time");
  // Maya looks right toward Theo, Theo left toward Maya, from every shot: the line is never crossed.
  for (const key of plan.camera) assert.deepEqual(key.views, { maya: "right", theo: "left" });
  assert.ok(plan.camera[1].distance < plan.camera[0].distance, "the close shot is nearer");
  assert.ok(plan.sun.dir[1] > 0.5, "a sun well above the horizon");
});

test("the camera lands each shot on its time, swings round the subject slow-fast-slow and creeps while it holds", () => {
  const plan = resolve(PARAMS).content.paint["w-world"];
  const at = (t) => lwToonCamera(plan, t);
  const near = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  const key = plan.camera[1], a = key.yaw * Math.PI / 180;
  assert.ok(near(at(11.6).pos, [key.target[0] + Math.sin(a) * key.distance, key.lift, key.target[2] + Math.cos(a) * key.distance]) < 1e-6);
  // Eased: the first and last tenth of the move cover less ground than the middle tenth.
  const start = key.t - key.travel, step = (u) => near(at(start + key.travel * u).pos, at(start + key.travel * (u + 0.1)).pos);
  assert.ok(step(0) < step(0.45) && step(0.9) < step(0.45));
  for (let t = 10; t < 14; t += 1 / 30) assert.ok(near(at(t).pos, at(t + 1 / 30).pos) > 0, `moving at ${t}`);
  // drift 0 (a kit that wants no sway): it holds still between moves.
  assert.equal(near(lwToonCamera({ ...plan, drift: 0 }, 10.2).pos, lwToonCamera({ ...plan, drift: 0 }, 10.4).pos), 0);
});

test("toon-world refuses what it cannot draw, naming the path", () => {
  assert.throws(() => resolve({ cast: [{ id: "maya" }], camera: [{ at: 0, on: "ghost" }] }), /params\.camera\[0\]\.on/);
  assert.throws(() => resolve({ cast: [{ id: "nobody-here" }] }), /params\.cast\[0\]\.id/);
  assert.throws(() => resolve({ ...PARAMS, camera: [{ at: 1 }, { at: 1.2 }] }), /0\.4 s apart/);
  assert.throws(() => resolve({ cast: [{ id: "maya", face: "theo" }] }), /params\.cast\[0\]\.face/);
});

test("the story world's shadow colour and occlusion reach the plan", () => {
  const plan = resolve(PARAMS, { world: { shadow: "#402030", occlusion: false } }).content.paint["w-world"];
  assert.equal(plan.shadow, "#402030");
  assert.equal(plan.occlusion, false);
});

test("a cast drawing flattens to draw ops with its transforms, clips and no floor shadow", () => {
  assert.deepEqual(svgMatrix("translate(10 5) scale(2)"), [2, 0, 0, 2, 10, 5]);
  const ops = toonCardOps({ tag: "g", attrs: { transform: "translate(1 2)", fill: "#ff0000" }, children: [
    { tag: "path", attrs: { d: "M0 0L1 1Z" } },
    { tag: "g", attrs: { clipPath: "url(#c)", opacity: 0.5 }, children: [{ tag: "ellipse", attrs: { cx: 0, cy: 0, rx: 2, ry: 1, stroke: "#000", strokeWidth: 3 } }] },
    { tag: "clipPath", id: "c", children: [{ tag: "path", attrs: { d: "M0 0H4V4Z" } }] }
  ] });
  assert.deepEqual(ops[0], { m: [1, 0, 0, 1, 1, 2], d: "M0 0L1 1Z", f: "#ff0000", a: 1 });
  assert.equal(ops[1].clip[0].d, "M0 0H4V4Z");
  assert.deepEqual(ops[1].kids[0].e, [0, 0, 2, 1]);
  assert.equal(ops[1].kids[0].a, 0.5);
  assert.equal(ops[1].kids[0].sa, 0.5);
});

test("the painter, the toon world with it, inlines as one self-contained script", () => {
  const window = {};
  new Function("window", WORLD_RUNTIME)(window);
  assert.equal(typeof window.lcPaintWorld, "function");
  assert.match(WORLD_RUNTIME, /function lwToonPaint/);
});

test("a resolved grammar with drift 0 reaches the plan through the grammar; no grammar leaves the plan without the key", () => {
  assert.equal(resolve(PARAMS, { grammar: { camera: { drift: 0 } } }).content.paint["w-world"].drift, 0);
  assert.equal("drift" in resolve(PARAMS).content.paint["w-world"], false);
});
