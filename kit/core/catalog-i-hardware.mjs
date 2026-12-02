// Catalogue I, real 3D: hardware-world. One lit three.js world drawn by the
// frame-pure painter in kit/core/world3d.mjs: devices on a grid floor (a
// rounded box, a small aluminium mini, or a rack of units) that fall in under
// gravity and send a wave across the grid, cables that grow along a curve and
// plug into a port with a burst of sparks (legacy ones in copper; live,
// primary and power ones glowing, with beads of light running in the
// direction of flow), trunk cables that split at a junction into a branch per
// device, a module that drops into a socket, UI cut-out cards that stand in
// the world (a glossy window, a terminal, an odometer counter, a document, a
// cutaway of a device's insides) and a camera that travels between them
// without ever stopping. It covers the whole frame, so a hardware explainer
// can run one scene for its whole length with captions on top. Registered in
// kit/core/catalog-h.mjs and listed in WEBGL_MODULES (kit/remotion/webgl.ts).

import {timingRules} from './catalog-b-base.mjs';
import {createHBase, mixColor, r2, rt, toneColor} from './catalog-h-base.mjs';
import {abs, el} from './catalog-h-view.mjs';
import {WORLD_FALL, worldPortAt} from './world3d.mjs';

const FORMS = Object.freeze({
  box: {sizes: {hero: {w: 2.4, h: 0.85, d: 1.7, ports: 4}, small: {w: 1.8, h: 0.7, d: 1.3, ports: 3}}, body: '#f1f1ec'},
  mini: {w: 0.95, h: 0.36, d: 0.95, ports: 2, body: '#c9ccd1'},
  rack: {w: 1.7, d: 1.3, unit: 0.26, units: 4, body: '#2a2f35'}
});
// Auto layout: the first device at the centre, the rest staggered behind it, left and right, then in front.
const SLOTS = Object.freeze([[0, 0], [3.4, -1.6], [-3.4, -1.8], [6.4, -3.4], [-6.4, -3.6], [0, -4.4], [3.2, 2.6], [-3.2, 2.6], [9, -1.2], [-9, -1.2]]);
const CARD_SIZE = Object.freeze({window: [2.2, 1.4], terminal: [2.3, 1.35], counter: [1.9, 1.25], document: [2, 2.3], cutaway: [2.4, 2.1]});
const DISTANCE = Object.freeze({close: 3, mid: 4.4, wide: 7.2});
const LEGACY = {color: '#d99a58', plug: '#ecd2ae'};
const POWER = '#ffc53d';
const CABLE_KINDS = ['legacy', 'live', 'primary', 'power'];
const LINE_TONES = Object.freeze({ok: '#7ee0a4', error: '#ff6b6b', muted: '#8b949e'});
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

function deviceOf(b, raw, i, ids) {
  const {check} = b, path = `params.devices[${i}]`;
  check.obj(raw, path, ['id', 'form', 'size', 'units', 'tone', 'ports', 'label', 'logo', 'socket', 'at', 'x', 'z'], ['id']);
  const id = check.str(raw.id, `${path}.id`, 24);
  if (!/^[a-z][a-z0-9-]*$/.test(id)) check.fail(`${path}.id`, 'must be lowercase letters, digits and hyphens');
  if (ids.has(id)) check.fail(`${path}.id`, `repeats "${id}"`);
  ids.add(id);
  const form = raw.form === undefined ? 'box' : check.oneOf(raw.form, `${path}.form`, Object.keys(FORMS));
  if (form !== 'box' && raw.size !== undefined) check.fail(`${path}.size`, 'is for form "box" only');
  if (form !== 'rack' && raw.units !== undefined) check.fail(`${path}.units`, 'is for form "rack" only');
  if (form === 'rack' && raw.socket !== undefined) check.fail(`${path}.socket`, 'a rack has no socket on top');
  let dims;
  if (form === 'box') dims = FORMS.box.sizes[raw.size === undefined ? (i === 0 ? 'hero' : 'small') : check.oneOf(raw.size, `${path}.size`, Object.keys(FORMS.box.sizes))];
  else if (form === 'mini') dims = {w: FORMS.mini.w, h: FORMS.mini.h, d: FORMS.mini.d, ports: FORMS.mini.ports};
  else {
    const units = raw.units === undefined ? FORMS.rack.units : check.int(raw.units, `${path}.units`, 1, 8);
    dims = {w: FORMS.rack.w, h: r2(0.12 + units * FORMS.rack.unit), d: FORMS.rack.d, ports: units, unit: FORMS.rack.unit, units};
  }
  const slot = SLOTS[i];
  const body = raw.tone === undefined ? FORMS[form].body : toneColor(b, raw.tone, `${path}.tone`);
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
  return {id, form, ...dims, x: raw.x === undefined ? slot[0] : check.num(raw.x, `${path}.x`, -12, 12), z: raw.z === undefined ? slot[1] : check.num(raw.z, `${path}.z`, -12, 6),
    body, ports: raw.ports === undefined ? dims.ports : check.int(raw.ports, `${path}.ports`, 0, form === 'rack' ? dims.units : 6), portGlow: LEGACY.color, led: b.colors.accent,
    at: rt(b.start + (raw.at === undefined ? Math.min(0.2 + i * 0.5, b.duration / 3) : check.num(raw.at, `${path}.at`, 0, b.duration))),
    ...(raw.label === undefined ? {} : {label: check.str(raw.label, `${path}.label`, 18)}), ...(logo ? {logo} : {}), ...(socket ? {socket} : {})};
}

/** A cable kind's look: copper legacy, or a glowing live (accent), primary (brand primary) or power (amber) line. */
function cableLook(b, kind) {
  if (kind === 'legacy') return {...LEGACY, radius: 0.045};
  const color = kind === 'live' ? b.colors.accent : kind === 'primary' ? b.colors.primary : POWER;
  return {color, plug: mixColor(color, b.colors.bg, 0.3), glow: true, radius: kind === 'live' ? 0.045 : 0.06};
}

function flowOf(b, raw, path, kind) {
  if (raw === undefined) return kind === 'legacy' ? 'none' : 'in';
  return b.check.oneOf(raw, path, ['in', 'out', 'none']);
}

function cableOf(b, raw, i, devices) {
  const {check} = b, path = `params.cables[${i}]`;
  check.obj(raw, path, ['device', 'port', 'top', 'kind', 'from', 'flow', 'at', 'dur', 'out'], ['device', 'at']);
  const dv = devices.find(d => d.id === raw.device);
  if (!dv) check.fail(`${path}.device`, `names no device (have: ${devices.map(d => d.id).join(', ')})`);
  const top = raw.top === undefined ? false : check.bool(raw.top, `${path}.top`);
  if (top && !dv.socket) check.fail(`${path}.top`, `needs a socket on device "${dv.id}"`);
  if (!top && dv.ports === 0) check.fail(`${path}.port`, `device "${dv.id}" has no ports`);
  const port = top ? -1 : raw.port === undefined ? i % Math.max(1, dv.ports) : check.int(raw.port, `${path}.port`, 0, dv.ports - 1);
  const kind = raw.kind === undefined ? (top ? 'live' : 'legacy') : check.oneOf(raw.kind, `${path}.kind`, CABLE_KINDS);
  const side = raw.from === undefined ? (top ? 'back' : 'front') : check.oneOf(raw.from, `${path}.from`, ['front', 'left', 'right', 'back']);
  const spread = ((i * 37) % 7 - 3) * 0.9;
  const from = {front: [dv.x + spread, 0.05, dv.z + 7.5], left: [dv.x - 7.5, 0.05, dv.z + 2 + spread * 0.4], right: [dv.x + 7.5, 0.05, dv.z + 2 + spread * 0.4], back: [dv.x + spread, 0.05, dv.z - 7.5]}[side];
  const start = check.num(raw.at, `${path}.at`, 0, b.duration);
  const dur = raw.dur === undefined ? 1.4 : check.num(raw.dur, `${path}.dur`, 0.4, 4);
  const out = raw.out === undefined ? undefined : rt(b.start + check.num(raw.out, `${path}.out`, start + dur, b.duration));
  const to = top ? [dv.x, dv.h + 0.45, dv.z - dv.d * 0.16] : worldPortAt(dv, port);
  return {device: dv.id, port, ...(top ? {top: true} : {}), kind, from: from.map(r2), to: to.map(r2), dir: top ? [0, 1, 0] : [0, 0, 1], lead: top ? 1.4 : 0.9, arc: top ? 3 : 1.2,
    ...cableLook(b, kind), flow: flowOf(b, raw.flow, `${path}.flow`, kind), at: rt(b.start + start), dur, ...(out === undefined ? {} : {out})};
}

/**
 * A trunk: one thick cable from off the floor's edge into a junction, which
 * splits it into a branch per device. → {junction, cables}
 */
function trunkOf(b, raw, i, devices, index) {
  const {check} = b, path = `params.trunks[${i}]`;
  check.obj(raw, path, ['kind', 'from', 'to', 'at', 'dur', 'split', 'flow'], ['to', 'at']);
  const kind = raw.kind === undefined ? 'primary' : check.oneOf(raw.kind, `${path}.kind`, CABLE_KINDS);
  const look = cableLook(b, kind), flow = flowOf(b, raw.flow, `${path}.flow`, kind);
  const targets = check.arr(raw.to, `${path}.to`, 1, 8).map((tg, k) => {
    const tp = `${path}.to[${k}]`, ref = typeof tg === 'string' ? {device: tg} : tg;
    check.obj(ref, tp, ['device', 'port'], ['device']);
    const dv = devices.find(d => d.id === ref.device);
    if (!dv) check.fail(`${tp}.device`, `names no device (have: ${devices.map(d => d.id).join(', ')})`);
    if (dv.ports === 0) check.fail(`${tp}.device`, `device "${dv.id}" has no ports`);
    const port = ref.port === undefined ? 0 : check.int(ref.port, `${tp}.port`, 0, dv.ports - 1);
    return {dv, port, end: worldPortAt(dv, port)};
  }).sort((x, y) => x.end[0] - y.end[0]);
  const start = check.num(raw.at, `${path}.at`, 0, b.duration);
  const dur = raw.dur === undefined ? 1.2 : check.num(raw.dur, `${path}.dur`, 0.4, 4);
  const side = raw.from === undefined ? 'left' : check.oneOf(raw.from, `${path}.from`, ['front', 'left', 'right']);
  let x = targets.reduce((s, tg) => s + tg.end[0], 0) / targets.length, z = Math.max(...targets.map(tg => tg.end[2])) + 1.8;
  if (raw.split !== undefined) {
    check.obj(raw.split, `${path}.split`, ['x', 'z'], ['x', 'z']);
    x = check.num(raw.split.x, `${path}.split.x`, -12, 12); z = check.num(raw.split.z, `${path}.split.z`, -12, 8);
  }
  const w = r2(0.4 + 0.16 * targets.length);
  const junction = {x: r2(x), z: r2(z), w, at: rt(b.start + start), color: look.color};
  // The trunk lands on the junction's side facing where it comes from; branches leave from its back.
  const inlet = {left: [[x - w / 2, 0.13, z], [-1, 0, 0]], right: [[x + w / 2, 0.13, z], [1, 0, 0]], front: [[x, 0.13, z + 0.25], [0, 0, 1]]}[side];
  const far = {left: [x - 9, 0.08, z + 1.5], right: [x + 9, 0.08, z + 1.5], front: [x + 1.2, 0.08, z + 9]}[side];
  const trunkAt = start + 0.35, plugged = trunkAt + dur;
  const cables = [{junction: index, kind, from: far.map(r2), to: inlet[0].map(r2), dir: inlet[1], lead: 1.2, arc: 0.5, ...look, radius: 0.09, flow, at: rt(b.start + trunkAt), dur}];
  targets.forEach((tg, k) => {
    const ox = x - w / 2 + (w * (k + 0.5)) / targets.length;
    cables.push({device: tg.dv.id, port: tg.port, kind, from: [r2(ox), 0.13, r2(z - 0.25)], fromDir: [0, 0, -1], to: tg.end.map(r2), dir: [0, 0, 1], lead: 0.6, arc: 0.35, ...look,
      flow, at: rt(b.start + plugged + k * 0.16), dur: 0.9});
  });
  return {junction, cables};
}

function cardOf(b, raw, i, devices, ids) {
  const {check} = b, path = `params.cards[${i}]`;
  check.obj(raw, path, ['id', 'kind', 'title', 'theme', 'lines', 'parts', 'counter', 'near', 'side', 'at', 'out'], ['kind', 'at']);
  const kind = check.oneOf(raw.kind, `${path}.kind`, Object.keys(CARD_SIZE));
  const id = raw.id === undefined ? `card-${i}` : check.str(raw.id, `${path}.id`, 24);
  if (ids.has(id)) check.fail(`${path}.id`, `repeats "${id}"`);
  ids.add(id);
  const start = check.num(raw.at, `${path}.at`, 0, b.duration);
  const near = raw.near === undefined ? devices[0] : devices.find(d => d.id === raw.near);
  if (!near) check.fail(`${path}.near`, `names no device (have: ${devices.map(d => d.id).join(', ')})`);
  const side = raw.side === undefined ? (kind === 'cutaway' ? 'front' : i % 2 ? 'right' : 'left') : check.oneOf(raw.side, `${path}.side`, ['left', 'right', 'above', 'front']);
  if (raw.theme !== undefined && kind !== 'window') check.fail(`${path}.theme`, 'is for a window card only');
  const [w, h] = CARD_SIZE[kind];
  const offset = {left: [-(near.w / 2 + w / 2 + 0.2), 1.3, 0.7], right: [near.w / 2 + w / 2 + 0.2, 1.3, 0.7], above: [0, near.h + h / 2 + 0.9, -0.2], front: [0, near.h + h / 2 + 0.1, near.d / 2 + 1.1]}[side];
  const y = side === 'above' || side === 'front' ? offset[1] : offset[1] + h / 2 - 0.3;
  const card = {id, kind, title: raw.title === undefined ? '' : check.str(raw.title, `${path}.title`, 28), x: r2(near.x + offset[0]), y: r2(y), z: r2(near.z + offset[2]), w, h,
    ry: side === 'left' ? 0.28 : side === 'right' ? -0.28 : 0, at: rt(b.start + start), glow: b.colors.accent,
    ...(kind === 'window' ? {theme: raw.theme === undefined ? 'dark' : check.oneOf(raw.theme, `${path}.theme`, ['dark', 'light'])} : {})};
  if (raw.out !== undefined) card.out = rt(b.start + check.num(raw.out, `${path}.out`, start + 0.6, b.duration));
  if (kind !== 'counter' && raw.counter !== undefined) check.fail(`${path}.counter`, 'is for a counter card only');
  if (kind !== 'cutaway' && raw.parts !== undefined) check.fail(`${path}.parts`, 'is for a cutaway card only');
  if (kind === 'counter') {
    check.obj(raw.counter, `${path}.counter`, ['from', 'to', 'label', 'at', 'dur'], ['to']);
    const c = raw.counter, to = check.int(c.to, `${path}.counter.to`, 0, 99999999), from = c.from === undefined ? 0 : check.int(c.from, `${path}.counter.from`, 0, to);
    const cAt = c.at === undefined ? start + 0.4 : check.num(c.at, `${path}.counter.at`, start, b.duration);
    card.counter = {from, to, digits: Math.max(3, String(to).length), label: c.label === undefined ? '' : check.str(c.label, `${path}.counter.label`, 24), at: rt(b.start + cAt), dur: c.dur === undefined ? 2.4 : check.num(c.dur, `${path}.counter.dur`, 0.3, 10)};
  } else if (kind === 'cutaway') {
    if (raw.lines !== undefined) check.fail(`${path}.lines`, 'a cutaway shows parts, not lines');
    card.parts = check.arr(raw.parts, `${path}.parts`, 2, 5).map((part, k) => {
      const pp = `${path}.parts[${k}]`;
      check.obj(part, pp, ['label', 'tone', 'highlight'], ['label']);
      return {label: check.str(part.label, `${pp}.label`, 16),
        ...(part.tone === undefined ? {} : {color: LINE_TONES[check.oneOf(part.tone, `${pp}.tone`, Object.keys(LINE_TONES))]}),
        ...(part.highlight === undefined ? {} : {highlight: check.bool(part.highlight, `${pp}.highlight`)})};
    });
  } else {
    const lines = check.arr(raw.lines, `${path}.lines`, 1, 7);
    card.lines = lines.map((line, k) => {
      const lp = `${path}.lines[${k}]`;
      check.obj(line, lp, ['text', 'at', 'tone', 'highlight', 'bold'], ['text']);
      const lineAt = line.at === undefined ? start + 0.35 + k * (kind === 'terminal' ? 0.9 : 0.3) : check.num(line.at, `${lp}.at`, start, b.duration);
      const color = line.tone === undefined ? undefined : LINE_TONES[check.oneOf(line.tone, `${lp}.tone`, Object.keys(LINE_TONES))];
      // A highlight glows in the line's own tone (an error glows red), else in the accent.
      return {text: check.str(line.text, `${lp}.text`, 44), at: rt(b.start + lineAt), ...(color ? {color} : {}),
        ...(line.highlight === undefined || !check.bool(line.highlight, `${lp}.highlight`) ? {} : {highlight: color ?? b.colors.accent}),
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
  if (!c) return null;
  // A cutaway is framed head-on (the camera pushes into the device); other cards sit off to a side of the frame.
  return c.kind === 'cutaway' ? [c.x, c.y, c.z] : [c.x * 0.75, c.y * 0.85, c.z];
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
      const head = cards.some(c => c.id === on && c.kind === 'cutaway');
      const room = head ? Math.max(distance, 3.8) : distance;
      keys.push(shotKey(b.start + check.num(shot.at, `${path}.at`, 0, b.duration), target, room, shot.angle === undefined ? (head ? 0 : i % 2 ? 24 : -18) : check.num(shot.angle, `${path}.angle`, -75, 75), fov, head ? 0.12 : 0.42));
    });
  } else {
    // What happens, in order: a device lands, a socket seats, a card appears, a run of plugs.
    const beats = [{t: b.start, on: devices[0].id, distance: DISTANCE.mid}];
    for (const d of devices.slice(1)) beats.push({t: d.at, on: 'wide', distance: DISTANCE.wide});
    for (const d of devices) if (d.socket) beats.push({t: d.socket.at - 0.3, on: d.id, distance: DISTANCE.close});
    for (const c of cards) beats.push({t: c.at, on: c.id, distance: c.kind === 'cutaway' ? DISTANCE.close : DISTANCE.mid});
    const live = cables.filter(c => c.glow && !c.top);
    if (live.length) beats.push({t: live[0].at, on: 'wide', distance: DISTANCE.wide});
    beats.sort((x, y) => x.t - y.t);
    let side = -1;
    for (const beat of beats) {
      const t = Math.min(b.end - 0.6, Math.max(b.start, beat.t));
      if (keys.length && t - keys[keys.length - 1].t < 1.3) continue;
      const head = cards.some(c => c.id === beat.on && c.kind === 'cutaway');
      keys.push(shotKey(t, targetOf(beat.on, devices, cards), head ? Math.max(beat.distance, 3.8) : beat.distance, head ? 0 : side * (18 + (keys.length % 3) * 8), fov, head ? 0.12 : 0.42));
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
  const b = createHBase('hardware-world', params, ctx, {allowed: ['devices', 'cables', 'trunks', 'cards', 'camera'], required: ['devices']});
  const {check} = b, p = b.params;
  const ids = new Set();
  const devices = check.arr(p.devices, 'params.devices', 1, SLOTS.length).map((raw, i) => deviceOf(b, raw, i, ids));
  const cables = (p.cables === undefined ? [] : check.arr(p.cables, 'params.cables', 0, 16)).map((raw, i) => cableOf(b, raw, i, devices));
  const junctions = [];
  (p.trunks === undefined ? [] : check.arr(p.trunks, 'params.trunks', 0, 4)).forEach((raw, i) => {
    const trunk = trunkOf(b, raw, i, devices, junctions.length);
    junctions.push(trunk.junction);
    cables.push(...trunk.cables);
  });
  if (cables.length > 40) check.fail('params.trunks', `make ${cables.length} cables with params.cables; keep it to 40`);
  const cards = (p.cards === undefined ? [] : check.arr(p.cards, 'params.cards', 0, 6)).map((raw, i) => cardOf(b, raw, i, devices, ids));
  const camera = cameraOf(b, p.camera, devices, cables, cards);

  for (const d of devices) b.events.push({id: `${b.id}-${d.id}-land`, name: 'build', time: rt(d.at + WORLD_FALL), endTime: rt(d.at + WORLD_FALL + 0.4), role: 'emphasis', cue: 'hit-soft'});
  junctions.forEach((j, i) => b.events.push({id: `${b.id}-junction-${i}-land`, name: 'build', time: rt(j.at + WORLD_FALL), endTime: rt(j.at + WORLD_FALL + 0.4), role: 'emphasis', cue: 'hit-soft'}));
  for (const d of devices) if (d.socket) b.events.push({id: `${b.id}-${d.id}-seat`, name: 'seat', time: rt(d.socket.at + 0.45), endTime: rt(d.socket.at + 0.8), role: 'emphasis', cue: 'hit-soft'});
  cables.forEach((c, i) => b.events.push({id: `${b.id}-plug-${i}`, name: 'plug', time: rt(c.at + c.dur), endTime: rt(c.at + c.dur + 0.3), role: 'emphasis', cue: 'hit-soft'}));

  // The world is the background of the frame: it fades in where it starts, never slides.
  b.motion.enterFrom = {opacity: 0, x: 0, y: 0, scale: 1};
  b.motion.exitTo = {opacity: 0, x: 0, y: 0, scale: 1};
  const {width, height} = b.canvas;
  const bg = b.colors.bg;
  const plan = {kind: 'world', width, height, bg: mixColor('#000000', bg, 0.2), haze: mixColor(b.colors.paper, bg, 0.08), horizon: mixColor(mixColor(b.colors.accent, b.colors.paper, 0.35), bg, 0.32),
    floor: mixColor('#ffffff', bg, 0.07), grid: mixColor(b.colors.paper, bg, 0.2), gridMajor: mixColor(b.colors.accent, bg, 0.3), glow: b.colors.accent,
    font: b.fonts.body, mono: MONO, devices, junctions, cables, cards, camera};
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
  describe: 'A full-frame lit 3D world for hardware explainers: devices on a dark grid floor under a lit horizon (a rounded box with ports and an optional socket on top, a small aluminium mini, or a rack of units with status lights) that fall in under gravity and send a luminous wave across the grid; cables that run in along a curve and plug into a port with a burst of sparks (legacy ones copper; live ones in the accent, primary ones in the brand primary, power ones amber, all glowing with beads of light running in the direction of flow); trunk cables that split at a junction into a branch per device; a module that drops into a socket; UI cut-out cards standing in the world (a glossy window of rows, a terminal typing, an odometer counter, a document with a highlighted clause, a cutaway of a device\'s insides with data flowing between its parts); and a camera that travels between them without ever stopping. Built to run one scene for a whole short, captions on top.',
  params: {
    devices: '[{id, form?: box | mini | rack, size?: hero | small, units?: integer 1–8, tone?: paper | primary | accent | #rrggbb, ports?: integer 0–8, label?: string ≤ 18, logo?: {tiles?, text?}, socket?: {at, host?}, at?: seconds, x?, z?}] 1–10, required: the devices, the first the centre; size is for a box (default hero first, small after); units is a rack\'s height (one port each); tone colours the body (a brand colour); label is printed on the floor in front; logo.tiles 1–5 colours and logo.text ≤ 8 are printed on the top; socket (box or mini): a module drops into the top at its at, host ≤ 32 printed on it',
    cables: '[{device, port?: integer 0–7, top?, kind?: legacy | live | primary | power, from?: front | left | right | back, flow?: in | out | none, at: seconds, dur?: seconds 0.4–4, out?: seconds}] up to 16: each runs in along a curve and plugs into a port (or, top: true, into the device\'s socket); legacy cables are copper, the others glow (live in the accent, primary in the brand primary, power amber) with beads of light running toward the device (flow in, the default) or away from it (out); out unplugs it',
    trunks: '[{to: [device id or {device, port?}] 1–8, kind?: legacy | live | primary | power, from?: left | right | front, flow?: in | out | none, at: seconds, dur?: seconds 0.4–4, split?: {x, z}}] up to 4: one thick cable runs in to a junction (dropped in front of the devices at at, or at split) and splits into a branch per device, each plugging in after the trunk lands (default kind primary)',
    cards: '[{id?, kind: window | terminal | counter | document | cutaway, title?: string ≤ 28, theme?: dark | light, lines?, parts?, counter?: {to, from?, label?, at?, dur?}, near?, side?: left | right | above | front, at: seconds, out?: seconds}] up to 6: UI cut-outs that drop in beside a device (near, default the first); lines (window, terminal, document) 1–7 of {text ≤ 44, at?, tone?: ok | error | muted, highlight?, bold?}; a terminal types its lines (start a command with "$ "); a window shows rows and is dark and glossy unless theme is light; a highlight glows; a cutaway shows parts 2–5 of {label ≤ 16, tone?, highlight?} as chips on a board with data flowing between them, and stands in front of its device (side front)',
    camera: '[{at: seconds, on?, distance?: close | mid | wide, angle?: number −75–75}] 2–16: shots the camera travels through without stopping; on is a device or card id or "wide"; angle is the yaw in degrees (default: a shot for each landing, socket, card and the first live cable)'
  },
  events: ['build', 'seat', 'plug'],
  timing: timingRules({rules: ['a device falls for 0.5 s from its at and hits the floor (the build event), with a wave across the grid', 'a socket module seats 0.45 s after its at', 'a cable plugs in at at + dur, with sparks', 'a trunk\'s branches plug in one after another once the trunk lands', 'the camera never rests: between shots it keeps moving, and after the last it creeps forward']}),
  variants: ['default'],
  resolve: worldResolve, view: worldView, timeline: worldTimeline
};

export const HARDWARE_MODULES = [hardwareWorld];
