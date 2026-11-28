// Catalogue I 3D picture panels, type: column-word (one big word built from
// tall slabs, each a column of a heavy capital in the style's display face;
// the letters drop in column by column in a scattered order, ghosted until
// each locks solid, and the word drops out). The browser sets the letters, so
// any registered face fits: a letter's cell takes its glyph's width and its
// slabs are cut from it in percentages. Drawn on the CSS 3D rig
// (kit/core/catalog-i-3d-base.mjs) with the helpers in
// kit/core/catalog-i-3d-panels.mjs; registered in kit/core/catalog-i-3d.mjs.

import {timingRules} from './catalog-b-base.mjs';
import {VARIANT_PARAM, createHBase, fitText, inkOn, mixColor, r2, rt, textWidth, toneColor} from './catalog-h-base.mjs';
import {el, set, tw} from './catalog-h-view.mjs';
import {hashUnit} from './fluid-motion.mjs';
import {at3d, camera, cueTime, faceScale, fitScene, rect3d, rigNodes, rigOps, slot, stand} from './catalog-i-3d-base.mjs';
import {BPM_PARAM, LAND, beatsOf, scatter} from './catalog-i-3d-panels.mjs';

const SLAB_VARIANTS = Object.freeze(['drop', 'rise', 'stagger']);
const PRESERVE = {transformStyle: 'preserve-3d'};
const GHOST = 0.3;
const FACES = ['f', 'l', 'r', 't'];
/** Columns a capital is cut into. */
const columns = ch => ('I1!'.includes(ch) ? 1 : 'MW'.includes(ch) ? 4 : 3);

function slabResolve(params, ctx) {
  const b = createHBase('column-word', params, ctx, {allowed: ['word', 'tone', 'bpm', 'at', 'dropAt'], required: ['word'], variants: SLAB_VARIANTS});
  const {check, u} = b;
  const p = b.params;
  const text = check.str(p.word, 'params.word', 8).toUpperCase();
  if (!/^[A-Z0-9&!?]+$/.test(text)) check.fail('params.word', 'must be one word of letters and digits (& ! ? allowed)');
  const tone = toneColor(b, p.tone, 'params.tone', 'primary');
  const W = b.rect.width, H = b.rect.height, letters = [...text], n = letters.length;
  const fit = fitText(check, 'params.word', text, {family: 'display', width: W * 0.9, preferred: Math.min(H * 0.4, u(620)), min: b.min.key});
  // World sizes at type size 1: a slab stands 1.42 high, each letter has 0.05 of air each side, a slab is 0.12 deep.
  const cam = camera({tilt: 84, perspective: r2(2.6 * Math.max(W, H)), orbit: [-9, 9], zoom: [1, 1.05]});
  const wide = size => textWidth(text, size, 'display') + n * size * 0.1;
  const scene = fitScene(cam, W, H, k => ({points: [-1, 1].flatMap(sx => [-1, 1].flatMap(sy => [-0.25, 1.67].map(z => [sx * wide(fit.size * k) / 2, sy * fit.size * k * 0.06, z * fit.size * k])))}), {kMax: 1});
  const size = r2(fit.size * scene.k), slabH = r2(size * 1.42);
  const minText = r2(size * faceScale(cam, [0, 0, slabH / 2]));
  if (minText < b.min.key - 1e-6) check.fail('params.word', `is too long: its capitals would be ${minText} px (at least ${b.min.key}); shorten it`);

  // Timing: a letter starts on each beat (each half beat for a long word), its columns a few frames apart; it locks solid one step later.
  const buildAt = b.timeOf('build', p.at, 'params.at', 0.5);
  // A short scene sets the letters closer, so the word still locks with time to hold.
  const grid = beatsOf(b, p.bpm, buildAt), step = rt(Math.min(n <= 4 ? grid.beat : grid.beat / 2, Math.max(0.12, (b.start + b.lastEvent - buildAt - 0.9) / n))), each = Math.min(0.07, step / 5), fall = 0.3;
  const order = scatter(n, b.id);
  const locked = rt(buildAt + n * step);
  const dropAt = cueTime(b, 'drop', p.dropAt, 'params.dropAt', b.lastEvent - 0.5, locked - b.start);
  if (dropAt < locked + 0.3 - 1e-6) check.fail('params.word', `needs a scene of at least ${r2(b.duration + locked + 0.3 - dropAt)} s to build ${n} letters and hold them; lengthen it or shorten the word`);
  b.events.push({id: `${b.id}-build`, name: 'build', time: buildAt, endTime: locked, role: 'emphasis', cue: 'tick'}, {id: `${b.id}-lock`, name: 'lock', time: locked, endTime: rt(locked + 0.2), role: 'emphasis', cue: 'impact'},
    {id: `${b.id}-drop`, name: 'drop', time: dropAt, endTime: rt(dropAt + 0.6), role: 'emphasis', cue: 'whoosh-soft'});
  let index = 0;
  const cells = letters.map((ch, i) => {
    const k = columns(ch), at = rt(buildAt + order.indexOf(i) * step);
    return {ch, k, lockAt: rt(at + step), slabs: Array.from({length: k}, (_, j) => {
      const h = key => hashUnit(`${b.id}:${i}:${j}:${key}`);
      // stagger: each slab runs a little past the line above and below.
      const over = b.variant === 'stagger' ? [r2(slabH * 0.26 * h('up')), r2(slabH * 0.26 * h('down'))] : [0, 0];
      return {at: rt(at + j * each), over, out: rt(dropAt + 0.3 * h('out')), n: index++};
    })};
  });
  const dark = b.variant === 'rise';
  const plate = dark ? mixColor(b.colors.paper, b.colors.bg, 0.12) : tone;
  const content = {variant: b.variant, cam, W, H, cells, size, slabH, pad: r2(size * 0.05), gap: r2(Math.max(2, size * 0.035)), depth: r2(size * 0.12), fall, travel: r2(slabH * 1.15), from: dark ? 1 : -1,
    colors: {plate, ink: dark ? tone : inkOn(b.colors, tone), side: mixColor(plate, b.colors.bg, 0.55), top: mixColor(plate, b.colors.paper, 0.72)}, buildAt, locked, dropAt};
  return b.finish(content, {minTextPx: minText});
}

function slabView(model) {
  const {id, fonts} = model;
  const c = model.content;
  const type = {fontFamily: fonts.display, fontSize: c.size, lineHeight: `${c.slabH}px`, whiteSpace: 'pre'};
  const box = extra => ({position: 'absolute', boxSizing: 'border-box', opacity: 0, ...extra});
  const cells = c.cells.map((cell, i) => {
    const slabs = cell.slabs.map((s, j) => {
      const key = `${i}-${j}`, [up, down] = s.over, tall = r2(c.slabH + up + down);
      return el('div', `${id}-c${key}`, {position: 'absolute', top: -up, height: tall, left: `calc(${j} * 100% / ${cell.k} + ${r2(c.gap / 2)}px)`, width: `calc(100% / ${cell.k} - ${c.gap}px)`, ...PRESERVE}, [
        // The sides and the top run back from the face's edges.
        el('div', `${id}-l${key}`, box({left: 0, top: 0, width: c.depth, height: '100%', background: c.colors.side, transformOrigin: '0% 50%', transform: 'rotateY(90deg)'})),
        el('div', `${id}-r${key}`, box({left: '100%', top: 0, width: c.depth, height: '100%', background: c.colors.side, transformOrigin: '0% 50%', transform: 'rotateY(90deg)'})),
        el('div', `${id}-t${key}`, box({left: 0, top: 0, width: '100%', height: c.depth, background: c.colors.top, transformOrigin: '50% 0%', transform: 'rotateX(-90deg)'})),
        // The face shows its column of the letter: the whole glyph, set across the cell, cut by the slab's edges.
        el('div', `${id}-f${key}`, box({left: 0, top: 0, width: '100%', height: '100%', overflow: 'hidden', background: c.colors.plate}), [
          el('div', null, {position: 'absolute', top: up, height: c.slabH, left: `calc(${-j} * (100% + ${c.gap}px) - ${r2(c.gap / 2)}px)`, width: `calc(${cell.k} * (100% + ${c.gap}px))`, textAlign: 'center', color: c.colors.ink, ...type}, [cell.ch])])
      ]);
    });
    // An unseen copy of the glyph gives the cell its width in whatever face is loaded.
    return el('div', null, {position: 'relative', flex: 'none', height: c.slabH, ...PRESERVE}, [el('span', null, {display: 'block', visibility: 'hidden', padding: `0 ${c.pad}px`, ...type}, [cell.ch]), ...slabs]);
  });
  const row = el('div', null, {position: 'absolute', left: 0, top: -c.slabH, height: c.slabH, display: 'flex', transform: 'translateX(-50%)', ...PRESERVE}, cells);
  return [rigNodes(id, c.cam, c.W, c.H, [slot(null, 0, 0, [stand([row])])])];
}

function slabTimeline(model, ops) {
  const {id, start, motion} = model;
  const c = model.content;
  rigOps(ops, id, c.cam, start, motion.enterStart, motion.end);
  c.cells.forEach((cell, i) => cell.slabs.forEach((s, j) => {
    const key = `${i}-${j}`, away = r2(c.from * c.travel);
    set(ops, `${id}-c${key}`, start, {x: 0, y: away});
    tw(ops, `${id}-c${key}`, s.at, c.fall, LAND, {y: away}, {y: 0});
    tw(ops, `${id}-c${key}`, s.out, 0.35, 'power2.in', {y: 0}, {y: r2(c.slabH * 1.8)});
    for (const face of FACES) {
      // Unseen, then a ghost as it drops, solid when its letter locks, gone once it has fallen out.
      set(ops, `${id}-${face}${key}`, start, {opacity: 0});
      set(ops, `${id}-${face}${key}`, s.at, {opacity: GHOST});
      set(ops, `${id}-${face}${key}`, cell.lockAt, {opacity: 1});
      tw(ops, `${id}-${face}${key}`, rt(s.out + 0.2), 0.15, 'none', {opacity: 1}, {opacity: 0});
    }
  }));
}

export const columnWord = {
  id: 'column-word',
  describe: 'One big word built from tall slabs, each a column of a heavy capital in the style\'s display face, standing in 3D under a slow orbit: the letters drop in column by column in a scattered order, ghosted until each locks solid, hold, then drop out. For the one word a chapter turns on (a name, a verdict, a number). Draws no ground, so it sits over footage.',
  params: {word: 'one word ≤ 8, letters and digits (& ! ? allowed), set in capitals', tone: 'slab tone: primary | accent | paper | #rrggbb (default primary)', bpm: BPM_PARAM, at: `the first letter drops: ${at3d}`, dropAt: `the word drops out (event drop; default: just before the exit): ${at3d}`,
    variant: `${VARIANT_PARAM}. drop: slabs in the tone fall from above, the letters cut out of them; rise: dark slabs rise from below, the letters in the tone; stagger: tone slabs of uneven heights`, rect: rect3d},
  events: ['build', 'lock', 'drop'], timing: timingRules({rules: ['a letter starts on every beat (every half beat for five letters or more; closer in a short scene) from at, and locks solid one step later', 'the word drops out at dropAt, at least 0.3 s after the last letter locks']}), variants: SLAB_VARIANTS,
  resolve: slabResolve, view: slabView, timeline: slabTimeline
};

export const SLAB_MODULES = [columnWord];
