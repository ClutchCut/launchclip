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
import {streetOf, streetShot} from './street-plan.mjs';
import {mascotOf, pathOf, pathShot, propShot, propsOf} from './path-plan.mjs';
import {WORLD_FALL, worldPortAt} from './world3d.mjs';
import {driftShare} from './grammar.mjs';

const FORMS = Object.freeze({
  box: {sizes: {hero: {w: 2.4, h: 0.85, d: 1.7, ports: 4}, small: {w: 1.8, h: 0.7, d: 1.3, ports: 3}}, body: '#f1f1ec'},
  mini: {w: 0.95, h: 0.36, d: 0.95, ports: 2, body: '#c9ccd1'},
  rack: {w: 1.7, d: 1.3, unit: 0.26, units: 4, body: '#2a2f35'},
  laptop: {w: 2.5, h: 0.14, d: 1.75, ports: 0, body: '#aab2bd'}
});
const LAPTOP = {lid: 1.62, lean: 1.83};
const CHECKOUT = 1.55, AISLES = -21, SHOP = [600, 0, 0];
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
  check.obj(raw, path, ['id', 'form', 'size', 'units', 'tone', 'ports', 'label', 'logo', 'socket', 'screen', 'sticker', 'open', 'glint', 'peel', 'fall', 'shut', 'landed', 'at', 'x', 'z'], ['id']);
  const id = check.str(raw.id, `${path}.id`, 24);
  if (!/^[a-z][a-z0-9-]*$/.test(id)) check.fail(`${path}.id`, 'must be lowercase letters, digits and hyphens');
  if (ids.has(id)) check.fail(`${path}.id`, `repeats "${id}"`);
  ids.add(id);
  const form = raw.form === undefined ? 'box' : check.oneOf(raw.form, `${path}.form`, Object.keys(FORMS));
  if (form !== 'box' && raw.size !== undefined) check.fail(`${path}.size`, 'is for form "box" only');
  if (form !== 'rack' && raw.units !== undefined) check.fail(`${path}.units`, 'is for form "rack" only');
  if ((form === 'rack' || form === 'laptop') && raw.socket !== undefined) check.fail(`${path}.socket`, `a ${form} has no socket on top`);
  if (form !== 'laptop') for (const k of ['screen', 'sticker', 'open', 'glint', 'peel', 'fall', 'shut']) if (raw[k] !== undefined) check.fail(`${path}.${k}`, 'is for form "laptop" only');
  let dims;
  if (form === 'box') dims = FORMS.box.sizes[raw.size === undefined ? (i === 0 ? 'hero' : 'small') : check.oneOf(raw.size, `${path}.size`, Object.keys(FORMS.box.sizes))];
  else if (form === 'laptop') dims = {w: FORMS.laptop.w, h: FORMS.laptop.h, d: FORMS.laptop.d, ports: 0};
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
  const device = {id, form, ...dims, x: raw.x === undefined ? slot[0] : check.num(raw.x, `${path}.x`, -12, 12), z: raw.z === undefined ? slot[1] : check.num(raw.z, `${path}.z`, -12, 6),
    body, ports: raw.ports === undefined ? dims.ports : check.int(raw.ports, `${path}.ports`, 0, form === 'rack' ? dims.units : 6), portGlow: LEGACY.color, led: b.colors.accent,
    at: raw.landed !== undefined && check.bool(raw.landed, `${path}.landed`) ? rt(b.start - 3) : rt(b.start + (raw.at === undefined ? Math.min(0.2 + i * 0.5, b.duration / 3) : check.num(raw.at, `${path}.at`, 0, b.duration))),
    ...(raw.label === undefined ? {} : {label: check.str(raw.label, `${path}.label`, 18)}), ...(logo ? {logo} : {}), ...(socket ? {socket} : {})};
  if (form === 'laptop') Object.assign(device, laptopOf(b, raw, path, device));
  return device;
}

/** What a laptop adds: a lid that opens on a live screen, and a sticker on the palm rest the camera can dive through. */
function laptopOf(b, raw, path, dv) {
  const {check} = b, at = seconds(b, path), s = raw.screen === undefined ? {} : check.obj(raw.screen, `${path}.screen`, ['text', 'to', 'at', 'dur', 'fill', 'label', 'suffix', 'tone', 'bar', 'score', 'warm', 'film', 'done']);
  const screen = {glow: toneColor(b, s.tone, `${path}.screen.tone`, 'accent'), text: s.text === undefined ? '' : check.str(s.text, `${path}.screen.text`, 10), ...(s.label === undefined ? {} : {label: check.str(s.label, `${path}.screen.label`, 24)}),
    ...(s.suffix === undefined ? {} : {suffix: check.str(s.suffix, `${path}.screen.suffix`, 4)}),
    ...(s.to === undefined ? {} : {to: check.num(s.to, `${path}.screen.to`, 0, 1e12), at: at(s.at, 'screen.at', dv.at - b.start + 0.6), dur: s.dur === undefined ? 1.6 : check.num(s.dur, `${path}.screen.dur`, 0.2, 10), fill: s.fill === undefined ? 1 : check.num(s.fill, `${path}.screen.fill`, 0, 1)})};
  if (s.bar !== undefined) screen.bar = check.arr(s.bar, `${path}.screen.bar`, 1, 24).map((k, i) => {
    check.obj(k, `${path}.screen.bar[${i}]`, ['at', 'to', 'dur'], ['to']);
    return {t: at(k.at, `screen.bar[${i}].at`, 0), v: check.num(k.to, `${path}.screen.bar[${i}].to`, 0, 1), dur: k.dur === undefined ? 0.4 : check.num(k.dur, `${path}.screen.bar[${i}].dur`, 0.05, 10)};
  });
  if (s.score !== undefined) {
    check.obj(s.score, `${path}.screen.score`, ['value', 'at', 'out', 'label'], ['value', 'at']);
    screen.score = {value: check.num(s.score.value, `${path}.screen.score.value`, 0, 1e12), t: at(s.score.at, 'screen.score.at'), out: at(s.score.out, 'screen.score.out', b.duration), ...(s.score.label === undefined ? {} : {label: check.str(s.score.label, `${path}.screen.score.label`, 32)})};
  }
  for (const key of ['warm', 'film', 'done']) if (s[key] !== undefined) screen[key] = check.num(s[key], `${path}.screen.${key}`, -20, b.duration) + b.start;
  const sticker = raw.sticker === undefined ? null : check.str(raw.sticker, `${path}.sticker`, 14).split('-');
  return {...LAPTOP, screen, led: screen.glow, open: raw.open === undefined ? rt(dv.at + 0.15) : at(raw.open, 'open'),
    ...(raw.glint === undefined ? {} : {glint: at(raw.glint, 'glint')}), ...(raw.peel === undefined ? {} : {peel: at(raw.peel, 'peel')}), ...(raw.shut === undefined ? {} : {shut: at(raw.shut, 'shut')}), ...(raw.fall === undefined ? {} : {fall: at(raw.fall, 'fall')}), ...(sticker ? {sticker: [sticker[0], sticker.slice(1).join('-')]} : {})};
}

/** Reads a scene-relative time under path into an absolute one. */
function seconds(b, path) {
  return (value, name, fallback) => rt(b.start + (value === undefined ? fallback : b.check.num(value, `${path}.${name}`, 0, b.duration)));
}

/** The progress bar on a laptop's screen: its middle and size in the world. The way into the shop. */
function barOf(d) {
  const up = d.lid * 0.5, out = d.lean - Math.PI / 2;
  return {pos: [d.x, r2(d.h + up * Math.cos(out)), r2(d.z - d.d / 2 + 0.05 - up * Math.sin(out))], tilt: out, w: r2(d.w * 0.95 * 800 / 1024), h: r2(d.w * 0.95 * 84 / 1024), color: d.screen.glow};
}

/** The middle of a laptop lid's top edge, where crowns sit and columns of light start. */
function lidTop(d) { return [d.x, d.h + d.lid * Math.sin(d.lean), d.z - d.d / 2 + d.lid * Math.cos(d.lean)]; }

/** Lanes: groups of checkouts side by side in the shop. */
function lanesOf(b, raw, gap) {
  const {check} = b;
  const lanes = raw.map((r, i) => {
    const path = `params.lanes[${i}]`, at = seconds(b, path);
    check.obj(r, path, ['id', 'count', 'tone', 'queue', 'call', 'opens', 'step', 'speed'], ['id', 'count']);
    const speed = (r.speed === undefined ? [{at: 0, to: 5}] : check.arr(r.speed, `${path}.speed`, 1, 8)).map((k, j) => {
      check.obj(k, `${path}.speed[${j}]`, ['at', 'to'], ['at', 'to']);
      return {t: at(k.at, `speed[${j}].at`), v: check.num(k.to, `${path}.speed[${j}].to`, 0, 60)};
    });
    return {id: check.str(r.id, `${path}.id`, 24), count: check.int(r.count, `${path}.count`, 1, 16), color: toneColor(b, r.tone, `${path}.tone`, i % 2 ? 'accent' : 'primary'), ...(r.call === undefined ? {} : {call: at(r.call, 'call')}), queue: r.queue === undefined ? 10 : check.int(r.queue, `${path}.queue`, 1, 10), opens: at(r.opens, 'opens', 0), step: r.step === undefined ? 0.1 : check.num(r.step, `${path}.step`, 0, 1), speed, pos: [0, 0, 0]};
  });
  const width = lanes.reduce((w, l) => w + l.count * CHECKOUT, 0) + gap * (lanes.length - 1);
  let x = -width / 2;
  for (const l of lanes) { l.pos = [r2(x + l.count * CHECKOUT / 2), 0, 0]; x += l.count * CHECKOUT + gap; }
  return lanes;
}

/** What else is in the shop: code lists by the tills, an errand to a far aisle, and the lights going out. */
function shopOf(b, raw, lanes) {
  const {check} = b, path = 'params.shop', at = seconds(b, path);
  if (!lanes.length) check.fail(path, 'needs lanes');
  check.obj(raw, path, ['lights', 'lists', 'melon', 'errand', 'dark'], []);
  const group = (id, p) => lanes.find(l => l.id === id) ?? check.fail(p, 'names no lanes in the shop');
  const lists = (raw.lists === undefined ? [] : check.arr(raw.lists, `${path}.lists`, 1, 2)).map((d, i) => {
    const lp = `lists[${i}]`;
    check.obj(d, `${path}.${lp}`, ['id', 'lanes', 'rows', 'at', 'fill', 'dur'], ['id', 'lanes', 'rows', 'at']);
    const l = group(d.lanes, `${path}.${lp}.lanes`), side = lanes.indexOf(l) < lanes.length - 1 ? 1 : -1;
    return {id: check.str(d.id, `${path}.${lp}.id`, 24), x: r2(l.pos[0] + side * (l.count * CHECKOUT / 2 + 1.15)), z: 0.6, w: 1.7, pitch: 0.42, rows: check.int(d.rows, `${path}.${lp}.rows`, 1, 24), color: l.color,
      t: at(d.at, `${lp}.at`), fill: at(d.fill, `${lp}.fill`, d.at + 0.35), dur: d.dur === undefined ? 1 : check.num(d.dur, `${path}.${lp}.dur`, 0.2, 6)};
  });
  const span = (key, dur) => (raw[key] === undefined ? {} : {[key]: {t: at(check.obj(raw[key], `${path}.${key}`, key === 'errand' ? ['lanes', 'at'] : ['at', 'dur'], ['at']).at, `${key}.at`), dur: raw[key].dur === undefined ? dur : check.num(raw[key].dur, `${path}.${key}.dur`, 0.1, 12)}});
  const melon = {}, errand = span('errand', 2);
  if (raw.melon !== undefined) {
    check.obj(raw.melon, `${path}.melon`, ['lanes', 'lane', 'at', 'dur', 'wrong'], ['lanes', 'at']);
    const l = group(raw.melon.lanes, `${path}.melon.lanes`), lane = raw.melon.lane === undefined ? 1 : check.int(raw.melon.lane, `${path}.melon.lane`, 1, l.count);
    melon.melon = {x: r2(l.pos[0] + (lane - 0.5 - l.count / 2) * CHECKOUT - 0.35), r: 0.33, t: at(raw.melon.at, 'melon.at'), wrong: at(raw.melon.wrong, 'melon.wrong', raw.melon.at + 0.7), dur: raw.melon.dur === undefined ? 1.1 : check.num(raw.melon.dur, `${path}.melon.dur`, 0.3, 4)};
  }
  if (errand.errand) {
    Object.assign(errand.errand, {x: r2(8 * 4.2 + 2.1), z: AISLES - 4, length: 1.9, speed: 4.8, wall: AISLES - 21, color: group(raw.errand.lanes, `${path}.errand.lanes`).color});
  }
  return {origin: SHOP, pitch: CHECKOUT, aisles: AISLES, lists, ...melon, ...errand, ...span('lights', 0.8), ...span('dark', 1.2)};
}

/** Where a figure or token stands on something named, else null. */
function seatOf(id, kind, {devices, lanes, shop}) {
  const d = devices.find(x => x.id === id);
  if (d) {
    if (d.form !== 'laptop') return [d.x, d.h, d.z];
    const top = lidTop(d);
    return kind === 'badge' ? [r2(d.x - d.w * 0.3), r2(top[1] + 0.06), r2(top[2])] : top.map(r2);
  }
  const l = lanes.find(x => x.id === id);
  if (l) return [SHOP[0] + l.pos[0], 4.4, -1];
  const ls = shop?.lists.find(x => x.id === id);
  return ls ? [SHOP[0] + ls.x, r2(ls.rows * ls.pitch + 1.4), ls.z] : null;
}

function figureOf(b, raw, i, world) {
  const {check} = b, path = `params.figures[${i}]`, at = seconds(b, path);
  check.obj(raw, path, ['id', 'on', 'pin', 'text', 'from', 'to', 'prefix', 'suffix', 'label', 'tone', 'size', 'column', 'at', 'dur', 'even', 'out'], ['at']);
  if ((raw.text === undefined) === (raw.to === undefined)) check.fail(path, 'needs either text or to (a number to count up to)');
  if ((raw.on === undefined) === (raw.pin === undefined)) check.fail(path, 'needs either on (what it stands on) or pin ([x, y] in the frame, 0–1)');
  const pos = raw.pin ? [0, 0, 0] : seatOf(raw.on, 'figure', world);
  if (!pos) check.fail(`${path}.on`, `names nothing to stand on; got "${raw.on}"`);
  const size = raw.size === undefined ? (raw.pin ? 0.8 : 1) : check.num(raw.size, `${path}.size`, 0.1, 8);
  const word = key => (raw[key] === undefined ? {} : {[key]: (check.str(raw[key], `${path}.${key}`, 24), raw[key])});
  return {id: raw.id === undefined ? `figure-${i}` : check.str(raw.id, `${path}.id`, 24), pos, size, color: raw.tone === undefined ? '#ffffff' : toneColor(b, raw.tone, `${path}.tone`), ...word('text'), ...word('prefix'), ...word('suffix'), ...word('label'),
    ...(raw.to === undefined ? {} : {to: check.num(raw.to, `${path}.to`, 0, 1e12), from: raw.from === undefined ? 0 : check.num(raw.from, `${path}.from`, 0, 1e12), even: raw.even === undefined ? false : check.bool(raw.even, `${path}.even`)}),
    ...(raw.pin === undefined ? {} : {pin: check.arr(raw.pin, `${path}.pin`, 2, 2).map((v, k) => check.num(v, `${path}.pin[${k}]`, 0, 1)), wide: size}),
    ...(raw.column === undefined ? {} : {column: check.num(raw.column, `${path}.column`, 0.2, 20), width: 0.55}), t: at(raw.at, 'at'), dur: raw.dur === undefined ? 1 : check.num(raw.dur, `${path}.dur`, 0.1, 12), ...(raw.out === undefined ? {} : {out: at(raw.out, 'out')})};
}

function tokenOf(b, raw, i, world, figures) {
  const {check} = b, path = `params.tokens[${i}]`, at = seconds(b, path);
  check.obj(raw, path, ['id', 'kind', 'text', 'tone', 'size', 'on', 'at', 'moves', 'lose', 'out'], ['id', 'kind', 'on', 'at']);
  const kind = check.oneOf(raw.kind, `${path}.kind`, ['badge', 'crown']), size = raw.size === undefined ? 0.8 : check.num(raw.size, `${path}.size`, 0.2, 4);
  const spot = (id, name, t) => {
    const f = figures.find(x => x.id === id && x.column);
    if (f) return {t, pos: [f.pos[0], r2(f.pos[1] + f.size * 1.15 + 0.1), f.pos[2]], grow: {t: f.t, dur: f.dur, h: f.column}};
    const pos = seatOf(id, kind, world);
    if (!pos) check.fail(`${path}.${name}`, `names nothing to sit on; got "${id}"`);
    return {t, pos};
  };
  const spots = [spot(raw.on, 'on', at(raw.at, 'at'))];
  (raw.moves === undefined ? [] : check.arr(raw.moves, `${path}.moves`, 1, 6)).forEach((m, k) => {
    check.obj(m, `${path}.moves[${k}]`, ['at', 'on'], ['at', 'on']);
    const t = at(m.at, `moves[${k}].at`), last = spots[spots.length - 1].pos;
    spots.push(m.on === 'floor' ? {t, floor: true, spin: kind === 'crown' ? 4.9 : 4.21, pos: [r2(last[0] - 0.15), kind === 'crown' ? 0.42 * size : 0.08, r2(last[2] + (kind === 'crown' ? 2.6 : 1.5))]} : spot(m.on, `moves[${k}].on`, t));
  });
  return {id: check.str(raw.id, `${path}.id`, 24), kind, size, text: raw.text === undefined ? '' : check.str(raw.text, `${path}.text`, 4), color: toneColor(b, raw.tone, `${path}.tone`, 'accent'), spots, ...(raw.lose === undefined ? {} : {lose: at(raw.lose, 'lose')}), ...(raw.out === undefined ? {} : {out: at(raw.out, 'out')})};
}

/** The cinematic camera's shots: each names what it looks at, from where, and lands on its own time. */
function shotsOf(b, raw, world, figures, tokens) {
  const {check} = b, {devices, lanes, shop} = world, fov = lensFov(b.canvas), deg = Math.PI / 180;
  const target = (on, path) => {
    const [id, part] = on.split('.'), d = devices.find(x => x.id === id), l = lanes.find(x => x.id === id), f = figures.find(x => x.id === id), k = tokens.find(x => x.id === id), ls = shop?.lists.find(x => x.id === id), local = p => [r2(p[0] - SHOP[0]), p[1], p[2]];
    // With only a path in the world, wide is the whole road from above.
    if (on === 'wide') return devices.length || !world.path ? {look: targetOf('wide', devices, []).map((v, i) => (i === 1 ? 1 : v)), dist: 8} : pathShot(world.path, 'path');
    const road = pathShot(world.path, on) || propShot(world.props, on);
    if (road) return road;
    if (shop && on === 'shop') return {look: [0, 0, -6], dist: 30, inside: true};
    if (shop && on === 'aisles') return {look: [0, 1, AISLES - 20], dist: 24, inside: true};
    const front = streetShot(world.street, on);
    if (front) return front;
    if (d && part === 'bar') return d.screen?.bar ? {look: barOf(d).pos, dist: 3.26} : check.fail(path, `device "${id}" has no bar on its screen`);
    if (d && part === 'sticker') return d.sticker ? {look: [r2(d.x + d.w * 0.32), d.h, r2(d.z + d.d * 0.27)], dist: 1.3} : check.fail(path, `device "${id}" has no sticker`);
    if (d) return {look: [d.x, d.form === 'laptop' ? 0.9 : d.h * 0.7, d.z], dist: 4.4};
    if (l) return {look: [l.pos[0], 0.8, -2], dist: 14, inside: true};
    if (shop?.melon && on === 'melon') return {look: [shop.melon.x, 1.05, -0.62], dist: 3, inside: true};
    if (shop?.errand && on === 'errand') return {look: [shop.errand.x, 0.2, shop.errand.z], dist: 3.345, inside: true, ride: shop.errand};
    if (ls) return {look: [ls.x, r2(ls.rows * ls.pitch / 2 + 0.7), ls.z], dist: 9, inside: true};
    if (f) return f.pos[0] > SHOP[0] / 2 ? {look: local(f.pos), dist: 10, inside: true} : {look: f.pos, dist: 6, ...(f.column ? {grow: {t: f.t, dur: f.dur, h: f.column}} : {})};
    if (k) return {look: k.spots[0].pos, dist: 3};
    return check.fail(path, `names nothing in the world; got "${on}"`);
  };
  const keys = raw.map((s, i) => {
    const path = `params.camera[${i}]`;
    check.obj(s, path, ['at', 'on', 'distance', 'angle', 'height', 'lens', 'roll', 'offset', 'travel', 'ride', 'creep', 'through'], ['at']);
    const on = s.on === undefined ? 'wide' : check.str(s.on, `${path}.on`, 32), to = target(on, `${path}.on`), o = s.offset === undefined ? [0, 0, 0] : check.arr(s.offset, `${path}.offset`, 3, 3).map((v, k) => check.num(v, `${path}.offset[${k}]`, -80, 80));
    const num = (key, lo, hi, d) => (s[key] === undefined ? d : check.num(s[key], `${path}.${key}`, lo, hi));
    const lens = num('lens', 12, 110, 42), t = rt(b.start + check.num(s.at, `${path}.at`, 0, b.duration));
    return {t, travel: i ? num('travel', 0.03, 4, 0.8) : 0.001, look: to.look.map((v, k) => r2(v + o[k] - (k === 2 && to.ride ? to.ride.speed * Math.max(0, t - to.ride.t) : 0))), dist: typeof s.distance === 'string' ? DISTANCE[check.oneOf(s.distance, `${path}.distance`, Object.keys(DISTANCE))] : num('distance', 0.3, 120, to.dist),
      yaw: num('angle', -180, 180, to.yaw ?? (i % 2 ? 16 : -14)) * deg, rise: num('height', -20, 88, to.rise ?? 18) * deg, fov: lens === 42 ? fov : r2(2 * Math.atan(Math.tan(lens * deg / 2) * b.canvas.height / b.canvas.width) / deg), roll: num('roll', -90, 90, 0) * deg, ride: num('ride', -60, 60, to.ride?.speed ?? 0), ...(s.creep === undefined ? {} : {creep: num('creep', 0, 0.3)}), inside: Boolean(to.inside),
      ...(to.grow ? {grow: to.grow} : {}), ...(to.s === undefined ? {} : {s: to.s, stop: to.stop}), ...(to.set ? {set: true, beside: to.beside} : {}), ...(s.through === undefined ? {} : {through: check.str(s.through, `${path}.through`, 24)})};
  });
  keys.sort((x, y) => x.t - y.t);
  keys.forEach((k, i) => {
    if (!i) return;
    // A move to or from the path or a set turns the short way round.
    if (k.s !== undefined || keys[i - 1].s !== undefined || k.set || keys[i - 1].set) k.yaw = r2(k.yaw - 2 * Math.PI * Math.round((k.yaw - keys[i - 1].yaw) / (2 * Math.PI)));
    k.travel = Math.min(k.travel, r2(k.t - keys[i - 1].t));
    if (k.t - keys[i - 1].t < 0.1) check.fail('params.camera', `two shots land at ${r2(k.t - b.start)} s`);
    if (k.inside === keys[i - 1].inside) return;
    const d = devices.find(x => x.id === k.through && x.screen?.bar), inner = k.inside ? k : keys[i - 1];
    if (!d) check.fail('params.camera', `the shot at ${r2(k.t - b.start)} s moves ${k.inside ? 'into' : 'out of'} the shop: name the laptop whose bar it goes through (through)`);
    // The bar opens just in front of where the camera stands inside.
    const c = Math.cos(inner.rise) * inner.dist;
    k.door = {...barOf(d), scale: 16, to: [r2(inner.look[0] + Math.sin(inner.yaw) * c), r2(inner.look[1] + Math.sin(inner.rise) * inner.dist), r2(inner.look[2] + Math.cos(inner.yaw) * c + 5)]};
    b.events.push({id: `${b.id}-dive-${i}`, name: 'dive', time: rt(k.t - k.travel), endTime: k.t, role: 'emphasis', cue: 'whoosh'});
  });
  return keys;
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

/** Everything the cinematic finish adds to the plan. */
function cinemaOf(b, p, devices) {
  const {check} = b, list = (key, max) => (p[key] === undefined ? [] : check.arr(p[key], `params.${key}`, 1, max));
  const lanes = lanesOf(b, list('lanes', 4), p.shop?.lists ? 4.6 : 2);
  const shop = lanes.length || p.shop !== undefined ? shopOf(b, p.shop ?? {}, lanes) : undefined, street = p.street === undefined ? undefined : streetOf(b, p.street), path = p.path === undefined ? undefined : pathOf(b, p.path), world = {devices, lanes, shop, street, path};
  world.props = propsOf(b, list('props', 48), path);
  world.props.forEach((pr, i) => b.events.push({id: `${b.id}-prop-${i}`, name: 'prop', time: pr.t, endTime: rt(pr.t + 0.5), role: 'emphasis', cue: 'pop-soft'}));
  // A panel's lines tick in (a typed one clicks), and its stamp lands.
  world.props.forEach((pr, i) => pr.panel && [...pr.panel.lines.map((ln, k) => ['line-' + k, ln.t, pr.panel.style === 'type' ? 'tick' : 'pop-soft']), ...(pr.panel.stamp ? [['stamp', pr.panel.stamp.t, 'hit-soft']] : []), ...(pr.panel.pill ? [['pill', pr.panel.pill.t, 'pop-soft']] : [])]
    .forEach(([part, time, cue]) => b.events.push({id: `${b.id}-prop-${i}-${part}`, name: 'prop', time, endTime: rt(time + 0.3), role: 'emphasis', cue})));
  const mascot = p.mascot === undefined ? undefined : mascotOf(b, p.mascot, path);
  const figures = list('figures', 16).map((f, i) => figureOf(b, f, i, world)), tokens = list('tokens', 6).map((k, i) => tokenOf(b, k, i, world, figures));
  const light = list('light', 12).map((c, i) => {
    const path = `params.light[${i}]`;
    check.obj(c, path, ['at', 'to', 'dur', 'on', 'radius'], ['at', 'to']);
    const on = c.on === undefined ? undefined : tokens.findIndex(k => k.id === c.on);
    if (on === -1) check.fail(`${path}.on`, 'names no token');
    return {t: seconds(b, path)(c.at, 'at'), to: check.num(c.to, `${path}.to`, 0, 1.5), dur: c.dur === undefined ? 0.25 : check.num(c.dur, `${path}.dur`, 0.03, 4), ...(on === undefined ? {} : {on, r: c.radius === undefined ? 0.3 : check.num(c.radius, `${path}.radius`, 0.05, 2)})};
  });
  figures.forEach((f, i) => b.events.push({id: `${b.id}-figure-${i}`, name: 'figure', time: f.t, endTime: rt(f.t + 0.3), role: 'emphasis', cue: 'hit-soft'}));
  const camera = shotsOf(b, check.arr(p.camera, 'params.camera', 2, 32), world, figures, tokens);
  // A stop with no time of its own wakes as the camera first lands on it.
  if (path) path.stops.forEach((st, i) => {
    if (st.t === null) st.t = camera.find(k => k.stop === i)?.t ?? null;
    if (st.t !== null) b.events.push({id: `${b.id}-stop-${i}`, name: 'stop', time: st.t, endTime: rt(st.t + 0.3), role: 'emphasis', cue: 'hit-soft'});
  });
  const plate = list('plate', 4).map((pl, i) => {
    const path = `params.plate[${i}]`, at = seconds(b, path);
    check.obj(pl, path, ['at', 'out', 'fadeIn', 'fadeOut', 'swell', 'bars'], ['at', 'bars']);
    const fade = key => (pl[key] === undefined ? {} : {[key]: check.num(pl[key], `${path}.${key}`, 0, 2)});
    return {t: at(pl.at, 'at'), out: at(pl.out, 'out', b.duration), ...fade('fadeIn'), ...fade('fadeOut'), ...(pl.swell === undefined ? {} : {swell: at(pl.swell, 'swell')}),
      bars: check.arr(pl.bars, `${path}.bars`, 1, 3).map((br, k) => {
        const bp = `bars[${k}]`;
        check.obj(br, `${path}.${bp}`, ['to', 'tone', 'y', 'at', 'grow', 'say', 'out', 'value', 'label', 'size'], ['to', 'tone']);
        const t = at(br.at, `${bp}.at`, pl.at);
        return {main: k === 0, v: check.num(br.to, `${path}.${bp}.to`, 0, 1), color: toneColor(b, br.tone, `${path}.${bp}.tone`), y: br.y === undefined ? 1000 : check.int(br.y, `${path}.${bp}.y`, 0, b.canvas.height), t, grow: br.grow === undefined ? 0.8 : check.num(br.grow, `${path}.${bp}.grow`, 0.1, 4), size: br.size === undefined ? 120 : check.num(br.size, `${path}.${bp}.size`, 20, 300),
          ...(br.value === undefined ? {} : {value: check.num(br.value, `${path}.${bp}.value`, 0, 1e12), say: at(br.say, `${bp}.say`, r2(t - b.start))}), ...(br.label === undefined ? {} : {label: check.str(br.label, `${path}.${bp}.label`, 40)}), ...(br.out === undefined ? {} : {out: at(br.out, `${bp}.out`)})};
      })};
  });
  const room = p.room === undefined ? {} : {room: check.oneOf(p.room, 'params.room', ['table'])};
  let photos = {};
  if (p.photos !== undefined) {
    if (!p.room) check.fail('params.photos', 'needs room "table"');
    const ph = check.obj(p.photos, 'params.photos', ['at', 'dur'], ['at']), d = devices.find(x => x.screen?.film !== undefined && x.screen.bar);
    if (!d) check.fail('params.photos', 'needs a laptop whose bar opens into a film: its picture fills the last frame');
    photos = {photos: {t: rt(b.start + check.num(ph.at, 'params.photos.at', 0, b.duration)), dur: ph.dur === undefined ? 4 : check.num(ph.dur, 'params.photos.dur', 1, 30), lands: d.screen.film, from: barOf(d).pos, pitch: 1.96, y: 1.95, lift: 3.6}};
  }
  return {finish: true, start: b.start, ...room, ...photos, ...(plate.length ? {plate} : {}), display: b.fonts.display, lanes, ...(shop ? {shop} : {}), ...(street ? {street} : {}), ...(path ? {path} : {}), ...(world.props.length ? {props: world.props} : {}), ...(mascot ? {mascot} : {}), figures, tokens, light, camera};
}

function worldResolve(params, ctx) {
  const b = createHBase('hardware-world', params, ctx, {allowed: ['devices', 'cables', 'trunks', 'cards', 'camera', 'finish', 'room', 'photos', 'lanes', 'shop', 'figures', 'tokens', 'light', 'plate', 'street', 'path', 'stage', 'props', 'mascot'], required: params?.street === undefined && params?.path === undefined ? ['devices'] : []});
  const {check} = b, p = b.params;
  const ids = new Set();
  const devices = (p.devices === undefined ? [] : check.arr(p.devices, 'params.devices', 1, SLOTS.length)).map((raw, i) => deviceOf(b, raw, i, ids));
  const cables = (p.cables === undefined ? [] : check.arr(p.cables, 'params.cables', 0, 16)).map((raw, i) => cableOf(b, raw, i, devices));
  const junctions = [];
  (p.trunks === undefined ? [] : check.arr(p.trunks, 'params.trunks', 0, 4)).forEach((raw, i) => {
    const trunk = trunkOf(b, raw, i, devices, junctions.length);
    junctions.push(trunk.junction);
    cables.push(...trunk.cables);
  });
  if (cables.length > 40) check.fail('params.trunks', `make ${cables.length} cables with params.cables; keep it to 40`);
  const cards = (p.cards === undefined ? [] : check.arr(p.cards, 'params.cards', 0, 6)).map((raw, i) => cardOf(b, raw, i, devices, ids));
  const finish = p.finish === undefined ? null : check.oneOf(p.finish, 'params.finish', ['cinematic']);
  if (!finish) for (const key of ['room', 'photos', 'lanes', 'shop', 'figures', 'tokens', 'light', 'plate', 'street', 'path', 'props', 'mascot']) if (p[key] !== undefined) check.fail(`params.${key}`, 'needs finish "cinematic"');
  const cinema = finish ? cinemaOf(b, p, devices) : {camera: cameraOf(b, p.camera, devices, cables, cards)};

  for (const d of devices) if (d.at >= b.start) b.events.push({id: `${b.id}-${d.id}-land`, name: 'build', time: rt(d.at + WORLD_FALL), endTime: rt(d.at + WORLD_FALL + 0.4), role: 'emphasis', cue: 'hit-soft'});
  junctions.forEach((j, i) => b.events.push({id: `${b.id}-junction-${i}-land`, name: 'build', time: rt(j.at + WORLD_FALL), endTime: rt(j.at + WORLD_FALL + 0.4), role: 'emphasis', cue: 'hit-soft'}));
  for (const d of devices) if (d.socket) b.events.push({id: `${b.id}-${d.id}-seat`, name: 'seat', time: rt(d.socket.at + 0.45), endTime: rt(d.socket.at + 0.8), role: 'emphasis', cue: 'hit-soft'});
  cables.forEach((c, i) => b.events.push({id: `${b.id}-plug-${i}`, name: 'plug', time: rt(c.at + c.dur), endTime: rt(c.at + c.dur + 0.3), role: 'emphasis', cue: 'hit-soft'}));

  // The world is the background of the frame: it fades in where it starts, never slides.
  b.motion.enterFrom = {opacity: 0, x: 0, y: 0, scale: 1};
  b.motion.exitTo = {opacity: 0, x: 0, y: 0, scale: 1};
  const {width, height} = b.canvas;
  const bg = b.colors.bg, stage = p.stage === undefined ? 'grid' : check.oneOf(p.stage, 'params.stage', ['grid', 'neon']);
  // The neon stage is near-black whatever the brand: a black floor and air, white light, and a wider glow.
  const air = stage === 'neon' ? {bg: '#020202', haze: '#040404', horizon: '#0b0b0b', floor: '#050505', glow: '#ffffff', stage, ...(finish ? {bloom: [0.12, 0.7], grain: 0.035} : {})}
    : {bg: mixColor('#000000', bg, 0.2), haze: mixColor(b.colors.paper, bg, 0.08), horizon: mixColor(mixColor(b.colors.accent, b.colors.paper, 0.35), bg, 0.32), floor: mixColor('#ffffff', bg, 0.07), glow: b.colors.accent};
  const plan = {kind: 'world', width, height, ...air, grid: mixColor(b.colors.paper, bg, 0.2), gridMajor: mixColor(b.colors.accent, bg, 0.3),
    font: b.fonts.body, mono: MONO, devices, junctions, cables, cards, ...cinema};
  // The camera's hand-held sway follows the grammar's drift (a kit with drift "none": no sway); today's plans carry no key.
  const sway = driftShare(ctx?.grammar ?? null);
  if (sway !== 1) plan.drift = sway;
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
    ...(model.content.plan.finish ? [] : [el('div', `${model.id}-vignette`, abs(-rect.x, -rect.y, canvas.width, canvas.height, {background: 'radial-gradient(ellipse 75% 60% at 50% 48%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)'}))])
  ];
}

function worldTimeline() {}

export const hardwareWorld = {
  id: 'hardware-world',
  describe: 'A full-frame lit 3D world for hardware explainers: devices on a dark grid floor under a lit horizon (a rounded box with ports and an optional socket on top, a small aluminium mini, or a rack of units with status lights) that fall in under gravity and send a luminous wave across the grid; cables that run in along a curve and plug into a port with a burst of sparks (legacy ones copper; live ones in the accent, primary ones in the brand primary, power ones amber, all glowing with beads of light running in the direction of flow); trunk cables that split at a junction into a branch per device; a module that drops into a socket; UI cut-out cards standing in the world (a glossy window of rows, a terminal typing, an odometer counter, a document with a highlighted clause, a cutaway of a device\'s insides with data flowing between its parts); and a camera that travels between them without ever stopping. Built to run one scene for a whole short, captions on top. With a path (and the neon stage) it is a world drawn in light: a glowing road in an eight or a ring with numbered stops, one per chapter, the camera pulling up to see the whole road and driving down it to the next stop, with props drawn in light that draw themselves on beside the stops and a pixel mascot in the accent riding the road with the camera.',
  params: {
    devices: '[{id, form?: box | mini | rack | laptop, size?: hero | small, units?: integer 1–8, tone?: paper | primary | accent | #rrggbb, ports?: integer 0–8, label?: string ≤ 18, logo?: {tiles?, text?}, socket?: {at, host?}, screen?: {text?, to?, at?, dur?, fill?, label?, suffix?, tone?, bar?: [{at?, to: 0–1, dur?}], score?: {value, at, out?, label?}, warm?: seconds, film?: seconds, done?: seconds}, sticker?: string ≤ 14, glint?, peel?, fall?, shut?: seconds, open?: seconds, landed?: boolean, at?: seconds, x?, z?}] 1–10, required when there is no street: the devices, the first the centre; size is for a box (default hero first, small after); units is a rack\'s height (one port each); tone colours the body (a brand colour); label is printed on the floor in front; logo.tiles 1–5 colours and logo.text ≤ 8 are printed on the top; socket (box or mini): a module drops into the top at its at, host ≤ 32 printed on it; laptop only: screen (text, or to: a value counting up over a progress bar that ends at fill, 0–1; or bar: a progress bar 1–24 keys move, the camera\'s way into the shop, turning amber and lighting the room at warm, opening into a home film at film, marked DONE until done; a score replaces the percentage), sticker ("name-model" on the palm rest; with finish cinematic it catches the light at glint, lifts an edge at peel, and has slid off onto the table at fall) and open (when the lid opens); landed: already standing when the scene starts',
    cables: '[{device, port?: integer 0–7, top?, kind?: legacy | live | primary | power, from?: front | left | right | back, flow?: in | out | none, at: seconds, dur?: seconds 0.4–4, out?: seconds}] up to 16: each runs in along a curve and plugs into a port (or, top: true, into the device\'s socket); legacy cables are copper, the others glow (live in the accent, primary in the brand primary, power amber) with beads of light running toward the device (flow in, the default) or away from it (out); out unplugs it',
    trunks: '[{to: [device id or {device, port?}] 1–8, kind?: legacy | live | primary | power, from?: left | right | front, flow?: in | out | none, at: seconds, dur?: seconds 0.4–4, split?: {x, z}}] up to 4: one thick cable runs in to a junction (dropped in front of the devices at at, or at split) and splits into a branch per device, each plugging in after the trunk lands (default kind primary)',
    cards: '[{id?, kind: window | terminal | counter | document | cutaway, title?: string ≤ 28, theme?: dark | light, lines?, parts?, counter?: {to, from?, label?, at?, dur?}, near?, side?: left | right | above | front, at: seconds, out?: seconds}] up to 6: UI cut-outs that drop in beside a device (near, default the first); lines (window, terminal, document) 1–7 of {text ≤ 44, at?, tone?: ok | error | muted, highlight?, bold?}; a terminal types its lines (start a command with "$ "); a window shows rows and is dark and glossy unless theme is light; a highlight glows; a cutaway shows parts 2–5 of {label ≤ 16, tone?, highlight?} as chips on a board with data flowing between them, and stands in front of its device (side front)',
    finish: "cinematic: true motion blur, a restrained glow, one grade, and shots that travel fast and land on their own time (camera is then required); room, photos, lanes, shop, figures, tokens, light, plate and street need it",
    room: 'table: a wooden kitchen table at night instead of the grid floor; it warms with a screen\'s warm, and morning comes with its film (finish cinematic)',
    photos: '{at: seconds, dur?: seconds}: ten framed photos on the kitchen wall, a memory for each year from 2017 lighting up in turn over dur; the last frame stays empty until the laptop\'s film starts and its picture lands there (room table)',
    lanes: '[{id, count: integer 1–16, tone?, queue?: integer 1–10, opens?: seconds, step?: seconds, call?: seconds, speed?: [{at, to: 0–60}]}] up to 4: groups of checkouts side by side in a daylight shop inside the world, that open one by one (from opens, step apart) with goods on their belts and queues that move up as people are served; their numbers light up again one by one at call; speed is how fast they work (0: everything stands still)',
    shop: '{lights?: {at, dur?}, lists?: [{id, lanes, rows: integer 1–24, at, fill?, dur?}] up to 2, melon?: {lanes, lane?, at, dur?, wrong?}, errand?: {lanes, at}, dark?: {at, dur?}}: the lights bang on aisle by aisle; code lists beside the checkouts that fill row by row; a melon that rolls up to the scanner and stops at at, so everyone leans out to look, and the till turns red at wrong; someone on a long walk down an aisle to a wall of melons, the queue waiting in a round mirror, with a progress bar at their feet that stays a quarter full (camera on errand keeps up with them); the lights going out',
    street: '{shops: [{id, sign, x, width?, signWidth?, look?: old | new | worn, tills?: integer 1–16, tone?, since?, sinceAt?, sinceOut?, house?, open?, rush?, shutter?, neon?, letters?, bar?, tags?, missing?, lamp?, star?, quiet?, party?, parts?, bulbs?, back?, sinceTone?}] 1–6, dusk?, people?, crowd?, joy?, sky?, tram?}: a street of shops in the evening, each with its name in lit letters over a neon bar, tills and people inside. Everything that changes is keys [{at, to, dur?}]: dusk the sky (0 night, 1 its first sky, 2 its second; sky names them, each dusk, golden, autumn or morning, default dusk then golden), people how many pass by, joy how high the crowd jumps; per shop house the light inside, open how many tills are open, rush people pouring in, shutter 0–1 closed, neon the bar; letters [{at, on: letter indexes, to?, rest?, dur?}] lights letters of the name and bar [{at, from, to}] a stretch of the neon; tags [{letter, text ≤ 8, at, out?, size?, step?, shift?, tone?}] small plates under letters, step 1–9 a large number over the word; parts [{on: [letter indexes], tone}] the colour of what each letter means, the same wherever it lights; look worn is an old shop in autumn rain; bulbs a row of bulbs; back {cables: 1–4, lamps: 1–80} its wall behind, where cables come into the last letter (rush is their current) and feed lamps (house); since a year on a board outside; missing {letter, back?, gone?} leaves the outline of one letter until someone puts it back; lamp {letter, reach?, light: keys} makes a letter light the pavement; star the letter that shines as a big sticker; quiet [letter indexes] letters that rest dimmer than the others; party the time the ribbon is cut at its grand opening (with bunting). crowd [[{at, x, z, dur?, in?}] 1–12] 1–60: one person each, the places they walk to, in: through a door and out of sight. tram {at, dur?, from, to, say: [texts ≤ 6], tone?} rides along with a camera move of the same at and dur, between two x, its texts changing on the way. The camera takes a shop id, or "id.2" for a letter',
    plate: '[{at: seconds, out?, fadeIn?, fadeOut?, swell?, bars: [{to: 0–1, tone, y?, at?, grow?, say?, out?, value?, label?, size?}] 1–3}] up to 4: a flat near-black plate over the world with progress bars in exact colours (the first has a track and is always there), to start or end on the same frame as another scene; swell thickens the first bar until it matches the one on a laptop the camera faces',
    figures: '[{id?, on | pin: [x, y] 0–1, text | to, from?, prefix?, suffix?, label?, tone?, size?, column?: height, at: seconds, dur?, even?, out?}] up to 16: big numbers or words standing on something (a device, lanes or list id) or pinned to the lens; to counts up (even: at a steady rate); column lifts it on a growing column of light',
    tokens: '[{id, kind: badge | crown, text?: string ≤ 4, tone?, size?, on, at: seconds, moves?: [{at, on: id or "floor"}], lose?, out?}] up to 6: small things that drop onto a device or a figure\'s column, hop to another, tip off and fall to the floor, or droop and go dark at lose',
    light: '[{at: seconds, to: 0–1.5, dur?, on?: token id, radius?}] up to 12: the light of the whole world, keeping a pool round one token; to 0 with on leaves that token alone in the dark',
    stage: 'grid (default) | neon: neon is a near-black stage whatever the brand, a matte black floor with no grid, black air, white light and a wider glow, for a world drawn in light',
    path: '{stops: [{label?: string ≤ 10, at?: seconds}] 2–8, shape?: eight | ring, size?: units 3–40 (default 9 wide), width?: units 0.3–3, tone?, at?: seconds, draw?: seconds}: a closed road on the floor in light (finish cinematic), a dark band with two glowing edge lines and a dashed centre, and the stops spaced evenly along it, each a ring on the road and its number (or label) floating above, an outline until the stop wakes and then a filled disc; a stop is dim until it wakes, at its at or when the camera first lands on it; draw reveals the road from its at over that many seconds. The camera takes "path" (the whole road from above) and "stop.N" (counting from 1: above the road just behind the stop, looking the way it runs), and drives the road between two stops; devices are optional with a path',
    props: '[{id?, icon: an icon name (kit/core/icons.mjs ICON_NAMES) | text: string ≤ 6 | panel: {title?: ≤ 24, lines?: 1–6 of {text ≤ 34, at?, mark?: num | check | cross | dot | none, tone?}, style?: list | type | plain, stamp?: {text ≤ 14, at?, tone?}, pill?: {text ≤ 20, at?, tone?}} (a dark card edged in light whose parts build in; may also take an icon), placed by x and z it is a set: faced from the middle outwards, the road dims while the camera is there and the mascot stands beside it; label?: string ≤ 18, near?: "stop.N", side?: left | right | ahead | ahead-left | ahead-right, x?, z?, size?: units 0.2–6 (default 1.2 tall), tone?, at: seconds, out?: seconds}] up to 48 (finish cinematic): outline icons or words in light that stand on the floor and draw themselves on at at (the prop event), beside a stop of the path where its shot frames them (side, default right) or at x and z; a label sits under one; out fades it; the camera takes a prop id for a close look',
    mascot: '{at?: seconds, tone?: (default accent), size?: units 0.2–2 (default 0.5 tall), poses?: [{at, pose: idle | hop | point-left | point-right | cheer | surprised, dur?: seconds (default 1.6)}] up to 32}: the pixel host riding the road (needs path): it stays where the camera looks on the road, hops along while the camera drives, cheers as a stop wakes, idles with a bob and a blink, and takes poses on cue',
    camera: '[{at: seconds, on?, distance?: close | mid | wide | number, angle?: number −180–180}] 2–32 (without finish cinematic: 2–16, distance a word, angle −75–75; with it also height, lens and roll in degrees, distance in units, offset [x, y, z], travel: seconds the move takes, ride: units a second down the lane, creep: the share of its distance it comes closer each second (0.014), and through: the laptop whose progress bar it dives through between the world and the shop; on may also be "shop", "aisles", "melon", "errand", "laptop.bar", "laptop.sticker", or a lanes, list, figure, token or prop id): shots the camera travels through without stopping; on is a device or card id or "wide"; angle is the yaw in degrees (default: a shot for each landing, socket, card and the first live cable)'
  },
  events: ['build', 'seat', 'plug', 'figure', 'dive', 'stop', 'prop'],
  timing: timingRules({rules: ['a device falls for 0.5 s from its at and hits the floor (the build event), with a wave across the grid', 'a socket module seats 0.45 s after its at', 'a cable plugs in at at + dur, with sparks', 'a trunk\'s branches plug in one after another once the trunk lands', 'the camera never rests: between shots it keeps moving, and after the last it creeps forward', 'between two stops of the path the camera drives the road forward; a stop wakes (the stop event) as the camera first lands on it', 'with finish cinematic a shot lands at its at, travel seconds after it sets off']}),
  variants: ['default'],
  resolve: worldResolve, view: worldView, timeline: worldTimeline
};

export const HARDWARE_MODULES = [hardwareWorld];
