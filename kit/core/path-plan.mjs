// The hardware world's path (params.path): a closed road on the floor with numbered stops,
// checked and turned into the plan world3d-path.mjs draws. The road is sampled here, once, as
// a polyline with its running length, so the painter and the camera read the same road through
// one function (lwPathAt in world3d-path.mjs) without a curve library.

import {r2, rt, toneColor} from './catalog-h-base.mjs';
import {lwPathAt as pathAt} from './world3d-path.mjs';

export const PATH_SHAPES = Object.freeze(['eight', 'ring']);
const SAMPLES = 240;

/** The shape's outline, centred on the origin and `size` units wide: x across, z into the frame. */
function outline(shape, size) {
  const a = size / 2;
  return Array.from({length: SAMPLES}, (_, i) => {
    const u = (i / SAMPLES) * 2 * Math.PI;
    // A lemniscate of Bernoulli lies on its side like the infinity sign; a ring is an ellipse half as deep as it is wide.
    if (shape === 'eight') { const d = 1 + Math.sin(u) ** 2; return [a * Math.cos(u) / d, a * Math.sin(u) * Math.cos(u) / d * 1.5]; }
    return [a * Math.cos(u), a * 0.55 * Math.sin(u)];
  });
}

/** params.path → the plan's path: points [x, z], running length per point, the total, and its stops. */
export function pathOf(b, raw) {
  const {check} = b, at = (v, key) => rt(b.start + check.num(v, `params.path.${key}`, 0, b.duration));
  check.obj(raw, 'params.path', ['shape', 'size', 'stops', 'tone', 'at', 'draw', 'width'], ['stops']);
  const shape = raw.shape === undefined ? 'eight' : check.oneOf(raw.shape, 'params.path.shape', PATH_SHAPES);
  const size = raw.size === undefined ? 9 : check.num(raw.size, 'params.path.size', 3, 40);
  const pts = outline(shape, size).map(p => p.map(r2)), len = [0];
  for (let i = 1; i <= SAMPLES; i++) { const p = pts[i % SAMPLES], q = pts[i - 1]; len.push(r2(len[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1]))); }
  const total = len[SAMPLES];
  const stops = check.arr(raw.stops, 'params.path.stops', 2, 8).map((s, i) => {
    const path = `params.path.stops[${i}]`;
    check.obj(s, path, ['label', 'at'], []);
    // Evenly spaced along the road, starting an eighth of the way round so no stop sits on the eight's crossing.
    const d = r2(total * ((i + 0.5) / raw.stops.length)), p = pathAt({pts, len, total}, d);
    return {s: d, pos: [r2(p.x), 0, r2(p.z)], label: s.label === undefined ? String(i + 1) : check.str(s.label, `${path}.label`, 10), t: s.at === undefined ? null : rt(b.start + check.num(s.at, `${path}.at`, 0, b.duration))};
  });
  return {shape, size, pts, len, total, stops, width: raw.width === undefined ? 0.9 : check.num(raw.width, 'params.path.width', 0.3, 3),
    color: toneColor(b, raw.tone, 'params.path.tone', 'paper'), t: raw.at === undefined ? b.start : at(raw.at, 'at'), draw: raw.draw === undefined ? 0 : check.num(raw.draw, 'params.path.draw', 0, 12)};
}

/**
 * What the camera sees of the path: "path", the whole road from above; "stop.N" (counting from 1, as the
 * stops are numbered), above the road just behind stop N, looking the way the road runs.
 */
export function pathShot(path, on) {
  if (!path) return null;
  // Far enough back that the whole road fits across the lens's 42° horizontal view, with a margin.
  if (on === 'path') return {look: [0, 0, 0], dist: r2(path.size * 1.75), rise: 66, yaw: 0};
  const [id, part] = on.split('.'), stop = id === 'stop' ? path.stops[Number(part) - 1] : null;
  if (!stop) return null;
  const p = pathAt(path, stop.s);
  return {look: [stop.pos[0], 0.45, stop.pos[2]], dist: 4.6, rise: 30, yaw: r2(Math.atan2(-p.tx, -p.tz) * 180 / Math.PI), s: stop.s, stop: Number(part) - 1};
}
