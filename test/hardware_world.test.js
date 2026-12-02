import test from "node:test";
import assert from "node:assert/strict";
import { MODULES } from "@launchclip/core/catalog-h.mjs";
import { MODULES as CHARACTER_MODULES } from "@launchclip/core/catalog-characters.mjs";
import { WORLD_MODULES, WORLD_RUNTIME, worldSpan } from "@launchclip/core/world3d.mjs";
import { captionPlan } from "@launchclip/core/captions.mjs";
import { remotionGl } from "../src/renderers/remotion_segments.js";

const brand = { colors: { bg: "#0a0c0f", primary: "#3b82f6", accent: "#19e0c0", ink: "#0a0c0f", paper: "#f4f6f8" }, fonts: {} };
const ctx = (extra = {}) => ({ id: "world", format: { width: 1080, height: 1920, fps: 30 }, start: 0, duration: 15, brand, ...extra });
const resolve = (params, extra) => MODULES["hardware-world"].resolve(params, ctx(extra));

const PARAMS = {
  devices: [{ id: "hub", label: "REST API", socket: { at: 6.6, host: "mcp.example.dev" } }, { id: "files", at: 9 }],
  cables: [{ device: "hub", port: 0, at: 0.3, out: 6 }, { device: "hub", top: true, at: 8 }, { device: "files", port: 1, kind: "live", from: "right", at: 10 }],
  cards: [{ id: "term", kind: "terminal", at: 2.2, out: 6.2, lines: [{ text: "$ agent call calendar.api" }, { text: "429 rate limit", tone: "error", highlight: true }] },
    { id: "meter", kind: "counter", at: 4.4, counter: { to: 5000, label: "requests today" } }]
};

test("hardware-world resolves a full-frame live plan the gates read as moving media", () => {
  const model = resolve(PARAMS);
  const plan = model.content.paint["world-world"];
  assert.equal(plan.kind, "world");
  assert.deepEqual([plan.width, plan.height], [1080, 1920]);
  assert.equal(model.layout.role, "media");
  assert.equal(model.layout.live, true);
  assert.deepEqual(model.layout.allowOcclusion, ["*"]);
  assert.deepEqual(model.layout.rect, { x: 0, y: 0, width: 1080, height: 1920 });
  // Legacy cables are copper, a top cable is live and glows in the accent.
  assert.equal(plan.cables[0].glow, undefined);
  assert.equal(plan.cables[1].glow, true);
  assert.equal(plan.cables[1].color, brand.colors.accent);
  assert.deepEqual(model.events.filter((event) => event.name === "plug").map((event) => event.time), [1.7, 9.4, 11.4]);
  // The automatic camera: sorted keys, first at the scene start, last at its end, never closer than 0.4 s.
  const times = plan.camera.map((key) => key.t);
  assert.equal(times[0], 0);
  assert.equal(times.at(-1), 15);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 0.4);
  // A portrait frame gets a taller vertical field of view than 42°.
  assert.ok(plan.camera[0].fov > 60 && plan.camera[0].fov < 75);
});

test("hardware-world refuses params it cannot draw, naming the path", () => {
  assert.throws(() => resolve({ devices: [{ id: "hub" }], cables: [{ device: "nope", at: 1 }] }), /params\.cables\[0\]\.device names no device/);
  assert.throws(() => resolve({ devices: [{ id: "hub" }], cables: [{ device: "hub", top: true, at: 1 }] }), /needs a socket on device "hub"/);
  assert.throws(() => resolve({ devices: [{ id: "a" }, { id: "a" }] }), /repeats "a"/);
  assert.throws(() => resolve({ ...PARAMS, camera: [{ at: 1, on: "ghost" }, { at: 3 }] }), /names no device or card/);
  assert.throws(() => resolve({ ...PARAMS, camera: [{ at: 1 }, { at: 1.2 }] }), /under 0\.4 s apart/);
});

test("the painter inlines as one self-contained script and its spans are frame-pure", () => {
  assert.deepEqual([...WORLD_MODULES], ["hardware-world"]);
  const window = {};
  new Function("window", WORLD_RUNTIME)(window);
  assert.equal(typeof window.lcPaintWorld, "function");
  assert.equal(worldSpan(0.5, 1, 2), 0);
  assert.equal(worldSpan(2, 1, 2), 0.5);
  assert.equal(worldSpan(5, 1, 2), 1);
});

test("a story with a WebGL scene renders on the GPU on a Mac and in software elsewhere", () => {
  const story = { scenes: [{ module: "hardware-world" }] };
  assert.equal(remotionGl(story, {}, "darwin"), "angle");
  assert.equal(remotionGl({ story }, {}, "linux"), "swangle");
  assert.equal(remotionGl(story, { LAUNCHCLIP_GL: "egl" }, "linux"), "egl");
  assert.equal(remotionGl({ scenes: [{ module: "stat-card" }] }, {}, "darwin"), null);
});

test("selection-box captions build word by word and box one key word per line with two handles", () => {
  const words = ["Now", "there", "is", "one", "socket"].map((text, i) => ({ text, start: i * 0.4, end: i * 0.4 + 0.3 }));
  const plan = captionPlan([{ id: "cap-001", start: 0, end: 2, words }], { type: "captions", preset: "selection-box", position: "top", emphasis: ["socket"] }, { format: { width: 1080, height: 1920 }, brand });
  const ids = JSON.stringify(plan.nodes);
  assert.equal((ids.match(/lc-cap-sel"/g) ?? []).length, 1);
  assert.equal((ids.match(/lc-cap-sel-h /g) ?? []).length, 2);
  assert.match(plan.css, /\.lc-cap-sel \{/);
  // Every other word dims once it has been said.
  assert.ok(plan.tweens.some((tween) => /-w0-t$/.test(tween.id) && tween.to.opacity === 0.42));
});

test("a peeking cameo rises from the bottom corner, cut by the frame edge", () => {
  const model = CHARACTER_MODULES["character-cameo"].resolve({ character: "maya", peek: true, side: "right", pose: "wave" }, { id: "host", format: { width: 1080, height: 1920, fps: 30 }, start: 0, duration: 3.6, brand });
  const actor = model.content.actors[0];
  assert.equal(actor.cut, 1920);
  assert.ok(actor.floor > 1920, "the feet are below the frame");
  assert.ok(actor.x > 540, "on the right");
  assert.equal(model.content.panel, null);
  assert.deepEqual(model.motion.enterFrom, { opacity: 1, x: 0, y: 384, scale: 1 });
  assert.throws(() => CHARACTER_MODULES["character-cameo"].resolve({ character: "maya", peek: true, card: { title: "x" } }, { id: "host", format: { width: 1080, height: 1920, fps: 30 }, start: 0, duration: 3.6, brand }), /takes no card or panel/);
});
