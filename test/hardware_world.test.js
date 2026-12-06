import test from "node:test";
import assert from "node:assert/strict";
import { MODULES } from "@launchclip/core/catalog-h.mjs";
import { MODULES as CHARACTER_MODULES } from "@launchclip/core/catalog-characters.mjs";
import * as THREE from "three";
import { WORLD_FALL, WORLD_MODULES, WORLD_RUNTIME, worldCameraAt, worldDriven, worldPortAt, worldShotCamera, worldSpan } from "@launchclip/core/world3d.mjs";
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
  assert.deepEqual([...WORLD_MODULES], ["hardware-world", "toon-world"]);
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

test("devices come as a box, a mini or a rack, and each refuses another form's params", () => {
  const model = resolve({ devices: [{ id: "rack", form: "rack", units: 5 }, { id: "mini", form: "mini", tone: "#ff6a00" }] });
  const [rack, mini] = model.content.paint["world-world"].devices;
  assert.equal(rack.ports, 5, "a rack has a port per unit");
  const ys = Array.from({ length: 5 }, (_, i) => worldPortAt(rack, i)[1]);
  for (let i = 1; i < ys.length; i++) assert.ok(ys[i] > ys[i - 1], "rack ports climb unit by unit");
  assert.ok(ys.at(-1) < rack.h);
  assert.equal(mini.body, "#ff6a00");
  assert.ok(mini.w < 1 && mini.h < 0.4);
  // A device lands (the build event) when its fall ends, not when it starts.
  assert.equal(model.events.find((event) => event.id === "world-rack-land").time, rack.at + WORLD_FALL);
  assert.throws(() => resolve({ devices: [{ id: "m", form: "mini", size: "hero" }] }), /size is for form "box" only/);
  assert.throws(() => resolve({ devices: [{ id: "b", units: 3 }] }), /units is for form "rack" only/);
  assert.throws(() => resolve({ devices: [{ id: "r", form: "rack", socket: { at: 1 } }] }), /a rack has no socket/);
});

test("a trunk lands a junction and splits into a branch per device, each plugging in after the trunk", () => {
  const model = resolve({ devices: [{ id: "a", form: "mini", x: -1.2, z: 2 }, { id: "b", form: "mini", x: 1.2, z: 2 }], trunks: [{ to: ["b", { device: "a", port: 1 }], kind: "power", at: 2 }] });
  const plan = model.content.paint["world-world"];
  assert.equal(plan.junctions.length, 1);
  const [trunk, ...branches] = plan.cables;
  assert.equal(trunk.junction, 0);
  assert.ok(trunk.radius > branches[0].radius, "the trunk is the thick one");
  assert.deepEqual(branches.map((cable) => [cable.device, cable.port]), [["a", 1], ["b", 0]], "branches run left to right");
  for (const branch of branches) assert.ok(branch.at >= trunk.at + trunk.dur, "a branch waits for the trunk");
  assert.ok(plan.cables.every((cable) => cable.glow && cable.flow === "in" && cable.color === "#ffc53d"));
  assert.ok(plan.junctions[0].z > branches[0].to[2], "the junction sits in front of the devices");
  assert.throws(() => resolve({ devices: [{ id: "a" }], trunks: [{ to: ["ghost"], at: 1 }] }), /params\.trunks\[0\]\.to\[0\]\.device names no device/);
});

test("a cutaway shows parts, stands in front of its device and is framed head-on", () => {
  const model = resolve({ devices: [{ id: "hub" }], cards: [{ id: "cut", kind: "cutaway", at: 1, parts: [{ label: "CPU" }, { label: "SIGNING CHIP", highlight: true }] }], camera: [{ at: 0 }, { at: 1.2, on: "cut", distance: "close" }] });
  const plan = model.content.paint["world-world"], card = plan.cards[0], shot = plan.camera[1];
  assert.ok(card.z > plan.devices[0].z + plan.devices[0].d / 2, "in front of the device");
  assert.equal(shot.pos[0], card.x, "head-on");
  assert.ok(shot.pos[2] - card.z >= 3.8, "far enough back to see the whole card");
  assert.throws(() => resolve({ devices: [{ id: "hub" }], cards: [{ kind: "cutaway", at: 1, parts: [{ label: "CPU" }] }] }), /parts/);
  assert.throws(() => resolve({ devices: [{ id: "hub" }], cards: [{ kind: "terminal", at: 1, theme: "light", lines: [{ text: "x" }] }] }), /theme is for a window card only/);
  // An error line glows in its own tone.
  const term = resolve({ devices: [{ id: "hub" }], cards: [{ kind: "terminal", at: 1, lines: [{ text: "403", tone: "error", highlight: true }] }] }).content.paint["world-world"].cards[0];
  assert.equal(term.lines[0].highlight, term.lines[0].color);
});

test("each camera shot lands within a second of its own time and the camera never stops", () => {
  const plan = resolve(PARAMS).content.paint["world-world"];
  const state = { posCurve: new THREE.CatmullRomCurve3(plan.camera.map((key) => new THREE.Vector3(...key.pos)), false, "centripetal"), lookCurve: new THREE.CatmullRomCurve3(plan.camera.map((key) => new THREE.Vector3(...key.look)), false, "centripetal") };
  for (const key of plan.camera.slice(1, -1)) {
    const at = worldCameraAt(THREE, state, plan, key.t + 1).pos;
    assert.ok(at.distanceTo(new THREE.Vector3(...key.pos)) < 0.6, `on the shot at ${key.t} s a second later`);
    const before = worldCameraAt(THREE, state, plan, key.t - 0.05).pos;
    assert.ok(before.distanceTo(new THREE.Vector3(...key.pos)) > 0.3, `not there yet just before ${key.t} s`);
  }
  let last = null;
  for (let frame = 0; frame <= 15 * 30; frame++) {
    const pos = worldCameraAt(THREE, state, plan, frame / 30).pos;
    if (last) assert.ok(pos.distanceTo(last) > 1e-4, `moving at frame ${frame}`);
    last = pos;
  }
});

const CINEMA = {
  finish: "cinematic", devices: [{ id: "a", form: "laptop", sticker: "A-100" }, { id: "b", form: "laptop", x: 2.9, z: 0, sticker: "B-200", screen: { bar: [{ to: 0.25 }, { at: 11.5, to: 1 }] } }],
  lanes: [{ id: "slow", count: 4 }, { id: "fast", count: 12 }],
  camera: [{ at: 0 }, { at: 3, on: "b.sticker" }, { at: 5, on: "shop", travel: 1, through: "b" }, { at: 8, on: "fast", ride: 12 }, { at: 11, on: "wide", travel: 1, through: "b" }]
};

test("the cinematic camera lands each shot on its time and dives through a door with no jump", () => {
  const plan = resolve(CINEMA).content.paint["world-world"], door = plan.camera[2].door;
  // Everything in the shop's scale: a path that jumps nowhere is a dive with no cut.
  const seen = t => { const view = worldShotCamera(plan, t), eye = view.eye ?? view; return { ...view, eye }; };
  assert.ok(seen(4.1).through && !seen(4.1).inside, "still outside, looking through the door");
  assert.equal(seen(5).inside, true);
  assert.equal(seen(11).inside, false);
  let crossings = 0;
  for (let frame = 4 * 240 + 1; frame < 5 * 240; frame++) {
    const a = seen(frame / 240), b = seen((frame + 1) / 240);
    const step = Math.hypot(...a.eye.pos.map((v, k) => b.eye.pos[k] - v));
    assert.ok(step < 0.06 * a.eye.near, `no jump at ${frame / 240}`);
    if (a.inside !== b.inside) { crossings++; assert.ok(Math.abs(a.pos[2] - door.pos[2]) < 0.12, "it crosses at the door"); }
  }
  assert.equal(crossings, 1);
  assert.throws(() => resolve({ ...CINEMA, camera: [{ at: 0 }, { at: 3, on: "shop" }] }), /name the laptop whose bar it goes through/);
  assert.throws(() => resolve({ devices: [{ id: "a" }], lanes: [{ id: "r", count: 2 }] }), /needs finish "cinematic"/);
});

test("a lane's flow is the integral of its speed, and groups of checkouts never overlap", () => {
  const speed = [{ t: 0, v: 10 }, { t: 2, v: 30 }];
  let sum = 0;
  for (let i = 0; i < 4000; i++) { const t = i / 1000; sum += 0.001 * (t < 2 ? 10 : 10 + 20 * Math.min(1, (t - 2) / 0.7)); }
  assert.ok(Math.abs(worldDriven(speed, 4) - sum) < 0.05);
  const [slow, fast] = resolve(CINEMA).content.paint["world-world"].lanes;
  assert.ok(fast.pos[0] - slow.pos[0] > (4 + 12) * 1.5 / 2);
});

test("a stopped melon, a room and a plate resolve to film times, and refuse what they cannot draw", () => {
  const shop = { melon: { lanes: "slow", lane: 3, at: 6 }, errand: { lanes: "slow", at: 8 } };
  const plate = [{ at: 10, bars: [{ to: 0.25, tone: "primary" }] }];
  const plan = resolve({ ...CINEMA, room: "table", shop, plate }).content.paint["world-world"];
  assert.equal(plan.shop.melon.t, plan.start + 6);
  assert.ok(plan.shop.melon.wrong > plan.shop.melon.t);
  assert.equal(plan.plate[0].bars[0].main, true);
  assert.throws(() => resolve({ ...CINEMA, shop: { melon: { lanes: "none", at: 6 } } }), /names no lanes/);
  assert.equal(plan.shop.errand.wall < plan.shop.errand.z, true);
  assert.throws(() => resolve({ devices: [{ id: "a" }], room: "table" }), /needs finish "cinematic"/);
  const device = { id: "a", form: "laptop", screen: { bar: Array.from({ length: 24 }, (_, i) => ({ at: i / 4, to: 1 })), film: 1, done: 2 } };
  const film = resolve({ finish: "cinematic", room: "table", devices: [device], camera: [{ at: 0 }, { at: 1 }] }).content.paint["world-world"];
  assert.equal(film.devices[0].screen.done, film.start + 2);
  const album = { finish: "cinematic", room: "table", devices: [device], photos: { at: 0.5 }, tokens: [{ id: "x", kind: "badge", on: "a", at: 0, lose: 1 }], camera: [{ at: 0 }, { at: 1 }] };
  const wall = resolve(album).content.paint["world-world"];
  assert.equal(wall.photos.lands, wall.devices[0].screen.film);
  assert.equal(wall.tokens[0].lose, wall.start + 1);
  assert.throws(() => resolve({ ...album, devices: [{ id: "a", form: "laptop" }] }), /bar opens into a film/);
});
