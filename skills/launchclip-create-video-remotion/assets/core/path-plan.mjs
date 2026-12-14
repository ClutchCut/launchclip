// The hardware world's path (params.path): a closed road on the floor with numbered stops,
// checked and turned into the plan world3d-path.mjs draws. The road is sampled here, once, as
// a polyline with its running length, so the painter and the camera read the same road through
// one function (lwPathAt in world3d-path.mjs) without a curve library.

import {r2, rt, toneColor} from './catalog-h-base.mjs';
import {lwPathAt as pathAt} from './world3d-path.mjs';
import {iconPath} from './icons.mjs';

export const PATH_SHAPES = Object.freeze(['eight', 'ring']);
const SAMPLES = 240;

/** The shape's outline, centred on the origin and `size` units wide: x across, z into the frame. */
function outline(shape, size) {
  const a = size / 2;
  return Array.from({length: SAMPLES}, (_, i) => {
    const u = (i / SAMPLES) * 2 * Math.PI;
    // A lemniscate of Bernoulli lies on its side like the infinity sign; a ring is an ellipse half as deep as it is wide.
    if (shape === 'eight') { const d = 1 + Math.sin(u) ** 2; return [a * Math.cos(u) / d, a * Math.sin(u) * Math.cos(u) / d * 1.5]; }
    return [a * Math.cos(u), a * 0.55 * Math.sin(u)];
  });
}

/** params.path → the plan's path: points [x, z], running length per point, the total, and its stops. */
export function pathOf(b, raw) {
  const {check} = b, at = (v, key) => rt(b.start + check.num(v, `params.path.${key}`, 0, b.duration));
  check.obj(raw, 'params.path', ['shape', 'size', 'stops', 'tone', 'at', 'draw', 'width'], ['stops']);
  const shape = raw.shape === undefined ? 'eight' : check.oneOf(raw.shape, 'params.path.shape', PATH_SHAPES);
  const size = raw.size === undefined ? 9 : check.num(raw.size, 'params.path.size', 3, 40);
  const pts = outline(shape, size).map(p => p.map(r2)), len = [0];
  for (let i = 1; i <= SAMPLES; i++) { const p = pts[i % SAMPLES], q = pts[i - 1]; len.push(r2(len[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1]))); }
  const total = len[SAMPLES];
  const stops = check.arr(raw.stops, 'params.path.stops', 2, 8).map((s, i) => {
    const path = `params.path.stops[${i}]`;
    check.obj(s, path, ['label', 'at'], []);
    // Evenly spaced along the road, starting an eighth of the way round so no stop sits on the eight's crossing.
    const d = r2(total * ((i + 0.5) / raw.stops.length)), p = pathAt({pts, len, total}, d);
    return {s: d, pos: [r2(p.x), 0, r2(p.z)], label: s.label === undefined ? String(i + 1) : check.str(s.label, `${path}.label`, 10), t: s.at === undefined ? null : rt(b.start + check.num(s.at, `${path}.at`, 0, b.duration))};
  });
  return {shape, size, pts, len, total, stops, width: raw.width === undefined ? 0.9 : check.num(raw.width, 'params.path.width', 0.3, 3),
    color: toneColor(b, raw.tone, 'params.path.tone', 'paper'), t: raw.at === undefined ? b.start : at(raw.at, 'at'), draw: raw.draw === undefined ? 0 : check.num(raw.draw, 'params.path.draw', 0, 12)};
}

/**
 * What the camera sees of the path: "path", the whole road from above; "stop.N" (counting from 1, as the
 * stops are numbered), above the road just behind stop N, looking the way the road runs.
 */
export function pathShot(path, on) {
  if (!path) return null;
  // Far enough back that the whole road fits across the lens's 42° horizontal view, with a margin.
  if (on === 'path') return {look: [0, 0, 0], dist: r2(path.size * 1.75), rise: 66, yaw: 0};
  const [id, part] = on.split('.'), stop = id === 'stop' ? path.stops[Number(part) - 1] : null;
  if (!stop) return null;
  const p = pathAt(path, stop.s);
  return {look: [stop.pos[0], 0.45, stop.pos[2]], dist: 4.6, rise: 30, yaw: r2(Math.atan2(-p.tx, -p.tz) * 180 / Math.PI), s: stop.s, stop: Number(part) - 1};
}

// Props drawn in light (params.props): outline icons or words that stand on the floor and draw themselves
// on, beside a stop of the road or at a spot of their own. The plan carries each icon's path data, so the
// painter draws it without the icon table.
export const PROP_SIDES = Object.freeze(['left', 'right', 'ahead', 'ahead-left', 'ahead-right']);
// [forward along the road, to its right] in units from the stop, inside the stop shot's frame.
const SIDE = {left: [0.15, -1.15], right: [0.15, 1.15], ahead: [1.3, 0], 'ahead-left': [0.9, -1.05], 'ahead-right': [0.9, 1.05]};

export const PANEL_STYLES = Object.freeze(['list', 'type', 'plain']);
export const PANEL_MARKS = Object.freeze(['num', 'check', 'cross', 'dot', 'none']);

/** A prop's panel: a dark card edged in light whose title, lines, stamp and pill build in at their own times. */
function panelOf(b, raw, p, t) {
  const {check} = b, sec = (v, key, d) => (v === undefined ? d : rt(b.start + check.num(v, `${p}.${key}`, r2(t - b.start), b.duration)));
  check.obj(raw, p, ['title', 'lines', 'style', 'stamp', 'pill'], []);
  const style = raw.style === undefined ? 'list' : check.oneOf(raw.style, `${p}.style`, PANEL_STYLES);
  let next = rt(t + 0.5);
  const lines = (raw.lines === undefined ? [] : check.arr(raw.lines, `${p}.lines`, 1, 6)).map((ln, k) => {
    const lp = `${p}.lines[${k}]`;
    check.obj(ln, lp, ['text', 'at', 'mark', 'tone'], ['text']);
    const text = check.str(ln.text, `${lp}.text`, 34), at = sec(ln.at, `lines[${k}].at`, next);
    // A typed line takes as long as its letters; the next one starts after it, unless it has a time of its own.
    const dur = style === 'type' ? r2(Math.min(1.6, 0.15 + text.length * 0.035)) : 0.3;
    next = rt(at + dur + 0.25);
    return {text, t: at, dur, mark: ln.mark === undefined ? (style === 'list' ? 'num' : 'none') : check.oneOf(ln.mark, `${lp}.mark`, PANEL_MARKS), ...(ln.tone === undefined ? {} : {color: toneColor(b, ln.tone, `${lp}.tone`)})};
  });
  const badge = (key, max, tone) => {
    if (raw[key] === undefined) return {};
    const r = check.obj(raw[key], `${p}.${key}`, ['text', 'at', 'tone'], ['text']);
    return {[key]: {text: check.str(r.text, `${p}.${key}.text`, max), t: sec(r.at, `${key}.at`, next), color: toneColor(b, r.tone, `${p}.${key}.tone`, tone)}};
  };
  return {style, title: raw.title === undefined ? '' : check.str(raw.title, `${p}.title`, 24), lines, ...badge('stamp', 14, 'accent'), ...badge('pill', 20, 'accent')};
}

/**
 * params.props → [{id, d | text | panel, label, pos, size, color, t, out, yaw, free}]: each stands at its pos, upright.
 * One placed by x and z (free) is a set of its own off the road: the camera faces it from the road's side, so the
 * road is behind the lens, and the road fades while the camera is there (lwPathSet).
 */
export function propsOf(b, list, path) {
  const {check} = b, ids = new Set();
  return list.map((raw, i) => {
    const p = `params.props[${i}]`;
    check.obj(raw, p, ['id', 'icon', 'text', 'label', 'near', 'side', 'x', 'z', 'size', 'tone', 'at', 'out', 'panel'], ['at']);
    if (raw.icon !== undefined && raw.text !== undefined) check.fail(p, 'takes an icon or a text, not both');
    if (raw.icon === undefined && raw.text === undefined && raw.panel === undefined) check.fail(p, 'needs an icon, a text or a panel');
    if (raw.text !== undefined && raw.panel !== undefined) check.fail(`${p}.panel`, 'takes no text: give the panel a title');
    let d = null;
    if (raw.icon !== undefined) { try { d = iconPath(check.str(raw.icon, `${p}.icon`, 40)); } catch (e) { check.fail(`${p}.icon`, e.message); } }
    const id = raw.id === undefined ? `prop${i + 1}` : check.str(raw.id, `${p}.id`, 24);
    if (ids.has(id)) check.fail(`${p}.id`, `"${id}" is used twice`);
    ids.add(id);
    let x, z, yaw = 0;
    if (raw.near !== undefined) {
      const shot = pathShot(path, check.str(raw.near, `${p}.near`, 12));
      if (!shot || shot.s === undefined) check.fail(`${p}.near`, `names no stop of the path ("stop.N"); got "${raw.near}"`);
      const [f, r] = SIDE[raw.side === undefined ? 'right' : check.oneOf(raw.side, `${p}.side`, PROP_SIDES)], q = pathAt(path, shot.s);
      // The stop shot looks along the road (tx, tz), so the frame's right is (-tz, tx).
      x = path.stops[shot.stop].pos[0] + q.tx * f - q.tz * r; z = path.stops[shot.stop].pos[2] + q.tz * f + q.tx * r; yaw = shot.yaw;
    } else {
      if (raw.x === undefined || raw.z === undefined) check.fail(p, 'needs near (a stop) or x and z');
      x = check.num(raw.x, `${p}.x`, -30, 30); z = check.num(raw.z, `${p}.z`, -30, 30);
      // Faced from the middle of the world outwards.
      yaw = Math.hypot(x, z) > 0.5 ? r2(Math.atan2(-x, -z) * 180 / Math.PI) : 0;
    }
    const t = rt(b.start + check.num(raw.at, `${p}.at`, 0, b.duration));
    return {id, d, text: raw.text === undefined ? null : check.str(raw.text, `${p}.text`, 6), label: raw.label === undefined ? null : check.str(raw.label, `${p}.label`, 18),
      pos: [r2(x), 0, r2(z)], size: raw.size === undefined ? 1.2 : check.num(raw.size, `${p}.size`, 0.2, 6), color: toneColor(b, raw.tone, `${p}.tone`, 'paper'), t,
      ...(raw.out === undefined ? {} : {out: rt(b.start + check.num(raw.out, `${p}.out`, r2(t - b.start) + 0.3, b.duration))}), yaw,
      ...(raw.near === undefined ? {free: true} : {}), ...(raw.panel === undefined ? {} : {panel: panelOf(b, raw.panel, `${p}.panel`, t)})};
  });
}

/**
 * What the camera sees of a prop (a panel is framed high, so the captions under it fall on black): close and a little above, facing it from the road's side. A free prop is a set:
 * its shot carries set (the road fades) and beside, the spot at its front left where the mascot stands.
 */
export function propShot(props, on) {
  const pr = (props || []).find(x => x.id === on);
  if (!pr) return null;
  const a = pr.yaw * Math.PI / 180, out = pr.size * 0.42, near = 0.25;
  // The camera stands at look + (sin, cos) of its yaw, so the frame's left is (-cos, sin); the mascot stands at the card's front left corner.
  const set = pr.free ? {set: true, beside: [r2(pr.pos[0] - Math.cos(a) * out + Math.sin(a) * near), r2(pr.pos[2] + Math.sin(a) * out + Math.cos(a) * near)]} : {};
  return {look: [pr.pos[0], r2(pr.size * (pr.panel ? 0.5 : 0.55)), pr.pos[2]], dist: r2(Math.max(2.2, pr.size * (pr.panel ? 2 : 3.4))), rise: pr.panel ? 6 : 14, yaw: pr.yaw, ...set};
}

// The mascot (params.mascot): the pixel host (ui-host.mjs) riding the road with the camera, in the accent.
export const MASCOT_POSES = Object.freeze(['idle', 'hop', 'point-left', 'point-right', 'cheer', 'surprised']);

/** params.mascot → {t, color, size, poses: [{t, pose, until}]}. */
export function mascotOf(b, raw, path) {
  const {check} = b;
  check.obj(raw, 'params.mascot', ['at', 'tone', 'size', 'poses'], []);
  if (!path) check.fail('params.mascot', 'rides the road: needs params.path');
  const sec = (v, key, d) => (v === undefined ? d : rt(b.start + check.num(v, `params.mascot.${key}`, 0, b.duration)));
  const poses = (raw.poses === undefined ? [] : check.arr(raw.poses, 'params.mascot.poses', 1, 32)).map((m, i) => {
    const p = `params.mascot.poses[${i}]`;
    check.obj(m, p, ['at', 'pose', 'dur'], ['at', 'pose']);
    const t = sec(m.at, `poses[${i}].at`);
    return {t, pose: check.oneOf(m.pose, `${p}.pose`, MASCOT_POSES), until: rt(t + (m.dur === undefined ? 1.6 : check.num(m.dur, `${p}.dur`, 0.2, 30)))};
  });
  return {t: sec(raw.at, 'at', b.start), color: toneColor(b, raw.tone, 'params.mascot.tone', 'accent'), size: raw.size === undefined ? 0.5 : check.num(raw.size, 'params.mascot.size', 0.2, 2), poses};
}
