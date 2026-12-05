// The hardware world's street (params.street), checked and turned into the plan world3d-street.mjs draws.

import {r2, rt, toneColor} from './catalog-h-base.mjs';

/** Keys [{at, to, dur}] as {t, v, dur}; the first holds from the start. */
function keysOf(b, raw, path, first) {
  const {check} = b, list = raw === undefined ? [] : check.arr(raw, path, 1, 24).map((k, i) => {
    check.obj(k, `${path}[${i}]`, ['at', 'to', 'dur'], ['at', 'to']);
    return {t: rt(b.start + check.num(k.at, `${path}[${i}].at`, 0, b.duration)), v: check.num(k.to, `${path}[${i}].to`, 0, 24), dur: k.dur === undefined ? 0.5 : check.num(k.dur, `${path}[${i}].dur`, 0.02, 12)};
  });
  return [{t: b.start, v: first, dur: 0}, ...list];
}

function shopOf(b, s, i) {
  const {check} = b, path = `params.street.shops[${i}]`, when = (v, key) => rt(b.start + check.num(v, `${path}.${key}`, 0, b.duration));
  check.obj(s, path, ['id', 'sign', 'x', 'width', 'tills', 'look', 'tone', 'since', 'sinceAt', 'sinceOut', 'tags', 'house', 'open', 'rush', 'shutter', 'neon', 'bar', 'letters', 'missing', 'lamp', 'signWidth'], ['id', 'sign', 'x']);
  const sign = check.str(s.sign, `${path}.sign`, 14), size = Array.from(sign).length, place = (v, key) => check.int(v, `${path}.${key}`, 0, size - 1), tills = s.tills === undefined ? 4 : check.int(s.tills, `${path}.tills`, 1, 16);
  // Each letter has its own keys: a step lights the letters it names and takes the rest to its rest.
  const letters = Array.from({length: size}, () => [{t: b.start, v: 0, dur: 0}]), from = [{t: b.start, v: 0, dur: 0}], to = [{t: b.start, v: 0.25, dur: 0}];
  (s.letters === undefined ? [] : check.arr(s.letters, `${path}.letters`, 1, 24)).forEach((k, j) => {
    const at = `letters[${j}]`;
    check.obj(k, `${path}.${at}`, ['at', 'on', 'to', 'rest', 'dur'], ['at', 'on']);
    const on = check.arr(k.on, `${path}.${at}.on`, 0, size).map((v, q) => place(v, `${at}.on[${q}]`)), num = (key, d) => (k[key] === undefined ? d : check.num(k[key], `${path}.${at}.${key}`, 0.02 * (key === 'dur'), 4));
    letters.forEach((list, c) => list.push({t: when(k.at, `${at}.at`), v: on.includes(c) ? num('to', 1) : num('rest', 0.2), dur: num('dur', 0.4)}));
  });
  (s.bar === undefined ? [] : check.arr(s.bar, `${path}.bar`, 1, 24)).forEach((k, j) => {
    const at = `bar[${j}]`;
    check.obj(k, `${path}.${at}`, ['at', 'from', 'to', 'dur'], ['at', 'from', 'to']);
    for (const [list, key] of [[from, 'from'], [to, 'to']]) list.push({t: when(k.at, `${at}.at`), v: check.num(k[key], `${path}.${at}.${key}`, 0, 1), dur: k.dur === undefined ? 0.5 : check.num(k.dur, `${path}.${at}.dur`, 0.02, 4)});
  });
  const tags = (s.tags === undefined ? [] : check.arr(s.tags, `${path}.tags`, 1, 8)).map((k, j) => {
    const at = `tags[${j}]`;
    check.obj(k, `${path}.${at}`, ['letter', 'text', 'at', 'out', 'size'], ['letter', 'text', 'at']);
    return {i: place(k.letter, `${at}.letter`), text: check.str(k.text, `${path}.${at}.text`, 8), t: when(k.at, `${at}.at`), out: when(k.out ?? b.duration, `${at}.out`), size: k.size === undefined ? 0.7 : check.num(k.size, `${path}.${at}.size`, 0.3, 2)};
  });
  const m = s.missing === undefined ? null : check.obj(s.missing, `${path}.missing`, ['letter', 'back', 'gone'], ['letter']), l = s.lamp === undefined ? null : check.obj(s.lamp, `${path}.lamp`, ['letter', 'reach', 'light'], ['letter', 'light']);
  return {id: check.str(s.id, `${path}.id`, 24), sign, x: check.num(s.x, `${path}.x`, -70, 70), w: s.width === undefined ? 9.6 : check.num(s.width, `${path}.width`, 3, 20), sw: s.signWidth === undefined ? 8 : check.num(s.signWidth, `${path}.signWidth`, 2, 16), tills,
    old: s.look === undefined ? false : check.oneOf(s.look, `${path}.look`, ['old', 'new']) === 'old', color: toneColor(b, s.tone, `${path}.tone`, 'primary'),
    ...(s.since === undefined ? {} : {since: check.str(s.since, `${path}.since`, 14), sinceAt: when(s.sinceAt ?? 0, 'sinceAt'), sinceOut: when(s.sinceOut ?? b.duration, 'sinceOut')}),
    house: keysOf(b, s.house, `${path}.house`, 0), open: keysOf(b, s.open, `${path}.open`, 0), rush: keysOf(b, s.rush, `${path}.rush`, 0), neon: keysOf(b, s.neon, `${path}.neon`, 0), ...(s.shutter === undefined ? {} : {shutter: keysOf(b, s.shutter, `${path}.shutter`, 0.55)}), letters, from, to, tags,
    ...(m ? {missing: {i: place(m.letter, 'missing.letter'), ...(m.back === undefined ? {} : {back: when(m.back, 'missing.back'), gone: when(m.gone ?? b.duration, 'missing.gone')})}} : {}),
    ...(l ? {lamp: {i: place(l.letter, 'lamp.letter'), reach: l.reach === undefined ? 2 : check.num(l.reach, `${path}.lamp.reach`, 0.5, 12), keys: keysOf(b, l.light, `${path}.lamp.light`, 0)}} : {})};
}

/** params.street → the plan's street. */
export function streetOf(b, raw) {
  const {check} = b;
  check.obj(raw, 'params.street', ['shops', 'dusk', 'people'], ['shops']);
  return {mono: b.fonts.meta, shops: check.arr(raw.shops, 'params.street.shops', 1, 6).map((s, i) => shopOf(b, s, i)), dusk: keysOf(b, raw.dusk, 'params.street.dusk', 0), people: keysOf(b, raw.people, 'params.street.people', 0.7)};
}

/** What the camera sees of a shop ("id": its whole front, the bar 800 px wide) or of a letter of its name ("id.3"). */
export function streetShot(street, on) {
  const [id, part] = on.split('.'), s = street?.shops.find(x => x.id === id);
  if (!s) return null;
  const n = Array.from(s.sign).length, i = Number(part);
  return part === undefined ? {look: [s.x, 4.48, 0.25], dist: 14.07} : i < n ? {look: [r2(s.x + ((i + 0.5) / n - 0.5) * s.sw), 4.8, 0.25], dist: 5} : null;
}
