import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { findFaults, frameFaults, frameFaultsGate, plannedFor } from "../src/frame_faults.js";
import { shotEvents } from "../src/story_shots.js";
import { mediaSkip } from "./helpers/media.js";

const hasFfmpeg = (() => { try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return true; } catch { return false; } })();
const ffmpegOnly = { skip: mediaSkip(hasFfmpeg ? false : "ffmpeg is not installed") };

// 4 s of a moving test pattern at 30 fps with a black frame at 20, a red pop
// at 40, frames 60–79 frozen and a white flash at 90.
async function plantedVideo() {
  const file = path.join(await mkdtemp(path.join(os.tmpdir(), "frame-faults-")), "planted.mp4");
  const fill = (color, frame) => `drawbox=x=0:y=0:w=iw:h=ih:color=${color}:t=fill:enable='eq(n,${frame})'`;
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=180x320:r=30:d=4",
    "-filter_complex", `[0]split[a][b];[a][b]freezeframes=first=60:last=79:replace=60,${fill("black", 20)},${fill("red", 40)},${fill("white", 90)}`,
    "-c:v", "libx264", "-pix_fmt", "yuv420p", file]);
  return file;
}

test("a planted black frame, pop, frozen run and white frame fail with their times", ffmpegOnly, async () => {
  const report = await frameFaults(await plantedVideo());
  assert.equal(report.status, "failed");
  assert.equal(report.frames, 120);
  assert.deepEqual(report.faults.map(({ kind, first_frame, last_frame, start }) => [kind, first_frame, last_frame, start]), [
    ["black", 20, 20, 0.667],
    ["pop", 40, 40, 1.333],
    ["frozen", 60, 79, 2],
    ["white", 90, 90, 3]
  ]);
  const gate = frameFaultsGate(report, "qa/finish/frame-faults.json");
  assert.equal(gate.status, "failed");
  assert.deepEqual(gate.findings.map((finding) => finding.at), [0.667, 1.333, 2, 3]);
});

test("planned events in qa/shots.json are exempt", ffmpegOnly, async () => {
  const video = await plantedVideo();
  const shots = { events: [
    { kind: "flash", start: 3, end: 3.1, first_frame: 90, last_frame: 92, source: "scenes[1].vfx[0] hit-flash" },
    { kind: "hold", start: 2, end: 2.7, first_frame: 60, last_frame: 80, source: "still in the plan: card" }
  ] };
  const report = await frameFaults(video, { shots });
  assert.deepEqual(report.faults.map((entry) => entry.kind), ["black", "pop"]);
  assert.deepEqual(report.exempt.map((entry) => [entry.kind, entry.planned.kind]), [["frozen", "hold"], ["white", "flash"]]);
});

test("a cut excuses a pop but not a black frame; tolerance is two frames", () => {
  const cut = { kind: "cut", first_frame: 30, last_frame: 30 };
  assert.ok(plannedFor({ kind: "pop", first_frame: 32, last_frame: 32 }, [cut]));
  assert.equal(plannedFor({ kind: "pop", first_frame: 33, last_frame: 33 }, [cut]), null);
  assert.equal(plannedFor({ kind: "black", first_frame: 30, last_frame: 30 }, [cut]), null);
});

test("steady motion, a hard cut and a whip are not faults", () => {
  const n = 60;
  const mean = Array.from({ length: n }, (_, i) => (i < 30 ? 0.4 : 0.6));
  const change = Array.from({ length: n }, (_, i) => (i === 0 ? 0 : i === 30 || (i >= 40 && i < 46) ? 0.2 : 0.01));
  assert.deepEqual(findFaults({ mean, spread: mean.map(() => 0.2), change }, 30), []);
});

test("shotEvents lists cuts, transitions, flashes, kicks and the ending", () => {
  const story = {
    format: { fps: 30, duration: 6 },
    camera: { kicks: [{ at: 1 }] },
    ending: { final: "fade" },
    scenes: [
      { id: "a", module: "title", start: 0, end: 3, vfx: [{ effect: "hit-flash", at: 2 }] },
      { id: "b", module: "title", start: 3, end: 6, in: { type: "fade", dur: 0.4 } }
    ]
  };
  const { events } = shotEvents(story);
  const kinds = events.map((event) => `${event.kind}@${event.start}`);
  for (const expected of ["kick@1", "flash@1.9", "cut@3", "transition@3", "fade@5"]) assert.ok(kinds.includes(expected), `${expected} in ${kinds.join(" ")}`);
  assert.deepEqual(events.find((event) => event.kind === "cut"), { kind: "cut", start: 3, end: 3, first_frame: 90, last_frame: 90, source: "scenes[1] b" });
});
