// The finish on the CPU for a chain of only grade and grain: the grade goes
// through ffmpeg lut3d (the GL grade matches lut3d by design) and the grain
// is the shader's maths (src/finish_shaders.js grain, MAIN, protectMask) in
// JS. No browser: in a CPU-only container the WebGL pass cost ~400 ms a
// frame, mostly moving 8 MB frames into Chrome and back.
import os from "node:os";
import { Worker } from "node:worker_threads";
import { FINISH_PROTECT_MAX } from "@launchclip/core/finish.mjs";

/** Whether `chain` can run here instead of in WebGL. */
export const cpuChain = (chain) => chain.length > 0 && chain.every(({ pass }) => pass === "grade" || pass === "grain");

// pcg3d (Jarzynski and Olano 2020), uint32 arithmetic as the shader's uvec3.
function pcg3(x, y, z, out) {
  x = (Math.imul(x, 1664525) + 1013904223) >>> 0; y = (Math.imul(y, 1664525) + 1013904223) >>> 0; z = (Math.imul(z, 1664525) + 1013904223) >>> 0;
  x = (x + Math.imul(y, z)) >>> 0; y = (y + Math.imul(z, x)) >>> 0; z = (z + Math.imul(x, y)) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0; y = (y ^ (y >>> 16)) >>> 0; z = (z ^ (z >>> 16)) >>> 0;
  x = (x + Math.imul(y, z)) >>> 0; y = (y + Math.imul(z, x)) >>> 0; z = (z + Math.imul(x, y)) >>> 0;
  out[0] = x / 4294967295; out[1] = y / 4294967295; out[2] = z / 4294967295;
}

const smooth = (f) => f * f * (3 - 2 * f);

/**
 * Grain (and the protect mask) over one RGBA frame in place.
 * params: the grain's resolved params; rects: the protect rects showing now.
 */
export function grainFrame(rgba, width, height, frame, { amount, size, mono, seed }, rects = [], feather = 0) {
  if (!(amount > 0)) return rgba;
  const { ax, ay, gx0, gy0, gw, gh, field } = grainGrid(width, height, size);
  const k = (Math.imul(frame >>> 0, 2654435761) + (seed >>> 0)) >>> 0, h = [0, 0, 0];
  for (let j = 0; j < gh; j += 1) for (let i = 0; i < gw; i += 1) {
    pcg3((gx0 + i + 65536) >>> 0, (gy0 + j + 65536) >>> 0, k, h);
    const at = (j * gw + i) * 3;
    field[at] = h[0] - 0.5; field[at + 1] = (mono ? h[0] : h[1]) - 0.5; field[at + 2] = (mono ? h[0] : h[2]) - 0.5;
  }
  const scale = 3.4 * amount * 4;
  const shown = rects.slice(0, FINISH_PROTECT_MAX);
  for (let y = 0; y < height; y += 1) {
    const r0 = (ay.cell[y] - gy0) * gw, r1 = r0 + gw, fy = ay.w[y], py = y + 0.5;
    const near = shown.filter((r) => py > r.y - feather && py < r.y + r.height + feather);
    for (let x = 0, o = y * width * 4; x < width; x += 1, o += 4) {
      const sr = rgba[o] / 255, sg = rgba[o + 1] / 255, sb = rgba[o + 2] / 255;
      const l = 0.2126 * sr + 0.7152 * sg + 0.0722 * sb, s = scale * l * (1 - l);
      const fx = ax.w[x], c = ax.cell[x] - gx0, a = (r0 + c) * 3, d = (r1 + c) * 3;
      let r, g, bl;
      if (mono) {
        const top = field[a] + (field[a + 3] - field[a]) * fx, bottom = field[d] + (field[d + 3] - field[d]) * fx, n = (top + (bottom - top) * fy) * s;
        r = sr + n; g = sg + n; bl = sb + n;
      } else {
        r = sr + lerp2(field[a], field[a + 3], field[d], field[d + 3], fx, fy) * s;
        g = sg + lerp2(field[a + 1], field[a + 4], field[d + 1], field[d + 4], fx, fy) * s;
        bl = sb + lerp2(field[a + 2], field[a + 5], field[d + 2], field[d + 5], fx, fy) * s;
      }
      if (near.length) {
        const m = protectMask(x + 0.5, py, near, feather);
        if (m > 0) { r += (sr - r) * m; g += (sg - g) * m; bl += (sb - bl) * m; }
      }
      rgba[o] = unorm(r); rgba[o + 1] = unorm(g); rgba[o + 2] = unorm(bl); rgba[o + 3] = 255;
    }
  }
  return rgba;
}

// The lattice for a frame size and grain size, kept between frames: cell
// coordinates and smoothstep weights depend on x or y alone.
let grid = null;
function grainGrid(width, height, size) {
  if (grid?.width === width && grid.height === height && grid.size === size) return grid;
  const axis = (n) => {
    const cell = new Int32Array(n), w = new Float64Array(n);
    for (let i = 0; i < n; i += 1) { const q = (i + 0.5) / size, c = Math.floor(q); cell[i] = c; w[i] = smooth(q - c); }
    return { cell, w };
  };
  const ax = axis(width), ay = axis(height);
  const gx0 = ax.cell[0], gy0 = ay.cell[0], gw = ax.cell[width - 1] - gx0 + 2, gh = ay.cell[height - 1] - gy0 + 2;
  grid = { width, height, size, ax, ay, gx0, gy0, gw, gh, field: new Float64Array(gw * gh * 3) };
  return grid;
}

const lerp2 = (a, b, d, e, fx, fy) => { const top = a + (b - a) * fx, bottom = d + (e - d) * fx; return top + (bottom - top) * fy; };
const unorm = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

function protectMask(px, py, rects, feather) {
  let m = 0;
  for (const r of rects) {
    const dx = Math.abs(px - (r.x + r.width / 2)) - r.width / 2, dy = Math.abs(py - (r.y + r.height / 2)) - r.height / 2;
    const sd = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
    const t = feather > 0 ? Math.min(Math.max(sd / feather, 0), 1) : sd >= 0 ? 1 : 0;
    m = Math.max(m, 1 - t * t * (3 - 2 * t));
  }
  return m;
}

/**
 * Workers that grain frames off the main thread, so the ffmpeg pipes keep
 * moving while a frame is drawn. grain(frame, index, rects) → Promise of the
 * grained frame; frames sent in order come back in order. close() ends them.
 */
export function grainPool(width, height, params, feather, count = Math.max(1, Math.min(4, os.availableParallelism() - 1))) {
  const workers = Array.from({ length: count }, () => new Worker(new URL("./finish_cpu_worker.js", import.meta.url)));
  const waiting = new Map();
  let next = 0, failed = null;
  for (const worker of workers) {
    worker.on("message", ({ id, buffer }) => { waiting.get(id)?.ok(Buffer.from(buffer)); waiting.delete(id); });
    worker.on("error", (error) => { failed = error; for (const job of waiting.values()) job.no(error); waiting.clear(); });
  }
  return {
    size: count,
    grain(frame, index, rects) {
      if (failed) return Promise.reject(failed);
      const id = next++, buffer = new ArrayBuffer(frame.length);
      new Uint8Array(buffer).set(frame);
      const done = new Promise((ok, no) => waiting.set(id, { ok, no }));
      workers[id % count].postMessage({ id, buffer, width, height, frame: index, params, rects, feather }, [buffer]);
      return done;
    },
    close: () => Promise.all(workers.map((worker) => worker.terminate()))
  };
}
