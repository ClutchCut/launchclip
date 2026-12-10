import assert from "node:assert/strict";
import test from "node:test";
import { compareFollow, estimateMove, plannedMove } from "../src/layout/follow.js";

// A layout record with one camera key at each end, as src/layout/plan.js writes it.
const record = (from, to, lens = 35) => ({ fps: 24, camera: { lens_mm: lens, keys: [{ frame: 1, at: from, look_at: [0, 0, 1] }, { frame: 73, at: to, look_at: [0, 0, 1] }] } });

test("the planned move: a dolly in to 0.9 of the distance is an 11% push-in with no pan", () => {
  const move = plannedMove(record([0, -4, 1], [0, -3.6, 1]), 0, 3);
  assert.ok(Math.abs(Math.expm1(move.zoom) - 1 / 0.9 + 1) < 1e-9, move.zoom);
  assert.ok(Math.abs(move.dx) < 1e-9 && Math.abs(move.dy) < 1e-9);
});

// A textured grey frame (w × h), and the same scene seen by a camera pushed in by s and shifted by (tx, ty) px.
function scene(w, h, s = 1, tx = 0, ty = 0) {
  const frame = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const u = (x - w / 2 - tx) / s, v = (y - h / 2 - ty) / s;
    frame[y * w + x] = 128 + 60 * Math.sin(u / 3.1) * Math.cos(v / 4.3) + 40 * Math.sin((u + v) / 7.7);
  }
  return frame;
}

test("estimateMove finds a push-in and a pan between two frames", () => {
  const [w, h] = [96, 54];
  const push = estimateMove(scene(w, h), scene(w, h, 1.05), w, h);
  assert.ok(Math.abs(push.zoom - Math.log(1.05)) < 0.006, push.zoom);
  const pan = estimateMove(scene(w, h), scene(w, h, 1, 4, 0), w, h);
  assert.ok(Math.abs(pan.dx - 4 / w) < 0.01 && Math.abs(pan.zoom) < 0.006, JSON.stringify(pan));
});

test("compareFollow passes a close match, fails a runaway push-in with a changed line, and skips an untracked clip", () => {
  const planned = { zoom: Math.log(1.1), dx: 0, dy: 0 };
  assert.equal(compareFollow(planned, { zoom: Math.log(1.06), dx: 0, dy: 0, tracked: 1 }).ok, true);
  // The second paid test shot (2026-12-10): a planned 10% push measured as a 46% push.
  const runaway = compareFollow(planned, { zoom: Math.log(1.46), dx: 0.17, dy: 0.13, tracked: 1 });
  assert.equal(runaway.ok, false);
  assert.match(runaway.reason, /planned a push-in of about 10%, measured a push-in of about 46%/);
  assert.match(runaway.change, /push-in of about 10%/);
  assert.equal(compareFollow(planned, { zoom: 0, dx: 0, dy: 0, tracked: 0.2 }).unmeasured, true);
});
