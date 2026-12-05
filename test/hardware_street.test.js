import test from "node:test";
import assert from "node:assert/strict";
import { MODULES } from "@launchclip/core/catalog-h.mjs";
import { WORLD_RUNTIME, worldShotCamera } from "@launchclip/core/world3d.mjs";

const brand = { colors: { bg: "#05070b", primary: "#4f8cff", accent: "#2fd0c8", ink: "#000000", paper: "#ffffff" }, fonts: {} };
const SHOP = { id: "ours", sign: "ab-12", x: 3, missing: { letter: 1, back: 2 }, letters: [{ at: 1, on: [3], rest: 0.1 }], lamp: { letter: 4, light: [{ at: 1, to: 1 }] } };
const resolve = (shop, camera = [{ at: 0, on: "ours" }, { at: 3, on: "ours.3", distance: 5 }], street = {}) =>
  MODULES["hardware-world"].resolve({ finish: "cinematic", street: { shops: [{ ...SHOP, ...shop }], ...street }, camera }, { id: "w", format: { width: 1080, height: 1920, fps: 30 }, start: 10, duration: 4, brand }).content.paint["w-world"];

test("a street needs no devices, and its keys come out in film time, letter by letter", () => {
  const plan = resolve({}), [shop] = plan.street.shops;
  assert.deepEqual(plan.devices, []);
  assert.deepEqual(shop.letters.map((keys) => keys.at(-1).v), [0.1, 0.1, 0.1, 1, 0.1]);
  assert.equal(shop.letters[3].at(-1).t, 11);
  assert.deepEqual(shop.missing, { i: 1, back: 12, gone: 14 });
  // The camera lands facing the letter: the fourth of five, right of the middle of an 8-wide sign.
  assert.equal(worldShotCamera(plan, 13).look[0], 4.6);
  assert.match(WORLD_RUNTIME, /function lwStreet/);
  assert.doesNotThrow(() => new Function("window", WORLD_RUNTIME));
});

test("a street refuses letters, shops and times that are not there", () => {
  assert.throws(() => resolve({ missing: { letter: 5 } }), /missing\.letter/);
  assert.throws(() => resolve({ letters: [{ at: 1, on: [9] }] }), /letters\[0\]\.on\[0\]/);
  assert.throws(() => resolve({ house: [{ at: 9, to: 1 }] }), /house\[0\]\.at/);
  assert.throws(() => resolve({}, [{ at: 0, on: "theirs" }, { at: 2, on: "ours" }]), /names nothing in the world/);
});

test("a crowd walks in film time, and quiet letters rest dimmer", () => {
  const plan = resolve({ star: 1, quiet: [4], party: 2 }, undefined, { crowd: [[{ at: 0, x: 1, z: 2 }, { at: 2, x: 3, z: -1, in: true }]] }), [shop] = plan.street.shops;
  assert.deepEqual(shop.letters.map((keys) => keys.at(-1).v.toFixed(2)), ["0.10", "0.10", "0.10", "1.00", "0.03"]);
  assert.deepEqual([shop.star, shop.party], [1, 12]);
  assert.deepEqual(plan.street.crowd, [[{ t: 10, x: 1, z: 2, dur: 0.9 }, { t: 12, x: 3, z: -1, dur: 0.9, in: true }]]);
  assert.throws(() => resolve({ quiet: [5] }), /quiet\[0\]/);
  assert.throws(() => resolve({}, undefined, { crowd: [[]] }), /crowd\[0\]/);
});

test("letters keep the colour of what they mean, and a street can have its own sky, tram and back wall", () => {
  const plan = resolve({ parts: [{ on: [3, 4], tone: "#ffd23f" }], look: "worn", back: { cables: 3, lamps: 20 } }, undefined, { sky: ["autumn", "morning"], tram: { at: 3, from: 0, to: 9, say: ["2017", "2018"] } }), [shop] = plan.street.shops;
  assert.deepEqual(shop.hues, [null, null, null, "#ffd23f", "#ffd23f"]);
  assert.deepEqual([shop.old, shop.worn, shop.back], [true, true, { cables: 3, lamps: 20 }]);
  assert.deepEqual([plan.street.sky, plan.street.tram.t], [["autumn", "morning"], 13]);
  assert.throws(() => resolve({ parts: [{ on: [5], tone: "accent" }] }), /parts\[0\]\.on\[0\]/);
  assert.throws(() => resolve({}, undefined, { sky: ["dusk", "noon"] }), /sky\[1\]/);
});
