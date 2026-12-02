import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runCli } from "../src/cli.js";
import { PLAN_FILE } from "../src/shoot/plan.js";
import { REPORT_FILE, assignTake, ingestFootage, readTakes } from "../src/shoot/takes.js";
import { samplePlan, words } from "./helpers/shoot.js";

// What each file "says": the transcriber is stubbed, so no media is decoded.
const SAID = {
  "IMG_01.mov": "Video one, scene one. Most people overfeed in winter. Video one, scene one. Most people overfeed in winter. Video one, scene three. Weigh the hay, don't guess it.",
  "IMG_02.mov": "This latch cost four dollars and it has saved us twice. Fit it on the hinge side, not the latch side.",
  "IMG_03.mov": "what the scales told us last year was different",
  "IMG_04.mov": "Right, lunch is at one and then we do the paddock.",
  "hay-net-scales.mov": ""
};

async function block(files = SAID) {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), "launchclip-ingest-test-")), "week");
  await mkdir(path.join(dir, "footage"), { recursive: true });
  await writeFile(path.join(dir, PLAN_FILE), JSON.stringify(samplePlan()));
  for (const name of Object.keys(files)) await writeFile(path.join(dir, "footage", name), name);
  return dir;
}

function adapters(calls = [], said = SAID) {
  return { transcribe: async (file) => { calls.push(path.basename(file)); return { segments: [{ words: words(said[path.basename(file)]).map(({ text, start, end }) => ({ word: text, start, end })) }] }; }, duration: async () => 60 };
}

test("ingest assigns by slate, then by words, and reports what is ambiguous, unmatched and missing", async () => {
  const dir = await block();
  const report = await ingestFootage(dir, {}, adapters());
  const { takes } = await readTakes(dir);
  assert.deepEqual(takes.map((take) => [take.id, take.file, take.status, take.by, take.video, take.scenes.join("+") || take.broll]), [
    ["t1", "footage/hay-net-scales.mov", "assigned", "words", "feed", "b1"],
    ["t2", "footage/IMG_01.mov", "assigned", "slate", "feed", "s1"],
    ["t3", "footage/IMG_01.mov", "assigned", "slate", "feed", "s1"],
    ["t4", "footage/IMG_01.mov", "assigned", "slate", "feed", "s3"],
    // One clip that runs through both scenes, with no slate: cut between them.
    ["t5", "footage/IMG_02.mov", "assigned", "words", "gate", "s1"],
    ["t6", "footage/IMG_02.mov", "assigned", "words", "gate", "s2"],
    ["t7", "footage/IMG_03.mov", "ambiguous", null, null, null],
    ["t8", "footage/IMG_04.mov", "unmatched", null, null, null]
  ]);
  // The later of two takes of a scene is the one used.
  const first = report.videos[0].scenes[0];
  assert.equal(first.takes.length, 2);
  assert.deepEqual(first.chosen, [first.takes[1]]);
  assert.deepEqual([report.takes, report.assigned, report.missing, report.ready], [8, 6, ["feed/s2"], ["gate"]]);
  assert.deepEqual(report.broll_missing, []);
  const text = await readFile(path.join(dir, REPORT_FILE), "utf8");
  assert.match(text, /# Takes: 6 of 8 assigned/);
  assert.match(text, /scene 2 \(s2\) {2}MISSING/);
  assert.match(text, /## Ambiguous \(1\): settle each by hand\n\n- t\d {2}footage\/IMG_03\.mov 0:00–1:00 {2}"what the scales told us last year was different"\n {2}the words are nearest feed\/s2, but only \d+% of it was heard; nearest: feed\/s2 \d+%/);
  assert.match(text, /## Unmatched \(1\)[^]*the words fit no scene of this block/);
  assert.match(text, /## Still to film \(1\)\n\n- feed\/s2/);
  assert.match(text, /Ready to make: gate\./);
});

test("ingest can be run again: nothing is transcribed twice, ids hold, and what a person settled stays", async () => {
  const dir = await block();
  const calls = [];
  await ingestFootage(dir, {}, adapters(calls));
  assert.equal(calls.length, 5);
  const before = (await readTakes(dir)).takes;
  const vague = before.find((take) => take.status === "ambiguous"), spare = before.find((take) => take.status === "unmatched"), twice = before.filter((take) => take.scenes.includes("s1") && take.video === "feed");

  await assignTake(dir, vague.id, "feed/s2");
  await assignTake(dir, twice[0].id, undefined, { mark: "good" });
  await writeFile(path.join(dir, "footage", "IMG_05.mov"), "new");
  const report = await ingestFootage(dir, {}, adapters(calls, { "IMG_05.mov": "Video three, scene two. Fit it on the hinge side, not the latch side." }));
  assert.deepEqual(calls.slice(5), ["IMG_05.mov"]);
  const after = (await readTakes(dir)).takes;
  assert.deepEqual(before.map((take) => take.id).sort(), after.filter((take) => take.file !== "footage/IMG_05.mov").map((take) => take.id).sort());
  const settled = after.find((take) => take.id === vague.id);
  assert.deepEqual([settled.status, settled.by, settled.scenes], ["assigned", "hand", ["s2"]]);
  // The take marked good beats the later one.
  assert.deepEqual(report.videos[0].scenes[0].chosen, [twice[0].id]);
  assert.deepEqual([report.missing, report.ready.sort()], [[], ["feed", "gate"]]);
  assert.equal(after.find((take) => take.id === spare.id).status, "unmatched");
});

test("a clip with no sound is not sent to the transcriber: it is sorted by its name", async () => {
  const dir = await block({ "hay-net-scales.mov": "", "IMG_01.mov": SAID["IMG_01.mov"] });
  const calls = [];
  const report = await ingestFootage(dir, {}, { ...adapters(calls), hasAudio: async (file) => !file.endsWith("hay-net-scales.mov") });
  assert.deepEqual(calls, ["IMG_01.mov"]);
  const clip = (await readTakes(dir)).takes.find((take) => take.file === "footage/hay-net-scales.mov");
  assert.deepEqual([clip.status, clip.by, clip.video, clip.broll], ["assigned", "words", "feed", "b1"]);
  assert.deepEqual(report.broll_missing, []);
});

test("shoot ingest, assign and status from the command line", async () => {
  const dir = await block();
  let out = "";
  const io = { stdout: { write: (text) => { out += text; } }, stderr: { write: () => {} }, productionAdapters: { shoot: { ingest: adapters() } } };
  await runCli(["shoot", "ingest", dir], io);
  assert.match(out, /# Takes: 6 of 8 assigned/);
  const { takes } = await readTakes(dir);
  const vague = takes.find((take) => take.status === "ambiguous"), spare = takes.find((take) => take.status === "unmatched");
  out = "";
  await runCli(["shoot", "assign", dir, vague.id, "feed/s2", "--mark", "good"], io);
  assert.equal(out, `${vague.id}: feed/s2, marked good\n`);
  out = "";
  await runCli(["shoot", "assign", dir, spare.id, "feed/broll/b1"], io);
  assert.equal(out, `${spare.id}: feed/broll/b1\n`);
  out = "";
  await runCli(["shoot", "status", dir, "--json"], io);
  assert.deepEqual([JSON.parse(out).ambiguous, JSON.parse(out).ready.sort()], [[], ["feed", "gate"]]);
  for (const [target, message] of [["nope/s1", /no filmed video nope \(filmed: feed, gate\)/], ["numbers/s1", /no filmed video numbers/], ["feed/s9", /video feed has scenes s1, s2, s3/], ["feed/broll/b7", /has no B-roll b7/]]) await assert.rejects(runCli(["shoot", "assign", dir, vague.id, target], io), message);
  await assert.rejects(runCli(["shoot", "assign", dir, "t99", "feed/s1"], io), /no take t99/);
  await assert.rejects(runCli(["shoot", "assign", dir, vague.id, "--mark", "great"], io), /a take is marked good, redo, pickup/);
  await assert.rejects(runCli(["shoot", "ingest", dir, path.join(dir, "nowhere")], io), /is not a folder: put the files from your camera in it/);
});

test("a Screen + camera shoot: one long recording is cut into its scenes, and the webcam file beside it goes with it, lined up by sound", async () => {
  const said = { "obs-screen.mkv": "Most people overfeed in winter. Here is what the scales told us after ninety days. Weigh the hay, don't guess it.", "obs-webcam.mkv": "" };
  const dir = await block(said);
  const plan = samplePlan();
  plan.videos[0].style = "screen-camera";
  await writeFile(path.join(dir, PLAN_FILE), JSON.stringify(plan));
  const calls = [], lined = [];
  await ingestFootage(dir, {}, { ...adapters(calls, said), audioOffset: async (screen, camera) => { lined.push([path.basename(screen), path.basename(camera)]); return { offset: -0.25, confidence: 0.8 }; } });
  // The webcam is never transcribed or sorted as a take of its own.
  assert.deepEqual(calls, ["obs-screen.mkv"]);
  assert.deepEqual(lined, [["obs-screen.mkv", "obs-webcam.mkv"]]);
  const { takes } = await readTakes(dir);
  assert.ok(takes.length >= 2 && takes.every((take) => take.file === "footage/obs-screen.mkv"), JSON.stringify(takes));
  assert.deepEqual([...new Set(takes.flatMap((take) => take.scenes))].sort(), ["s1", "s2", "s3"]);
  assert.ok(takes.every((take) => take.camera?.file === "footage/obs-webcam.mkv" && take.camera.offset === -0.25));
});
