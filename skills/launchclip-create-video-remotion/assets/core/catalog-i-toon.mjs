// Catalogue I, real 3D: toon-world. Drawn cast members standing in a lit,
// outlined 3D town built in code (LEARNED_STYLES_RFC §10.4), drawn by the
// frame-pure painter in kit/core/world3d-toon.mjs through paintWorld
// (world3d.mjs), so both renderers call it exactly as they call the hardware
// world. resolve() lays out the town, flattens each cast member into a
// front-left and a front-right card (toon-card.mjs), and solves every camera
// key: where it stands, what it focuses on and which view each card shows.
// Registered in kit/core/catalog-h.mjs and listed in WEBGL_MODULES
// (kit/remotion/webgl.ts).

import {driftShare} from './grammar.mjs';
import {timingRules} from './catalog-b-base.mjs';
import {createHBase, r2, rt} from './catalog-h-base.mjs';
import {abs, el} from './catalog-h-view.mjs';
import {castMember, resolveStoryCast} from './characters/cues.mjs';
import {sceneJoints} from './characters/acting.mjs';
import {drawCharacter, styleGeometry, styleHeight} from './characters/styles.mjs';
import {drawingBounds} from './characters/bounds.mjs';
import {toonCardOps} from './toon-card.mjs';

// Rig units to world units: an adult in the flat style stands about 1.6 tall.
const RIG = 0.0017;
const CARD = 1024;
// What a shot frames: [visible height in the subject's heights, target height share, camera lift].
const SHOTS = Object.freeze({close: [1.2, 0.62, 0.05], mid: [2, 0.62, 0.2], wide: [4.5, 0.5, 1.5]});
const WALLS = ['#f3e2c0', '#f5c7a3', '#cfe2d0', '#f1d184', '#dcc8e6', '#bfd8ec', '#f2b8b0'];
const ROOFS = ['#c9573f', '#56739e', '#7b5a8e', '#e08a45', '#4f8a6a'];
const LEAVES = ['#5fae5a', '#79c16a', '#4f9b62'];
const SUN = {color: '#fff0d4', elevation: 40};

const hash = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const pick = (list, a, b) => list[Math.floor(hash(a, b) * list.length)];
const rad = deg => deg * Math.PI / 180;

/** The town: rows of houses facing the street, trees, bushes, lamps and clouds, the same every time. */
export function townOf(door) {
  const houses = [], trees = [], bushes = [], lamps = [], clouds = [];
  const row = (z, facing, tall, seed) => {
    for (let x = -30, i = 0; x < 30; i++) {
      const w = 3.2 + 1.4 * hash(i, seed), gap = 0.6 + 1.2 * hash(i, seed + 1);
      const h = tall ? 5 + 3 * hash(i, seed + 2) : 2.6 + 1.6 * hash(i, seed + 2);
      houses.push({x: r2(x + w / 2), z, w: r2(w), d: tall ? 5 : 3.6, h: r2(h), facing, roof: tall ? 'flat' : hash(i, seed + 3) < 0.7 ? 'gable' : 'hip',
        wall: pick(WALLS, i, seed + 4), top: pick(ROOFS, i, seed + 5), door: hash(i, seed + 6) < 0.35 ? door : '#7a4f3a', floors: h > 3.6 ? Math.floor(h / 1.6) : 1});
      x += w + gap;
    }
  };
  row(-7.5, 0, false, 1);
  row(-15.5, 0, true, 7);
  row(12, 180, false, 13);
  for (let i = 0; i < 12; i++) trees.push({x: r2(-27 + i * 5 + 1.6 * hash(i, 21)), z: r2(-4.6 - 0.6 * hash(i, 22)), h: r2(2.4 + 1.2 * hash(i, 23)), leaf: pick(LEAVES, i, 24)});
  for (let i = 0; i < 10; i++) trees.push({x: r2(-25 + i * 5.5 + 1.4 * hash(i, 25)), z: r2(8.2 + 0.5 * hash(i, 26)), h: r2(2.4 + 1.2 * hash(i, 27)), leaf: pick(LEAVES, i, 28)});
  for (let i = 0; i < 18; i++) bushes.push({x: r2(-28 + i * 3.3 + hash(i, 31)), z: r2(-5.4 + 0.3 * hash(i, 32)), r: r2(0.35 + 0.25 * hash(i, 33)), leaf: pick(LEAVES, i, 34)});
  for (let i = 0; i < 8; i++) lamps.push({x: -26 + i * 7.4, z: -3.2});
  for (let i = 0; i < 7; i++) clouds.push({x: r2(-60 + i * 20 + 8 * hash(i, 41)), y: r2(16 + 9 * hash(i, 42)), z: r2(-55 - 15 * hash(i, 43)), s: r2(3 + 3 * hash(i, 44))});
  return {houses, trees, bushes, lamps, clouds};
}

/** A cast member as two cards (facing left and right), sized in world units. */
function cardOf(b, member, raw, i, count) {
  const {check} = b, path = `params.cast[${i}]`;
  const geometry = styleGeometry(member.style, member.params);
  const views = {}, bounds = [];
  for (const facing of ['left', 'right']) {
    const joints = sceneJoints('stand', {facing, geometry, params: member.params});
    const drawing = drawCharacter(member.style, member.params, member.colors, {id: `${b.id}-${member.id}-${facing}`, joints, expression: raw.expression === undefined ? 'happy' : check.str(raw.expression, `${path}.expression`, 24), facing, static: true});
    views[facing] = toonCardOps(drawing);
    bounds.push(drawingBounds(drawing));
  }
  const top = Math.min(...bounds.map(x => x.top)), half = Math.max(...bounds.flatMap(x => [-x.left, x.right])), bottom = Math.max(0, ...bounds.map(x => x.bottom));
  const scale = (CARD * 0.96) / (bottom - top), wide = Math.min(CARD, Math.ceil((2 * half * scale + 24) / 8) * 8);
  const height = styleHeight(member.style, member.params) * RIG;
  const x = raw.x === undefined ? r2((i - (count - 1) / 2) * 1.5) : check.num(raw.x, `${path}.x`, -12, 12);
  const z = raw.z === undefined ? 0 : check.num(raw.z, `${path}.z`, -3, 6);
  return {id: member.id, x, z, height: r2(height), px: [wide, CARD], scale: r2(scale * 1000) / 1000, feet: r2(bottom * scale + CARD * 0.02),
    world: r2(RIG / scale * 100000) / 100000, faceRaw: raw.face, views};
}

/** The yaw (degrees, 0 = toward +z) each card faces: toward another member, a number, or the camera's side. */
function facingOf(b, card, i, cards) {
  const raw = card.faceRaw, path = `params.cast[${i}].face`;
  if (typeof raw === 'number') return b.check.num(raw, path, -180, 180);
  const other = raw === undefined ? cards[(i + 1) % cards.length] : cards.find(c => c.id === raw);
  if (!other) b.check.fail(path, `names no cast member here (${cards.map(c => c.id).join(', ')}) and is not a yaw in degrees`);
  if (other === card) return 0;
  return r2(Math.atan2(other.x - card.x, other.z - card.z) * 180 / Math.PI);
}

function lens(canvas) {
  const v = canvas.height > canvas.width ? 52 : 34;
  return {fov: v, tan: Math.tan(rad(v / 2)), aspect: canvas.width / canvas.height};
}

/** A camera key: target, yaw round it, distance and lift, and the view each card shows from there. */
function keyOf(b, raw, i, cards, keys) {
  const {check} = b, path = `params.camera[${i}]`, l = lens(b.canvas);
  check.obj(raw, path, ['at', 'on', 'distance', 'angle', 'travel'], ['at']);
  const on = raw.on === undefined ? 'both' : check.str(raw.on, `${path}.on`, 24);
  const subject = cards.find(c => c.id === on);
  if (!subject && on !== 'both') check.fail(`${path}.on`, `names no cast member (${cards.map(c => c.id).join(', ')}) and is not "both"`);
  const shot = raw.distance === undefined ? (subject ? 'close' : 'mid') : check.oneOf(raw.distance, `${path}.distance`, Object.keys(SHOTS));
  const [visible, share, lift] = SHOTS[shot];
  const group = subject ? [subject] : cards;
  const xs = group.map(c => c.x), zs = group.map(c => c.z), tall = Math.max(...group.map(c => c.height));
  const target = [r2((Math.min(...xs) + Math.max(...xs)) / 2), r2(tall * share), r2((Math.min(...zs) + Math.max(...zs)) / 2)];
  // One member: from the side it faces, 40° off its line of sight (shot and reverse shot keep the line); several: square on to their line.
  const spread = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  const line = cards.length > 1 ? Math.atan2(cards.at(-1).x - cards[0].x, cards.at(-1).z - cards[0].z) * 180 / Math.PI : 90;
  const base = subject ? subject.yaw - 40 * Math.sign(Math.sin(rad(subject.yaw))) : line - 90;
  const yaw = r2(base + (raw.angle === undefined ? 0 : check.num(raw.angle, `${path}.angle`, -90, 90)));
  const distance = r2(Math.max(visible * tall / (2 * l.tan), (spread + (subject ? 0.6 : 1.2)) / (2 * l.tan * l.aspect)));
  const t = rt(b.start + check.num(raw.at, `${path}.at`, 0, b.duration));
  const gap = keys.length ? t - keys.at(-1).t : Infinity;
  if (gap < 0.4) check.fail(`${path}.at`, `comes ${r2(gap)} s after the shot before; keep shots 0.4 s apart and in order`);
  const travel = raw.travel === undefined ? r2(Math.min(1.1, gap * 0.6)) : check.num(raw.travel, `${path}.travel`, 0, Math.min(4, gap));
  const views = Object.fromEntries(cards.map(c => [c.id, Math.sin(rad(c.yaw - yaw)) >= 0 ? 'right' : 'left']));
  return {t, travel: keys.length ? travel : 0, target, yaw, distance, lift: r2(lift + target[1]), fov: l.fov, views};
}

function toonResolve(params, ctx) {
  const b = createHBase('toon-world', params, ctx, {allowed: ['cast', 'camera'], required: ['cast']});
  const {check} = b, p = b.params;
  let cast;
  try { cast = resolveStoryCast({cast: ctx.cast ?? null, brand: ctx.brand}); } catch (error) { check.fail('story.cast', error.message); }
  const raws = check.arr(p.cast, 'params.cast', 1, 4);
  const cards = raws.map((raw, i) => {
    check.obj(raw, `params.cast[${i}]`, ['id', 'x', 'z', 'face', 'expression'], ['id']);
    let member;
    try { member = castMember(cast, raw.id, `params.cast[${i}].id`); } catch (error) { check.fail(`params.cast[${i}].id`, error.message.replace(/^\S+ /, '')); }
    return cardOf(b, member, raw, i, raws.length);
  });
  for (const [i, card] of cards.entries()) card.yaw = facingOf(b, card, i, cards);
  for (const card of cards) delete card.faceRaw;
  const keys = [];
  const rawKeys = p.camera === undefined ? [{at: 0}] : check.arr(p.camera, 'params.camera', 1, 16);
  rawKeys.forEach((raw, i) => keys.push(keyOf(b, raw, i, cards, keys)));
  if (keys[0].t > b.start) keys.unshift({...keys[0], t: rt(b.start), travel: 0});

  // The sun is fixed for the scene, from the first shot's front left, so faces are lit and shadows fall behind and to the right.
  const a = rad(keys[0].yaw), e = rad(SUN.elevation), side = [Math.cos(a), -Math.sin(a)], back = [Math.sin(a), Math.cos(a)];
  const flat = [-0.6 * side[0] + 0.8 * back[0], -0.6 * side[1] + 0.8 * back[1]], n = Math.hypot(...flat);
  const sun = {dir: [r2(flat[0] / n * Math.cos(e)), r2(Math.sin(e)), r2(flat[1] / n * Math.cos(e))], color: SUN.color};

  b.motion.enterFrom = {opacity: 0, x: 0, y: 0, scale: 1};
  b.motion.exitTo = {opacity: 0, x: 0, y: 0, scale: 1};
  const {width, height} = b.canvas;
  const plan = {kind: 'world', toon: true, width, height, start: b.start, end: b.end, sun, sky: ['#5aa6e6', '#d8ecf4'], ink: '#2b2233',
    // The story world's look keys: a shadow colour, and occlusion false drops the contact pools (the sun's tails stay).
    shadow: /^#[0-9a-fA-F]{6}$/.test(ctx.world?.shadow ?? '') ? ctx.world.shadow : '#25314f', ...(ctx.world?.occlusion === false ? {occlusion: false} : {}),
    ground: {grass: '#93c46c', walk: '#ddd3c2', road: '#8e8a93'}, town: townOf(b.colors.primary), cast: cards, camera: keys};
  const sway = driftShare(ctx?.grammar ?? null);
  if (sway !== 1) plan.drift = sway;
  const model = b.finish({plan, paint: {[`${b.id}-world`]: plan}});
  model.layout.role = 'media';
  model.layout.rect = {x: 0, y: 0, width, height};
  model.layout.allowOcclusion = ['*'];
  model.layout.live = true;
  return model;
}

function toonView(model) {
  const {canvas, rect} = model;
  return [el('canvas', `${model.id}-world`, abs(-rect.x, -rect.y, canvas.width, canvas.height), [], {width: canvas.width, height: canvas.height})];
}

export const toonWorld = {
  id: 'toon-world',
  describe: 'Drawn cast members standing in a lit 3D town built in code: houses with gable and hip roofs, flats behind, trees, bushes, street lamps, a road and a pavement under a blue sky with clouds. A low sun casts soft shadows; the world is shaded in two tones with ink outlines, and the lens blurs by depth, so a close-up sharpens on the face and softens the street. Each character is a flat drawing that stands in the world, turns on its upright axis to face the camera, shows a three-quarter view toward the side it faces (fixed for each shot), takes the colour of the sunlight and has a soft contact shadow with a tail away from the sun. The camera travels between shots slow-fast-slow and creeps in while it holds. For a story between characters in a place; captions on top.',
  params: {
    cast: '[{id, x?: −12–12, z?: −3–6, face?: cast id | yaw in degrees, expression?}] 1–4: who stands in the street (a starter id or a story cast id; drawn in the story cast style), spaced 1.5 apart across the pavement by default; face is who they look at (default: the next one) or a yaw (0 faces the default camera)',
    camera: '[{at: seconds, on?: cast id | both, distance?: close | mid | wide, angle?: −90–90, travel?: seconds}] 1–16, at least 0.4 s apart: shots the camera lands on at their at. on a member: from the side it faces, 40° off its line of sight (default distance close), so shot and reverse shot keep the line; both: square on to the group (default mid); angle swings round the subject; travel is how long the move into the shot takes (default 1.1 s or 60% of the gap). Default: one shot on both'
  },
  events: [],
  timing: timingRules({rules: ['a shot lands at its at; the move into it takes travel seconds, slow-fast-slow', 'between shots the camera creeps in, never fully still', 'a card switches view (left or right) halfway through the move into a shot, with a short crossfade']}),
  variants: ['default'],
  resolve: toonResolve, view: toonView, timeline() {}
};

export const TOON_MODULES = [toonWorld];
