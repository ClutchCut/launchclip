// Screen + camera (kit/layouts/screen-camera.json): where the window and the
// bubble sit, where the screen is busy enough to zoom into, the zoom
// expressions FFmpeg reads, and lining two recordings up by their sound.
import test from "node:test";
import assert from "node:assert/strict";
import { SCREEN_CAMERA, activitySamples, autoZooms, bestLag, composeScreenCamera, screenCameraGeometry, zoomFilter, zoomTargets } from "../src/screen_camera.js";

const W = 160, H = 90;
const frame = (fill = () => 0) => Uint8Array.from({ length: W * H }, (_, i) => fill(i % W, Math.floor(i / W)));

test("the window keeps the recording's shape inside the margins, and the bubble sits in the bottom-right corner over it", () => {
  const g = screenCameraGeometry({ width: 1920, height: 1080 }, { width: 2880, height: 1800 });
  assert.equal(g.window.height, 1080 - 2 * g.margin);
  assert.ok(Math.abs(g.window.width / g.window.height - 1.6) < 0.01);
  assert.equal(g.bubble.x + g.bubble.size, 1920 - g.margin);
  assert.equal(g.bubble.y + g.bubble.size, 1080 - g.margin);
  // Tall: the bubble is centred under the window.
  const tall = screenCameraGeometry({ width: 1080, height: 1920 }, { width: 1920, height: 1080 });
  assert.ok(tall.bubble.y > tall.window.y + tall.window.height);
  assert.equal(tall.bubble.x * 2 + tall.bubble.size, 1080);
  assert.equal(screenCameraGeometry({ width: 1920, height: 1080 }, { width: 1920, height: 1080 }, { camera: false }).bubble, null);
});

test("what changed between frames, as a share of the frame and the box round it", () => {
  const [same, typed] = activitySamples([frame(), frame(), frame((x, y) => (x >= 40 && x < 60 && y >= 10 && y < 15 ? 255 : 0))]);
  assert.deepEqual(same, { t: 0.2, share: 0, box: null });
  assert.equal(typed.share, (20 * 5) / (W * H));
  assert.deepEqual(typed.box, { x: 40 / W, y: 10 / H, width: 20 / W, height: 5 / H });
});

test("typing in one place is a zoom on it; a new page and a quiet spell end it", () => {
  const box = { x: 0.3, y: 0.2, width: 0.12, height: 0.04 };
  const samples = [];
  for (let i = 1; i <= 60; i += 1) {
    const t = i / 5;
    // 0–1 s still, 1–6 s typing in one field, then a new page at 8 s.
    samples.push(t > 1 && t <= 6 ? { t, share: 0.002, box } : t === 8 ? { t, share: 0.5, box: { x: 0, y: 0, width: 1, height: 1 } } : { t, share: 0, box: null });
  }
  const zooms = autoZooms(samples, { duration: 12 });
  assert.equal(zooms.length, 1);
  assert.ok(zooms[0].at >= 0.9 && zooms[0].at <= 1.2, JSON.stringify(zooms));
  assert.ok(zooms[0].until > 6 && zooms[0].until < 8, JSON.stringify(zooms));
  // Padded round the field, still a small part of the screen.
  assert.ok(zooms[0].box.x < box.x && zooms[0].box.width < 0.3);
});

test("changes all over the screen (a scroll) are never zoomed into", () => {
  const samples = Array.from({ length: 50 }, (_, i) => ({ t: (i + 1) / 5, share: 0.3, box: { x: 0, y: 0.1, width: 1, height: 0.8 } }));
  assert.deepEqual(autoZooms(samples, { duration: 10 }), []);
});

test("a zoom's scale fills the frame with its box within the limits, and its centre keeps the view on the canvas", () => {
  const g = screenCameraGeometry({ width: 1920, height: 1080 }, { width: 1920, height: 1080 });
  const [corner, wide] = zoomTargets([{ at: 1, until: 3, box: { x: 0, y: 0, width: 0.05, height: 0.05 } }, { at: 5, until: 7, box: { x: 0.1, y: 0.1, width: 0.9, height: 0.9 } }], g);
  assert.equal(corner.scale, SCREEN_CAMERA.zoom.max);
  assert.ok(Math.abs(corner.x - 1920 / (2 * corner.scale)) < 1e-3);
  assert.ok(Math.abs(corner.y - 1080 / (2 * corner.scale)) < 1e-3);
  assert.equal(wide.scale, SCREEN_CAMERA.zoom.min);
});

test("the zoom expressions ease each zoom in and back out, and rest at 1 between them", () => {
  const { z, x } = zoomFilter([{ at: 1, until: 3, scale: 2, x: 500, y: 300 }], { width: 1920, height: 1080 });
  const at = (expr, it) => Function("it", "zoom", "iw", `const clip=(v,a,b)=>Math.min(b,Math.max(a,v));const exp=Math.exp;return ${expr};`)(it, 1, 1920);
  assert.equal(at(z, 0), 1);
  assert.ok(Math.abs(at(z, 2) - 2) < 1e-3);
  assert.ok(at(z, 1.35) > 1 && at(z, 1.35) < 2);
  assert.ok(Math.abs(at(z, 5) - 1) < 1e-9);
  assert.ok(Math.abs(at(x, 2) - (500 - 1920 / 2)) < 1e-6);
  assert.deepEqual(zoomFilter([], { width: 1920, height: 1080 }), { z: "1", x: "0", y: "0" });
});

test("two envelopes of the same sound line up at the lag between them", () => {
  const a = Array.from({ length: 400 }, (_, i) => Math.abs(Math.sin(i / 7) * Math.sin(i / 23)) * 100);
  const b = a.slice(37);
  assert.deepEqual(bestLag(a, b, 80).lag, 37);
});

test("composing without the screen's video, or with an unknown shape, says what is wrong", async () => {
  const probe = async () => ({ streams: [{ codec_type: "audio" }], format: { duration: "3" } });
  await assert.rejects(composeScreenCamera({ screen: "a.mp4", out: "o.mp4" }, { probe }), /has no video/);
  await assert.rejects(composeScreenCamera({ screen: "a.mp4", out: "o.mp4", aspect: "4:3" }, { probe }), /aspect must be/);
});

test("the style's footage is live: the plan's pace and hold gates leave the whole run to the render", async () => {
  const { editSpec } = await import("@launchclip/core/edit-spec.mjs");
  const { planEvents } = await import("../src/movement_guardrails.js");
  const layout = JSON.parse(await (await import("node:fs/promises")).readFile(new URL("../kit/layouts/screen-camera.json", import.meta.url), "utf8"));
  assert.equal(editSpec(layout, "medium").live_base, true);
  assert.equal(editSpec(layout, "medium", { longForm: true }).live_base, true);
  const story = { schema: "launchclip.story.v1", lane: "footage-led", format: { width: 1920, height: 1080, fps: 30, duration: 60 }, base: { src: "assets/recording.mp4" }, scenes: [] };
  assert.deepEqual(planEvents({ ...story, meta: { edit: { live_base: true } } }).opaque, [[0, 60]]);
  assert.deepEqual(planEvents(story).opaque, []);
});

test("do, then say: a voice that runs past a silent screen holds the screen's last frame to the voice's end", async () => {
  const video = (width, height) => ({ codec_type: "video", width, height });
  const probe = async (file) => (file === "screen.mp4" ? { streams: [video(1920, 1080)], format: { duration: "3" } } : { streams: [video(1280, 720), { codec_type: "audio" }], format: { duration: "5" } });
  const calls = [];
  const exec = async (command, args) => { calls.push(args); return { stdout: "" }; };
  const made = await composeScreenCamera({ screen: "screen.mp4", camera: "cam.mp4", offset: -0.2, out: "/tmp/never-written.mp4", zooms: "none", focus: { x: 0.5, y: 0.4 }, draft: true }, { probe, exec }).catch((error) => (/ENOENT|rename/.test(error.message) ? null : Promise.reject(error)));
  const last = calls.at(-1), graph = last[last.indexOf("-filter_complex") + 1];
  assert.equal(last[last.indexOf("-t") + 1], "4.8");
  assert.match(graph, /tpad=stop_mode=clone:stop_duration=1\.8/);
  assert.match(graph, /\[3:a\]atrim=start=0\.2/);
  if (made) assert.equal(made.duration, 4.8);
});
