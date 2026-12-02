// The hardware world: a frame-pure three.js painter for the hardware-world
// module (kit/core/catalog-i-hardware.mjs). resolve() writes a plan (plain
// JSON) into model.content.paint; both renderers call
// paintWorld(THREE, canvas, plan, t) with the absolute composition time on
// every frame, the way the particle engine is called (docs/KIT_CONTRACTS.md,
// "Hardware world"). THREE is handed in, so this file imports nothing and
// HyperFrames can inline it as a string (WORLD_RUNTIME).
//
// Frame-pure: every animated value is a closed-form function of (plan, t).
// What is cached per canvas (renderer, meshes, card textures) is built from
// the plan alone and only re-drawn when the value it shows changes.
//
// Built to be cheap and still look lit: an environment map made from a tiny
// room (no HDR files), one key light, no shadow maps (a soft contact-shadow
// decal under each device instead), and glow faked with an additive halo tube
// instead of a bloom pass. One draw of a whole scene is a few dozen meshes.

// Easing used everywhere: GSAP's power3.out, back.out(1.4) and a cubic in-out.
function lwOut(u) { u = Math.min(1, Math.max(0, u)); return 1 - Math.pow(1 - u, 3); }
function lwBack(u) { u = Math.min(1, Math.max(0, u)); const c = 1.4; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); }
function lwInOut(u) { u = Math.min(1, Math.max(0, u)); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }
function lwSpan(t, at, dur) { return dur <= 0 ? (t >= at ? 1 : 0) : Math.min(1, Math.max(0, (t - at) / dur)); }

/** A rounded box, bottom at y = 0, built from core three.js (an extruded rounded rectangle). */
function lwRoundedBox(THREE, w, h, d, r) {
  r = Math.min(r, w / 2 - 0.001, d / 2 - 0.001, h / 2 - 0.001);
  const iw = w / 2 - r, id = d / 2 - r, s = new THREE.Shape();
  s.moveTo(-iw, -id); s.lineTo(iw, -id); s.lineTo(iw, id); s.lineTo(-iw, id); s.lineTo(-iw, -id);
  const g = new THREE.ExtrudeGeometry(s, {depth: Math.max(0.001, h - 2 * r), bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 5, curveSegments: 6});
  g.rotateX(-Math.PI / 2);
  g.translate(0, r, 0);
  g.computeVertexNormals();
  return g;
}

/** A tiny lit room for PMREM: dark walls and a few soft boxes (what RoomEnvironment does, without the addon). */
function lwEnvironment(THREE, renderer) {
  const room = new THREE.Scene();
  const walls = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({color: 0x15181c, side: THREE.BackSide}));
  walls.position.y = 5;
  room.add(walls);
  const panel = (w, h, x, y, z, ry, rx, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(k, k, k), side: THREE.DoubleSide}));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); room.add(m);
  };
  panel(9, 4, 0, 10.8, 0, 0, Math.PI / 2, 3.2);   // overhead soft box
  panel(4, 6, -9.5, 5, 2, Math.PI / 2, 0, 1.6);   // key side
  panel(3, 5, 9.5, 4, -3, -Math.PI / 2, 0, 0.7);  // fill side
  panel(8, 2, 0, 3, -9.5, 0, 0, 0.5);             // rim from behind
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(room, 0.04).texture;
  pmrem.dispose();
  return env;
}

function lwCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function lwRound(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** A soft radial decal: the contact shadow under a device, or a glow pool on the floor. */
function lwRadialTexture(THREE, inner, outer) {
  const c = lwCanvas(128, 128), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Text on a transparent plane (device labels, floor labels, the socket's host name). */
function lwTextTexture(THREE, text, {font, color, size = 64, weight = 700, pad = 16, plate = null}) {
  const probe = lwCanvas(8, 8).getContext('2d');
  probe.font = `${weight} ${size}px ${font}`;
  const w = Math.ceil(probe.measureText(text).width + pad * 2), h = Math.ceil(size * 1.4 + pad);
  const c = lwCanvas(w, h), ctx = c.getContext('2d');
  if (plate) { ctx.fillStyle = plate; lwRound(ctx, 0, 0, w, h, h * 0.22); ctx.fill(); }
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color; ctx.textBaseline = 'middle';
  ctx.fillText(text, pad, h / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return {tex, aspect: w / h};
}

/**
 * Draw one UI card at time t: a window (title bar, body lines), a terminal
 * (lines typed out), a counter (a mechanical odometer) or a document (a
 * highlighted clause). Returns a key; the caller re-uploads the texture only
 * when the key changes.
 */
function lwDrawCard(ctx, card, t, font, mono) {
  const W = ctx.canvas.width, H = ctx.canvas.height, k = W / 640;
  const dark = card.kind === 'terminal' || card.kind === 'counter';
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = dark ? '#0f1216' : '#f6f7f9';
  lwRound(ctx, 0, 0, W, H, 26 * k); ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.10)'; ctx.lineWidth = 2 * k;
  lwRound(ctx, 1, 1, W - 2, H - 2, 26 * k); ctx.stroke();
  // Title bar: three dots and the title.
  const bar = 64 * k;
  ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc((30 + i * 26) * k, bar / 2, 8 * k, 0, Math.PI * 2); ctx.fill(); });
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.72)' : 'rgba(20,24,28,0.8)';
  ctx.font = `600 ${26 * k}px ${font}`; ctx.textBaseline = 'middle';
  ctx.fillText(card.title || '', 116 * k, bar / 2);
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
  ctx.fillRect(0, bar, W, 2 * k);
  let key = card.kind;
  const lines = card.lines || [];
  if (card.kind === 'counter') {
    const c = card.counter, u = lwOut(lwSpan(t, c.at, c.dur));
    const value = Math.round(c.from + (c.to - c.from) * u);
    const digits = String(value).padStart(c.digits, '0');
    key += value;
    const cw = (W - 80 * k) / c.digits, ch = H - bar - 150 * k, y0 = bar + 40 * k;
    for (let i = 0; i < c.digits; i++) {
      const x = 40 * k + i * cw;
      ctx.fillStyle = '#1b2026'; lwRound(ctx, x + 4 * k, y0, cw - 8 * k, ch, 10 * k); ctx.fill();
      ctx.fillStyle = '#f2f4f6'; ctx.font = `700 ${ch * 0.7}px ${mono}`; ctx.textAlign = 'center';
      ctx.fillText(digits[i], x + cw / 2, y0 + ch / 2 + ch * 0.04);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.62)'; ctx.font = `600 ${28 * k}px ${font}`;
    ctx.fillText(c.label || '', 40 * k, H - 56 * k);
    return key;
  }
  // Lines: a terminal types them out (one character every 30 ms after its at);
  // a window or a document shows each line from its at, a highlight sweeps in.
  let y = bar + 46 * k;
  const size = (card.kind === 'terminal' ? 26 : 28) * k;
  for (const line of lines) {
    if (t < line.at) break;
    let text = line.text;
    if (card.kind === 'terminal') {
      const n = Math.min(text.length, Math.floor((t - line.at) / 0.03));
      text = text.slice(0, n);
      key += `|${n}`;
    } else key += '|1';
    if (line.highlight) {
      const u = lwOut(lwSpan(t, line.at + 0.15, 0.45));
      key += `h${Math.round(u * 20)}`;
      ctx.font = `600 ${size}px ${card.kind === 'terminal' ? mono : font}`;
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = line.highlight; ctx.globalAlpha = 0.85;
      ctx.fillRect(34 * k, y - size * 0.72, (tw + 12 * k) * u, size * 1.44);
      ctx.globalAlpha = 1;
    }
    ctx.font = `${line.bold ? 700 : 500} ${size}px ${card.kind === 'terminal' ? mono : font}`;
    ctx.fillStyle = line.color || (dark ? '#d6f5ea' : '#1d2329');
    ctx.fillText(text, 40 * k, y);
    y += size * 1.55;
    if (y > H - 30 * k) break;
  }
  if (card.kind === 'terminal' && Math.floor(t * 2) % 2 === 0) {
    ctx.fillStyle = '#19e0c0'; ctx.fillRect(40 * k, y - size * 0.7, size * 0.55, size * 1.2);
    key += 'c';
  }
  return key;
}

/** The camera at t: a centripetal spline through the keys that never comes to rest, plus a little handheld drift. */
function lwCameraAt(THREE, state, plan, t) {
  const keys = plan.camera, n = keys.length;
  let s;
  if (t <= keys[0].t) s = 0;
  else if (t >= keys[n - 1].t) s = n - 1;
  else {
    let i = 0;
    while (i < n - 2 && t >= keys[i + 1].t) i++;
    const u = (t - keys[i].t) / (keys[i + 1].t - keys[i].t);
    // A fast move into each shot that settles into a slow drift and never stops (a pure ease would rest at every key).
    s = i + 0.35 * u + 0.65 * lwOut(u);
  }
  const f = n > 1 ? s / (n - 1) : 0;
  const pos = n > 1 ? state.posCurve.getPoint(f) : new THREE.Vector3().fromArray(keys[0].pos);
  const look = n > 1 ? state.lookCurve.getPoint(f) : new THREE.Vector3().fromArray(keys[0].look);
  // Past the last key the camera keeps creeping forward, so the frame never freezes.
  const over = Math.max(0, t - keys[n - 1].t), under = Math.max(0, keys[0].t - t);
  if (over || under) {
    const dir = new THREE.Vector3().subVectors(look, pos).normalize();
    pos.addScaledVector(dir, (over - under) * 0.12);
  }
  const d = plan.drift ?? 1;
  pos.x += Math.sin(t * 0.61 + 0.4) * 0.09 * d; pos.y += Math.sin(t * 0.47 + 1.3) * 0.05 * d; pos.z += Math.cos(t * 0.53) * 0.08 * d;
  const i0 = Math.min(n - 1, Math.floor(s)), i1 = Math.min(n - 1, i0 + 1), fu = s - i0;
  const fov = keys[i0].fov + (keys[i1].fov - keys[i0].fov) * fu;
  return {pos, look, fov};
}

/** A port's world position on a device's front face. */
function lwPortAt(device, i) {
  const n = device.ports, span = device.w * 0.7;
  const x = n === 1 ? 0 : -span / 2 + (span * i) / (n - 1);
  return [device.x + x, device.h * 0.34, device.z + device.d / 2];
}

function lwBuild(THREE, canvas, plan) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(1);
  renderer.setSize(plan.width, plan.height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = plan.exposure ?? 1.05;
  const scene = new THREE.Scene();
  // A lit haze: the backdrop brightens toward the top and the fog fades the floor into it, so the
  // frame holds mid-tones between the near-black and the bright devices.
  const sky = lwCanvas(4, 256), sctx = sky.getContext('2d'), grad = sctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, plan.haze); grad.addColorStop(0.55, plan.bg); grad.addColorStop(1, plan.bg);
  sctx.fillStyle = grad; sctx.fillRect(0, 0, 4, 256);
  scene.background = new THREE.CanvasTexture(sky);
  scene.background.colorSpace = THREE.SRGBColorSpace;
  scene.fog = new THREE.Fog(plan.haze, plan.fog?.[0] ?? 9, plan.fog?.[1] ?? 30);
  scene.environment = lwEnvironment(THREE, renderer);
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-4, 9, 6);
  scene.add(key, new THREE.HemisphereLight(0x9fb4c8, 0x050607, 0.35));

  // Floor, grid and a vignette pool of light under the action.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({color: plan.floor, roughness: 0.82, metalness: 0.0}));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), new THREE.MeshBasicMaterial({map: lwRadialTexture(THREE, 'rgba(255,255,255,0.10)', 'rgba(255,255,255,0)'), transparent: true, depthWrite: false}));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.001;
  scene.add(pool);
  const grid = new THREE.GridHelper(80, 80, plan.grid, plan.grid);
  grid.material.transparent = true; grid.material.opacity = 0.55; grid.position.y = 0.002;
  scene.add(grid);
  const shadowTex = lwRadialTexture(THREE, 'rgba(0,0,0,0.85)', 'rgba(0,0,0,0)');
  const font = plan.font, mono = plan.mono;

  const devices = new Map();
  for (const dv of plan.devices) {
    const g = new THREE.Group();
    g.position.set(dv.x, 0, dv.z);
    const body = new THREE.Mesh(lwRoundedBox(THREE, dv.w, dv.h, dv.d, dv.h * 0.16), new THREE.MeshPhysicalMaterial({color: dv.body, roughness: 0.32, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.25}));
    g.add(body);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(dv.w * 1.7, dv.d * 1.9), new THREE.MeshBasicMaterial({map: shadowTex, transparent: true, depthWrite: false}));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.004;
    g.add(shadow);
    // Ports along the front face, each a dark inset with a lit back.
    const portMat = new THREE.MeshStandardMaterial({color: 0x15181b, roughness: 0.6, emissive: new THREE.Color(dv.portGlow), emissiveIntensity: 0});
    const ports = [];
    for (let i = 0; i < dv.ports; i++) {
      const p = lwPortAt(dv, i);
      const m = new THREE.Mesh(new THREE.BoxGeometry(dv.w * 0.11, dv.h * 0.26, 0.06), portMat.clone());
      m.position.set(p[0] - dv.x, p[1], dv.d / 2 - 0.02);
      g.add(m); ports.push(m);
    }
    // The logo on the top face: coloured tiles or a word, printed flat.
    let logo = null;
    if (dv.logo) {
      const c = lwCanvas(512, 256), ctx = c.getContext('2d');
      if (dv.logo.tiles?.length) {
        const n = dv.logo.tiles.length, tw = 440 / n;
        dv.logo.tiles.forEach((col, i) => { ctx.fillStyle = col; lwRound(ctx, 36 + i * tw + 6, 92, tw - 12, 72, 22); ctx.fill(); });
      }
      if (dv.logo.text) {
        ctx.fillStyle = dv.logo.color || '#20252b'; ctx.font = `800 ${dv.logo.tiles?.length ? 0 : 120}px ${font}`;
        if (!dv.logo.tiles?.length) { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(dv.logo.text, 256, 132); }
      }
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      logo = new THREE.Mesh(new THREE.PlaneGeometry(dv.w * 0.62, dv.w * 0.31), new THREE.MeshStandardMaterial({map: tex, transparent: true, roughness: 0.4}));
      logo.rotation.x = -Math.PI / 2; logo.position.set(0, dv.h + 0.003, dv.d * 0.12);
      g.add(logo);
    }
    // The socket on top and the module that drops into it.
    let socket = null;
    if (dv.socket) {
      const sw = dv.w * 0.5, sd = dv.d * 0.36;
      const rim = new THREE.Mesh(lwRoundedBox(THREE, sw * 1.08, 0.05, sd * 1.12, 0.02), new THREE.MeshStandardMaterial({color: 0x0d1012, emissive: new THREE.Color(dv.socket.glow), emissiveIntensity: 0}));
      rim.position.set(0, dv.h, -dv.d * 0.16);
      const mod = new THREE.Mesh(lwRoundedBox(THREE, sw, dv.h * 0.42, sd, 0.05), new THREE.MeshPhysicalMaterial({color: 0x25292e, roughness: 0.45, clearcoat: 0.4}));
      mod.position.set(0, dv.h + 0.05, -dv.d * 0.16);
      g.add(rim, mod);
      if (dv.socket.host) {
        const {tex, aspect} = lwTextTexture(THREE, dv.socket.host, {font: mono, color: '#cfe9e2', size: 44, weight: 600});
        const lw = sw * 0.92, label = new THREE.Mesh(new THREE.PlaneGeometry(lw, lw / aspect), new THREE.MeshBasicMaterial({map: tex, transparent: true, toneMapped: false}));
        label.rotation.x = -Math.PI / 2; label.position.y = dv.h * 0.42 + 0.002;
        mod.add(label);
      }
      const light = new THREE.PointLight(new THREE.Color(dv.socket.glow), 0, 4, 2);
      light.position.set(0, dv.h + 0.6, -dv.d * 0.16);
      g.add(light);
      socket = {rim, mod, light, rest: dv.h + 0.05};
    }
    if (dv.label) {
      const {tex, aspect} = lwTextTexture(THREE, dv.label, {font: mono, color: 'rgba(255,255,255,0.78)', size: 40, weight: 600});
      const lw = dv.w * 0.42, m = new THREE.Mesh(new THREE.PlaneGeometry(lw, lw / aspect), new THREE.MeshBasicMaterial({map: tex, transparent: true, toneMapped: false, depthWrite: false}));
      m.rotation.x = -Math.PI / 2; m.position.set(-dv.w * 0.3, 0.01, dv.d / 2 + 0.45);
      g.add(m);
    }
    scene.add(g);
    devices.set(dv.id, {group: g, ports, socket, def: dv});
  }

  // Cables: a tube along a Bézier from a far point into the port, drawn up to
  // the plug as it travels in. Glowing cables carry an additive halo tube.
  const cables = [];
  for (const cb of plan.cables) {
    const dv = plan.devices.find(d => d.id === cb.device);
    const end = cb.top ? [dv.x, dv.h + 0.45, dv.z - dv.d * 0.16] : lwPortAt(dv, cb.port);
    const P3 = new THREE.Vector3(...end);
    const out = cb.top ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
    const P2 = P3.clone().addScaledVector(out, cb.top ? 1.4 : 0.9);
    const P0 = new THREE.Vector3(...cb.from);
    const P1 = new THREE.Vector3((P0.x + P2.x) / 2, Math.max(P0.y, P2.y) + (cb.arc ?? 1.2), (P0.z + P2.z) / 2);
    const curve = new THREE.CubicBezierCurve3(P0, P1, P2, P3);
    const segs = 160, radial = 10, r = cb.radius ?? 0.045;
    const mat = new THREE.MeshPhysicalMaterial({color: cb.color, roughness: cb.glow ? 0.25 : 0.55, clearcoat: 0.5, emissive: new THREE.Color(cb.glow ? cb.color : 0x000000), emissiveIntensity: cb.glow ? 0.9 : 0});
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, r, radial, false), mat);
    tube.geometry.setDrawRange(0, 0);
    scene.add(tube);
    let halo = null;
    if (cb.glow) {
      halo = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, r * 2.8, 8, false), new THREE.MeshBasicMaterial({color: cb.color, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false}));
      halo.geometry.setDrawRange(0, 0);
      scene.add(halo);
    }
    // The plug: a connector shell with a metal tip, travelling at the cable's head.
    const plug = new THREE.Group();
    const shell = new THREE.Mesh(lwRoundedBox(THREE, r * 4.4, r * 3, r * 7, r * 0.8), new THREE.MeshPhysicalMaterial({color: cb.plug, roughness: 0.4, clearcoat: 0.5}));
    shell.geometry.translate(0, -r * 1.5, -r * 3.5);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(r * 3.2, r * 2, r * 2.4), new THREE.MeshStandardMaterial({color: 0xc9ccd1, metalness: 1, roughness: 0.3}));
    tip.position.z = r * 1.2;
    plug.add(shell, tip);
    scene.add(plug);
    cables.push({def: cb, curve, tube, halo, plug, segs, radial, haloRadial: 8, device: devices.get(cb.device), port: cb.top ? -1 : cb.port});
  }

  // Cards: unlit textured planes (UI cut-outs), redrawn only when what they show changes.
  const cards = [];
  for (const cd of plan.cards) {
    const pw = 640, ph = Math.round(640 * cd.h / cd.w);
    const c = lwCanvas(pw * 2, ph * 2), ctx = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(cd.w, cd.h), new THREE.MeshBasicMaterial({map: tex, transparent: true, toneMapped: false, side: THREE.DoubleSide}));
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(cd.w * 1.15, cd.h * 1.15), new THREE.MeshBasicMaterial({map: shadowTex, transparent: true, opacity: 0.55, depthWrite: false}));
    shadow.position.z = -0.03;
    const g = new THREE.Group(); g.add(shadow, mesh);
    scene.add(g);
    cards.push({def: cd, group: g, mesh, ctx, tex, key: null});
  }

  const camera = new THREE.PerspectiveCamera(plan.camera[0].fov, plan.width / plan.height, 0.05, 120);
  const posCurve = plan.camera.length > 1 ? new THREE.CatmullRomCurve3(plan.camera.map(k => new THREE.Vector3(...k.pos)), false, 'centripetal') : null;
  const lookCurve = plan.camera.length > 1 ? new THREE.CatmullRomCurve3(plan.camera.map(k => new THREE.Vector3(...k.look)), false, 'centripetal') : null;
  return {renderer, scene, camera, devices, cables, cards, posCurve, lookCurve, font, mono};
}

/** Paint the hardware world at absolute time t onto canvas. */
function paintWorld(THREE, canvas, plan, t) {
  const cache = paintWorld.cache || (paintWorld.cache = new WeakMap());
  let state = cache.get(canvas);
  // A plan equal to the cached one keeps the built scene: rebuilding costs a WebGL context and an environment map.
  if (state && state.plan !== plan && state.json === JSON.stringify(plan)) state.plan = plan;
  if (!state || state.plan !== plan) {
    if (state) state.renderer.dispose();
    state = lwBuild(THREE, canvas, plan);
    state.plan = plan;
    state.json = JSON.stringify(plan);
    cache.set(canvas, state);
  }
  // Devices land: a short drop with a little overshoot.
  for (const {group, ports, socket, def} of state.devices.values()) {
    const u = lwBack(lwSpan(t, def.at, 0.55));
    group.position.y = (1 - u) * 1.6;
    group.visible = t >= def.at;
    if (socket) {
      const s = def.socket, k = lwBack(lwSpan(t, s.at, 0.6));
      socket.mod.position.y = socket.rest + (1 - k) * 2.4;
      socket.mod.visible = t >= s.at;
      const seated = lwSpan(t, s.at + 0.45, 0.35);
      const pulse = seated * (0.85 + 0.15 * Math.sin(t * 5.1));
      socket.rim.material.emissiveIntensity = 2.2 * pulse;
      socket.light.intensity = 6 * pulse;
    }
    for (const p of ports) p.material.emissiveIntensity = 0;
  }
  for (const c of state.cables) {
    const d = c.def, u = lwOut(lwSpan(t, d.at, d.dur)), out = d.out === undefined ? 0 : lwInOut(lwSpan(t, d.out, d.dur * 0.7));
    // Unplugging pulls the plug back out the way it came.
    const p = Math.max(0, u - out);
    const shown = Math.floor(p * c.segs);
    c.tube.visible = shown > 0;
    c.tube.geometry.setDrawRange(0, shown * c.radial * 6);
    if (c.halo) {
      c.halo.visible = shown > 0;
      c.halo.geometry.setDrawRange(0, shown * c.haloRadial * 6);
      c.halo.material.opacity = 0.13 + 0.05 * Math.sin(t * 6 + d.at * 3);
    }
    c.plug.visible = p > 0.002;
    if (c.plug.visible) {
      const at = c.curve.getPointAt(Math.max(0.001, p)), tan = c.curve.getTangentAt(Math.max(0.001, p));
      c.plug.position.copy(at);
      c.plug.lookAt(at.clone().add(tan));
    }
    if (p >= 0.999 && c.port >= 0 && c.device) {
      const port = c.device.ports[c.port];
      port.material.emissiveIntensity = Math.max(port.material.emissiveIntensity, (d.glow ? 2.4 : 1.2) * lwSpan(t, d.at + d.dur * 0.85, 0.3));
    }
  }
  const cam = state.camera;
  for (const c of state.cards) {
    const d = c.def, u = lwBack(lwSpan(t, d.at, 0.38)), gone = d.out === undefined ? 0 : lwInOut(lwSpan(t, d.out, 0.3));
    const vis = Math.min(1, u) * (1 - gone);
    c.group.visible = vis > 0.002;
    if (!c.group.visible) continue;
    const key = lwDrawCard(c.ctx, d, t, state.font, state.mono);
    if (key !== c.key) { c.key = key; c.tex.needsUpdate = true; }
    c.mesh.material.opacity = vis;
    c.group.position.set(d.x, d.y + (1 - u) * -0.35 + Math.sin(t * 0.9 + d.x) * 0.02, d.z);
    c.group.rotation.set(0, d.ry ?? 0, 0);
    c.group.scale.setScalar((0.7 + 0.3 * u) * (1 - 0.3 * gone));
  }
  const view = lwCameraAt(THREE, state, plan, t);
  cam.position.copy(view.pos);
  cam.fov = view.fov; cam.updateProjectionMatrix();
  cam.lookAt(view.look);
  // Cards turn to face the camera across the floor (a cut-out standing in the world): they keep their
  // perspective, never show their back, and lean by ry at most a little.
  for (const c of state.cards) {
    if (!c.group.visible) continue;
    const yaw = Math.atan2(cam.position.x - c.group.position.x, cam.position.z - c.group.position.z);
    c.group.rotation.set(0, yaw + (c.def.ry ?? 0) * 0.35, 0);
  }
  state.renderer.render(state.scene, cam);
}

const RUNTIME_FUNCTIONS = [lwOut, lwBack, lwInOut, lwSpan, lwRoundedBox, lwEnvironment, lwCanvas, lwRound, lwRadialTexture, lwTextTexture, lwDrawCard, lwCameraAt, lwPortAt, lwBuild, paintWorld];

/** The painter as one inline script for HyperFrames: window.lcPaintWorld(THREE, canvas, plan, t). */
export const WORLD_RUNTIME = `window.lcPaintWorld = window.lcPaintWorld || (function () {\n${RUNTIME_FUNCTIONS.map(String).join('\n')}\nreturn paintWorld;\n})();`;

/** Modules drawn by this painter: they need WebGL (kit/remotion/webgl.ts lists the same). */
export const WORLD_MODULES = Object.freeze(['hardware-world']);

export {paintWorld, lwCameraAt as worldCameraAt, lwPortAt as worldPortAt, lwSpan as worldSpan};
