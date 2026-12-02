// Catalogue I, real 3D: hardware-world. One lit three.js world drawn by the
// frame-pure painter in kit/core/world3d.mjs: rounded devices on a grid
// floor with ports along the front and an optional socket on top, cables
// that grow along a curve and plug into a port (legacy ones in copper, live
// ones glowing in the accent), a module that drops into the socket, UI
// cut-out cards that stand in the world (a window, a terminal typing, an
// odometer counter, a document with a highlighted clause) and a camera that
// travels between them without ever stopping. It covers the whole frame, so
// a hardware explainer can run one scene for its whole length with captions
// on top. Registered in kit/core/catalog-h.mjs and listed in WEBGL_MODULES
// (kit/remotion/webgl.ts).

import {timingRules} from './catalog-b-base.mjs';
import {createHBase, mixColor, r2, rt} from './catalog-h-base.mjs';
import {abs, el} from './catalog-h-view.mjs';

const SIZES = Object.freeze({hero: {w: 2.4, h: 0.85, d: 1.7, ports: 4}, small: {w: 1.8, h: 0.7, d: 1.3, ports: 3}});
// Auto layout: the first device at the centre, the rest staggered behind it, left and right.
const SLOTS = Object.freeze([[0, 0], [3.4, -1.6], [-3.4, -1.8], [6.4, -3.4], [-6.4, -3.6], [0, -4.4]]);
const CARD_SIZE = Object.freeze({window: [2.2, 1.4], terminal: [2.2, 1.3], counter: [1.9, 1.25], document: [2, 2.3]});
const DISTANCE = Object.freeze({close: 3, mid: 4.4, wide: 7.2});
const LEGACY = {color: '#d99a58', plug: '#ecd2ae'};
const LINE_TONES = Object.freeze({ok: '#7ee0a4', error: '#ff6b6b', muted: '#8b949e'});
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

const at = 'seconds from scene start';

function deviceOf(b, raw, i, ids) {
  const {check} = b, path = `params.devices[${i}]`;
  check.obj(raw, path, ['id', 'size', 'tone', 'ports', 'label', 'logo', 'socket', 'at', 'x', 'z'], ['id']);
  const id = check.str(raw.id, `${path}.id`, 24);
  if (!/^[a-z][a-z0-9-]*$/.test(id)) check.fail(`${path}.id`, 'must be lowercase letters, digits and hyphens');
  if (ids.has(id)) check.fail(`${path}.id`, `repeats "${id}"`);
  ids.add(id);
  const size = SIZES[raw.size === undefined ? (i === 0 ? 'hero' : 'small') : check.oneOf(raw.size, `${path}.size`, Object.keys(SIZES))];
  const slot = SLOTS[i];
  const tone = raw.tone === undefined ? '#f1f1ec' : raw.tone === 'paper' ? b.colors.paper : b.resolveColor(check.oneOf(raw.tone, `${path}.tone`, ['paper', 'primary', 'accent']), `${path}.tone`, 'paper');
  let logo = null;
  if (raw.logo !== undefined) {
    check.obj(raw.logo, `${path}.logo`, ['tiles', 'text'], []);
    const tiles = raw.logo.tiles === undefined ? [] : check.arr(raw.logo.tiles, `${path}.logo.tiles`, 1, 5).map((c, k) => b.resolveColor(c, `${path}.logo.tiles[${k}]`, 'primary'));
    logo = {tiles, ...(raw.logo.text === undefined ? {} : {text: check.str(raw.logo.text, `${path}.logo.text`, 8), color: mixColor('#ffffff', b.colors.bg, 0.15)})};
  }
  let socket = null;
  if (raw.socket !== undefined) {
    check.obj(raw.socket, `${path}.socket`, ['at', 'host'], ['at']);
    socket = {at: rt(b.start + check.num(raw.socket.at, `${path}.socket.at`, 0, b.duration)), glow: b.colors.accent,
      ...(raw.socket.host === undefined ? {} : {host: check.str(raw.socket.host, `${path}.socket.host`, 32)})};
  }
  return {id, ...size, x: raw.x === undefined ? slot[0] : check.num(raw.x, `${path}.x`, -9, 9), z: raw.z === undefined ? slot[1] : check.num(raw.z, `${path}.z`, -9, 4),
    body: tone, ports: raw.ports === undefined ? size.ports : check.int(raw.ports, `${path}.ports`, 0, 6), portGlow: LEGACY.color,
    at: rt(b.start + (raw.at === undefined ? Math.min(0.2 + i * 0.5, b.duration / 3) : check.num(raw.at, `${path}.at`, 0, b.duration))),
    ...(raw.label === undefined ? {} : {label: check.str(raw.label, `${path}.label`, 18)}), ...(logo ? {logo} : {}), ...(socket ? {socket} : {})};
}

function cableOf(b, raw, i, devices) {
  const {check} = b, path = `params.cables[${i}]`;
  check.obj(raw, path, ['device', 'port', 'top', 'kind', 'from', 'at', 'dur', 'out'], ['device', 'at']);
  const dv = devices.find(d => d.id === raw.device);
  if (!dv) check.fail(`${path}.device`, `names no device (have: ${devices.map(d => d.id).join(', ')})`);
  const top = raw.top === undefined ? false : check.bool(raw.top, `${path}.top`);
  if (top && !dv.socket) check.fail(`${path}.top`, `needs a socket on device "${dv.id}"`);
  const port = top ? -1 : raw.port === undefined ? i % Math.max(1, dv.ports) : check.int(raw.port, `${path}.port`, 0, dv.ports - 1);
  if (!top && dv.ports === 0) check.fail(`${path}.port`, `device "${dv.id}" has no ports`);
  const kind = raw.kind === undefined ? (top ? 'live' : 'legacy') : check.oneOf(raw.kind, `${path}.kind`, ['legacy', 'live']);
  const side = raw.from === undefined ? (top ? 'back' : 'front') : check.oneOf(raw.from, `${path}.from`, ['front', 'left', 'right', 'back']);
  const spread = ((i * 37) % 7 - 3) * 0.9;
  const from = {front: [dv.x + spread, 0.05, dv.z + 7.5], left: [dv.x - 7.5, 0.05, dv.z + 2 + spread * 0.4], right: [dv.x + 7.5, 0.05, dv.z + 2 + spread * 0.4], back: [dv.x + spread, 0.05, dv.z - 7.5]}[side];
  const start = check.num(raw.at, `${path}.at`, 0, b.duration);
  const dur = raw.dur === undefined ? 1.4 : check.num(raw.dur, `${path}.dur`, 0.4, 4);
  const out = raw.out === undefined ? undefined : rt(b.start + check.num(raw.out, `${path}.out`, start + dur, b.duration));
  const look = kind === 'live' ? {color: b.colors.accent, plug: mixColor(b.colors.accent, b.colors.bg, 0.3), glow: true} : LEGACY;
  return {device: dv.id, ...(top ? {top: true, arc: 3} : {port}), from, ...look, at: rt(b.start + start), dur, ...(out === undefined ? {} : {out})};
}

function cardOf(b, raw, i, devices, ids) {
  const {check} = b, path = `params.cards[${i}]`;
  check.obj(raw, path, ['id', 'kind', 'title', 'lines', 'counter', 'near', 'side', 'at', 'out'], ['kind', 'at']);
  const kind = check.oneOf(raw.kind, `${path}.kind`, Object.keys(CARD_SIZE));
  const id = raw.id === undefined ? `card-${i}` : check.str(raw.id, `${path}.id`, 24);
  if (ids.has(id)) check.fail(`${path}.id`, `repeats "${id}"`);
  ids.add(id);
  const start = check.num(raw.at, `${path}.at`, 0, b.duration);
  const near = raw.near === undefined ? devices[0] : devices.find(d => d.id === raw.near);
  if (!near) check.fail(`${path}.near`, `names no device (have: ${devices.map(d => d.id).join(', ')})`);
  const side = raw.side === undefined ? (i % 2 ? 'right' : 'left') : check.oneOf(raw.side, `${path}.side`, ['left', 'right', 'above']);
  const [w, h] = CARD_SIZE[kind];
  const offset = {left: [-(near.w / 2 + w / 2 + 0.2), 1.3, 0.7], right: [near.w / 2 + w / 2 + 0.2, 1.3, 0.7], above: [0, near.h + h / 2 + 0.9, -0.2]}[side];
  const card = {id, kind, title: raw.title === undefined ? '' : check.str(raw.title, `${path}.title`, 28), x: r2(near.x + offset[0]), y: r2(offset[1] + (side === 'above' ? 0 : h / 2 - 0.3)), z: r2(near.z + offset[2]), w, h,
    ry: side === 'left' ? 0.28 : side === 'right' ? -0.28 : 0, at: rt(b.start + start)};
  if (raw.out !== undefined) card.out = rt(b.start + check.num(raw.out, `${path}.out`, start + 0.6, b.duration));
  if (kind === 'counter') {
    check.obj(raw.counter, `${path}.counter`, ['from', 'to', 'label', 'at', 'dur'], ['to']);
    const c = raw.counter, to = check.int(c.to, `${path}.counter.to`, 0, 99999999), from = c.from === undefined ? 0 : check.int(c.from, `${path}.counter.from`, 0, to);
    const cAt = c.at === undefined ? start + 0.4 : check.num(c.at, `${path}.counter.at`, start, b.duration);
    card.counter = {from, to, digits: Math.max(3, String(to).length), label: c.label === undefined ? '' : check.str(c.label, `${path}.counter.label`, 24), at: rt(b.start + cAt), dur: c.dur === undefined ? 2.4 : check.num(c.dur, `${path}.counter.dur`, 0.3, 10)};
  } else {
    const lines = check.arr(raw.lines, `${path}.lines`, 1, 7);
    card.lines = lines.map((line, k) => {
      const lp = `${path}.lines[${k}]`;
      check.obj(line, lp, ['text', 'at', 'tone', 'highlight', 'bold'], ['text']);
      const lineAt = line.at === undefined ? start + 0.35 + k * (kind === 'terminal' ? 0.9 : 0.3) : check.num(line.at, `${lp}.at`, start, b.duration);
      return {text: check.str(line.text, `${lp}.text`, 44), at: rt(b.start + lineAt),
        ...(line.tone === undefined ? {} : {color: LINE_TONES[check.oneOf(line.tone, `${lp}.tone`, Object.keys(LINE_TONES))]}),
        ...(line.highlight === undefined || !check.bool(line.highlight, `${lp}.highlight`) ? {} : {highlight: kind === 'terminal' ? '#3a1416' : mixColor(b.colors.accent, '#ffffff', 0.55)}),
        ...(line.bold === undefined ? {} : {bold: check.bool(line.bold, `${lp}.bold`)})};
    });
  }
  return card;
}

/** A shot's camera key: framing a device, a card or the whole world from a yaw and a distance. */
function shotKey(t, target, distance, yaw, fov, rise = 0.42) {
  const a = yaw * Math.PI / 180;
  return {t: rt(t), pos: [r2(target[0] + Math.sin(a) * distance), r2(target[1] + distance * rise), r2(target[2] + Math.cos(a) * distance)], look: target.map(r2), fov};
}

/** The vertical field of view (three.js's) for a 42° horizontal lens on this canvas: a portrait frame needs a taller one. */
function lensFov(canvas) {
  return r2(2 * Math.atan(Math.tan((42 / 2) * Math.PI / 180) * canvas.height / canvas.width) * 180 / Math.PI);
}

function targetOf(id, devices, cards) {
  if (id === 'wide') {
    const xs = devices.map(d => d.x), zs = devices.map(d => d.z);
    return [(Math.min(...xs) + Math.max(...xs)) / 2, 0.4, (Math.min(...zs) + Math.max(...zs)) / 2];
  }
  const d = devices.find(x => x.id === id);
  if (d) return [d.x, d.h * 0.7, d.z];
  const c = cards.find(x => x.id === id);
  return c ? [c.x * 0.75, c.y * 0.85, c.z] : null;
}

/** The camera: the planner's shots, else one per thing that happens, alternating sides. */
function cameraOf(b, raw, devices, cables, cards) {
  const {check} = b, keys = [], fov = lensFov(b.canvas);
  if (raw !== undefined) {
    check.arr(raw, 'params.camera', 2, 16).forEach((shot, i) => {
      const path = `params.camera[${i}]`;
      check.obj(shot, path, ['at', 'on', 'distance', 'angle'], ['at']);
      const on = shot.on === undefined ? 'wide' : check.str(shot.on, `${path}.on`, 24);
      const target = targetOf(on, devices, cards);
      if (!target) check.fail(`${path}.on`, `names no device or card (or "wide"); got "${on}"`);
      const distance = DISTANCE[shot.distance === undefined ? (on === 'wide' ? 'wide' : 'mid') : check.oneOf(shot.distance, `${path}.distance`, Object.keys(DISTANCE))];
      keys.push(shotKey(b.start + check.num(shot.at, `${path}.at`, 0, b.duration), target, distance, shot.angle === undefined ? (i % 2 ? 24 : -18) : check.num(shot.angle, `${path}.angle`, -75, 75), fov));
    });
  } else {
    // What happens, in order: a device lands, a socket seats, a card appears, a run of plugs.
    const beats = [{t: b.start, on: devices[0].id, distance: DISTANCE.mid}];
    for (const d of devices.slice(1)) beats.push({t: d.at, on: 'wide', distance: DISTANCE.wide});
    for (const d of devices) if (d.socket) beats.push({t: d.socket.at - 0.3, on: d.id, distance: DISTANCE.close});
    for (const c of cards) beats.push({t: c.at, on: c.id, distance: DISTANCE.mid});
    const live = cables.filter(c => c.glow && !c.top);
    if (live.length) beats.push({t: live[0].at, on: 'wide', distance: DISTANCE.wide});
    beats.sort((x, y) => x.t - y.t);
    let side = -1;
    for (const beat of beats) {
      const t = Math.min(b.end - 0.6, Math.max(b.start, beat.t));
      if (keys.length && t - keys[keys.length - 1].t < 1.3) continue;
      keys.push(shotKey(t, targetOf(beat.on, devices, cards), beat.distance, side * (18 + (keys.length % 3) * 8), fov));
      side = -side;
    }
    const last = keys[keys.length - 1];
    keys.push({...last, t: rt(b.end), pos: [r2(last.pos[0] * 0.92), r2(last.pos[1] * 0.92), r2(last.pos[2] * 0.92)]});
  }
  keys.sort((x, y) => x.t - y.t);
  for (let i = 1; i < keys.length; i++) if (keys[i].t - keys[i - 1].t < 0.4) check.fail('params.camera', `shots at ${r2(keys[i - 1].t - b.start)} s and ${r2(keys[i].t - b.start)} s are under 0.4 s apart`);
  return keys;
}

function worldResolve(params, ctx) {
  const b = createHBase('hardware-world', params, ctx, {allowed: ['devices', 'cables', 'cards', 'camera'], required: ['devices']});
  const {check} = b, p = b.params;
  const ids = new Set();
  const devices = check.arr(p.devices, 'params.devices', 1, SLOTS.length).map((raw, i) => deviceOf(b, raw, i, ids));
  const cables = (p.cables === undefined ? [] : check.arr(p.cables, 'params.cables', 0, 16)).map((raw, i) => cableOf(b, raw, i, devices));
  const cards = (p.cards === undefined ? [] : check.arr(p.cards, 'params.cards', 0, 6)).map((raw, i) => cardOf(b, raw, i, devices, ids));
  const camera = cameraOf(b, p.camera, devices, cables, cards);

  for (const d of devices) b.events.push({id: `${b.id}-${d.id}-land`, name: 'build', time: d.at, endTime: rt(d.at + 0.55), role: 'emphasis', cue: 'whoosh-soft'});
  for (const d of devices) if (d.socket) b.events.push({id: `${b.id}-${d.id}-seat`, name: 'seat', time: rt(d.socket.at + 0.45), endTime: rt(d.socket.at + 0.8), role: 'emphasis', cue: 'hit-soft'});
  cables.forEach((c, i) => b.events.push({id: `${b.id}-plug-${i}`, name: 'plug', time: rt(c.at + c.dur), endTime: rt(c.at + c.dur + 0.3), role: 'emphasis', cue: 'hit-soft'}));

  // The world is the background of the frame: it fades in where it starts, never slides.
  b.motion.enterFrom = {opacity: 0, x: 0, y: 0, scale: 1};
  b.motion.exitTo = {opacity: 0, x: 0, y: 0, scale: 1};
  const {width, height} = b.canvas;
  const bg = b.colors.bg;
  const plan = {kind: 'world', width, height, bg: mixColor('#000000', bg, 0.2), haze: mixColor(b.colors.paper, bg, 0.08), floor: mixColor('#ffffff', bg, 0.07), grid: mixColor(b.colors.paper, bg, 0.16),
    font: b.fonts.body, mono: MONO, devices, cables, cards, camera};
  const model = b.finish({plan, paint: {[`${b.id}-world`]: plan}});
  // Full-frame media, like footage: captions and overlays may sit on it, and
  // the camera never rests, so it counts as moving on its own.
  model.layout.role = 'media';
  model.layout.rect = {x: 0, y: 0, width, height};
  model.layout.allowOcclusion = ['*'];
  model.layout.live = true;
  return model;
}

function worldView(model) {
  const {canvas, rect} = model;
  // The canvas covers the whole frame, wherever the module's rect sits; a vignette darkens the edges.
  return [
    el('canvas', `${model.id}-world`, abs(-rect.x, -rect.y, canvas.width, canvas.height), [], {width: canvas.width, height: canvas.height}),
    el('div', `${model.id}-vignette`, abs(-rect.x, -rect.y, canvas.width, canvas.height, {background: 'radial-gradient(ellipse 75% 60% at 50% 48%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)'}))
  ];
}

function worldTimeline() {}

export const hardwareWorld = {
  id: 'hardware-world',
  describe: 'A full-frame lit 3D world for hardware explainers: rounded devices on a dark grid floor with ports along the front and an optional socket on top, cables that run in along a curve and plug into a port (legacy ones in copper, live ones glowing in the accent), a module that drops into the socket, UI cut-out cards standing in the world (a window, a terminal typing, an odometer counter, a document with a highlighted clause), and a camera that travels between them without ever stopping. Built to run one scene for a whole short, captions on top.',
  params: {
    devices: '[{id, size?: hero | small, tone?: paper | primary | accent, ports?: integer 0–6, label?: string ≤ 18, logo?: {tiles?, text?}, socket?: {at, host?}, at?: seconds, x?, z?}] 1–6, required: the devices, the first the hero (centre); label is printed on the floor in front; logo.tiles 1–5 colours and logo.text ≤ 8 are printed on the top; socket: a module drops into the top at its at, host ≤ 32 printed on it',
    cables: '[{device, port?: integer 0–5, top?, kind?: legacy | live, from?: front | left | right | back, at: seconds, dur?: seconds 0.4–4, out?: seconds}] up to 16: each runs in along a curve and plugs into a port (or, top: true, into the device\'s socket); legacy cables are copper, live ones glow in the accent (default legacy, live for top); out unplugs it',
    cards: '[{id?, kind: window | terminal | counter | document, title?: string ≤ 28, lines?, counter?: {to, from?, label?, at?, dur?}, near?, side?: left | right | above, at: seconds, out?: seconds}] up to 6: UI cut-outs standing in the world beside a device (near, default the first); lines (not counter) 1–7 of {text ≤ 44, at?, tone?: ok | error | muted, highlight?, bold?}; a terminal types its lines',
    camera: '[{at: seconds, on?, distance?: close | mid | wide, angle?: number −75–75}] 2–16: shots the camera travels through without stopping; on is a device or card id or "wide"; angle is the yaw in degrees (default: a shot for each landing, socket, card and the first live cable)'
  },
  events: ['build', 'seat', 'plug'],
  timing: timingRules({rules: ['a device drops in over 0.55 s from its at', 'a socket module seats about 0.45 s after its at and its rim glows', 'a cable plugs in at at + dur', 'the camera never rests: between shots it keeps moving, and after the last it creeps forward']}),
  variants: ['default'],
  resolve: worldResolve, view: worldView, timeline: worldTimeline
};

export const HARDWARE_MODULES = [hardwareWorld];
