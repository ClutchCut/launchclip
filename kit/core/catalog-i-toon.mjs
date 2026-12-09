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
import {ACTING, VISEMES, actingProfile, blinkTimes, sceneJoints, speechChanges} from './characters/acting.mjs';
import {EXPRESSIONS, POSE_TABLE} from './characters/rig.mjs';
import {WALK} from './characters/actions.mjs';
import {drawCharacter, styleGeometry, styleHeight} from './characters/styles.mjs';
import {drawingBounds} from './characters/bounds.mjs';
import {toonCardOps} from './toon-card.mjs';
import {lwToonAt} from './world3d-toon.mjs';
import {SET_PARAM, setOf} from './toon-sets.mjs';
import {PROPS, PROP_ACTIONS, PROP_IDS} from './worlds/props.mjs';
import {drawPropAt} from './worlds/index.mjs';
import {propActionOps, PROP_ACTIONS_DOC} from './catalog-world.mjs';
import {frameState} from './catalog-b-view.mjs';
import {HAND_PROPS, drawHandProp} from './characters/props.mjs';

// Rig units to world units: an adult in the flat style stands about 1.6 tall.
const RIG = 0.0017;
const CARD = 1024;
// What a shot frames: [visible height in the subject's heights, target height share, camera lift].
const SHOTS = Object.freeze({close: [1.2, 0.62, 0.05], mid: [2, 0.62, 0.2], wide: [4.5, 0.5, 1.5]});
const WALLS = ['#f3e2c0', '#f5c7a3', '#cfe2d0', '#f1d184', '#dcc8e6', '#bfd8ec', '#f2b8b0'];
const ROOFS = ['#c9573f', '#56739e', '#7b5a8e', '#e08a45', '#4f8a6a'];
const LEAVES = ['#5fae5a', '#79c16a', '#4f9b62'];
const SUN = {color: '#fff0d4', elevation: 40};
// A reveal frames the set at its scale: the figure this share of the way up the frame, the camera lifted to look over it.
const REVEAL = {share: 0.35, lift: 0.22};
// How far from the camera's place a member still counts as there for a "both" shot: half the gap between spots.
const SPOT_REACH = 9;

const hash = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const pick = (list, a, b) => list[Math.floor(hash(a, b) * list.length)];
const rad = deg => deg * Math.PI / 180;

/** The town: rows of houses facing the street, trees, bushes, lamps and clouds, the same every time. */
export function townOf(door, to = 30, open = false) {
  const more = Math.max(0, Math.ceil((to - 30) / 5));
  const houses = [], trees = [], bushes = [], lamps = [], clouds = [];
  const row = (z, facing, tall, seed) => {
    for (let x = -30, i = 0; x < to; i++) {
      const w = 3.2 + 1.4 * hash(i, seed), gap = 0.6 + 1.2 * hash(i, seed + 1);
      const h = tall ? 5 + 3 * hash(i, seed + 2) : 2.6 + 1.6 * hash(i, seed + 2);
      houses.push({x: r2(x + w / 2), z, w: r2(w), d: tall ? 5 : 3.6, h: r2(h), facing, roof: tall ? 'flat' : hash(i, seed + 3) < 0.7 ? 'gable' : 'hip',
        wall: pick(WALLS, i, seed + 4), top: pick(ROOFS, i, seed + 5), door: hash(i, seed + 6) < 0.35 ? door : '#7a4f3a', floors: h > 3.6 ? Math.floor(h / 1.6) : 1});
      x += w + gap;
    }
  };
  row(-7.5, 0, false, 1);
  row(-15.5, 0, true, 7);
  // open: no houses behind the camera's side of the street, so a set's reveal can pull back across it.
  if (!open) row(12, 180, false, 13);
  for (let i = 0; i < 12 + more; i++) trees.push({x: r2(-27 + i * 5 + 1.6 * hash(i, 21)), z: r2(-4.6 - 0.6 * hash(i, 22)), h: r2(2.4 + 1.2 * hash(i, 23)), leaf: pick(LEAVES, i, 24)});
  // open: nor trees on the near pavement, which a reveal's camera stands behind (a cut-off crown reads as a ball).
  if (!open) for (let i = 0; i < 10 + more; i++) trees.push({x: r2(-25 + i * 5.5 + 1.4 * hash(i, 25)), z: r2(8.2 + 0.5 * hash(i, 26)), h: r2(2.4 + 1.2 * hash(i, 27)), leaf: pick(LEAVES, i, 28)});
  for (let i = 0; i < 18 + 2 * more; i++) bushes.push({x: r2(-28 + i * 3.3 + hash(i, 31)), z: r2(-5.4 + 0.3 * hash(i, 32)), r: r2(0.35 + 0.25 * hash(i, 33)), leaf: pick(LEAVES, i, 34)});
  for (let i = 0; i < 8 + Math.ceil(more * 5 / 7.4); i++) lamps.push({x: -26 + i * 7.4, z: -3.2});
  for (let i = 0; i < 7; i++) clouds.push({x: r2(-60 + i * 20 + 8 * hash(i, 41)), y: r2(16 + 9 * hash(i, 42)), z: r2(-55 - 15 * hash(i, 43)), s: r2(3 + 3 * hash(i, 44))});
  return {houses, trees, bushes, lamps, clouds};
}

// Acting on a card (RFC §10.4). A card is a drawing, so the cast acts by
// swapping drawings: a pool of the 2D rig's own poses, mouths and blinks is
// drawn at resolve time and a track says which one shows from which frame.
// Drawings change at most every other frame (on twos): a pose change is a few
// in-betweens eased slow-fast-slow, a gesture loops through its eased swing,
// a walk swings the legs in step with the ground covered (feet keep their
// place), and the bob is the card's own smooth lift in the painter.
const TWOS = 2;
// The rig's poses a standing card acts (sitting, typing and the scratches need a set).
const CARD_POSES = Object.freeze(['stand', 'point', 'wave', 'think', 'cheer', 'shrug', 'look', 'stretch', 'arms-crossed', 'hands-on-hips', 'facepalm', 'lean-in', 'point-self', 'laugh', 'slump']);
// A blink in four frames: the eyes' height share on each frame from its start.
const BLINK = [0.5, 0.12, 0.5];
// A walk: world units one cycle (two steps) covers, drawings per cycle, and the legs' swing (degrees; arms counter-swing at 0.8).
const STRIDE = 1.1, STEPS = 8, SWING = 16, RAMP = 0.35;
const WORD_CUT = 0.03;
const ease = u => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, u)))) / 2;

/** The spot a cast member, walk or shot names (0 when left out): {x, z} in the world. */
function spotOf(check, raw, path, spots) {
  return spots[raw === undefined ? 0 : check.int(raw, path, 0, spots.length - 1)];
}

/** A member's acting: pose and expression states, walks, mouth changes and blinks (absolute seconds). */
function actingOf(b, raw, path, member, start, acting, spots) {
  const {check} = b;
  const expression = raw.expression === undefined ? 'happy' : check.oneOf(raw.expression, `${path}.expression`, EXPRESSIONS);
  const cues = (raw.cues === undefined ? [] : check.arr(raw.cues, `${path}.cues`, 0, 24)).map((cue, k) => {
    const where = `${path}.cues[${k}]`;
    check.obj(cue, where, ['at', 'pose', 'expression', 'walk'], ['at']);
    if (typeof cue.at === 'string') check.fail(`${where}.at`, 'has an unresolved word anchor; pass narration words to the story resolver or give seconds');
    const out = {t: rt(b.start + check.num(cue.at, `${where}.at`, 0, b.duration)), where};
    if (cue.pose !== undefined) out.pose = check.oneOf(cue.pose, `${where}.pose`, CARD_POSES);
    if (cue.expression !== undefined) out.expression = check.oneOf(cue.expression, `${where}.expression`, EXPRESSIONS);
    if (cue.walk !== undefined) {
      check.obj(cue.walk, `${where}.walk`, ['x', 'z', 'spot'], []);
      if (cue.walk.x === undefined && cue.walk.spot === undefined) check.fail(`${where}.walk`, 'needs x, a spot, or both');
      const to = spotOf(check, cue.walk.spot, `${where}.walk.spot`, spots);
      out.walk = [to.x + (cue.walk.x === undefined ? 0 : check.num(cue.walk.x, `${where}.walk.x`, -12, 12)), cue.walk.z === undefined ? (cue.walk.spot === undefined ? null : to.z) : to.z + check.num(cue.walk.z, `${where}.walk.z`, -3, 6)];
    }
    return out;
  }).sort((a, c) => a.t - c.t);
  const states = [{t: rt(b.start), pose: 'stand', expression}], walks = [];
  let at = start, busy = b.start;
  const push = (state, where) => {
    const prev = states.at(-1);
    if (Math.abs(state.t - prev.t) < 1e-6) { Object.assign(prev, state); return; }
    const moved = states.findLast((s, i) => i > 0 && s.pose !== states[i - 1].pose);
    if (state.pose !== prev.pose && moved && state.t - moved.t < ACTING.poseTween - 1e-6) check.fail(where, `changes pose ${r2(state.t - moved.t)} s after the last change; keep pose changes ${ACTING.poseTween} s apart`);
    states.push(state);
  };
  for (const cue of cues) {
    if (cue.t < busy - 1e-6) check.fail(`${cue.where}.at`, `comes while the character is still walking (until ${r2(busy - b.start)} s)`);
    const prev = states.at(-1), face = cue.expression ?? prev.expression;
    if (!cue.walk) { push({t: cue.t, pose: cue.pose ?? prev.pose, expression: face}, `${cue.where}.at`); continue; }
    const to = [cue.walk[0], cue.walk[1] ?? at[1]], far = Math.hypot(to[0] - at[0], to[1] - at[1]);
    if (far < STRIDE / 2) check.fail(`${cue.where}.walk`, `is ${r2(far)} from where the character stands; a walk needs at least one step (${STRIDE / 2})`);
    // A walking pace between eased starts and stops of RAMP seconds; a whole number of steps, so the feet are together at both ends.
    const span = Math.max(WALK.minDuration, far / WALK.speed + RAMP), end = rt(cue.t + span);
    if (end > b.end + 1e-6) check.fail(`${cue.where}.walk`, `takes ${r2(span)} s at a walking pace and would end after the scene; walk sooner or less far`);
    walks.push({t0: cue.t, t1: end, from: at, to, ramp: r2(Math.min(0.5, RAMP / span) * 1000) / 1000, stride: r2(far / Math.max(1, Math.round(far / (STRIDE / 2))) * 2 * 1000) / 1000});
    push({t: cue.t, pose: 'walk', expression: face}, `${cue.where}.at`);
    push({t: end, pose: cue.pose ?? 'stand', expression: face}, `${cue.where}.at`);
    at = to; busy = end;
  }
  // Spoken ranges ("auto" or left out resolve to the character's own dialogue words in the story resolver), clipped to the scene.
  const clip = value => Math.min(Math.max(value, 0), b.duration);
  const says = raw.says === undefined || raw.says === 'auto' ? [] : check.arr(raw.says, `${path}.says`, 0, 40).map((range, i) => {
    const where = `${path}.says[${i}]`;
    check.obj(range, where, ['from', 'to', 'words'], ['from', 'to']);
    if (typeof range.from === 'string' || typeof range.to === 'string') check.fail(where, 'has unresolved word anchors; pass narration words to the story resolver or give seconds');
    const from = clip(check.num(range.from, `${where}.from`, -86400, 86400)), to = clip(check.num(range.to, `${where}.to`, -86400, 86400));
    if (to < from) check.fail(`${where}.to`, 'must not be before from');
    const words = range.words === undefined ? null : check.arr(range.words, `${where}.words`, 0, 400).map((w, k) => {
      if (!Array.isArray(w) || w.length < 2 || w.length > 4 || !Number.isFinite(w[0]) || !Number.isFinite(w[1]) || w[1] < w[0] || w.slice(2).some(part => typeof part !== 'string')) check.fail(`${where}.words[${k}]`, 'must be [start, end] seconds, [start, end, "word"], or [start, end, "word", "phonemes"]');
      // A word cut by the scene's edge loses its phonemes: their lengths no longer fit it.
      const whole = w[0] >= -WORD_CUT && w[1] <= b.duration + WORD_CUT;
      return [rt(b.start + clip(w[0])), rt(b.start + clip(w[1])), ...w.slice(2, whole ? 4 : 3)];
    }).filter(([s, e]) => e > s);
    return {from: rt(b.start + from), to: rt(b.start + to), words};
  });
  // Blinks from the story's acting (a kit's blink range), and one hiding every expression change (the face swaps while the eyes are shut).
  const profile = {...actingProfile(member.acting ?? acting?.profile ?? null), ...(acting?.blink ? {blink: acting.blink} : {})};
  const frame = 1 / b.fps;
  const swaps = states.filter((s, i) => i > 0 && s.expression !== states[i - 1].expression).map(s => s.t - frame);
  return {states, walks, speech: speechChanges(says), blinks: blinkTimes(member.id, b.start, b.end, profile, swaps)};
}

/** What a card shows at t: {from, to, u (pose change, quantized), g (gesture drawing of loop), w (walk drawing), expression, mouth, eyes}. */
function cardFrame(act, t, fps) {
  // Times are kept to 0.1 ms (rt): compare within a millisecond, well under a frame.
  const {states, walks, speech, blinks} = act;
  const i = states.findLastIndex(s => s.t <= t + 1e-3), s = states[i], from = i > 0 ? states[i - 1].pose : s.pose;
  const steps = Math.max(1, Math.round(ACTING.poseTween * fps / TWOS));
  const u = from === s.pose ? 1 : Math.min(1, Math.floor((t - s.t) / ACTING.poseTween * steps + 1e-3) / steps);
  const gesture = POSE_TABLE[s.pose].gesture;
  // A gesture loop gets as many drawings as fit on twos (at least two).
  const loop = gesture ? Math.max(2, Math.round(gesture.period * fps / TWOS)) : 0;
  const g = u < 1 || !gesture || s.pose === 'walk' ? null : Math.floor((t - s.t - ACTING.poseTween) / gesture.period * loop + 1e-3) % loop;
  const here = lwToonAt({x: 0, z: 0, height: 0, walks}, t);
  const w = here.walk ? Math.floor(here.far / here.walk.stride * STEPS + 1e-3) % STEPS : null;
  const mouth = speech.findLast(c => c.time <= t + 1e-3)?.shape ?? 'closed';
  const blink = blinks.findLast(x => x <= t + 1e-3);
  const k = blink === undefined ? 3 : Math.floor((t - blink) * fps + 1e-3);
  return {from, to: s.pose, u, g: g !== null && g < 0 ? null : g, loop, w, expression: s.expression, mouth: VISEMES[mouth] ? mouth : 'closed', eyes: k < 3 ? BLINK[k] : 1};
}

/** The rig's joints for a card frame, at a facing. */
function frameJoints(f, facing, geometry, params) {
  const pose = name => sceneJoints(name, {facing, geometry, params});
  const j = pose(f.to);
  if (f.u < 1) {
    const a = pose(f.from), e = ease(f.u);
    for (const key of Object.keys(j)) if (typeof j[key] === 'number') j[key] = a[key] + (j[key] - a[key]) * e;
  }
  if (f.g !== null && j.gesture) {
    // The gesture's eased swing out and back (acting.mjs gestureOps).
    const {joint, amount} = j.gesture, s = amount * (1 - Math.cos(2 * Math.PI * f.g / f.loop)) / 2;
    if (joint === 'fore') { j.foreL += s; j.foreR -= s; } else if (joint === 'bodyY') j.bodyY += s; else j[joint] += s;
  }
  if (f.w !== null) {
    const s = SWING * Math.sin(2 * Math.PI * f.w / STEPS);
    j.legL += s; j.legR -= s; j.armL -= 0.8 * s; j.armR += 0.8 * s;
  }
  return j;
}

/**
 * A cast member as two cards (facing left and right), sized in world units:
 * each view a table of draw ops and a pool of drawings (lists of indices into
 * it), and a track of [time, drawing] from each frame its drawing changes.
 */
function cardOf(b, member, raw, i, count, acting, spots) {
  const {check} = b, path = `params.cast[${i}]`;
  const geometry = styleGeometry(member.style, member.params);
  // A one-hand prop it holds (a control handle, a cup), gripped where the prop says; drawn into every drawing.
  const ONE_HAND = Object.keys(HAND_PROPS).filter(name => HAND_PROPS[name].hands === 1);
  const holds = raw.holds === undefined ? null : b.check.oneOf(raw.holds, `params.cast[${i}].holds`, ONE_HAND);
  const held = holds ? [el('g', null, null, drawHandProp(holds, b.colors).body, {transform: `translate(${-HAND_PROPS[holds].grip.x} ${-HAND_PROPS[holds].grip.y})`})] : null;
  const spot = spotOf(check, raw.spot, `${path}.spot`, spots);
  const x = r2(spot.x + (raw.x === undefined ? (i - (count - 1) / 2) * 1.5 : check.num(raw.x, `${path}.x`, -12, 12)));
  const z = r2(spot.z + (raw.z === undefined ? 0 : check.num(raw.z, `${path}.z`, -3, 6)));
  const act = actingOf(b, raw, path, member, [x, z], acting, spots);
  // Every frame's drawing, by what it shows; the pool holds each once.
  const keys = new Map(), track = [];
  for (let n = Math.ceil(b.start * b.fps - 1e-6); n / b.fps < b.end - 1e-6; n++) {
    const t = n / b.fps, f = cardFrame(act, t, b.fps), key = JSON.stringify(f);
    if (!keys.has(key)) keys.set(key, {f, v: keys.size});
    const v = keys.get(key).v;
    if (!track.length || track.at(-1)[1] !== v) track.push([rt(Math.max(t, b.start)), v]);
  }
  const drawings = {left: [], right: []}, bounds = [];
  for (const {f} of keys.values()) for (const facing of ['left', 'right']) {
    // As a held phone: in the hand away from the facing side.
    const drawing = drawCharacter(member.style, member.params, member.colors, {id: `${b.id}-${member.id}-${facing}`, joints: frameJoints(f, facing, geometry, member.params), expression: f.expression, facing, static: true, mouth: VISEMES[f.mouth], blink: f.eyes, ...(held ? {props: {[facing === 'left' ? 'r' : 'l']: held}} : {})});
    drawings[facing].push(toonCardOps(drawing));
    bounds.push(drawingBounds(drawing));
  }
  const views = {};
  for (const facing of ['left', 'right']) {
    const ops = [], index = new Map();
    const pool = drawings[facing].map(list => list.map(op => {
      const key = JSON.stringify(op);
      if (!index.has(key)) { index.set(key, ops.length); ops.push(op); }
      return index.get(key);
    }));
    views[facing] = {ops, pool};
  }
  const top = Math.min(...bounds.map(x => x.top)), half = Math.max(...bounds.flatMap(x => [-x.left, x.right])), bottom = Math.max(0, ...bounds.map(x => x.bottom));
  const scale = (CARD * 0.96) / (bottom - top), wide = Math.min(CARD, Math.ceil((2 * half * scale + 24) / 8) * 8);
  const height = styleHeight(member.style, member.params) * RIG;
  return {id: member.id, x, z, height: r2(height), px: [wide, CARD], scale: r2(scale * 1000) / 1000, feet: r2(bottom * scale + CARD * 0.02),
    world: r2(RIG / scale * 100000) / 100000, faceRaw: raw.face, views, track, ...(act.walks.length ? {walks: act.walks} : {}),
    // For the cast, lip-sync and shot checks (kit/core/story.mjs CAST_MODULES), not the painter.
    actor: {id: member.id, look: member.look, fingerprint: member.fingerprint, speech: act.speech, states: act.states.map(s => ({time: s.t, pose: s.pose, expression: s.expression}))}};
}

/**
 * A world prop as a card, like a cast member's (cardOf): drawn from the prop
 * library facing right (left: mirrored), standing on its spot at its real size
 * (metres are world units). A prop with actions acts on its cues: each frame's
 * pose comes from the world module's own action tweens (propActionOps), so it
 * moves as it does in a flat world, in drawings on twos.
 */
function propCardOf(b, raw, i, spots, time) {
  const {check} = b, path = `params.props[${i}]`;
  check.obj(raw, path, ['id', 'spot', 'x', 'z', 'scale', 'face', 'cues'], ['id']);
  const id = check.oneOf(raw.id, `${path}.id`, PROP_IDS), def = PROPS[id], actions = PROP_ACTIONS[id];
  const spot = spotOf(check, raw.spot, `${path}.spot`, spots);
  const size = raw.scale === undefined ? 1 : check.num(raw.scale, `${path}.scale`, 0.25, 4);
  const x = r2(spot.x + (raw.x === undefined ? 1.5 : check.num(raw.x, `${path}.x`, -12, 12)));
  const z = r2(spot.z + (raw.z === undefined ? -0.6 : check.num(raw.z, `${path}.z`, -3, 6)));
  if (raw.cues !== undefined && !actions) check.fail(`${path}.cues`, `${id} has no actions to cue (props with actions: ${Object.keys(PROP_ACTIONS).join(', ')})`);
  const cues = (raw.cues === undefined ? [] : check.arr(raw.cues, `${path}.cues`, 1, 8)).map((cue, k) => {
    const where = `${path}.cues[${k}]`;
    check.obj(cue, where, ['at', 'action', 'dur'], ['at', 'action']);
    if (typeof cue.at === 'string') check.fail(`${where}.at`, 'has an unresolved word anchor; pass narration words to the story resolver or give seconds');
    return {at: check.num(cue.at, `${where}.at`, 0, b.duration), action: check.oneOf(cue.action, `${where}.action`, actions), ...(cue.dur === undefined ? {} : {dur: check.num(cue.dur, `${where}.dur`, ACTING.poseTween, b.duration)})};
  }).sort((a, c) => a.at - c.at);
  cues.forEach((cue, k) => { if (k && cue.at - cues[k - 1].at < ACTING.poseTween) check.fail(`${path}.cues`, `are ${r2(cue.at - cues[k - 1].at)} s apart at ${cue.at}; a prop's actions need ${ACTING.poseTween} s between cues to move`); });
  // Card px per metre: the prop and an arm's reach either side of it fit the card.
  const s = CARD * 0.9 / Math.max(def.h * 1.15, def.w * 2.6);
  const ops = cues.length ? propActionOps([], 'p', id, cues, b.start, b.end) : [];
  const poseAt = t => {
    if (!def.parts) return null;
    const state = frameState(ops, t);
    return Object.fromEntries(Object.entries(def.parts).map(([part, rest]) => [part, r2(state.get(`p-${part}`)?.rotation ?? rest)]));
  };
  const keys = new Map(), track = [];
  for (let n = Math.ceil(b.start * b.fps - 1e-6); n / b.fps < b.end - 1e-6; n++) {
    // On twos, as the cast's drawings change.
    const t = n / b.fps, pose = poseAt(Math.floor(n / TWOS) * TWOS / b.fps), key = JSON.stringify(pose);
    if (!keys.has(key)) keys.set(key, {pose, v: keys.size});
    const v = keys.get(key).v;
    if (!track.length || track.at(-1)[1] !== v) track.push([rt(Math.max(t, b.start)), v]);
  }
  const views = {left: {ops: [], pool: []}, right: {ops: [], pool: []}};
  for (const {pose} of keys.values()) {
    const drawn = drawPropAt({id, kind: 'workshop', time, colors: b.colors, x: 0, y: 0, s, pose: pose ?? undefined, key: `${b.id}-${id}`});
    // The prop's own floor shadow and light pools (radial washes) go: the world lays its contact shadow.
    const nodes = drawn.nodes.filter(node => !(node?.tag === 'ellipse' && /^url\(/.test(String(node.attrs?.fill ?? ''))));
    for (const facing of ['left', 'right']) {
      const list = toonCardOps({tag: 'g', attrs: facing === 'left' ? {transform: 'scale(-1 1)'} : {}, children: [...(drawn.defs ?? []), ...nodes]});
      const view = views[facing], index = new Map(view.ops.map((op, k) => [JSON.stringify(op), k]));
      view.pool.push(list.map(op => {
        const k = JSON.stringify(op);
        if (!index.has(k)) { index.set(k, view.ops.length); view.ops.push(op); }
        return index.get(k);
      }));
    }
  }
  return {id, x, z, height: r2(def.h * size), px: [CARD, CARD], scale: 1, feet: r2(CARD * 0.04), world: r2(size / s * 100000) / 100000, faceRaw: raw.face, views, track, acts: cues.map(cue => rt(b.start + cue.at))};
}

/** The yaw (degrees, 0 = toward +z) a card faces at t: toward another member where both stand then, or a number. */
function facingOf(b, card, i, cards, t = b.start) {
  const raw = card.faceRaw, path = `params.cast[${i}].face`;
  if (typeof raw === 'number') return b.check.num(raw, path, -180, 180);
  // Default: the nearest other member where they stand then (one far off at another spot is not in the conversation).
  const near = (c, d = lwToonAt(card, t)) => Math.hypot(lwToonAt(c, t).x - d.x, lwToonAt(c, t).z - d.z);
  const other = raw === undefined ? cards.filter(c => c !== card).reduce((a, c) => (!a || near(c) < near(a) ? c : a), null) ?? card : cards.find(c => c.id === raw);
  if (!other) b.check.fail(path, `names no cast member here (${cards.map(c => c.id).join(', ')}) and is not a yaw in degrees`);
  if (other === card) return 0;
  const a = lwToonAt(card, t), o = lwToonAt(other, t);
  return r2(Math.atan2(o.x - a.x, o.z - a.z) * 180 / Math.PI);
}

function lens(canvas) {
  const v = canvas.height > canvas.width ? 52 : 34;
  return {fov: v, tan: Math.tan(rad(v / 2)), aspect: canvas.width / canvas.height};
}

/** A camera key: target, yaw round it, distance and lift, and the view each card shows from there. */
function keyOf(b, raw, i, cards, keys, place, props = []) {
  const {check} = b, path = `params.camera[${i}]`, l = lens(b.canvas);
  check.obj(raw, path, ['at', 'on', 'spot', 'distance', 'angle', 'travel'], ['at']);
  if (raw.on !== undefined && raw.spot !== undefined) check.fail(`${path}.spot`, 'frames a place; on frames the cast. Give one');
  const spot = raw.spot === undefined ? null : spotOf(check, raw.spot, `${path}.spot`, place?.spots ?? [{x: 0, z: 0}]);
  const on = raw.on === undefined ? 'both' : check.str(raw.on, `${path}.on`, 24);
  const subject = cards.find(c => c.id === on) ?? props.find(c => c.id === on);
  if (!subject && on !== 'both') check.fail(`${path}.on`, `names no cast member or prop (${[...cards, ...props].map(c => c.id).join(', ')}) and is not "both"`);
  const shot = raw.distance === undefined ? (spot ? 'wide' : subject ? 'close' : 'mid') : check.oneOf(raw.distance, `${path}.distance`, [...Object.keys(SHOTS), 'reveal']);
  const reveal = place?.reveal ?? 9;
  const [visible, share, liftShare] = shot === 'reveal' ? [reveal, REVEAL.share, null] : SHOTS[shot];
  const t = rt(b.start + check.num(raw.at, `${path}.at`, 0, b.duration));
  // Where the group stands when the shot lands; a key on anyone who walks follows them (the painter adds how far they have moved since).
  // A key on a spot frames the place: its landmark, a step behind the spot, at the cast's scale.
  // both: the cast and props where the camera is (near the last shot's target, or the first member), not anyone at another spot.
  const ref = keys.length ? {x: keys.at(-1).target[0], z: keys.at(-1).target[2]} : lwToonAt(cards[0], t);
  // An acting prop there (a robot) is in the shot too.
  const here = [...cards, ...props].filter(c => Math.hypot(lwToonAt(c, t).x - ref.x, lwToonAt(c, t).z - ref.z) <= SPOT_REACH);
  const group = subject ? [subject] : here.length ? here : cards, at = spot ? [{x: spot.x, z: spot.z - 1}] : group.map(c => lwToonAt(c, t));
  const xs = at.map(c => c.x), zs = at.map(c => c.z), tall = Math.max(...group.map(c => c.height));
  const lift = liftShare ?? r2(REVEAL.lift * visible * tall);
  const target = [r2((Math.min(...xs) + Math.max(...xs)) / 2), r2(tall * share), r2((Math.min(...zs) + Math.max(...zs)) / 2)];
  // One member: from the side it faces, 40° off its line of sight (shot and reverse shot keep the line); several: square on to their line.
  const spread = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  const ends = [lwToonAt(group[0], t), lwToonAt(group.at(-1), t)], yaws = Object.fromEntries([...cards, ...props].map(c => [c.id, c.yawAt(t)]));
  const line = group.length > 1 ? Math.atan2(ends[1].x - ends[0].x, ends[1].z - ends[0].z) * 180 / Math.PI : 90;
  const base = spot ? 0 : subject ? yaws[subject.id] - 40 * Math.sign(Math.sin(rad(yaws[subject.id]))) : line - 90;
  const yaw = r2(base + (raw.angle === undefined ? 0 : check.num(raw.angle, `${path}.angle`, -90, 90)));
  const distance = r2(Math.max(visible * tall / (2 * l.tan), (spread + (subject ? 0.6 : 1.2)) / (2 * l.tan * l.aspect)));
  const gap = keys.length ? t - keys.at(-1).t : Infinity;
  if (gap < 0.4) check.fail(`${path}.at`, `comes ${r2(gap)} s after the shot before; keep shots 0.4 s apart and in order`);
  const travel = raw.travel === undefined ? r2(Math.min(1.1, gap * 0.6)) : check.num(raw.travel, `${path}.travel`, 0, Math.min(4, gap));
  const views = Object.fromEntries([...cards, ...props].map(c => [c.id, Math.sin(rad(yaws[c.id] - yaw)) >= 0 ? 'right' : 'left']));
  const follow = !spot && group.some(c => c.walks) ? {follow: group.map(c => c.id), anchor: [r2(xs.reduce((a, v) => a + v, 0) / xs.length), r2(zs.reduce((a, v) => a + v, 0) / zs.length)]} : {};
  return {t, travel: keys.length ? travel : 0, target, yaw, distance, lift: r2(lift + target[1]), fov: l.fov, views, ...follow};
}

function toonResolve(params, ctx) {
  const b = createHBase('toon-world', params, ctx, {allowed: ['cast', 'camera', 'set', 'props'], required: ['cast']});
  const {check} = b, p = b.params;
  const place = p.set === undefined ? null : setOf(p.set, check);
  const spots = place?.spots ?? [{x: 0, z: 0}];
  let cast;
  try { cast = resolveStoryCast({cast: ctx.cast ?? null, brand: ctx.brand}); } catch (error) { check.fail('story.cast', error.message); }
  const raws = check.arr(p.cast, 'params.cast', 1, 4);
  const cards = raws.map((raw, i) => {
    check.obj(raw, `params.cast[${i}]`, ['id', 'spot', 'x', 'z', 'face', 'expression', 'cues', 'says', 'holds'], ['id']);
    let member;
    try { member = castMember(cast, raw.id, `params.cast[${i}].id`); } catch (error) { check.fail(`params.cast[${i}].id`, error.message.replace(/^\S+ /, '')); }
    return cardOf(b, member, raw, i, raws.length, ctx.acting ?? null, spots);
  });
  for (const [i, card] of cards.entries()) {
    card.yaw = facingOf(b, card, i, cards);
    card.yawAt = t => (t < (card.walks?.[0]?.t0 ?? Infinity) ? card.yaw : facingOf(b, card, i, cards, t));
    // After each walk the card turns to whom it faces from where it stopped.
    for (const walk of card.walks ?? []) walk.yaw = facingOf(b, card, i, cards, walk.t1);
  }
  // Props stand in the world as cards too, facing a cast member (the nearest by default) or a yaw.
  const time = ['dusk', 'night'].includes(p.set?.time) ? p.set.time : 'day';
  const props = (p.props === undefined ? [] : check.arr(p.props, 'params.props', 1, 6)).map((raw, i) => propCardOf(b, raw, i, spots, time));
  for (const [i, prop] of props.entries()) {
    if ([...cards, ...props.slice(0, i)].some(c => c.id === prop.id)) check.fail(`params.props[${i}].id`, `${prop.id} is already in the scene; a scene holds one of each prop`);
    const raw = prop.faceRaw, path = `params.props[${i}].face`;
    const named = typeof raw === 'string' ? cards.find(c => c.id === raw) : null;
    if (raw !== undefined && typeof raw !== 'number' && !named) check.fail(path, `names no cast member here (${cards.map(c => c.id).join(', ')}) and is not a yaw in degrees`);
    if (typeof raw === 'number') check.num(raw, path, -180, 180);
    // By default it faces whoever is nearest when a shot lands (someone who walks up to it becomes its subject).
    const far = (c, t) => Math.hypot(lwToonAt(c, t).x - prop.x, lwToonAt(c, t).z - prop.z);
    prop.yawAt = t => {
      if (typeof raw === 'number') return raw;
      const o = lwToonAt(named ?? cards.reduce((a, c) => (far(c, t) < far(a, t) ? c : a)), t);
      return r2(Math.atan2(o.x - prop.x, o.z - prop.z) * 180 / Math.PI);
    };
  }
  const keys = [];
  const rawKeys = p.camera === undefined ? [{at: 0}] : check.arr(p.camera, 'params.camera', 1, 16);
  rawKeys.forEach((raw, i) => keys.push(keyOf(b, raw, i, cards, keys, place, props)));
  // x: how far right of the first shot's centre each one stands (world units), so the side checks read the order the frame shows.
  const k0 = keys[0], across = [Math.cos(rad(k0.yaw)), -Math.sin(rad(k0.yaw))];
  const actors = cards.map(card => ({...card.actor, x: r2((card.x - k0.target[0]) * across[0] + (card.z - k0.target[2]) * across[1])}));
  // A prop's action is a state change too, for the state and pace gates.
  for (const prop of props) prop.acts.forEach((time, j) => { if (time > b.start) b.events.push({id: `${b.id}-${prop.id}-act-${j}`, name: `${prop.id}-act-${j}`, time, role: 'state'}); });
  for (const card of [...cards, ...props]) { delete card.faceRaw; delete card.yawAt; delete card.actor; delete card.acts; }
  if (keys[0].t > b.start) keys.unshift({...keys[0], t: rt(b.start), travel: 0});

  // The sun is fixed for the scene, from the first shot's front left, so faces are lit and shadows fall behind and to the right.
  const light = place?.light ?? {sky: ['#5aa6e6', '#d8ecf4'], sun: SUN.color, elevation: SUN.elevation};
  const a = rad(keys[0].yaw), e = rad(light.elevation), side = [Math.cos(a), -Math.sin(a)], back = [Math.sin(a), Math.cos(a)];
  const flat = [-0.6 * side[0] + 0.8 * back[0], -0.6 * side[1] + 0.8 * back[1]], n = Math.hypot(...flat);
  const sun = {dir: [r2(flat[0] / n * Math.cos(e)), r2(Math.sin(e)), r2(flat[1] / n * Math.cos(e))], color: light.sun, ...(place ? {i: r2(light.key)} : {})};

  // A world that opens the video is there on its first frame: there is nothing to fade up from.
  b.motion.enterFrom = {opacity: b.start > 0 ? 0 : 1, x: 0, y: 0, scale: 1};
  b.motion.exitTo = {opacity: 0, x: 0, y: 0, scale: 1};
  const {width, height} = b.canvas;
  // A set's street stretches the town over its spots; any other set replaces the town.
  const lastSpot = spots.at(-1).x, street = !place || place.place === 'street';
  const town = street ? {...townOf(b.colors.primary, Math.max(30, lastSpot + 22), Boolean(place)), ...(lastSpot > 8 ? {road: [r2(lastSpot / 2), r2(80 + lastSpot)]} : {})} : null;
  // An interior on the street (set.inside) stands where houses, trees and lamps would: they make room for it.
  if (town && place?.clear) {
    const off = (x, z, r = 0) => place.clear.some(([x0, z0, x1, z1]) => x + r > x0 && x - r < x1 && z > z0 && z < z1);
    town.houses = town.houses.filter(h => !off(h.x, h.z, h.w / 2));
    for (const key of ['trees', 'bushes', 'lamps']) town[key] = town[key].filter(item => !off(item.x, item.z));
  }
  const plan = {kind: 'world', toon: true, width, height, start: b.start, end: b.end, sun, sky: light.sky, ink: '#2b2233',
    // The story world's look keys: a shadow colour, and occlusion false drops the contact pools (the sun's tails stay).
    shadow: /^#[0-9a-fA-F]{6}$/.test(ctx.world?.shadow ?? '') ? ctx.world.shadow : '#25314f', ...(ctx.world?.occlusion === false ? {occlusion: false} : {}),
    ground: {grass: '#93c46c', walk: '#ddd3c2', road: '#8e8a93'}, ...(town ? {town} : {}), ...(place ? {set: place.set} : {}), cast: [...cards, ...props], camera: keys};
  const sway = driftShare(ctx?.grammar ?? null);
  if (sway !== 1) plan.drift = sway;
  // Each shot the camera lands and each acting cue is a state change, so the state and pace gates count them.
  keys.forEach((k, i) => { if (i && k.t > b.start) b.events.push({id: `${b.id}-shot-${i}`, name: `shot-${i}`, time: k.t, role: 'state'}); });
  for (const a of actors) a.states.forEach((s, j) => { if (s.time > b.start) b.events.push({id: `${b.id}-${a.id}-cue-${j}`, name: `${a.id}-cue-${j}`, time: s.time, role: 'state'}); });
  const model = b.finish({plan, paint: {[`${b.id}-world`]: plan}, actors});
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
  describe: 'Drawn cast members acting in a lit 3D town built in code: houses with gable and hip roofs, flats behind, trees, bushes, street lamps, a road and a pavement under a blue sky with clouds. A low sun casts soft shadows; the world is shaded in two tones with ink outlines, and the lens blurs by depth, so a close-up sharpens on the face and softens the street. Each character is a flat drawing that stands in the world, turns on its upright axis to face the camera, shows a three-quarter view toward the side it faces (fixed for each shot), takes the colour of the sunlight, has a contact shadow and casts its own silhouette across the ground away from the sun. Characters talk (mouths on their own words), blink, change pose and expression on cues (in-betweens on twos, eased slow-fast-slow; gestures such as a wave loop while held) and walk between marks with a gentle bob; a shot on someone who walks follows them. The camera travels between shots slow-fast-slow and creeps in while it holds. With set, the place is not the town but a built set (a room or workshop, a canyon, a railway with a smoking steam engine, a ship at sea, or the street) with textured ground and scatter, layered rock, accent glows, light shafts, haze and a time of day; a set has 1–4 spots in one world, each with its own landmark, so the camera can pull out from a character to reveal the place (distance reveal) and travel to the next spot; on the street, spots listed in inside are rooms with their fronts open to the pavement (a bedroom, a lab), so a reveal pulls out of the room into the town and travels on to the next. World props (a robot with actions) stand in the place as lit cards. For a story between characters in a place; captions on top.',
  params: {
    set: `${SET_PARAM} (optional): the place, built in code; left out, the town street. spots are places in one world 18 apart along x, each with its landmark (room: workbench, shelves, machine; canyon: arch, boulders, mesa; railway: steam engine, station; sea: a mast on the deck); time sets sky, sun and haze colour; haze 0–1 closes the fog in; glows and shafts are accent lights and light shafts; dressing is how much scatter and set dressing; reveal is how many figure heights a reveal shot shows (default 9; a kit's sets.json gives it; about 16 shows a whole building from inside it); inside (street only) lists the spots that are interiors: a room 12 wide, its front open, set back off the pavement where the houses stand, its landmark by its index (workbench, shelves or machine, with seed)`,
    cast: `[{id, spot?: 0–3, x?: −12–12, z?: −3–6, face?: cast id | yaw in degrees, holds?: ${Object.keys(HAND_PROPS).filter(name => HAND_PROPS[name].hands === 1).join(' | ')} (a one-hand prop in the hand away from the facing side, e.g. handle: a control handle), expression?: ${EXPRESSIONS.join(' | ')}, cues?: [{at: seconds, pose?: ${CARD_POSES.join(' | ')}, expression?, walk?: {spot?: 0–3, x?: −12–12, z?: −3–6}}], says?: [{from: seconds, to: seconds}] | "auto"}] 1–4: who stands in the street (a starter id or a story cast id; drawn in the story cast style), spaced 1.5 apart across the pavement by default (x and z are from their spot, spot 0 by default); face is who they look at (default: the nearest other member, from wherever they stand) or a yaw (0 faces the default camera). cues: at (seconds from the scene start, or "word:<text>") the pose or expression changes (keep pose changes 0.45 s apart), or the character walks to {x, z} (from a spot when given) at a walking pace (about 1.25 a second; one step is 0.55) and stands; says: its spoken ranges (left out: its own dialogue words)`,
    props: `[{id, spot?: 0–3, x?: −12–12, z?: −3–6, scale?: 0.25–4, face?: cast id | yaw in degrees, cues?: [{at: seconds or "word:<text>", action, dur?}]}] 1–6: world props (${PROP_IDS.length} ids, as the world module's) standing in the place as lit cards at their real size (a robot is 1.45 tall at scale 1), 1.5 right of and 0.6 behind their spot by default, facing the cast member nearest it at each shot; a camera key's on can name one, and a both shot includes the props there. ${PROP_ACTIONS_DOC}`,
    camera: '[{at: seconds, on?: cast id | prop id | both, spot?: 0–3, distance?: close | mid | wide | reveal, angle?: −90–90, travel?: seconds}] 1–16, at least 0.4 s apart: shots the camera lands on at their at (seconds or "word:<text>"). spot frames a set\'s spot (its landmark, square on, default wide) instead of the cast; reveal pulls out to show the place at its scale, looking down over it (the set\'s reveal heights); travel from one spot to another is a move through the world. on a member: from the side it faces, 40° off its line of sight (default distance close), so shot and reverse shot keep the line; both: square on to the cast and props where the camera is (within 9 of the last shot\'s target; default mid); a shot on anyone who walks follows them; angle swings round the subject; travel is how long the move into it takes (default 1.1 s or 60% of the gap). Default: one shot on both'
  },
  events: ['shot-<n>', '<cast id>-cue-<n>', '<prop id>-act-<n>'],
  timing: timingRules({rules: ['a shot lands at its at; the move into it takes travel seconds, slow-fast-slow', 'between shots the camera creeps in, never fully still', 'a card switches view (left or right) halfway through the move into a shot, with a short crossfade', 'a pose cue is reached 0.45 s after its at, in drawings on twos; an expression changes behind a blink on its at', 'a walk starts on its at and takes its length at a walking pace, easing in and out over 0.35 s']}),
  variants: ['default'],
  resolve: toonResolve, view: toonView, timeline() {}
};

export const TOON_MODULES = [toonWorld];
