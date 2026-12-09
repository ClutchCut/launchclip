// toon-world sets (catalog-i-toon.mjs): the place a toon-world scene stands
// in, built from a small vocabulary of parts the painter (world3d-toon.mjs
// lwToonSet) draws. A set is laid out here, once, from its params and a seed:
//
//   ground   textured patches (sand, gravel, grass, planks, tile, water)
//   parts    boxes, layered rock, cylinders, cones, balls, one-sided walls
//   scatter  instanced dressing: pebbles, tufts, chips, foam, or a row (sleepers, posts)
//   glows    accent lights: an emissive bulb with a halo and a pool on the floor
//   shafts   light shafts: soft additive cones (a window's light, a lamp's beam)
//   smoke    puffs that rise and fade, a closed-form function of t
//   light    the time of day: sky, sun, fill, haze (fog) and shadow reach
//
// A set has spots: places in one world, SPOT_GAP apart along x, each with its
// own landmark, so a scene can stand its cast at one and the camera can pull
// out and travel to the next. "street" is the code-built town (townOf).

const SPOT_GAP = 18;
export const SET_PLACES = Object.freeze(['street', 'room', 'canyon', 'railway', 'sea']);
export const SET_TIMES = Object.freeze(['day', 'golden', 'dusk', 'night']);
export const SET_DRESSING = Object.freeze(['sparse', 'some', 'dense']);
export const SET_PARAM = `{place: ${SET_PLACES.join(' | ')}, spots?: 1–4, inside?: [spot index] (street only), time?: ${SET_TIMES.join(' | ')}, haze?: 0–1, glows?: 0–8, shafts?: 0–4, dressing?: ${SET_DRESSING.join(' | ')}, seed?: 0–999, reveal?: 4–30}`;
// An interior on the street (set.inside): a building with its front open to
// the pavement, in place of the houses there. Its spot stands inside it, so a
// reveal pulls back out of the room, across the road, to show the town.
const INSIDE = Object.freeze({half: 6, back: -11.4, front: -3.4, H: 5.6, z: -6});

const r2 = v => Math.round(v * 100) / 100;
const hash = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const pick = (list, a, b) => list[Math.floor(hash(a, b) * list.length)];
const between = (lo, hi, a, b) => r2(lo + (hi - lo) * hash(a, b));

// Sky (top, horizon), sun colour, elevation (degrees), key and fill strength, and the haze colour.
const LIGHT = {
  day: {sky: ['#5aa6e6', '#d8ecf4'], sun: '#fff0d4', elevation: 40, key: 2.6, fill: 1.15},
  golden: {sky: ['#7a93cf', '#ffd6a0'], sun: '#ffc27a', elevation: 16, key: 2.4, fill: 0.95},
  dusk: {sky: ['#3d3f7e', '#f39b7c'], sun: '#ff9a72', elevation: 8, key: 1.7, fill: 0.8},
  night: {sky: ['#0d1533', '#2b3a6b'], sun: '#9fb4ff', elevation: 35, key: 0.8, fill: 0.55}
};
// What each place is by default: indoors or out, its haze, and its ground colour for the fill light's bounce.
const PLACE = {
  street: {haze: 0.15, bounce: '#93c46c'},
  room: {haze: 0.1, bounce: '#b98a5e', indoor: true},
  canyon: {haze: 0.4, bounce: '#d9a066'},
  railway: {haze: 0.25, bounce: '#8fbf62'},
  sea: {haze: 0.3, bounce: '#3f86b8'}
};
const DENSITY = {sparse: 0.5, some: 1, dense: 1.8};
const WALLS = ['#e9c46a', '#9cc5a1', '#f2a7b8', '#a9c6e8', '#e8d7b9', '#c9b2e3'];
const STRATA = [['#b85a35', '#d27d45', '#e7a86c', '#c4683c', '#f0c48c'], ['#a24f36', '#c9734a', '#dd9b67', '#b9623f', '#e9b583']];

/** Resolve a toon-world `set` param → {set (for the painter), place, spots, light, reveal}. */
export function setOf(raw, check, path = 'params.set') {
  check.obj(raw, path, ['place', 'spots', 'inside', 'time', 'haze', 'glows', 'shafts', 'dressing', 'seed', 'reveal'], ['place']);
  const place = check.oneOf(raw.place, `${path}.place`, SET_PLACES);
  const n = raw.spots === undefined ? 1 : check.int(raw.spots, `${path}.spots`, 1, 4);
  const time = raw.time === undefined ? 'day' : check.oneOf(raw.time, `${path}.time`, SET_TIMES);
  const haze = raw.haze === undefined ? PLACE[place].haze : check.num(raw.haze, `${path}.haze`, 0, 1);
  const glows = raw.glows === undefined ? (time === 'night' || time === 'dusk' || place === 'room' ? 3 : 1) : check.int(raw.glows, `${path}.glows`, 0, 8);
  const shafts = raw.shafts === undefined ? (place === 'room' ? 2 : 0) : check.int(raw.shafts, `${path}.shafts`, 0, 4);
  const density = DENSITY[raw.dressing === undefined ? 'some' : check.oneOf(raw.dressing, `${path}.dressing`, SET_DRESSING)];
  const seed = raw.seed === undefined ? 1 : check.int(raw.seed, `${path}.seed`, 0, 999);
  const reveal = raw.reveal === undefined ? 9 : check.num(raw.reveal, `${path}.reveal`, 4, 30);
  const inside = raw.inside === undefined ? [] : check.arr(raw.inside, `${path}.inside`, 1, n).map((v, i) => check.int(v, `${path}.inside[${i}]`, 0, n - 1));
  if (inside.length && place !== 'street') check.fail(`${path}.inside`, `puts interiors on a street; a ${place} has none (use place street)`);
  const spots = Array.from({length: n}, (_, i) => ({x: i * SPOT_GAP, z: inside.includes(i) ? INSIDE.z : 0}));
  const x0 = -SPOT_GAP, x1 = (n - 1) * SPOT_GAP + SPOT_GAP;
  const s = {ground: [], parts: [], scatter: [], glows: [], shafts: [], smoke: []};
  const ctx = {s, n, x0, x1, seed, density, glows, shafts, time, spots};
  if (place !== 'street') BUILD[place](ctx);
  else {
    streetDressing({...ctx, spots: spots.filter((_, i) => !inside.includes(i))});
    // Each interior is a room of its own spot, its landmark by its index, so a lab and a bedroom differ.
    for (const i of inside) {
      const {x} = spots[i];
      BUILD.room({...ctx, n: 1, x0: x - INSIDE.half, x1: x + INSIDE.half, spots: [spots[i]], kinds: [(i + seed) % 3], glows: Math.max(1, glows), shell: INSIDE});
    }
  }
  const light = LIGHT[time], indoor = PLACE[place].indoor === true;
  // Haze is fog from near to far: none keeps the town's 26–95, full closes it to 6–40, stretched with a long reveal so its figures stay out of it.
  const far = Math.max(1, reveal / 9);
  const fog = [r2((26 - 20 * haze) * far), r2((95 - 55 * haze) * far), indoor ? mix(WALLS[seed % WALLS.length], '#ffffff', 0.4) : light.sky[1]];
  const span = x1 - x0;
  // The ground the interiors stand on: the town keeps its houses, trees and lamps off it.
  const clear = inside.map(i => [spots[i].x - INSIDE.half - 1, INSIDE.back - 1, spots[i].x + INSIDE.half + 1, INSIDE.front + 0.2]);
  return {place, spots, reveal, ...(clear.length ? {clear} : {}), light: {...light, key: indoor ? light.key * 0.75 : light.key, fill: indoor ? light.fill + 0.25 : light.fill},
    set: {place, ...s, fog, ambient: r2(indoor ? light.fill + 0.25 : light.fill), bounce: PLACE[place].bounce, reach: r2(Math.max(20, span / 2 + 8)), centre: r2((x0 + x1) / 2)}};
}

function mix(a, b, k) {
  const p = h => [0, 2, 4].map(i => parseInt(h.slice(1 + i, 3 + i), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('');
}

const box = (p, size, c, more = {}) => ({k: 'box', p: p.map(r2), s: size.map(r2), c, ...more});
const cyl = (p, size, c, more = {}) => ({k: 'cyl', p: p.map(r2), s: size.map(r2), c, ...more});
const ball = (p, size, c, more = {}) => ({k: 'ball', p: p.map(r2), s: size.map(r2), c, ...more});
const rock = (p, size, bands, seed, more = {}) => ({k: 'rock', p: p.map(r2), s: size.map(r2), c: bands, seed, ...more});
const glow = (p, c, r = 0.18, i = 1) => ({p: p.map(r2), c, r, i});

/** A run of rock across the whole world: one row of layered rock at depth z. */
function rockRow({s, x0, x1, seed}, z, [hLo, hHi], bands, k) {
  for (let x = x0 - 40, i = 0; x < x1 + 40; i++) {
    const w = between(6, 11, i, seed + k), h = between(hLo, hHi, i, seed + k + 1);
    s.parts.push(rock([x + w / 2, h / 2, z + between(-2, 2, i, seed + k + 2)], [w, h, between(5, 8, i, seed + k + 3)], bands, (seed * 31 + k * 7 + i) % 997, {r: between(-12, 12, i, seed + k + 4)}));
    x += w * 0.8;
  }
}

/** A row of the same box (sleepers, posts, slats) from `from` by `step`, as one instanced scatter. */
const row = (from, step, n, size, c) => ({k: 'row', from: from.map(r2), step: step.map(r2), n, s: size.map(r2), c: [c]});

const BUILD = {
  room({s, n, x0, x1, seed, density, glows, shafts, spots, time, kinds = null, shell = null}) {
    // shell: an interior on a street (INSIDE): solid walls and a roof, its front open to the pavement.
    const {H, back, front} = shell ?? {H: 7, back: -9, front: 13}, wall = WALLS[seed % WALLS.length], cx = (x0 + x1) / 2, w = x1 - x0, side = mix(wall, '#000000', 0.08);
    if (shell) {
      const outside = mix(wall, '#ffffff', 0.15), d = front - back, mz = (back + front) / 2;
      s.ground.push({t: 'plank', c: '#b98a5e', at: [x0, back, x1, front], y: 0.012});
      s.parts.push(box([cx, H / 2, back - 0.15], [w + 0.6, H, 0.3], wall, {t: 'brick'}),
        box([x0 - 0.15, H / 2, mz], [0.3, H, d], side, {t: 'brick'}), box([x1 + 0.15, H / 2, mz], [0.3, H, d], side, {t: 'brick'}),
        box([cx, H + 0.15, mz], [w + 0.9, 0.3, d + 0.6], '#efe9dc'), box([cx, H + 0.55, mz - 0.3], [w + 0.4, 0.5, d], pick(['#c9573f', '#56739e', '#7b5a8e'], seed, 3)),
        // The fascia over the open front and its two corner piers: a shopfront without its glass.
        box([cx, H - 0.35, front], [w + 0.6, 0.7, 0.3], outside), box([x0, H / 2, front], [0.5, H, 0.4], outside), box([x1, H / 2, front], [0.5, H, 0.4], outside),
        box([cx, 0.25, back + 0.08], [w, 0.5, 0.16], mix(wall, '#000000', 0.25)));
    } else {
      s.ground.push({t: 'plank', c: '#b98a5e', at: [x0, back, x1, front]}, {t: 'tile', c: '#7d8a96', at: [-400, -400, 400, 400], y: -0.02});
      // One-sided walls face in, so a camera pulled back through one still sees the room (a doll's house).
      s.parts.push({k: 'wall', p: [r2(cx), H / 2, back], s: [w, H], r: 0, c: wall, t: 'brick'},
        {k: 'wall', p: [r2(cx), H / 2, front], s: [w, H], r: 180, c: wall, t: 'brick'},
        {k: 'wall', p: [x0, H / 2, (back + front) / 2], s: [front - back, H], r: 90, c: side, t: 'brick'},
        {k: 'wall', p: [x1, H / 2, (back + front) / 2], s: [front - back, H], r: -90, c: side, t: 'brick'},
        {k: 'ceil', p: [r2(cx), H, (back + front) / 2], s: [w, front - back], c: '#efe9dc', t: 'tile'},
        box([cx, 0.25, back + 0.08], [w, 0.5, 0.16], mix(wall, '#000000', 0.25)));
    }
    // Windows on the back wall, their light falling in as shafts.
    const windows = Math.max(1, Math.round(w / 10)), wy = Math.min(4.3, H * 0.62);
    for (let i = 0; i < windows; i++) {
      const x = x0 + (i + 0.5) * w / windows;
      const sky = time === 'night' ? '#2b3a6b' : time === 'dusk' ? '#f3b08c' : '#dff3ff';
      s.parts.push(box([x, wy, back + 0.04], [2.6, 2.4, 0.08], sky, {e: sky, ei: 0.9, ink: false}), box([x, wy, back + 0.1], [2.8, 0.14, 0.1], '#f7f3ea'), box([x, wy, back + 0.1], [0.14, 2.6, 0.1], '#f7f3ea'), box([x, wy - 1.25, back + 0.2], [3, 0.14, 0.35], '#f7f3ea'));
      if (i < shafts && time !== 'night') s.shafts.push({p: [r2(x), wy, back + 0.2], to: [r2(x + 1.5), 0, back + 6.5], r: [1.3, 2.4], c: '#fff3d6', a: 0.22});
    }
    // Pipes along the top of the back wall.
    s.parts.push(cyl([cx, H - 0.6, back + 0.35], [0.12, w, 0.12], '#8a9aa8', {axis: 'x'}), cyl([cx, H - 0.95, back + 0.35], [0.08, w, 0.08], '#c47a4a', {axis: 'x'}));
    spots.forEach(({x, z: at}, i) => {
      const kind = kinds?.[i] ?? (i + seed) % 3, z = back + 2.4, lz = shell ? at + 1 : 1;
      if (kind === 0) { // a workbench with tools on it
        s.parts.push(box([x, 1.05, z], [4, 0.16, 1.4], '#8b5a3c', {t: 'plank'}));
        for (const dx of [-1.85, 1.85]) for (const dz of [-0.55, 0.55]) s.parts.push(box([x + dx, 0.5, z + dz], [0.14, 1, 0.14], '#5e3c28'));
        s.parts.push(box([x - 1, 1.3, z], [0.9, 0.35, 0.5], '#c0392b'), cyl([x + 0.6, 1.35, z - 0.2], [0.18, 0.45, 0.18], '#3d6fa8'), box([x + 1.4, 1.2, z + 0.2], [0.5, 0.12, 0.3], '#e0b13a'));
        s.parts.push(box([x, 3.2, back + 0.1], [3.6, 1.8, 0.06], '#7a5a3a', {t: 'plank'}));
      } else if (kind === 1) { // shelves of boxes and jars
        s.parts.push(box([x, 2.2, back + 0.6], [4.2, 4.4, 0.08], '#6e4a32'));
        for (let k = 0; k < 4; k++) {
          s.parts.push(box([x, 0.4 + k * 1.15, back + 0.9], [4.2, 0.1, 0.7], '#8b5a3c'));
          for (let j = 0; j < 5; j++) if (hash(i * 9 + k, j + seed) < 0.75) s.parts.push((j + k) % 2 ? box([x - 1.7 + j * 0.85, 0.72 + k * 1.15, back + 0.9], [0.5, 0.55, 0.5], pick(WALLS, j + k, seed + 3)) : cyl([x - 1.7 + j * 0.85, 0.7 + k * 1.15, back + 0.9], [0.18, 0.5, 0.18], pick(['#4f8a6a', '#c9573f', '#56739e'], j, k)));
        }
      } else { // a machine with a lit dial
        s.parts.push(box([x, 1.4, z - 0.4], [3, 2.8, 1.8], '#5f7f8f'), cyl([x - 0.8, 3.2, z - 0.4], [0.35, 0.9, 0.35], '#8a9aa8'), cyl([x + 0.9, 1.6, z + 0.5], [0.32, 0.08, 0.32], '#2b2233', {axis: 'z'}));
        s.glows.push(glow([x + 0.9, 1.6, z + 0.58], '#7cf0c0', 0.18, 0.8));
      }
      // A lamp hanging over each spot.
      s.parts.push(cyl([x, H - 0.7, lz], [0.02, 1.4, 0.02], '#333333'), {k: 'cone', p: [r2(x), H - 1.55, lz], s: [0.55, 0.5, 0.55], c: '#2f4858'});
      if (i < glows) { s.glows.push(glow([x, H - 1.8, lz], '#ffe2a8', 0.2, 1.2)); s.shafts.push({p: [r2(x), H - 1.75, lz], to: [r2(x), 0, lz], r: [0.45, 2.2], c: '#ffe2a8', a: 0.12}); }
      // Crates and a rug.
      s.parts.push(box([x + 4.5, 0.45, back + 1.5], [0.9, 0.9, 0.9], '#a87b4f', {t: 'plank', r: between(-20, 20, i, seed)}), box([x + 5.2, 0.35, back + 2.6], [0.7, 0.7, 0.7], '#a87b4f', {t: 'plank', r: between(-20, 20, i, seed + 1)}));
      s.ground.push({t: 'tile', c: pick(['#b5524a', '#3f6e8c', '#6a8a4a'], i, seed), at: [x - 2.2, at - 1.6, x + 2.2, at + 1.8], y: shell ? 0.02 : 0.01});
    });
    s.scatter.push({k: 'chip', area: [x0 + 0.5, back + 0.5, x1 - 0.5, front - 0.5], n: Math.round(220 * density * (shell ? 0.3 : 1)), s: [0.05, 0.16], c: ['#8b6b4f', '#d8cdbb', '#6d5a4a', '#e7d9b0'], seed});
  },

  canyon({s, n, x0, x1, seed, density, glows, spots}) {
    const near = STRATA[seed % 2], far = STRATA[(seed + 1) % 2];
    s.ground.push({t: 'sand', c: '#d9a066', at: [-400, -400, 400, 400]}, {t: 'gravel', c: '#b98e6c', at: [x0 - 40, -1.2, x1 + 40, 3.2], y: 0.01});
    rockRow({s, x0, x1, seed}, -12, [4, 7], near, 1);
    rockRow({s, x0, x1, seed}, -21, [8, 13], far, 2);
    rockRow({s, x0, x1, seed}, -36, [14, 22], far.map(c => mix(c, '#f3c9a3', 0.25)), 3);
    for (let i = 0; i < 6; i++) s.parts.push(rock([x0 - 60 + i * (x1 - x0 + 120) / 6, 14, -90], [between(18, 30, i, seed + 9), between(20, 32, i, seed + 10), 14], far.map(c => mix(c, '#f6d3b0', 0.45)), seed + 40 + i));
    spots.forEach(({x}, i) => {
      const kind = (i + seed) % 3;
      if (kind === 0) { // a rock arch
        s.parts.push(rock([x - 3.2, 3, -7], [2.2, 6, 2.2], near, seed + 60 + i), rock([x + 3.2, 3, -7], [2.2, 6, 2.2], near, seed + 61 + i), rock([x, 6.6, -7], [9, 1.8, 2.6], near, seed + 62 + i));
      } else if (kind === 1) { // a boulder pile
        for (let k = 0; k < 5; k++) s.parts.push(rock([x - 3 + k * 1.5, between(0.6, 1.4, k, i), -6 + between(-1, 1, k, i + 3)], [between(1.4, 2.6, k, i), between(1.2, 2.8, k, i + 1), 1.8], near, seed + 70 + k + i));
      } else { // a mesa close by
        s.parts.push(rock([x, 4, -9], [10, 8, 6], near, seed + 80 + i));
      }
      // Low foreground rocks to the sides of each spot.
      s.parts.push(rock([x - 8.5, 0.9, 7], [3, 1.8, 2.4], near, seed + 90 + i), rock([x + 9, 0.7, 6], [2.4, 1.4, 2], near, seed + 95 + i));
      // A cactus.
      s.parts.push(cyl([x + 5.5, 1.2, -3.5], [0.28, 2.4, 0.3], '#5b8c4a'), cyl([x + 5.95, 1.5, -3.5], [0.18, 0.9, 0.18], '#5b8c4a', {axis: 'x', len: 0.9}));
      if (i < glows) s.glows.push(glow([x - 1.5, 0.3, 1.8], '#ffb347', 0.22, 1.3));
    });
    s.scatter.push({k: 'pebble', area: [x0 - 30, -10, x1 + 30, 10], n: Math.round(1400 * density), s: [0.05, 0.22], c: ['#b9875c', '#9c6c47', '#d6a978', '#8a5a3c'], seed},
      {k: 'tuft', area: [x0 - 30, -10, x1 + 30, 10], n: Math.round(260 * density), s: [0.15, 0.4], c: ['#8a8f4a', '#a39a52', '#6f7a3a'], seed: seed + 1});
  },

  railway({s, n, x0, x1, seed, density, glows, spots, time}) {
    const z = -3.5, L = x1 - x0 + 80, cx = (x0 + x1) / 2;
    s.ground.push({t: 'grass', c: '#8fbf62', at: [-400, -400, 400, 400]}, {t: 'gravel', c: '#9a948a', at: [x0 - 40, z - 1.8, x1 + 40, z + 1.8], y: 0.01});
    s.parts.push(box([cx, 0.12, z], [L, 0.24, 2.8], '#9a948a', {t: 'gravel', flat: true}));
    s.scatter.push(row([x0 - 40, 0.29, z], [0.75, 0, 0], Math.floor(L / 0.75), [0.26, 0.1, 2.3], '#6b4a34'));
    for (const dz of [-0.72, 0.72]) s.parts.push(box([cx, 0.42, z + dz], [L, 0.16, 0.12], '#7d7f86'));
    // Telegraph poles behind the track, hills and trees beyond.
    for (let x = x0 - 40; x < x1 + 40; x += 12) s.parts.push(cyl([x, 2.6, z - 4], [0.1, 5.2, 0.12], '#6b4a34'), box([x, 5, z - 4], [1.6, 0.12, 0.12], '#6b4a34'));
    for (let i = 0; i < 10; i++) s.parts.push(ball([x0 - 80 + i * (L + 80) / 9, 0, between(-60, -80, i, seed)], [between(14, 24, i, seed + 1), between(6, 11, i, seed + 2), 12], pick(['#6fa35a', '#7fb565', '#5e9150'], i, seed)));
    for (let i = 0; i < 26; i++) {
      const x = between(x0 - 40, x1 + 40, i, seed + 5), zz = between(-12, -34, i, seed + 6), h = between(2.6, 4.2, i, seed + 7);
      s.parts.push(cyl([x, h * 0.25, zz], [0.12, h * 0.5, 0.16], '#8a5a3c'), ball([x, h * 0.65, zz], [h * 0.32], pick(['#5fae5a', '#79c16a', '#4f9b62'], i, seed)));
    }
    const lit = time === 'night' || time === 'dusk';
    spots.forEach(({x}, i) => {
      const kind = n === 1 ? 0 : i % 2;
      if (kind === 0) { // a steam engine and its tender on the track, smoking
        const y = 0.5;
        s.parts.push(cyl([x - 0.6, y + 1.35, z], [0.95, 5, 0.95], '#2f3a4a', {axis: 'x'}), cyl([x + 1.95, y + 1.35, z], [0.98, 0.5, 0.98], '#20262f', {axis: 'x'}));
        for (const bx of [-2.2, -0.6, 1]) s.parts.push(cyl([x + bx, y + 1.35, z], [0.99, 0.14, 0.99], '#c9a24a', {axis: 'x'}));
        s.parts.push(cyl([x + 1.6, y + 2.75, z], [0.32, 1.2, 0.26], '#20262f'), ball([x - 0.4, y + 2.3, z], [0.42], '#c9a24a'));
        s.parts.push(box([x - 3.9, y + 1.75, z], [2.2, 2.8, 2.3], '#b23a32'), box([x - 3.9, y + 3.25, z], [2.6, 0.2, 2.6], '#20262f'), box([x - 3.9, y + 2.4, z + 1.16], [1, 0.9, 0.05], '#dff3ff', {e: lit ? '#ffd88a' : '#dff3ff', ei: lit ? 1 : 0.3, ink: false}));
        for (const bx of [-2.6, -1.1, 0.4]) for (const dz of [-1.05, 1.05]) s.parts.push(cyl([x + bx, y + 0.35, z + dz], [0.62, 0.16, 0.62], '#b23a32', {axis: 'z'}));
        s.parts.push(box([x - 2, y + 0.55, z], [6.4, 0.5, 2], '#20262f'), {k: 'cone', p: [r2(x + 2.6), y + 0.3, z], s: [0.9, 0.8, 1.2], c: '#b23a32', r: 90, axis: 'x'});
        s.parts.push(box([x - 7, y + 1.3, z], [3.4, 2, 2.3], '#3b4757'), box([x - 7, y + 2.4, z], [3.2, 0.4, 2.1], '#222222'));
        s.smoke.push({p: [r2(x + 1.6), y + 3.4, z], n: 9, c: '#eef0f2', rise: 6, drift: -3.5, size: 0.55});
        if (i < glows) s.glows.push(glow([x + 2.25, y + 1.6, z], '#fff1b0', 0.22, 1.4));
      } else { // a station: platform, canopy, lamps and a bench
        s.parts.push(box([x, 0.45, z - 3.2], [14, 0.9, 3.2], '#c9c1b2', {t: 'tile'}));
        for (const dx of [-5, 0, 5]) s.parts.push(cyl([x + dx, 2.6, z - 4.2], [0.1, 3.4, 0.1], '#3f4a58'));
        s.parts.push(box([x, 4.35, z - 3.6], [13, 0.18, 2.8], '#c9573f'), box([x, 3.3, z - 4.6], [3, 0.7, 0.1], '#20304a'), box([x - 2.5, 1.25, z - 4], [2, 0.12, 0.6], '#8b5a3c'));
        for (const dx of [-5, 5]) if (i < glows + 1) s.glows.push(glow([x + dx, 4.05, z - 3.2], '#ffe2a8', 0.18, 1));
      }
    });
    s.scatter.push({k: 'tuft', area: [x0 - 40, -14, x1 + 40, 10], n: Math.round(1300 * density), s: [0.12, 0.34], c: ['#6fa35a', '#88bd5e', '#5a8f48', '#a5c96a'], seed, avoid: [z - 2, z + 2]},
      {k: 'pebble', area: [x0 - 40, z - 1.6, x1 + 40, z + 1.6], n: Math.round(900 * density), s: [0.04, 0.1], c: ['#8a857c', '#a8a297', '#6f6a62'], seed: seed + 2});
  },

  sea({s, n, x0, x1, seed, density, glows, spots, time}) {
    const L = x1 - x0, cx = (x0 + x1) / 2, back = -4.5, front = 6.5, mid = (back + front) / 2, D = front - back;
    s.ground.push({t: 'water', c: '#2f7fb5', at: [-400, -400, 400, 400], y: -1.6});
    s.parts.push(box([cx, -0.15, mid], [L, 0.3, D], '#a8774c', {t: 'plank', flat: true}), box([cx, -0.95, mid], [L + 0.4, 1.3, D + 0.4], '#5b3a29'), box([cx, -1.5, mid], [L + 0.2, 0.25, D + 0.3], '#f1e9d2'));
    s.parts.push({k: 'cone', p: [r2(x1 + 2.6), -0.7, r2(mid)], s: [D / 2 + 0.2, 5.2, 2], c: '#5b3a29', r: -90, axis: 'x'});
    s.parts.push(box([x0 + 3, 1.5, mid], [5, 3, D - 1], '#8b5a3c', {t: 'plank'}), box([x0 + 3, 3.1, mid], [5.4, 0.2, D - 0.6], '#5b3a29'));
    // A rail along the far side only: the near side stays open to the camera.
    s.scatter.push(row([x0 + 6, 0.5, back + 0.1], [1.4, 0, 0], Math.floor((L - 6) / 1.4), [0.12, 1, 0.12], '#6e4a32'));
    s.parts.push(box([cx + 3, 1.02, back + 0.1], [L - 6, 0.1, 0.14], '#6e4a32'), box([cx, 0.12, front - 0.1], [L, 0.24, 0.2], '#6e4a32'));
    const lit = time === 'night' || time === 'dusk';
    spots.forEach(({x}, i) => {
      s.parts.push(cyl([x - 2, 6, back + 1.6], [0.22, 12, 0.28], '#6e4a32'), cyl([x - 2, 9.5, back + 1.6], [0.12, 6.5, 0.12], '#6e4a32', {axis: 'z'}), box([x - 2, 6.3, back + 1.75], [0.08, 5.6, 6], '#f1e9d2'), cyl([x - 2, 11.2, back + 1.6], [0.7, 0.7, 0.6], '#6e4a32'));
      s.parts.push(box([x + 3.5, 0.5, back + 1.2], [1, 1, 1], '#a87b4f', {t: 'plank'}), box([x + 4.6, 0.4, back + 1.1], [0.8, 0.8, 0.8], '#a87b4f', {t: 'plank'}), cyl([x + 4, 0.5, back + 2.4], [0.4, 1, 0.45], '#7a4f2e'), cyl([x + 4.9, 0.5, back + 2.6], [0.4, 1, 0.45], '#7a4f2e'));
      if (i < glows) { s.parts.push(cyl([x + 2.5, 0.8, back + 0.3], [0.06, 1.6, 0.06], '#3a2a1e')); s.glows.push(glow([x + 2.5, 1.75, back + 0.3], lit ? '#ffcf7a' : '#fff1c4', 0.16, lit ? 1.4 : 0.6)); }
    });
    // Islands and a lighthouse far off.
    for (let i = 0; i < 5; i++) s.parts.push(rock([x0 - 60 + i * (L + 120) / 4, 0, between(-70, -100, i, seed)], [between(14, 26, i, seed + 1), between(5, 10, i, seed + 2), 10], ['#6f8a5a', '#7f9a62', '#8a7a5a'], seed + i));
    s.parts.push(cyl([cx + 20, 4, -60], [1, 10, 1.4], '#f4efe2'), cyl([cx + 20, 6, -60], [1.05, 1.5, 1.2], '#c9573f'), cyl([cx + 20, 9.6, -60], [0.7, 1.2, 0.7], '#20262f'));
    s.glows.push(glow([cx + 20, 9.6, -59.2], '#fff1b0', 0.6, lit ? 1.6 : 0.8));
    s.scatter.push({k: 'foam', area: [x0 - 80, -60, x1 + 80, 40], n: Math.round(700 * density), s: [0.3, 1.1], c: ['#e7f3fa', '#cfe6f2'], seed, y: -1.58, avoid: [back - 0.5, front + 0.5]});
  }
};

/** The street (townOf) keeps its houses: a set adds a lamp's glow and some kerb scatter. */
function streetDressing({s, x0, x1, seed, density, glows, spots}) {
  spots.forEach(({x}, i) => { if (i < glows) s.glows.push(glow([x - 3.9, 3.1, -3.2], '#fff4d0', 0.2, 1)); });
  s.scatter.push({k: 'pebble', area: [x0 - 20, -3, x1 + 20, 2], n: Math.round(300 * density), s: [0.03, 0.08], c: ['#bfb5a5', '#a59c8c'], seed});
}
