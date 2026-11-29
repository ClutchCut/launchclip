// Catalogue I 3D picture panels, backdrops: picture-hall (a slow, even dolly
// down an endless gallery corridor, framed pictures on both walls fading in
// from the distance) and bokeh-sweep (out-of-focus discs of light in the
// style's two colours, lifted by a broad sweep of light that crosses the
// frame). Both fill the canvas, paint no ground and carry no text, so a
// headline on a higher track, or footage under them, reads through.
// Drawn with the helpers in kit/core/catalog-i-3d-panels.mjs; registered in
// kit/core/catalog-i-3d.mjs.

import {luminance, timingRules} from './catalog-b-base.mjs';
import {hex2} from './catalog-b-view.mjs';
import {VARIANT_PARAM, createHBase, mixColor, r2, rt} from './catalog-h-base.mjs';
import {abs, el, set, tw} from './catalog-h-view.mjs';
import {hashUnit} from './fluid-motion.mjs';
import {camera, rigNodes, rigOps, stand} from './catalog-i-3d-base.mjs';
import {IMAGES_PARAM, bleed, imagesOf, picture, plates, point} from './catalog-i-3d-panels.mjs';

// ---------------------------------------------------------------------------
// picture-hall

const HALL_VARIANTS = Object.freeze(['hall', 'offset', 'low']);
// Depths in perspectives (0 is the picture plane, negative is ahead): a frame fades in between `far` and `full`, and out again as it passes the camera.
const HALL = {far: -6, full: -2.5, pass: 0.15, gone: 0.45};

function hallResolve(params, ctx) {
  const b = createHBase('picture-hall', params, ctx, {allowed: ['speed', 'images'], variants: HALL_VARIANTS});
  const {check, canvas} = b;
  const p = b.params;
  const images = imagesOf(check, p.images);
  const speed = p.speed === undefined ? 1 : check.num(p.speed, 'params.speed', 0.25, 3);
  const CW = canvas.width, CH = canvas.height, P = r2(0.9 * Math.max(CW, CH));
  const h = CH * (b.portrait ? 0.5 : 0.62), w = h * 0.7, pitch = w * 1.45, half = CW * 0.42;
  const cam = camera({tilt: 90, perspective: P, orbit: [0, 0]});
  // The vanishing point: centred, off to the left (the right wall looms), or low (the pictures hang above the eye line).
  cam.pivot = {x: r2(CW * (b.variant === 'offset' ? 0.36 : 0.5)), y: r2(CH * (b.variant === 'low' ? 0.64 : 0.5))};
  // One frame passes every two seconds at speed 1, at one rate from the first frame to the last.
  const rate = speed * pitch / 2, travel = r2(rate * b.duration);
  const keys = [[HALL.far * P, 0], [HALL.full * P, 1], [HALL.pass * P, 1], [HALL.gone * P, 0]];
  const count = Math.ceil(((HALL.gone - HALL.far) * P + travel) / pitch) + 1;
  const at = z => z <= keys[0][0] || z >= keys[3][0] ? 0 : z < keys[1][0] ? (z - keys[0][0]) / (keys[1][0] - keys[0][0]) : z <= keys[2][0] ? 1 : (keys[3][0] - z) / (keys[3][0] - keys[2][0]);
  const frames = [];
  for (const side of [-1, 1]) for (let k = 0; k < count; k++) {
    // The right wall is half a step out of line with the left.
    const y = HALL.gone * P - (k + (side > 0 ? 0.5 : 0)) * pitch;
    const fades = [];
    for (const [i, j] of [[0, 1], [2, 3]]) {
      const t0 = b.start + (keys[i][0] - y) / rate, t1 = b.start + (keys[j][0] - y) / rate;
      if (t1 <= b.start || t0 >= b.end) continue;
      const from = Math.max(t0, b.start);
      fades.push({at: rt(from), duration: rt(t1 - from), from: r2(at(y + (from - b.start) * rate)), to: keys[j][1]});
    }
    frames.push({id: `${side < 0 ? 'l' : 'r'}${k}`, side, y: r2(y), pic: 2 * k + (side > 0 ? 1 : 0), opacity: r2(at(y)), fades});
  }
  b.events.push({id: `${b.id}-build`, name: 'build', time: b.motion.enterEnd, role: 'emphasis'});
  const content = {variant: b.variant, cam, W: CW, H: CH, images, plates: plates(b.colors, b.id), frames, w: r2(w), h: r2(h), half: r2(half), lift: b.variant === 'low' ? r2(h * 0.3) : 0, travel};
  return b.finish(content);
}

function hallView(model) {
  const {id, theme, unit: u} = model;
  const c = model.content;
  const border = `${r2(Math.max(2, 4 * u))}px solid ${mixColor(theme.paper, theme.bg, 0.82)}`;
  // Each frame hangs on its wall facing in, a leaf that fades on its own.
  const frames = c.frames.map(f => el('div', null, point(f.side * c.half, f.y, {transform: `rotate(${f.side * 90}deg)`}), [stand([
    picture(`${id}-f${f.id}`, c, f.pic, -c.w / 2, -c.h / 2 - c.lift, c.w, c.h, {border, opacity: f.opacity})])]));
  return [bleed(model, [rigNodes(id, c.cam, c.W, c.H, [el('div', `${id}-run`, point(0, 0), frames)])])];
}

function hallTimeline(model, ops) {
  const {id, start, motion} = model;
  const c = model.content;
  rigOps(ops, id, c.cam, start, motion.enterStart, motion.end);
  set(ops, `${id}-run`, start, {x: 0, y: 0});
  tw(ops, `${id}-run`, start, model.duration, 'none', {y: 0}, {y: c.travel});
  for (const f of c.frames) {
    set(ops, `${id}-f${f.id}`, start, {opacity: f.opacity});
    for (const fade of f.fades) tw(ops, `${id}-f${f.id}`, fade.at, fade.duration, 'none', {opacity: fade.from}, {opacity: fade.to});
  }
}

export const pictureHall = {
  id: 'picture-hall',
  describe: 'A backdrop: a slow, even dolly down an endless gallery corridor, thin portrait frames with pictures on both walls coming out of the distance and passing the camera. It never lands or cuts, so put a headline or a number on a higher track over it, or run it under narration about a body of work, a history or a collection. Fills the canvas; without images the frames hold plates in the style\'s colours. Draws no ground, so it sits over footage.',
  params: {speed: 'dolly speed, 0.25–3 (default 1: one frame passes every two seconds)', images: IMAGES_PARAM,
    variant: `${VARIANT_PARAM}. hall: down the middle; offset: the camera near the left wall, the right wall looming; low: a low camera, the pictures above the eye line`},
  events: ['build'], timing: timingRules({rules: ['the dolly runs at one rate from the first frame to the last; nothing is timed to an event']}), variants: HALL_VARIANTS,
  resolve: hallResolve, view: hallView, timeline: hallTimeline
};

// ---------------------------------------------------------------------------
// bokeh-sweep

const SWEEP_VARIANTS = Object.freeze(['diagonal', 'rise', 'pulse']);
// Degrees the sweep travels along (0 is left to right, clockwise on screen).
const SWEEP_HEADING = {diagonal: 28, rise: -90};

function sweepResolve(params, ctx) {
  const b = createHBase('bokeh-sweep', params, ctx, {allowed: ['count'], variants: SWEEP_VARIANTS});
  const {check, canvas, colors} = b;
  const p = b.params;
  const n = p.count === undefined ? 18 : check.int(p.count, 'params.count', 6, 40);
  const CW = canvas.width, CH = canvas.height, short = Math.min(CW, CH), radial = b.variant === 'pulse';
  // One crossing about every four seconds, a whole number of them in the scene, so the scene loops.
  const crossings = Math.max(1, Math.round(b.duration / 4)), period = b.duration / crossings;
  const heading = radial ? 0 : SWEEP_HEADING[b.variant] * Math.PI / 180, dx = Math.cos(heading), dy = Math.sin(heading);
  const broad = short * 0.55, reach = Math.hypot(CW, CH) / 2;
  // The sweep's travel: across the canvas and its own width (so it starts and ends out of frame), or out from the centre past the corners.
  const span = radial ? reach * 1.5 : Math.abs(CW * dx) + Math.abs(CH * dy) + 2 * broad;
  const h = (i, k) => hashUnit(`${b.id}:disc${i}:${k}`);
  const tones = [colors.primary, colors.accent];
  const discs = Array.from({length: n}, (_, i) => {
    // Golden-ratio columns keep the discs spread across the frame; rows and sizes are hashed.
    const x = ((i * 0.6180339887 + h(i, 0) * 0.2) % 1) * CW, y = h(i, 1) * CH, size = short * (0.07 + 0.22 * h(i, 2) ** 2);
    const along = radial ? Math.hypot(x - CW / 2, y - CH / 2) / span : ((x - CW / 2) * dx + (y - CH / 2) * dy + span / 2) / span;
    // Large discs are the faintest: far out of focus.
    const rest = r2(0.34 - 0.2 * (size / short - 0.07) / 0.22);
    return {x: r2(x), y: r2(y), size: r2(size), tone: i % 5 === 4 ? colors.paper : tones[i % 2], rest, peak: r2(Math.min(0.9, rest * 2.6)), along: Math.min(1, Math.max(0, along)), drift: [r2((h(i, 3) - 0.5) * short * 0.04), r2((h(i, 4) - 0.5) * short * 0.04)]};
  }).sort((a, c) => c.size - a.size);
  b.events.push({id: `${b.id}-build`, name: 'build', time: b.motion.enterEnd, role: 'emphasis'});
  const content = {variant: b.variant, W: CW, H: CH, discs, crossings, period: rt(period), span: r2(span), broad: r2(broad), reach: r2(reach), heading: radial ? 0 : SWEEP_HEADING[b.variant], dark: luminance(colors.bg) < 0.3};
  return b.finish(content);
}

function sweepView(model) {
  const {id, theme} = model;
  const c = model.content;
  // Light adds on a dark ground and stains on a light one.
  const blend = {mixBlendMode: c.dark ? 'screen' : 'multiply'};
  const discs = c.discs.map((d, i) => el('div', `${id}-d${i}`, abs(r2(d.x - d.size / 2), r2(d.y - d.size / 2), d.size, d.size, {borderRadius: '50%', opacity: d.rest, ...blend,
    // An out-of-focus point: a flat disc with a brighter rim and a soft edge.
    background: `radial-gradient(circle closest-side, ${hex2(d.tone, 0.6)} 0%, ${hex2(d.tone, 0.6)} 70%, ${hex2(d.tone, 0.95)} 90%, ${hex2(d.tone, 0)} 100%)`})));
  const light = c.dark ? theme.paper : theme.bg, clear = hex2(light, 0);
  const sweep = c.variant === 'pulse'
    ? el('div', `${id}-band`, abs(r2(c.W / 2 - c.span), r2(c.H / 2 - c.span), r2(2 * c.span), r2(2 * c.span), {borderRadius: '50%', ...blend, background: `radial-gradient(circle closest-side, ${clear} 0%, ${clear} 78%, ${hex2(light, 0.16)} 90%, ${clear} 100%)`}))
    : el('div', null, abs(r2(c.W / 2), r2(c.H / 2), 0, 0, {transform: `rotate(${c.heading}deg)`}), [
      el('div', `${id}-band`, abs(r2(-c.broad / 2), r2(-c.reach * 1.2), c.broad, r2(c.reach * 2.4), {...blend, background: `linear-gradient(90deg, ${clear} 0%, ${hex2(light, 0.16)} 50%, ${clear} 100%)`}))]);
  return [bleed(model, [...discs, sweep])];
}

function sweepTimeline(model, ops) {
  const {id, start} = model;
  const c = model.content;
  const radial = c.variant === 'pulse';
  // The pulse's ring of light sits at 0.9 of its box, so the box grows to span / 0.9.
  const from = radial ? {scaleX: 0.001, scaleY: 0.001} : {x: r2(-c.span / 2)}, to = radial ? {scaleX: r2(1 / 0.9), scaleY: r2(1 / 0.9)} : {x: r2(c.span / 2)};
  set(ops, `${id}-band`, start, radial ? {x: 0, y: 0, ...from} : {y: 0, ...from});
  c.discs.forEach((d, i) => set(ops, `${id}-d${i}`, start, {opacity: d.rest, x: 0, y: 0, scaleX: 1, scaleY: 1}));
  for (let k = 0; k < c.crossings; k++) {
    const t0 = rt(start + k * c.period);
    tw(ops, `${id}-band`, t0, c.period, 'none', from, to);
    c.discs.forEach((d, i) => {
      const target = `${id}-d${i}`, hit = t0 + d.along * c.period, half = rt(c.period / 2);
      // Each disc drifts out and home once a crossing, and lifts as the light reaches it.
      tw(ops, target, t0, half, 'sine.inOut', {x: 0, y: 0}, {x: d.drift[0], y: d.drift[1]});
      tw(ops, target, rt(t0 + half), rt(c.period - half), 'sine.inOut', {x: d.drift[0], y: d.drift[1]}, {x: 0, y: 0});
      tw(ops, target, rt(hit - 0.35), 0.45, 'power2.out', {opacity: d.rest, scaleX: 1, scaleY: 1}, {opacity: d.peak, scaleX: 1.14, scaleY: 1.14});
      tw(ops, target, rt(hit + 0.1), 1.3, 'sine.inOut', {opacity: d.peak, scaleX: 1.14, scaleY: 1.14}, {opacity: d.rest, scaleX: 1, scaleY: 1});
    });
  }
}

export const bokehSweep = {
  id: 'bokeh-sweep',
  describe: 'A backdrop: out-of-focus discs of light in the style\'s two colours (a few in its paper tone) hang over the ground while a broad sweep of light crosses the frame about every four seconds and lifts each disc as it passes. It crosses a whole number of times in the scene, so it loops. Put type on a higher track over it; it carries none. Fills the canvas and draws no ground, so it sits over footage.',
  params: {count: 'discs, 6–40 (default 18)', variant: `${VARIANT_PARAM}. diagonal: the sweep crosses corner to corner; rise: it climbs from the bottom; pulse: a ring of light spreads from the centre`},
  events: ['build'], timing: timingRules({rules: ['the sweep crosses once about every four seconds, a whole number of times in the scene; nothing is timed to an event']}), variants: SWEEP_VARIANTS,
  resolve: sweepResolve, view: sweepView, timeline: sweepTimeline
};

export const BACKDROP_MODULES = [pictureHall, bokehSweep];
