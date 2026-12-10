// The Blender layout stage (docs/BLENDER_RFC.md) without Blender: the plans
// LaunchClip hands to layout.py, the approval and freshness rules, and the
// reference half a story brief gains from an approved layout.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { renderSize, setErrors, shotRender, standinFigure, starterSet, STANDIN_COLOURS } from "../src/layout/plan.js";
import { approvedLayouts, approveLayout, LAYOUT_FILE, layoutInputs, SET_FILE, specHash } from "../src/layout/run.js";
import { storyBrief, storyRefusalReason } from "../src/generate/brief.js";
import { storyProject } from "./helpers/hand_in_project.js";

const BIBLE = {
  world: { kind: "park", props: ["starting-gate"] },
  cast: { characters: [
    { id: "foal", name: "Foal", position: "left", description: "Foal is a young horse, small size." },
    { id: "mare", name: "Mare", position: "right", description: "Mare is a grown horse, large size." }
  ] }
};
const shot = (extra) => ({ id: "s1", start: 10, end: 13, seconds: 3, who: ["foal", "mare"], framing: "wide", actions: [], lines: [], ...extra });

test("starter sets: ground outside, walls inside, the bible's props as blocks; setErrors names bad blocks", () => {
  const park = starterSet(BIBLE);
  assert.equal(park.place, "park");
  assert.deepEqual(park.blocks.map((block) => block.id).filter((id) => !id.startsWith("tree-")), ["ground", "path", "backdrop", "starting-gate"]);
  assert.equal(park.blocks.filter((block) => /^tree-\d+-crown$/.test(block.id)).length, 13, "trees with crowns, for a travelling camera");
  assert.deepEqual(setErrors(park), []);
  const office = starterSet({ world: { kind: "office" } });
  assert.ok(office.blocks.some((block) => block.id === "back-wall"));
  const errors = setErrors({ ...park, blocks: [{ id: "x", shape: "cone", at: [0, 0], colour: "red" }] });
  assert.equal(errors.length, 4, errors.join("\n"));
});

test("shotRender: bible positions and colours hold in every shot; frames carry the brief's padding", () => {
  const set = starterSet(BIBLE);
  const two = shotRender(shot(), { set, bible: BIBLE, format: { fps: 30, width: 1920, height: 1080 } });
  const alone = shotRender(shot({ who: ["mare"] }), { set, bible: BIBLE, format: { fps: 30, width: 1920, height: 1080 } });
  assert.equal(two.frames, Math.round((3 + 0.6) * 30));
  assert.deepEqual([two.width, two.height], [1280, 720]);
  const mare = two.standins.find((item) => item.id === "mare");
  assert.deepEqual(mare.keys[0].at, set.marks.right);
  assert.deepEqual(alone.standins[0].keys[0].at, set.marks.right, "alone, Mare still stands on her mark");
  assert.equal(alone.standins[0].colour, mare.colour, "one colour per character for the whole story");
  assert.equal(mare.colour, STANDIN_COLOURS[1]);
  assert.ok(mare.size[2] > two.standins[0].size[2], "large is taller than small");
  assert.ok(two.camera.keys[1].at[1] > two.camera.keys[0].at[1], "a slow push-in");
});

test("shotRender: a walk moves on its line's time; a gaze at someone in the shot turns to them", () => {
  const set = starterSet(BIBLE);
  const spec = shotRender(shot({
    actions: [{ who: "foal", verb: "walk-to", target: "a spot nearer the camera", line: "l1" }, { who: "mare", verb: "gaze-at", target: "foal", line: "l2" }],
    lines: [{ line: "l1", start: 11, end: 12 }, { line: "l2", start: 10.5, end: 11 }]
  }), { set, bible: BIBLE, format: { fps: 30 } });
  const foal = spec.standins.find((item) => item.id === "foal");
  assert.deepEqual(foal.keys.map((key) => key.frame), [1, 1 + Math.round((11 - 10 + 0.3) * 30), 1 + Math.round((12 - 10 + 0.3) * 30)]);
  assert.ok(foal.keys[2].at[1] < foal.keys[0].at[1], "walks toward the front");
  const mare = spec.standins.find((item) => item.id === "mare");
  assert.ok(mare.keys[1].facing < 0, "turns left, toward Foal");
  assert.deepEqual(renderSize({ width: 1080, height: 1920 }), { width: 720, height: 1280 });
  const short = shotRender(shot({ seconds: 1.5, end: 11.5 }), { set, bible: BIBLE, format: { fps: 30 } });
  assert.equal(short.frames, 90, "a short shot's clip is still 3 s, the shortest reference a model takes");
});

async function approvedProject() {
  const { dir, bible } = await storyProject({ animatic: true });
  const { shots, set, format } = await layoutInputs(dir);
  await mkdir(path.join(dir, "layout"), { recursive: true });
  await writeFile(path.join(dir, SET_FILE), JSON.stringify(set));
  const records = [];
  for (const entry of shots) {
    const spec = shotRender(entry, { set, bible, format });
    const files = { clip: `layout/${entry.id}.mp4`, first: `layout/${entry.id}.first.png`, ids: `layout/${entry.id}.ids.mp4`, voice: `layout/${entry.id}.voice.wav` };
    for (const name of Object.values(files)) await writeFile(path.join(dir, name), "x");
    const record = { schema: "launchclip.layout.v1", shot: entry.id, files, standins: spec.standins.map(({ id, name, colour }) => ({ id, name, colour })), spec_hash: specHash(spec, set), layout_hash: `sha256:${entry.id}` };
    await writeFile(path.join(dir, "layout", `${entry.id}.layout.json`), JSON.stringify(record));
    records.push(record);
  }
  await writeFile(path.join(dir, LAYOUT_FILE), JSON.stringify({ schema: "launchclip.layout-animatic.v1", hash: "sha256:all", shots: records.map((r) => ({ id: r.shot, layout_hash: r.layout_hash, spec_hash: r.spec_hash })), approved: null }));
  return { dir, bible, shots };
}

test("approvedLayouts: nothing before approval; every shot after; a changed set makes them stale", async () => {
  const { dir, shots } = await approvedProject();
  assert.equal((await approvedLayouts(dir)).size, 0);
  await approveLayout(dir);
  const layouts = await approvedLayouts(dir);
  assert.equal(layouts.size, shots.length);
  assert.ok(path.isAbsolute(layouts.get(shots[0].id).files.clip));
  const set = JSON.parse(await readFile(path.join(dir, SET_FILE), "utf8"));
  await writeFile(path.join(dir, SET_FILE), JSON.stringify({ ...set, marks: { ...set.marks, left: [-3, 0] } }));
  assert.ok((await approvedLayouts(dir)).size < shots.length, "shots with someone on the left mark are stale");
});

test("storyBrief with a layout: its first frame, a reference half that keys the blocks, the voice only for an on-screen speaker", async () => {
  const { dir, bible, shots } = await approvedProject();
  await approveLayout(dir);
  const layouts = await approvedLayouts(dir);
  const allowed = shots.filter((entry) => !storyRefusalReason(entry, { bible }));
  const speaking = allowed.find((entry) => entry.lines.some((line) => line.on_screen)) ?? allowed[0];
  const brief = storyBrief(speaking, { bible, project: dir, layout: layouts.get(speaking.id) });
  assert.ok(brief.image.references.includes(layouts.get(speaking.id).files.first));
  assert.equal(brief.reference.video, layouts.get(speaking.id).files.clip);
  assert.match(brief.reference.prompt, /Video 1 is the layout/);
  assert.match(brief.reference.prompt, /magenta block is/);
  assert.match(brief.video.prompt, /Camera: exactly as Video 1 moves/);
  assert.match(brief.image.prompt, /Compose the frame exactly as the last reference image/);
  assert.equal(Boolean(brief.reference.audio), speaking.lines.some((line) => line.on_screen));
  const plain = storyBrief(speaking, { bible, project: dir });
  assert.equal(plain.reference, undefined);
  assert.notEqual(plain.brief_hash, brief.brief_hash);
});

test("a run crosses the set and a follow camera travels with the runner; an arc turns around it", () => {
  const set = starterSet(BIBLE);
  const shot = { id: "run", start: 0, end: 4, seconds: 4, who: ["foal"], framing: "wide", actions: [{ verb: "run-to", who: "foal" }], camera: { move: "follow" } };
  const spec = shotRender(shot, { set, bible: BIBLE, format: { fps: 30 } });
  const runner = spec.standins[0].keys;
  assert.ok(runner.at(-1).at[0] - runner[0].at[0] > 10, "a 4 s run covers more than 10 m");
  assert.equal(spec.camera.move, "follow");
  const first = spec.camera.keys[0], last = spec.camera.keys.at(-1);
  assert.ok(last.at[0] - first.at[0] > 10, "the camera travels with the runner");
  assert.ok(Math.abs((last.at[1] - last.look_at[1]) - (first.at[1] - first.look_at[1])) < 0.2, "about the same distance alongside, give or take the Steadicam's sway");
  assert.equal(spec.camera.feel, "steadicam");
  assert.ok(spec.camera.keys.some((key) => key.roll), "a held camera rolls a little");
  // Held, not shaken: no key jumps more than 3 cm on top of the run's own travel (3.2 m/s over 2 frames ≈ 21 cm).
  for (let i = 1; i < spec.camera.keys.length; i += 1) assert.ok(Math.abs(spec.camera.keys[i].at[2] - spec.camera.keys[i - 1].at[2]) < 0.03);
  // A selfie: wide lens, held out in front of the face, looking back at the head, handheld.
  const selfie = shotRender({ ...shot, camera: { move: "selfie" } }, { set, bible: BIBLE, format: { fps: 30 } });
  assert.equal(selfie.camera.lens_mm, 24);
  assert.equal(selfie.camera.feel, "handheld");
  const mid = selfie.camera.keys[Math.floor(selfie.camera.keys.length / 2)];
  assert.ok(Math.hypot(mid.at[0] - mid.look_at[0], mid.at[1] - mid.look_at[1]) < 1, "within arm's length");
  assert.ok(mid.at[0] > mid.look_at[0], "in front of the runner, who runs to screen right");
  // A plain push-in is still two keys on a tripod.
  const still = shotRender({ ...shot, actions: [], camera: undefined }, { set, bible: BIBLE, format: { fps: 30 } });
  assert.equal(still.camera.keys.length, 2);
  const arc = shotRender({ ...shot, actions: [], camera: { move: "arc", subject: "foal" } }, { set, bible: BIBLE, format: { fps: 30 } });
  assert.ok(arc.camera.keys[0].at[0] < -1 && arc.camera.keys.at(-1).at[0] > 1, "the arc swings from left to right of the subject");
});

test("stand-ins are rough figures in the character's own colours: four-legged for a foal, two-legged for a person", () => {
  const set = starterSet(BIBLE);
  const spec = shotRender({ id: "s", start: 0, end: 3, seconds: 3, who: ["foal"], framing: "medium", actions: [] }, { set, bible: BIBLE, format: { fps: 30 } });
  const foal = spec.standins[0];
  assert.equal(foal.figure, "four-legged");
  assert.equal(foal.parts.filter((part) => part.swing != null).length, 4);
  const coat = BIBLE.cast.characters.find((entry) => entry.id === "foal").description.match(/coat (#[0-9a-f]{6})/i)?.[1];
  if (coat) assert.equal(foal.parts.find((part) => part.part === "body").colour, coat);
  assert.equal(foal.colour, STANDIN_COLOURS[0], "the id pass keeps its flat colour");
  const person = standinFigure({ description: "Sam is a person. Colours: skin #c68863, hair #2b1d14, top #3a6ea5, trousers #222222." }, 1.7);
  assert.equal(person.figure, "two-legged");
  assert.equal(person.parts.find((part) => part.part === "hair").colour, "#2b1d14");
  assert.equal(person.parts.find((part) => part.part === "leg-left").colour, "#222222");
});
