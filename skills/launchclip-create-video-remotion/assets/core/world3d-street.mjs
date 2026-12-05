// A street of shops at dusk for the hardware world (world3d.mjs draws it; the plan comes from
// street-plan.mjs). A shop's name stands in lit letters over a neon bar; through its window
// there are tills and people. Everything that changes is a list of keys {t, v, dur}. Frame-pure, like world3d.mjs,
// whose helpers it uses; both files are inlined into the page together.

import {lwHash, lwInOut, lwOut, lwSpan, lwCanvas, lwRound, lwRadialTexture, lwPeople, lwProgress, lwRoundedBox} from './world3d.mjs';

/** Build the street. → update(t, state): everything in it, and the evening's light. */
function lwStreet(THREE, scene, plan, hidden) {
  for (const m of hidden) m.visible = false;
  const st = plan.street, K = new THREE.Color(), D = new THREE.Object3D(), root = new THREE.Group();
  scene.add(root);
  const tex = (w, h, draw) => { const c = lwCanvas(w, h); draw(c.getContext('2d')); const m = new THREE.CanvasTexture(c); m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 8; return m; };
  const add = (geo, mat, x, y, z, to = root) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); to.add(m); return m; };
  const plain = (color, o) => new THREE.MeshBasicMaterial({color, fog: false, ...o}), solid = (color, o) => new THREE.MeshStandardMaterial({color, roughness: 0.85, ...o});
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), flat = (w, h) => new THREE.PlaneGeometry(w, h);
  const glowTex = lwRadialTexture(THREE, [[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,255,255,0.45)'], [0.65, 'rgba(255,255,255,0.1)'], [1, 'rgba(255,255,255,0)']], 256);
  const light = o => new THREE.MeshBasicMaterial({map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, ...o});
  const xs = st.shops.map(s => s.x), left = Math.min(...xs) - 24, right = Math.max(...xs) + 24, mid = (left + right) / 2, span = right - left;

  // Evening: the sky, the town behind with people home in some of its rooms, the pavement and the road.
  const sky = add(flat(span + 160, 90), plain(0xffffff, {map: tex(8, 256, x => { const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#060a18'); g.addColorStop(0.55, '#101c3a'); g.addColorStop(0.8, '#2a3763'); g.addColorStop(1, '#4b4a78'); x.fillStyle = g; x.fillRect(0, 0, 8, 256); })}), mid, 36, -46);
  const homes = tex(256, 512, x => {
    x.fillStyle = '#0b1122'; x.fillRect(0, 0, 256, 512);
    for (let r = 0; r < 10; r++) for (let c = 0; c < 5; c++) { const h = lwHash(r * 7 + c, 3); x.fillStyle = h < 0.2 ? '#4a4436' : h < 0.3 ? '#2c3854' : '#10182b'; x.fillRect(18 + c * 47, 22 + r * 49, 24, 30); }
  });
  const town = [];
  for (let i = 0; i * 5.2 < span + 30; i++) { const h = 7 + 9 * lwHash(i, 1), w = 4.4 + lwHash(i, 2), m = add(flat(w, h), plain(0xffffff, {map: homes}), left - 12 + i * 5.2, h / 2 - 0.5, -14 - 8 * lwHash(i, 4)); town.push(m); }
  const slab = tex(256, 256, x => { x.fillStyle = '#4b5160'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = `rgba(${lwHash(i, j) < 0.5 ? '20,26,40' : '150,160,185'},${0.05 + 0.1 * lwHash(i + 4, j)})`; x.fillRect(i * 64 + 2, j * 64 + 2, 60, 60); } x.fillStyle = '#2a2f3b'; for (let i = 0; i < 4; i++) { x.fillRect(i * 64, 0, 2, 256); x.fillRect(0, i * 64, 256, 2); } });
  slab.wrapS = slab.wrapT = THREE.RepeatWrapping; slab.repeat.set(span / 4, 1.6);
  add(flat(span, 6), solid(0xffffff, {map: slab, roughness: 0.55}), mid, 0, 3).rotation.x = -Math.PI / 2;
  add(box(span, 0.14, 0.18), solid(0x6a7080), mid, -0.06, 6.05);
  add(flat(span, 30), solid(0x1b1f29, {roughness: 0.8}), mid, -0.14, 21).rotation.x = -Math.PI / 2;

  const face = st.mono, letter = (ch, draw) => tex(256, 460, x => { x.font = `700 426px ${face}`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; draw(x, ch); });
  const shops = st.shops.map((s, n) => {
    const g = new THREE.Group(); g.position.x = s.x; root.add(g);
    const w = s.w, tone = new THREE.Color(s.color), old = s.old, H = 3.45, deep = 6, warm = new THREE.Color(old ? '#efeade' : '#e8f1ff');
    // The front: two piers, the fascia the bar hangs on, a sill, and a shallow roof.
    const brick = tex(128, 128, x => { x.fillStyle = old ? '#6d5148' : '#58616f'; x.fillRect(0, 0, 128, 128); x.fillStyle = 'rgba(0,0,0,0.28)'; if (old) for (let r = 0; r < 8; r++) { x.fillRect(0, r * 16, 128, 2); for (let c = 0; c < 5; c++) x.fillRect(c * 32 + (r % 2) * 16, r * 16, 2, 16); } else x.fillRect(0, 0, 3, 128); });
    brick.wrapS = brick.wrapT = THREE.RepeatWrapping; brick.repeat.set(1, 4);
    for (const k of [-1, 1]) add(box(0.5, H, 0.5), solid(0xffffff, {map: brick}), k * (w / 2 - 0.1), H / 2, -0.1, g);
    add(box(w + 0.5, 0.75, 0.6), solid(old ? 0x3c5148 : 0x2b3342), 0, H + 0.27, -0.12, g);
    add(box(w - 0.6, 0.45, 0.3), solid(old ? 0x3c5148 : 0x2b3342), 0, 0.22, -0.1, g);
    for (let i = 1; i < (old ? 4 : 3); i++) add(box(old ? 0.1 : 0.05, H, 0.08), solid(0x232a36), (i / (old ? 4 : 3) - 0.5) * (w - 0.6), H / 2, 0, g);
    // Inside: a floor, shelves of goods, strip lights.
    const goods = tex(1024, 256, x => {
      x.fillStyle = old ? '#7f766a' : '#9aa7b8'; x.fillRect(0, 0, 1024, 256);
      for (let r = 0; r < 4; r++) { let px = 3; for (let k = 0; px < 1015; k++) { const gw = 10 + Math.floor(lwHash(k, r + n) * 18), gh = 26 + lwHash(k, r + 9) * 20, run = Math.floor(k / 3); x.fillStyle = ['#e3ddcc', '#7fb7c9', '#c9a56a', '#b4584a', '#6f9c62', '#8a93a3', '#dfd3b4'][Math.floor(lwHash(run, r + 40) * 7)]; x.fillRect(px, 58 + r * 62 - gh, gw - 2, gh); px += gw; } x.fillStyle = '#f2ecdd'; x.fillRect(0, 58 + r * 62, 1024, 4); }
    });
    const inside = [add(flat(w, 2.7), plain(0xffffff, {map: goods}), 0, 1.35, -deep, g), add(flat(w, 1), plain(old ? 0x928b80 : 0xa9b6c6), 0, 3.1, -deep, g), add(flat(w, deep), plain(old ? 0x7c7266 : 0x8792a2), 0, 0.02, -deep / 2, g)];
    inside[2].rotation.x = -Math.PI / 2;
    for (const k of [-1, 1]) { const m = add(flat(deep, H), plain(old ? 0x6f695f : 0x77828f), k * (w / 2 - 0.1), H / 2, -deep / 2, g); m.rotation.y = -k * Math.PI / 2; inside.push(m); }
    const base = inside.map(m => m.material.color.clone()), strips = [1.6, 4].map(z => add(box(w - 1, 0.05, 0.16), plain(0xffffff), 0, H - 0.12, -z, g));
    const lamp = new THREE.PointLight(warm, 0, 15, 1.3); lamp.position.set(0, 2.9, -1.4); g.add(lamp);
    const spill = add(flat(w * 1.5, 7), light({color: warm}), 0, 0.02, 2.2, g); spill.rotation.x = -Math.PI / 2;
    // Tills: a counter, its lit number, and someone behind it.
    const T = s.tills, step = (w - 1) / T, at = k => (k + 0.5 - T / 2) * step, wide = Math.min(0.9, step * 0.72);
    const tills = Array.from({length: T}, (_, k) => {
      add(lwRoundedBox(THREE, wide * 0.8, 0.85, 0.9, 0.05), solid(old ? 0x8a5f3c : 0x55637a), at(k), 0, -3, g);
      const size = Math.min(0.74, step * 0.8), num = add(flat(size, size), plain(0xffffff, {transparent: true, map: tex(128, 128, x => { x.fillStyle = '#fff'; lwRound(x, 4, 4, 120, 120, 24); x.fill(); x.fillStyle = '#0a0f1a'; x.font = `800 ${k > 8 ? 74 : 88}px ${plan.display}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(k + 1), 64, 70); })}), at(k), 2.62, -2.7, g);
      return num;
    });
    const staff = lwPeople(THREE, g, T), Q = old ? 7 : T * 2, queue = lwPeople(THREE, g, Q), B = 26, rush = lwPeople(THREE, g, B);
    for (let k = 0; k < T; k++) staff.body.setColorAt(k, K.copy(tone).lerp(new THREE.Color('#ffffff'), 0.15));
    const shutter = s.shutter ? add(flat(w - 0.5, H).translate(0, -H / 2, 0), solid(0xffffff, {map: tex(16, 256, x => { x.fillStyle = '#5a6474'; x.fillRect(0, 0, 16, 256); for (let i = 0; i < 18; i++) { x.fillStyle = '#39414f'; x.fillRect(0, i * 14.2, 16, 4); x.fillStyle = '#76819a'; x.fillRect(0, i * 14.2 + 5, 16, 2); } })}), 0, H, 0.1, g) : null;

    // The name over the shop: letters with a little depth, on a rail, over the bar.
    const chars = Array.from(s.sign), L = chars.length, cw = s.sw / L, signs = new THREE.Group(); signs.position.set(0, 4.24, 0.2); g.add(signs);
    for (const y of [0.12, 1.0]) add(box(s.sw, 0.03, 0.03), solid(0x2c3444), 0, y * cw, -0.3, signs);
    const letters = chars.map((ch, i) => {
      const lg = new THREE.Group(); lg.position.set((i + 0.5) * cw - s.sw / 2, 0, 0); lg.scale.setScalar(cw); signs.add(lg);
      const map = letter(ch, (x, c) => { x.fillStyle = '#fff'; x.fillText(c, 128, 360); }), plane = flat(1, 460 / 256).translate(0, 460 / 512 - 100 / 256, 0);
      const sides = [0.05, 0.1, 0.15, 0.2].map(z => add(plane, plain(0x131a28, {map, transparent: true, alphaTest: 0.4}), 0, 0, -z, lg));
      const front = add(plane, plain(0xffffff, {map, transparent: true, depthWrite: false}), 0, 0, 0, lg); front.renderOrder = 3;
      const soft = add(flat(2.6, 2.9), light({color: s.color}), 0, 0.42, -0.25, lg), gone = s.missing && s.missing.i === i;
      // Where a letter hung: its bracket, the shape it left.
      const ghost = gone ? add(plane, plain(0x5d6880, {transparent: true, depthWrite: false, map: letter(ch, (x, c) => { x.strokeStyle = '#fff'; x.lineWidth = 11; x.strokeText(c, 128, 360); })}), 0, 0, 0.01, lg) : null;
      return {lg, front, sides, soft, ghost, keys: s.letters[i]};
    });
    const tube = add(box(1, 0.16, 0.1), plain(0x1b2230), 0, 4, 0.24, g), lit = add(box(1, 0.16, 0.12), plain(s.color), 0, 4, 0.25, g), halo = add(flat(1, 1.3), light({color: s.color}), 0, 4, 0.2, g);
    tube.scale.x = s.sw;
    // A letter as the street's lamp: light falling from it, and the pool it makes.
    const lampKey = s.lamp, lx = lampKey ? (lampKey.i + 0.5) * cw - s.sw / 2 : 0;
    const fall = lampKey ? {
      pool: add(flat(2, 2), light({color: s.color}), lx, 0.03, 2.6, g), wall: add(flat(2, 2), light({color: s.color}), lx, 3.2, 0.32, g),
      bulb: new THREE.PointLight(tone.clone().lerp(new THREE.Color('#ffffff'), 0.3), 0, 4 + lampKey.reach * 2.2, 1.1),
      who: lwPeople(THREE, g, 1)
    } : null;
    if (fall) { fall.pool.rotation.x = -Math.PI / 2; fall.bulb.position.set(lx, 3.9, 2.6); g.add(fall.bulb); }
    // What a letter means, on a small plate under it.
    const tags = s.tags.map(k => {
      const wide = 90 + 78 * k.text.length, m = add(flat(k.size * wide / 180, k.size), plain(0xffffff, {transparent: true, depthTest: false, map: tex(wide, 180, x => { x.fillStyle = '#0a1020'; lwRound(x, 5, 5, wide - 10, 170, 46); x.fill(); x.strokeStyle = s.color; x.lineWidth = 8; x.stroke(); x.fillStyle = '#fff'; x.font = `800 112px ${plan.display}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(k.text, wide / 2, 97); })}), (k.i + 0.5) * cw - s.sw / 2, 3.86 - k.size / 2, 0.5, g);
      return {m, k};
    });
    // The year, on a board standing outside.
    const board = s.since ? new THREE.Group() : null;
    if (board) {
      board.position.set(w * 0.16, 0, 5); board.rotation.y = -0.1; g.add(board);
      add(lwRoundedBox(THREE, 2.5, 1.45, 0.12, 0.05), solid(old ? 0x6b4a2e : 0xb9c4d4), 0, 0, -0.08, board);
      board.userData.say = add(flat(2.28, 1.22), plain(0xffffff, {map: tex(600, 322, x => { x.fillStyle = old ? '#1d2a26' : '#101a2c'; x.fillRect(0, 0, 600, 322); x.fillStyle = old ? '#f4ead2' : '#ffffff'; x.font = `800 215px ${plan.display}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s.since, 300, 172); })}), 0, 0.73, 0.0, board);
    }
    // Someone puts the letter back.
    const ladder = s.missing?.back === undefined ? null : new THREE.Group(), hand = ladder ? lwPeople(THREE, g, 1) : null;
    if (ladder) { const lx2 = (s.missing.i + 0.5) * cw - s.sw / 2 + 0.85; ladder.position.set(lx2, 0, 0.75); g.add(ladder); for (const k of [-1, 1]) add(box(0.07, 4.6, 0.07), solid(0xb99b6b), k * 0.28, 2.3, 0, ladder); for (let i = 1; i < 12; i++) add(box(0.56, 0.05, 0.06), solid(0xb99b6b), 0, i * 0.38, 0, ladder); hand.body.setColorAt(0, K.set(s.color)); }
    return {s, g, w, T, at, tone, inside, base, strips, lamp, spill, tills, staff, queue, Q, rush, B, shutter, H, letters, tube, lit, halo, fall, lx, cw, tags, board, ladder, hand, old};
  });

  // People going by, both ways, all evening.
  const N = Math.round(span * 0.95), walkers = lwPeople(THREE, root, N), dark = new THREE.Color('#05070b');
  return (t, state) => {
    const day = lwProgress(st.dusk, t), busy = lwProgress(st.people, t);
    sky.material.color.setScalar(day);
    for (const m of town) m.material.color.setScalar(0.85 * day);
    for (let i = 0; i < N; i++) {
      const way = lwHash(i, 1) < 0.5 ? 1 : -1, v = 0.75 + 0.55 * lwHash(i, 2), x = left + ((((lwHash(i, 3) * span + way * v * t) % span) + span) % span);
      walkers.put(i, x, 1 + 2.4 * lwHash(i, 4), 1.12 * (lwHash(i, 5) < busy ? 1 : 0), t * 0.9 + i, 0, way * 1.25);
    }
    walkers.done();
    for (const p of shops) {
      const {s} = p, house = lwProgress(s.house, t), open = lwProgress(s.open, t), rush = lwProgress(s.rush, t);
      p.inside.forEach((m, i) => m.material.color.copy(p.base[i]).multiplyScalar(0.004 + 0.98 * house));
      for (const m of p.strips) m.material.color.setScalar(0.01 + 1.9 * house);
      p.lamp.intensity = 26 * house; p.spill.material.opacity = 0.42 * house;
      p.tills.forEach((m, k) => { const u = lwSpan(open, k, 1); m.material.color.setScalar(house * (0.06 + 1.2 * u + 1.2 * u * (1 - lwSpan(open, k + 1, 1.5)))); m.scale.setScalar(1 + 0.25 * Math.sin(Math.PI * lwSpan(open, k, 1.4))); p.staff.put(k, p.at(k), -3.85, 1.1 * u, rush > 0.1 ? t * 0.5 + k : 0); });
      p.staff.done();
      // The old shop's one patient queue shuffles along; the new one's customers are already being served.
      for (let i = 0; i < p.Q; i++) {
        if (p.old) { const m = t * 0.16, go = Math.floor(m) + lwInOut(lwSpan(m % 1, 0.6, 0.4)), q = (((i + go) % p.Q) + p.Q) % p.Q; p.queue.put(i, -p.w / 2 + 1 + q * (p.w - 2) / (p.Q - 1), -1.25, 1.16 * Math.min(1, open) * Math.min(1, 4 * q + 0.001, 4 * (p.Q - 1 - q) + 0.001), m % 1 > 0.6 ? t : 0, 0, 0.5); }
        else { const k = i % p.T, u = lwSpan(open, k, 1), z = (((t * 0.55 + lwHash(i, 8) + (i >= p.T ? 0.5 : 0)) % 1) + 1) % 1; p.queue.put(i, p.at(k) + 0.25 * (lwHash(i, 9) - 0.5), -2.3 + 1.7 * z, 1.1 * u * Math.min(1, z * 6, (1 - z) * 6), t + i, 0, 0); }
      }
      p.queue.done();
      // People pouring in through the open front.
      for (let i = 0; i < p.B; i++) {
        const u = (((t * 0.36 + i / p.B) % 1) + 1) % 1, side = lwHash(i, 21) < 0.5 ? -1 : 1, e = lwOut(u * 1.25), z = 1.2 + 1.8 * lwHash(i, 23);
        p.rush.put(i, side * 10 * (1 - e) + (lwHash(i, 24) - 0.5) * (p.w - 1.6), z + (-2.3 - z) * lwInOut(lwSpan(u, 0.45, 0.5)), 1.14 * (rush > lwHash(i, 22) ? 1 : 0) * Math.min(1, u * 40, (1 - u) * 8), t * 1.1 + i, 0, -side * 1.2 * (1 - lwSpan(u, 0.4, 0.3)) + Math.PI * lwSpan(u, 0.5, 0.2));
      }
      p.rush.done();
      if (p.shutter) p.shutter.scale.y = Math.max(0.02, lwProgress(s.shutter, t));
      p.letters.forEach(({lg, front, sides, soft, ghost, keys}, i) => {
        let v = lwProgress(keys, t);
        if (ghost) {
          const back = s.missing.back === undefined ? 0 : lwSpan(t, s.missing.back - 0.35, 0.4), there = back > 0;
          front.visible = there; for (const m of sides) m.visible = there;
          ghost.material.color.set(0x5d6880).multiplyScalar((0.2 + 0.9 * day) * (1 - 0.75 * back));
          ghost.visible = t < (s.missing.gone ?? 1e9);
          // It goes back small and a little crooked.
          for (const m of [front, ...sides]) { m.scale.setScalar(0.66 + 0.5 * (1 - lwOut(back))); m.rotation.z = -0.2 - 0.1 * Math.exp(-5 * Math.max(0, t - (s.missing.back ?? 0))) * Math.sin(16 * (t - (s.missing.back ?? 0))); m.position.x = 0.04; m.position.y = 0.1; }
          if (!there) v = 0;
        }
        front.material.color.copy(p.tone).lerp(K.set('#ffffff'), 0.45 + 0.25 * Math.min(1, v)).multiplyScalar(0.1 * day + 1.35 * v);
        for (const m of sides) m.material.color.copy(p.tone).multiplyScalar(0.05 * day + 0.25 * v);
        soft.material.opacity = 0.3 * v * v;
      });
      const a = lwProgress(s.from, t), b = lwProgress(s.to, t), on = lwProgress(s.neon, t), W = s.sw;
      p.tube.material.color.set('#1b2230').multiplyScalar(Math.max(0.0, on));
      p.lit.visible = b - a > 0.004 && on > 0.01; p.lit.scale.x = Math.max(0.001, (b - a) * W); p.lit.position.x = ((a + b) / 2 - 0.5) * W; p.lit.material.color.copy(p.tone).multiplyScalar(1.15 * on);
      p.halo.scale.x = p.lit.scale.x * 1.3; p.halo.position.x = p.lit.position.x; p.halo.material.opacity = 0.4 * on * (p.lit.visible ? 1 : 0);
      if (p.fall) {
        const v = lwProgress(s.lamp.keys, t), r = s.lamp.reach;
        p.fall.pool.scale.set(r, Math.min(r, 3.1) * 1.1, 1); p.fall.pool.material.opacity = 0.75 * v; p.fall.wall.scale.set(r * 0.9, 2 + r * 0.2, 1); p.fall.wall.material.opacity = 0.2 * v;
        p.fall.bulb.intensity = (5 + 9 * r) * v;
        p.fall.who.put(0, p.lx - 0.5, 1.9, v > 0.02 ? 1.16 : 0, 0, 0, 0.35); p.fall.who.done();
      }
      for (const {m, k} of p.tags) { const u = lwOut(lwSpan(t, k.t, 0.25)) * (1 - lwSpan(t, k.out, 0.2)); m.visible = u > 0.01; m.material.opacity = u; m.scale.setScalar(0.8 + 0.2 * u); }
      if (p.board) { const u = lwOut(lwSpan(t, s.sinceAt, 0.2)); p.board.userData.say.material.color.setScalar(0.02 * house + 1.25 * u * Math.max(house, 0.1 * day)); p.board.visible = t < s.sinceOut; p.board.scale.setScalar(1 + 0.08 * Math.sin(Math.PI * lwSpan(t, s.sinceAt, 0.3))); }
      if (p.ladder) { const u = t > s.missing.back - 3 && t < s.missing.gone; p.ladder.visible = u; p.hand.body.visible = p.hand.head.visible = u; if (u) { const c = lwOut(lwSpan(t, s.missing.back - 2.6, 1.9)); D.position.set(p.ladder.position.x, 0, 0); p.hand.put(0, D.position.x, 1.0, 1.15, c > 0 && c < 1 ? t : 0, -0.12, Math.PI); for (const m of [p.hand.body, p.hand.head]) m.position.y = 2.55 * c; p.hand.done(); } }
    }
    // The evening's own light, instead of the world's.
    const sc = state.scene; sc.fog.color.copy(dark); sc.fog.near = 60; sc.fog.far = 200; sc.background.copy(dark).multiplyScalar(1);
    state.sun.key.intensity = 0.35 * day; state.sun.key.color.set(0x8fa6dc); state.sun.fill.intensity = 0.03 + 1.1 * day; sc.environmentIntensity = 0.02 + 0.22 * day;
  };
}

export {lwStreet};
