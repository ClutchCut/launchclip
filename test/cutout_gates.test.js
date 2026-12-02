// A cutout presenter (docs/FORMATS_CATALOGUE_RFC.md §4) is on screen, in its band, the whole way:
// the density gate counts the band as filled, and above-band coverage and face time are advisory.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolveStory } from "@launchclip/core/story.mjs";
import { densityGate } from "../src/direction_guardrails.js";
import { coverageGate } from "../src/quality_gates.js";

const read = async (file) => JSON.parse(await readFile(new URL(file, import.meta.url), "utf8"));
const cutout = async () => read("../examples/story/cutout-presenter/storyboard.json");

test("density: the cutout presenter's band fills the bottom third", async () => {
  const story = resolveStory(await cutout());
  // Cards only in the panel above the band, the whole 10 s.
  const rects = [{ id: "card", role: "text", rect: { x: 80, y: 300, width: 920, height: 700 }, start: 0, end: 10 }];
  assert.equal(densityGate(story, { rects, profile: "shorts" }).status, "passed");
  // The same cards over a full-frame recording leave the bottom third to the plate.
  const full = resolveStory({ ...(await cutout()), layout: undefined });
  assert.ok(densityGate(full, { rects, profile: "shorts" }).findings.some((finding) => /bottom third/.test(finding.detail)));
});

test("coverage: a cutout's coverage and face time over the band are advisory", async () => {
  const profile = await read("../kit/profiles/short-talking-head.json");
  const story = await cutout();
  const gate = coverageGate({ resolved: resolveStory(structuredClone(story)), words: [], map: null, profile });
  assert.ok(!gate.errors.some((entry) => /coverage|face_time/.test(entry)), gate.errors.join("\n"));
  assert.ok(gate.advisory.some((entry) => /face_time|coverage/.test(entry)));
  // Without the cutout the same measures fail.
  const full = coverageGate({ resolved: resolveStory({ ...structuredClone(story), layout: undefined }), words: [], map: null, profile });
  assert.ok(full.errors.some((entry) => /coverage|face_time/.test(entry)), JSON.stringify(full));
});

test("density: a long-form footage story's recording is the picture, not an empty plate", async () => {
  const rects = [{ id: "card", role: "text", rect: { x: 80, y: 300, width: 920, height: 700 }, start: 0, end: 10 }];
  const long = await cutout();
  long.layout = undefined;
  long.format = { ...long.format, duration: 600 };
  assert.equal(densityGate(resolveStory(long), { rects, profile: "shorts" }).status, "passed");
});
