// Catalogue I 3D picture panels: strip-flip (five tall picture strips that
// flip on the beat while a word builds across them), picture-deck (a deck of
// picture cards that fans open in depth, turns a notch a beat and closes) and
// picture-ring (tall panels on a ring that turns one panel a bar). Flat
// panels, lit by their pictures: the user's own images, else plates in tones
// of the style's palette. Nothing paints a ground, so each sits over footage.
// Drawn on the CSS 3D rig in kit/core/catalog-i-3d-base.mjs; registered in
// kit/core/catalog-i-3d.mjs. The helpers here are shared with the backdrops
// (catalog-i-3d-backdrops.mjs) and the slab word (catalog-i-3d-slabs.mjs).

import {timingRules} from './catalog-b-base.mjs';
import {hex2} from './catalog-b-view.mjs';
import {VARIANT_PARAM, createHBase, fitText, mixColor, r2, rt} from './catalog-h-base.mjs';
import {abs, el, set, tw} from './catalog-h-view.mjs';
import {beatGrid, fitBpm, hashUnit} from './fluid-motion.mjs';
import {at3d, camera, cueTime, fitScene, group, rigNodes, rigOps, slot, stand} from './catalog-i-3d-base.mjs';

// ---------------------------------------------------------------------------
// Shared: pictures, beats, landings

export const MAX_IMAGES = 12;
export const IMAGES_PARAM = `assets/… pictures, 1–${MAX_IMAGES}, shown in order and repeated (optional; else each panel is a plate in tones of the style's palette)`;
export const BPM_PARAM = 'beats per minute the motion lands on, 60–200 (default 120)';
/** A hard landing with a small overshoot (about 4% of the travel). */
export const LAND = 'back.out(1.2)';
const PRESERVE = {transformStyle: 'preserve-3d'};
/** A point in the 3D tree (a zero-size box that keeps its children in 3D). */
export const point = (x, y, extra = {}) => abs(r2(x), r2(y), 0, 0, {...PRESERVE, transformOrigin: '0px 0px', ...extra});

/** params.images → validated asset paths ([] when absent). */
export function imagesOf(check, value) {
  if (value === undefined) return [];
  check.arr(value, 'params.images', 1, MAX_IMAGES);
  return value.map((src, i) => check.asset(src, `params.images[${i}]`));
}

/** The beat grid from params.bpm, counted from `origin`; a loop fits whole beats to the scene. */
export function beatsOf(b, value, origin) {
  const bpm = value === undefined ? 120 : b.check.num(value, 'params.bpm', 60, 200);
  return beatGrid(b.model.loop ? fitBpm(bpm, b.duration) : bpm, origin);
}

/** 0…n−1 in a seeded scattered order. */
export function scatter(n, seed) {
  return Array.from({length: n}, (_, i) => i).sort((a, c) => hashUnit(`${seed}:${a}`) - hashUnit(`${seed}:${c}`) || a - c);
}

/**
 * Seven picture stand-ins from the palette, as CSS backgrounds: a two-tone
 * field with one disc of light, placed by the seed, so a wall of plates reads
 * as a set of pictures in the style's colours and never as flat swatches.
 */
export function plates(colors, seed) {
  const {primary, accent, paper, bg} = colors;
  const tones = [primary, accent, mixColor(primary, accent, 0.5), mixColor(primary, paper, 0.55), mixColor(accent, bg, 0.6), mixColor(accent, paper, 0.55), mixColor(primary, bg, 0.6)];
  return tones.map((tone, i) => {
    const h = k => hashUnit(`${seed}:plate${i}:${k}`);
    const low = mixColor(tone, bg, 0.42), high = mixColor(tone, paper, 0.62);
    const x = Math.round(22 + 56 * h(0)), y = Math.round(18 + 50 * h(1)), r = Math.round(16 + 16 * h(2));
    return `radial-gradient(circle at ${x}% ${y}%, ${high} 0%, ${high} ${r}%, ${hex2(high, 0)} ${r + 1.5}%), linear-gradient(${Math.round(150 + 60 * h(3))}deg, ${tone} 0%, ${low} 100%)`;
  });
}

/** Picture `index` in a box: the user's image (cover), else its palette plate. content: {images, plates}. */
export function picture(id, content, index, x, y, w, h, extra = {}) {
  const box = abs(r2(x), r2(y), r2(w), r2(h), {boxSizing: 'border-box', ...extra});
  return content.images.length ? el('img', id, {...box, objectFit: 'cover', display: 'block'}, [], {src: content.images[index % content.images.length], alt: ''})
    : el('div', id, {...box, background: content.plates[index % content.plates.length]});
}

/** A box over the whole canvas, for a scene that bleeds past the module rect. */
export const bleed = (model, kids) => el('div', null, abs(-model.rect.x, -model.rect.y, model.canvas.width, model.canvas.height), kids);

/** A row of letters, each its own element `${id}-l<k>`, set by the browser so any face fits. */
export function letterRow(id, text, x, y, w, size, style) {
  return el('div', null, abs(r2(x), r2(y), r2(w), r2(size * 1.1), {display: 'flex', justifyContent: 'center', alignItems: 'center', fontSize: size, lineHeight: '1', whiteSpace: 'pre', ...style}),
    [...text].map((ch, k) => el('span', `${id}-l${k}`, {display: 'inline-block', opacity: 0}, [ch])));
}

/** Letters land one per `step` from `at`, each dropping a little onto its place. */
export function letterOps(ops, id, text, start, at, step, size) {
  const lift = r2(-size * 0.22);
  [...text].forEach((_, k) => {
    const t = rt(at + k * step);
    set(ops, `${id}-l${k}`, start, {opacity: 0, x: 0, y: lift});
    set(ops, `${id}-l${k}`, t, {opacity: 1});
    tw(ops, `${id}-l${k}`, t, 0.2, LAND, {y: lift}, {y: 0});
  });
}

/** The word's type: the display face in the foreground, with a hard offset edge in the ground colour so it reads over any picture. */
const wordStyle = (model, size) => ({fontFamily: model.fonts.display, color: model.theme.foreground, textShadow: `${r2(size * 0.035)}px ${r2(size * 0.035)}px 0 ${model.theme.bg}`});

// ---------------------------------------------------------------------------
// strip-flip

const FLIP_VARIANTS = Object.freeze(['scatter', 'cascade', 'shutter']);
const STRIPS = 5;
// Staggered heights (of the tallest), lifts (of the height) and depths (px at 1080), fixed so the set is composed.
const STAGGER = [{h: 0.76, lift: 0.04, y: -34}, {h: 1, lift: -0.02, y: 42}, {h: 0.64, lift: 0.07, y: 0}, {h: 0.9, lift: -0.05, y: -52}, {h: 0.72, lift: 0.02, y: 26}];

function flipResolve(params, ctx) {
  const b = createHBase('strip-flip', params, ctx, {allowed: ['word', 'images', 'bpm', 'at', 'wordAt', 'dropAt'], variants: FLIP_VARIANTS});
  const {check, u, canvas} = b;
  const p = b.params;
  const images = imagesOf(check, p.images);
  const text = p.word === undefined ? null : check.str(p.word, 'params.word', 10).toUpperCase();
  const CW = canvas.width, CH = canvas.height, even = b.variant === 'shutter';
  const total = Math.min(CW * 0.92, CH * 1.56), gap = u(22), w = (total - gap * (STRIPS - 1)) / STRIPS, tall = CH * (b.portrait ? 0.8 : 0.84);
  const cam = camera({tilt: 90, perspective: r2(1.6 * Math.max(CW, CH)), orbit: [-4, 4], zoom: [1, 1.04]});
  cam.pivot = {x: r2(CW / 2), y: r2(CH / 2)};

  // Timing: the strips snap open an eighth apart, then flip on every beat.
  const buildAt = b.timeOf('build', p.at, 'params.at', 0.5);
  const grid = beatsOf(b, p.bpm, buildAt), beat = grid.beat;
  const flipDur = rt(Math.min(0.42, beat * 0.8));
  const order = scatter(STRIPS, b.id);
  const first = rt(buildAt + 2 * beat);
  const flips = Array.from({length: STRIPS}, () => []);
  for (let k = 0, t = first; t + flipDur <= b.motion.exitStart + 1e-6; k++, t = rt(first + k * beat)) {
    const turn = b.variant === 'cascade' ? [k % STRIPS] : even ? (k % 2 ? [] : order) : [...new Set([order[k % STRIPS], order[(2 * k + 3) % STRIPS]])];
    for (const i of turn) flips[i].push(t);
  }
  b.events.push({id: `${b.id}-build`, name: 'build', time: buildAt, endTime: rt(buildAt + (STRIPS - 1) * beat / 8 + flipDur), role: 'emphasis', cue: 'whoosh'});
  const count = images.length || 7, stride = count % STRIPS === 0 ? STRIPS + 1 : STRIPS;
  const strips = STAGGER.map((s, i) => ({x: r2((i - 2) * (w + gap)), y: even ? 0 : u(s.y), w: r2(w), h: r2(tall * (even ? 0.9 : s.h)), lift: even ? 0 : r2(tall * s.h * s.lift),
    enterAt: rt(buildAt + order.indexOf(i) * beat / 8), flips: flips[i], pics: Array.from({length: flips[i].length + 1}, (_, j) => (i + j * stride) % count)}));

  let word = null;
  if (text) {
    const fit = fitText(check, 'params.word', text, {family: 'display', width: Math.min(total, b.rect.width) * 0.94, preferred: CH * (b.portrait ? 0.2 : 0.34), min: b.min.key});
    const n = [...text].length, from = buildAt - b.start;
    // A short scene brings the word in sooner and sets its letters closer, so it still builds, holds and drops.
    const at = cueTime(b, 'word', p.wordAt, 'params.wordAt', from + (b.duration >= 5 ? 3 : 1) * beat, from);
    const room = b.start + b.lastEvent - at, step = Math.min(beat / 2, Math.max(0.05, (room - 0.8) / Math.max(1, n - 1)));
    const dropAt = cueTime(b, 'drop', p.dropAt, 'params.dropAt', at - b.start + (n - 1) * step + 3 * beat, at - b.start);
    if (dropAt < at + (n - 1) * step + 0.3 - 1e-6) check.fail('params.word', `needs a scene of at least ${r2(b.duration + at + (n - 1) * step + 0.3 - dropAt)} s to build ${n} letters and hold them; lengthen it or shorten the word`);
    b.events.push({id: `${b.id}-word`, name: 'word', time: at, endTime: rt(at + (n - 1) * step + 0.2), role: 'emphasis', cue: 'tick'}, {id: `${b.id}-drop`, name: 'drop', time: dropAt, endTime: rt(dropAt + 0.5), role: 'emphasis', cue: 'whoosh-soft'});
    word = {text, size: fit.size, y: r2(b.rect.y + b.rect.height / 2 - fit.size * 0.55), at, step: rt(step), dropAt, order: scatter(n, `${b.id}:out`)};
  }
  const content = {variant: b.variant, cam, W: CW, H: CH, images, plates: plates(b.colors, b.id), strips, flipDur, word, buildAt};
  return b.finish(content, {minTextPx: word ? word.size : b.min.key});
}

function flipView(model) {
  const {id} = model;
  const c = model.content;
  const floor = c.strips.map((s, i) => {
    const layers = s.pics.map((pic, j) => picture(`${id}-p${i}-${j}`, c, pic, 0, 0, s.w, s.h, {opacity: j < 2 ? 1 : 0}));
    // Two faces back to back; each shows its top lit layer, and takes the next while it faces away.
    const face = side => el('div', null, abs(r2(-s.w / 2), r2(-s.h / 2 - s.lift), s.w, s.h, {backfaceVisibility: 'hidden', ...(side ? {transform: 'rotateY(180deg)'} : {})}), layers.filter((_, j) => j % 2 === side));
    return el('div', null, point(s.x, s.y), [el('div', `${id}-s${i}`, point(0, 0), [stand([face(0), face(1)])])]);
  });
  const front = c.word ? [letterRow(id, c.word.text, 0, c.word.y, c.W, c.word.size, wordStyle(model, c.word.size))] : [];
  return [bleed(model, [rigNodes(id, c.cam, c.W, c.H, floor, {front})])];
}

function flipTimeline(model, ops) {
  const {id, start, motion} = model;
  const c = model.content;
  rigOps(ops, id, c.cam, start, motion.enterStart, motion.end);
  c.strips.forEach((s, i) => {
    const target = `${id}-s${i}`;
    // Edge on (unseen) until its turn, then it snaps open.
    set(ops, target, start, {rotation: -90});
    tw(ops, target, s.enterAt, c.flipDur, LAND, {rotation: -90}, {rotation: 0});
    s.flips.forEach((t, j) => {
      tw(ops, target, t, c.flipDur, LAND, {rotation: 180 * j}, {rotation: 180 * (j + 1)});
      if (j + 2 < s.pics.length) set(ops, `${id}-p${i}-${j + 2}`, rt(t + c.flipDur), {opacity: 1});
    });
  });
  if (c.word) {
    const w = c.word;
    letterOps(ops, id, w.text, start, w.at, w.step, w.size);
    [...w.text].forEach((_, k) => {
      const out = rt(w.dropAt + w.order.indexOf(k) * 0.04);
      tw(ops, `${id}-l${k}`, out, 0.4, 'power2.in', {y: 0}, {y: r2(w.size * 1.6)});
      tw(ops, `${id}-l${k}`, rt(out + 0.22), 0.18, 'none', {opacity: 1}, {opacity: 0});
    });
  }
}

export const stripFlip = {
  id: 'strip-flip',
  describe: 'Five tall picture strips of staggered heights, standing in depth, flip about their vertical axes on the beat in a scattered order, each turning to a new picture, while one big word builds across them letter by letter and then drops out. A showpiece for an opener, a montage of the user\'s own photos or a chapter turn; without images the strips are plates in the style\'s colours. Draws no ground, so it sits over footage.',
  params: {word: 'string ≤ 10, set in capitals across the strips (optional)', images: IMAGES_PARAM, bpm: BPM_PARAM, at: `the strips open: ${at3d}`, wordAt: `the first letter (event word): ${at3d}`, dropAt: `the word drops out (event drop): ${at3d}`,
    variant: `${VARIANT_PARAM}. scatter: two strips a beat in a scattered order; cascade: one strip a beat, left to right; shutter: five level strips flip together every other beat`},
  events: ['build', 'word', 'drop'], timing: timingRules({rules: ['the strips open within a beat of at and flip on every beat from two beats after it', 'the word builds a letter every half beat from wordAt (default three beats after at; one beat, and closer letters, in a scene under 5 s) and drops three beats after its last letter, or just before the exit']}), variants: FLIP_VARIANTS,
  resolve: flipResolve, view: flipView, timeline: flipTimeline
};

// ---------------------------------------------------------------------------
// picture-deck

const DECK_VARIANTS = Object.freeze(['fan', 'stairs', 'spread']);
// The camera stays on one side of the deck (heading −48° to −18°), so the fan never closes up behind its front card.
const DECK = {w: 440, h: 620, shut: 7, heading: -48, sweep: 30};
const DECK_OPEN = {fan: {y: 150, x: 0, z: 0}, stairs: {y: 120, x: 0, z: 58}, spread: {y: 110, x: 150, z: 0}};

function deckResolve(params, ctx) {
  const b = createHBase('picture-deck', params, ctx, {allowed: ['count', 'images', 'bpm', 'at', 'closeAt'], variants: DECK_VARIANTS});
  const {check} = b;
  const p = b.params;
  const images = imagesOf(check, p.images);
  const n = p.count === undefined ? 6 : check.int(p.count, 'params.count', 3, 9);
  const W = b.rect.width, H = b.rect.height;
  // A portrait frame is narrow for a fan seen from the side, so the cards part less and stand larger.
  const open = {...DECK_OPEN[b.variant], y: DECK_OPEN[b.variant].y * (b.portrait ? 0.7 : 1)};

  // Timing: the slab sits a beat, fans card by card, turns a notch on each beat, then closes.
  const buildAt = b.timeOf('build', p.at, 'params.at', 0.5);
  const grid = beatsOf(b, p.bpm, buildAt), beat = grid.beat;
  const step = Math.min(beat / 4, 0.12), slide = 0.34;
  const openAt = rt(buildAt + beat), opened = rt(openAt + (n - 1) * step + slide);
  const firstTurn = grid.snap(opened), shut = (n - 1) * step / 2 + 0.3;
  const latest = buildAt + Math.floor((b.start + b.lastEvent - shut - buildAt) / beat + 1e-6) * beat;
  const closeAt = p.closeAt === undefined ? rt(latest) : b.timeOf('close', p.closeAt, 'params.closeAt', 0);
  if (closeAt < opened - 1e-6) check.fail(p.closeAt === undefined ? 'duration' : 'params.closeAt', `leaves no room to fan ${n} cards: the scene needs a scene of at least ${r2(b.duration + opened - closeAt)} s; lengthen it or lower params.count`);
  const turns = [];
  for (let t = firstTurn; t + 0.3 <= closeAt + 1e-6; t = rt(t + beat)) turns.push(t);
  const notch = turns.length ? r2(Math.min(8, DECK.sweep / turns.length)) : 0;
  const cam = camera({tilt: 78, perspective: r2(2.4 * Math.max(W, H)), orbit: [DECK.heading, r2(DECK.heading + notch * turns.length)], zoom: [1, 1.05]});
  const place = (k, i, spread) => ({x: (i - (n - 1) / 2) * spread.x * k, y: ((n - 1) / 2 - i) * spread.y * k, z: i * spread.z * k});
  const fit = fitScene(cam, W, H, k => ({points: Array.from({length: n}, (_, i) => place(k, i, open)).flatMap(c => [-1, 1].flatMap(sx => [0, 1].map(top => [c.x + sx * DECK.w * k / 2, c.y, c.z + top * DECK.h * k])))}), {kMax: 3});
  const k = fit.k;
  b.events.push({id: `${b.id}-build`, name: 'build', time: openAt, endTime: opened, role: 'emphasis', cue: 'whoosh'}, {id: `${b.id}-close`, name: 'close', time: closeAt, endTime: rt(closeAt + shut), role: 'emphasis', cue: 'whoosh-soft'});
  const round = c => ({x: r2(c.x), y: r2(c.y), z: r2(c.z)});
  const cards = Array.from({length: n}, (_, i) => ({shut: round(place(k, i, {x: 0, y: DECK.shut, z: 0})), open: round(place(k, i, open)), openAt: rt(openAt + i * step), closeAt: rt(closeAt + (n - 1 - i) * step / 2)}));
  const content = {variant: b.variant, cam, W, H, images, plates: plates(b.colors, b.id), cards, w: r2(DECK.w * k), h: r2(DECK.h * k), turns, notch, slide, buildAt};
  return b.finish(content);
}

function deckView(model) {
  const {id, theme, unit: u} = model;
  const c = model.content;
  // A hairline edge keeps one picture apart from the next where the cards overlap.
  const edge = `${r2(Math.max(1, 2 * u))}px solid ${mixColor(theme.paper, theme.bg, 0.72)}`;
  const floor = c.cards.map((card, i) => slot(`${id}-k${i}`, card.shut.x, card.shut.y, [stand([group(`${id}-g${i}`, [picture(null, c, i, -c.w / 2, -c.h, c.w, c.h, {border: edge})])])]));
  return [rigNodes(id, c.cam, c.W, c.H, floor)];
}

function deckTimeline(model, ops) {
  const {id, start, motion} = model;
  const c = model.content;
  const heading = c.cam.orbit[0];
  // The turn is stepped here, so the rig only holds the heading and pushes in.
  rigOps(ops, id, {...c.cam, orbit: [heading, heading]}, start, motion.enterStart, motion.end);
  c.cards.forEach((card, i) => {
    set(ops, `${id}-k${i}`, start, {x: 0, y: 0});
    set(ops, `${id}-g${i}`, start, {x: 0, y: 0});
    const dx = r2(card.open.x - card.shut.x), dy = r2(card.open.y - card.shut.y);
    tw(ops, `${id}-k${i}`, card.openAt, c.slide, LAND, {x: 0, y: 0}, {x: dx, y: dy});
    tw(ops, `${id}-k${i}`, card.closeAt, 0.3, 'power3.inOut', {x: dx, y: dy}, {x: 0, y: 0});
    if (card.open.z) {
      tw(ops, `${id}-g${i}`, card.openAt, c.slide, LAND, {y: 0}, {y: -card.open.z});
      tw(ops, `${id}-g${i}`, card.closeAt, 0.3, 'power3.inOut', {y: -card.open.z}, {y: 0});
    }
  });
  c.turns.forEach((t, j) => tw(ops, `${id}-turn`, t, 0.3, LAND, {rotation: r2(heading + c.notch * j)}, {rotation: r2(heading + c.notch * (j + 1))}));
}

export const pictureDeck = {
  id: 'picture-deck',
  describe: 'A deck of thin portrait picture cards seen three-quarter on: it sits as one slab, fans open in depth card by card, turns a notch on every beat so each picture catches the eye in turn, then closes back into the slab. For "all of these" (a portfolio, a product range, a set of posts or screenshots the user supplied); without images the cards are plates in the style\'s colours. Draws no ground, so it sits over footage.',
  params: {count: 'cards, 3–9 (default 6)', images: IMAGES_PARAM, bpm: BPM_PARAM, at: `the deck is in place: ${at3d}`, closeAt: `the deck closes (event close; default: the last beat that leaves room): ${at3d}`,
    variant: `${VARIANT_PARAM}. fan: the cards part straight back in depth; stairs: each card back also steps up; spread: the cards part back and across`},
  events: ['build', 'close'], timing: timingRules({rules: ['the deck fans a beat after at, a card every quarter beat (at most 0.12 s apart)', 'it turns on every beat after the fan and closes on the last beat that leaves room before the exit']}), variants: DECK_VARIANTS,
  resolve: deckResolve, view: deckView, timeline: deckTimeline
};

// ---------------------------------------------------------------------------
// picture-ring

const RING_VARIANTS = Object.freeze(['ring', 'crown', 'arc']);
const RING = {ring: {n: 10, tilt: 86, r: 470, w: 250, h: 560}, crown: {n: 10, tilt: 68, r: 470, w: 250, h: 480}, arc: {n: 18, tilt: 88, r: 1000, w: 290, h: 620}};

function ringResolve(params, ctx) {
  const b = createHBase('picture-ring', params, ctx, {allowed: ['word', 'images', 'bpm', 'at'], variants: RING_VARIANTS});
  const {check, u} = b;
  const p = b.params;
  const images = imagesOf(check, p.images);
  const text = p.word === undefined ? null : check.str(p.word, 'params.word', 14).toUpperCase();
  const W = b.rect.width, H = b.rect.height, world = RING[b.variant];
  const fit0 = text ? fitText(check, 'params.word', text, {family: 'display', width: W * 0.92, preferred: b.u(b.portrait ? 170 : 130), min: b.min.key}) : null;
  const band = fit0 ? r2(fit0.size * 1.1 + u(28)) : 0, avail = H - band;
  const cam = camera({tilt: world.tilt, perspective: r2(2.2 * Math.max(W, H)), orbit: [0, 0], zoom: [1, 1.04]});
  // The ring turns under a still camera, so the fit holds every angle of it. The arc fits its front three panels, and a portrait frame the front five, and the rest runs off.
  const reach = Math.hypot(world.r, world.w / 2), front = b.variant === 'arc' ? 1.5 * 360 / world.n : b.portrait ? 2.5 * 360 / world.n : 180;
  const fit = fitScene(cam, W, avail, k => {
    const points = [];
    for (let a = -front; a <= front + 1e-6; a += front / 12) for (const z of [0, world.h * k]) points.push([reach * k * Math.sin(a * Math.PI / 180), reach * k * Math.cos(a * Math.PI / 180), z]);
    return {points};
  }, {kMax: 3, centre: {x: W / 2, y: avail / 2}});
  const k = fit.k;

  // Timing: the ring spins in and lands, then turns one panel at every bar line.
  const buildAt = b.timeOf('build', p.at, 'params.at', 0.5);
  const grid = beatsOf(b, p.bpm, buildAt), bar = rt(grid.beat * 4), turnDur = rt(Math.min(0.5, grid.beat));
  const landed = rt(buildAt + 0.7);
  b.events.push({id: `${b.id}-build`, name: 'build', time: buildAt, endTime: landed, role: 'emphasis', cue: 'whoosh'});
  const turns = [];
  for (let t = rt(buildAt + bar); t + turnDur <= b.motion.exitStart + 1e-6; t = rt(t + bar)) {
    turns.push(t);
    b.events.push({id: `${b.id}-turn-${turns.length - 1}`, name: `turn-${turns.length - 1}`, time: t, endTime: rt(t + turnDur), role: 'emphasis', cue: 'tick'});
  }
  const content = {variant: b.variant, cam, W, H, images, plates: plates(b.colors, b.id), n: world.n, r: r2(world.r * k), w: r2(world.w * k), h: r2(world.h * k), turns, turnDur, buildAt, landed,
    word: fit0 ? {text, size: fit0.size, y: r2(avail + u(20)), at: landed} : null};
  return b.finish(content, {minTextPx: fit0 ? fit0.size : b.min.key});
}

function ringView(model) {
  const {id, theme, unit: u} = model;
  const c = model.content;
  const back = mixColor(theme.paper, theme.bg, 0.1), line = r2(Math.max(2, 3 * u)), pad = r2(12 * u);
  const panels = Array.from({length: c.n}, (_, i) => el('div', null, point(0, 0, {transform: `rotate(${r2(-360 * i / c.n)}deg) translateY(${c.r}px)`}), [stand([
    // The far panels show their backs through the gaps, a shade off the ground.
    el('div', null, abs(r2(-c.w / 2), -c.h, c.w, c.h, {background: back, transform: 'rotateY(180deg)', backfaceVisibility: 'hidden'})),
    picture(null, c, i, -c.w / 2, -c.h, c.w, c.h, {backfaceVisibility: 'hidden'})
  ])]));
  const ring = el('div', `${id}-ring`, point(0, 0), panels);
  // A thin frame stands where the front panel lands.
  const frame = el('div', null, point(0, r2(c.r + 2 * pad)), [stand([el('div', `${id}-frame`, abs(r2(-c.w / 2 - pad), r2(-c.h - pad), r2(c.w + 2 * pad), r2(c.h + 2 * pad), {boxSizing: 'border-box', border: `${line}px solid ${theme.foreground}`, opacity: 0}))])]);
  const front = c.word ? [letterRow(id, c.word.text, 0, c.word.y, c.W, c.word.size, {fontFamily: model.fonts.display, color: theme.foreground})] : [];
  return [rigNodes(id, c.cam, c.W, c.H, [ring, frame], {front})];
}

function ringTimeline(model, ops) {
  const {id, start, motion} = model;
  const c = model.content;
  const stepDeg = 360 / c.n;
  rigOps(ops, id, c.cam, start, motion.enterStart, motion.end);
  set(ops, `${id}-ring`, start, {rotation: r2(-1.5 * stepDeg)});
  tw(ops, `${id}-ring`, c.buildAt, rt(c.landed - c.buildAt), LAND, {rotation: r2(-1.5 * stepDeg)}, {rotation: 0});
  c.turns.forEach((t, j) => tw(ops, `${id}-ring`, t, c.turnDur, LAND, {rotation: r2(stepDeg * j)}, {rotation: r2(stepDeg * (j + 1))}));
  set(ops, `${id}-frame`, start, {opacity: 0});
  set(ops, `${id}-frame`, c.landed, {opacity: 1});
  if (c.word) letterOps(ops, id, c.word.text, start, c.word.at, 0.04, c.word.size);
}

export const pictureRing = {
  id: 'picture-ring',
  describe: 'About ten tall picture panels on a ring: it spins in and lands, then turns one panel at every bar line with a hard landing, the front panel inside a thin frame, with an optional big word under it. Its motion repeats bar to bar, so it holds for as long as the scene runs. For a line-up that comes round one at a time (products, people, places the user supplied); without images the panels are plates in the style\'s colours. Draws no ground, so it sits over footage.',
  params: {word: 'string ≤ 14, set in capitals under the ring (optional)', images: IMAGES_PARAM, bpm: `${BPM_PARAM}; a bar is four beats`, at: `the ring spins in: ${at3d}`,
    variant: `${VARIANT_PARAM}. ring: ten panels at eye level; crown: the ring seen from above; arc: a wide ring of eighteen, only its front in frame`},
  events: ['build', 'turn-<k>'], timing: timingRules({rules: ['the ring lands 0.7 s after at and turns one panel every four beats from a bar after at']}), variants: RING_VARIANTS,
  resolve: ringResolve, view: ringView, timeline: ringTimeline
};

export const PANEL_MODULES = [stripFlip, pictureDeck, pictureRing];
