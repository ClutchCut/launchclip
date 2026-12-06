// The shared frame reader and its masks (docs/LEARNED_STYLES_RFC.md §4.0),
// and the §5.1 blind spots on frames drawn in memory: a slow push-in and a
// slow pan seen by the camera track, a 4-frame flash classed as a flash.
import assert from "node:assert/strict";
import test from "node:test";
import { bandRows, frameArgs, frameFilter, framesWithoutBand, inkMask } from "../src/frame_read.js";
import { analyzeCameraTrack, classifyTransitions, stillnessFromEnergy } from "../src/render_motion_analysis.js";
import { paintedScene } from "../src/style_calibrate.js";

test("frames decode with the Rec.709 matrix and range stated, grey as Rec.709 Y'", () => {
  const rgb = frameFilter({ width: 180, height: 320, fps: 30 });
  assert.match(rgb, /^fps=30,scale=180:320:flags=area\+accurate_rnd\+full_chroma_int:in_color_matrix=bt709:out_color_matrix=bt709:in_range=tv:out_range=pc,format=rgb24$/);
  assert.match(frameFilter({ format: "gray" }), /format=yuv444p,extractplanes=y$/);
  assert.equal(frameFilter({ width: 64, height: 64, image: true }), "scale=64:64:flags=area,format=rgb24");
  const args = frameArgs("a.mp4", { at: 1.23456, frames: 1, crop: "10:10:0:0", width: 8, height: 8 });
  assert.deepEqual(args.slice(3, 9), ["-ss", "1.235", "-i", "a.mp4", "-frames:v", "1"]);
  assert.match(args[args.indexOf("-vf") + 1], /^crop=10:10:0:0,scale=8:8:/);
});

test("ink mask: thin dark lines are ink, a large dark area is not", () => {
  const w = 40, h = 40, plane = new Float32Array(w * h).fill(200);
  for (let y = 0; y < h; y += 1) { plane[y * w + 10] = 20; plane[y * w + 11] = 20; }
  for (let y = 0; y < h; y += 1) for (let x = 25; x < 40; x += 1) plane[y * w + x] = 15;
  const ink = inkMask(plane, w, h);
  assert.equal(ink[20 * w + 10], 1);
  assert.equal(ink[20 * w + 12], 1, "dilated 1 px");
  assert.equal(ink[20 * w + 5], 0);
  assert.equal(ink[20 * w + 33], 0, "the middle of a true black area is not ink");
});

test("caption band: rows with 5 extra, frames cropped to the larger side", () => {
  const captions = { position: "bottom", y: 0.75, text_height_fraction: 0.03 };
  assert.deepEqual(bandRows(captions, 1000), [700, 800]);
  assert.equal(bandRows({ position: null }, 1000), null);
  const frame = { width: 4, height: 100, data: Buffer.alloc(4 * 100 * 3, 7) };
  const [cut] = framesWithoutBand([frame], captions);
  assert.equal(cut.height, 65);
  assert.equal(cut.data.length, 4 * 65 * 3);
});

// Grey frames of the painted scene at the zoom grid, moved by zoom(n) and pan(n) px a frame.
function scene(frames, { rate = 0, pan = 0 } = {}, w = 144, h = 256) {
  const paint = paintedScene(1), out = Buffer.alloc(frames * w * h);
  for (let n = 0; n < frames; n += 1) {
    const z = (1 + rate) ** n;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      // The scene is drawn for 360 × 640: sample it at the grid's scale.
      const [r, g, b] = paint((w / 2 + (x - w / 2) / z + pan * n) * 2.5, (h / 2 + (y - h / 2) / z) * 2.5);
      out[n * w * h + y * w + x] = Math.max(0, Math.min(255, Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)));
    }
  }
  return out;
}

test("camera track: a 0.15%-a-frame push-in and a slow pan move every frame; a held frame does not", () => {
  const push = analyzeCameraTrack(scene(40, { rate: 0.0015 }), 144, 256, 30);
  assert.equal(push.moving_share, 1);
  assert.equal(push.moves[0].kind, "push-in");
  assert.ok(Math.abs(push.moves[0].rate - 0.15) <= 0.03, `rate ${push.moves[0].rate}`);
  // 0.08 grid px a frame at a 144-px short side = 0.6 px a frame at 1080.
  const pan = analyzeCameraTrack(scene(40, { pan: 0.08 }), 144, 256, 30);
  assert.equal(pan.moving_share, 1);
  assert.equal(pan.moves[0].kind, "pan");
  assert.ok(Math.abs(pan.moves[0].rate - 0.6) <= 0.12, `rate ${pan.moves[0].rate}`);
  const held = analyzeCameraTrack(scene(40), 144, 256, 30);
  assert.equal(held.moving_share, 0);
  assert.deepEqual(held.moves, []);
});

test("stillness: a pair the camera track sees moving is not still", () => {
  const energy = Array(30).fill(0.1);
  assert.equal(stillnessFromEnergy(energy, 30).still_share, 1);
  assert.equal(stillnessFromEnergy(energy, 30, { moving: Array(30).fill(true) }).still_share, 0);
});

test("a 4-frame white flash is a flash, not a dip or a cut", () => {
  const W = 96, H = 54, A = (x, y) => 60 + 100 * (((x + y) >> 3) & 1) + x / 3, B = (x, y) => 40 + 150 * ((((x >> 4) + (y >> 4)) & 1)) + y;
  const frames = [];
  const push = (fn) => { const f = new Uint8Array(W * H); for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) f[y * W + x] = Math.max(0, Math.min(255, Math.round(fn(x, y)))); frames.push(f); };
  for (let i = 0; i < 30; i += 1) push(A);
  for (let i = 1; i <= 4; i += 1) { const p = i / 5; push((x, y) => (p < 0.5 ? A(x, y) : B(x, y)) + 200 * Math.sin(Math.PI * p)); }
  for (let i = 0; i < 30; i += 1) push(B);
  assert.deepEqual(classifyTransitions(Buffer.concat(frames), W, H, 30).transitions.map((entry) => entry.kind), ["flash"]);
});
