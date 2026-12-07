// The sets layer (src/learn/sets.js): pixel measures, place labels, and picks the toon world builds.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { MODULES } from "@launchclip/core/catalog-h.mjs";
import { learnSets, setFeatures, setsLabelProblems, SETS_LABELS_SCHEMA } from "../src/learn/sets.js";

const frame = (width, height, paint) => {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set(paint(x, y), (y * width + x) * 3);
  return { width, height, data };
};

test("set features: a flat frame has no texture or glows; checks add texture, a small bright blob is a glow", () => {
  const flat = setFeatures(frame(300, 300, () => [90, 90, 90]));
  assert.deepEqual([flat.texture, flat.glows, flat.materials], [0, 0, 1]);
  const busy = setFeatures(frame(300, 300, (x, y) => ((x ^ y) & 1 ? [40, 60, 90] : [140, 120, 80])));
  assert.ok(busy.texture > 20, `texture ${busy.texture}`);
  const lamp = setFeatures(frame(300, 300, (x, y) => (Math.hypot(x - 232, y - 82) < 14 ? [255, 250, 230] : [50, 50, 60])));
  assert.equal(lamp.glows, 1);
  assert.ok(lamp.key[0] > 0.3 && lamp.key[1] < -0.3, "the key sits up and to the right");
});

const place = (over = {}) => ({ from: 0, to: 10, type: "canyon", indoor: false, enters: "start", layers: 4, dressing: "dense", time: "golden", key: "back", glows: 2, shafts: true, haze: "light", figure: [0.5, 0.1], ...over });

test("place labels are checked against their schema", () => {
  assert.deepEqual(setsLabelProblems({ schema: SETS_LABELS_SCHEMA, world: "one", places: [place(), place({ from: 10, to: 20, enters: "travel", type: "railway" })] }), []);
  const bad = setsLabelProblems({ schema: SETS_LABELS_SCHEMA, world: "many", places: [place({ enters: "cut", type: "moon", figure: [2] })] });
  assert.ok(bad.some((p) => /world/.test(p)) && bad.some((p) => /type/.test(p)) && bad.some((p) => /figure/.test(p)) && bad.some((p) => /places\[0\]\.enters must be start/.test(p)), bad.join("; "));
});

test("learned sets: places and rules from labels, and picks the toon world resolves", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "sets-"));
  const videos = ["a", "b", "c"].map((id) => ({ id, path: `${id}.mp4` }));
  for (const { id } of videos) await writeFile(path.join(dir, `${id}.sets.json`), JSON.stringify({ schema: SETS_LABELS_SCHEMA, world: "one", places: [place(), place({ from: 10, to: 20, enters: "travel", type: "station", time: "interior", indoor: true }), place({ from: 20, to: 30, enters: "travel", type: "desert" })] }));
  const measure = async () => ({ frames: 4, texture: 2, materials: 50, haze: 0.2, glows: 3, value: 0.5, key_x: 0, key_y: 0.2, per_frame: [] });
  const { data: learned, unreliable, status } = await learnSets({ dir, videos }, { layers: { motion: { construction: "3d" } } }, { measure });
  assert.equal(status, undefined);
  assert.equal(learned.construction, "3d");
  assert.deepEqual(learned.places.map((p) => [p.type, p.build]), [["canyon", "canyon"], ["desert", "canyon"], ["station", "railway"]]);
  assert.ok(learned.rules.some((r) => r.id === "world.one" && r.rule === "rule"));
  assert.ok(learned.rules.some((r) => r.id === "connect.travel"));
  assert.equal(learned.ranges.places.reveal_heights.p50, 10);
  assert.deepEqual(learned.picks[0].set, { place: "canyon", spots: 3, time: "golden", dressing: "dense", haze: 0.3, glows: 2, shafts: 4, reveal: 10 });
  assert.equal(learned.picks[1].set.time, "day", "an interior's pick lights it by day");
  for (const { set } of learned.picks) MODULES["toon-world"].resolve({ set, cast: [{ id: "maya" }] }, { id: "w", format: { width: 1080, height: 1920, fps: 30 }, start: 0, duration: 4, brand: { colors: { bg: "#000000", primary: "#3b82f6", accent: "#19e0c0", ink: "#000000", paper: "#ffffff" }, fonts: {} } });
  assert.ok(unreliable.includes("sets.pixels") && !unreliable.includes("sets.places"));
  // No labels: the pixel ranges, and the places unreliable.
  const bare = await learnSets({ dir: await mkdtemp(path.join(tmpdir(), "sets-")), videos }, {}, { measure });
  assert.deepEqual([bare.status, bare.data.places, bare.data.picks, bare.data.ranges.pixels.texture.p50], ["unreliable", [], [], 2]);
  assert.ok(bare.unreliable.includes("sets.places"));
});
