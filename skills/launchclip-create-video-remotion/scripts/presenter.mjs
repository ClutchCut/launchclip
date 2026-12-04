// The presenter: one drawn cast character, chest up along the bottom of the
// frame, over every scene from its first second to its last, whatever the
// scenes do. Declared as a story overlay:
//
//   {"type": "presenter", "character": "bex", "from": 16, "until"?: 60,
//    "cues"?: [{"at": "word:first", "pose": "one", "expression"?, "holds"?}]}
//
// It rises in, takes a new gesture on every cue by a three-frame turn (the
// figure squashes to an edge, changes pose and opens again), moves its mouth
// with the narration and sinks out. Without cues its gestures come from the
// words (presenterCues). It is drawn by the cast rig: the same character,
// faces, mouths and idle life as cast-scene; only the gestures are its own.
//
//   presenter-story.mjs             the overlay's checks, anchors → seconds, spoken words kept
//   presenterModels(story)          one model per presenter overlay (resolved story)
//   presenterView / presenterTimeline   the tree and op list both renderers draw
//   presenterBand(format)           the part of the frame it takes
//
// Imports only kit/core siblings.

import {abs, el, set, tw} from './catalog-b-view.mjs';
import {actingOps, speechChanges} from './characters/acting.mjs';
import {castMember, resolveStoryCast} from './characters/cues.mjs';
import {CARRY_ANGLE, isCarried} from './characters/hands.mjs';
import {isKind} from './characters/kinds.mjs';
import {normalizeLight} from './characters/light.mjs';
import {EXPRESSIONS} from './characters/rig.mjs';
import {drawCharacter, styleGeometry} from './characters/styles.mjs';
import {characterView} from './characters/view.mjs';

const r2 = value => Math.round(value * 100) / 100;
const rt = value => Math.round(value * 10000) / 10000;

// top: the band's top edge; head: where the crown sits (shares of the frame's height). rise and sink in seconds; turn in frames.
export const PRESENTER = Object.freeze({top: 0.7, rise: 0.36, sink: 0.26, turn: 3, bob: 0.42, minGesture: 0.9, maxGesture: 1.9, z: Object.freeze({hyperframes: 79500, remotion: 48})});

// Gestures: arm and elbow angles ([left arm, left elbow, right arm, right
// elbow], degrees outward; the left arm is the screen's left), the hands'
// shapes (characters/hands.mjs), the body's tilt, how far the figure steps
// aside (share of the frame's width) so a one-armed gesture stays centred,
// and the face it wears when its cue names none.
const DOWN = [7, 5];
const up = (arm, total) => [arm, total - arm];
const G = (arms, hands, rest = {}) => Object.freeze({arms, hands, ...rest});
const count = shape => G([...up(30, 172), ...DOWN], [shape, 'rest'], {dx: 0.05, body: {head: -3, lean: 1}});
const POSES = {
  stand: G([...DOWN, ...DOWN], ['rest', 'rest']),
  'open-hands': G([...up(26, 104), ...up(26, 104)], ['open', 'open'], {body: {head: 3}}),
  point: G([...up(52, 150), ...DOWN], ['one', 'rest'], {dx: 0.07, body: {head: -5, lean: -2}}),
  one: count('one'), two: count('two'), three: count('three'), four: count('four'), five: count('five'),
  level: G([46, -142, ...DOWN], ['flat', 'rest'], {body: {head: 4}, face: 'neutral'}),
  measure: G([...up(44, 188), ...up(44, 188)], ['flat', 'flat']),
  hold: G([...up(34, CARRY_ANGLE), ...DOWN], ['fist', 'rest'], {dx: 0.07, body: {head: -4, lean: 1}}),
  think: G([...up(34, 200), ...DOWN], ['one', 'rest'], {body: {head: 7, headY: 4}, dx: 0.02, face: 'thinking'}),
  amazed: G([...up(64, 172), ...up(64, 172)], ['five', 'five'], {body: {headY: -4, shoulderY: -6}, face: 'surprised'}),
  shrug: G([...up(16, 118), ...up(16, 118)], ['open', 'open'], {body: {head: 9, shoulderY: -14}, face: 'confused'})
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
const ROUND = ['open-hands', 'point', 'measure', 'level', 'five'];

/** A gesture per spoken phrase: words [[start, end, text]] → cues. Never the same gesture twice running. */
export function presenterCues(words, from, until) {
  const phrases = [];
  for (const [start, end, text = ''] of words.filter(w => w[0] >= from && w[0] < until - 0.6)) {
    const last = phrases.at(-1);
    const long = last ? end - last.at : 0;
    if (!last || long > PRESENTER.maxGesture || (long > PRESENTER.minGesture && start - last.at >= PRESENTER.minGesture && (/[.,:;!?]$/.test(last.text) || start - last.end > 0.2))) phrases.push({at: start, end, text});
    else Object.assign(last, {end, text: `${last.text} ${text}`});
  }
  let k = 0, pose = null;
  return phrases.map(phrase => {
    const acted = ACTED.find(([test, name]) => name !== pose && test.test(phrase.text.toLowerCase()))?.[1];
    if (!acted && ROUND[k % ROUND.length] === pose) k++;
    pose = acted ?? ROUND[k++ % ROUND.length];
    return {at: phrase.at, pose};
  });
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
export function presenterBand({width, height}) {
  const reach = Math.min(width, 0.46 * height);
  return {x: r2((width - reach) / 2), y: r2(height * PRESENTER.top), width: r2(reach), height: r2(height * (1 - PRESENTER.top))};
}

export const presenterOverlays = story => (Array.isArray(story?.overlays) ? story.overlays : []).filter(overlay => overlay?.type === 'presenter');

/** What the layout check measures for each presenter (layout-check.mjs elementsFromStory). */
export const presenterElements = story => presenterOverlays(story).map((overlay, index) => ({id: `presenter${index ? `-${index + 1}` : ''}`, rect: presenterBand(story.format), start: overlay.from, end: overlay.until, motion: {enterEnd: overlay.from + PRESENTER.rise, exitStart: overlay.until - PRESENTER.sink}}));

function presenterModel(story, overlay, index) {
  const {width, height} = story.format;
  const fps = Number(story.resolved?.fps ?? story.format.fps);
  const onFrame = time => rt(Math.round(time * fps) / fps);
  const from = onFrame(overlay.from), until = onFrame(overlay.until);
  const member = castMember(resolveStoryCast({cast: story.cast ?? null, brand: story.brand}), overlay.character, `overlays presenter character`);
  const geometry = bustGeometry(member);
  // The band holds the head and the chest: the crop falls just above the waist.
  const crown = geometry.hipY - geometry.torso - geometry.neck * 0.55 + geometry.head.cy - geometry.head.ry;
  const scale = r2(height * (1 - PRESENTER.top) * 0.92 / (geometry.hipY - geometry.torso * 0.12 - crown) * 100) / 100;
  const floor = r2(height * (PRESENTER.top + (1 - PRESENTER.top) * 0.08) - crown * scale);
  const cues = [...(overlay.cues?.length ? overlay.cues : presenterCues(overlay.spoken ?? [], from, until))].sort((a, b) => a.at - b.at).filter(cue => cue.at < until - 0.2);
  // The gesture it rises with: the first cue's when that comes at once.
  if (!cues.length || cues[0].at > from + PRESENTER.rise) cues.unshift({at: from, pose: 'open-hands'});
  const hands = {l: [], r: []};
  const shapeOf = (side, shape) => { if (!hands[side].includes(shape)) hands[side].push(shape); return hands[side].indexOf(shape); };
  const states = cues.map((cue, i) => {
    if (cue.expression !== undefined && !EXPRESSIONS.includes(cue.expression)) throw new Error(`presenter cue ${i + 1}: expression must be one of ${EXPRESSIONS.join(', ')}`);
    if (cue.holds !== undefined && !isCarried(cue.holds)) throw new Error(`presenter cue ${i + 1}: holds must be a hand prop (box, cup, coin, sign…) or an icon name`);
    const pose = POSES[cue.pose];
    const [armL, foreL, armR, foreR] = pose.arms;
    // Between two frames, so every renderer shows the old pose before it and the new one, edge on, after.
    return {time: i ? rt((Math.round(cue.at * fps) - 0.5) / fps) : from, pose: 'stand', expression: cue.expression ?? pose.face ?? (i % 2 ? 'neutral' : 'happy'), arms: {armL, foreL, armR, foreR}, body: pose.body ?? {}, tween: 0.001, ease: 'none',
      dx: (pose.dx ?? 0) * Math.min(width, height), hands: [shapeOf('l', cue.holds ? `carry:${cue.holds}` : pose.hands[0]), shapeOf('r', pose.hands[1])]};
  });
  const id = `lc-presenter${index ? `-${index + 1}` : ''}`;
  const words = (overlay.spoken ?? []).filter(([s, e]) => e > from && s < until);
  const actor = {cid: `${id}-c`, id: member.id, style: member.style, params: member.params, colors: member.colors, geometry, facing: 'left', seated: false, holds: null, acting: member.acting ?? 'lively', start: from, end: until,
    states, expressions: [...new Set(states.map(state => state.expression))], speech: speechChanges(words.map(word => ({from: word[0], to: word[1], words: [word]})))};
  return {id, module: 'presenter', track: 90, layer: 'front', start: from, duration: rt(until - from), end: until, fps, events: [], layout: {canvas: {width, height}, rect: presenterBand(story.format)}, canvas: {width, height},
    content: {actor, hands, x: width / 2, floor, scale, leaves: until < Number(story.resolved?.duration ?? story.format.duration) - 1e-3, drop: r2(height * (1 - PRESENTER.top) * 1.12), light: normalizeLight(null)}};
}

/** The presenters of a resolved story, as models both renderers draw. */
export const presenterModels = story => presenterOverlays(story).map((overlay, index) => presenterModel(story, overlay, index));

export function presenterView(model) {
  const {id, canvas, content: {actor, hands, x, floor, scale, light}} = model;
  const drawing = drawCharacter(actor.style, actor.params, actor.colors, {id: actor.cid, joints: {...POSE_ZERO}, expression: actor.states[0].expression, expressions: actor.expressions, facing: actor.facing, light, hands, geometry: actor.geometry});
  const figure = characterView(drawing, {id: `${id}-figure`, x: 0, y: 0, scale});
  const layer = (name, left, top, kids) => el('div', `${id}-${name}`, abs(left, top, 0, 0, {transformOrigin: '0px 0px'}), kids);
  return {front: el('div', id, abs(0, 0, canvas.width, canvas.height, {opacity: 0, overflow: 'hidden', pointerEvents: 'none'}), [layer('rise', 0, 0, [layer('place', x, floor, [layer('bob', 0, 0, [layer('spin', 0, 0, [figure])])])])]), media: null, overlay: null};
}
// The op list sets every joint on the first frame.
const POSE_ZERO = {armL: 0, foreL: 0, armR: 0, foreR: 0, legL: 0, shinL: 0, legR: 0, shinR: 0, head: 0, lean: 0, headY: 0, shoulderY: 0, squash: 1, bodyY: 0, legScale: 1, fingerL: 0, fingerR: 0};

export function presenterTimeline(model) {
  const {id, start, end, fps, content: {actor, hands, drop, leaves}} = model;
  const ops = [];
  set(ops, id, start, {opacity: 1});
  set(ops, id, end, {opacity: 0});
  tw(ops, `${id}-rise`, start, PRESENTER.rise, 'power3.out', {y: drop}, {y: 0});
  if (leaves) tw(ops, `${id}-rise`, rt(end - PRESENTER.sink), PRESENTER.sink, 'power2.in', {y: 0}, {y: drop});
  actingOps(ops, actor);
  // It bobs as it talks, at rest between whole bobs.
  for (let t = rt(start + PRESENTER.rise); rt(t + 2 * PRESENTER.bob) <= end; t = rt(t + 2 * PRESENTER.bob)) {
    tw(ops, `${id}-bob`, t, PRESENTER.bob, 'sine.inOut', {y: 0}, {y: 14});
    tw(ops, `${id}-bob`, rt(t + PRESENTER.bob), PRESENTER.bob, 'sine.inOut', {y: 14}, {y: 0});
  }
  const half = (PRESENTER.turn + 1) / 2 / fps;
  actor.states.forEach((state, i) => {
    set(ops, `${id}-place`, state.time, {x: state.dx});
    ['l', 'r'].forEach((side, k) => hands[side].forEach((_, n) => set(ops, `${actor.cid}-hand-${side}-${n}`, state.time, {opacity: n === state.hands[k] ? 1 : 0})));
    if (!i) return;
    const edge = state.time + 0.5 / fps;
    tw(ops, `${id}-spin`, rt(edge - half), rt(half), 'power1.in', {scaleX: 1}, {scaleX: 0.05});
    tw(ops, `${id}-spin`, rt(edge), rt(half), 'power1.out', {scaleX: 0.05}, {scaleX: 1});
  });
  return ops;
}
