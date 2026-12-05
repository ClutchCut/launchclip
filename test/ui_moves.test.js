// Moving ui-scene elements: toss, moves, from and becomes, as the painter
// places them and as the layout, safe-zone and pace checks see them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { resolveModule } from "@launchclip/core/modules.mjs";
import { resolveStory } from "@launchclip/core/story.mjs";
import { uiPoseAt } from "@launchclip/core/ui-paint.mjs";
import { paintUi } from "@launchclip/core/ui-runtime.mjs";

const { story } = JSON.parse(readFileSync(new URL("./fixtures/parity/h-ui-scene-moves-portrait.json", import.meta.url), "utf8"));
const resolve = (change = () => {}) => {
  const copy = structuredClone(story);
  change(Object.fromEntries(copy.scenes[0].params.elements.map((element) => [element.id, element])));
  const resolved = resolveStory(copy);
  return resolveModule(resolved.scenes[0], resolved);
};
const model = resolve(), spec = model.content.ui["moves-ui"];
const node = (id) => spec.elements.find((element) => element.id === id);
const near = (a, b, within = 1) => assert.ok(Math.abs(a - b) <= within, `${a} is not near ${b}`);

test("toss lands fast with no bounce; a move stays where it lands; from starts inside its source", () => {
  const tube = node("a"), rest = tube.rect.y + tube.rect.height / 2;
  const offsets = [0, 0.1, 0.2, 0.27, 0.34, 1].map((t) => uiPoseAt(tube, tube.at + t).y - rest);
  assert.ok(offsets.every((y, k) => y >= 0 && (!k || y <= offsets[k - 1])), "only ever up, never past its rest");
  assert.ok(offsets[3] < 0.05 * offsets[0]);
  near(uiPoseAt(node("crown"), 4.2).x, 736 + 60);
  const start = uiPoseAt(node("badge-a"), 0.8);
  near(start.x, tube.rect.x + tube.rect.width / 2);
  assert.ok(start.s <= 0.4);
});

test("becomes: the next element starts at the old one's box, also out of a row inside a panel", () => {
  const old = uiPoseAt(node("badge-b"), 4.3), next = uiPoseAt(node("seal"), 4.3);
  near(next.x, old.x); near(next.y, old.y); near(next.s * 480, old.s * 156);
  const title = uiPoseAt(node("title"), 6.6);
  near(title.s, 0.44, 0.01);
  near(title.y, 660 + 164 + 36);
});

test("a moving element smears along its path and is sharp at rest", () => {
  const paint = (t) => { const host = {}; paintUi(host, spec, t); return host.innerHTML; };
  const [, x, y] = paint(0.14).match(/uism-.*?stdDeviation="([\d.]+) ([\d.]+)"/);
  assert.ok(Number(y) > 5 && Number(x) < 1);
  assert.doesNotMatch(paint(1.4), /uism-/);
  assert.equal(paint(4.4), paint(4.4));
});

test("the checks see each place an element rests, and each move is an event", () => {
  const parts = [{ ...model.layout, id: "hero" }, ...model.layout.parts];
  const at = (id) => parts.find((part) => part.id === id)?.rect.x;
  assert.deepEqual([at("el-4"), at("el-4-1")], [224, 736]);
  assert.equal(model.events.filter((event) => event.name === "move").length, 4);
  assert.throws(() => resolve(({ title }) => { title.moves[0].rect.y = 100; }), /moves\[0\]\.rect.*safe zone/s);
  assert.throws(() => resolve(({ crown }) => { crown.moves[0].rect.x = 1000; }), /moves\[0\]\.rect.*stage/s);
});

test("links that cannot be drawn are refused", () => {
  assert.throws(() => resolve((e) => { e.seal.at = 5; }), /give both the same time/);
  assert.throws(() => resolve((e) => { e["badge-a"].from = "nobody"; }), /not the id of another element/);
  assert.throws(() => resolve((e) => { e["badge-a"].from = "b"; }), /not on screen/);
  assert.throws(() => resolve((e) => { e["badge-a"].enter = "pop"; }), /drop its enter/);
});
