// Drawn hands for a character seen close (the story presenter,
// kit/core/presenter.mjs): fingers that count, point, open, lie level and
// carry a prop, in place of the toon body's round hand. A toon style draws
// them when drawToon gets options.hands ({l: [shapes], r: [shapes]}); every
// shape is a group `C-hand-<side>-<n>` whose opacity the op list switches.
//
// The frame is the forearm's: the wrist at (0, 0), the fingers along +y. The
// thumb is on the -x side, which is the body's side when the forearm is up
// and the palm faces the camera.
//
// Imports only sibling kit/core files.

import {el} from '../catalog-b-view.mjs';
import {iconPath, isIcon} from '../icons.mjs';
import {HAND_PROPS, INK, drawHandProp} from './props.mjs';

const r1 = value => Math.round(value * 10) / 10;
const group = (children, transform) => el('g', null, null, children, {transform});

// The forearm's angle from hanging (degrees, outward) while its hand carries a prop: the prop stands upright at this angle only.
export const CARRY_ANGLE = 152;

// Fingers shown (index to little, 0 folded, 1 straight), their spread and the thumb (degrees out from the fingers; null: folded over the palm).
const SHAPES = {
  rest: {fingers: [0.72, 0.78, 0.74, 0.62], spread: 2, thumb: 24},
  open: {fingers: [1, 1.06, 1, 0.82], spread: 9, thumb: 52},
  one: {fingers: [1.08, 0, 0, 0], spread: 2, thumb: null},
  two: {fingers: [1.06, 1.1, 0, 0], spread: 11, thumb: null},
  three: {fingers: [1.04, 1.1, 1.02, 0], spread: 10, thumb: null},
  four: {fingers: [1, 1.08, 1.02, 0.84], spread: 8, thumb: null},
  five: {fingers: [1, 1.08, 1.02, 0.84], spread: 12, thumb: 56},
  flat: {fingers: [1.04, 1.1, 1.06, 0.96], spread: 0.5, thumb: 12},
  fist: {fingers: [0, 0, 0, 0], spread: 2, thumb: null}
};
export const HAND_SHAPES = Object.freeze(Object.keys(SHAPES));
/** What a hand can carry: the cast's hand props, or any icon (drawn on a badge). */
export const isCarried = name => Object.hasOwn(HAND_PROPS, name) || isIcon(name);

function fingersOf(ctx, name) {
  const {P, g} = ctx;
  const s = SHAPES[name], h = g.armW * 0.64, w = h * 0.56, palm = h * 1.72;
  const out = [];
  s.fingers.forEach((length, i) => {
    if (!length) return;
    const angle = (1.4 - i) * s.spread;
    out.push(group(P.limb(h * 1.5 * length, w, 'skin', -h * 0.3), `translate(${r1((i - 1.5) * h * 0.52)} ${r1(palm - Math.abs(i - 1.3) * h * 0.1)}) rotate(${r1(angle)})`));
  });
  if (s.thumb !== null) out.push(group(P.limb(h * 1.22, w * 1.12, 'skin'), `translate(${r1(-h * 0.62)} ${r1(h * 0.72)}) rotate(${s.thumb})`));
  out.push(P.shape(`M${r1(-h * 0.6)} ${r1(-h * 0.3)}C${r1(-h * 1.08)} ${r1(h * 0.35)} ${r1(-h * 1.1)} ${r1(palm * 0.8)} ${r1(-h * 0.98)} ${r1(palm)}Q0 ${r1(palm * 1.2)} ${r1(h * 0.98)} ${r1(palm * 0.94)}C${r1(h * 1.06)} ${r1(palm * 0.5)} ${r1(h * 0.86)} ${r1(h * 0.2)} ${r1(h * 0.6)} ${r1(-h * 0.3)}Z`, 'skin'));
  // Folded fingers lie over the palm, then the thumb across them.
  s.fingers.forEach((length, i) => { if (!length) out.push(group(P.limb(h * 0.62, w, 'skin'), `translate(${r1((i - 1.5) * h * 0.52)} ${r1(palm - h * 0.6)})`)); });
  if (s.thumb === null) out.push(group(P.limb(h * 1.25, w * 1.05, 'skin'), `translate(${r1(-h * 0.72)} ${r1(palm * 0.5)}) rotate(-72)`));
  return out;
}

// The hand bent flat under what it carries, in the canvas's upright frame.
function carrying(ctx, name) {
  const {P, g, c} = ctx;
  const h = g.armW * 0.64, w = h * 0.56;
  const prop = HAND_PROPS[name] ?? {w: 150, h: 150};
  const k = 180 / Math.max(prop.w, prop.h);
  const {body, layers} = HAND_PROPS[name] ? drawHandProp(name, {accent: c.accent, primary: c.top}) : {layers: [], body: [
    P.shape('M-75 -45Q-75 -75 -45 -75L45 -75Q75 -75 75 -45L75 45Q75 75 45 75L-45 75Q-75 75 -75 45Z', '#f6f3ee'),
    group([el('path', null, null, [], {d: iconPath(name), fill: 'none', stroke: INK, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round'})], 'translate(-54 -54) scale(4.5)')]};
  // The props' ink outline would vanish on a black ground.
  const drawn = [...layers.flat(), ...body].map(node => (node.attrs?.stroke === INK && HAND_PROPS[name] ? {...node, attrs: {...node.attrs, stroke: '#b9b2a7'}} : node));
  return [group([
    group(drawn, `translate(${r1(-h * 1.5)} ${r1(-h * 0.5 - prop.h * k / 2)}) scale(${k})`),
    group(P.limb(h * 2.9, h * 0.86, 'skin'), 'rotate(90)'),
    group(P.limb(h * 1.2, w, 'skin'), `translate(${r1(-h * 0.5)} ${r1(-h * 0.1)}) rotate(118)`)
  ], `rotate(${-CARRY_ANGLE})`)];
}

/** One hand shape's nodes: a HAND_SHAPES name, or "carry:<prop or icon>". */
export const drawHand = (ctx, shape) => (shape.startsWith('carry:') ? carrying(ctx, shape.slice(6)) : fingersOf(ctx, shape));
