// The toon world (LEARNED_STYLES_RFC §10.4): drawn cast cards standing in a
// lit, outlined 3D town built in code. The plan comes from catalog-i-toon.mjs;
// paintWorld (world3d.mjs) hands a toon plan here, and both files are inlined
// into the page together (WORLD_RUNTIME), so both renderers draw it the same.
//
// Frame-pure: the camera, the cards' turn and view are closed-form functions
// of (plan, t); what is built per canvas (meshes, card textures, targets)
// comes from the plan alone. Nothing is downloaded: every house, tree and
// cloud is a primitive, every card is drawn from the cast's own shapes.
//
// Passes: colour (two-tone toon shading, one sun with a soft shadow map fitted
// to each shot) → normals and a surface kind → ink from depth jumps (near side) and
// creases, never on the floor, the horizon or the cards, blended in display
// gamma → thin-lens blur by depth with a fixed gather pattern → the frame.

import {lwInOut, lwCanvas, lwRadialTexture, lwHash} from './world3d.mjs';

/** A walk's share of its way at u (0–1 of its time): speeding up over `ramp` of it, at pace, slowing over the last `ramp` (velocity eases, never jumps). */
function lwToonEase(u, ramp) {
  u = Math.min(1, Math.max(0, u));
  const up = x => x / 2 - ramp / (2 * Math.PI) * Math.sin(Math.PI * x / ramp);
  return (u < ramp ? up(u) : u > 1 - ramp ? 1 - ramp - up(1 - u) : ramp / 2 + u - ramp) / (1 - ramp);
}

/**
 * Where a card stands at t: {x, z, y (the walk's bob), walk (the walk under way, if any), far (how far into it)}.
 * The bob lifts the card a little at each passing step, fading in and out with the walk; nothing squashes.
 */
function lwToonAt(c, t) {
  let x = c.x, z = c.z;
  for (const w of c.walks || []) {
    if (t < w.t0) break;
    const dx = w.to[0] - w.from[0], dz = w.to[1] - w.from[1], k = lwToonEase((t - w.t0) / (w.t1 - w.t0), w.ramp);
    x = w.from[0] + dx * k; z = w.from[1] + dz * k;
    if (t < w.t1) {
      const far = Math.hypot(dx, dz) * k, life = Math.sin(Math.PI * Math.min(1, (t - w.t0) / (w.t1 - w.t0)));
      return {x, z, y: c.height * 0.012 * life * (1 + Math.cos(4 * Math.PI * far / w.stride)) / 2, walk: w, far};
    }
  }
  return {x, z, y: 0, walk: null, far: 0};
}

/** The pool drawing a card shows at t (its track: [time, drawing] from each frame it changes). */
function lwToonShown(c, t) {
  const track = c.track || [];
  let lo = 0, hi = track.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (track[mid][0] <= t + 1e-4) lo = mid; else hi = mid - 1; }
  return track.length ? track[lo][1] : 0;
}

/** Where the camera holds a key `held` seconds after landing: it creeps in, never fully still (drift 0: it holds still). */
function lwToonHold(k, held, drift = 1) {
  return {target: k.target, yaw: k.yaw, d: k.distance * (1 - 0.012 * drift * Math.min(held, 12)), lift: k.lift};
}

/** A key's target at t: a key on anyone who walks follows them by how far they have moved since it was framed. */
function lwToonTarget(plan, k, t) {
  if (!k.follow) return k.target;
  let x = 0, z = 0;
  for (const id of k.follow) { const at = lwToonAt(plan.cast.find(c => c.id === id), t); x += at.x / k.follow.length; z += at.z / k.follow.length; }
  return [k.target[0] + x - k.anchor[0], k.target[1], k.target[2] + z - k.anchor[1]];
}

/**
 * The sun's shadow box for a shot: {centre, r}. It covers what a shot at `dist` sees (half-width r, in steps
 * of 1.25× from 6 up to the world's reach, so a dolly redraws at a few sizes), its centre snapped to the map's
 * texels in the light's own axes, so a moving camera never makes shadow edges crawl. One box for a whole world
 * made close-ups' shadow texels many pixels wide.
 */
function lwToonShadowFit(look, dist, sun, reach, size) {
  const want = Math.min(reach, Math.max(6, dist * 1.3 + 3));
  const r = Math.min(reach, 6 * Math.pow(1.25, Math.ceil(Math.log(want / 6) / Math.log(1.25) - 1e-9)));
  const n = Math.hypot(...sun), z = sun.map(v => v / n);
  const up = Math.abs(z[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const x0 = cross(up, z), xn = Math.hypot(...x0), x = x0.map(v => v / xn), y = cross(z, x);
  const texel = 2 * r / size, snap = v => Math.round(v / texel) * texel;
  const a = snap(dot(look, x)), b = snap(dot(look, y)), c = dot(look, z);
  return {centre: [0, 1, 2].map(i => x[i] * a + y[i] * b + z[i] * c), r};
}

/**
 * The camera at t: {pos, look, fov, focus, yaw, right: {cast id: weight of the right-facing card}}.
 * A shot lands at its t; the move into it takes its travel, slow-fast-slow, swinging round the
 * subject (yaw by the short way) rather than cutting across it. Cards switch view halfway; a card
 * that walks faces its way while it walks and, after, whom it faces from where it stopped.
 */
function lwToonCamera(plan, t) {
  const keys = plan.camera;
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1].t - keys[i + 1].travel <= t) i++;
  const k = keys[i];
  const drift = plan.drift ?? 1;
  let s = {...lwToonHold(k, Math.max(0, t - k.t), drift), target: lwToonTarget(plan, k, t)}, u = 1, p = 1;
  if (i > 0 && t < k.t && k.travel > 0) {
    const prev = keys[i - 1], start = k.t - k.travel, from = {...lwToonHold(prev, start - prev.t, drift), target: lwToonTarget(plan, prev, t)};
    p = (t - start) / k.travel;
    u = lwInOut(p);
    const turn = ((k.yaw - from.yaw) % 360 + 540) % 360 - 180;
    s = {target: from.target.map((v, j) => v + (s.target[j] - v) * u), yaw: from.yaw + turn * u, d: from.d + (s.d - from.d) * u, lift: from.lift + (s.lift - from.lift) * u};
  }
  const a = s.yaw * Math.PI / 180;
  const pos = [s.target[0] + Math.sin(a) * s.d, s.lift, s.target[2] + Math.cos(a) * s.d];
  const right = {};
  const side = yaw => (Math.sin((yaw - s.yaw) * Math.PI / 180) >= 0 ? 1 : 0), fade = x => Math.min(1, Math.max(0, x / 0.15));
  for (const c of plan.cast) {
    const now = k.views[c.id] === 'right' ? 1 : 0, before = i > 0 ? (keys[i - 1].views[c.id] === 'right' ? 1 : 0) : now;
    // The swap cross-fades over at least 0.2 s of the move (6 frames), centred on its middle, so a short fast move never pops.
    const span = i > 0 && k.travel > 0 ? Math.min(1, Math.max(0.16, 0.2 / k.travel)) : 0.16;
    let w = before + (now - before) * Math.min(1, Math.max(0, (p - 0.5 + span / 2) / span));
    for (const walk of c.walks || []) {
      if (t < walk.t0) break;
      // Turns take 0.15 s: into the walk's way as it starts, to the one it faces as it stops.
      const going = side(Math.atan2(walk.to[0] - walk.from[0], walk.to[1] - walk.from[1]) * 180 / Math.PI);
      w = t < walk.t1 ? w + (going - w) * fade(t - walk.t0) : going + (side(walk.yaw) - going) * fade(t - walk.t1);
    }
    right[c.id] = w;
  }
  return {pos, look: s.target, fov: k.fov, yaw: s.yaw, focus: Math.hypot(pos[0] - s.target[0], pos[1] - s.target[1], pos[2] - s.target[2]), right};
}

/** A cast card's draw ops (toon-card.mjs) onto a canvas: feet at the bottom centre. */
function lwToonCard(ctx, ops, scale, x0, y0) {
  const shape = op => { const p = new Path2D(); if (op.d) p.addPath(new Path2D(op.d)); else p.ellipse(op.e[0], op.e[1], Math.abs(op.e[2]), Math.abs(op.e[3]), 0, 0, Math.PI * 2); return p; };
  const at = m => { ctx.setTransform(scale, 0, 0, scale, x0, y0); ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]); };
  for (const op of ops) {
    if (op.clip) {
      ctx.save();
      const area = new Path2D();
      for (const c of op.clip) area.addPath(shape(c), new DOMMatrix([c.m[0] * scale, c.m[1] * scale, c.m[2] * scale, c.m[3] * scale, c.m[4] * scale + x0, c.m[5] * scale + y0]));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clip(area);
      lwToonCard(ctx, op.kids, scale, x0, y0);
      ctx.restore();
      continue;
    }
    at(op.m);
    const p = shape(op);
    if (op.f) { ctx.globalAlpha = op.a; ctx.fillStyle = op.f; ctx.fill(p, op.r === 'evenodd' ? 'evenodd' : 'nonzero'); }
    if (op.s) { ctx.globalAlpha = op.sa; ctx.strokeStyle = op.s; ctx.lineWidth = op.w; ctx.lineCap = op.lc || 'butt'; ctx.lineJoin = op.lj || 'miter'; ctx.stroke(p); }
  }
  ctx.globalAlpha = 1;
}

/** A repeating surface texture drawn from a hash (no noise source, no download): sand, gravel, grass, planks, tile, brick, water. */
function lwToonTexture(THREE, kind, color) {
  const S = 256, cv = lwCanvas(S, S), ctx = cv.getContext('2d'), n = parseInt(color.slice(1), 16), rgb = [n >> 16 & 255, n >> 8 & 255, n & 255];
  const tone = k => `rgb(${rgb.map(c => Math.round(Math.max(0, Math.min(255, k < 0 ? c * (1 + k) : c + (255 - c) * k)))).join(',')})`;
  ctx.fillStyle = color; ctx.fillRect(0, 0, S, S);
  const h = (i, j) => lwHash(i + kind.length * 17, j);
  if (kind === 'sand' || kind === 'gravel') {
    const count = kind === 'sand' ? 900 : 1400, big = kind === 'sand' ? 2.2 : 7;
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = tone((h(i, 1) - 0.5) * (kind === 'sand' ? 0.4 : 0.75));
      ctx.beginPath(); ctx.ellipse(h(i, 2) * S, h(i, 3) * S, 0.8 + h(i, 4) * big, 0.6 + h(i, 5) * big * 0.7, h(i, 6) * 3, 0, Math.PI * 2); ctx.fill();
    }
    if (kind === 'sand') for (let i = 0; i < 9; i++) { ctx.strokeStyle = tone(-0.1); ctx.lineWidth = 2; ctx.beginPath(); for (let x = 0; x <= S; x += 8) ctx.lineTo(x, i * S / 9 + 6 * Math.sin(x / S * Math.PI * 4 + i)); ctx.stroke(); }
  } else if (kind === 'grass') {
    for (let i = 0; i < 700; i++) { const x = h(i, 2) * S, y = h(i, 3) * S; ctx.strokeStyle = tone((h(i, 1) - 0.5) * 0.3); ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (h(i, 4) - 0.5) * 8, y - 8 - h(i, 5) * 10); ctx.stroke(); }
  } else if (kind === 'plank') {
    for (let r = 0; r < 8; r++) {
      ctx.fillStyle = tone((h(r, 1) - 0.5) * 0.3); ctx.fillRect(0, r * 32, S, 31);
      for (let i = 0; i < 14; i++) { ctx.strokeStyle = tone(-0.12); ctx.lineWidth = 1; ctx.beginPath(); const y = r * 32 + 3 + h(r, i) * 26; ctx.moveTo(0, y); ctx.bezierCurveTo(S / 3, y + 2, S * 2 / 3, y - 2, S, y); ctx.stroke(); }
      ctx.fillStyle = tone(-0.35); ctx.fillRect(0, r * 32 + 30, S, 2); ctx.fillRect(Math.floor(h(r, 3) * S), r * 32, 2, 31);
    }
  } else if (kind === 'tile' || kind === 'brick') {
    const w = kind === 'tile' ? 64 : 64, hh = kind === 'tile' ? 64 : 32;
    for (let r = 0; r < S / hh; r++) for (let c = -1; c < S / w + 1; c++) {
      const x = c * w + (kind === 'brick' && r % 2 ? w / 2 : 0);
      ctx.fillStyle = tone((h(r * 9 + c, 1) - 0.5) * 0.3); ctx.fillRect(x + 2, r * hh + 2, w - 4, hh - 4);
    }
    ctx.fillStyle = tone(-0.25);
    for (let r = 0; r <= S / hh; r++) ctx.fillRect(0, r * hh - 1, S, 3);
    for (let r = 0; r < S / hh; r++) for (let c = 0; c <= S / w; c++) ctx.fillRect(c * w + (kind === 'brick' && r % 2 ? w / 2 : 0) - 1, r * hh, 3, hh);
  } else if (kind === 'water') {
    for (let i = 0; i < 140; i++) { ctx.strokeStyle = tone(h(i, 1) < 0.5 ? 0.25 : -0.15); ctx.lineWidth = 2; const x = h(i, 2) * S, y = h(i, 3) * S, w = 10 + h(i, 4) * 26; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + w / 2, y - 4, x + w, y); ctx.stroke(); }
  }
  // Grit over every surface: the fine wear a hand-made set has. No mark is under 3 texels: how a GPU picks the
  // mip level of a ground seen edge-on is its own, and detail near one texel reads differently in each renderer.
  for (let i = 0; i < 300; i++) { ctx.fillStyle = tone((h(i, 11) - 0.5) * 0.3); ctx.fillRect(h(i, 12) * S, h(i, 13) * S, 3 + h(i, 14) * 3, 3 + h(i, 15) * 3); }
  // Soften every mark over ~3 texels (a wrap-around box blur, twice, in JS so it is the same in every browser):
  // a hard texel edge on a ground seen edge-on samples differently on each GPU, and the renderers must agree.
  const img = ctx.getImageData(0, 0, S, S), px = img.data, tmp = new Float32Array(px.length);
  for (let pass = 0; pass < 2; pass++) for (let dir = 0; dir < 2; dir++) {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let d = -1; d <= 1; d++) sum += px[(dir ? ((y + d + S) % S) * S + x : y * S + (x + d + S) % S) * 4 + c];
      tmp[(y * S + x) * 4 + c] = sum / 3;
    }
    for (let i = 0; i < px.length; i++) if (i % 4 !== 3) px[i] = Math.round(tmp[i]);
  }
  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(cv);
  // No anisotropic filtering: how much it sharpens is up to the GPU, and both renderers must sample the ground alike.
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/**
 * Build a set (toon-sets.mjs) into the scene: ground patches, parts, instanced scatter, glows, shafts and
 * smoke. Ground and scatter are floors to the ink (no outlines); glows' halos, shafts and smoke are drawn
 * over the colour pass only. → tick(t): moves the smoke (frame-pure).
 */
function lwToonSet(THREE, scene, set, h) {
  const {add, toon, ramp, flats, decals} = h;
  const maps = {}, textured = (kind, color, rep) => {
    const key = kind + color + rep;
    if (!maps[key]) { const map = lwToonTexture(THREE, kind, color).clone(); map.needsUpdate = true; map.repeat.set(rep[0], rep[1]); maps[key] = new THREE.MeshToonMaterial({color: '#ffffff', map, gradientMap: ramp}); }
    return maps[key];
  };
  const unit = kind => (kind === 'brick' || kind === 'tile' ? 1.8 : kind === 'plank' ? 2.2 : kind === 'water' ? 9 : 2.5);
  for (const g of set.ground) {
    const [a, b, c, d] = g.at, w = c - a, dd = d - b, u = unit(g.t);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, dd).rotateX(-Math.PI / 2), textured(g.t, g.c, [w / u, dd / u]));
    m.position.set((a + c) / 2, g.y || 0, (b + d) / 2); m.receiveShadow = true; scene.add(m); flats.push(m);
  }
  const strata = {};
  const rockGeo = p => {
    // A box broken into facets and pushed about by a hash, coloured in bands by height (the strata).
    const g = new THREE.BoxGeometry(1, 1, 1, 5, 6, 4).toNonIndexed(), pos = g.attributes.position, col = [];
    const seen = new Map(), jitter = (x, y, z) => { const k = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`; if (!seen.has(k)) seen.set(k, [lwHash(p.seed + x * 13, y * 7 + z) - 0.5, lwHash(p.seed + y * 11, z * 5 + x) - 0.5, lwHash(p.seed + z * 17, x * 3 + y) - 0.5]); return seen.get(k); };
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), j = jitter(x, y, z), top = y > 0.49;
      pos.setXYZ(i, (x + j[0] * 0.16) * (top ? 0.86 : 1), y + j[1] * (top ? 0.04 : 0.1), (z + j[2] * 0.16) * (top ? 0.86 : 1));
      const band = p.c[Math.floor(((pos.getY(i) + 0.5) * p.s[1] / 1.3 + p.seed * 0.37) % p.c.length + p.c.length) % p.c.length];
      const n = parseInt(band.slice(1), 16); col.push((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    return g.scale(p.s[0], p.s[1], p.s[2]);
  };
  for (const p of set.parts) {
    let geo, mat = p.t ? textured(p.t, p.c, [Math.max(1, (p.s[0] || 1) / unit(p.t)), Math.max(1, (p.s[1] || 1) / unit(p.t))]) : null;
    if (p.k === 'box') geo = new THREE.BoxGeometry(...p.s);
    else if (p.k === 'rock') { geo = rockGeo(p); mat = strata.m || (strata.m = new THREE.MeshToonMaterial({color: '#ffffff', vertexColors: true, gradientMap: ramp})); }
    else if (p.k === 'cyl') { geo = new THREE.CylinderGeometry(p.s[0], p.s[2], p.axis === 'x' && p.len ? p.len : p.s[1], 18); if (p.axis === 'x') geo.rotateZ(Math.PI / 2); if (p.axis === 'z') geo.rotateX(Math.PI / 2); }
    else if (p.k === 'cone') { geo = new THREE.ConeGeometry(p.s[0], p.s[1], 18).scale(1, 1, p.s[2] / p.s[0]); if (p.axis === 'x') geo.rotateZ(Math.PI / 2 * Math.sign(p.r || 1)); }
    else if (p.k === 'ball') geo = new THREE.IcosahedronGeometry(1, 3).scale(p.s[0], p.s[1] ?? p.s[0], p.s[2] ?? p.s[0]);
    else if (p.k === 'wall' || p.k === 'ceil') {
      geo = new THREE.PlaneGeometry(p.s[0], p.s[1]);
      if (p.k === 'ceil') geo.rotateX(Math.PI / 2);
      mat = p.t ? textured(p.t, p.c, [p.s[0] / unit(p.t), p.s[1] / unit(p.t)]) : toon(p.c);
    }
    mat = mat || toon(p.c, p.e ? {emissive: new THREE.Color(p.e), emissiveIntensity: p.ei ?? 0.6} : undefined);
    const wall = p.k === 'wall' || p.k === 'ceil';
    const m = add(geo, mat, p.p[0], p.p[1], p.p[2], scene, !wall);
    if (p.r && p.k !== 'cone') m.rotation.y = p.r * Math.PI / 180;
    if (p.flat || p.ink === false) flats.push(m);
  }
  // Scatter: one instanced mesh a kind, each piece placed, turned, sized and coloured from the hash.
  for (const sc of set.scatter) {
    const geo = sc.k === 'row' ? new THREE.BoxGeometry(...sc.s) : sc.k === 'tuft' ? new THREE.ConeGeometry(0.35, 1, 5).translate(0, 0.5, 0) : sc.k === 'pebble' ? new THREE.IcosahedronGeometry(1, 0).scale(1, 0.45, 0.8) : new THREE.BoxGeometry(1, 0.06, 0.7);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshToonMaterial({color: '#ffffff', gradientMap: ramp}), sc.n);
    const o = new THREE.Object3D(), c = new THREE.Color();
    for (let i = 0; i < sc.n; i++) {
      if (sc.k === 'row') { o.position.set(sc.from[0] + sc.step[0] * i, sc.from[1], sc.from[2] + sc.step[2] * i); o.scale.set(1, 1, 1); o.rotation.set(0, 0, 0); }
      else {
        const [a, b, cc, d] = sc.area, r = lwHash(sc.seed + i, 7), size = sc.s[0] + (sc.s[1] - sc.s[0]) * r * r;
        let z = b + (d - b) * lwHash(sc.seed + i, 2);
        if (sc.avoid && z > sc.avoid[0] && z < sc.avoid[1]) z = lwHash(sc.seed + i, 9) < 0.5 ? sc.avoid[0] - (z - sc.avoid[0]) * 0.5 : sc.avoid[1] + (sc.avoid[1] - z) * 0.5;
        o.position.set(a + (cc - a) * lwHash(sc.seed + i, 1), sc.y ?? (sc.k === 'pebble' ? size * 0.15 : 0.012), z);
        o.rotation.set(sc.k === 'tuft' ? (lwHash(i, 4) - 0.5) * 0.5 : 0, lwHash(sc.seed + i, 3) * Math.PI * 2, 0);
        o.scale.set(size * (sc.k === 'tuft' ? 0.6 : 1), sc.k === 'tuft' ? size * 1.1 : size, size * (sc.k === 'tuft' ? 0.6 : 1));
      }
      o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c.set(sc.c[Math.floor(lwHash(sc.seed + i, 5) * sc.c.length)]));
    }
    mesh.receiveShadow = true; mesh.castShadow = sc.k === 'row';
    scene.add(mesh); flats.push(mesh);
  }
  // Glows: a lit bulb, a halo over everything and a warm pool where it falls.
  const halo = lwRadialTexture(THREE, [[0, 'rgba(255,255,255,0.95)'], [0.25, 'rgba(255,255,255,0.4)'], [1, 'rgba(255,255,255,0)']]);
  for (const gl of set.glows) {
    const col = new THREE.Color(gl.c);
    add(new THREE.SphereGeometry(gl.r, 16, 12), toon(gl.c, {emissive: col, emissiveIntensity: 1}), ...gl.p, scene, false);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: halo, color: col, transparent: true, opacity: Math.min(1, 0.55 * gl.i), blending: THREE.AdditiveBlending, depthWrite: false, fog: false}));
    sprite.position.set(...gl.p); sprite.scale.setScalar(gl.r * 14 * Math.sqrt(gl.i)); scene.add(sprite); decals.push(sprite);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({map: halo, color: col, transparent: true, opacity: 0.32 * gl.i, blending: THREE.AdditiveBlending, depthWrite: false, fog: false}));
    const reach = Math.min(6, 1.5 + gl.p[1] * 0.9); pool.scale.set(reach, 1, reach); pool.position.set(gl.p[0], 0.033, gl.p[2] + 0.3); scene.add(pool); decals.push(pool);
  }
  // Shafts: an open cone from p to `to`, brightest at its source and along its axis, never lit or inked.
  for (const sh of set.shafts) {
    const a = new THREE.Vector3(...sh.p), b = new THREE.Vector3(...sh.to), len = a.distanceTo(b);
    const geo = new THREE.CylinderGeometry(sh.r[0], sh.r[1], len, 32, 1, true).translate(0, -len / 2, 0);
    const mat = new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: {color: {value: new THREE.Color(sh.c)}, a: {value: sh.a}},
      vertexShader: 'varying float along, edge; void main() { along = uv.y; vec3 n = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); edge = abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
      // edge reaches 0 at the silhouette, where some GPUs' pow gives NaN: the blur then spreads it as black strokes.
      fragmentShader: 'uniform vec3 color; uniform float a; varying float along, edge; void main() { gl_FragColor = vec4(color * a * pow(clamp(edge, 0.001, 1.0), 1.6) * clamp(0.25 + 0.75 * along, 0.0, 1.0), 1.0); }'});
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(a); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), b.clone().sub(a).normalize());
    m.renderOrder = 3; scene.add(m); decals.push(m);
  }
  // Smoke: puffs leave the source in turn, rise, drift, grow and thin; where each is is a function of t alone.
  const puffs = [];
  for (const sm of set.smoke) for (let i = 0; i < sm.n; i++) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshToonMaterial({color: sm.c, gradientMap: ramp, transparent: true, depthWrite: false}));
    scene.add(m); decals.push(m); puffs.push({m, sm, i});
  }
  return t => {
    for (const {m, sm, i} of puffs) {
      const u = ((t * 0.3 + i / sm.n) % 1 + 1) % 1, wob = lwHash(i, 3) - 0.5;
      m.position.set(sm.p[0] + sm.drift * u + wob * 0.6 * u, sm.p[1] + sm.rise * Math.sqrt(u), sm.p[2] + wob * u);
      m.scale.setScalar(sm.size * (0.6 + 2.2 * u));
      m.material.opacity = 0.9 * Math.min(1, u * 8) * (1 - u);
    }
  };
}

/** Build the town (or a set), the cards and the passes for one canvas. */
function lwToonBuild(THREE, canvas, plan) {
  const W = plan.width, H = plan.height;
  const renderer = new THREE.WebGLRenderer({canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Drawn by lwToonPaint for each frame: from a frame's own shot, with the props where they are at t.
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(), solids = [], decals = [], cards = [], flats = [];
  const top = new THREE.Color(plan.sky[0]), low = new THREE.Color(plan.sky[1]);
  const set = plan.set;
  scene.fog = set ? new THREE.Fog(set.fog[2], set.fog[0], set.fog[1]) : new THREE.Fog(low, 26, 95);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, uniforms: {top: {value: top}, low: {value: low}},
    vertexShader: 'varying vec3 p; void main() { p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top, low; varying vec3 p; void main() { gl_FragColor = vec4(mix(low, top, pow(clamp(p.y, 0.0, 1.0), 0.5)), 1.0); }'}));
  scene.add(dome);

  // Two-tone shading: lit, and shade with a hard terminator; the sky fills the shade.
  const ramp = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 255, 255, 255, 255]), 2, 1);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  const mats = {}, toon = (color, o) => mats[color + (o ? JSON.stringify(o) : '')] || (mats[color + (o ? JSON.stringify(o) : '')] = new THREE.MeshToonMaterial({color, gradientMap: ramp, ...o}));
  const sunDir = new THREE.Vector3(...plan.sun.dir).normalize();
  const key = new THREE.DirectionalLight(plan.sun.color, plan.sun.i ?? 2.6);
  const middle = plan.cast.reduce((v, c) => v.add(new THREE.Vector3(c.x / plan.cast.length, 0, c.z / plan.cast.length)), new THREE.Vector3());
  // A set's spots spread along x: the shadow box never reaches past all of them (each shot fits its own, lwToonShadowFit).
  if (set) middle.set(set.centre, 0, 0);
  const reach = set ? set.reach : 20, sunAway = set ? 80 : 40;
  key.position.copy(middle).addScaledVector(sunDir, sunAway);
  key.target.position.copy(middle);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, {left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: set ? 170 : 90});
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = 3;
  scene.add(key, key.target, new THREE.HemisphereLight(plan.sky[0], set ? set.bounce : plan.ground.grass, set ? set.ambient : 1.15));

  const add = (geo, mat, x, y, z, parent = scene, shadow = true) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m); solids.push(m); return m;
  };
  const flat = geo => { const g = geo.toNonIndexed(); g.computeVertexNormals(); return g; };
  const plane = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  let tick = null;
  if (plan.town) {
    // The street's road runs the town's length: 80 centred on 0 unless a set stretches it.
    const road = plan.town.road || [0, 80];
    add(plane(400, 400), toon(plan.ground.grass), 0, 0, 0, scene, false);
    add(plane(road[1], 5.6), toon(plan.ground.walk), road[0], 0.004, -0.6, scene, false);
    add(plane(road[1], 3.2), toon(plan.ground.road), road[0], 0.006, 3.8, scene, false);
    for (let x = road[0] - road[1] / 2 + 2; x < road[0] + road[1] / 2 - 2; x += 2.4) add(plane(1.2, 0.12), toon('#f4efe2'), x, 0.008, 3.8, scene, false);
    add(plane(road[1], 4), toon(plan.ground.walk), road[0], 0.004, 7.4, scene, false);

    // Houses: a body, a gable (a three-sided prism), hip (a four-sided pyramid) or flat roof, windows per floor and a door.
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const glass = toon('#6f93b8'), frame = toon('#fbf6ea'), stone = toon('#a79c95');
    for (const h of plan.town.houses) {
      const g = new THREE.Group();
      g.position.set(h.x, 0, h.z); g.rotation.y = h.facing * Math.PI / 180; scene.add(g);
      add(box(h.w, h.h, h.d), toon(h.wall), 0, h.h / 2, 0, g);
      if (h.roof === 'gable') add(flat(new THREE.CylinderGeometry(1, 1, 1, 3, 1, false, Math.PI / 2).rotateZ(Math.PI / 2).scale(h.w + 0.3, 0.55 * h.w / 1.5 * 0.7, (h.d + 0.5) / 1.732)), toon(h.top), 0, h.h + 0.5 * 0.55 * h.w / 1.5 * 0.7, 0, g);
      else if (h.roof === 'hip') add(flat(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale((h.w + 0.4) / Math.SQRT2, 0.35 * h.w, (h.d + 0.4) / Math.SQRT2)), toon(h.top), 0, h.h + 0.175 * h.w, 0, g);
      else add(box(h.w + 0.2, 0.25, h.d + 0.2), stone, 0, h.h + 0.12, 0, g);
      const front = h.d / 2 + 0.04, cols = Math.max(2, Math.floor(h.w / 1.3));
      for (let f = 0; f < h.floors; f++) for (let c = 0; c < cols; c++) {
        const x = (c - (cols - 1) / 2) * (h.w / cols), y = f === 0 ? 1.45 : 1.25 + f * 1.55;
        if (f === 0 && c === Math.floor(cols / 2)) continue;
        add(box(0.74, 0.86, 0.06), frame, x, y, front, g, false);
        add(box(0.58, 0.7, 0.08), glass, x, y, front + 0.01, g, false);
      }
      add(box(0.8, 1.45, 0.1), toon(h.door), (Math.floor(cols / 2) - (cols - 1) / 2) * (h.w / cols), 0.72, front, g, false);
    }
    const bark = toon('#8a5a3c');
    for (const tr of plan.town.trees) {
      add(new THREE.CylinderGeometry(0.11, 0.16, tr.h * 0.5, 8), bark, tr.x, tr.h * 0.25, tr.z);
      const leaf = toon(tr.leaf), r = tr.h * 0.3;
      add(new THREE.IcosahedronGeometry(r, 3), leaf, tr.x, tr.h * 0.62, tr.z);
      add(new THREE.IcosahedronGeometry(r * 0.75, 3), leaf, tr.x + r * 0.6, tr.h * 0.52, tr.z + r * 0.2);
      add(new THREE.IcosahedronGeometry(r * 0.7, 3), leaf, tr.x - r * 0.55, tr.h * 0.55, tr.z - r * 0.2);
    }
    for (const b of plan.town.bushes) add(new THREE.IcosahedronGeometry(b.r, 3).scale(1.3, 0.8, 1), toon(b.leaf), b.x, b.r * 0.6, b.z);
    const pole = toon('#4b5563'), bulb = toon('#fff4d0', {emissive: new THREE.Color('#fff4d0'), emissiveIntensity: 0.4});
    for (const l of plan.town.lamps) { add(new THREE.CylinderGeometry(0.05, 0.07, 3, 8), pole, l.x, 1.5, l.z); add(new THREE.SphereGeometry(0.17, 16, 12), bulb, l.x, 3.1, l.z); }
    const cloud = toon('#ffffff', {fog: false});
    for (const c of plan.town.clouds) for (let i = 0; i < 4; i++) add(new THREE.IcosahedronGeometry(c.s * (1 - 0.18 * Math.abs(i - 1.5)), 3).scale(1, 0.7, 0.8), cloud, c.x + (i - 1.5) * c.s * 0.9, c.y + (i % 2) * c.s * 0.25, c.z, scene, false);
  }
  if (set) tick = lwToonSet(THREE, scene, set, {add, toon, ramp, flats, decals});

  // Shadows and light pools lie at 0.03, above every floor a set lays (planks 0.012, rugs 0.02): under one, the two
  // fought for depth and the floor showed through in flickering steps.
  // Shadows, in a cool shade: a contact pool under the feet, and each card's own silhouette cast by the sun across the
  // ground away from it, softening with distance from the feet (a decal laid each frame, so it walks and turns with the card).
  const pool = lwRadialTexture(THREE, [[0, 'rgba(255,255,255,0.85)'], [0.55, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0)']]);
  const shade = new THREE.Color(plan.shadow), slope = Math.min(1.6, Math.cos(Math.asin(sunDir.y)) / sunDir.y), away = [-sunDir.x, -sunDir.z], aw = Math.hypot(...away) || 1;
  const decal = (map, opacity) => new THREE.MeshBasicMaterial({color: shade, map, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, fog: false});
  const castVert = 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }';
  const castFrag = `uniform sampler2D map; uniform vec3 color; uniform float w; varying vec2 v;
    void main() { float r = 0.004 + 0.03 * v.y, a = 0.0;
      for (int i = 0; i < 8; i++) { float an = float(i) * 0.785398; a += texture2D(map, v + vec2(cos(an), sin(an) * 0.5) * r).a; }
      a = (a / 8.0 + texture2D(map, v).a) * 0.5;
      gl_FragColor = vec4(color, a * w * 0.42 * (1.0 - 0.55 * v.y)); }`;

  // Cards: one plane per view, the cast member's own drawing, lit by the sun and turned to the camera on yaw only.
  // Each view keeps its canvas and repaints it from the pool only when the drawing shown changes.
  const cardVert = 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  for (const c of plan.cast) {
    const card = {def: c, views: {}, casts: {}};
    for (const facing of ['left', 'right']) {
      const view = c.views[facing], cv = lwCanvas(c.px[0], c.px[1]), ctx = cv.getContext('2d');
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
      const draw = n => {
        if (draw.shown === n) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.px[0], c.px[1]);
        lwToonCard(ctx, (view.pool[n] || view.pool[0]).map(k => view.ops[k]), c.scale, c.px[0] / 2, c.px[1] - c.feet);
        map.needsUpdate = true; draw.shown = n;
      };
      draw(0);
      const w = c.px[0] * c.world, h = c.px[1] * c.world;
      const geo = new THREE.PlaneGeometry(w, h).translate(0, h / 2 - c.feet * c.world, 0);
      const lit = new THREE.ShaderMaterial({transparent: true, uniforms: {map: {value: map}, w: {value: 1}, key: {value: new THREE.Color(plan.sun.color).multiplyScalar(0.78)}, amb: {value: new THREE.Color(plan.sky[1]).multiplyScalar(0.3)}, side: {value: 0}},
        vertexShader: cardVert,
        fragmentShader: `uniform sampler2D map; uniform float w, side; uniform vec3 key, amb; varying vec2 v;
          void main() { vec4 c = texture2D(map, v); float a = c.a * w; if (a < 0.02) discard;
            float toward = 0.9 + 0.1 * clamp(side * (v.x - 0.5) * 2.0, -1.0, 1.0), floor = mix(0.8, 1.0, smoothstep(0.0, 0.22, v.y));
            gl_FragColor = vec4(c.rgb * (amb + key * toward) * floor, a); }`});
      const ink = new THREE.ShaderMaterial({uniforms: {map: {value: map}}, vertexShader: cardVert,
        fragmentShader: 'uniform sampler2D map; varying vec2 v; void main() { if (texture2D(map, v).a < 0.5) discard; gl_FragColor = vec4(0.5, 0.5, 1.0, 0.0); }'});
      const mesh = new THREE.Mesh(geo, lit);
      mesh.position.set(c.x, 0, c.z); mesh.renderOrder = 2; mesh.userData.ink = ink; mesh.userData.lit = lit; mesh.userData.draw = draw;
      scene.add(mesh); card.views[facing] = mesh;
      const cast = new THREE.Mesh(geo, new THREE.ShaderMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: {map: {value: map}, color: {value: shade}, w: {value: 1}}, vertexShader: castVert, fragmentShader: castFrag}));
      cast.matrixAutoUpdate = false; cast.frustumCulled = false;
      scene.add(cast); decals.push(cast); card.casts[facing] = cast;
    }
    const blob = new THREE.Mesh(plane(c.height * 0.55, c.height * 0.3), decal(pool, 0.75));
    blob.position.set(c.x, 0.03, c.z); card.blob = blob;
    if (plan.occlusion !== false) { scene.add(blob); decals.push(blob); }
    cards.push(card);
  }

  const camera = new THREE.PerspectiveCamera(plan.camera[0].fov, W / H, 0.1, 600);
  const depth = new THREE.DepthTexture(W, H); depth.type = THREE.UnsignedIntType;
  const shot = new THREE.WebGLRenderTarget(W, H, {type: THREE.HalfFloatType, samples: 4, depthTexture: depth});
  const normals = new THREE.WebGLRenderTarget(W, H);
  const inked = new THREE.WebGLRenderTarget(W, H, {type: THREE.HalfFloatType, depthBuffer: false});
  const surface = new THREE.ShaderMaterial({
    vertexShader: 'varying vec3 n, wn; varying float y; void main() { vec4 w = modelMatrix * vec4(position, 1.0); y = w.y; n = normalize(normalMatrix * normal); wn = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying vec3 n, wn; varying float y; void main() { gl_FragColor = vec4(normalize(n) * 0.5 + 0.5, y < 0.03 && wn.y > 0.9 ? 0.5 : 1.0); }'});
  // Ground and scatter are floors to the ink (alpha 0.5), instanced or not.
  const floor = new THREE.ShaderMaterial({
    vertexShader: 'void main() { mat4 m = modelMatrix;\n#ifdef USE_INSTANCING\n m = m * instanceMatrix;\n#endif\n gl_Position = projectionMatrix * viewMatrix * m * vec4(position, 1.0); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(0.5, 1.0, 0.5, 0.5); }'});
  const flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), screen = new THREE.Scene();
  quad.frustumCulled = false; screen.add(quad);
  const lens = Math.min(W, H) / 1080;
  const common = `varying vec2 u; uniform sampler2D map, dep; uniform vec2 px; uniform float near, far;
    float lin(float d) { return near * far / (far - d * (far - near)); }
    vec3 enc(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    vec3 dec(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }`;
  const pass = (uniforms, body) => new THREE.ShaderMaterial({depthTest: false, depthWrite: false,
    uniforms: Object.fromEntries(Object.entries({map: null, dep: depth, px: new THREE.Vector2(1 / W, 1 / H), near: 0.1, far: 600, ...uniforms}).map(([k, v]) => [k, {value: v}])),
    vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: common + body});
  const inkHex = parseInt(plan.ink.slice(1), 16);
  // Ink: the near side of a depth jump (inverse depth is linear across a plane, so slopes never ink) and creases between solids.
  const inkPass = pass({fade: new THREE.Vector2(...(set ? set.fog : [1e5, 1e6])), nrm: normals.texture, width: 2.1 * lens, ink: new THREE.Vector3((inkHex >> 16 & 255) / 255, (inkHex >> 8 & 255) / 255, (inkHex & 255) / 255)}, `
    uniform sampler2D nrm; uniform float width; uniform vec3 ink; uniform vec2 fade;
    void main() {
      vec3 c = enc(texture2D(map, u).rgb); vec4 n0 = texture2D(nrm, u); float a = 0.0;
      if (n0.a > 0.75) {
        float zc = lin(texture2D(dep, u).r), wc = 1.0 / zc, r = width * clamp(7.0 / zc, 0.5, 1.5);
        vec3 nc = n0.xyz * 2.0 - 1.0;
        for (int i = 0; i < 4; i++) {
          float an = float(i) * 0.785398; vec2 o = vec2(cos(an), sin(an)) * r * px;
          float wa = 1.0 / lin(texture2D(dep, u + o).r), wb = 1.0 / lin(texture2D(dep, u - o).r);
          a = max(a, smoothstep(0.05, 0.12, (2.0 * wc - wa - wb) / wc));
          vec4 na = texture2D(nrm, u + o), nb = texture2D(nrm, u - o);
          if (na.a > 0.75) a = max(a, smoothstep(0.8, 0.55, dot(nc, na.xyz * 2.0 - 1.0)));
          if (nb.a > 0.75) a = max(a, smoothstep(0.8, 0.55, dot(nc, nb.xyz * 2.0 - 1.0)));
        }
      }
      // Ink thins into a set's haze as the colour does, so far rock never draws lines across the fog.
      if (n0.a > 0.75) a *= 1.0 - smoothstep(fade.x, fade.y, lin(texture2D(dep, u).r));
      gl_FragColor = vec4(dec(mix(c, ink, a * 0.9)), 1.0);
    }`);
  // Thin-lens blur: a circle of confusion from depth, gathered over a fixed golden-angle pattern (no noise); a sharp
  // subject never takes the blurred background's colour, a blurred foreground spreads over what is behind it.
  const blurPass = pass({focus: 3, k: 10, maxr: 20 * lens, aspect: H / W}, `
    uniform float focus, k, maxr, aspect;
    float coc(float z) { return min(maxr, k * abs(z - focus) / z); }
    void main() {
      float zc = lin(texture2D(dep, u).r), cc = coc(zc);
      vec3 sum = texture2D(map, u).rgb; float n = 1.0;
      for (int i = 0; i < 64; i++) {
        float r = sqrt((float(i) + 0.5) / 64.0) * maxr, an = float(i) * 2.39996323;
        vec2 o = vec2(cos(an), sin(an)) * r * px;
        float zs = lin(texture2D(dep, u + o).r), cs = coc(zs), reach = zs < zc ? cs : min(cs, cc);
        float w = clamp(reach - r + 1.0, 0.0, 1.0);
        sum += texture2D(map, u + o).rgb * w; n += w;
      }
      vec3 c = sum / n;
      c *= 1.0 - 0.16 * smoothstep(0.55, 1.15, length((u - 0.5) * vec2(1.0, aspect) * 1.6));
      gl_FragColor = vec4(enc(c) + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0, 1.0);
    }`);
  return {tick, flats, floor, renderer, scene, camera, dome, solids, decals, cards, shot, normals, inked, surface, quad, screen, flatCam, inkPass, blurPass, sunDir, lens, slope, key, reach, sunAway, away: [away[0] / aw, away[1] / aw]};
}

/** Paint the toon world at absolute time t. */
function lwToonPaint(THREE, canvas, plan, t) {
  const cache = lwToonPaint.cache || (lwToonPaint.cache = new WeakMap());
  let state = cache.get(canvas);
  if (state && state.plan !== plan && state.json === JSON.stringify(plan)) state.plan = plan;
  if (!state || state.plan !== plan) {
    if (state) state.renderer.dispose();
    state = lwToonBuild(THREE, canvas, plan);
    state.plan = plan; state.json = JSON.stringify(plan);
    cache.set(canvas, state);
  }
  const {renderer, scene, camera, dome, solids, decals, cards, shot, normals, inked, surface, quad, screen, flatCam, inkPass, blurPass, sunDir} = state;
  const view = lwToonCamera(plan, t);
  if (state.tick) state.tick(t);
  camera.position.set(...view.pos); camera.fov = view.fov; camera.updateProjectionMatrix(); camera.lookAt(...view.look); camera.updateMatrixWorld();
  dome.position.copy(camera.position);
  const {key} = state, fit = lwToonShadowFit(view.look, view.focus, [sunDir.x, sunDir.y, sunDir.z], state.reach, key.shadow.mapSize.x);
  key.target.position.set(...fit.centre); key.position.copy(key.target.position).addScaledVector(sunDir, state.sunAway);
  key.target.updateMatrixWorld(); key.updateMatrixWorld();
  Object.assign(key.shadow.camera, {left: -fit.r, right: fit.r, top: fit.r, bottom: -fit.r}); key.shadow.camera.updateProjectionMatrix();
  renderer.shadowMap.needsUpdate = true;
  const e = camera.matrixWorld.elements, side = Math.max(-1, Math.min(1, (sunDir.x * e[0] + sunDir.z * e[2]) / Math.max(1e-3, Math.hypot(sunDir.x, sunDir.z))));
  const {slope, away} = state;
  for (const {def, views, casts, blob} of cards) {
    const at = lwToonAt(def, t), shown = lwToonShown(def, t);
    const yaw = Math.atan2(view.pos[0] - at.x, view.pos[2] - at.z), w = view.right[def.id], ax = Math.cos(yaw), az = -Math.sin(yaw);
    blob.position.set(at.x, 0.03, at.z);
    for (const [facing, mesh] of Object.entries(views)) {
      const k = facing === 'right' ? w : 1 - w;
      mesh.visible = k > 0.001; mesh.rotation.y = yaw; mesh.position.set(at.x, at.y, at.z);
      if (mesh.visible) mesh.userData.draw(shown);
      mesh.userData.lit.uniforms.w.value = k; mesh.userData.lit.uniforms.side.value = side;
      // The silhouette laid on the ground: the card's width along its own axis, its height along the sun's way.
      const cast = casts[facing];
      cast.visible = mesh.visible; cast.material.uniforms.w.value = k;
      cast.matrix.set(ax, away[0] * slope, 0, at.x, 0, 0, 0, 0.031, az, away[1] * slope, 0, at.z, 0, 0, 0, 1);
      cast.matrixWorld.copy(cast.matrix);
    }
  }
  renderer.setClearColor(0x000000, 1);
  renderer.setRenderTarget(shot); renderer.render(scene, camera);
  // Normals and the surface kind (1 solid, 0.5 floor, 0 card or sky): the ink reads both.
  const kept = solids.map(m => m.material), keptFlat = state.flats.map(m => m.material);
  for (const m of solids) m.material = surface;
  for (const m of state.flats) m.material = state.floor;
  for (const {views} of cards) for (const mesh of Object.values(views)) mesh.material = mesh.userData.ink;
  for (const d of decals) d.visible = false;
  dome.visible = false;
  renderer.setClearColor(new THREE.Color(0.5, 0.5, 1), 0);
  renderer.setRenderTarget(normals); renderer.render(scene, camera);
  solids.forEach((m, i) => { m.material = kept[i]; });
  state.flats.forEach((m, i) => { m.material = keptFlat[i]; });
  for (const {views} of cards) for (const mesh of Object.values(views)) mesh.material = mesh.userData.lit;
  for (const d of decals) d.visible = true;
  dome.visible = true;
  const draw = (mat, map, to) => { quad.material = mat; mat.uniforms.map.value = map; mat.uniforms.near.value = camera.near; mat.uniforms.far.value = camera.far; renderer.setRenderTarget(to); renderer.render(screen, flatCam); };
  draw(inkPass, shot.texture, inked);
  blurPass.uniforms.focus.value = view.focus;
  blurPass.uniforms.k.value = 19 * state.lens / view.focus;
  draw(blurPass, inked.texture, null);
}

export {lwToonEase, lwToonShadowFit, lwToonAt, lwToonShown, lwToonHold, lwToonTarget, lwToonCamera, lwToonCard, lwToonTexture, lwToonSet, lwToonBuild, lwToonPaint};
