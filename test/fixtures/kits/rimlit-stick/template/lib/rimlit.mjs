// Helpers the rimlit-stick modules share. Each is a named function declaration,
// so a module lists it in `helpers` and the loader inlines it into the runtime
// both renderers run (src/kit_modules.js). Ease and hash come from kit/core.
import {lwHash, lwInOut, lwSpan} from '@launchclip/core/world3d.mjs';

export {lwHash, lwInOut, lwSpan};

/** The camera at scene time t: a constant slow drift and a slow push over the scene. */
export function rsCamera(p, t, duration) {
  const cam = p.camera || {};
  return {x: (cam.drift ?? 24) * t, zoom: 1 + (cam.push ?? 0.04) * Math.min(1, t / Math.max(duration, 0.001))};
}

/** A point at frame fractions (x, y) on a layer at `depth` (1 is the floor the figures stand on), seen through the camera: screen px. */
export function rsParallax(x, y, depth, cam, W, H) {
  const z = 1 + (cam.zoom - 1) * depth;
  return {x: W / 2 + (x * W - cam.x * depth - W / 2) * z, y: H * 0.62 + (y * H - H * 0.62) * z, z};
}

/** '#rrggbb' + alpha → rgba(). */
export function rsRgba(hex, a) {
  const n = parseInt(String(hex).slice(1, 7), 16);
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}

/** A keyed value at t: [{at, value}] eased slow-fast-slow over `ease` seconds into each key. */
export function rsKeyed(keys, t, ease, fallback) {
  if (!keys || !keys.length) return fallback;
  let value = keys[0].value;
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (t < k.at) break;
    value = value + (k.value - value) * lwInOut(lwSpan(t, k.at, ease));
  }
  return value;
}
