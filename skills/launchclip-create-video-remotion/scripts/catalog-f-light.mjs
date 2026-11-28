// Person-aware lighting (catalogue F): light falls on the presenter while the
// room around them changes. Contract: docs/KIT_CONTRACTS.md ("Subject light").
//
//   light-spot         a warm pool from above; the room falls to near-black
//   light-rim          a dark, cool room and a thin bright line round the presenter
//   light-low-key      mostly shadow, one small key on the face
//   light-neon         a hot colour from one side, a cool touch from the other
//   light-golden-hour  low warm sun and drifting leaf shadows
//   light-silhouette   a bright hazy room, the presenter a dark shape
//   light-under        light from below, the campfire look
//   light-flash        the room drops dark and two colours take turns on the presenter
//
// Three layers, all pure functions of time and the matte:
//   behind  normal-blend washes over the room only (the cut-out sits above them)
//   person  model.subjectLight: one SVG filter per frame on the cut-out. It
//           chokes the matte edge, grades the presenter (a colour matrix) and
//           adds edge lights cut from the matte's own alpha: the alpha minus a
//           shifted (or eroded) copy of itself is the band of the presenter
//           that faces the light. Nothing in the filter depends on position,
//           so it reads the same wherever each renderer hangs it.
//   front   shadows that fall on presenter and room alike (falloff, the key's
//           pool, leaf shadows)
// Every treatment scales with params.amount and eases in and out (power2.inOut)
// with the same curve on all three layers. Without a matte nothing is drawn.

import {getEase} from './motion.mjs';
import {r2, rt} from './catalog-b-base.mjs';
import {abs, el, sampleTime, set, tw} from './catalog-b-view.mjs';
import {createFootageBase, headRect} from './catalog-c.mjs';
import {svgUrl} from './backgrounds.mjs';

export const LIGHT_IDS = Object.freeze(['light-spot', 'light-rim', 'light-low-key', 'light-neon', 'light-golden-hour', 'light-silhouette', 'light-under', 'light-flash']);
/** light-flash: flashes per second. Three is the photosensitivity ceiling (WCAG 2.3.1). */
export const FLASH_RATE = Object.freeze({min: 0.5, max: 3, default: 2});
export const LIGHT_TIMING = Object.freeze({minDuration: 1.2, in: 0.6, out: 0.6});
const EASE = 'power2.inOut';
const SIDED = new Set(['light-low-key', 'light-neon', 'light-golden-hour']);

const IDENTITY = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
const LUMA = [0.2126, 0.7152, 0.0722];
const r3 = v => Math.round(v * 1000) / 1000;
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${r3(a)})`;
// A palette colour as a light: same hue, brightest channel at full.
const asLight = hex => { const c = rgb(hex), top = Math.max(...c, 1); return c.map(v => Math.round(v * 255 / top)); };
const toward = (c, d, k) => c.map((v, i) => Math.round(v + (d[i] - v) * k));
const WHITE = [255, 255, 255];
const hueOf = c => { const [r, g, b] = c.map(v => v / 255), top = Math.max(r, g, b), d = top - Math.min(r, g, b); return d < 0.08 ? null : ((top === r ? (g - b) / d : top === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360; };
const fromHue = h => [0, 8, 4].map(n => { const q = (n + h / 30) % 12; return Math.round(255 * (0.5 - 0.5 * Math.max(-1, Math.min(q - 3, 9 - q, 1)))); });
// Two lights that read as two: a brand whose accent sits within 40° of its primary gets the primary's opposite instead.
function twoTone(primary, accent) {
  const hot = asLight(primary), cool = asLight(accent), h1 = hueOf(hot), h2 = hueOf(cool);
  const apart = h1 === null || h2 === null ? 180 : Math.min(Math.abs(h1 - h2), 360 - Math.abs(h1 - h2));
  return {hot, cool: apart < 40 ? fromHue((h1 + 170) % 360) : cool};
}

/** A grade as a 4×5 colour matrix: saturation, then contrast about mid-grey, exposure and tint, then lift. */
export function toneMatrix({exposure = 1, contrast = 1, saturation = 1, tint = [1, 1, 1], lift = 0} = {}) {
  const rows = [0, 1, 2].flatMap(i => {
    const gain = contrast * exposure * tint[i];
    return [...LUMA.map((w, j) => (w * (1 - saturation) + (i === j ? saturation : 0)) * gain), 0, (1 - contrast) * 0.5 * exposure * tint[i] + lift];
  });
  return [...rows, 0, 0, 0, 1, 0];
}

// Smoothstep alpha stops between two positions, so a falloff has no visible edge.
const ramp = (c, a0, a1, p0, p1, unit = '%', n = 6) => Array.from({length: n + 1}, (_, i) => {
  const q = i / n, s = q * q * (3 - 2 * q);
  return `${rgba(c, a0 + (a1 - a0) * s)} ${r2(p0 + (p1 - p0) * q)}${unit}`;
}).join(', ');
const radial = (x, y, rx, ry, stops) => `radial-gradient(ellipse ${r2(rx)}px ${r2(ry)}px at ${r2(x)}px ${r2(y)}px, ${stops})`;
// Fine fixed grain over the dark washes: it dithers their gradients, so they do not band.
const GRAIN = svgUrl('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#g)"/></svg>');
const jitter = (seed, k) => { const v = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };

// ---------------------------------------------------------------------------
// Recipes. g: {W, H, u, hx, hy, hw, hh, top, s (+1 light from the left, −1
// from the right), hot, cool}. Each returns
//   behind / front  [{part, style, children?}] washes, bottom to top
//   person(pulse)   {tone, edges}: the grade and the edge lights at full
//                   amount; pulse = [a, b] flash levels (light-flash only)
// An edge is {dx, dy} (the band facing a light from that direction) or
// {erode} (a band all the way round), with {blur, color, strength, bloom?}.

const RECIPES = {
  'light-spot': g => ({
    behind: [
      {part: 'dark', style: {background: radial(g.hx, g.hy + g.hh, g.S * 0.62, g.S * 0.8, ramp([8, 5, 2], 0.66, 0.955, 0, 100))}},
      {part: 'beam', style: {filter: `blur(${r2(g.u(34))}px)`}, children: [el('div', null, abs(0, 0, g.W, g.H, {
        background: `linear-gradient(180deg, ${rgba([255, 220, 170], 0.26)} 0%, ${rgba([255, 214, 160], 0.1)} 55%, ${rgba([255, 214, 160], 0)} 100%)`,
        clipPath: `polygon(${r2(g.hx - g.hw * 0.35)}px 0px, ${r2(g.hx + g.hw * 0.35)}px 0px, ${r2(g.hx + g.hw * 2.4)}px ${r2(g.top + g.hh * 3.2)}px, ${r2(g.hx - g.hw * 2.4)}px ${r2(g.top + g.hh * 3.2)}px)`}))]}
    ],
    person: () => ({tone: {exposure: 1.04, contrast: 1.1, saturation: 0.96, tint: [1.07, 1, 0.88]},
      edges: [{dx: 0, dy: g.hh * 0.09, blur: g.hh * 0.04, color: [255, 236, 200], strength: 0.8, gain: 1.6, add: 0.1}]}),
    front: [
      {part: 'fall', style: {background: `linear-gradient(180deg, ${ramp([0, 0, 0], 0, 0.8, g.top + g.hh * 1.7, Math.max(g.H, g.top + g.hh * 4.4), 'px')})`}},
      {part: 'pool', style: {background: radial(g.hx, g.hy + g.hh * 0.4, g.S * 0.78, g.S * 0.95, ramp([0, 0, 0], 0, 0.62, 52, 100))}}
    ]
  }),
  'light-rim': g => ({
    behind: [
      {part: 'dark', style: {background: radial(g.hx, g.hy, g.S * 0.9, g.S * 1.1, ramp([4, 8, 18], 0.84, 0.94, 0, 100))}},
      {part: 'back', style: {background: radial(g.hx, g.hy + g.hh * 0.3, g.hw * 2.1, g.hh * 2.2, ramp([120, 165, 255], 0.2, 0, 0, 100))}}
    ],
    person: () => ({tone: {exposure: 0.36, contrast: 1.1, saturation: 0.6, tint: [0.82, 0.95, 1.2]},
      edges: [{erode: g.u(18), blur: g.u(10), color: [130, 172, 255], strength: 0.7, gain: 2.2, add: 0.12},
        {erode: Math.max(2, g.u(2.5)), blur: g.u(0.9), color: [226, 238, 255], strength: 1, gain: 1, add: 0.9, bloom: g.u(5), bloomStrength: 0.28}]}),
    front: [{part: 'pool', style: {background: radial(g.hx, g.hy, g.S * 0.9, g.S * 1.2, ramp([0, 2, 6], 0, 0.4, 55, 100))}}]
  }),
  'light-low-key': g => ({
    behind: [{part: 'dark', style: {background: radial(g.hx, g.hy, g.S * 0.7, g.S * 0.8, ramp([3, 3, 4], 0.9, 0.965, 0, 100))}}],
    person: () => ({tone: {exposure: 0.98, contrast: 1.2, saturation: 0.82, tint: [1.05, 1, 0.93]}, edges: []}),
    front: [
      // The far side of the face falls off first, then everything outside the key's pool.
      {part: 'far', style: {background: `linear-gradient(${g.s > 0 ? 90 : 270}deg, ${ramp([0, 0, 0], 0, 0.5, g.s > 0 ? g.hx : g.W - g.hx, (g.s > 0 ? g.hx : g.W - g.hx) + g.hw * 0.75, 'px')})`}},
      {part: 'pool', style: {background: radial(g.hx - g.s * g.hw * 0.14, g.hy + g.hh * 0.04, g.hw * 1.05, g.hh * 0.95, ramp([0, 0, 0], 0, 0.92, 42, 100))}}
    ]
  }),
  'light-neon': g => ({
    behind: [
      {part: 'dark', style: {background: rgba([6, 6, 10], 0.9)}},
      {part: 'hot', style: {background: radial(g.s > 0 ? 0 : g.W, g.hy, g.W * 0.75, g.H * 0.62, ramp(g.hot, 0.36, 0, 0, 100))}},
      {part: 'cool', style: {background: radial(g.s > 0 ? g.W : 0, g.hy + g.hh, g.W * 0.7, g.H * 0.55, ramp(g.cool, 0.22, 0, 0, 100))}}
    ],
    person: () => ({tone: {exposure: 0.42, contrast: 1.15, saturation: 0.45},
      // Gains stay low enough that skin never clips: a clipped plateau reads as a seam.
      edges: [{dx: g.s * g.hw * 0.34, dy: 0, blur: g.hw * 0.15, color: g.hot, strength: 1, gain: 2.2, add: 0.22},
        {dx: g.s * g.hw * 0.06, dy: 0, blur: g.hw * 0.028, color: toward(g.hot, WHITE, 0.4), strength: 0.8, gain: 1, add: 0.26},
        {dx: -g.s * g.hw * 0.18, dy: 0, blur: g.hw * 0.08, color: g.cool, strength: 0.8, gain: 1.5, add: 0.16}]}),
    front: [{part: 'pool', style: {background: radial(g.hx, g.hy, g.S * 0.9, g.S * 1.15, ramp([0, 0, 0], 0, 0.45, 50, 100))}}]
  }),
  'light-golden-hour': g => {
    const sunX = g.s > 0 ? -g.W * 0.05 : g.W * 1.05;
    return {
      behind: [
        {part: 'wash', style: {background: `linear-gradient(${g.s > 0 ? 90 : 270}deg, ${rgba([255, 176, 92], 0.46)} 0%, ${rgba([255, 150, 70], 0.24)} 55%, ${rgba([110, 46, 10], 0.34)} 100%)`}},
        {part: 'sun', style: {background: radial(sunX, g.H * 0.24, g.W * 0.7, g.H * 0.42, ramp([255, 228, 172], 0.66, 0, 0, 100))}}
      ],
      person: () => ({tone: {exposure: 1.02, contrast: 1.06, saturation: 1.12, tint: [1.14, 1, 0.78]},
        edges: [{dx: g.s * g.hw * 0.22, dy: g.hh * 0.03, blur: g.hw * 0.1, color: [255, 212, 148], strength: 0.7, gain: 0.9, add: 0.12},
          {dx: g.s * g.hw * 0.045, dy: 0, blur: g.hw * 0.02, color: [255, 240, 212], strength: 0.7, gain: 0.8, add: 0.3}]}),
      front: [
        {part: 'leaves', style: {filter: `blur(${r2(g.u(16))}px)`, opacity: 0.42}, children: [leaves(g)]},
        {part: 'flare', style: {background: radial(sunX, g.H * 0.24, g.W * 0.95, g.H * 0.6, ramp([255, 196, 120], 0.2, 0, 0, 100))}}
      ]
    };
  },
  'light-silhouette': g => ({
    behind: [
      {part: 'haze', style: {background: rgba([250, 240, 226], 0.8)}},
      {part: 'glow', style: {background: radial(g.hx, g.hy + g.hh * 0.6, g.S * 0.8, g.S * 0.95, ramp([255, 253, 248], 0.92, 0, 0, 100))}}
    ],
    person: () => ({tone: {exposure: 0.09, contrast: 1, saturation: 0.35, tint: [1, 0.96, 0.9], lift: 0.035},
      edges: [{erode: g.u(26), blur: g.u(16), color: [255, 244, 226], strength: 0.5, gain: 2, add: 0.14},
        {erode: g.u(4), blur: g.u(3), color: [255, 246, 232], strength: 0.6, gain: 1, add: 0.42}]}),
    front: [{part: 'veil', style: {background: radial(g.hx, g.hy, g.S * 0.9, g.S * 1.1, ramp([255, 246, 232], 0.14, 0.04, 0, 100))}}]
  }),
  'light-under': g => ({
    behind: [
      {part: 'dark', style: {background: rgba([6, 3, 1], 0.93)}},
      {part: 'glow', style: {background: radial(g.hx, g.H * 1.03, g.W * 0.85, g.H * 0.55, ramp([255, 128, 48], 0.44, 0, 0, 100))}}
    ],
    person: () => ({tone: {exposure: 0.98, contrast: 1.16, saturation: 1.05, tint: [1.16, 0.86, 0.56]},
      edges: [{dx: 0, dy: -g.hh * 0.14, blur: g.hh * 0.07, color: [255, 170, 90], strength: 0.8, gain: 1.4, add: 0.14}]}),
    front: [
      // Brightest under the chin, falling off up the face.
      {part: 'fall', style: {background: `linear-gradient(0deg, ${ramp([0, 0, 0], 0, 0.9, g.H - (g.top + g.hh * 0.95), g.H - (g.top + g.hh * 0.05), 'px')})`}},
      {part: 'pool', style: {background: radial(g.hx, g.H * 0.9, g.S * 0.85, g.H * 0.95, ramp([0, 0, 0], 0, 0.5, 55, 100))}}
    ]
  }),
  'light-flash': g => ({
    behind: [
      {part: 'dark', style: {background: rgba([4, 4, 7], 0.94)}},
      {part: 'wash-0', style: {background: radial(0, g.hy, g.W * 0.8, g.H * 0.6, ramp(g.hot, 0.4, 0, 0, 100)), opacity: 0}},
      {part: 'wash-1', style: {background: radial(g.W, g.hy, g.W * 0.8, g.H * 0.6, ramp(g.cool, 0.4, 0, 0, 100)), opacity: 0}}
    ],
    person: ([a, b]) => ({tone: {exposure: 0.18 + 0.42 * Math.max(a, b), contrast: 1.1, saturation: 0.5},
      edges: [[1, g.hot, a], [-1, g.cool, b]].flatMap(([s, color, level]) => level > 0 ? [
        {dx: s * g.hw * 0.5, dy: 0, blur: g.hw * 0.2, color, strength: level, gain: 2.4, add: 0.45},
        {dx: s * g.hw * 0.08, dy: 0, blur: g.hw * 0.035, color: toward(color, WHITE, 0.4), strength: 0.8 * level, gain: 1, add: 0.3}] : [])}),
    front: [{part: 'pool', style: {background: radial(g.hx, g.hy, g.S * 0.9, g.S * 1.15, ramp([0, 0, 0], 0, 0.4, 50, 100))}}]
  })
};

// Leaf shadows: clusters of soft dark ellipses, kept off the face.
function leaves(g) {
  const out = [];
  // One cluster per cell of a 3 × 4 grid, jittered, so the shadows cross the whole frame.
  for (let cluster = 0; cluster < 12; cluster++) {
    const cx = ((cluster % 3) + 0.5 + jitter(3, cluster) * 0.4) / 3 * g.W, cy = (Math.floor(cluster / 3) + 0.5 + jitter(5, cluster) * 0.4) / 4 * g.H;
    for (let leaf = 0; leaf < 6; leaf++) {
      const k = cluster * 13 + leaf;
      const x = cx + jitter(7, k) * g.S * 0.24, y = cy + jitter(11, k) * g.S * 0.2;
      if (Math.hypot((x - g.hx) / (g.hw * 0.5), (y - g.hy) / (g.hh * 0.5)) < 1) continue;
      out.push(el('ellipse', null, null, [], {cx: r2(x), cy: r2(y), rx: r2(g.S * (0.07 + 0.03 * jitter(13, k))), ry: r2(g.S * (0.03 + 0.012 * jitter(17, k))), fill: '#2a1304', transform: `rotate(${r2(jitter(19, k) * 70)} ${r2(x)} ${r2(y)})`}));
    }
  }
  return el('svg', null, {position: 'absolute', left: 0, top: 0, overflow: 'visible'}, out, {width: g.W, height: g.H, viewBox: `0 0 ${g.W} ${g.H}`});
}

// ---------------------------------------------------------------------------
// The person's filter

/**
 * {tone, edges} at amount k → the filter's primitives (element nodes).
 * choke: px the matte's edge is pulled in, so no rind of the old room shows
 * against the new one. The choke and the edge bands are cut from the matte's
 * complement inside the frame (n), so the frame's own border never reads as
 * an edge. A band
 * lights the presenter the way light does: base × (1 + gain × light) + add ×
 * light, which keeps hair and cloth texture where plain added colour fogs it.
 */
export function lightPrimitives({tone, edges}, k, choke = 3) {
  const target = toneMatrix(tone);
  const fe = (tag, attrs) => el(tag, null, null, [], attrs);
  const colour = (c, strength) => `0 0 0 0 ${r3(c[0] / 255)} 0 0 0 0 ${r3(c[1] / 255)} 0 0 0 0 ${r3(c[2] / 255)} 0 0 0 ${r3(strength)} 0`;
  // box: the filter region, which the view sets to the cut-out's own box.
  const out = [
    fe('feFlood', {floodColor: '#000000', result: 'box'}),
    fe('feComposite', {in: 'box', in2: 'SourceAlpha', operator: 'out', result: 'r'}),
    fe('feMorphology', {in: 'r', operator: 'dilate', radius: r2(choke), result: 'd'}),
    fe('feGaussianBlur', {in: 'd', stdDeviation: r3(choke * 0.45), result: 'n'}),
    fe('feComposite', {in: 'box', in2: 'n', operator: 'out', result: 'a'}),
    fe('feComposite', {in: 'SourceGraphic', in2: 'a', operator: 'in', result: 'p'}),
    fe('feColorMatrix', {in: 'p', type: 'matrix', values: target.map((v, i) => r3(IDENTITY[i] + (v - IDENTITY[i]) * k)).join(' '), result: 'l0'})
  ];
  const blooms = [];
  edges.forEach((edge, i) => {
    out.push(edge.erode ? fe('feMorphology', {in: 'n', operator: 'dilate', radius: r2(edge.erode), result: `o${i}`}) : fe('feOffset', {in: 'n', dx: r2(edge.dx), dy: r2(edge.dy), result: `o${i}`}));
    out.push(fe('feComposite', {in: `o${i}`, in2: 'a', operator: 'in', result: `b${i}`}));
    out.push(fe('feGaussianBlur', {in: `b${i}`, stdDeviation: r2(edge.blur), result: `s${i}`}));
    out.push(fe('feComposite', {in: `s${i}`, in2: 'a', operator: 'in', result: `m${i}`}));
    out.push(fe('feColorMatrix', {in: `m${i}`, type: 'matrix', values: colour(edge.color, edge.strength * k), result: `c${i}`}));
    out.push(fe('feComposite', {in: `l${i}`, in2: `c${i}`, operator: 'arithmetic', k1: r3(edge.gain ?? 0), k2: 1, k3: r3(edge.add ?? 0), k4: 0, result: `l${i + 1}`}));
    if (edge.bloom) {
      out.push(fe('feGaussianBlur', {in: `b${i}`, stdDeviation: r2(edge.bloom), result: `g${i}`}));
      out.push(fe('feColorMatrix', {in: `g${i}`, type: 'matrix', values: colour(edge.color, edge.bloomStrength * k), result: `h${i}`}));
      blooms.push(`h${i}`);
    }
  });
  out.push(el('feMerge', null, null, [...blooms, `l${edges.length}`].map(name => fe('feMergeNode', {in: name}))));
  return out;
}

// light-flash: flash i fires at i / rate after the fade-in starts, sides in
// turn; each rises in a frame and has died away before the next.
function flashLevels(t, {start, rate, fps}) {
  const period = 1 / rate, since = t - start;
  if (since < 0) return [0, 0];
  const i = Math.floor(since / period + 1e-9), dt = since - i * period, attack = 1 / fps;
  const level = dt < attack ? dt / attack : Math.exp(-(dt - attack) / (period * 0.24)) * (1 - dt / period);
  const q = Math.round(Math.max(0, level) * 10) / 10;
  return i % 2 ? [0, q] : [q, 0];
}

// ---------------------------------------------------------------------------

function resolveLight(moduleId, params, ctx) {
  const sided = SIDED.has(moduleId), flash = moduleId === 'light-flash';
  const b = createFootageBase(moduleId, params, ctx, {allowed: ['amount', 'in', 'out', ...(sided ? ['side'] : []), ...(flash ? ['rate'] : [])], minDuration: LIGHT_TIMING.minDuration});
  const {check, u, canvas, colors, fps, start, end, duration, portrait} = b;
  const p = b.params;
  const amount = p.amount === undefined ? 1 : check.num(p.amount, 'params.amount', 0, 1);
  const fadeIn = p.in === undefined ? Math.min(LIGHT_TIMING.in, r2(duration * 0.4)) : check.num(p.in, 'params.in', 0.1, 3);
  const fadeOut = p.out === undefined ? Math.min(LIGHT_TIMING.out, r2(duration * 0.4)) : check.num(p.out, 'params.out', 0.1, 3);
  if (fadeIn + fadeOut > duration + 1e-6) check.fail('params.in', `and params.out take ${r2(fadeIn + fadeOut)} s and the scene is ${r2(duration)} s; shorten them or lengthen the scene`);
  const side = sided ? (p.side === undefined ? 'left' : check.oneOf(p.side, 'params.side', ['left', 'right'])) : null;
  const rate = flash ? (p.rate === undefined ? FLASH_RATE.default : check.num(p.rate, 'params.rate', FLASH_RATE.min, FLASH_RATE.max)) : null;
  const outAt = rt(end - fadeOut);
  b.events.push({id: `${b.id}-light`, name: 'light', time: rt(start), endTime: rt(start + fadeIn), role: 'emphasis'});
  b.events.push({id: `${b.id}-release`, name: 'release', time: outAt, endTime: end, role: 'release'});
  b.model.layer = 'split';
  b.model.parts = {behind: ['room'], front: ['shade']};
  // Lit only where a matte covers the scene: a failed cut-out never fails the video.
  const lit = Boolean(ctx.subject?.available) && amount > 0;
  const content = {lit, amount, in: fadeIn, out: fadeOut, outAt, side, rate, behind: [], front: [], filters: [], washes: []};
  if (lit) {
    const head = headRect(ctx, canvas, portrait);
    const g = {W: canvas.width, H: canvas.height, S: Math.min(canvas.width, canvas.height), u, hx: head.x + head.width / 2, hy: head.y + head.height / 2, hw: head.width, hh: head.height, top: head.y,
      s: side === 'right' ? -1 : 1, ...twoTone(colors.primary, colors.accent)};
    const recipe = RECIPES[moduleId](g);
    const ease = getEase(EASE);
    const env = t => (t < start + fadeIn ? ease(Math.max(0, (t - start) / fadeIn)) : t > outAt ? 1 - ease(Math.min(1, (t - outAt) / fadeOut)) : 1);
    const keys = new Map(), samples = [];
    for (let f = Math.ceil(start * fps - 1e-6); f <= Math.floor(end * fps + 1e-6); f++) {
      const t = f / fps;
      const k = Math.round(amount * env(t) * 100) / 100;
      const pulse = flash ? flashLevels(t, {start, rate, fps}) : [0, 0];
      if (flash) content.washes.push({t: rt(t), levels: pulse});
      if (k <= 0 || t >= end - 1e-6) { samples.push({t: rt(t), filter: 'none'}); continue; }
      const key = `${k}/${pulse.join('/')}`;
      if (!keys.has(key)) {
        keys.set(key, `${b.id}-lf${keys.size}`);
        content.filters.push({id: keys.get(key), primitives: lightPrimitives(recipe.person(pulse), k, Math.max(1, u(recipe.choke ?? 3)))});
      }
      samples.push({t: rt(t), filter: `url(#${keys.get(key)})`});
    }
    b.model.subjectLight = {samples};
    content.behind = recipe.behind;
    content.front = recipe.front;
    content.grain = moduleId !== 'light-golden-hour' && moduleId !== 'light-silhouette';
    content.sway = r2(u(22));
  }
  return b.finish(content, {rect: {x: 0, y: 0, width: canvas.width, height: canvas.height}, role: 'decor', minTextPx: null,
    motion: {enterEnd: rt(start + fadeIn), exitStart: outAt, exitTo: {opacity: 1}}});
}

function lightView(model) {
  const {id, canvas} = model;
  const c = model.content, W = canvas.width, H = canvas.height;
  const wash = layer => el('div', `${id}-${layer.part}`, abs(0, 0, W, H, layer.style), layer.children ?? []);
  const behind = c.behind.map(wash);
  if (c.lit) {
    if (c.grain) behind.push(el('div', `${id}-grain`, abs(0, 0, W, H, {backgroundImage: GRAIN, backgroundSize: '256px 256px', opacity: 0.045})));
    behind.push(el('svg', null, {position: 'absolute', left: 0, top: 0}, c.filters.map(filter => el('filter', filter.id, null, filter.primitives, {x: 0, y: 0, width: 1, height: 1, colorInterpolationFilters: 'sRGB'})), {width: 0, height: 0, 'aria-hidden': 'true'}));
  }
  return {behind: el('div', `${id}-room`, abs(0, 0, W, H, {overflow: 'hidden', opacity: 0}), behind), front: el('div', `${id}-shade`, abs(0, 0, W, H, {overflow: 'hidden', opacity: 0, pointerEvents: 'none'}), c.front.map(wash))};
}

function lightTimeline(model, ops) {
  const {id, start, end} = model;
  const c = model.content;
  if (!c.lit) return;
  for (const target of [`${id}-room`, `${id}-shade`]) {
    set(ops, target, start, {opacity: 0});
    tw(ops, target, start, c.in, EASE, {opacity: 0}, {opacity: c.amount});
    tw(ops, target, c.outAt, c.out, EASE, {opacity: c.amount}, {opacity: 0});
  }
  // Slow moves under a second apart at most, all on the washes.
  const sway = (target, period, from, to) => {
    let t = start, there = false;
    while (t + period <= end + 1e-6) {
      tw(ops, target, rt(t), period, 'sine.inOut', there ? to : from, there ? from : to);
      t += period;
      there = !there;
    }
  };
  if (model.module === 'light-golden-hour') sway(`${id}-leaves`, 2.6, {x: -c.sway, y: 0}, {x: c.sway, y: r2(c.sway * 0.4)});
  if (model.module === 'light-under') sway(`${id}-glow`, 0.7, {opacity: 1}, {opacity: 0.84});
  for (const sample of c.washes) sample.levels.forEach((level, i) => set(ops, `${id}-wash-${i}`, Math.max(start, sampleTime(sample.t)), {opacity: level}));
}

const common = {amount: 'strength 0–1 (default 1)', in: `seconds to ease in (0.1–3, default ${LIGHT_TIMING.in})`, out: `seconds to ease out (0.1–3, default ${LIGHT_TIMING.out})`};
const sideParam = what => `left (default) | right: the side ${what}`;
const DESCRIBE = {
  'light-spot': ['a warm spotlight from above falls on the presenter and the room drops to near-black. For the one line that matters, a confession or a reveal.', {}, ['dramatic', 'cinematic', 'premium']],
  'light-rim': ['the room goes dark and cool and a thin bright line of backlight traces the presenter. For a serious, premium or tech beat.', {}, ['premium', 'cinematic', 'dramatic']],
  'light-low-key': ['almost everything falls into shadow and one small key light holds the face. For a hard truth, a warning or a secret.', {side: sideParam('the key light comes from')}, ['dramatic', 'cinematic', 'editorial']],
  'light-neon': ['the room goes dark, the brand\'s primary colour lights the presenter from one side and its accent touches the other. For night, energy, nightlife or a bold product beat.', {side: sideParam('the primary colour comes from')}, ['bold', 'launch']],
  'light-golden-hour': ['low warm sun washes the room and the presenter while soft leaf shadows drift across the frame. For a warm, hopeful or nostalgic line.', {side: sideParam('the sun is on')}, ['cinematic', 'editorial', 'premium']],
  'light-silhouette': ['the room blows out to bright haze and the presenter becomes a dark shape with a faint lit edge. For mystery, "imagine", or a before-the-reveal beat; the face is not readable, so keep it short.', {}, ['cinematic', 'dramatic', 'premium']],
  'light-under': ['the room goes dark and warm light rises from below, like a campfire or a torch under the chin. For a story, a scare or a "let me tell you a secret" beat.', {}, ['dramatic', 'cinematic']],
  'light-flash': [`the room drops dark and the brand's two colours take turns flashing across the presenter from either side, at most ${FLASH_RATE.max} flashes a second. For a burst of energy, a launch or a drop; use it once, briefly.`, {rate: `flashes per second, ${FLASH_RATE.min}–${FLASH_RATE.max} (default ${FLASH_RATE.default}; never above ${FLASH_RATE.max}, the photosensitivity limit)`}, ['bold', 'launch']]
};

export const LIGHT_DEFINITIONS = LIGHT_IDS.map(id => ({id, describe: `Footage-led lighting on the presenter: ${DESCRIBE[id][0]} Needs the cut-out; without it the scene plays unlit.`,
  params: {...common, ...DESCRIBE[id][1]}, events: ['light', 'release'], needs: ['subject'], layer: 'split', aspects: ['9:16', '16:9'], mood: DESCRIBE[id][2],
  resolve: (params, ctx) => resolveLight(id, params, ctx), view: lightView, timeline: lightTimeline}));
export const LIGHT_TIMING_TABLE = Object.fromEntries(LIGHT_IDS.map(id => [id, {minDuration: LIGHT_TIMING.minDuration, leadIn: 0, leadOut: null, gaps: [], rules: ['in + out ≤ scene']}]));
