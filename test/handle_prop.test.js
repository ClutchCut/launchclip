// The hand-held control handle (characters/props.mjs): one hand, gripped on
// its shaft, in a cast scene and in a toon-world card.
import test from "node:test";
import assert from "node:assert/strict";
import { HAND_PROPS, drawHandProp, gripPoints } from "@launchclip/core/characters/props.mjs";
import { MODULES } from "@launchclip/core/catalog-h.mjs";
import { resolveModule } from "@launchclip/core/modules.mjs";

const brand = { colors: { bg: "#101820", primary: "#2a9d8f", accent: "#e9c46a", ink: "#101820", paper: "#f4f1ea" }, fonts: {} };

test("the handle is a one-hand prop gripped on its shaft, drawn without boxes", () => {
  assert.equal(HAND_PROPS.handle.hands, 1);
  assert.deepEqual(gripPoints("handle", { cx: 100, cy: 50, s: 1, side: "L" }), { L: { x: 100, y: 28 } });
  const { body } = drawHandProp("handle", brand.colors);
  assert.ok(body.length >= 4 && body.every((node) => ["path", "circle"].includes(node.tag)));
  assert.ok(JSON.stringify(body).includes(brand.colors.primary), "the grip takes the brand colour");
});

test("a cast-scene character holds the handle", () => {
  const story = { schema: "launchclip.story.v1", lane: "motion", brand, format: { width: 1080, height: 1920, fps: 30, duration: 4 }, cast: { characters: [{ id: "maya" }] }, scenes: [] };
  const scene = { id: "c", module: "cast-scene", start: 0, end: 4, params: { set: "standing", cast: [{ id: "maya", holds: "handle" }] } };
  const model = resolveModule(scene, { ...story, scenes: [scene] });
  assert.ok(model.content.contact.props.some((prop) => prop.prop === "handle"));
});

test("a toon-world card holds it in every drawing, and refuses a two-hand prop", () => {
  const resolve = (cast) => MODULES["toon-world"].resolve({ cast }, { id: "w", format: { width: 1080, height: 1920, fps: 30 }, start: 0, duration: 2, brand });
  const ops = (cast) => resolve(cast).content.paint["w-world"].cast[0].views.right.ops;
  const held = ops([{ id: "maya", holds: "handle" }]), bare = ops([{ id: "maya" }]);
  assert.ok(held.length > bare.length);
  assert.ok(held.some((op) => op.f === brand.colors.primary), "the grip is drawn");
  assert.throws(() => resolve([{ id: "maya", holds: "box" }]), /params\.cast\[0\]\.holds/);
});
