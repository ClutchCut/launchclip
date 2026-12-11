// The path for the hardware world: a closed road on the floor (an eight or a ring) with numbered
// stops, drawn in light: a dark band, two glowing edge lines, a dashed centre line, and a ring and a
// floating number at each stop that wakes when the camera arrives. world3d.mjs builds it from
// plan.path (path-plan.mjs) and its cinematic camera drives along it with lwPathAt.
// Frame-pure, like world3d.mjs; both files are inlined into the page together.

import {lwCanvas, lwInOut, lwOut, lwSpan} from './world3d.mjs';

/** A point on the road at running length s (wrapping round) and its direction of travel {x, z, tx, tz}. */
function lwPathAt(path, s) {
  const pts = path.pts, len = path.len, total = path.total, n = pts.length;
  const at = (d) => {
    d = ((d % total) + total) % total;
    let i = 1;
    while (i < len.length - 1 && len[i] < d) i++;
    const p = pts[(i - 1) % n], q = pts[i % n], u = (d - len[i - 1]) / ((len[i] - len[i - 1]) || 1);
    return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
  };
  const c = at(s), f = at(s + 0.4), k = at(s - 0.4), dx = f[0] - k[0], dz = f[1] - k[1], m = Math.hypot(dx, dz) || 1;
  return {x: c[0], z: c[1], tx: dx / m, tz: dz / m};
}

/**
 * Where on the road (running length) the camera's attention is at t: it holds the last stop shot, and while
 * the camera travels to a stop it moves there forward along the road with the camera's own easing, so a
 * mascot standing here rides exactly where a driving camera looks. Before the first stop shot it waits there.
 */
function lwPathS(plan, t) {
  const keys = plan.camera;
  let i = 0;
  while (i < keys.length - 1 && t >= keys[i + 1].t - keys[i + 1].travel) i++;
  let j = i;
  while (j >= 0 && keys[j].s === undefined) j--;
  if (j < 0) return keys.find(k => k.s !== undefined)?.s ?? 0;
  let from = j - 1;
  while (from >= 0 && keys[from].s === undefined) from--;
  if (j !== i || t >= keys[i].t || from < 0) return keys[j].s;
  const w = lwSpan(t, keys[i].t - keys[i].travel, keys[i].travel), u = 1 - Math.pow(1 - Math.pow(w, 1.8), 3);
  const a = keys[from].s, to = keys[i].s + (keys[i].s <= a ? plan.path.total : 0);
  return a + (to - a) * u;
}

/** How far the camera is at a set (a free prop's shot) at t, 0–1, eased over the move in and out: the road fades by it. */
function lwPathSet(plan, t) {
  const keys = plan.camera;
  let i = 0;
  while (i < keys.length - 1 && t >= keys[i + 1].t - keys[i + 1].travel) i++;
  const now = keys[i].set ? 1 : 0, was = i ? (keys[i - 1].set ? 1 : 0) : now;
  return was + (now - was) * lwInOut(lwSpan(t, keys[i].t - keys[i].travel, keys[i].travel));
}

/** Build the road and its stops. → update(t): how much of the road is drawn, and how awake each stop is. */
function lwPath(THREE, scene, plan) {
  const P = plan.path, steps = P.pts.length * 2, half = P.width / 2;
  const bright = (k) => new THREE.Color(P.color).multiplyScalar(k);
  // Points along the road at even running length; the height climbs a hair so the eight's crossing never flickers.
  const along = Array.from({length: steps + 1}, (_, i) => ({...lwPathAt(P, (i / steps) * P.total), y: 0.004 + 0.003 * i / steps}));
  const side = (o, y) => new THREE.CatmullRomCurve3(along.slice(0, steps).map(p => new THREE.Vector3(p.x - p.tz * o, y, p.z + p.tx * o)), true, 'centripetal');
  const parts = [];
  const strip = (pairs, mat) => {
    const pos = [];
    for (let i = 0; i < pairs.length - 1; i++) { const [a, b] = pairs[i], [c, d] = pairs[i + 1]; pos.push(...a, ...b, ...c, ...b, ...d, ...c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); scene.add(m); return m;
  };
  // The dark band of the road, a little lighter than the floor so the road reads where its lines are far away.
  const band = strip(along.map(p => [[p.x - p.tz * half, p.y, p.z + p.tx * half], [p.x + p.tz * half, p.y, p.z - p.tx * half]]), new THREE.MeshStandardMaterial({color: 0x121212, roughness: 0.55, side: THREE.DoubleSide}));
  parts.push({mesh: band, per: 6});
  // Two edge lines that glow, each with an additive halo tube round it.
  for (const o of [-half * 0.94, half * 0.94]) {
    const curve = side(o, 0.025);
    const line = new THREE.Mesh(new THREE.TubeGeometry(curve, steps, 0.024, 8, true), new THREE.MeshBasicMaterial({color: bright(2.6), toneMapped: false}));
    const halo = new THREE.Mesh(new THREE.TubeGeometry(curve, steps, 0.09, 8, true), new THREE.MeshBasicMaterial({color: bright(1), transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false}));
    scene.add(line, halo);
    parts.push({mesh: line, per: 8 * 6, k: 2.6}, {mesh: halo, per: 8 * 6, k: 1});
  }
  // The dashed centre line: a dash every 0.7 units, drawn in road order so it reveals with the rest.
  const dashes = [], n = Math.floor(P.total / 0.7);
  for (let i = 0; i < n; i++) {
    const a = lwPathAt(P, i * 0.7), b = lwPathAt(P, i * 0.7 + 0.32), w = 0.03, y = 0.012 + 0.003 * i / n;
    dashes.push([[a.x - a.tz * w, y, a.z + a.tx * w], [a.x + a.tz * w, y, a.z - a.tx * w]], [[b.x - b.tz * w, y, b.z + b.tx * w], [b.x + b.tz * w, y, b.z - b.tx * w]]);
  }
  const dashPos = [];
  for (let i = 0; i < dashes.length; i += 2) { const [a, b] = dashes[i], [c, d] = dashes[i + 1]; dashPos.push(...a, ...b, ...c, ...b, ...d, ...c); }
  const dashGeo = new THREE.BufferGeometry(); dashGeo.setAttribute('position', new THREE.Float32BufferAttribute(dashPos, 3));
  const dash = new THREE.Mesh(dashGeo, new THREE.MeshBasicMaterial({color: bright(1.5), toneMapped: false, side: THREE.DoubleSide}));
  scene.add(dash);
  parts.push({mesh: dash, per: 6, k: 1.5});

  // A stop: a ring of light on the road and its number in a ring, floating above it, always facing the camera.
  const stops = P.stops.map((st) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(half * 0.82, half * 0.82 + 0.06, 64), new THREE.MeshBasicMaterial({color: bright(1), toneMapped: false, transparent: true, side: THREE.DoubleSide}));
    ring.rotation.x = -Math.PI / 2; ring.position.set(st.pos[0], 0.03, st.pos[2]);
    // Its number in an outline until the stop wakes, then on a filled disc.
    const face = (filled) => {
      const c = lwCanvas(256, 256), ctx = c.getContext('2d');
      ctx.fillStyle = ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(128, 128, 104, 0, Math.PI * 2);
      if (filled) ctx.fill(); else ctx.stroke();
      ctx.globalCompositeOperation = filled ? 'destination-out' : 'source-over';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `800 ${st.label.length > 2 ? 64 : 120}px ${plan.display || plan.font}`; ctx.fillText(st.label, 128, 136);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
    };
    const outline = face(false), disc = face(true);
    const mark = new THREE.Sprite(new THREE.SpriteMaterial({map: outline, color: bright(1), transparent: true, depthWrite: false, toneMapped: false}));
    mark.userData = {outline, disc};
    mark.scale.setScalar(0.62); mark.position.set(st.pos[0], 1.05, st.pos[2]);
    scene.add(ring, mark);
    return {st, ring, mark};
  });

  return (t) => {
    const shown = P.draw > 0 ? lwOut(lwSpan(t, P.t, P.draw)) : (t >= P.t ? 1 : 0);
    // Light on black fades by dimming: while the camera is at a set, the road goes dark behind it.
    const lit = 1 - lwPathSet(plan, t);
    for (const p of parts) {
      // Every part is laid down in road order, a segment (per vertices or indices) at a time.
      const g = p.mesh.geometry, count = g.index ? g.index.count : g.attributes.position.count;
      p.mesh.visible = shown > 0 && lit > 0.01;
      if (p.k) p.mesh.material.color.copy(bright(p.k * lit));
      g.setDrawRange(0, Math.floor((count / p.per) * shown) * p.per);
    }
    for (const {st, ring, mark} of stops) {
      const on = shown >= st.s / P.total && lit > 0.01;
      ring.visible = mark.visible = on;
      // Dim until the camera arrives; it brightens over the last 0.2 s of the move (a jump in one frame reads as a cut),
      // flares and settles to full light.
      const rise = st.t === null ? 0 : lwOut(lwSpan(t, st.t - 0.2, 0.2)), flare = rise * Math.exp(-Math.max(0, t - (st.t ?? t)) / 0.3);
      const wake = 0.32 + 0.68 * rise + 1.2 * flare;
      ring.material.color.copy(bright(1.7 * wake * lit)); mark.material.color.copy(bright(1.3 * wake * lit));
      mark.material.map = rise > 0.5 ? mark.userData.disc : mark.userData.outline;
      mark.scale.setScalar(0.62 * (1 + 0.2 * flare));
    }
  };
}

export {lwPath, lwPathAt, lwPathS, lwPathSet};
