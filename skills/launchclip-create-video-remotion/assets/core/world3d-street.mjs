// A street of shops at dusk for the hardware world (world3d.mjs draws it; the plan comes from
// street-plan.mjs). A shop's name stands in lit letters over a neon bar; through its window
// there are tills and people. Everything that changes is a list of keys {t, v, dur}. Frame-pure, like world3d.mjs,
// whose helpers it uses; both files are inlined into the page together.

import {lwBack, lwHash, lwInOut, lwOut, lwSpan, lwCanvas, lwRound, lwRadialTexture, lwPeople, lwProgress, lwRoundedBox} from './world3d.mjs';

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

  // The sky (dusk, and the golden afternoon over it), the town behind with people home, the pavement and the road.
  const heaven = stops => tex(8, 512, x => { const g = x.createLinearGradient(0, 0, 0, 512); for (const [k, c] of stops) g.addColorStop(k, c); x.fillStyle = g; x.fillRect(0, 0, 8, 512); });
  const sky = add(flat(span + 160, 90), plain(0xffffff, {map: heaven([[0, '#241b52'], [0.42, '#35266c'], [0.51, '#74408a'], [0.59, '#cf5c74'], [0.67, '#ff9350'], [0.85, '#ffc071']])}), mid, 36, -46);
  const noon = add(flat(span + 160, 90), plain(0xffffff, {transparent: true, depthWrite: false, map: heaven([[0, '#4a8fd0'], [0.42, '#6f9fd8'], [0.51, '#d9b48e'], [0.6, '#ffae4f'], [0.7, '#ff9436'], [0.85, '#ffc46a']])}), mid, 36, -45.5);
  const homes = tex(256, 512, x => {
    x.fillStyle = '#3b2a55'; x.fillRect(0, 0, 256, 512);
    for (let r = 0; r < 10; r++) for (let c = 0; c < 5; c++) { const h = lwHash(r * 7 + c, 3); x.fillStyle = h < 0.34 ? '#ffcf7d' : h < 0.44 ? '#ffe9c2' : '#2c2045'; x.fillRect(18 + c * 47, 22 + r * 49, 24, 30); }
  });
  const town = [];
  for (let i = 0; i * 5.2 < span + 60; i++) { const h = 6 + 6 * lwHash(i, 1), w = 3.6 + 1.2 * lwHash(i, 2), m = add(flat(w, h), plain(0xffffff, {map: homes}), left - 26 + i * 5.2, h / 2 - 0.5, -14 - 8 * lwHash(i, 4)); town.push(m); }
  const slab = tex(256, 256, x => { x.fillStyle = '#57525f'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = `rgba(${lwHash(i, j) < 0.5 ? '30,24,44' : '200,185,190'},${0.05 + 0.1 * lwHash(i + 4, j)})`; x.fillRect(i * 64 + 2, j * 64 + 2, 60, 60); } x.fillStyle = '#3d3848'; for (let i = 0; i < 4; i++) { x.fillRect(i * 64, 0, 2, 256); x.fillRect(0, i * 64, 256, 2); } });
  slab.wrapS = slab.wrapT = THREE.RepeatWrapping; slab.repeat.set(span / 4, 1.6);
  add(flat(span + 40, 6), solid(0xffffff, {map: slab, roughness: 0.6}), mid, 0, 3).rotation.x = -Math.PI / 2;
  add(flat(span + 160, 46), solid(0x3a3048), mid, -0.05, -23).rotation.x = -Math.PI / 2;
  add(box(span + 40, 0.14, 0.18), solid(0x8a8494), mid, -0.06, 6.05);
  add(flat(span + 40, 30), solid(0x2a2634, {roughness: 0.8}), mid, -0.14, 21).rotation.x = -Math.PI / 2;
  // It has rained: the ground mirrors the street, in streaks and puddles.
  const pond = new THREE.WebGLRenderTarget(Math.round(plan.width / 2), Math.round(plan.height / 2), {type: THREE.HalfFloatType}), below = new THREE.PerspectiveCamera(), turn = new THREE.Vector3(), aim = new THREE.Vector3();
  const wet = add(flat(span + 40, 20), new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: {map: {value: pond.texture}, m: {value: new THREE.Matrix4()}, k: {value: 0.5}},
    vertexShader: 'uniform mat4 m; varying vec4 q; varying vec2 g; void main() { vec4 w = modelMatrix * vec4(position, 1.0); q = m * w; g = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D map; uniform float k; varying vec4 q; varying vec2 g;
      // Whole-number noise: a sine hash draws different puddles on each graphics driver.
      float h(vec2 i) { uvec2 q = uvec2(ivec2(i)); uint x = q.x * 1597334677u ^ q.y * 3812015801u; x = (x ^ (x >> 15u)) * 2246822519u; return float(x >> 12u) / 1048576.0; }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + 1.0), f.x), f.y); }
      void main() { vec2 u = q.xy / q.w; u.x += (n(g * vec2(5.0, 9.0)) - 0.5) * 0.008; vec3 c = vec3(0.0); for (int i = -4; i <= 4; i++) c += min(texture2D(map, u + vec2(0.0, float(i) * 0.0055)).rgb, vec3(1.6)); gl_FragColor = vec4(c / 9.0 * k * (0.35 + 0.9 * smoothstep(0.35, 0.7, n(g * vec2(0.7, 1.3)))), 1.0); }`}), mid, 0.012, 10);
  wet.rotation.x = -Math.PI / 2; wet.renderOrder = -0.5;
  wet.onBeforeRender = (renderer, world, cam) => {
    if (cam === below || !cam.isPerspectiveCamera) return;
    below.position.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(turn); aim.copy(below.position).add(turn); below.up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    for (const v of [below.position, aim, below.up]) v.y *= -1;
    below.lookAt(aim); below.updateMatrixWorld(); below.projectionMatrix.copy(cam.projectionMatrix); below.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    wet.material.uniforms.m.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(below.projectionMatrix).multiply(below.matrixWorldInverse);
    const to = renderer.getRenderTarget(), clear = renderer.autoClear; renderer.autoClear = true; wet.visible = veil.visible = false; renderer.setRenderTarget(pond); renderer.render(world, below); wet.visible = veil.visible = true; renderer.setRenderTarget(to); renderer.autoClear = clear;
  };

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
      add(lwRoundedBox(THREE, wide * 0.8, 1.05, 0.9, 0.05), solid(old ? 0x8a5f3c : 0x55637a), at(k), 0, -3, g);
      const size = Math.min(0.86, step * 0.88), num = add(flat(size, size), plain(0xffffff, {transparent: true, map: tex(128, 128, x => { x.fillStyle = '#fff'; lwRound(x, 4, 4, 120, 120, 24); x.fill(); x.fillStyle = '#0a0f1a'; x.font = `800 ${k > 8 ? 74 : 88}px ${plan.display}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(k + 1), 64, 70); })}), at(k), 2.62, -2.7, g);
      return num;
    });
    const staff = lwPeople(THREE, g, T), Q = old ? 7 : T * 2, queue = lwPeople(THREE, g, Q), B = 26, rush = lwPeople(THREE, g, B);
    for (let k = 0; k < T; k++) staff.body.setColorAt(k, K.copy(tone).lerp(new THREE.Color('#ffffff'), 0.15));
    const shutter = s.shutter ? add(flat(w - 0.5, H).translate(0, -H / 2, 0), solid(0xffffff, {map: tex(16, 256, x => { x.fillStyle = '#5a6474'; x.fillRect(0, 0, 16, 256); for (let i = 0; i < 18; i++) { x.fillStyle = '#39414f'; x.fillRect(0, i * 14.2, 16, 4); x.fillStyle = '#76819a'; x.fillRect(0, i * 14.2 + 5, 16, 2); } })}), 0, H, 0.1, g) : null;

    // The name over the shop: letters with a little depth, on a rail, over the bar.
    const chars = Array.from(s.sign), L = chars.length, cw = s.sw / L, signs = new THREE.Group(); signs.position.set(0, 4.24, 0.2); g.add(signs);
    const high = L > 3 ? 1.66 * cw : 1.3 * cw, panel = add(lwRoundedBox(THREE, s.sw + 0.5, high + 0.42, 0.12, 0.06), plain(old ? 0x13243a : 0x191c30), 0, -0.2, -0.34, signs), frame = add(lwRoundedBox(THREE, s.sw + 0.62, high + 0.54, 0.1, 0.06), plain(old ? 0xc08a4a : 0x6f7c9c), 0, -0.26, -0.38, signs);
    const letters = chars.map((ch, i) => {
      const lg = new THREE.Group(); lg.position.set((i + 0.5) * cw - s.sw / 2, 0, 0); lg.scale.setScalar(cw); signs.add(lg);
      // The star of the sign is a sticker: the one thing on it that shines.
      const star = s.star === i, map = letter(ch, (x, c) => { if (star) { const f = x.createLinearGradient(0, 50, 0, 360); f.addColorStop(0, '#8fb6ff'); f.addColorStop(0.5, '#4f8cff'); f.addColorStop(1, '#2f62c8'); x.font = `800 426px ${face}`; x.lineWidth = 32; x.strokeStyle = '#eef3ff'; x.strokeText(c, 128, 360); x.fillStyle = f; } else x.fillStyle = '#fff'; x.fillText(c, 128, 360); }), plane = flat(1, 460 / 256).translate(0, 460 / 512 - 100 / 256, 0);
      const sides = [0.05, 0.1, 0.15, 0.2].map(z => add(plane, plain(0x131a28, {map, transparent: true, alphaTest: 0.4}), 0, 0, -z, lg));
      const front = add(plane, plain(0xffffff, {map, transparent: true, depthWrite: false}), 0, 0, 0, lg); front.renderOrder = 3;
      const soft = add(flat(2.6, 2.9), light({color: s.color}), 0, 0.42, -0.25, lg), gone = s.missing && s.missing.i === i;
      // Where a letter hung: its bracket, the shape it left.
      const ghost = gone ? add(plane, plain(0x5d6880, {transparent: true, depthWrite: false, map: letter(ch, (x, c) => { x.strokeStyle = '#fff'; x.lineWidth = 11; x.strokeText(c, 128, 360); })}), 0, 0, 0.01, lg) : null;
      soft.material.depthTest = !star;
      const flare = star ? [0, 1].map(k => { const m = add(flat(1.5, 0.09), light({color: 0xffffff}), 0.32, 1.12, 0.06, lg); m.rotation.z = k * Math.PI / 2; m.renderOrder = 4; return m; }) : [];
      return {lg, front, sides, soft, ghost, star, flare, keys: s.letters[i]};
    });
    const tube = add(box(1, 0.02 * s.sw, 0.1), plain(0x1b2230), 0, 4, 0.24, g), lit = add(box(1, 0.02 * s.sw, 0.12), plain(s.color), 0, 4, 0.25, g), halo = add(flat(1, 1.3), light({color: s.color}), 0, 4, 0.2, g);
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
      board.position.set(w * 0.11, 0, 3.6); board.rotation.y = -0.1; g.add(board);
      add(lwRoundedBox(THREE, 2.5, 1.45, 0.12, 0.05), solid(old ? 0x6b4a2e : 0xb9c4d4), 0, 0, -0.08, board);
      board.userData.say = add(flat(2.28, 1.22), plain(0xffffff, {map: tex(600, 322, x => { x.fillStyle = old ? '#1d2a26' : '#101a2c'; x.fillRect(0, 0, 600, 322); x.fillStyle = old ? '#f4ead2' : '#ffffff'; x.font = `800 ${Math.min(215, 800 / s.since.length)}px ${plan.display}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s.since, 300, 172); })}), 0, 0.73, 0.0, board);
    }
    // Opening day: bunting, and a ribbon across the door that is cut.
    const party = s.party === undefined ? null : {flags: [], ribbon: []};
    if (party) {
      const cloth = new THREE.BufferGeometry(); cloth.setAttribute('position', new THREE.Float32BufferAttribute([-0.17, 0, 0, 0, -0.42, 0, 0.17, 0, 0], 3));
      for (const [y, sag, n2, W2, z] of [[3.5, 0.5, 18, w, 0.62], [6.5, -0.0, 20, w + 1.4, 0.5]]) for (let i = 0; i < n2; i++) { const u = (i + 0.5) / n2, m = add(cloth, plain(['#ff5a4d', '#ffd23f', '#ffffff', '#38b6a0', '#4f8cff'][i % 5], {side: THREE.DoubleSide}), (u - 0.5) * W2, y - (sag || 0.35) * 4 * (u % 0.5) * (0.5 - u % 0.5) * 2, z, g); party.flags.push(m); }
      for (const k of [-1, 1]) { add(box(0.12, 1.35, 0.12), solid(0xe8c36a, {metalness: 0.4}), k * 2.3, 0.67, 3.1, g); const h = new THREE.Group(); h.position.set(k * 2.3, 1.2, 3.1); g.add(h); add(box(2.3, 0.2, 0.03), solid(0xe0332f, {emissive: 0x7a1210}), -k * 1.15, 0, 0, h); add(new THREE.TorusGeometry(0.2, 0.07, 10, 20), solid(0xe0332f, {emissive: 0x7a1210}), -k * 2.12, 0.1, 0.04, h); party.ribbon.push([h, k]); }
    }
    // Someone puts the letter back.
    const ladder = s.missing?.back === undefined ? null : new THREE.Group(), hand = ladder ? lwPeople(THREE, g, 1) : null;
    if (ladder) { const lx2 = (s.missing.i + 0.5) * cw - s.sw / 2 + 0.85; ladder.position.set(lx2, 0, 0.75); g.add(ladder); for (const k of [-1, 1]) add(box(0.07, 4.6, 0.07), solid(0xb99b6b), k * 0.28, 2.3, 0, ladder); for (let i = 1; i < 12; i++) add(box(0.56, 0.05, 0.06), solid(0xb99b6b), 0, i * 0.38, 0, ladder); hand.body.setColorAt(0, K.set(s.color)); }
    return {s, g, w, T, at, tone, inside, base, strips, lamp, spill, tills, staff, queue, Q, rush, B, shutter, H, letters, tube, lit, halo, fall, lx, cw, tags, board, party, panel, frame, ladder, hand, old};
  });

  // People going by, both ways, all evening.
  const N = Math.round(span * 0.6), walkers = lwPeople(THREE, root, N), dark = new THREE.Color('#05070b'), warmth = new THREE.Color(), C = st.crowd.length;
  // The people with something to do, in three groups so they do not jump together.
  const crowd = [0, 1, 2].map(() => C ? lwPeople(THREE, root, Math.ceil(C / 3)) : null);
  for (let i = 0; i < C; i++) crowd[i % 3].body.setColorAt(Math.floor(i / 3), K.set(['#e4573d', '#2f9e8f', '#f2b632', '#3f6fd8', '#f4efe4', '#8a4fb0', '#e88aa8'][(i * 3 + Math.floor(i / 7)) % 7]));
  // With the lights out the street is exactly the frame's near-black, so it can cut to a flat scene unseen.
  const veil = add(flat(2, 2), new THREE.ShaderMaterial({transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: {c: {value: new THREE.Color()}}, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform vec3 c; void main() { gl_FragColor = vec4(c, 1.0); }'}), 0, 0, 0);
  veil.frustumCulled = false; veil.renderOrder = 99;
  return (t, state) => {
    const sun = lwProgress(st.dusk, t), day = Math.min(1, sun), gold = Math.max(0, sun - 1), busy = lwProgress(st.people, t), joy = lwProgress(st.joy, t);
    sky.material.color.set(0x5b78ff).lerp(K.set('#ffffff'), day).multiplyScalar(day); noon.material.opacity = gold; noon.visible = gold > 0;
    for (const m of town) m.material.color.set(0xffffff).lerp(K.set(0xffb98a), gold).multiplyScalar((0.8 + 0.5 * gold) * day);
    veil.material.uniforms.c.value.setRGB(0.007, 0.0088, 0.012).multiplyScalar(1 - day); // #05070b once tone mapped
    wet.material.uniforms.k.value = 0.55 - 0.3 * gold;
    st.crowd.forEach((path, i) => {
      let n = 0; while (n + 1 < path.length && t >= path[n + 1].t) n++;
      const a = path[Math.max(0, n - 1)], b = path[n], u = n ? lwSpan(t, b.t, b.dur) : 1, e = lwInOut(u), go = u < 1, step = Math.floor(t * 0.8 + 3 * lwHash(i, 6)), peek = lwHash(i, step + 30), gone = b.in && u >= 1;
      const dx = b.x - a.x, dz = b.z - a.z, face = go ? Math.atan2(dx, dz) : peek < 0.55 ? Math.PI : peek < 0.78 ? 1.2 : -1.2;
      crowd[i % 3].put(Math.floor(i / 3), a.x + dx * e + (go ? 0 : 0.05 * Math.sin(t * 2 + i)), a.z + dz * e, gone ? 0 : 1.4 + 0.16 * lwHash(i, 7), go || joy > 0.1 ? t * 1.3 + i : 0, go ? 0 : 0.06 * Math.sin(t * 1.7 + 2 * i), face);
    });
    crowd.forEach((c, i) => { if (!c) return; c.done(); for (const m of [c.body, c.head]) m.position.y = 0.3 * joy * Math.abs(Math.sin(t * 5.5 + i * 1.1)); });
    for (let i = 0; i < N; i++) {
      const way = lwHash(i, 1) < 0.5 ? 1 : -1, v = 0.75 + 0.55 * lwHash(i, 2), x = left + ((((lwHash(i, 3) * span + way * v * t) % span) + span) % span);
      walkers.put(i, x, 0.8 + 1.7 * lwHash(i, 4), 1.45 * (lwHash(i, 5) < busy ? 1 : 0), t * 0.9 + i, 0, way * 1.25);
    }
    walkers.done();
    for (const p of shops) {
      const {s} = p, house = lwProgress(s.house, t), open = lwProgress(s.open, t), rush = lwProgress(s.rush, t);
      p.inside.forEach((m, i) => m.material.color.copy(p.base[i]).multiplyScalar(0.004 + 0.98 * house));
      for (const m of p.strips) m.material.color.setScalar(0.01 + 1.9 * house);
      p.lamp.intensity = 26 * house; p.spill.material.opacity = 0.42 * house;
      p.tills.forEach((m, k) => { const u = lwSpan(open, k, 1); m.material.color.setScalar(house * (0.06 + 1.2 * u + 1.2 * u * (1 - lwSpan(open, k + 1, 1.5)))); m.scale.setScalar(1 + 0.25 * Math.sin(Math.PI * lwSpan(open, k, 1.4))); p.staff.put(k, p.at(k), -3.85, 1.4 * u, rush > 0.1 ? t * 0.5 + k : 0); });
      p.staff.done();
      // The old shop's one patient queue shuffles along; the new one's customers are already being served.
      for (let i = 0; i < p.Q; i++) {
        if (p.old) { const m = t * 0.16, go = Math.floor(m) + lwInOut(lwSpan(m % 1, 0.6, 0.4)), q = (((i + go) % p.Q) + p.Q) % p.Q; p.queue.put(i, -p.w / 2 + 1 + q * (p.w - 2) / (p.Q - 1), -1.25, 1.45 * Math.min(1, open) * Math.min(1, 4 * q + 0.001, 4 * (p.Q - 1 - q) + 0.001), m % 1 > 0.6 ? t : 0, 0, 0.5); }
        else { const k = i % p.T, u = lwSpan(open, k, 1), z = (((t * 0.55 + lwHash(i, 8) + (i >= p.T ? 0.5 : 0)) % 1) + 1) % 1; p.queue.put(i, p.at(k) + 0.25 * (lwHash(i, 9) - 0.5), -2.3 + 1.7 * z, 1.35 * u * Math.min(1, z * 6, (1 - z) * 6), t + i, 0, 0); }
      }
      p.queue.done();
      // People pouring in through the open front.
      for (let i = 0; i < p.B; i++) {
        const u = (((t * 0.36 + i / p.B) % 1) + 1) % 1, side = lwHash(i, 21) < 0.5 ? -1 : 1, e = lwOut(u * 1.25), z = 1.2 + 1.8 * lwHash(i, 23);
        p.rush.put(i, side * 10 * (1 - e) + (lwHash(i, 24) - 0.5) * (p.w - 1.6), z + (-2.3 - z) * lwInOut(lwSpan(u, 0.45, 0.5)), 1.45 * (rush > lwHash(i, 22) ? 1 : 0) * Math.min(1, u * 40, (1 - u) * 8), t * 1.1 + i, 0, -side * 1.2 * (1 - lwSpan(u, 0.4, 0.3)) + Math.PI * lwSpan(u, 0.5, 0.2));
      }
      p.rush.done();
      if (p.shutter) p.shutter.scale.y = Math.max(0.02, lwProgress(s.shutter, t));
      p.panel.material.color.set(p.old ? 0x13243a : 0x191c30).multiplyScalar(day); p.frame.material.color.set(p.old ? 0xc08a4a : 0x6f7c9c).multiplyScalar(day);
      p.letters.forEach(({lg, front, sides, soft, ghost, star, flare, keys}, i) => {
        let v = lwProgress(keys, t);
        if (p.letters.length > 3) lg.scale.y = p.cw * (1 + 0.3 * day);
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
        if (star) front.material.color.setScalar(0.12 * day + 0.6 * v);
        flare.forEach((m, k) => { const u = v * (0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(t * 2.6)), 3)); m.material.opacity = 0.9 * u * day; m.scale.x = 0.5 + u; m.visible = !s.missing; });
        for (const m of sides) m.material.color.copy(p.tone).multiplyScalar(0.05 * day + 0.25 * v);
        soft.material.opacity = 0.3 * v * v * (star ? day : 1);
      });
      const a = lwProgress(s.from, t), b = lwProgress(s.to, t), on = lwProgress(s.neon, t), W = s.sw;
      p.tube.material.color.set('#1b2230').multiplyScalar(Math.max(0.0, on));
      p.lit.visible = b - a > 0.004 && on > 0.01; p.lit.scale.x = Math.max(0.001, (b - a) * W); p.lit.position.x = ((a + b) / 2 - 0.5) * W; p.lit.material.color.copy(p.tone).multiplyScalar(1.15 * on);
      p.halo.scale.x = p.lit.scale.x * 1.3; p.halo.position.x = p.lit.position.x; p.halo.material.opacity = 0.4 * on * (p.lit.visible ? 1 : 0);
      if (p.fall) {
        const v = lwProgress(s.lamp.keys, t), r = s.lamp.reach;
        p.fall.pool.scale.set(r, Math.min(r, 3.1) * 1.1, 1); p.fall.pool.material.opacity = 0.75 * v; p.fall.wall.scale.set(r * 0.9, 2 + r * 0.2, 1); p.fall.wall.material.opacity = 0.2 * v;
        p.fall.bulb.intensity = (5 + 9 * r) * v;
        p.fall.who.put(0, p.lx - 0.5, 1.9, v > 0.02 ? 1.5 : 0, 0, 0, 0.35); p.fall.who.done();
      }
      for (const {m, k} of p.tags) { const u = lwOut(lwSpan(t, k.t, 0.25)) * (1 - lwSpan(t, k.out, 0.2)); m.visible = u > 0.01; m.material.opacity = u; m.scale.setScalar(0.8 + 0.2 * u); }
      if (p.party) {
        const c = lwSpan(t, s.party, 0.55);
        p.party.flags.forEach((m, i) => { m.rotation.x = 0.35 * Math.sin(t * 3.1 + i * 0.7); m.material.color.copy(m.userData.c || (m.userData.c = m.material.color.clone())).multiplyScalar(day); });
        for (const [h, k] of p.party.ribbon) h.rotation.z = k * (1.45 * lwInOut(c) - 0.12 * Math.sin(9 * c) * (1 - c));
      }
      if (p.board) { const u = lwSpan(t, s.sinceAt - 0.1, 0.35); p.board.userData.say.material.color.setScalar(0.1 * day + 1.1 * Math.max(house, 0.1 * day)); p.board.visible = u > 0 && t < s.sinceOut; p.board.scale.setScalar(Math.max(0.01, lwBack(u))); }
      if (p.ladder) { const u = t > s.missing.back - 3 && t < s.missing.gone; p.ladder.visible = u; p.hand.body.visible = p.hand.head.visible = u; if (u) { const c = lwOut(lwSpan(t, s.missing.back - 2.6, 1.9)); D.position.set(p.ladder.position.x, 0, 0); p.hand.put(0, D.position.x, 1.0, 1.45, c > 0 && c < 1 ? t : 0, -0.12, Math.PI); for (const m of [p.hand.body, p.hand.head]) m.position.y = 2.1 * c; p.hand.done(); } }
    }
    // The evening's own light, instead of the world's.
    const sc = state.scene; sc.fog.color.copy(dark); sc.fog.near = 60; sc.fog.far = 200; sc.background.copy(dark).multiplyScalar(1);
    state.sun.key.intensity = (0.75 + 1.5 * gold) * day; state.sun.key.color.copy(warmth.set(0xffa877)).lerp(K.set(0xffd9a0), gold); state.sun.fill.color.set(0xb79fe0); state.sun.fill.intensity = 0.03 + (1.5 + 0.6 * gold) * day; sc.environmentIntensity = 0.02 + 0.3 * day;
  };
}

export {lwStreet};
