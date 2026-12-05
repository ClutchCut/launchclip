// The presenter: one drawn cast character, chest up along the bottom of the
// frame, over every scene from its first second to its last, whatever the
// scenes do. Declared as a story overlay:
//
//   {"type": "presenter", "character": "bex", "from": 16, "until"?: 60,
//    "cues"?: [{"at": "word:first", "pose": "one", "expression"?, "holds"?, "turn"?}]}
//
// It rises in, moves from gesture to gesture as a person talking does (the
// cast's own acted pose change, the fingers folding on the way), speaks the
// narration and sinks out; a second overlay brings it back. A cue with
// "turn": true spins to its pose instead (three frames, edge on). Without
// cues its gestures come from the words (presenterCues). "speaks": false is a
// listener (its mouth stays closed), "size" (0.4-1) a smaller figure, and
// "light" [{color, dir?, intensity?, at?}] the light on it: each comes over
// it at its time. It is drawn by the cast rig: the same character,
// faces, mouths and idle life as cast-scene; only the gestures are its own.
//
//   presenter-story.mjs             the overlay's checks, anchors → seconds, spoken words kept
//   presenterModels(story)          one model per presenter overlay (resolved story)
//   presenterView / presenterTimeline   the tree and op list both renderers draw
//   presenterBand(format)           the part of the frame it takes
//
// Imports only kit/core siblings.

import {abs, el, set, tw} from './catalog-b-view.mjs';
import {ACTING, actingOps, speechChanges} from './characters/acting.mjs';
import {castMember, resolveStoryCast} from './characters/cues.mjs';
import {CARRY_ANGLE, carryTargets, handTargets, isCarried} from './characters/hands.mjs';
import {isKind} from './characters/kinds.mjs';
import {mulHex} from './characters/pens.mjs';
import {normalizeLight} from './characters/light.mjs';
import {EXPRESSIONS} from './characters/rig.mjs';
import {drawCharacter, styleGeometry} from './characters/styles.mjs';
import {characterView} from './characters/view.mjs';

const r2 = value => Math.round(value * 100) / 100;
const rt = value => Math.round(value * 10000) / 10000;

// top: the band's top edge; head: where the crown sits (shares of the frame's height). rise and sink in seconds; turn in frames; hold: the least and most seconds a gesture from the words stays; travel: seconds from one gesture to the next, with its wind-up and settle; carry: the same with a thing in the hand; slow: for a feeling to come over it; warm: for a light to; nod: rig units.
export const PRESENTER = Object.freeze({top: 0.7, rise: 0.5, sink: 0.4, turn: 3, hold: Object.freeze([2.2, 3.6]), travel: 0.58, carry: 0.45, slow: 0.9, warm: 2.4, nod: 4, yes: 13, z: Object.freeze({hyperframes: 79500, remotion: 48})});

// Gestures: arm and elbow angles ([left arm, left elbow, right arm, right
// elbow], degrees outward; the left arm is the screen's left), the hands'
// shapes (characters/hands.mjs), the body's tilt and the face it wears when its cue names none.
const DOWN = [7, 5];
const up = (arm, total) => [arm, total - arm];
const G = (arms, hands, rest = {}) => Object.freeze({arms, hands, ...rest});
const count = shape => G([...up(30, 172), ...DOWN], [shape, 'rest'], {body: {head: -3, lean: 1}});
const POSES = {
  stand: G([...DOWN, ...DOWN], ['rest', 'rest']),
  'open-hands': G([...up(17, 136), ...up(17, 136)], ['open', 'open'], {body: {head: 3}}),
  point: G([...up(52, 150), ...DOWN], ['one', 'rest'], {body: {head: -5, lean: -2}}),
  one: count('one'), two: count('two'), three: count('three'), four: count('four'), five: count('five'),
  level: G([46, -142, ...DOWN], ['flat', 'rest'], {body: {head: 4}, face: 'neutral'}),
  measure: G([...up(44, 188), ...up(44, 188)], ['flat', 'flat']),
  hold: G([...up(34, CARRY_ANGLE), ...DOWN], ['fist', 'rest'], {body: {head: -4, lean: 1}}),
  think: G([...up(34, 200), ...DOWN], ['one', 'rest'], {body: {head: 7, headY: 4}, face: 'thinking'}),
  amazed: G([...up(64, 172), ...up(64, 172)], ['five', 'five'], {body: {headY: -4, shoulderY: -6}, face: 'surprised'}),
  shrug: G([...up(16, 118), ...up(16, 118)], ['open', 'open'], {body: {head: 9, shoulderY: -14}, face: 'confused'}),
  // Feelings: held postures, each taken slowly.
  tired: G([4, 2, 4, 2], ['rest', 'rest'], {body: {head: 9, headY: 24, shoulderY: 16, squash: 0.95, bodyY: 12}, face: 'sad', slow: true}),
  doubt: G([...up(34, 200), ...DOWN], ['one', 'rest'], {body: {head: -9, lean: -4, headY: 3}, face: 'confused', slow: true}),
  curious: G([...DOWN, ...DOWN], ['rest', 'rest'], {body: {head: 11, lean: 7, squash: 1.04, headY: -4}, face: 'thinking', slow: true}),
  realise: G([34, -140, ...DOWN], ['flat', 'rest'], {body: {headY: -5, shoulderY: -5, squash: 1.02}, face: 'neutral', slow: true}),
  ease: G([...DOWN, ...DOWN], ['rest', 'rest'], {body: {head: 5, shoulderY: 5}, face: 'happy', slow: true}),
  look: G([...DOWN, ...DOWN], ['rest', 'rest'], {body: {head: -5, lean: -4, headY: -3}, gaze: {x: -24, y: -8}, face: 'neutral', slow: true}),
  proud: G([...up(22, 164), ...DOWN], ['fist', 'rest'], {body: {head: -4, headY: -7, shoulderY: -6, squash: 1.03}, face: 'happy'})
};
// ---------------------------------------------------------------------------
// Gestures from the words

// What a phrase says, acted: the first that matches wins.
const ACTED = [
  [/\b(first|one|once)\b/, 'one'], [/\b(second|two|twice|both)\b/, 'two'], [/\b(third|three)\b/, 'three'], [/\b(four|fourth)\b/, 'four'], [/\b(five|fifth)\b/, 'five'],
  [/\b(billions?|millions?|huge|every|everything|wow|never|insane)\b/, 'amazed'],
  [/\b(why|think|wonder|guess|remember|how)\b/, 'think'],
  [/\b(maybe|depends|whatever|unless|wrong)\b/, 'shrug'],
  [/\b(same|level|equal|flat|under|between|layer)\b/, 'level'],
  [/\b(this|that|these|those|here|look|see)\b/, 'point'],
  [/\b(size|inside|small|tiny|fits?)\b/, 'measure']
];

/** Gestures for words [[start, end, text]] → cues: each held 2-4 s, then changed on a word that means one, else let go to rest in a pause. */
export function presenterCues(words, from, until) {
  const cues = [{at: from, pose: 'open-hands'}];
  let amazed = -Infinity, before = null;
  for (const [start, end, text = ''] of words.filter(w => w[0] >= from && w[0] < until)) {
    const last = cues.at(-1), held = start - last.at, [least, most] = PRESENTER.hold;
    const pause = before && (/[.,:;!?]$/.test(before.text) || start - before.end > 0.2);
    before = {end, text};
    if (held < least) continue;
    const acted = ACTED.find(([test, name]) => name !== last.pose && test.test(text.toLowerCase()) && (name !== 'amazed' || start - amazed > 15))?.[1];
    if (!acted && !pause && held < most) continue;
    const pose = acted ?? (last.pose === 'stand' ? 'open-hands' : 'stand');
    if (pose === 'amazed') amazed = start;
    // The hands set off just before the word, so they arrive on it.
    cues.push({at: rt(start - 0.15), pose});
  }
  return cues;
}

// ---------------------------------------------------------------------------
// Drawing

// Seen this close, the rig's narrow body reads as a doll's under its big head: the cartoon styles draw the presenter's shoulders and arms wider.
const ROOMY = Object.freeze(['flat', 'line', 'outlined', 'paper', 'soft-shade']);
const SLOPE = 20;
function bustGeometry(member) {
  const g = styleGeometry(member.style, member.params);
  if (!ROOMY.includes(member.style) || isKind(member.params)) return g;
  const shoulder = Math.max(124, g.shoulder * 1.22), armW = Math.max(52, g.armW * 1.1);
  return {...g, shoulder, armW, waist: Math.max(96, g.waist), hip: Math.max(98, g.hip), hand: Math.round(armW * 0.58), armX: shoulder - armW * 0.42, armY: g.shoulderY + armW * 0.6 + SLOPE, slope: SLOPE};
}

/** The part of the frame a presenter takes. */
export function presenterBand({width, height}, size = 1) {
  const reach = Math.min(width, 0.46 * height) * size, tall = height * (1 - PRESENTER.top) * size;
  return {x: r2((width - reach) / 2), y: r2(height - tall), width: r2(reach), height: r2(tall)};
}

export const presenterOverlays = story => (Array.isArray(story?.overlays) ? story.overlays : []).filter(overlay => overlay?.type === 'presenter');

/** What the layout check measures for each presenter (layout-check.mjs elementsFromStory). */
export const presenterElements = story => presenterOverlays(story).map((overlay, index) => ({id: `presenter${index ? `-${index + 1}` : ''}`, rect: presenterBand(story.format, overlay.size), start: overlay.from, end: overlay.until, motion: {enterEnd: overlay.from + PRESENTER.rise, exitStart: overlay.until - PRESENTER.sink}}));

// An elbow's angle the short way round from where it is; a hand at the face comes and goes across the chest.
function nearest(angle, from = angle) {
  const short = angle + 360 * Math.round((from - angle) / 360), by = short - from;
  return Math.abs(by) > 150 ? short - 360 * Math.sign(by) : short;
}

function presenterModel(story, overlay, index) {
  const {width, height} = story.format;
  const fps = Number(story.resolved?.fps ?? story.format.fps);
  const onFrame = time => rt(Math.round(time * fps) / fps);
  const from = onFrame(overlay.from), until = onFrame(overlay.until);
  const member = castMember(resolveStoryCast({cast: story.cast ?? null, brand: story.brand}), overlay.character, `overlays presenter character`);
  const geometry = bustGeometry(member);
  // The band holds the head and the chest: the crop falls just above the waist.
  const crown = geometry.hipY - geometry.torso - geometry.neck * 0.55 + geometry.head.cy - geometry.head.ry;
  const band = presenterBand(story.format, overlay.size);
  const scale = r2(band.height * 0.92 / (geometry.hipY - geometry.torso * 0.12 - crown) * 100) / 100;
  const floor = r2(band.y + band.height * 0.08 - crown * scale);
  const cues = [...(overlay.cues?.length ? overlay.cues : presenterCues(overlay.spoken ?? [], from, until))].sort((a, b) => a.at - b.at);
  // The gesture it rises with: the first cue's when that comes at once.
  if (!cues.length || cues[0].at > from + PRESENTER.rise) cues.unshift({at: from, pose: 'open-hands'});
  const hands = {l: [], r: []}, states = [];
  cues.forEach((cue, i) => {
    if (cue.expression !== undefined && !EXPRESSIONS.includes(cue.expression)) throw new Error(`presenter cue ${i + 1}: expression must be one of ${EXPRESSIONS.join(', ')}`);
    if (cue.holds !== undefined && !isCarried(cue.holds)) throw new Error(`presenter cue ${i + 1}: holds must be a hand prop (box, cup, coin, sign…) or an icon name`);
    if (cue.holds && !hands.l.includes(cue.holds)) hands.l.push(cue.holds);
    const last = states.at(-1), pose = POSES[cue.pose], carried = cue.holds ? hands.l.indexOf(cue.holds) + 1 : 0;
    let time = last ? Math.max(onFrame(cue.at), onFrame(last.time + Math.max(PRESENTER.travel, last.tween ?? 0) + 2 / fps)) : from;
    // It picks a thing up, or puts it down, below the frame's edge.
    if (last && !cue.turn && carried !== last.carried && last.arms.armL > DOWN[0]) {
      states.push({...last, time, turn: false, nod: false, tween: PRESENTER.carry, ease: 'sine.inOut', arms: {...last.arms, armL: DOWN[0], foreL: nearest(DOWN[1], last.arms.foreL)}});
      time = onFrame(time + PRESENTER.carry + 0.5 / fps);
    }
    const [armL, foreL, armR, foreR] = pose.arms, now = states.at(-1)?.arms;
    states.push({time, pose: 'stand', expression: cue.expression ?? pose.face ?? (i % 2 ? 'neutral' : 'happy'), arms: {armL, foreL: nearest(foreL, now?.foreL), armR, foreR: nearest(foreR, now?.foreR)}, body: pose.body ?? {}, gaze: pose.gaze, nod: cue.nod, carried, shapes: pose.hands, ...(pose.slow || carried ? {tween: pose.slow ? PRESENTER.slow : PRESENTER.carry, ease: 'sine.inOut'} : {}),
      // A turn's pose changes between two frames, so every renderer shows the old one before it and the new one, edge on, after.
      ...(last && cue.turn ? {turn: true, time: rt(time - 0.5 / fps), tween: 0.001, ease: 'none'} : {})});
  });
  while (states.length > 1 && states.at(-1).time > until - PRESENTER.travel) states.pop();
  const id = `lc-presenter${index ? `-${index + 1}` : ''}`;
  const words = (overlay.spoken ?? []).filter(([s, e]) => e > from && s < until);
  const lights = (overlay.light ?? [null]).map(light => {
    const {at = from, ...rest} = light ?? {};
    const key = normalizeLight(light && rest, 'presenter light');
    return {at, key, colors: light?.color ? Object.fromEntries(Object.entries(member.colors).map(([part, hex]) => [part, mulHex(hex, key.color)])) : member.colors};
  });
  const actor = {cid: `${id}-c`, gaze: states.some(state => state.gaze), id: member.id, style: member.style, params: member.params, geometry, facing: 'left', seated: false, holds: null, acting: member.acting ?? 'calm', pace: PRESENTER.travel / ACTING.poseTween, start: from, end: until,
    states, expressions: [...new Set(states.map(state => state.expression))], speech: speechChanges(words.map(word => ({from: word[0], to: word[1], words: [word]})))};
  return {id, module: 'presenter', track: 90, layer: 'front', start: from, duration: rt(until - from), end: until, fps, events: [], layout: {canvas: {width, height}, rect: band}, canvas: {width, height},
    content: {actor, hands, beats: [...nodTimes(words, from, until).map(time => [time, PRESENTER.nod]), ...states.filter(state => state.nod).flatMap(state => [0.6, 1.25].map(after => [rt(state.time + after), PRESENTER.yes]))], x: width / 2, floor, scale, leaves: until < Number(story.resolved?.duration ?? story.format.duration) - 1e-3, drop: r2(height * (1 - PRESENTER.top) * 1.12), lights, enters: from > 0}};
}

/** When the head dips as it speaks: on long words, well apart. */
function nodTimes(words, from, until) {
  const out = [];
  for (const [start, end] of words) if (end - start >= 0.3 && start >= Math.max(from, (out.at(-1) ?? -9) + 1.4) && start + 0.6 <= until) out.push(rt(start));
  return out;
}

/** The presenters of a resolved story, as models both renderers draw. */
export const presenterModels = story => presenterOverlays(story).map((overlay, index) => presenterModel(story, overlay, index));

// One figure per light, the same in every move: each light's fades in over the last.
const litId = (cid, i) => (i ? `${cid}${i}` : cid);

export function presenterView(model) {
  const {id, canvas, content: {actor, hands, x, floor, scale, lights}} = model;
  const figures = lights.map(({key, colors}, i) => {
    const drawing = drawCharacter(actor.style, actor.params, colors, {id: litId(actor.cid, i), gaze: actor.gaze, joints: {...POSE_ZERO}, expression: actor.states[0].expression, expressions: actor.expressions, facing: actor.facing, light: key, hands, geometry: actor.geometry});
    return el('div', `${id}-lit${i}`, abs(0, 0, 0, 0, {opacity: i ? 0 : 1}), [characterView(drawing, {id: `${id}-figure${i}`, x: 0, y: 0, scale})]);
  });
  const layer = (name, left, top, kids) => el('div', `${id}-${name}`, abs(left, top, 0, 0, {transformOrigin: '0px 0px'}), kids);
  return {front: el('div', id, abs(0, 0, canvas.width, canvas.height, {opacity: 0, overflow: 'hidden', pointerEvents: 'none'}), [layer('rise', 0, 0, [layer('spin', x, floor, figures)])]), media: null, overlay: null};
}
// The op list sets every joint on the first frame.
const POSE_ZERO = {armL: 0, foreL: 0, armR: 0, foreR: 0, legL: 0, shinL: 0, legR: 0, shinR: 0, head: 0, lean: 0, headY: 0, shoulderY: 0, squash: 1, bodyY: 0, legScale: 1, fingerL: 0, fingerR: 0};

export function presenterTimeline(model) {
  const {id, start, end, fps, content: {actor, hands, beats, lights, drop, enters, leaves}} = model;
  const ops = [];
  set(ops, id, start, {opacity: 1});
  set(ops, id, end, {opacity: 0});
  if (enters) tw(ops, `${id}-rise`, start, PRESENTER.rise, 'power3.out', {y: drop}, {y: 0});
  if (leaves) tw(ops, `${id}-rise`, rt(end - PRESENTER.sink), PRESENTER.sink, 'power2.in', {y: 0}, {y: drop});
  actingOps(ops, actor);
  // The head dips a little on the words it leans on.
  for (const [t, dip] of beats) for (const part of ['headidle', 'hbidle']) {
    tw(ops, `${actor.cid}-${part}`, t, 0.18, 'sine.inOut', {y: 0}, {y: dip});
    tw(ops, `${actor.cid}-${part}`, rt(t + 0.18), 0.4, 'sine.inOut', {y: dip}, {y: 0});
  }
  const half = (PRESENTER.turn + 1) / 2 / fps;
  actor.states.forEach((state, i) => {
    const last = actor.states[i - 1];
    if (state.carried !== last?.carried) for (let n = 0; n <= hands.l.length; n++) set(ops, `${actor.cid}-hand-l-${n}`, state.time, {opacity: n === state.carried ? 1 : 0});
    hands.l.forEach((_, n) => {
      const to = carryTargets(actor.cid, n + 1, state.arms), was = last && carryTargets(actor.cid, n + 1, last.arms);
      for (const target of Object.keys(to)) last && state.tween ? tw(ops, target, rt(state.time), state.tween, state.ease, was[target], to[target]) : set(ops, target, state.time, to[target]);
    });
    ['l', 'r'].forEach((side, k) => {
      const to = handTargets(actor.cid, side, state.shapes[k]), was = last && handTargets(actor.cid, side, last.shapes[k]);
      for (const target of Object.keys(to)) {
        if (!last || state.turn) set(ops, target, state.time, to[target]);
        // The fingers change while the arm travels.
        else if (state.shapes[k] !== last.shapes[k]) tw(ops, target, rt(state.time + 0.1), 0.24, 'sine.inOut', was[target], to[target]);
      }
    });
    if (!state.turn) return;
    const edge = state.time + 0.5 / fps;
    tw(ops, `${id}-spin`, rt(edge - half), rt(half), 'power1.in', {scaleX: 1}, {scaleX: 0.05});
    tw(ops, `${id}-spin`, rt(edge), rt(half), 'power1.out', {scaleX: 0.05}, {scaleX: 1});
  });
  const moves = ops.filter(op => op.target.startsWith(`${actor.cid}-`));
  lights.forEach(({at}, i) => {
    if (!i) return;
    ops.push(...moves.map(op => ({...op, target: op.target.replace(actor.cid, litId(actor.cid, i))})));
    tw(ops, `${id}-lit${i}`, at, PRESENTER.warm, 'sine.inOut', {opacity: 0}, {opacity: 1});
  });
  return ops;
}
