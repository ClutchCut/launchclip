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
  // Each sky brings its own light: [its colours, sun, how strong, air, how strong, the town's tint, how wet the ground looks].
  const SKIES = {
    dusk: [['#241b52', '#35266c', '#74408a', '#cf5c74', '#ff9350', '#ffc071'], 0xffa877, 0.75, 0xb79fe0, 1.53, 0xffffff, 0.55],
    golden: [['#4a8fd0', '#6f9fd8', '#d9b48e', '#ffae4f', '#ff9436', '#ffc46a'], 0xffd9a0, 2.25, 0xb79fe0, 2.13, 0xffb98a, 0.25],
    autumn: [['#2f4350', '#3c5563', '#5f7a83', '#8f9a8c', '#cfa870', '#e6b87a'], 0xffd2a0, 0.8, 0xb4c8d0, 1.7, 0xd9c8b0, 0.6],
    morning: [['#0f6fd8', '#1b80e6', '#3798f0', '#62b4f6', '#95d0f9', '#e0f2ff'], 0xfff4e0, 2.5, 0xd4e8ff, 2.5, 0xffffff, 0.14]
  };
  const [air, later] = st.sky.map(k => SKIES[k]), stops = a => heaven(a[0].map((c, i) => [[0, 0.42, 0.51, 0.59, 0.67, 0.85][i], c])), clear = st.sky.includes('morning');
  const sky = add(flat(span + 160, 90), plain(0xffffff, {map: stops(air)}), mid, 36, -46);
  const noon = add(flat(span + 160, 90), plain(0xffffff, {transparent: true, depthWrite: false, map: stops(later)}), mid, 36, -45.5);
  const houses = (wall, lit, warm, off) => tex(256, 512, x => {
    x.fillStyle = wall; x.fillRect(0, 0, 256, 512);
    for (let r = 0; r < 10; r++) for (let c = 0; c < 5; c++) { const h = lwHash(r * 7 + c, 3); x.fillStyle = h < 0.34 ? lit : h < 0.44 ? warm : off; x.fillRect(18 + c * 47, 22 + r * 49, 24, 30); }
  });
  const homes = houses('#3b2a55', '#ffcf7d', '#ffe9c2', '#2c2045'), glass = clear ? houses('#7fb2d6', '#d8f1ff', '#ffffff', '#5b95c2') : homes, modern = x => st.shops.some(q => !q.old && Math.abs(q.x - x) < 15);
  const town = [];
  for (let i = 0; i * 5.2 < span + 60; i++) { const tx = left - 26 + i * 5.2, h = (6 + 6 * lwHash(i, 1)) * (clear && modern(tx) ? 1.9 : 1), w = 3.6 + 1.2 * lwHash(i, 2), m = add(flat(w, h), plain(0xffffff, {map: modern(tx) ? glass : homes}), tx, h / 2 - 0.5, -14 - 8 * lwHash(i, 4)); town.push(m); }
  const slab = tex(256, 256, x => { x.fillStyle = '#57525f'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = `rgba(${lwHash(i, j) < 0.5 ? '30,24,44' : '200,185,190'},${0.05 + 0.1 * lwHash(i + 4, j)})`; x.fillRect(i * 64 + 2, j * 64 + 2, 60, 60); } x.fillStyle = '#3d3848'; for (let i = 0; i < 4; i++) { x.fillRect(i * 64, 0, 2, 256); x.fillRect(0, i * 64, 256, 2); } });
  slab.wrapS = slab.wrapT = THREE.RepeatWrapping; slab.repeat.set(span / 4, 1.6);
  add(flat(span + 40, 6), solid(0xffffff, {map: slab, roughness: 0.6}), mid, 0, 3).rotation.x = -Math.PI / 2;
  add(flat(span + 160, 46), solid(0x3a3048), mid, -0.05, -23).rotation.x = -Math.PI / 2;
  add(box(span + 40, 0.14, 0.18), solid(0x8a8494), mid, -0.06, 6.05);
  add(flat(span + 40, 30), solid(clear ? 0x565b68 : 0x2a2634, {roughness: 0.8}), mid, -0.14, 21).rotation.x = -Math.PI / 2;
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
    const to = renderer.getRenderTarget(), clear = renderer.autoClear; renderer.autoClear = true; const hid = [wet, veil, ...plates].filter(m => m.visible); for (const m of hid) m.visible = false; renderer.setRenderTarget(pond); renderer.render(world, below); for (const m of hid) m.visible = true; renderer.setRenderTarget(to); renderer.autoClear = clear;
  };

  const face = st.mono, letter = (ch, draw) => tex(256, 460, x => { x.font = `700 426px ${face}`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; draw(x, ch); });
  const plates = []; // what explains the street is not in it, so the ground does not mirror it
  const shops = st.shops.map((s, n) => {
    const g = new THREE.Group(); g.position.x = s.x; root.add(g);
    const w = s.w, tone = new THREE.Color(s.color), hue = i => new THREE.Color(s.hues[i] ?? s.color), old = s.old, H = 3.45, deep = 6, warm = new THREE.Color(old ? '#efeade' : '#e8f1ff');
    // The front: two piers, the fascia the bar hangs on, a sill, and a shallow roof.
    const brick = tex(128, 128, x => { x.fillStyle = old ? '#6d5148' : clear ? '#b9d6ea' : '#58616f'; x.fillRect(0, 0, 128, 128); x.fillStyle = 'rgba(0,0,0,0.28)'; if (old) for (let r = 0; r < 8; r++) { x.fillRect(0, r * 16, 128, 2); for (let c = 0; c < 5; c++) x.fillRect(c * 32 + (r % 2) * 16, r * 16, 2, 16); } else x.fillRect(0, 0, 3, 128); });
    brick.wrapS = brick.wrapT = THREE.RepeatWrapping; brick.repeat.set(1, 4);
    for (const k of [-1, 1]) add(box(0.5, H, 0.5), solid(0xffffff, {map: brick}), k * (w / 2 - 0.1), H / 2, -0.1, g);
    const trim = old ? 0x3c5148 : clear ? 0xdbe7f2 : 0x2b3342;
    add(box(w + 0.5, 0.75, 0.6), solid(trim), 0, H + 0.27, -0.12, g);
    add(box(w - 0.6, 0.45, 0.3), solid(trim), 0, 0.22, -0.1, g);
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
      const soft = add(flat(2.6, 2.9), light({color: hue(i)}), 0, 0.42, -0.25, lg), gone = s.missing && s.missing.i === i;
      // Where a letter hung: its bracket, the shape it left.
      const ghost = gone ? add(plane, plain(0x5d6880, {transparent: true, depthWrite: false, map: letter(ch, (x, c) => { x.strokeStyle = '#fff'; x.lineWidth = 11; x.strokeText(c, 128, 360); })}), 0, 0, 0.01, lg) : null;
      soft.material.depthTest = !star;
      const flare = star ? [0, 1].map(k => { const m = add(flat(1.5, 0.09), light({color: 0xffffff}), 0.32, 1.12, 0.06, lg); m.rotation.z = k * Math.PI / 2; m.renderOrder = 4; return m; }) : [];
      return {lg, front, sides, soft, ghost, star, flare, tone: hue(i), own: Boolean(s.hues[i]), keys: s.letters[i]};
    });
    const tube = add(box(1, 0.02 * s.sw, 0.1), plain(0x1b2230), 0, 4, 0.24, g), lit = add(box(1, 0.02 * s.sw, 0.12), plain(s.color), 0, 4, 0.25, g), halo = add(flat(1, 1.3), light({color: s.color}), 0, 4, 0.2, g);
    tube.scale.x = s.sw;
    // A letter as the street's lamp: light falling from it, and the pool it makes.
    const lampKey = s.lamp, lx = lampKey ? (lampKey.i + 0.5) * cw - s.sw / 2 : 0;
    const fall = lampKey ? {
      pool: add(flat(2, 2), light({color: hue(lampKey.i)}), lx, 0.03, 2.6, g), wall: add(flat(2, 2), light({color: hue(lampKey.i)}), lx, 3.2, 0.32, g),
      bulb: new THREE.PointLight(hue(lampKey.i).lerp(new THREE.Color('#ffffff'), 0.3), 0, 4 + lampKey.reach * 2.2, 1.1),
      who: lwPeople(THREE, g, 1)
    } : null;
    if (fall) { fall.pool.rotation.x = -Math.PI / 2; fall.bulb.position.set(lx, 3.9, 2.6); g.add(fall.bulb); }
    // What a letter means, on a small plate under it.
    const tags = s.tags.map(k => {
      // With a step, the step stands large over the word.
      const wide = k.step ? Math.max(330, 90 + 64 * k.text.length) : 90 + 78 * k.text.length, high = k.step ? 400 : 180, ink = k.color ?? '#' + hue(k.i).getHexString(), x0 = (k.i + 0.5) * cw - s.sw / 2;
      const m = add(flat(k.size * wide / 180, k.size * high / 180), plain(0xffffff, {transparent: true, depthTest: false, map: tex(wide, high, x => {
        x.fillStyle = '#0a1020'; lwRound(x, 5, 5, wide - 10, high - 10, 46); x.fill(); x.strokeStyle = ink; x.lineWidth = k.step ? 12 : 8; x.stroke(); x.textAlign = 'center'; x.textBaseline = 'middle';
        if (k.step) { x.fillStyle = ink; x.font = `800 168px ${plan.display}`; x.fillText(k.step + (['st', 'nd', 'rd'][k.step - 1] ?? 'th'), wide / 2, 148); }
        x.fillStyle = k.step ? '#fff' : ink; x.font = `800 ${k.step ? 104 : 112}px ${plan.display}`; x.fillText(k.text, wide / 2, k.step ? 312 : 97);
      })}), x0 + k.shift, 3.86 - k.size * high / 360, 0.5, g);
      m.renderOrder = 6; plates.push(m);
      return {m, k};
    });
    // The year, on a board standing outside.
    const board = s.since ? new THREE.Group() : null;
    if (board) {
      board.position.set(w * 0.11, 0, 3.6); board.rotation.y = -0.1; g.add(board);
      add(lwRoundedBox(THREE, 2.5, 1.45, 0.12, 0.05), solid(old ? 0x6b4a2e : 0xb9c4d4), 0, 0, -0.08, board);
      board.userData.say = add(flat(2.28, 1.22), plain(0xffffff, {map: tex(600, 322, x => { x.fillStyle = old ? '#1d2a26' : '#101a2c'; x.fillRect(0, 0, 600, 322); x.fillStyle = s.sinceTone ?? (old ? '#f4ead2' : '#ffffff'); x.font = `800 ${Math.min(215, 800 / s.since.length)}px ${plan.display}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s.since, 300, 172); })}), 0, 0.73, 0.0, board);
    }
    // Opening day: bunting, and a ribbon across the door that is cut.
    const party = s.party === undefined ? null : {flags: [], ribbon: []};
    if (party) {
      const cloth = new THREE.BufferGeometry(); cloth.setAttribute('position', new THREE.Float32BufferAttribute([-0.17, 0, 0, 0, -0.42, 0, 0.17, 0, 0], 3));
      for (const [y, sag, n2, W2, z] of [[3.5, 0.5, 18, w, 0.62], [6.5, -0.0, 20, w + 1.4, 0.5]]) for (let i = 0; i < n2; i++) { const u = (i + 0.5) / n2, m = add(cloth, plain(['#ff5a4d', '#ffd23f', '#ffffff', '#38b6a0', '#4f8cff'][i % 5], {side: THREE.DoubleSide}), (u - 0.5) * W2, y - (sag || 0.35) * 4 * (u % 0.5) * (0.5 - u % 0.5) * 2, z, g); party.flags.push(m); }
      for (const k of [-1, 1]) { add(box(0.12, 1.35, 0.12), solid(0xe8c36a, {metalness: 0.4}), k * 2.3, 0.67, 3.1, g); const h = new THREE.Group(); h.position.set(k * 2.3, 1.2, 3.1); g.add(h); add(box(2.3, 0.2, 0.03), solid(0xe0332f, {emissive: 0x7a1210}), -k * 1.15, 0, 0, h); add(new THREE.TorusGeometry(0.2, 0.07, 10, 20), solid(0xe0332f, {emissive: 0x7a1210}), -k * 2.12, 0.1, 0.04, h); party.ribbon.push([h, k]); }
    }
    // Rows of bulbs along the front.
    const bulbs = s.bulbs ? Array.from({length: Math.round(w * 1.6)}, (_, i) => { const at = (i + 0.5) / Math.round(w * 1.6), bx = (at - 0.5) * w; return [add(new THREE.SphereGeometry(0.085, 12, 10), plain(0xffffff), bx, 3.56 - 0.1 * Math.sin(Math.PI * ((at * 4) % 1)), 0.46, g), add(flat(0.9, 0.9), light({color: 0xffb45e}), bx, 3.52, 0.48, g)]; }) : [];
    // A worn shop has its own weather: a stained sign, trees letting go of their leaves, and rain.
    const weather = s.worn ? [new THREE.InstancedMesh(flat(0.02, 0.55), plain(0xdcebf2, {transparent: true, opacity: 0.5, depthWrite: false}), 260), new THREE.InstancedMesh(new THREE.CircleGeometry(0.11, 5).scale(1, 0.62, 1), solid(0xffffff, {side: THREE.DoubleSide, emissive: 0x3a1c08}), 70)] : [];
    for (const m of weather) { m.frustumCulled = false; g.add(m); }
    if (s.worn) {
      for (let i = 0; i < 70; i++) weather[1].setColorAt(i, K.set(['#e8842c', '#d4572a', '#f0b03a', '#b5542a'][i % 4]));
      const stain = add(flat(s.sw + 0.4, high + 0.36), plain(0xffffff, {transparent: true, depthWrite: false, map: tex(1024, 280, x => { for (let i = 0; i < 70; i++) { const h = 40 + 220 * lwHash(i, 2), bx = 1024 * lwHash(i, 1), f = x.createLinearGradient(0, 0, 0, h); f.addColorStop(0, `rgba(${i % 3 ? '150,160,150' : '160,92,48'},0.09)`); f.addColorStop(1, 'rgba(150,120,90,0)'); x.fillStyle = f; x.fillRect(bx, 0, 4 + 26 * lwHash(i, 3), h); } })}), 0, high / 2 + 0.01, -0.26, signs);
      stain.renderOrder = 1; panel.userData.stain = stain;
    }
    // Street trees, where the season shows.
    if (clear && !s.back) for (const k of [-1, 1]) { const tx = k * (w / 2 - 0.2); add(new THREE.CylinderGeometry(0.09, 0.14, 3, 10), solid(0x5d4636), tx, 1.5, 1.5, g); for (let i = 0; i < 7; i++) add(new THREE.IcosahedronGeometry(0.5 + 0.28 * lwHash(i, 5), 1), solid(K.set((old ? ['#d9752b', '#e69a35', '#c2512a'] : ['#4fae4a', '#6cc455', '#3f9a52'])[i % 3]).getHex(), {flatShading: true}), tx + 1.1 * (lwHash(i, 6 + k) - 0.5), 3.1 + 1.2 * lwHash(i, 8 + k), 1.5 + 0.8 * (lwHash(i, 9) - 0.5), g); }
    // Behind the shop: a painted wall, the cables that come down it into one letter, and the lamps they feed.
    const back = s.back ? {lamps: [], cables: [], pulse: []} : null;
    if (back) {
      const paint = tex(512, 512, x => { x.fillStyle = '#2f7f86'; x.fillRect(0, 0, 512, 512); for (let r = 0; r < 16; r++) for (let c = 0; c < 9; c++) { x.fillStyle = `rgba(${lwHash(r, c) < 0.5 ? '8,40,52' : '150,220,215'},${0.05 + 0.1 * lwHash(c, r)})`; x.fillRect(c * 64 - (r % 2) * 32 + 2, r * 32 + 2, 60, 28); } });
      paint.wrapS = paint.wrapT = THREE.RepeatWrapping; paint.repeat.set(3, 1.2); back.wall = solid(0xffffff, {map: paint, emissive: 0xffffff, emissiveMap: paint});
      add(flat(w + 3, 3.95), back.wall, 0, 1.97, 0.2, g); add(flat(w + 3, 14), back.wall, 0, 10.6, -0.3, g); add(box(w + 3, 0.12, 0.6), solid(0x2a4f58), 0, 3.95, -0.06, g);
      const x0 = (L - 0.5) * cw - s.sw / 2, one = s.back.lamps === 1, cols = one ? 1 : Math.ceil(Math.sqrt(s.back.lamps * 2.6)), rows = Math.ceil(s.back.lamps / cols);
      for (let c = 0; c < s.back.cables; c++) {
        const cx = x0 + (c - (s.back.cables - 1) / 2) * 0.24;
        for (const [a, b] of [[4.5 + high, 16], [one ? 2.9 : 3.35, 4]]) back.cables.push(add(new THREE.CylinderGeometry(0.06, 0.06, b - a, 12), plain(0xffffff), cx, (a + b) / 2, 0.32, g));
        for (let i = 0; i < 9; i++) back.pulse.push([add(flat(0.5, 1.1), light({color: hue(L - 1)}), cx, 0, 0.4, g), i / 9 + c * 0.04]);
      }
      for (let i = 0; i < s.back.lamps; i++) { const bx = one ? x0 : ((i % cols + 0.5) / cols - 0.5) * (w - 0.6), by = one ? 2.7 : 3.1 - Math.floor(i / cols) * 2.5 / Math.max(1, rows - 1), size = one ? 0.2 : 0.17; back.lamps.push([add(new THREE.SphereGeometry(size, 16, 12), plain(0xffffff), bx, by, 0.4, g), add(flat(one ? 2.6 : 1.3, one ? 2.6 : 1.3), light({color: hue(L - 1)}), bx, by, 0.5, g), one ? 0 : Math.hypot(bx - x0, by - 3.3) / (w + 1)]); }
      lamp.position.set(one ? x0 : 0, 2.6, one ? 1.6 : 3); lamp.color.copy(hue(L - 1)).lerp(new THREE.Color('#ffffff'), 0.25);
    }
    return {s, g, w, T, at, tone, inside, base, strips, lamp, spill, tills, staff, queue, Q, rush, B, shutter, H, letters, tube, lit, halo, fall, lx, cw, tags, board, party, panel, frame, old, bulbs, weather, back};
  });

  // A tram that takes the camera along, with the years going by on its side.
  const tram = st.tram ? new THREE.Group() : null, signsOn = [];
  if (tram) {
    root.add(tram); tram.position.z = 4.3;
    add(lwRoundedBox(THREE, 8.4, 2.5, 1.4, 0.3), solid(0xf3f0e6, {roughness: 0.4}), 0, 0.25, 0, tram); add(box(8.42, 0.5, 1.42), solid(0x1f3a5c), 0, 0.62, 0, tram);
    for (const k of [-1, 1]) for (let i = 0; i < 2; i++) { add(flat(1.15, 1.05), plain(0xffe2a6), k * (2.25 + i * 1.3), 1.75, 0.72, tram); add(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 20), solid(0x20242c), k * (1.8 + i * 1.5), 0.3, 0.7, tram).rotation.x = Math.PI / 2; }
    add(box(3.1, 1.5, 0.06), solid(0x0b111c), 0, 1.65, 0.71, tram);
    for (const say of st.tram.say) signsOn.push(add(flat(3, 1.4), plain(0xffffff, {transparent: true, map: tex(600, 280, x => { x.fillStyle = st.tram.color; x.font = `800 250px ${plan.display}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(say, 300, 152); })}), 0, 1.65, 0.75, tram));
  }

  // People going by, both ways, all evening.
  const N = Math.round(span * 0.6), walkers = lwPeople(THREE, root, N), dark = new THREE.Color('#05070b'), warmth = new THREE.Color(), C = st.crowd.length;
  // The people with something to do, in three groups so they do not jump together.
  const crowd = [0, 1, 2].map(k => C > k ? lwPeople(THREE, root, Math.ceil((C - k) / 3)) : null);
  for (let i = 0; i < C; i++) crowd[i % 3].body.setColorAt(Math.floor(i / 3), K.set(['#e4573d', '#2f9e8f', '#f2b632', '#3f6fd8', '#f4efe4', '#8a4fb0', '#e88aa8'][(i * 3 + Math.floor(i / 7)) % 7]));
  // With the lights out the street is exactly the frame's near-black, so it can cut to a flat scene unseen.
  const veil = add(flat(2, 2), new THREE.ShaderMaterial({transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: {c: {value: new THREE.Color()}}, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform vec3 c; void main() { gl_FragColor = vec4(c, 1.0); }'}), 0, 0, 0);
  veil.frustumCulled = false; veil.renderOrder = 99;
  return (t, state) => {
    const sun = lwProgress(st.dusk, t), day = Math.min(1, sun), gold = Math.max(0, sun - 1), busy = lwProgress(st.people, t), joy = lwProgress(st.joy, t);
    sky.material.color.set(0x5b78ff).lerp(K.set('#ffffff'), day).multiplyScalar(day); noon.material.opacity = gold; noon.visible = gold > 0;
    for (const m of town) m.material.color.set(air[5]).lerp(K.set(later[5]), gold).multiplyScalar((0.8 + 0.5 * gold) * day);
    veil.material.uniforms.c.value.setRGB(0.007, 0.0088, 0.012).multiplyScalar(1 - day); // #05070b once tone mapped
    wet.material.uniforms.k.value = air[6] + (later[6] - air[6]) * gold;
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
    if (tram) {
      const {t: t0, dur, from, to} = st.tram, w = lwSpan(t, t0 - dur, dur), u = 1 - Math.pow(1 - Math.pow(w, 1.8), 3), away = lwSpan(t, t0 - 0.12, 0.55), come = 1 - lwSpan(t, t0 - dur - 0.55, 0.7);
      tram.visible = come < 1 && away < 1; tram.position.x = from + (to - from) * u + 15 * away * away - 15 * come * come;
      const n = Math.min(signsOn.length - 1, Math.floor(signsOn.length * lwSpan(t, t0 - dur - 0.1, dur + 0.05))); signsOn.forEach((m, i) => { m.visible = i === n; });
    }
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
        p.rush.put(i, side * 10 * (1 - e) + (lwHash(i, 24) - 0.5) * (p.w - 1.6), z + (-2.3 - z) * lwInOut(lwSpan(u, 0.45, 0.5)), 1.45 * (rush > lwHash(i, 22) && !p.back ? 1 : 0) * Math.min(1, u * 40, (1 - u) * 8), t * 1.1 + i, 0, -side * 1.2 * (1 - lwSpan(u, 0.4, 0.3)) + Math.PI * lwSpan(u, 0.5, 0.2));
      }
      p.rush.done();
      if (p.shutter) p.shutter.scale.y = Math.max(0.02, lwProgress(s.shutter, t));
      p.panel.material.color.set(s.worn ? 0x1f2f3a : p.old ? 0x13243a : 0x191c30).multiplyScalar(day); if (p.panel.userData.stain) p.panel.userData.stain.material.opacity = day;
      p.frame.material.color.set(s.worn ? 0x86603f : p.old ? 0xc08a4a : 0x6f7c9c).multiplyScalar(day);
      p.letters.forEach(({lg, front, sides, soft, ghost, star, flare, tone, own, keys}, i) => {
        let v = lwProgress(keys, t);
        if (p.letters.length > 3) lg.scale.y = p.cw * (1 + 0.3 * day);
        if (ghost) {
          const back = s.missing.back === undefined ? 0 : lwSpan(t, s.missing.back - 0.35, 0.4), there = back > 0;
          front.visible = there; for (const m of sides) m.visible = there;
          ghost.material.color.set(0x5d6880).multiplyScalar((0.2 + 0.9 * day) * (1 - 0.75 * back));
          ghost.visible = t < (s.missing.gone ?? 1e9);
          // It drops back into its outline.
          for (const m of [front, ...sides]) m.position.y = 1.6 * (1 - lwBack(back));
          if (!there) v = 0;
        }
        // A letter with its own colour keeps it, and steps forward as it lights.
        if (own) lg.position.z = 0.35 * Math.min(1, v);
        const full = own ? lwSpan(v, 0.2, 0.3) : 0; front.material.color.copy(p.tone).lerp(K.set('#ffffff'), 0.45 + 0.25 * Math.min(1, v)).lerp(tone, full).multiplyScalar(0.1 * day + 1.35 * v);
        if (star) front.material.color.setScalar(0.12 * day + 0.6 * v);
        flare.forEach((m, k) => { const u = v * (0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(t * 2.6)), 3)); m.material.opacity = 0.9 * u * day; m.scale.x = 0.5 + u; m.visible = !s.missing; });
        for (const m of sides) m.material.color.copy(tone).multiplyScalar(0.05 * day + 0.25 * v);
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
        p.fall.who.put(0, p.lx - 0.5, 1.9, v > 0.02 && !s.lamp.alone ? 1.5 : 0, 0, 0, 0.35); p.fall.who.done();
      }
      for (const {m, k} of p.tags) { const u = lwOut(lwSpan(t, k.t, 0.25)) * (1 - lwSpan(t, k.out, 0.2)); m.visible = u > 0.01; m.material.opacity = u; m.scale.setScalar(0.8 + 0.2 * u); }
      if (p.party) {
        const c = lwSpan(t, s.party, 0.55);
        p.party.flags.forEach((m, i) => { m.rotation.x = 0.35 * Math.sin(t * 3.1 + i * 0.7); m.material.color.copy(m.userData.c || (m.userData.c = m.material.color.clone())).multiplyScalar(day); });
        for (const [h, k] of p.party.ribbon) h.rotation.z = k * (1.45 * lwInOut(c) - 0.12 * Math.sin(9 * c) * (1 - c));
      }
      if (p.board) { const u = lwSpan(t, s.sinceAt - 0.1, 0.35); p.board.userData.say.material.color.setScalar(0.1 * day + 1.1 * Math.max(house, 0.1 * day)); p.board.visible = u > 0 && t < s.sinceOut; p.board.scale.setScalar(Math.max(0.01, lwBack(u))); }
      p.bulbs.forEach(([m, glow], i) => { const v = house * (s.worn ? (i === 4 && Math.sin(t * 23) + Math.sin(t * 7.3) > 0.6 ? 0.15 : 0.9) : 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * 5 - i * 1.6), 2)); m.material.color.set(0xffd08a).multiplyScalar((0.12 + 1.4 * v) * day); glow.material.opacity = 0.55 * v * day; });
      if (p.weather.length) {
        const [rain, leaves] = p.weather, fall = (m, i, x, y, z, a, b) => { D.position.set(x, y, z); D.rotation.set(a, b, -0.08); D.scale.setScalar(1); D.updateMatrix(); m.setMatrixAt(i, D.matrix); };
        for (let i = 0; i < rain.count; i++) { const u = (((t * (1.5 + 0.5 * lwHash(i, 1)) + lwHash(i, 2)) % 1) + 1) % 1; fall(rain, i, (lwHash(i, 3) - 0.5) * 16 - u * 0.6, 8.6 * (1 - u), 1 + 6 * lwHash(i, 4), 0, 0); }
        for (let i = 0; i < leaves.count; i++) { const u = (((t * (0.2 + 0.12 * lwHash(i, 5)) + lwHash(i, 6)) % 1) + 1) % 1; fall(leaves, i, (lwHash(i, 7) - 0.5) * 14 + 2.2 * u + 0.4 * Math.sin(t * 2 + i), Math.max(0.04, 6.4 * (1 - 1.12 * u)), 1.2 + 4.2 * lwHash(i, 8), u > 0.89 ? -1.5 : t * 2.4 + i, u > 0.89 ? i : t * 1.7 + 2 * i); }
        for (const m of p.weather) m.instanceMatrix.needsUpdate = true;
        rain.material.opacity = 0.5 * day; leaves.material.emissiveIntensity = day;
      }
      if (p.back) {
        p.back.wall.emissiveIntensity = 0.42 * day;
        for (const m of p.back.cables) m.material.color.copy(p.letters[p.letters.length - 1].tone).multiplyScalar(0.3 * day + 0.9 * rush);
        for (const [m, at] of p.back.pulse) { const u = (((t * 0.9 + at) % 1) + 1) % 1; m.position.y = 13 - 10 * u; m.material.opacity = m.position.y > 3.4 && m.position.y < 6.4 ? 0 : rush * 0.95; }
        for (const [m, glow, far] of p.back.lamps) { const v = lwOut(lwSpan(house, far * 0.8, 0.2)); m.material.color.setScalar(0.25 * day + 1.8 * v); glow.material.opacity = 0.75 * v * (0.94 + 0.06 * Math.sin(t * 9 + far * 40)); }
        p.lamp.intensity = (p.back.lamps.length === 1 ? 14 : 90) * house;
      }
    }
    // The evening's own light, instead of the world's.
    const sc = state.scene; sc.fog.color.copy(dark); sc.fog.near = 60; sc.fog.far = 200; sc.background.copy(dark).multiplyScalar(1);
    state.sun.key.intensity = (air[2] + (later[2] - air[2]) * gold) * day; state.sun.key.color.copy(warmth.set(air[1])).lerp(K.set(later[1]), gold); state.sun.fill.color.set(air[3]).lerp(K.set(later[3]), gold); state.sun.fill.intensity = 0.03 + (air[4] + (later[4] - air[4]) * gold) * day; sc.environmentIntensity = 0.02 + 0.3 * day;
  };
}

export {lwStreet};
