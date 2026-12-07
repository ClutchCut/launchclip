// Drawing style "stick": a stick figure. Lines for the body and limbs, a
// round head, and nothing more than a person needs to stay recognisable:
// each line is inked and coloured by what covers it (the shirt along the
// spine and sleeves, trousers down the legs, skin where it shows), skirts are
// a simple flare, and the head wears the character's own hair, face, glasses
// and headwear (the toon shapes, scaled onto the circle). Builds change the
// line weight. Same rig, joints and part ids as the toon styles (toon.mjs),
// so the acting is identical.
//
// Imports only sibling kit/core files.

import {el} from '../catalog-b-view.mjs';
import {mixColor} from '../catalog-b-base.mjs';
import {rigGeometry} from './rig.mjs';
import {asHead, backOfHead, backView, face, faceParts, faceView, gazeJoint, glasses, hairBack, hairFront, joint, toonColors, turnJoint} from './toon.mjs';
import {aidSide, covers, headwear, heldAid, wheelchair} from './toon-wear.mjs';
import {flatPen} from './style-flat.mjs';
import {linePen} from './style-line.mjs';
import {caneLength} from './toon.mjs';
import {asShadow} from './bounds.mjs';
import {cubicPoints, pressureStroke} from './pens.mjs';

const r1 = value => Math.round(value * 10) / 10;
const group = (children, attrs) => el('g', null, null, children, attrs);
const line = (d, stroke, width, extra = {}) => el('path', null, null, [], {d, fill: 'none', stroke, strokeWidth: width, strokeLinecap: 'round', strokeLinejoin: 'round', ...extra});

const WEIGHT = {slim: 9, petite: 9, average: 11, athletic: 12, curvy: 12, broad: 13, stocky: 14, round: 15};
const HEAD_R = 74;
const EDGE = 3.5;
const LONG = new Set(['shirt', 'hoodie', 'blazer', 'sweater', 'turtleneck', 'cardigan', 'jacket', 'coat', 'lab-coat', 'chef-coat', 'kurta']);
// Tops whose sleeves reach the wrist (the per-frame rig colours its arms the same way).
export const STICK_LONG_SLEEVES = LONG;

/** A stick: an ink edge round a coloured core, from (0, from) to (0, to). */
function inkedStick(color, ink, w, from, to) {
  const d = `M0 ${r1(from)}L0 ${r1(to)}`;
  return [line(d, ink, w + EDGE * 2), line(d, color, w)];
}

/** Stick geometry: the rig's lengths (so poses and seats match), a round head. */
export function stickGeometry(params, headR = HEAD_R) {
  const g = rigGeometry(params);
  const w = WEIGHT[params.build] ?? 11;
  return {...g, w, headR, headCy: -headR * 0.96, armX: w * 0.4, armY: -g.torso + 8, legX: w * 0.55, neckY: -g.torso - g.neck * 0.7,
    // Seated: the hips are one point, so the thighs come forward and apart
    // (foreshortened) and the shins drop straight to the floor, hands on the
    // knees, rather than the toon's knees-in (which crosses a stick's shins).
    sitLegs: SIT_LEGS, sitArms: SIT_ARMS,
    // Idle arm sway (acting.mjs): the arms are lines, so they must never hold dead still.
    idleArms: true};
}

const SIT_LEGS = Object.freeze({legL: 24, shinL: -11, legR: 24, shinR: -11});
const SIT_ARMS = Object.freeze({armL: 16, foreL: -12, armR: 16, foreR: -12});

// The round stick figure ("round-stick"): a big paper-white round head on a
// short body (about 3.4 heads tall), a wide rounded coat for a body and ink
// lines for limbs. The rig's lengths, shortened in proportion, so every pose
// and seat still works.
const ROUND = Object.freeze({headR: 108, limb: 11, ink: 10, coatTop: 80, coatBottom: 98, hand: 14, torso: 0.75, leg: 0.78, arm: 0.8});
/** Its geometry: the stick rig shortened, the big head, the arms set at the coat's shoulders. */
export function roundStickGeometry(params) {
  const g = stickGeometry(params, ROUND.headR);
  const k = {slim: 0.9, petite: 0.9, athletic: 1.05, broad: 1.12, stocky: 1.15, curvy: 1.1, round: 1.2}[params.build] ?? 1;
  const thigh = Math.round(g.thigh * ROUND.leg), shin = Math.round(g.shin * ROUND.leg), torso = Math.round(g.torso * ROUND.torso);
  const hipY = -(thigh + shin + g.foot);
  return {...g, thigh, shin, torso, hipY, shoulderY: -torso, neckY: -torso - g.neck * 0.7,
    upperArm: Math.round(g.upperArm * ROUND.arm), foreArm: Math.round(g.foreArm * ROUND.arm), sitDrop: Math.round(thigh * 0.78),
    height: -hipY + torso + g.neck * 0.7 + ROUND.headR * 1.96,
    w: ROUND.limb, ink: ROUND.ink, coatTop: Math.round(ROUND.coatTop * k), coatBottom: Math.round(ROUND.coatBottom * k),
    armX: Math.round(ROUND.coatTop * k * 0.95), armY: -torso + 30, legX: Math.round(ROUND.coatBottom * k * 0.4)};
}
// Faces are paper white: the people are told apart by hair, clothes and accessories.
const PLAIN_SKIN = Object.freeze({skin: '#fbf9f4', skinShade: '#e4ded3', skinLight: '#ffffff'});

/** Paper for the classic stick figure's head and skirts (the line style's paper). */
const PAPER = '#fbf9f4';

/**
 * Draw a stick figure. mono: the classic black-and-white figure: one ink
 * line for every limb and the spine, a white head, no hands or colour, and
 * the hair, face and headwear in line art. options.ink 'pressure': the ink
 * of every stick is a pressure stroke (pens.mjs) instead of an even line.
 */
export function drawStick(params, colors, {id, joints: j, expression = 'neutral', expressions = [expression], static: isStatic = false, props = null, facing = 'right', gaze = false, turns = false, ink: inkMode = null}, {mono = false, round = false} = {}) {
  const g = round ? roundStickGeometry(params) : stickGeometry(params);
  if (round) colors = {...colors, ...PLAIN_SKIN};
  const ctx = stickContext(params, colors, {id, joints: j, expression, static: isStatic, props, facing, mono});
  const {c, P} = ctx;
  const ink = c.outline;
  // Classic: every stick is one ink line; coloured: an ink edge round the colour of what covers it.
  let n = 0;
  const pressed = (width, from, to) => pressureStroke(cubicPoints([0, from], [0, from + (to - from) / 3], [0, from + (to - from) * 2 / 3], [0, to], 6), width, ink, {seed: `${id}:s${n++}`, taper: [0, 0], wobble: 0.16});
  const stick = round ? (_color, _ink, _width, from, to) => (inkMode === 'pressure' ? [pressed(g.w, from, to)] : [line(`M0 ${r1(from)}L0 ${r1(to)}`, ink, g.w)])
    : inkMode === 'pressure'
    ? (mono ? (_color, _ink, width, from, to) => [pressed(Math.max(7, width * 0.72), from, to)] : (color, _ink, w, from, to) => [pressed(w + EDGE * 2, from, to), line(`M0 ${r1(from)}L0 ${r1(to)}`, color, w)])
    : mono ? (_color, _ink, width, from, to) => [line(`M0 ${r1(from)}L0 ${r1(to)}`, ink, Math.max(7, width * 0.72))] : inkedStick;
  const toonG = ctx.g;
  const w = g.w;
  const top = c.top, bottom = c.bottom, skin = c.skin;
  const long = LONG.has(params.outfit.top);
  const bare = ['shorts', 'skirt'].includes(params.outfit.bottom);

  // Arms: shoulder at the top of the spine.
  const arm = side => {
    const s = side === 'l' ? 'L' : 'R';
    const mirror = side === 'r';
    const handY = g.foreArm + g.hand * 0.2;
    const finger = joint(ctx, `finger-${side}`, 0, handY + g.hand * 0.4, {}, [line(`M0 0L0 ${r1(g.hand * 1.2)}`, ink, w * 0.6)]);
    const fingerWrap = isStatic ? (j[`finger${s}`] ? finger : null) : el('g', `${id}-fingerwrap-${side}`, {opacity: j[`finger${s}`]}, [finger]);
    const aid = aidSide(params, facing) === side ? caneLength(toonG) : 0;
    const fore = joint(ctx, `fore-${side}`, 0, g.upperArm, {rotation: j[`fore${s}`]}, [joint(ctx, `foreidle-${side}`, 0, 0, {}, [
      ...stick(long ? top : skin, ink, w, 0, g.foreArm),
      ...(fingerWrap ? [fingerWrap] : []),
      ...(mono ? [] : [el('ellipse', null, null, [], {cx: 0, cy: r1(handY), rx: r1(round ? ROUND.hand : w * 1.15), ry: r1(round ? ROUND.hand : w * 1.2), fill: skin, stroke: ink, strokeWidth: round ? 5 : EDGE})]),
      ...(aid ? [group([group(heldAid(ctx, aid / 0.8, -g.foreArm * 0.5), {transform: 'scale(0.8 0.8)'})], {transform: `translate(0 ${r1(handY)})`})] : []),
      ...(props?.[side] ? [group(props[side], {transform: `translate(0 ${r1(handY)})`})] : [])
    ])]);
    const upper = round ? stick(null, ink, w, 0, g.upperArm) : long || params.outfit.top === 'tank' ? stick(params.outfit.top === 'tank' ? skin : top, ink, w, 0, g.upperArm) : [...stick(skin, ink, w, 0, g.upperArm), ...stick(top, ink, w + 2, 0, g.upperArm * 0.42)];
    return joint(ctx, `arm-${side}`, side === 'l' ? -g.armX : g.armX, g.armY, {rotation: j[`arm${s}`], y: j.shoulderY}, [joint(ctx, `armidle-${side}`, 0, 0, {}, [...upper, fore])], {mirror});
  };

  // Legs: hip at the base of the spine.
  const leg = side => {
    const s = side === 'l' ? 'L' : 'R';
    const shinColor = bare || params.mobility === 'prosthetic-leg' && side === 'l' ? (params.mobility === 'prosthetic-leg' && side === 'l' ? '#aab2bc' : skin) : bottom;
    const foot = line(`M0 ${r1(g.shin)}L${r1(w * 2.2)} ${r1(g.shin + 4)}`, c.shoes === skin ? ink : c.shoes, w + 2);
    const shin = joint(ctx, `shin-${side}`, 0, g.thigh, {rotation: j[`shin${s}`]}, [
      ...stick(shinColor, ink, params.mobility === 'prosthetic-leg' && side === 'l' ? w * 0.6 : w, 0, g.shin),
      group(mono || round ? [line(`M0 ${r1(g.shin)}L${r1(w * 1.8)} ${r1(g.shin + 2)}`, ink, Math.max(7, w * 0.72))] : [line(`M0 ${r1(g.shin)}L${r1(w * 2.2)} ${r1(g.shin + 4)}`, ink, w + 2 + EDGE * 2), foot], {transform: 'scale(-1 1)'})
    ]);
    const thigh = round ? stick(null, ink, w, 0, g.thigh) : params.outfit.bottom === 'shorts' ? [...stick(skin, ink, w, 0, g.thigh), ...stick(bottom, ink, w + 3, 0, g.thigh * 0.55)] : stick(params.outfit.bottom === 'skirt' ? skin : bottom, ink, w, 0, g.thigh);
    return joint(ctx, `leg-${side}`, side === 'l' ? -g.legX : g.legX, g.hipY, {rotation: j[`leg${s}`], scaleY: j.legScale}, [shin, ...thigh], {mirror: side === 'r'});
  };

  // Skirts and dresses: a flare from the waist.
  const flare = [];
  if (['skirt', 'long-skirt'].includes(params.outfit.bottom)) {
    const fill = params.outfit.top === 'dress' ? top : bottom;
    const len = params.outfit.bottom === 'long-skirt' ? (g.thigh + g.shin) * 0.86 : g.thigh * 0.8;
    const y0 = g.hipY - 16, y1 = r1(g.hipY + len), x1 = r1(params.outfit.bottom === 'long-skirt' ? 78 : 62);
    flare.push(el('path', null, null, [], {d: `M-10 ${r1(y0)}L10 ${r1(y0)}L${x1} ${y1}L${-x1} ${y1}Z`, fill: mono ? PAPER : fill, stroke: ink, strokeWidth: mono ? 6 : EDGE, strokeLinejoin: 'round'}));
  }

  const tilt = {rotation: j.head, y: j.headY};
  const {headIdle, backIdle} = stickHead(ctx, expressions, {gaze, turns, mono, geometry: g});
  const spine = round ? [coat(g, top, ink)] : stick(top, ink, w + 6, -g.torso + 2, -6);
  const torsoKids = [
    joint(ctx, 'hb', 0, g.neckY, tilt, [backIdle]),
    ...(round ? [] : [line(`M0 ${r1(-g.torso)}L0 ${r1(g.neckY + 4)}`, ink, w * 0.7)]),
    ...spine,
    joint(ctx, 'head', 0, g.neckY, tilt, [headIdle]),
    arm('l'),
    arm('r')
  ];
  const breath = joint(ctx, 'breath', 0, 0, {}, torsoKids);
  const torso = joint(ctx, 'torso', 0, g.hipY, {rotation: j.lean, scaleY: j.squash}, [breath]);
  const body = joint(ctx, 'body', 0, 0, {y: j.bodyY}, [leg('l'), leg('r'), ...flare, torso]);
  const chair = params.mobility === 'wheelchair' ? wheelchair(ctx) : [];
  const ground = mono && !round ? line('M-90 4L90 4', ink, 4, {opacity: 0.35}) : el('ellipse', null, null, [], {cx: 0, cy: 4, rx: 110, ry: 14, fill: mixColor('#000000', c.skin, 1), opacity: 0.12});
  return group([...asShadow([ground]), ...chair, body]);
}

/** The round stick figure's body: a rounded coat from the shoulders to just below the hips, in the top's colour. */
function coat(g, fill, ink) {
  const t = g.coatTop, b = g.coatBottom, y0 = -g.torso - 24, y1 = 16;
  const d = `M${-t} ${r1(y0 + 24)}C${-t} ${r1(y0 - 4)} ${t} ${r1(y0 - 4)} ${t} ${r1(y0 + 24)}C${r1(t + 6)} ${r1((y0 + y1) / 2)} ${b} ${r1(y1 - 40)} ${b} ${r1(y1 - 14)}Q${b} ${y1} ${r1(b - 16)} ${y1}L${r1(16 - b)} ${y1}Q${-b} ${y1} ${-b} ${r1(y1 - 14)}C${-b} ${r1(y1 - 40)} ${r1(-t - 6)} ${r1((y0 + y1) / 2)} ${-t} ${r1(y0 + 24)}Z`;
  return el('path', null, null, [], {d, fill, stroke: ink, strokeWidth: g.ink, strokeLinejoin: 'round'});
}

/**
 * The stick figure's drawing context: toon colours (with stubble in the
 * hair's colour), the pen (line art for the classic figure) and the toon
 * rig's geometry. Shared by drawStick and the per-frame rig's drawing.
 */
export function stickContext(params, colors, {id, joints: j, expression = 'neutral', static: isStatic = true, props = null, facing = 'right', mono = false}) {
  // Facial hair reads in the hair's colour on a small round head.
  const c = {...toonColors(colors), stubble: mixColor(colors.hair, colors.skinShade ?? colors.skin, 0.72)};
  const P = mono ? linePen(c, {id}) : flatPen(c);
  return {id, g: rigGeometry(params), c, p: params, j, expression, static: isStatic, props, P, facing};
}

/** The round head (headIdle) and the hair behind it (backIdle), with the toon face, hair and headwear scaled onto the circle. */
export function stickHead(ctx, expressions, {gaze = false, turns = false, mono = false, geometry = null} = {}) {
  const {p: params, j, c} = ctx;
  const g = geometry ?? stickGeometry(params);
  const R = g.headR;
  // Toon head parts scaled from the toon egg onto the circle.
  const t = ctx.g.head;
  const sx = r1((R / t.rx) * 100) / 100, sy = r1((R / t.ry) * 100) / 100;
  const onHead = kids => group(kids, {transform: `translate(0 ${r1(g.headCy)}) scale(${sx} ${sy}) translate(0 ${r1(-t.cy)})`});
  const faceNodes = [...new Set([ctx.expression, ...expressions])].map(name => face(ctx, name)).filter(Boolean);
  const {jaw, features} = faceParts(ctx, gaze, () => [...faceNodes, ...glasses(ctx)]);
  // The circle turns as the toon head would: the gaze is measured on the toon egg.
  const headKids = turnJoint(ctx, j, gaze, [
    asHead(el('ellipse', null, null, [], {cx: 0, cy: r1(g.headCy), rx: R, ry: R, fill: mono ? PAPER : c.skin, stroke: c.outline, strokeWidth: g.ink ?? 6})),
    onHead([...faceView(ctx, turns, [...jaw, ...gazeJoint(ctx, j, gaze, features)]), ...(covers(params) ? [] : hairFront(ctx)), ...backView(ctx, turns, () => backOfHead(ctx)), ...hairPeek(ctx), ...headwear(ctx)])
  ], sx);
  const headIdle = joint(ctx, 'headidle', 0, 0, {}, headKids);
  const backIdle = joint(ctx, 'hbidle', 0, 0, {}, params.headwear === 'turban' ? [] : [onHead(stickHairBack(ctx))]);
  return {headIdle, backIdle};
}

// Headwear that leaves the hair showing on its own (a band or a skullcap).
const OPEN_HEADWEAR = new Set(['headband', 'headphones', 'kippah']);
// Hair that has nothing to show under a hat.
const NO_PEEK = new Set(['bald', 'headscarf']);

/**
 * Hair showing under headwear: locks at the temples, in front of the ears and
 * below the brim, so a cap never hides the hair's colour (on a small round
 * head the colour is what tells two people apart). Head frame (toon egg).
 */
export function hairPeek(ctx) {
  const {g, p, P} = ctx;
  if (!p.headwear || OPEN_HEADWEAR.has(p.headwear) || NO_PEEK.has(p.hair.style) || p.headwear === 'turban') return [];
  const {rx, cy} = g.head;
  const long = ['long', 'wavy', 'shoulder', 'bob', 'braids', 'locs', 'pigtails', 'ponytail'].includes(p.hair.style);
  const drop = long ? 64 : 26;
  return [-1, 1].map(sx => P.shape(`M${r1(sx * (rx - 30))} ${cy - 40}C${r1(sx * (rx + 4))} ${cy - 46} ${r1(sx * (rx + 16))} ${cy - 20} ${r1(sx * (rx + 12))} ${cy + drop}C${r1(sx * (rx + 2))} ${cy + drop - 14} ${r1(sx * (rx - 8))} ${cy - 4} ${r1(sx * (rx - 22))} ${cy - 22}Z`, 'hair'));
}

/**
 * Hair behind the head. Braids and locs hang from the temples down past the
 * shoulders on each side, framing the face, rather than as one block behind
 * the whole head (which reads as hair over the face on a stick figure).
 */
export function stickHairBack(ctx) {
  const {g, p, P} = ctx;
  if (!['braids', 'locs'].includes(p.hair.style)) return hairBack(ctx);
  const {rx, ry, cy} = g.head;
  const top = cy - ry;
  const locs = p.hair.style === 'locs';
  const fat = locs ? 20 : 15, len = locs ? 150 : 190, per = locs ? 3 : 4;
  const strands = [];
  for (const sx of [-1, 1]) for (let i = 0; i < per; i++) {
    const x = sx * (rx * 0.6 + (i * (rx * 0.4 + 12)) / (per - 1));
    strands.push(...P.strand(`M${r1(x)} ${cy - 30}L${r1(x + sx * (10 + i * 6))} ${cy + len - i * 12}`, 'hair', fat));
  }
  return [P.shape(`M${-rx - 14} ${cy}C${-rx - 20} ${top - 34} ${rx + 20} ${top - 34} ${rx + 14} ${cy}Z`, 'hair'), ...strands];
}

export function stickHeight(params, g = stickGeometry(params)) {
  const hat = {'chef-hat': 110, 'grad-cap': 24, 'beanie': 26, 'bike-helmet': 24, 'hard-hat': 20, 'turban': 30}[params.headwear] ?? 0;
  const hair = {afro: 52, bun: 52, curly: 18, mohawk: 55, spiky: 33, quiff: 39, topknot: 28, 'space-buns': 27}[params.hair.style] ?? 10;
  // Hair and hats are drawn on the toon egg scaled to the head: they grow with it.
  const k = g.headR / HEAD_R;
  return Math.round(-g.hipY + g.torso + g.neck * 0.7 + g.headR * 1.96 + Math.max(hat, hair) * k);
}

export const STYLE_CLASSIC = {draw: (params, colors, options) => drawStick(params, colors, options, {mono: true}), height: stickHeight, geometry: stickGeometry, describe: 'a classic black-and-white stick figure: one ink line per limb, a white head, the character\'s hair and face in line art'};

export const STYLE = {draw: drawStick, height: stickHeight, geometry: stickGeometry, describe: 'a stick figure: coloured lines for body and clothes, a round head with the character\'s own hair and face'};

export const STYLE_ROUND = {draw: (params, colors, options) => drawStick(params, colors, options, {round: true}), height: params => stickHeight(params, roundStickGeometry(params)), geometry: roundStickGeometry, describe: 'a round stick figure: a big paper-white round head with dot eyes, a filled coat for a body and ink-line arms and legs, small round hands'};
