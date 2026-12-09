// A cast drawing (characters/styles.mjs, drawn static) flattened into a list
// of Canvas2D draw ops, so the toon world (world3d-toon.mjs) paints a cast
// member into a texture with no SVG round-trip and no image to wait for.
// Runs at resolve time; the ops are plain JSON in the plan.
//
// An op: {m: [a, b, c, d, e, f], d?: path data | e?: [cx, cy, rx, ry],
// f?: fill, s?: stroke, w?: width, lc?, lj?, a?: fill alpha, sa?: stroke
// alpha, r?: 'evenodd'}, or a clip group {m, clip: [ops], kids: [ops]}.
//
// Imports only sibling kit/core files.

import {SHADOW} from './characters/bounds.mjs';

const r3 = v => Math.round(v * 1000) / 1000;
const ID = /^url\(#([^)]+)\)$/;
const mul = (p, q) => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];

/** An SVG transform attribute (translate, rotate, scale) → a 2D matrix. */
export function svgMatrix(attr) {
  let m = [1, 0, 0, 1, 0, 0];
  for (const [, fn, args] of String(attr ?? '').matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = args.trim().split(/[\s,]+/).map(Number);
    if (fn === 'translate') m = mul(m, [1, 0, 0, 1, v[0], v[1] ?? 0]);
    else if (fn === 'scale') m = mul(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0]);
    else if (fn === 'rotate') {
      const a = v[0] * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      const turn = [c, s, -s, c, 0, 0];
      m = v.length === 3 ? mul(mul(mul(m, [1, 0, 0, 1, v[1], v[2]]), turn), [1, 0, 0, 1, -v[1], -v[2]]) : mul(m, turn);
    } else if (fn === 'matrix') m = mul(m, v);
    else throw new Error(`toon card: unsupported transform ${fn}()`);
  }
  return m;
}

const INHERITED = ['fill', 'stroke', 'strokeWidth', 'strokeLinecap', 'strokeLinejoin', 'fillRule', 'fillOpacity', 'strokeOpacity'];

/** A <rect>'s attributes (x, y, width, height, rx?, ry?) as path data: a world prop's boxes. */
export function rectPath({x = 0, y = 0, width, height, rx, ry}) {
  const [X, Y, w, h] = [x, y, width, height].map(Number);
  const a = Math.min(w / 2, Number(rx ?? ry ?? 0)), b = Math.min(h / 2, Number(ry ?? rx ?? 0));
  if (!(a > 0 && b > 0)) return `M${r3(X)} ${r3(Y)}h${r3(w)}v${r3(h)}h${r3(-w)}Z`;
  const arc = (dx, dy) => `a${r3(a)} ${r3(b)} 0 0 1 ${r3(dx)} ${r3(dy)}`;
  return `M${r3(X + a)} ${r3(Y)}h${r3(w - 2 * a)}${arc(a, b)}v${r3(h - 2 * b)}${arc(-a, b)}h${r3(2 * a - w)}${arc(-a, -b)}v${r3(2 * b - h)}${arc(a, -b)}Z`;
}

/** The drawing → draw ops (feet at the origin, rig units). */
export function toonCardOps(drawing) {
  const defs = new Map();
  (function find(node) {
    if (!node || typeof node !== 'object') return;
    if (['clipPath', 'linearGradient', 'radialGradient'].includes(node.tag) && node.attrs?.id) defs.set(node.attrs.id, node);
    else if (['clipPath', 'linearGradient', 'radialGradient'].includes(node.tag) && node.id) defs.set(node.id, node);
    (node.children ?? []).forEach(find);
  })(drawing);
  // shortcut: a gradient paints as its middle stop's colour; fit gradients when a kit measures shading inside the cast.
  const stopOf = value => {
    const ref = ID.exec(String(value ?? ''));
    if (!ref) return null;
    const stops = defs.get(ref[1])?.children ?? [];
    return stops[Math.floor(stops.length / 2)]?.attrs ?? {stopColor: 'none'};
  };
  const paint = value => (stopOf(value) ? stopOf(value).stopColor ?? 'none' : value);
  // The middle stop's opacity too, so a shading wash (a prop's) stays a wash.
  const fade = value => Number(stopOf(value)?.stopOpacity ?? 1);
  const walk = (node, m, inherit, alpha) => {
    // The floor shadow is drawn in the world instead (a contact pool and a tail).
    if (!node || typeof node !== 'object' || node[SHADOW] || ['defs', 'clipPath', 'linearGradient', 'radialGradient', 'stop'].includes(node.tag)) return [];
    const at = node.attrs ?? {};
    const here = node.attrs?.transform ? mul(m, svgMatrix(at.transform)) : m;
    const style = {...inherit};
    for (const key of INHERITED) if (at[key] !== undefined) style[key] = at[key];
    const a = alpha * (at.opacity ?? 1) * (node.style?.opacity ?? 1);
    if (a <= 0) return [];
    if (node.tag === 'g' || node.tag === 'svg') {
      const kids = (node.children ?? []).flatMap(child => walk(child, here, style, a));
      const clip = ID.exec(String(at.clipPath ?? ''));
      if (!clip) return kids;
      const shapes = (defs.get(clip[1])?.children ?? []).flatMap(child => walk(child, here, {fill: '#000'}, 1));
      return kids.length ? [{clip: shapes.map(({m, d, e}) => (d ? {m, d} : {m, e})), kids}] : [];
    }
    const op = {m: here.map(r3)};
    if (node.tag === 'path') op.d = at.d;
    else if (node.tag === 'rect') op.d = rectPath(at);
    else if (node.tag === 'ellipse') op.e = [at.cx ?? 0, at.cy ?? 0, at.rx, at.ry].map(Number);
    else if (node.tag === 'circle') op.e = [at.cx ?? 0, at.cy ?? 0, at.r, at.r].map(Number);
    else throw new Error(`toon card: unsupported <${node.tag}> in a drawing`);
    const fill = paint(style.fill ?? '#000000'), stroke = paint(style.stroke ?? 'none');
    if (fill !== 'none') { op.f = fill; op.a = r3(a * (style.fillOpacity ?? 1) * fade(style.fill)); }
    if (stroke !== 'none' && Number(style.strokeWidth ?? 1) > 0) {
      Object.assign(op, {s: stroke, w: Number(style.strokeWidth ?? 1), sa: r3(a * (style.strokeOpacity ?? 1) * fade(style.stroke))});
      if (style.strokeLinecap) op.lc = style.strokeLinecap;
      if (style.strokeLinejoin) op.lj = style.strokeLinejoin;
    }
    if (style.fillRule === 'evenodd') op.r = 'evenodd';
    return op.f || op.s ? [op] : [];
  };
  return walk(drawing, [1, 0, 0, 1, 0, 0], {}, 1);
}
