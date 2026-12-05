import assert from "node:assert/strict";
import test from "node:test";
import { resolveModule } from "@launchclip/core/modules.mjs";
import { uiCount, uiCountFormat } from "@launchclip/core/ui-objects.mjs";
import { paintUi } from "@launchclip/core/ui-runtime.mjs";

const story = { schema: "launchclip.story.v1", lane: "motion", format: { width: 1080, height: 1920, fps: 30, duration: 10 }, brand: { colors: { bg: "#000000", primary: "#f6b21c", accent: "#2f7df0", ink: "#000000", paper: "#ffffff" } } };
const rect = { x: 100, y: 400, width: 420, height: 880 };
const resolve = (elements) => resolveModule({ id: "s1", module: "ui-scene", start: 0, end: 10, params: { elements } }, story);
const paint = (model, t) => { const host = { innerHTML: "" }; paintUi(host, model.content.ui["s1-ui"], t); return host.innerHTML; };

test("a count runs at a steady rate, and a beat sends it on from where it is", () => {
  const el = { at: 1, first: { value: 0, to: 100, duration: 4 }, beats: [{ at: 3, set: { to: 90, duration: 2 } }] };
  assert.equal(uiCount(el, 0), 0);
  assert.equal(uiCount(el, 2), 25);
  assert.equal(uiCount(el, 3), 50);
  assert.equal(uiCount(el, 4), 70);
  assert.equal(uiCount(el, 9), 90);
  assert.equal(uiCountFormat(40000, ""), "40,000");
  assert.equal(uiCountFormat(8.25, "%"), "8.3");
});

test("two posts race, and their count spans its run for the holds gate", () => {
  const model = resolve([{ kind: "post", rect, at: 0, props: { name: "croissant", to: 40000, duration: 4 } }]);
  assert.match(paint(model, 2), />20,000</);
  assert.match(paint(model, 5), />40,000</);
  assert.equal(model.events.find((event) => event.name === "count").endTime, 4);
});

test("a token's focus dims the other parts", () => {
  const model = resolve([{ kind: "token", rect: { x: 100, y: 400, width: 800, height: 200 }, at: 0, props: { parts: [{ text: "900 " }, { text: "views", tone: "#4ade80", label: "walked past" }] }, beats: [{ at: 1, set: { focus: 1 } }] }]);
  assert.doesNotMatch(paint(model, 0.9), /opacity="0.25"|WALKED PAST/);
  assert.match(paint(model, 2), /opacity="0.25".*WALKED PAST/s);
});

test("a prop draws an icon or an illustration, loads its images first, and refuses what it cannot draw", () => {
  const prop = (props) => ({ kind: "prop", rect: { x: 100, y: 400, width: 300, height: 300 }, at: 0, enter: "cut", props });
  assert.match(paint(resolve([prop({ name: "heart" })]), 1), /<path d="M/);
  assert.match(paint(resolve([prop({ name: "clock" })]), 1), /<circle/);
  assert.match(paint(resolve([prop({ image: "assets/a.png" })]), 1), /src="assets\/a.png"/);
  assert.throws(() => resolve([prop({ name: "unicorn-horn" })]), /not a drawing/);
  assert.throws(() => resolve([prop({})]), /needs a name/);
  assert.throws(() => resolve([prop({ image: "https://x.test/a.png" })]), /assets\//);
});

test("the big drawings need their levels, and drive where they are told", () => {
  const prop = (props) => ({ kind: "prop", rect: { x: 40, y: 440, width: 1000, height: 840 }, at: 0, enter: "cut", props });
  const levels = ["1", "2", "3"].map((text) => ({ text }));
  const drive = { name: "milestones", levels, travel: [{ at: 0, level: 0 }, { at: 1, level: 0 }, { at: 2, level: 2 }, { at: 3, level: 1 }] };
  const model = resolve([prop(drive)]);
  const sign = (t) => [...paint(model, t).matchAll(/font-size="([\d.]+)"[^>]*>(\d)</g)].sort((a, b) => b[1] - a[1])[0][2];
  assert.deepEqual([sign(0.5), sign(2), sign(3)], ["1", "3", "2"]);
  assert.throws(() => resolve([prop({ name: "milestones", levels })]), /travel/);
  assert.throws(() => resolve([prop({ name: "burner" })]), /levels/);
  assert.throws(() => resolve([prop({ name: "steps", levels: [{ text: "1", at: 1 }, { text: "2", at: 1 }] })]), /after the level before/);
  assert.throws(() => resolve([prop({ name: "dial", levels: [{ text: "1", tone: '"><script>' }] })]), /tone/);
});

test("a token zooms to a part, and drops a struck one", () => {
  const model = resolve([{ kind: "token", rect: { x: 100, y: 400, width: 800, height: 400 }, at: 0, props: { parts: [{ text: "i" }, { text: "7", dropAt: 1 }, { text: "U" }] }, beats: [{ at: 3, set: { focus: 2, zoom: 0.8, faint: 0 } }] }]);
  assert.match(paint(model, 0.5), />7</);
  assert.doesNotMatch(paint(model, 2.5), />7</);
  assert.match(paint(model, 3.9), /scale\([2-9]/);
});
