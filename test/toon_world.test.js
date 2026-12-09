import test from "node:test";
import assert from "node:assert/strict";
import { MODULES } from "@launchclip/core/catalog-h.mjs";
import { WORLD_RUNTIME } from "@launchclip/core/world3d.mjs";
import { lwToonAt, lwToonCamera, lwToonShadowFit, lwToonShown } from "@launchclip/core/world3d-toon.mjs";
import { CAST_MODULES, SPEAKING_MODULES, resolveStory } from "@launchclip/core/story.mjs";
import { resolveModule } from "@launchclip/core/modules.mjs";
import { lipSyncGate } from "../src/quality_gates.js";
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
  assert.ok(maya.views.left.pool[0].length > 10 && maya.views.right.pool[0].length > 10, "both views are drawn");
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

// The drawing a card shows at t, as its list of ops.
const shown = (card, t, facing = "right") => card.views[facing].pool[lwToonShown(card, t)].map((i) => card.views[facing].ops[i]);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

test("a card blinks in four frames, from the story's blink range, and returns to its own drawing", () => {
  const plan = resolve({ cast: [{ id: "maya" }] }, { acting: { blink: [1, 1.2] } }).content.paint["w-world"];
  const [maya] = plan.cast, rest = shown(maya, 10);
  // Every change in the track belongs to a blink: half, shut, half, open again on the next frames.
  const changes = maya.track.slice(1);
  assert.ok(changes.length >= 8 && changes.length % 4 === 0, `blinks every 1–1.2 s: ${changes.length} changes`);
  for (let i = 0; i < changes.length; i += 4) {
    assert.ok(Math.abs(changes[i + 3][0] - changes[i][0] - 3 / 30) < 1e-3, "four frames long");
    assert.ok(same(shown(maya, changes[i + 3][0]), rest), "eyes open again on the rest drawing");
  }
});

test("a card's mouth follows its words and closes after them", () => {
  const words = [[0.3, 0.6, "hello", "h:50 ə:60 l:60 oʊ:130"], [0.65, 1.1, "there"]];
  const plan = resolve({ cast: [{ id: "maya", says: [{ from: 0.3, to: 1.1, words }] }] }).content.paint["w-world"];
  const [maya] = plan.cast, rest = shown(maya, 10.05);
  assert.ok(!same(shown(maya, 10.45), rest) && !same(shown(maya, 10.8), rest), "the mouth moves on the words");
  assert.ok(same(shown(maya, 11.3), rest), "and closes after them");
  const model = resolve({ cast: [{ id: "maya", says: [{ from: 0.3, to: 1.1, words }] }] });
  assert.ok(model.content.actors[0].speech.some((change) => change.open), "the lip-sync gate reads the same mouths");
  assert.ok(CAST_MODULES.includes("toon-world") && SPEAKING_MODULES.includes("toon-world"), "the story resolves its cues and words");
});

test("a pose cue eases in on twos and its gesture loops; a face change hides behind a blink", () => {
  // No blink falls in this pose change (blinks every 3–3.2 s from the story): its drawings change on twos.
  const quiet = resolve({ cast: [{ id: "maya", cues: [{ at: 0.4, pose: "shrug" }] }] }, { acting: { blink: [3, 3.2] } }).content.paint["w-world"].cast[0];
  const tween = quiet.track.map(([t]) => t).filter((t) => t >= 10.4 && t < 10.85);
  assert.ok(tween.length >= 4, "in-betweens through the pose change");
  for (let i = 1; i < tween.length; i += 1) assert.ok(tween[i] - tween[i - 1] > 1.5 / 30, "never a new drawing every frame");
  const plan = resolve({ cast: [{ id: "maya", cues: [{ at: 1, pose: "wave", expression: "delighted" }] }] }).content.paint["w-world"];
  const [maya] = plan.cast, times = maya.track.map(([t]) => t);
  assert.ok(times.filter((t) => t > 11.5).length > 6, "the wave loops while the pose holds");
  assert.ok(!same(shown(maya, 10.5), shown(maya, 13.9)));
  // The blink is shut on the frame the face changes.
  const at = times.findIndex((t) => Math.abs(t - 11) < 1e-3);
  assert.ok(at > 0 && Math.abs(times[at - 1] - (11 - 1 / 30)) < 1e-3, "a blink starts the frame before");
});

test("a walk crosses the ground slow-fast-slow with a gentle bob and stops with its feet together", () => {
  const plan = resolve({ cast: [{ id: "maya" }, { id: "theo", x: 2.5, cues: [{ at: 0.5, walk: { x: 1 } }] }], camera: [{ at: 0, on: "theo" }] }).content.paint["w-world"];
  const theo = plan.cast[1], [walk] = theo.walks;
  assert.deepEqual([walk.from, walk.to], [[2.5, 0], [1, 0]]);
  const x = (t) => lwToonAt(theo, t).x;
  const speed = (t) => Math.abs(x(t + 1 / 30) - x(t)) * 30;
  assert.ok(speed(walk.t0) < 0.2 && speed(walk.t1 - 1 / 30) < 0.2, "eases in and out");
  assert.ok(speed((walk.t0 + walk.t1) / 2) > 1 && speed((walk.t0 + walk.t1) / 2) < 1.6, "at a walking pace between");
  for (let t = walk.t0; t < walk.t1; t += 1 / 30) {
    const y = lwToonAt(theo, t).y;
    assert.ok(y >= 0 && y < theo.height * 0.013, "the bob lifts a little, never squashes");
  }
  assert.equal(x(14), 1);
  assert.ok(same(shown(theo, 13.9), shown(theo, 10.2)), "standing again in the drawing it started in");
  // The camera on theo follows him; while he walks he faces his way (left, toward x = 1).
  const cam = (t) => lwToonCamera(plan, t);
  assert.ok(Math.abs(cam(walk.t1).look[0] - cam(walk.t0).look[0] - (1 - 2.5)) < 1e-6);
  assert.equal(cam((walk.t0 + walk.t1) / 2).right.theo, 0);
  assert.throws(() => resolve({ cast: [{ id: "maya", cues: [{ at: 3.5, walk: { x: 8 } }] }] }), /params\.cast\[0\]\.cues\[0\]\.walk.*after the scene/);
  assert.throws(() => resolve({ cast: [{ id: "maya", cues: [{ at: 1, pose: "wave" }, { at: 1.2, pose: "cheer" }] }] }), /0\.45 s apart/);
  assert.throws(() => resolve({ cast: [{ id: "maya", cues: [{ at: 1, pose: "sit" }] }] }), /params\.cast\[0\]\.cues\[0\]\.pose/);
});

test("in a story, each card speaks its own dialogue words, cues and shots land on words, and the lip-sync gate holds the mouths", () => {
  const words = [
    { text: "Morning", start: 0.4, end: 0.9, speaker: "maya", phonemes: "m:80 ɔ:150 n:90 ɪ:80 ŋ:100" },
    { text: "neighbour.", start: 0.95, end: 1.6, speaker: "maya" },
    { text: "Hey!", start: 2.2, end: 2.7, speaker: "theo" }
  ];
  const story = resolveStory({ schema: "launchclip.story.v1", lane: "motion", format: { width: 1080, height: 1920, fps: 30, duration: 4 }, brand, cast: { characters: [{ id: "maya" }, { id: "theo" }] },
    scenes: [{ id: "street", module: "toon-world", start: 0, end: 4, params: { cast: [{ id: "maya" }, { id: "theo", cues: [{ at: "word:Hey", pose: "wave" }] }], camera: [{ at: 0 }, { at: "word:Hey", on: "theo" }] } }] }, { words });
  const scene = story.scenes[0];
  assert.equal(scene.params.cast[1].cues[0].at, 2.2);
  assert.equal(scene.params.camera[1].at, 2.2);
  assert.equal(scene.params.cast[0].says.length, 2, "maya's two words, theo's not");
  const actors = resolveModule(scene, story).content.actors;
  assert.ok(actors[0].speech.some((change) => change.open && change.time >= 0.4 && change.time < 1.6));
  assert.ok(actors[1].speech.some((change) => change.open && change.time >= 2.2));
  assert.equal(lipSyncGate({ resolved: story, words }).status, "passed");
});

test("each camera shot and acting cue is an event, so the state gate sees the scene change", () => {
  const model = resolve({ cast: [{ id: "maya", cues: [{ at: 0.8, pose: "wave" }, { at: 2.2, pose: "stand" }] }, { id: "theo" }], camera: [{ at: 0 }, { at: 1.6, on: "maya" }, { at: 2.8, on: "theo" }] });
  const times = (prefix) => model.events.filter((event) => event.name.startsWith(prefix)).map((event) => event.time);
  assert.deepEqual(times("shot-"), [11.6, 12.8], "the opening shot is the scene start, not an event");
  assert.ok(times("maya-cue-").includes(10.8) && times("maya-cue-").includes(12.2), "maya's cues, in composition time");
  assert.ok(model.events.filter((event) => event.role === "state").length === 4 && model.events.every((event) => event.cue === undefined), "four state events, and no sound rides on them");
});

test("a set replaces the town: places built from parts, spots in one world, and a reveal that pulls out over it", () => {
  for (const place of ["room", "canyon", "railway", "sea"]) {
    const plan = resolve({ set: { place, spots: 3 }, cast: [{ id: "maya" }] }).content.paint["w-world"];
    assert.equal(plan.town, undefined, `${place} has no town`);
    assert.ok(plan.set.parts.length > 20 && plan.set.ground.length && plan.set.scatter.length, `${place} is built from parts`);
    assert.ok(plan.set.reach >= 20, "the sun's shadow reaches every spot");
  }
  assert.ok(resolve({ set: { place: "railway" }, cast: [{ id: "maya" }] }).content.paint["w-world"].set.smoke.length, "the engine smokes");
  assert.ok(resolve({ set: { place: "street", spots: 3 }, cast: [{ id: "maya" }] }).content.paint["w-world"].town.houses.some((h) => h.x > 36), "the street stretches over its spots");
  const plan = resolve({ set: { place: "canyon", spots: 2, reveal: 12, time: "golden" }, cast: [{ id: "maya" }, { id: "theo", spot: 1, x: 0 }],
    camera: [{ at: 0, on: "maya" }, { at: 1.2, distance: "reveal", on: "maya" }, { at: 3, spot: 1, distance: "reveal", travel: 1.5 }] }).content.paint["w-world"];
  assert.equal(plan.cast[1].x, 18, "theo stands at spot 1, 18 along");
  const [close, reveal, ahead] = plan.camera;
  assert.ok(reveal.distance > 4 * close.distance && reveal.lift > close.lift, "the reveal pulls out and up");
  assert.deepEqual([ahead.target[0], ahead.distance], [18, reveal.distance], "then travels to the spot ahead at the same scale");
  assert.ok(plan.set.fog[0] > 10, "a long reveal pushes the haze back");
  assert.equal(plan.sun.color, "#ffc27a");
  // The painter's camera passes through the world between the two spots.
  const mid = lwToonCamera(plan, ahead.t - ahead.travel / 2).look[0];
  assert.ok(mid > 1 && mid < 17, `mid-travel the camera looks between the spots (${mid})`);
});

test("a set is deterministic, and refuses what it cannot build, naming the path", () => {
  const a = JSON.stringify(resolve({ set: { place: "sea", seed: 4 }, cast: [{ id: "maya" }] }).content.paint["w-world"].set);
  assert.equal(a, JSON.stringify(resolve({ set: { place: "sea", seed: 4 }, cast: [{ id: "maya" }] }).content.paint["w-world"].set));
  assert.throws(() => resolve({ set: { place: "moon" }, cast: [{ id: "maya" }] }), /params\.set\.place/);
  assert.throws(() => resolve({ set: { place: "room", spots: 2 }, cast: [{ id: "maya", spot: 2 }] }), /params\.cast\[0\]\.spot/);
  assert.throws(() => resolve({ cast: [{ id: "maya" }], camera: [{ at: 0, on: "maya", spot: 0 }] }), /params\.camera\[0\]\.spot/);
  // No set: the town as it was, with no set keys in the plan.
  const plain = resolve(PARAMS).content.paint["w-world"];
  assert.equal(plain.set, undefined);
  assert.equal(plain.sun.i, undefined);
  assert.equal(plain.town.road, undefined);
  assert.match(WORLD_RUNTIME, /function lwToonSet/);
});

test("toon-world's shadow box fits each shot: tight for a close-up, the whole reach for a wide, snapped to its texels", () => {
  const sun = [0.4, 0.6, 0.5], size = 2048;
  const close = lwToonShadowFit([3, 1, 0], 2, sun, 44, size), wide = lwToonShadowFit([3, 1, 0], 60, sun, 44, size);
  assert.ok(close.r <= 8, `a close-up's box is a few metres (${close.r})`);
  assert.equal(wide.r, 44, "a wide shot gets the world's reach, never more");
  // A small dolly keeps the same size step, and a small pan keeps the centre on the texel grid: edges never crawl.
  assert.equal(lwToonShadowFit([3, 1, 0], 2.1, sun, 44, size).r, close.r);
  const texel = 2 * close.r / size, n = Math.hypot(...sun), z = sun.map((v) => v / n);
  const x0 = [z[2], 0, -z[0]], xn = Math.hypot(...x0), x = x0.map((v) => v / xn);
  const along = lwToonShadowFit([3.0004, 1, 0], 2, sun, 44, size).centre.reduce((s, v, i) => s + v * x[i], 0) / texel;
  assert.ok(Math.abs(along - Math.round(along)) < 1e-6, "the centre sits on a texel");
  // Only the light's sideways axes are snapped: the centre stays on the look point's line along the sun.
  const d = close.centre.map((v, i) => v - [3, 1, 0][i]), off = Math.hypot(...d.map((v, i) => v - (d[0] * z[0] + d[1] * z[1] + d[2] * z[2]) * z[i]));
  assert.ok(off <= texel, "within a texel of the look point, across the light");
});
