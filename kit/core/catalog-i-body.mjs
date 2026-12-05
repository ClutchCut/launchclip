// Catalogue I: body-world, the inside of the body for health explainers,
// drawn flat and saturated on a canvas by the frame-pure painter in
// kit/core/body-paint.mjs (both renderers call the same function of time).
// Registered in kit/core/catalog-h.mjs, so catalogue H's emitters paint it.
//
// One continuous world the camera travels through without a cut: the skin
// outside (a raised bite on an ankle) that opens as the camera dives in, a
// coral landscape of cells round a nerve ending, a long violet nerve road up
// the leg, a teal switchboard at the spine and a magenta brain with a gold
// reward centre. Signals (an itch spark, a white pain call, a blue calming
// signal) travel the routes; chemicals (histamine puffs, serotonin drops)
// drift between places; mast cells appear and squeeze; sockets light; a
// little walker overtakes a crawling signal; a stopwatch ticks; a lab mouse
// marks a finding made in mice; a loop of four stations goes round. A second
// place, the hall, is a lecture hall full of people who start scratching one
// by one in a wave.
//
// Everything that changes is keyed by `at`, seconds from the scene start.

import {timingRules} from './catalog-b-base.mjs';
import {createHBase, rt} from './catalog-h-base.mjs';
import {abs, el} from './catalog-h-view.mjs';
import {bodyAmbient, bodyGeometry} from './body-paint.mjs';

const G = bodyGeometry();
const H_ANKLE = 1150 / 1920;
const KINDS = ['itch', 'pain', 'calm'];
const EASES = ['smooth', 'linear', 'crawl', 'snap'];
export const ITCH_MOODS = Object.freeze(['happy', 'trudge', 'startled', 'eager', 'sleep', 'peek', 'delight']);
const PLACES = Object.freeze({ankle: {zoom: 0.1, frame: [0.5, H_ANKLE], creep: 0}, skin: {zoom: 1}, wide: {zoom: 0.15}});
const CHEMICALS = Object.freeze({histamine: {shape: 'puff', color: '#ffd36e', size: 18}, serotonin: {shape: 'drop', color: '#6ec6ff', size: 16}});
const SOCKETS = 18, MAST = G.mast.length;
export const BODY_STOPS = 'bite (the nerve ending in the skin), road:0–1 (along the nerve road), gate (the road\'s end at the switchboard), spine (its jack), brain, side:0–1 (the side line into the jack), site (the patch of skin where the side line starts, = side:0)';

const roadAt = u => G.mainC[G.roadStart] + u * (G.mainC[G.roadEnd] - G.mainC[G.roadStart]);
const point = s => {
  const pts = s.route === 'side' ? G.side : G.main, cum = s.route === 'side' ? G.sideC : G.mainC;
  let i = 1;
  while (i < cum.length - 1 && cum[i] < s.d) i++;
  const f = Math.min(1, Math.max(0, (s.d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)));
  return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
};

/** A named stop → {route, d}. */
function stopOf(check, value, path) {
  const raw = check.str(value, path, 16);
  const m = /^(road|side)(?::(\d*\.?\d+))?$/.exec(raw);
  if (m) {
    const u = m[2] === undefined ? (m[1] === 'road' ? 0.5 : 0) : Number(m[2]);
    if (!(u >= 0 && u <= 1)) check.fail(path, `${m[1]}:u needs u from 0 to 1; got "${raw}"`);
    return m[1] === 'side' ? {route: 'side', d: rt(u * G.sideC.at(-1))} : {route: 'main', d: rt(roadAt(u))};
  }
  if (raw === 'site') return {route: 'side', d: 0};
  const named = {bite: 0, gate: G.mainC[G.gate], spine: G.mainC[G.jack], brain: G.mainC.at(-1)};
  if (!(raw in named)) check.fail(path, `must be a stop: ${BODY_STOPS}; got "${raw}"`);
  return {route: 'main', d: rt(named[raw])};
}

function bodyResolve(params, ctx) {
  const b = createHBase('body-world', params, ctx, {allowed: ['place', 'camera', 'signals', 'chemicals', 'cells', 'sockets', 'walkers', 'clock', 'bloom', 'stops', 'loop', 'mice', 'nails', 'hall']});
  const {check} = b, p = b.params;
  const sec = (value, path) => rt(b.start + check.num(value, path, 0, b.duration));
  const place = p.place === undefined ? 'inside' : check.oneOf(p.place, 'params.place', ['inside', 'hall']);
  const {width, height} = b.canvas;
  let plan;
  if (place === 'hall') {
    for (const key of ['camera', 'signals', 'chemicals', 'cells', 'sockets', 'walkers', 'clock', 'bloom', 'stops', 'loop', 'mice', 'nails']) if (p[key] !== undefined) check.fail(`params.${key}`, 'is for place "inside"');
    const h = check.obj(p.hall ?? {}, 'params.hall', ['wave', 'rows', 'seed', 'pan', 'front']);
    const w = check.obj(h.wave ?? {}, 'params.hall.wave', ['at', 'dur']);
    const wave = {t: w.at === undefined ? rt(b.start + 0.4) : sec(w.at, 'params.hall.wave.at'), dur: w.dur === undefined ? Math.max(0.5, b.duration * 0.7) : check.num(w.dur, 'params.hall.wave.dur', 0.3, 30)};
    plan = {kind: 'body', width, height, t0: b.start, t1: b.end, hall: {wave, rows: h.rows === undefined ? 6 : check.int(h.rows, 'params.hall.rows', 4, 8), pan: h.pan === undefined ? 520 : check.num(h.pan, 'params.hall.pan', 0, 1500), seed: h.seed === undefined ? 1 : check.int(h.seed, 'params.hall.seed', 0, 999), front: h.front === undefined ? 3 : check.int(h.front, 'params.hall.front', 0, 3)}};
    b.events.push({id: `${b.id}-wave`, name: 'wave', time: wave.t, endTime: rt(wave.t + wave.dur), role: 'emphasis'});
  } else {
    if (p.hall !== undefined) check.fail('params.hall', 'is for place "hall"');
    const signals = (p.signals === undefined ? [] : check.arr(p.signals, 'params.signals', 0, 8)).map((raw, i) => {
      const path = `params.signals[${i}]`;
      check.obj(raw, path, ['id', 'kind', 'size', 'pulse', 'path', 'level', 'character', 'mood', 'flag', 'minPx'], ['id', 'path']);
      const kind = raw.kind === undefined ? 'itch' : check.oneOf(raw.kind, `${path}.kind`, KINDS);
      let last = -Infinity;
      const keys = check.arr(raw.path, `${path}.path`, 1, 40).map((k, j) => {
        check.obj(k, `${path}.path[${j}]`, ['at', 'to', 'ease'], ['at', 'to']);
        const t = sec(k.at, `${path}.path[${j}].at`);
        if (t < last) check.fail(`${path}.path[${j}].at`, 'must not be before the key before it');
        last = t;
        return {t, ...stopOf(check, k.to, `${path}.path[${j}].to`), ease: k.ease === undefined ? 'smooth' : check.oneOf(k.ease, `${path}.path[${j}].ease`, EASES)};
      });
      const level = (raw.level === undefined ? [] : check.arr(raw.level, `${path}.level`, 0, 40)).map((k, j) => {
        check.obj(k, `${path}.level[${j}]`, ['at', 'to', 'dur'], ['at', 'to']);
        return {t: sec(k.at, `${path}.level[${j}].at`), v: check.num(k.to, `${path}.level[${j}].to`, 0, 2), d: k.dur === undefined ? 0.3 : check.num(k.dur, `${path}.level[${j}].dur`, 0, 5)};
      }).sort((x, y) => x.t - y.t);
      const character = raw.character === undefined ? false : check.bool(raw.character, `${path}.character`);
      if (character && kind !== 'itch') check.fail(`${path}.character`, 'is for kind "itch"');
      const mood = (raw.mood === undefined ? [] : check.arr(raw.mood, `${path}.mood`, 0, 40)).map((k, j) => {
        check.obj(k, `${path}.mood[${j}]`, ['at', 'to'], ['at', 'to']);
        return {t: sec(k.at, `${path}.mood[${j}].at`), v: check.oneOf(k.to, `${path}.mood[${j}].to`, ITCH_MOODS)};
      }).sort((x, y) => x.t - y.t);
      const flag = (raw.flag === undefined ? [] : check.arr(raw.flag, `${path}.flag`, 0, 4)).map((k, j) => {
        check.obj(k, `${path}.flag[${j}]`, ['at', 'out'], ['at', 'out']);
        return {t: sec(k.at, `${path}.flag[${j}].at`), out: sec(k.out, `${path}.flag[${j}].out`)};
      });
      return {id: check.str(raw.id, `${path}.id`, 24), kind, character, mood, flag, minPx: raw.minPx === undefined ? 0 : check.num(raw.minPx, `${path}.minPx`, 0, 400), size: raw.size === undefined ? (kind === 'pain' ? 1.6 : 1) : check.num(raw.size, `${path}.size`, 0.5, 3),
        pulse: raw.pulse === undefined ? kind === 'itch' : check.bool(raw.pulse, `${path}.pulse`), phase: 0, keys, level};
    });
    const byId = Object.fromEntries(signals.map(s => [s.id, s]));
    if (Object.keys(byId).length !== signals.length) check.fail('params.signals', 'repeats an id');

    const keysOf = (raw, path, max, fallbackDur) => (raw === undefined ? [] : check.arr(raw, path, 0, 24)).map((k, j) => {
      check.obj(k, `${path}[${j}]`, ['at', 'to', 'count', 'dur'], ['at']);
      const v = k.count !== undefined ? check.int(k.count, `${path}[${j}].count`, 0, max) : check.num(k.to, `${path}[${j}].to`, 0, max);
      return {t: sec(k.at, `${path}[${j}].at`), v, d: k.dur === undefined ? fallbackDur : check.num(k.dur, `${path}[${j}].dur`, 0, 10)};
    }).sort((x, y) => x.t - y.t);
    const cells = keysOf(p.cells, 'params.cells', MAST, 0);
    cells.forEach((k, j) => { k.d = 0; k.from = j ? cells[j - 1].v : 0; });
    const sockets = keysOf(p.sockets, 'params.sockets', SOCKETS, 0.6);
    const bloom = keysOf(p.bloom, 'params.bloom', 1.5, 0.6);

    const chems = (p.chemicals === undefined ? [] : check.arr(p.chemicals, 'params.chemicals', 0, 12)).map((raw, i) => {
      const path = `params.chemicals[${i}]`;
      check.obj(raw, path, ['kind', 'at', 'dur', 'from', 'to', 'count', 'size'], ['kind', 'at', 'from', 'to']);
      const look = CHEMICALS[check.oneOf(raw.kind, `${path}.kind`, Object.keys(CHEMICALS))];
      if (raw.from === 'cells' && !cells.length) check.fail(`${path}.from`, '"cells" needs params.cells');
      const from = raw.from === 'cells' ? 'cells' : point(stopOf(check, raw.from, `${path}.from`)).map(rt);
      return {shape: look.shape, color: look.color, size: raw.size === undefined ? look.size : check.num(raw.size, `${path}.size`, 6, 60), t: sec(raw.at, `${path}.at`),
        dur: raw.dur === undefined ? 1.2 : check.num(raw.dur, `${path}.dur`, 0.3, 8), from, to: point(stopOf(check, raw.to, `${path}.to`)).map(rt),
        count: raw.count === undefined ? 10 : check.int(raw.count, `${path}.count`, 1, 40), spread: 260};
    });
    const walkers = (p.walkers === undefined ? [] : check.arr(p.walkers, 'params.walkers', 0, 4)).map((raw, i) => {
      const path = `params.walkers[${i}]`;
      check.obj(raw, path, ['at', 'dur', 'from', 'to'], ['at', 'from', 'to']);
      const a = stopOf(check, raw.from, `${path}.from`), z = stopOf(check, raw.to, `${path}.to`);
      if (a.route !== 'main' || z.route !== 'main') check.fail(path, 'walks on the road: from and to are bite, road:u, gate, spine or brain');
      return {t: sec(raw.at, `${path}.at`), dur: raw.dur === undefined ? 1.2 : check.num(raw.dur, `${path}.dur`, 0.3, 10), d0: a.d, d1: z.d};
    });
    let clock = null;
    if (p.clock !== undefined) {
      const c = check.obj(p.clock, 'params.clock', ['at', 'near', 'ticks', 'ding', 'out'], ['at']);
      const at = point(stopOf(check, c.near ?? 'gate', 'params.clock.near'));
      clock = {t: sec(c.at, 'params.clock.at'), x: rt(at[0] - 320), y: rt(at[1] + 200), r: 110,
        ticks: (c.ticks === undefined ? [] : check.arr(c.ticks, 'params.clock.ticks', 0, 12)).map((v, j) => sec(v, `params.clock.ticks[${j}]`)),
        ding: c.ding === undefined ? null : sec(c.ding, 'params.clock.ding'), out: c.out === undefined ? b.end + 1 : sec(c.out, 'params.clock.out')};
      clock.ticks.forEach((time, j) => b.events.push({id: `${b.id}-tick-${j}`, name: 'tick', time, endTime: rt(time + 0.2), role: 'emphasis'}));
      if (clock.ding !== null) b.events.push({id: `${b.id}-ding`, name: 'ding', time: clock.ding, endTime: rt(clock.ding + 0.5), role: 'emphasis'});
    }
    const stops = (p.stops === undefined ? [] : check.arr(p.stops, 'params.stops', 0, 4)).map((raw, i) => {
      check.obj(raw, `params.stops[${i}]`, ['at', 'out'], ['at', 'out']);
      const t = sec(raw.at, `params.stops[${i}].at`), out = sec(raw.out, `params.stops[${i}].out`);
      if (out <= t) check.fail(`params.stops[${i}].out`, 'must come after at');
      return {t, out};
    });
    let loop = null;
    if (p.loop !== undefined) {
      const l = check.obj(p.loop, 'params.loop', ['at', 'dur', 'out', 'r', 'rider'], ['at']);
      if (l.rider !== undefined && !signals.some(sg => sg.id === l.rider)) check.fail('params.loop.rider', `names no signal: "${l.rider}"`);
      loop = {rider: l.rider ?? null, t: sec(l.at, 'params.loop.at'), dur: l.dur === undefined ? 2.4 : check.num(l.dur, 'params.loop.dur', 0.8, 10), out: l.out === undefined ? b.end + 1 : sec(l.out, 'params.loop.out'), r: l.r === undefined ? 360 : check.num(l.r, 'params.loop.r', 200, 600)};
      b.events.push({id: `${b.id}-loop`, name: 'loop', time: loop.t, endTime: rt(loop.t + loop.dur), role: 'emphasis'});
    }
    const mice = (p.mice === undefined ? [] : check.arr(p.mice, 'params.mice', 0, 4)).map((raw, i) => {
      const path = `params.mice[${i}]`;
      check.obj(raw, path, ['at', 'out', 'near', 'offset', 'size', 'person'], ['at']);
      const at = point(stopOf(check, raw.near ?? 'spine', `${path}.near`));
      const off = raw.offset === undefined ? [-300, 420] : check.arr(raw.offset, `${path}.offset`, 2, 2).map((v, j) => check.num(v, `${path}.offset[${j}]`, -2000, 2000));
      const t = sec(raw.at, `${path}.at`);
      b.events.push({id: `${b.id}-mouse-${i}`, name: 'mouse', time: t, endTime: rt(t + 0.4), role: 'emphasis'});
      return {t, out: raw.out === undefined ? b.end + 1 : sec(raw.out, `${path}.out`), x: rt(at[0] + off[0]), y: rt(at[1] + off[1]), size: raw.size === undefined ? 1 : check.num(raw.size, `${path}.size`, 0.4, 3), ring: '#2a9d96', person: raw.person === undefined ? null : sec(raw.person, `${path}.person`)};
    });
    const nails = (p.nails === undefined ? [] : check.arr(p.nails, 'params.nails', 0, 4)).map((raw, i) => {
      check.obj(raw, `params.nails[${i}]`, ['at', 'dur'], ['at']);
      const t = sec(raw.at, `params.nails[${i}].at`), dur = raw.dur === undefined ? 1.2 : check.num(raw.dur, `params.nails[${i}].dur`, 0.3, 6);
      b.events.push({id: `${b.id}-scratch-${i}`, name: 'scratch', time: t, endTime: rt(t + dur), role: 'emphasis'});
      return {t, dur};
    });
    chems.forEach((c, i) => b.events.push({id: `${b.id}-release-${i}`, name: 'release', time: c.t, endTime: rt(c.t + c.dur), role: 'emphasis'}));
    bloom.forEach((k, i) => { if (k.v > 0) b.events.push({id: `${b.id}-bloom-${i}`, name: 'bloom', time: k.t, endTime: rt(k.t + k.d), role: 'emphasis'}); });

    plan = {kind: 'body', width, height, signals, chems, cells, sockets, bloom, walkers, clock, stops, loop, mice, nails, camera: []};
    // Camera shots: each lands at its at, travel seconds after it sets off.
    const shots = check.arr(p.camera ?? [{at: 0, on: 'ankle'}], 'params.camera', 1, 32);
    let prev = -Infinity;
    plan.camera = shots.map((raw, i) => {
      const path = `params.camera[${i}]`;
      check.obj(raw, path, ['at', 'on', 'zoom', 'frame', 'travel', 'creep'], ['at', 'on']);
      const t = sec(raw.at, `${path}.at`);
      if (t < prev + 0.2) check.fail(`${path}.at`, 'must be at least 0.2 s after the shot before it');
      const on = check.str(raw.on, `${path}.on`, 24);
      const named = PLACES[on] ?? {};
      const travel = raw.travel === undefined ? 0.8 : check.num(raw.travel, `${path}.travel`, 0.1, 6);
      const go = i === 0 ? t : rt(Math.max(prev, t - travel));
      prev = t;
      const frame = raw.frame === undefined ? named.frame ?? [0.5, 0.58] : check.arr(raw.frame, `${path}.frame`, 2, 2).map((v, j) => check.num(v, `${path}.frame[${j}]`, 0, 1));
      const shot = {t, go, zoom: raw.zoom === undefined ? named.zoom ?? 0.9 : check.num(raw.zoom, `${path}.zoom`, 0.05, 4), fx: frame[0], fy: frame[1],
        creep: raw.creep === undefined ? named.creep ?? 0.012 : check.num(raw.creep, `${path}.creep`, 0, 0.1)};
      if (on === 'ankle') shot.outside = true;
      if (byId[on]) shot.signal = byId[on];
      else if (on === 'ankle' || on === 'skin') [shot.x, shot.y] = [0, 0];
      else if (on === 'wide') [shot.x, shot.y] = [0, rt(G.brain[1] / 2)];
      else [shot.x, shot.y] = point(stopOf(check, on, `${path}.on`)).map(rt);
      return shot;
    });
    for (const shot of plan.camera) shot.ta = rt(bodyAmbient(plan, shot.t));
  }
  // The world is the whole frame from its first frame to its last: no fade, so a scene can hand over on an exact frame.
  b.motion.enterFrom = {opacity: 1, x: 0, y: 0, scale: 1};
  b.motion.exitTo = {opacity: 1, x: 0, y: 0, scale: 1};
  const model = b.finish({plan, paint: {[`${b.id}-body`]: plan}});
  model.layout.role = 'media';
  model.layout.rect = {x: 0, y: 0, width, height};
  model.layout.allowOcclusion = ['*'];
  model.layout.live = true;
  return model;
}

function bodyView(model) {
  const {canvas, rect} = model;
  return [el('canvas', `${model.id}-body`, abs(-rect.x, -rect.y, canvas.width, canvas.height), [], {width: canvas.width, height: canvas.height})];
}

function bodyTimeline() {}

export const bodyWorld = {
  id: 'body-world',
  describe: 'A full-frame world inside the body for health explainers, flat and saturated: the skin outside (a raised bite on an ankle) that opens as the camera dives in; a coral landscape of cells round a nerve ending; a long violet nerve road up the leg; a teal switchboard at the spine with lit sockets, a jack and a side line; a magenta brain with a gold reward centre that blooms. Signals travel the routes (a pulsing red itch spark, a big white pain call, a blue calming signal), chemicals drift between places (histamine puffs from mast cells, serotonin drops), a little walker overtakes a crawling signal, a stopwatch ticks, a lab mouse marks a finding made in mice, and a loop of four stations (itch, scratch, pain, serotonin) goes round once. The camera travels through it all without a cut. place "hall" is a lecture hall full of people who start scratching one by one in a wave.',
  params: {
    place: '"inside" (default: the body world) | "hall" (a lecture hall of people scratching in a wave)',
    camera: `[{at, on, zoom?, frame?: the pair x, y from 0 to 1, travel?: seconds, creep?}] 1–32: shots the camera lands on at at, after travelling travel seconds (default 0.8), zooming about the one point that stays put (a dive into the bite is one zoom); on is ankle (the bite filling the frame from outside), skin, wide (the whole road), a stop (${BODY_STOPS}) or a signal id (the camera follows it); zoom (default 0.9, ankle 0.1, skin 1, wide 0.15); frame is where the target sits on screen (default [0.5, 0.58]); creep how much closer the camera comes each second (default 0.012, ankle 0)`,
    signals: `[{id, kind?: itch | pain | calm, size?: 0.5–3, pulse?: boolean, character?: boolean, minPx?: 0–400, mood?: [{at, to: ${ITCH_MOODS.join(' | ')}}], flag?: [{at, out}], path: [{at, to: stop, ease?: smooth | linear | crawl | snap}] 1–40, level?: [{at, to: 0–2, dur?}]}] up to 8: sparks that travel the routes (stops: ${BODY_STOPS}); hidden before their first key; crawl moves in little steps; snap jumps at the key's at; level is brightness (1 normal, 0 gone, above 1 brighter and bigger; dur 0 snaps, for a flicker); an itch spark pulses in three quick beats; character: true makes it the itch creature (eyes, a mouth, tiny feet, about 85 px across, larger on close framings) once the camera is close, still the plain spark from far away, acting out its mood (trudge puffs and sweats, sleep snores Zs, peek opens one eye, delight sparkles); flag holds up a "you are here" flag; minPx (pixels across) keeps the creature at least that big at any zoom, so it reads when it is the subject far away`,
    chemicals: '[{kind: histamine | serotonin, at, dur?, from: cells or a stop, to: stop, count?: 1–40, size?}] up to 12: particles released over dur that drift along a curve and are absorbed at to (histamine as warm puffs, serotonin as blue drops); from "cells" lets them out of the mast cells, which squeeze',
    cells: '[{at, count: 0–12}]: how many mast cells sit round the nerve ending in the skin; new ones pop in one after another',
    sockets: '[{at, count: 0–18, dur?}]: how many sockets on the switchboard are lit',
    walkers: '[{at, dur?, from: stop, to: stop}] up to 4: a little figure walking up the road (overtaking a crawling signal)',
    clock: '{at, near?: stop (default gate), ticks?: [seconds], ding?: seconds, out?}: a stopwatch beside the stop whose hand ticks a step at each tick and rings at ding',
    bloom: '[{at, to: 0–1.5, dur?}]: the brain\'s gold and magenta reward bloom',
    stops: '[{at, out}] up to 4: everything stops (the world greys and holds still) while signals keep their colour',
    loop: '{at, dur?: seconds, out?, r?, rider?: signal id}: a ring round the switchboard with four stations (itch, scratch, pain, serotonin) and a traveller going round once over dur, then held; a rider signal leaves its place and rides the ring itself',
    nails: '[{at, dur?}] up to 4: giant fingernails rake across the patch of skin at the start of the side line (stop site), flashing white at the nerve ending with each stroke',
    mice: '[{at, out?, near?: stop (default spine), offset?: the pair dx, dy in world px, size?, person?: seconds}] up to 4: a small lab mouse in a round badge, for a finding made in mice; person adds a person badge beside it with ≈ (scientists think people are the same)',
    hall: '{wave?: {at, dur}, rows?: 4–8, pan?: px, front?: 0–3, seed?}: place hall only; a lecture hall seen from behind the audience, a lecturer beside a screen with a mosquito on it; people start scratching one after another along the rows from at over dur, each from the one beside, a spark at each as it starts, front people (default 3) sit big in the foreground, cut off by the frame, and the camera tracks pan px along the rows (default 520) to each of them as they start; the lecturer catches it last'
  },
  events: ['release', 'tick', 'ding', 'bloom', 'loop', 'mouse', 'scratch', 'wave'],
  timing: timingRules({rules: ['the world fills the frame from the scene\'s first frame to its last, with no fade, so it hands over on an exact frame', 'a camera shot lands at its at, travel seconds after setting off; between shots it holds and creeps closer', 'every key is seconds from the scene start']}),
  variants: ['default'],
  resolve: bodyResolve, view: bodyView, timeline: bodyTimeline
};

export const BODY_MODULES = [bodyWorld];
