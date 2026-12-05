import test from "node:test";
import assert from "node:assert/strict";
import { MODULES } from "@launchclip/core/catalog-h.mjs";
import { BODY_RUNTIME, ITCH_CRITTER_RUNTIME, bodyCameraAt, bodyGeometry, bodySignalAt } from "@launchclip/core/body-paint.mjs";

const brand = { colors: { bg: "#1a1240", primary: "#ff4b3e", accent: "#7ff5e6", ink: "#1a1240", paper: "#fdf8f2" }, fonts: {} };
const ctx = { id: "b", format: { width: 1080, height: 1920, fps: 30 }, start: 10, duration: 12, brand };
const resolve = (params) => MODULES["body-world"].resolve(params, ctx);
const G = bodyGeometry();

test("body-world resolves a full-frame plan with no fade, times made absolute", () => {
  const model = resolve({ camera: [{ at: 0, on: "ankle" }, { at: 2, on: "skin", travel: 1 }, { at: 5, on: "spark" }], signals: [{ id: "spark", path: [{ at: 0, to: "bite" }, { at: 6, to: "road:0.1", ease: "crawl" }] }],
    clock: { at: 7, ticks: [8, 9], ding: 9.5 }, chemicals: [{ kind: "serotonin", at: 3, from: "brain", to: "spine" }] });
  const plan = model.content.paint["b-body"];
  assert.equal(plan.kind, "body");
  assert.deepEqual(model.layout.rect, { x: 0, y: 0, width: 1080, height: 1920 });
  assert.equal(model.motion.enterFrom.opacity, 1);
  assert.deepEqual(plan.clock.ticks, [18, 19]);
  assert.deepEqual(model.events.filter((e) => e.name === "tick").map((e) => e.time), [18, 19]);
  // The followed signal is the same object the camera reads.
  assert.equal(plan.camera[2].signal, plan.signals[0]);
});

test("the ankle shot puts the bite at (540, 1150) at a tenth of the inside scale, and the dive is one zoom", () => {
  const plan = resolve({ camera: [{ at: 0, on: "ankle" }, { at: 2, on: "skin", travel: 1 }] }).content.plan;
  const cam = bodyCameraAt(G, plan, 10, 10);
  assert.equal(cam.z, 0.1);
  assert.equal(Math.round((0 - cam.y) * cam.z + 960), 1150);
  // Mid-dive the zoom sits between, geometric, and lands exactly.
  const mid = bodyCameraAt(G, plan, 11.5, 11.5);
  assert.ok(mid.z > 0.1 && mid.z < 1);
  assert.equal(bodyCameraAt(G, plan, 12, 12).z, 1);
  // The skin outside belongs to the ankle shot: a zoom out between two inside shots never shows it.
  assert.equal(mid.out, 1);
  const wide = resolve({ camera: [{ at: 0, on: "road:0.02", zoom: 1 }, { at: 2, on: "wide", travel: 1 }] }).content.plan;
  assert.equal(bodyCameraAt(G, wide, 11.5, 11.5).out, 0);
});

test("signals move along the routes: snap jumps at its key, crawl ends where linear would", () => {
  const plan = resolve({ signals: [{ id: "s", path: [{ at: 0, to: "bite" }, { at: 2, to: "road:0.5", ease: "snap" }, { at: 4, to: "gate", ease: "crawl" }] }] }).content.plan;
  const s = plan.signals[0];
  assert.deepEqual(bodySignalAt(G, s, 11.9), [0, 0]);
  assert.notDeepEqual(bodySignalAt(G, s, 12), [0, 0]);
  assert.deepEqual(bodySignalAt(G, s, 14).map(Math.round), [0, -G.R - 70]);
});

test("body-world refuses what it cannot draw, naming the path", () => {
  assert.throws(() => resolve({ signals: [{ id: "s", path: [{ at: 0, to: "elbow" }] }] }), /params\.signals\[0\]\.path\[0\]\.to must be a stop/);
  assert.throws(() => resolve({ signals: [{ id: "s", path: [{ at: 0, to: "road:2" }] }] }), /needs u from 0 to 1/);
  assert.throws(() => resolve({ chemicals: [{ kind: "histamine", at: 0, from: "cells", to: "bite" }] }), /needs params\.cells/);
  assert.throws(() => resolve({ place: "hall", camera: [{ at: 0, on: "ankle" }] }), /is for place "inside"/);
  assert.throws(() => resolve({ camera: [{ at: 1, on: "skin" }, { at: 1.1, on: "spine" }] }), /0\.2 s after/);
  assert.throws(() => resolve({ signals: [{ id: "s", path: [{ at: 0, to: "bite" }], mood: [{ at: 0, to: "grumpy" }] }] }), /params\.signals\[0\]\.mood\[0\]\.to must be one of/);
  assert.throws(() => resolve({ loop: { at: 0, rider: "ghost" } }), /params\.loop\.rider names no signal/);
  assert.throws(() => resolve({ signals: [{ id: "s", path: [{ at: 0, to: "bite" }], minPx: 900 }] }), /params\.signals\[0\]\.minPx/);
  assert.throws(() => resolve({ place: "hall", hall: { front: 5 } }), /params\.hall\.front/);
});

test("the itch creature inlines on its own, in every mood", () => {
  const window = {};
  new Function("window", ITCH_CRITTER_RUNTIME)(window);
  const calls = [];
  const stub = new Proxy({}, { get: (target, key) => key in target ? target[key] : key.startsWith("create") ? () => ({ addColorStop() {} }) : () => calls.push(key), set: (target, key, value) => { target[key] = value; return true; } });
  for (const mood of ["happy", "trudge", "startled", "eager", "sleep", "peek", "delight"]) window.lcItchCritter(stub, 540, 960, 40, mood, 1.2);
  assert.ok(calls.includes("arc"));
});

test("the inlined painter is self-contained and defines window.lcPaintBody", () => {
  const window = {};
  new Function("window", BODY_RUNTIME)(window);
  assert.equal(typeof window.lcPaintBody, "function");
  // A stub 2D context: every method a no-op, gradients included, so a reference to module scope would throw.
  const gradient = { addColorStop() {} };
  const stub = new Proxy({ canvas: {}, measureText: (s) => ({ width: 10 * String(s).length }) }, { get: (target, key) => key in target ? target[key] : key.startsWith("create") ? () => gradient : () => {}, set: (target, key, value) => { target[key] = value; return true; } });
  const journey = resolve({ camera: [{ at: 0, on: "ankle" }, { at: 2, on: "skin" }, { at: 6, on: "spine" }, { at: 9, on: "brain" }], cells: [{ at: 1, count: 6 }], signals: [{ id: "s", character: true, minPx: 130, mood: [{ at: 0, to: "happy" }, { at: 3, to: "trudge" }, { at: 5, to: "sleep" }, { at: 7, to: "peek" }, { at: 8, to: "delight" }], flag: [{ at: 2, out: 4 }], path: [{ at: 0, to: "bite" }, { at: 6, to: "spine" }] }, { id: "p", kind: "pain", path: [{ at: 4, to: "site" }, { at: 5, to: "side:1" }] }],
    nails: [{ at: 4, dur: 1 }], chemicals: [{ kind: "histamine", at: 1, from: "cells", to: "bite" }], walkers: [{ at: 3, from: "road:0", to: "road:0.1" }], clock: { at: 5, ticks: [6] }, loop: { at: 6, rider: "s" }, mice: [{ at: 6, person: 7 }], bloom: [{ at: 9, to: 1 }], stops: [{ at: 7, out: 8 }], sockets: [{ at: 6, count: 9 }] }).content.plan;
  const hall = resolve({ place: "hall" }).content.plan;
  for (let t = 10; t <= 22; t += 0.5) { window.lcPaintBody(stub, journey, t); window.lcPaintBody(stub, hall, t); }
});

// The itch creature is a character: its beats swell it evenly and a trudge bobs it; it is never squashed.
test("the itch creature never squashes: every scale it draws at is even", async () => {
  const { drawItchCritter } = await import("@launchclip/core/body-paint.mjs");
  const scales = [];
  const noop = () => {};
  const ctx = new Proxy({ createRadialGradient: () => ({ addColorStop: noop }), scale: (x, y) => scales.push([x, y]) }, { get: (o, k) => (k in o ? o[k] : noop), set: () => true });
  for (const mood of ["happy", "trudge", "startled", "eager", "sleep", "peek", "delight"]) for (let t = 0; t < 1.4; t += 1 / 30) drawItchCritter(ctx, 0, 0, 40, mood, t, 1, 1);
  assert.ok(scales.length > 0);
  for (const [x, y] of scales) assert.ok(Math.abs(x - y) < 1e-9 && y >= 0.97, `scale ${x}, ${y}`);
});
