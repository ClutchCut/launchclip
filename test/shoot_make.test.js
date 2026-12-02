import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runCli } from "../src/cli.js";
import { MAKE_SPACE, makeBlock } from "../src/shoot/make.js";
import { PLAN_FILE } from "../src/shoot/plan.js";
import { TAKES_FILE, TAKES_SCHEMA } from "../src/shoot/takes.js";
import { samplePlan } from "./helpers/shoot.js";

const take = (id, video, scenes, more = {}) => ({ id, file: `footage/${id}.mov`, start: 0, end: 4, source: "footage", slate: null, heard: "", mark: null, status: "assigned", by: "slate", video, scenes, broll: null, score: 1, why: null, candidates: [], ...more });

async function block(takes) {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), "launchclip-shoot-make-test-")), "week");
  await mkdir(path.join(dir, "footage"), { recursive: true });
  await writeFile(path.join(dir, PLAN_FILE), JSON.stringify(samplePlan()));
  for (const entry of takes) await writeFile(path.join(dir, entry.file), `footage ${entry.id}`);
  await writeFile(path.join(dir, TAKES_FILE), JSON.stringify({ schema: TAKES_SCHEMA, takes }));
  return dir;
}

// launchclip make and launchclip voice are stood in for: each writes what the real one leaves behind.
function fakes({ free = 100e9, fail = [] } = {}) {
  const calls = [], joins = [];
  return {
    calls, joins,
    adapters: {
      freeBytes: async () => free,
      join: async (segments, out) => { joins.push({ out: path.basename(out), takes: segments.map((segment) => segment.take) }); await writeFile(out, "joined"); return { file: out, video: true }; },
      exec: async (command, args) => {
        const [, action, ...rest] = args;
        calls.push([action, ...rest]);
        const value = (flag) => rest[rest.indexOf(flag) + 1];
        if (action === "voice") { await writeFile(value("--out"), "{}"); await writeFile(value("--out").replace(/\.json$/, ".wav"), "voice"); return 0; }
        const id = path.basename(value("--out"));
        if (fail.includes(id)) return 1;
        await mkdir(path.join(value("--out"), "renders"), { recursive: true });
        await writeFile(path.join(value("--out"), "renders", "draft.mp4"), `draft ${Date.now()}`);
        return 0;
      }
    }
  };
}

const ALL = [take("t1", "feed", ["s1"]), take("t2", "feed", ["s1"]), take("t3", "feed", ["s2", "s3"]), take("t4", "gate", ["s1"]), take("t5", "gate", ["s2"]), take("t6", "feed", [], { broll: "b1", file: "footage/hay.mov" })];

test("a block is made: filmed videos from their last takes in scene order, faceless ones from the script as written", async () => {
  const dir = await block(ALL);
  const { calls, joins, adapters } = fakes();
  const report = await makeBlock(dir, { makeFlags: ["--aspect", "9:16"] }, adapters);
  assert.deepEqual([report.made.map((item) => item.id).sort(), report.waiting, report.failed], [["feed", "gate", "numbers"], [], []]);
  // The later take of scene one, and the take that holds scenes two and three once.
  assert.deepEqual(joins.sort((a, b) => a.takes[0].localeCompare(b.takes[0])), [{ out: "recording.mp4", takes: ["t2", "t3"] }, { out: "recording.mp4", takes: ["t4", "t5"] }]);
  const made = Object.fromEntries(calls.filter(([action]) => action === "make").map(([, prompt, ...rest]) => [path.basename(rest[rest.indexOf("--out") + 1]), { prompt, rest }]));
  assert.equal(made.feed.prompt, "Three feeding mistakes. Most people overfeed in winter.");
  assert.deepEqual(made.feed.rest.slice(4), ["--format", "short-form", "--aspect", "9:16"]);
  assert.deepEqual(made.numbers.rest.slice(4), ["--format", "data-explainer", "--base-transcript", path.join(dir, "videos", "numbers", "shoot", "voiceover.json"), "--base-edited", "--aspect", "9:16"]);
  assert.deepEqual(calls.find(([action]) => action === "voice").slice(1, 3), ["--text", "A vet bill has four parts, and only one of them is the vet."]);
  assert.equal(await readFile(path.join(dir, "videos", "numbers", "assets", "voiceover.wav"), "utf8"), "voice");
  const brief = await readFile(path.join(dir, "videos", "feed", "assets", "brief.md"), "utf8");
  assert.match(brief, /# Three feeding mistakes\n\nHook: Most people overfeed in winter\.\nFormat: short-form\./);
  assert.match(brief, /- Under "the scales told us", cut to broll-hay-net-on-the-hanging-scales\.mov: Hay net on the hanging scales \(the number is the proof\)\./);
  assert.equal(await readFile(path.join(dir, "videos", "feed", "assets", "broll-hay-net-on-the-hanging-scales.mov"), "utf8"), "footage t6");

  // Run again: nothing changed, nothing is made twice.
  const again = fakes();
  const second = await makeBlock(dir, {}, again.adapters);
  assert.deepEqual([second.made, second.already.sort(), again.calls], [[], ["feed", "gate", "numbers"], []]);
  // A new take of one scene: that video alone is made again, replanned.
  const takes = [...ALL, take("t7", "gate", ["s2"])];
  await writeFile(path.join(dir, "footage", "t7.mov"), "x");
  await writeFile(path.join(dir, TAKES_FILE), JSON.stringify({ schema: TAKES_SCHEMA, takes }));
  // …and B-roll that is no longer assigned is taken out of its project.
  takes.find((entry) => entry.id === "t6").video = "gate";
  await writeFile(path.join(dir, TAKES_FILE), JSON.stringify({ schema: TAKES_SCHEMA, takes: takes.filter((entry) => entry.id !== "t6") }));
  await makeBlock(dir, { only: ["feed"] }, fakes().adapters);
  assert.deepEqual((await readdir(path.join(dir, "videos", "feed", "assets"))).sort(), ["brief.md", "recording.mp4"]);
  const third = fakes();
  const changed = await makeBlock(dir, {}, third.adapters);
  assert.deepEqual([changed.made.map((item) => item.id), third.joins, third.calls[0].includes("--replan")], [["gate"], [{ out: "recording.mp4", takes: ["t4", "t7"] }], true]);
});

test("--prepare joins the takes and voices the script, and stops before launchclip make", async () => {
  const dir = await block(ALL);
  const { calls, joins, adapters } = fakes();
  const report = await makeBlock(dir, { prepare: true }, adapters);
  assert.deepEqual([report.prepared.map((item) => item.id).sort(), report.made, report.failed], [["feed", "gate", "numbers"], [], []]);
  assert.equal(joins.length, 2);
  // The voice is local; no make, so no model and no render.
  assert.deepEqual(calls.map(([action]) => action), ["voice"]);
  assert.match(await readFile(path.join(dir, "videos", "feed", "assets", "brief.md"), "utf8"), /^# Three feeding mistakes/);
  // Nothing was made, so a later shoot make still makes all three.
  const later = fakes();
  assert.deepEqual((await makeBlock(dir, {}, later.adapters)).made.map((item) => item.id).sort(), ["feed", "gate", "numbers"]);
});

test("what the recording edit did to a filmed video's takes is said with its draft", async () => {
  const { editNote, formatMake } = await import("../src/shoot/make.js");
  assert.equal(editNote({ status: "ready" }), null);
  assert.match(editNote({ status: "candidate", qa_status: "needs-semantic-review" }), /^pauses, fillers and repeats were cut, but the cut has not been reviewed: listen to it before you post/);
  assert.match(editNote({ status: "failed" }), /^the takes are in the video unedited: the recording edit failed/);
  assert.match(editNote({ status: "needs-attention" }), /unedited: the recording edit stopped at needs-attention/);
  // make leaves the edit's state in MAKE.json; shoot make reads it for each filmed video.
  const dir = await block(ALL);
  const { adapters } = fakes();
  const exec = adapters.exec;
  adapters.exec = async (command, args, context) => {
    const code = await exec(command, args, context);
    if (args[1] === "make") await writeFile(path.join(args[args.indexOf("--out") + 1], "MAKE.json"), JSON.stringify({ base_edit: { status: "candidate", qa_status: "needs-semantic-review" } }));
    return code;
  };
  const report = await makeBlock(dir, { only: ["gate", "numbers"] }, adapters);
  assert.match(report.made.find((item) => item.id === "gate").edit, /has not been reviewed/);
  assert.equal(report.made.find((item) => item.id === "numbers").edit, undefined, "a faceless video has no recording to edit");
  assert.match(formatMake(report), /\n {9}gate: pauses, fillers and repeats were cut, but the cut has not been reviewed/);
});

test("a video whose footage is not settled waits, and the rest are made", async () => {
  const dir = await block([take("t1", "feed", ["s1"]), take("t4", "gate", ["s1"]), take("t5", "gate", ["s2"]), take("t8", null, [], { status: "ambiguous", by: null, why: "unclear", candidates: [{ video: "gate", scene: "s2", score: 0.5 }] })]);
  const { adapters } = fakes({ fail: ["numbers"] });
  const report = await makeBlock(dir, {}, adapters);
  assert.deepEqual(report.waiting, [{ id: "feed", why: "no take yet for scenes s2, s3" }, { id: "gate", why: "t8 may belong to it: settle it first (launchclip shoot assign)" }]);
  assert.deepEqual([report.made, report.failed.map((item) => item.id)], [[], ["numbers"]]);
  assert.match(report.failed[0].why, /launchclip make exited 1; see .*videos\/numbers\/MAKE\.json/);
});

test("a block the disk cannot hold is refused before anything starts, and says how much it needs", async () => {
  const dir = await block(ALL);
  const { calls, adapters } = fakes({ free: 1.5e9 });
  // Three videos at 0.4 GB and 2 GB spare (the footage here is a few bytes).
  assert.equal(MAKE_SPACE.VIDEO_GB * 3 + MAKE_SPACE.RESERVE_GB, 3.2);
  await assert.rejects(makeBlock(dir, {}, adapters), (error) => {
    assert.equal(error.code, "LAUNCHCLIP_STORAGE");
    assert.match(error.message, /^This block needs about 3\.2 GB free \(3 videos at 0\.4 GB, 0\.0 GB of footage 2 times over, 2 GB spare\) and .*week has 1\.5 GB\. Nothing was started\. Free 1\.7 GB, or make fewer at a time: --only feed$/);
    return true;
  });
  assert.deepEqual(calls, []);
  await assert.rejects(makeBlock(dir, { only: ["nope"] }, adapters), /--only nope: the block's videos are feed, numbers, gate/);
});

test("shoot make and shoot status from the command line", async () => {
  const dir = await block(ALL.slice(0, 3));
  const { calls, adapters } = fakes();
  let out = "";
  const io = { stdout: { write: (text) => { out += text; } }, stderr: { write: () => {} }, productionAdapters: { shoot: { make: adapters } } };
  await runCli(["shoot", "status", dir], io);
  assert.match(out, /Video 1 \(feed\) filmed {3}ready to make\nVideo 2 \(numbers\) faceless ready to make\nVideo 3 \(gate\) filmed {3}waiting: no take yet for scenes s1, s2/);
  out = "";
  const before = process.exitCode;
  await runCli(["shoot", "make", dir, "--only", "feed,numbers", "--jobs", "1", "--renderer", "hyperframes", "--voice", "af_heart"], io);
  assert.equal(process.exitCode ?? 0, before ?? 0);
  assert.match(out, /made {5}feed {2}.*videos\/feed\/renders\/draft\.mp4\nmade {5}numbers {2}.*\nreview the drafts: launchclip studio /);
  assert.deepEqual(calls.find(([action]) => action === "voice").slice(-2), ["--voice", "af_heart"]);
  assert.deepEqual(calls.find(([action]) => action === "make").slice(-4), ["--renderer", "hyperframes", "--voice", "af_heart"]);
  out = "";
  await runCli(["shoot", "status", dir, "--json"], io);
  assert.deepEqual(JSON.parse(out).make.map((video) => video.state), ["made", "made", "waiting"]);
});

test("a make stopped at its storyboard is planned, not failed, and passes the flags through", async () => {
  const dir = await block(ALL);
  const { adapters, calls } = fakes();
  // launchclip make --stop-after storyboard leaves a player manifest, no render, and exits 3.
  const exec = async (command, args) => {
    if (args[1] !== "make") return adapters.exec(command, args);
    calls.push(args.slice(1));
    const out = args[args.indexOf("--out") + 1];
    await mkdir(out, { recursive: true });
    await writeFile(path.join(out, "PLAYER-MANIFEST.json"), "{}");
    return 3;
  };
  const report = await makeBlock(dir, { only: ["numbers"], makeFlags: ["--stop-after", "storyboard"] }, { ...adapters, exec });
  assert.deepEqual([report.planned.map((item) => item.id), report.made, report.failed], [["numbers"], [], []]);
  assert.deepEqual(calls.at(-1).slice(-2), ["--stop-after", "storyboard"]);
  assert.match((await import("../src/shoot/make.js")).formatMake(report), /planned  numbers .*nothing rendered/);
});

test("a screen-camera video's takes are composed into the look, each with its camera, before they are joined", async () => {
  const takes = [take("t1", "feed", ["s1"], { camera: { file: "footage/t1.cam.mp4", offset: 0.08 } }), take("t3", "feed", ["s2", "s3"])];
  const dir = await block(takes);
  await writeFile(path.join(dir, "footage", "t1.cam.mp4"), "camera t1");
  const plan = samplePlan();
  plan.videos[0].style = "screen-camera";
  await writeFile(path.join(dir, PLAN_FILE), JSON.stringify(plan));
  const { joins, adapters } = fakes();
  const composed = [];
  adapters.compose = async (options) => { composed.push(options); await writeFile(options.out, "composed"); };
  adapters.subjectHead = async () => null;
  await makeBlock(dir, { prepare: true, only: ["feed"] }, adapters);
  assert.deepEqual(composed.map((options) => [path.basename(options.screen), options.camera && path.basename(options.camera), options.offset]), [["t1.mov", "t1.cam.mp4", 0.08], ["t3.mov", null, 0]]);
  assert.deepEqual(joins.map((join) => join.takes), [["t1", "t3"]]);
  assert.match(await readFile(path.join(dir, "videos", "feed", "assets", "brief.md"), "utf8"), /editing_style "screen-camera"/);
  // Composed once: a second prepare reuses the files.
  await makeBlock(dir, { prepare: true, only: ["feed"] }, adapters);
  assert.equal(composed.length, 2);
});

test("a one-take recording is composed once, and each scene is its own span of it", async () => {
  const run = { file: "takes/feed-run-1.mp4", source: "studio", camera: { file: "takes/feed-run-1.cam.mp4", offset: 0.1 } };
  const takes = [take("t1", "feed", ["s1"], { ...run, start: 0, end: 9 }), take("t2", "feed", ["s2"], { ...run, start: 9, end: 20 }), take("t3", "feed", ["s3"], { ...run, start: 20, end: 31 })];
  const dir = await block([]);
  await mkdir(path.join(dir, "takes"), { recursive: true });
  for (const name of ["feed-run-1.mp4", "feed-run-1.cam.mp4"]) await writeFile(path.join(dir, "takes", name), name);
  await writeFile(path.join(dir, "takes.json"), JSON.stringify({ schema: "launchclip.shoot-takes.v1", takes }));
  const plan = samplePlan();
  plan.videos[0].style = "screen-camera";
  await writeFile(path.join(dir, PLAN_FILE), JSON.stringify(plan));
  const { adapters } = fakes();
  const composed = [], spans = [];
  adapters.compose = async (options) => { composed.push(path.basename(options.screen)); await writeFile(options.out, "composed"); };
  adapters.join = async (segments, out) => { spans.push(...segments.map((segment) => [path.basename(segment.file), segment.start, segment.end])); await writeFile(out, "joined"); return { file: out, video: true }; };
  adapters.subjectHead = async () => null;
  await makeBlock(dir, { prepare: true, only: ["feed"] }, adapters);
  assert.deepEqual(composed, ["feed-run-1.mp4"]);
  assert.deepEqual(spans, [["takes-feed-run-1.mp4", 0, 9], ["takes-feed-run-1.mp4", 9, 20], ["takes-feed-run-1.mp4", 20, 31]]);
});

test("a scene said to camera in a Screen + camera video is framed full, not put in the window", async () => {
  const takes = [take("t1", "feed", ["s1"]), take("t2", "feed", ["s2", "s3"], { camera: { file: "footage/t2.cam.mp4", offset: 0 } })];
  const dir = await block(takes);
  await writeFile(path.join(dir, "footage", "t2.cam.mp4"), "camera t2");
  const plan = samplePlan();
  plan.videos[0].style = "screen-camera";
  plan.videos[0].scenes[0].to_camera = true;
  await writeFile(path.join(dir, PLAN_FILE), JSON.stringify(plan));
  const { adapters } = fakes();
  const framed = [], composed = [];
  adapters.frame = async (options) => { framed.push(path.basename(options.camera)); await writeFile(options.out, "framed"); };
  adapters.compose = async (options) => { composed.push(path.basename(options.screen)); await writeFile(options.out, "composed"); };
  adapters.subjectHead = async () => null;
  await makeBlock(dir, { prepare: true, only: ["feed"] }, adapters);
  assert.deepEqual([framed, composed], [["t1.mov"], ["t2.mov"]]);
  // A take recorded as screen + camera before the scene was said to camera: its face is the camera file, on the camera's clock.
  const ledger = JSON.parse(await readFile(path.join(dir, "takes.json"), "utf8"));
  ledger.takes[0].camera = { file: "footage/t1.cam.mp4", offset: 0.5 };
  await writeFile(path.join(dir, "footage", "t1.cam.mp4"), "camera t1");
  await writeFile(path.join(dir, "takes.json"), JSON.stringify(ledger));
  const spans = [];
  adapters.join = async (segments, out) => { spans.push(...segments.map((segment) => [path.basename(segment.file), segment.start, segment.end])); await writeFile(out, "joined"); return { file: out, video: true }; };
  await makeBlock(dir, { prepare: true, only: ["feed"] }, adapters);
  assert.deepEqual(framed.at(-1), "t1.cam.mp4");
  assert.deepEqual(spans[0], ["camera-t1.cam.mp4", 0, 3.5]);
});
