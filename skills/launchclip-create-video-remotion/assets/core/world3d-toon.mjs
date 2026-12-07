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
// Passes: colour (two-tone toon shading, one sun with a soft shadow map drawn
// once) → normals and a surface kind → ink from depth jumps (near side) and
// creases, never on the floor, the horizon or the cards, blended in display
// gamma → thin-lens blur by depth with a fixed gather pattern → the frame.

import {lwInOut, lwCanvas, lwRadialTexture} from './world3d.mjs';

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

/** Build the town, the cards and the passes for one canvas. */
function lwToonBuild(THREE, canvas, plan) {
  const W = plan.width, H = plan.height;
  const renderer = new THREE.WebGLRenderer({canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const scene = new THREE.Scene(), solids = [], decals = [], cards = [];
  const top = new THREE.Color(plan.sky[0]), low = new THREE.Color(plan.sky[1]);
  scene.fog = new THREE.Fog(low, 26, 95);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, uniforms: {top: {value: top}, low: {value: low}},
    vertexShader: 'varying vec3 p; void main() { p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top, low; varying vec3 p; void main() { gl_FragColor = vec4(mix(low, top, pow(clamp(p.y, 0.0, 1.0), 0.5)), 1.0); }'}));
  scene.add(dome);

  // Two-tone shading: lit, and shade with a hard terminator; the sky fills the shade.
  const ramp = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 255, 255, 255, 255]), 2, 1);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  const mats = {}, toon = (color, o) => mats[color + (o ? JSON.stringify(o) : '')] || (mats[color + (o ? JSON.stringify(o) : '')] = new THREE.MeshToonMaterial({color, gradientMap: ramp, ...o}));
  const sunDir = new THREE.Vector3(...plan.sun.dir).normalize();
  const key = new THREE.DirectionalLight(plan.sun.color, 2.6);
  const middle = plan.cast.reduce((v, c) => v.add(new THREE.Vector3(c.x / plan.cast.length, 0, c.z / plan.cast.length)), new THREE.Vector3());
  key.position.copy(middle).addScaledVector(sunDir, 40);
  key.target.position.copy(middle);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, {left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 90});
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = 3;
  scene.add(key, key.target, new THREE.HemisphereLight(plan.sky[0], plan.ground.grass, 1.15));

  const add = (geo, mat, x, y, z, parent = scene, shadow = true) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m); solids.push(m); return m;
  };
  const flat = geo => { const g = geo.toNonIndexed(); g.computeVertexNormals(); return g; };
  const plane = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  add(plane(400, 400), toon(plan.ground.grass), 0, 0, 0, scene, false);
  add(plane(80, 5.6), toon(plan.ground.walk), 0, 0.004, -0.6, scene, false);
  add(plane(80, 3.2), toon(plan.ground.road), 0, 0.006, 3.8, scene, false);
  for (let x = -38; x < 38; x += 2.4) add(plane(1.2, 0.12), toon('#f4efe2'), x, 0.008, 3.8, scene, false);
  add(plane(80, 4), toon(plan.ground.walk), 0, 0.004, 7.4, scene, false);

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
    blob.position.set(c.x, 0.012, c.z); card.blob = blob;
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
  const inkPass = pass({nrm: normals.texture, width: 2.1 * lens, ink: new THREE.Vector3((inkHex >> 16 & 255) / 255, (inkHex >> 8 & 255) / 255, (inkHex & 255) / 255)}, `
    uniform sampler2D nrm; uniform float width; uniform vec3 ink;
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
  return {renderer, scene, camera, dome, solids, decals, cards, shot, normals, inked, surface, quad, screen, flatCam, inkPass, blurPass, sunDir, lens, slope, away: [away[0] / aw, away[1] / aw]};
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
  camera.position.set(...view.pos); camera.fov = view.fov; camera.updateProjectionMatrix(); camera.lookAt(...view.look); camera.updateMatrixWorld();
  dome.position.copy(camera.position);
  const e = camera.matrixWorld.elements, side = Math.max(-1, Math.min(1, (sunDir.x * e[0] + sunDir.z * e[2]) / Math.max(1e-3, Math.hypot(sunDir.x, sunDir.z))));
  const {slope, away} = state;
  for (const {def, views, casts, blob} of cards) {
    const at = lwToonAt(def, t), shown = lwToonShown(def, t);
    const yaw = Math.atan2(view.pos[0] - at.x, view.pos[2] - at.z), w = view.right[def.id], ax = Math.cos(yaw), az = -Math.sin(yaw);
    blob.position.set(at.x, 0.012, at.z);
    for (const [facing, mesh] of Object.entries(views)) {
      const k = facing === 'right' ? w : 1 - w;
      mesh.visible = k > 0.001; mesh.rotation.y = yaw; mesh.position.set(at.x, at.y, at.z);
      if (mesh.visible) mesh.userData.draw(shown);
      mesh.userData.lit.uniforms.w.value = k; mesh.userData.lit.uniforms.side.value = side;
      // The silhouette laid on the ground: the card's width along its own axis, its height along the sun's way.
      const cast = casts[facing];
      cast.visible = mesh.visible; cast.material.uniforms.w.value = k;
      cast.matrix.set(ax, away[0] * slope, 0, at.x, 0, 0, 0, 0.011, az, away[1] * slope, 0, at.z, 0, 0, 0, 1);
      cast.matrixWorld.copy(cast.matrix);
    }
  }
  renderer.setClearColor(0x000000, 1);
  renderer.setRenderTarget(shot); renderer.render(scene, camera);
  // Normals and the surface kind (1 solid, 0.5 floor, 0 card or sky): the ink reads both.
  const kept = solids.map(m => m.material);
  for (const m of solids) m.material = surface;
  for (const {views} of cards) for (const mesh of Object.values(views)) mesh.material = mesh.userData.ink;
  for (const d of decals) d.visible = false;
  dome.visible = false;
  renderer.setClearColor(new THREE.Color(0.5, 0.5, 1), 0);
  renderer.setRenderTarget(normals); renderer.render(scene, camera);
  solids.forEach((m, i) => { m.material = kept[i]; });
  for (const {views} of cards) for (const mesh of Object.values(views)) mesh.material = mesh.userData.lit;
  for (const d of decals) d.visible = true;
  dome.visible = true;
  const draw = (mat, map, to) => { quad.material = mat; mat.uniforms.map.value = map; mat.uniforms.near.value = camera.near; mat.uniforms.far.value = camera.far; renderer.setRenderTarget(to); renderer.render(screen, flatCam); };
  draw(inkPass, shot.texture, inked);
  blurPass.uniforms.focus.value = view.focus;
  blurPass.uniforms.k.value = 19 * state.lens / view.focus;
  draw(blurPass, inked.texture, null);
}

export {lwToonEase, lwToonAt, lwToonShown, lwToonHold, lwToonTarget, lwToonCamera, lwToonCard, lwToonBuild, lwToonPaint};
