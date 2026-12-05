import assert from "node:assert/strict";
import test from "node:test";
import { chooseEditingStyle, editingStyleProfile, editingStyles, loadEditingStyle, namedEditingStyle } from "../src/editing_style.js";

const byId = (id) => editingStyles().find((layout) => layout.id === id);

test("an editing style named in the prompt by title or alias resolves to its layout", () => {
  assert.equal(namedEditingStyle("Make a motion graphics video about bees").id, "motion-graphics");
  assert.equal(namedEditingStyle("a Faceless-Animation explainer on rent").id, "motion-graphics");
  assert.equal(namedEditingStyle("greenscreen me talking about tax").id, "cutout-presenter");
  assert.equal(namedEditingStyle("an animated explainer about tides").id, "animated-explainer");
  assert.equal(namedEditingStyle("cutout presenter please").id, "cutout-presenter");
  // The longest name wins: "talking head with cutout" over "talking head".
  assert.equal(namedEditingStyle("talking head with cutout").id, "cutout-presenter");
  // Whole words only.
  assert.equal(namedEditingStyle("my cartoonist friend"), null);
  assert.equal(namedEditingStyle("tax tips for sole traders"), null);
});

test("a named ready style the lane can carry is pinned; otherwise the default is chosen and the reason given", () => {
  const pinned = chooseEditingStyle("faceless animation on rent vs buy", { lane: "motion" });
  assert.equal(pinned.layout.id, "motion-graphics");
  assert.equal(pinned.pinned, true);
  assert.match(pinned.reason, /faceless animation/);

  const split = chooseEditingStyle("a split screen explainer", { lane: "footage-led" });
  assert.equal(split.layout.id, "split-screen");
  assert.equal(split.pinned, true);

  // A planned footage style (whichever is still unbuilt) is reported and the default is used.
  const unbuilt = editingStyles().find((layout) => layout.status === "planned" && layout.lanes?.includes("footage"));
  if (unbuilt) {
    const planned = chooseEditingStyle(`a ${unbuilt.title.toLowerCase()} about bees`, { lane: "footage-led" });
    assert.equal(planned.layout.id, "talking-head-edit");
    assert.equal(planned.pinned, false);
    assert.match(planned.warning, new RegExp(`${unbuilt.title} .* not built yet`));
  }

  const noFootage = chooseEditingStyle("a talking head edit about bees", { lane: "motion" });
  assert.equal(noFootage.pinned, false);
  assert.match(noFootage.warning, /needs footage/);

  assert.equal(chooseEditingStyle("bees", { lane: "footage-led" }).layout.id, "talking-head-edit");
  assert.equal(chooseEditingStyle("bees", { lane: "motion", animation: true }).layout.id, "animated-explainer");
  assert.equal(chooseEditingStyle("bees", { lane: "motion" }).layout.id, "motion-graphics");
  // A chosen style pack that is a whole format brings the format; a plain look, or a recording, does not.
  assert.equal(chooseEditingStyle("bees", { lane: "motion", style: "object-explainer" }).layout.id, "object-explainer");
  assert.equal(chooseEditingStyle("bees", { lane: "motion", style: "signal-ui" }).layout.id, "motion-graphics");
  assert.equal(chooseEditingStyle("bees", { lane: "footage-led", style: "object-explainer" }).layout.id, "talking-head-edit");
});

test("the style's own profile that fits the story's shape", () => {
  const layout = byId("motion-graphics");
  assert.equal(editingStyleProfile(layout, { lane: "motion", format: { width: 1080, height: 1920, duration: 30 } }), "short-motion");
  assert.equal(editingStyleProfile(layout, { lane: "motion", format: { width: 1920, height: 1080, duration: 120 } }), "explainer-motion");
});

test("every shipped editing style is well formed, and motion graphics carries its edit spec", () => {
  for (const layout of editingStyles()) {
    assert.equal(layout.schema, "launchclip.layout.v1");
    assert.ok(layout.title && Array.isArray(layout.aliases) && Array.isArray(layout.lanes), layout.id);
  }
  const motion = byId("motion-graphics");
  assert.equal(motion.edit.energy, "high");
  assert.equal(motion.edit.motion.feel.preset, "kinetic");
  assert.equal(motion.edit.sound.sfx, "every-hit");
});

test("a long video takes the long-form profile, not the style's short one", async () => {
  const layout = await loadEditingStyle("talking-head-edit");
  assert.equal(editingStyleProfile(layout, { lane: "footage-led", format: { width: 1920, height: 1080, duration: 1200 } }), null);
  assert.equal(editingStyleProfile(layout, { lane: "footage-led", format: { width: 1080, height: 1920, duration: 30 } }), "short-talking-head");
});
