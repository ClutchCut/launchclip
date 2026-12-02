import assert from "node:assert/strict";
import test from "node:test";
import { paletteContrast } from "@launchclip/core/style-seed.mjs";
import { asksForNewLook, designedThemes, pickTheme, themeFits } from "../src/theme_pick.js";
import { editingStyles } from "../src/editing_style.js";

const layout = (id) => editingStyles().find((entry) => entry.id === id);

test("every designed theme passes the palette contrast pairs", () => {
  for (const [name, pack] of designedThemes()) {
    const failing = paletteContrast(pack.brand.colors).filter((row) => !row.ok);
    assert.deepEqual(failing, [], name);
  }
});

test("a bare prompt gets a designed theme that fits the topic and the editing style's motion", () => {
  const motion = layout("motion-graphics");
  assert.equal(pickTheme("make a 30-second faceless video about how compound interest works", { editingStyle: motion }).name, "bold-creator");
  assert.equal(pickTheme("how black holes bend light", { editingStyle: motion }).name, "neon-explainer");
  assert.equal(pickTheme("a launch video for our new API tool", { editingStyle: motion }).name, "signal-ui");
  // A theme whose grammar the editing style does not use is skipped: history on motion graphics is not warm-documentary.
  assert.notEqual(pickTheme("the history of the printing press", { editingStyle: motion }).name, "warm-documentary");
  for (const id of ["motion-graphics", "animated-explainer", "talking-head-edit", "screen-recording"]) {
    for (const prompt of ["compound interest", "the history of rome", "how to set up git", "a recipe for pancakes", "anything at all"]) {
      const { name } = pickTheme(prompt, { editingStyle: layout(id) });
      assert.ok(themeFits(designedThemes().get(name), layout(id)), `${prompt} on ${id} → ${name}`);
    }
  }
});

test("only a request for a new look asks for a seeded style", () => {
  assert.ok(asksForNewLook("surprise me"));
  assert.ok(asksForNewLook("give it a fresh look"));
  assert.ok(!asksForNewLook("how compound interest works"));
});
