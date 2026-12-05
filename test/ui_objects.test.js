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

test("a reading lights the bar under what is read, and its sticker falls off", () => {
  const reading = (props) => resolve([{ kind: "reading", rect: { x: 140, y: 560, width: 800, height: 780 }, at: 0, enter: "cut", props: { line: 440, ...props } }]);
  const views = [{ at: 0, text: "i7-U", rest: 0, fill: [0, 0.25], tone: "#4f8cff" }, { at: 1, text: "i7-U", lit: [1], tone: "#4f8cff" }, { at: 3.3, text: "i7-U", lit: [3], notes: [{ under: 3, text: "15 W" }] }];
  const model = reading({ views, peel: { under: 1, at: 2 } });
  assert.match(paint(model, 0.5), /<rect x="0" y="440" width="200" height="16"/);
  assert.match(paint(model, 1.9), /<rect x="200" y="440" width="200" height="16"/);
  assert.doesNotMatch(paint(model, 1.9), /perspective\(1600px\)/);
  assert.match(paint(model, 2.5), /perspective\(1600px\)/);
  assert.match(paint(model, 3.95), />15 W</);
  assert.throws(() => reading({}), /views/);
  assert.throws(() => reading({ views: [{ at: 0, text: "i7", lit: [2] }] }), /places of characters/);
  assert.throws(() => reading({ views, peel: { under: 9, at: 2 } }), /under/);
});

test("tills open as they are counted", () => {
  const model = resolve([{ kind: "tills", rect: { x: 40, y: 560, width: 1000, height: 280 }, at: 0, enter: "cut", props: { to: 12, duration: 2 } }]);
  assert.doesNotMatch(paint(model, 1), />12</);
  assert.match(paint(model, 3), />12</);
});
