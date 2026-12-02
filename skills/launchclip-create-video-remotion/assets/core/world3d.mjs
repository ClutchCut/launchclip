// The hardware world: a frame-pure three.js painter for the hardware-world
// module (kit/core/catalog-i-hardware.mjs). resolve() writes a plan (plain
// JSON) into model.content.paint; both renderers call
// paintWorld(THREE, canvas, plan, t) with the absolute composition time on
// every frame, the way the particle engine is called (docs/KIT_CONTRACTS.md,
// "Hardware world"). THREE is handed in, so this file imports nothing and
// HyperFrames can inline it as a string (WORLD_RUNTIME).
//
// Frame-pure: every animated value is a closed-form function of (plan, t),
// sparks included (their randomness is a hash of the event and the spark).
// What is cached per canvas (renderer, meshes, card textures) is built from
// the plan alone and only re-drawn when the value it shows changes.
//
// Built to be cheap and still look lit: an environment map made from a tiny
// room (no HDR files), one key light, no shadow maps (a soft contact-shadow
// decal under each device instead), glow faked with additive halo tubes and
// sprites instead of a bloom pass, and impact waves as floor decals.

// Easing used everywhere: GSAP's power3.out, back.out(1.4) and a cubic in-out.
function lwOut(u) { u = Math.min(1, Math.max(0, u)); return 1 - Math.pow(1 - u, 3); }
function lwBack(u) { u = Math.min(1, Math.max(0, u)); const c = 1.4; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); }
function lwInOut(u) { u = Math.min(1, Math.max(0, u)); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }
function lwSpan(t, at, dur) { return dur <= 0 ? (t >= at ? 1 : 0) : Math.min(1, Math.max(0, (t - at) / dur)); }
function lwHash(a, b) { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); }
function lwRgba(hex, a) { const n = parseInt(String(hex).slice(1, 7), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; }

// Gravity: a thing falls from `height` and hits the floor at at + fall (accelerating, no ease-in cheat).
const LW_FALL = 0.5;
function lwDrop(t, at, fall, height) {
  if (t < at) return height;
  const u = (t - at) / fall;
  return u < 1 ? height * (1 - u * u) : 0;
}
/** The ring-down after an impact: a damped wobble in −1…1, zero before the hit and after it settles. */
function lwSettle(t, hit) {
  const s = t - hit;
  return s < 0 || s > 1.2 ? 0 : Math.exp(-7 * s) * Math.sin(22 * s);
}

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

/** A radial decal from colour stops [[offset, css colour]…]: contact shadows, glow pools, impact rings, spark dots. */
function lwRadialTexture(THREE, stops, size = 128) {
  const c = lwCanvas(size, size), ctx = c.getContext('2d'), h = size / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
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

/** The gloss on a dark card: a top sheen and, every 3.6 s, a shine sweeping across. Returns a redraw key. */
function lwGloss(ctx, W, H, r, t, at) {
  ctx.save();
  lwRound(ctx, 0, 0, W, H, r); ctx.clip();
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.5);
  g.addColorStop(0, 'rgba(255,255,255,0.11)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.5);
  let key = '';
  const s = (((t - at - 0.5) % 3.6) + 3.6) % 3.6;
  if (t >= at + 0.5 && s < 0.9) {
    const x = -0.5 * W + 2 * W * lwInOut(s / 0.9), band = W * 0.16, lean = H * 0.45;
    const sg = ctx.createLinearGradient(x - lean / 2, 0, x + band - lean / 2, 0);
    sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.16)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + band, 0); ctx.lineTo(x + band - lean, H); ctx.lineTo(x - lean, H); ctx.closePath(); ctx.fill();
    key = `s${Math.round(s * 40)}`;
  }
  ctx.restore();
  return key;
}

/** The title bar every card shares: traffic lights and a title. */
function lwTitleBar(ctx, W, k, title, font, dark, centre) {
  const bar = 60 * k;
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.035)';
  ctx.fillRect(0, 0, W, bar);
  ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc((30 + i * 26) * k, bar / 2, 8 * k, 0, Math.PI * 2); ctx.fill(); });
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.62)' : 'rgba(20,24,28,0.78)';
  ctx.font = `600 ${24 * k}px ${font}`; ctx.textBaseline = 'middle';
  if (centre) { ctx.textAlign = 'center'; ctx.fillText(title || '', W / 2, bar / 2); ctx.textAlign = 'left'; } else ctx.fillText(title || '', 116 * k, bar / 2);
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';
  ctx.fillRect(0, bar, W, 2 * k);
  return bar;
}

/** A glowing highlight bar behind a line or row, swept in by u (0–1). */
function lwGlowBar(ctx, x, y, w, h, r, glow, u, dark) {
  if (u <= 0) return;
  ctx.save();
  if (dark) { ctx.shadowColor = glow; ctx.shadowBlur = h * 0.7; }
  ctx.fillStyle = lwRgba(glow, dark ? 0.2 : 0.28);
  lwRound(ctx, x, y, w * u, h, r); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = lwRgba(glow, dark ? 0.9 : 0.75); ctx.lineWidth = Math.max(1.5, h * 0.05);
  lwRound(ctx, x, y, w * u, h, r); ctx.stroke();
  ctx.restore();
}

/**
 * Draw one UI card at time t: a window (rows of UI), a terminal (a shell
 * typing), a counter (a mechanical odometer), a document (a highlighted
 * clause) or a cutaway (a device's insides with data flowing between its
 * parts). Returns a key; the caller re-uploads the texture only when the key
 * changes.
 */
function lwDrawCard(ctx, card, t, font, mono) {
  const W = ctx.canvas.width, H = ctx.canvas.height, k = W / 640, R = 24 * k;
  const glow = card.glow || '#19e0c0';
  const dark = card.kind !== 'document' && card.theme !== 'light';
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (card.kind === 'terminal') ctx.fillStyle = '#07090c';
  else if (dark) { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1c222a'); g.addColorStop(1, '#0d1014'); ctx.fillStyle = g; }
  else ctx.fillStyle = '#f6f7f9';
  lwRound(ctx, 0, 0, W, H, R); ctx.fill();
  ctx.restore();
  let key = card.kind;
  const title = card.kind === 'terminal' ? `${card.title || 'agent'} — zsh` : card.kind === 'cutaway' ? `INSIDE · ${card.title || ''}` : card.title;
  const bar = lwTitleBar(ctx, W, k, title, card.kind === 'terminal' || card.kind === 'cutaway' ? mono : font, dark, card.kind === 'terminal');
  const lines = card.lines || [];

  if (card.kind === 'counter') {
    const c = card.counter, u = lwOut(lwSpan(t, c.at, c.dur));
    const value = Math.round(c.from + (c.to - c.from) * u);
    const digits = String(value).padStart(c.digits, '0');
    key += value;
    const cw = (W - 80 * k) / c.digits, ch = H - bar - 150 * k, y0 = bar + 40 * k;
    for (let i = 0; i < c.digits; i++) {
      const x = 40 * k + i * cw;
      ctx.fillStyle = '#151a20'; lwRound(ctx, x + 4 * k, y0, cw - 8 * k, ch, 10 * k); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(x + 4 * k, y0 + ch / 2 - k, cw - 8 * k, 2 * k);
      ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = u < 1 ? 18 * k : 8 * k;
      ctx.fillStyle = '#f2f4f6'; ctx.font = `700 ${ch * 0.7}px ${mono}`; ctx.textAlign = 'center';
      ctx.fillText(digits[i], x + cw / 2, y0 + ch / 2 + ch * 0.04);
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.62)'; ctx.font = `600 ${28 * k}px ${font}`;
    ctx.fillText(c.label || '', 40 * k, H - 56 * k);
  } else if (card.kind === 'terminal') {
    // A shell: a prompt glyph in the glow colour, commands typed one character every 30 ms, output in grey.
    const size = 25 * k, x0 = 34 * k;
    let y = bar + 44 * k, lastX = x0, lastY = y;
    for (const line of lines) {
      if (t < line.at) break;
      const n = Math.min(line.text.length, Math.floor((t - line.at) / 0.03));
      key += `|${n}`;
      const cmd = line.text.startsWith('$ ');
      const text = (cmd ? line.text.slice(2) : line.text).slice(0, cmd ? Math.max(0, n - 2) : n);
      ctx.font = `600 ${size}px ${mono}`;
      const px = cmd ? x0 + ctx.measureText('❯ ').width : x0;
      if (line.highlight) {
        const u = lwOut(lwSpan(t, line.at + 0.15, 0.45));
        key += `h${Math.round(u * 20)}`;
        lwGlowBar(ctx, x0 - 10 * k, y - size * 0.78, W - 2 * x0 + 20 * k, size * 1.56, 6 * k, line.highlight, u, true);
      }
      if (cmd) { ctx.fillStyle = glow; ctx.fillText('❯', x0, y); }
      ctx.font = `${cmd || line.bold ? 600 : 500} ${size}px ${mono}`;
      ctx.fillStyle = line.color || (cmd ? '#eef2f6' : '#97a3af');
      ctx.fillText(text, px, y);
      lastX = px + ctx.measureText(text).width + 6 * k; lastY = y;
      y += size * 1.6;
      if (y > H - 30 * k) break;
    }
    if (Math.floor(t * 2.2) % 2 === 0) {
      ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = 12 * k;
      ctx.fillStyle = glow; ctx.fillRect(lastX, lastY - size * 0.72, size * 0.55, size * 1.2);
      ctx.restore();
      key += 'c';
    }
    // Faint scanlines.
    ctx.fillStyle = 'rgba(255,255,255,0.022)';
    for (let sy = bar; sy < H; sy += 4 * k) ctx.fillRect(0, sy, W, k);
  } else if (card.kind === 'cutaway') {
    // A board seen from above: the parts as chips, traces between them, and data flowing along the traces.
    const bx = 28 * k, by = bar + 24 * k, bw = W - 56 * k, bh = H - bar - 52 * k;
    ctx.fillStyle = '#0b1411'; lwRound(ctx, bx, by, bw, bh, 14 * k); ctx.fill();
    ctx.strokeStyle = lwRgba(glow, 0.28); ctx.lineWidth = 2 * k; lwRound(ctx, bx, by, bw, bh, 14 * k); ctx.stroke();
    ctx.fillStyle = lwRgba(glow, 0.08);
    for (let gx = bx + 20 * k; gx < bx + bw; gx += 26 * k) for (let gy = by + 20 * k; gy < by + bh; gy += 26 * k) ctx.fillRect(gx, gy, 2 * k, 2 * k);
    const parts = card.parts || [], n = parts.length, cols = n <= 2 ? n : 2, rows = Math.ceil(n / cols);
    const cw = bw / cols, rh = bh / rows, chipW = Math.min(cw * 0.7, 250 * k), chipH = Math.min(rh * 0.5, 110 * k);
    const centre = (i) => [bx + cw * ((rows > 1 && Math.floor(i / cols) % 2 ? cols - 1 - (i % cols) : i % cols) + 0.5), by + rh * (Math.floor(i / cols) + 0.5)];
    const shown = (i) => lwSpan(t, card.at + 0.35 + i * 0.22, 0.25);
    for (let i = 0; i + 1 < n; i++) {
      const u = shown(i + 1);
      if (u <= 0) continue;
      const [x0, y0] = centre(i), [x1, y1] = centre(i + 1), mx = x1, my = y0;
      ctx.strokeStyle = lwRgba(glow, 0.38 * u); ctx.lineWidth = 4 * k;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(mx, my); ctx.lineTo(x1, y1); ctx.stroke();
      const l1 = Math.abs(mx - x0), l2 = Math.abs(y1 - my), len = l1 + l2 || 1;
      ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = 14 * k; ctx.fillStyle = '#eafffb';
      for (let j = 0; j < 3; j++) {
        const f = ((t - card.at) * 0.7 + j / 3 + i * 0.17) % 1, d = f * len;
        const px = d <= l1 ? x0 + Math.sign(mx - x0) * d : mx, py = d <= l1 ? y0 : my + Math.sign(y1 - my) * (d - l1);
        ctx.globalAlpha = u; ctx.beginPath(); ctx.arc(px, py, 5 * k, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    parts.forEach((part, i) => {
      const u = shown(i);
      if (u <= 0) return;
      const [cx, cy] = centre(i), x = cx - chipW / 2, y = cy - chipH / 2;
      ctx.save(); ctx.globalAlpha = u;
      ctx.fillStyle = '#c3c8ce';
      for (let p = 0; p < 5; p++) { const py = y + chipH * (0.18 + p * 0.16); ctx.fillRect(x - 10 * k, py, 10 * k, 4 * k); ctx.fillRect(x + chipW, py, 10 * k, 4 * k); }
      if (part.highlight) { ctx.shadowColor = glow; ctx.shadowBlur = 26 * k; }
      ctx.fillStyle = '#161c22'; lwRound(ctx, x, y, chipW, chipH, 10 * k); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = part.highlight ? glow : 'rgba(255,255,255,0.14)'; ctx.lineWidth = 2.5 * k; lwRound(ctx, x, y, chipW, chipH, 10 * k); ctx.stroke();
      ctx.fillStyle = part.color || lwRgba(glow, 0.9); ctx.beginPath(); ctx.arc(x + 18 * k, y + 18 * k, 5 * k, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = part.highlight ? '#ffffff' : '#d5dde5'; ctx.font = `700 ${Math.min(24 * k, chipH * 0.3)}px ${mono}`; ctx.textAlign = 'center';
      ctx.fillText(part.label, cx, cy + 2 * k);
      ctx.restore();
    });
    key += Math.round(t * 30);
  } else if (card.kind === 'window') {
    // Rows of UI: a status dot and a label each; a bold line is a heading; a highlighted row lights up.
    const size = 26 * k, rowH = size * 1.8, x = 26 * k, w = W - 52 * k;
    let y = bar + 22 * k;
    for (const line of lines) {
      if (t < line.at) break;
      const a = lwSpan(t, line.at, 0.25);
      key += `|${Math.round(a * 10)}`;
      ctx.save(); ctx.globalAlpha = a;
      if (line.bold) {
        ctx.fillStyle = dark ? '#ffffff' : '#11161b'; ctx.font = `700 ${size * 1.12}px ${font}`;
        ctx.fillText(line.text, x + 6 * k, y + rowH * 0.5);
      } else {
        ctx.fillStyle = dark ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.045)';
        lwRound(ctx, x, y, w, rowH, 12 * k); ctx.fill();
        if (line.highlight) {
          const u = lwOut(lwSpan(t, line.at + 0.15, 0.45));
          key += `h${Math.round(u * 20)}`;
          lwGlowBar(ctx, x, y, w, rowH, 12 * k, line.highlight, u, dark);
        }
        ctx.fillStyle = line.color || (line.highlight ? glow : dark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.3)');
        ctx.beginPath(); ctx.arc(x + 24 * k, y + rowH / 2, 7 * k, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = dark ? (line.highlight ? '#ffffff' : '#dde4ec') : '#1d2329';
        ctx.font = `${line.highlight ? 600 : 500} ${size}px ${font}`;
        ctx.fillText(line.text, x + 48 * k, y + rowH / 2);
      }
      ctx.restore();
      y += rowH + 12 * k;
      if (y > H - rowH) break;
    }
  } else {
    // A document: lines of text, a highlighter sweeping across the marked clause.
    const size = 28 * k;
    let y = bar + 46 * k;
    for (const line of lines) {
      if (t < line.at) break;
      key += '|1';
      ctx.font = `${line.bold ? 700 : 500} ${size}px ${font}`;
      if (line.highlight) {
        const u = lwOut(lwSpan(t, line.at + 0.15, 0.45));
        key += `h${Math.round(u * 20)}`;
        ctx.fillStyle = lwRgba(line.highlight, 0.38);
        ctx.fillRect(34 * k, y - size * 0.72, (ctx.measureText(line.text).width + 12 * k) * u, size * 1.44);
      }
      ctx.fillStyle = line.color || '#1d2329';
      ctx.fillText(line.text, 40 * k, y);
      y += size * 1.55;
      if (y > H - 30 * k) break;
    }
  }
  if (dark) key += lwGloss(ctx, W, H, R, t, card.at);
  ctx.strokeStyle = dark ? lwRgba(glow, 0.32) : 'rgba(0,0,0,0.10)'; ctx.lineWidth = 2 * k;
  lwRound(ctx, 1, 1, W - 2, H - 2, R); ctx.stroke();
  return key;
}

/** The camera at t: a centripetal spline through the keys that never comes to rest, plus a little handheld drift. */
function lwCameraAt(THREE, state, plan, t) {
  const keys = plan.camera, n = keys.length;
  // Each shot starts at its own time: a fast move (a whip, at most a second) lands on it, then the camera keeps
  // drifting a little of the way toward the next shot until that one starts, so it never rests.
  const D = 0.12;
  let s = 0;
  if (t > keys[0].t) {
    let i = 0;
    while (i < n - 1 && t >= keys[i + 1].t) i++;
    const gap = i < n - 1 ? keys[i + 1].t - keys[i].t : Infinity;
    const T = i === 0 ? 0 : Math.min(1, 0.5 * Math.min(gap, 2)), since = t - keys[i].t;
    if (since < T) s = i - 1 + D + (1 - D) * lwOut(since / T);
    else s = i === n - 1 ? n - 1 : i + (D * (since - T)) / (gap - T);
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

/** A port's world position on a device's front face (a rack: one per unit, bottom first). */
function lwPortAt(device, i) {
  if (device.form === 'rack') return [device.x + device.w * 0.28, 0.06 + (i + 0.5) * device.unit, device.z + device.d / 2];
  const mini = device.form === 'mini', n = device.ports, span = device.w * (mini ? 0.5 : 0.7);
  const x = n === 1 ? 0 : -span / 2 + (span * i) / (n - 1);
  return [device.x + x, device.h * (mini ? 0.42 : 0.34), device.z + device.d / 2];
}

/** The body of a device by form: a rounded box, a small aluminium mini, or a rack of units. Adds to g; returns the LEDs. */
function lwDeviceBody(THREE, g, dv) {
  const leds = [];
  if (dv.form === 'rack') {
    const metal = new THREE.MeshStandardMaterial({color: 0x2b3036, metalness: 0.6, roughness: 0.4});
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, dv.h, 0.07), metal);
      post.position.set(sx * (dv.w / 2 - 0.035), dv.h / 2, sz * (dv.d / 2 - 0.035));
      g.add(post);
    }
    const plate = lwRoundedBox(THREE, dv.w, 0.06, dv.d, 0.02);
    const bottom = new THREE.Mesh(plate, metal), top = new THREE.Mesh(plate, metal);
    top.position.y = dv.h - 0.06;
    g.add(bottom, top);
    const face = new THREE.MeshPhysicalMaterial({color: dv.body, roughness: 0.4, metalness: 0.3, clearcoat: 0.4});
    for (let u = 0; u < dv.units; u++) {
      const y = 0.06 + u * dv.unit;
      const slab = new THREE.Mesh(lwRoundedBox(THREE, dv.w - 0.16, dv.unit - 0.03, dv.d - 0.12, 0.015), face);
      slab.position.y = y + 0.015;
      g.add(slab);
      const row = [];
      for (let j = 0; j < 3; j++) {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.025, 0.02), new THREE.MeshStandardMaterial({color: 0x0a0c0e, emissive: new THREE.Color(dv.led), emissiveIntensity: 0.2}));
        led.position.set(-dv.w * 0.34 + j * 0.075, y + dv.unit / 2, dv.d / 2 - 0.05);
        g.add(led); row.push(led);
      }
      const vent = new THREE.Mesh(new THREE.BoxGeometry(dv.w * 0.3, dv.unit * 0.32, 0.01), new THREE.MeshStandardMaterial({color: 0x0c0e10, roughness: 0.9}));
      vent.position.set(-dv.w * 0.02, y + dv.unit / 2, dv.d / 2 - 0.055);
      g.add(vent);
      leds.push(row);
    }
    return leds;
  }
  if (dv.form === 'mini') {
    const body = new THREE.Mesh(lwRoundedBox(THREE, dv.w, dv.h - 0.03, dv.d, 0.13), new THREE.MeshPhysicalMaterial({color: dv.body, metalness: 0.55, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.2}));
    body.position.y = 0.03;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(dv.w * 0.36, dv.w * 0.36, 0.03, 32), new THREE.MeshStandardMaterial({color: 0x15181b, roughness: 0.8}));
    foot.position.y = 0.015;
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), new THREE.MeshStandardMaterial({color: 0x0a0c0e, emissive: new THREE.Color(dv.led), emissiveIntensity: 0.3}));
    led.position.set(dv.w * 0.38, dv.h * 0.55, dv.d / 2 + 0.002);
    g.add(body, foot, led);
    leds.push([led]);
    return leds;
  }
  g.add(new THREE.Mesh(lwRoundedBox(THREE, dv.w, dv.h, dv.d, dv.h * 0.16), new THREE.MeshPhysicalMaterial({color: dv.body, roughness: 0.32, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.25})));
  return leds;
}

function lwBuild(THREE, canvas, plan) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(1);
  renderer.setSize(plan.width, plan.height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = plan.exposure ?? 1.05;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(plan.bg);
  // A sky dome centred on the camera: dark overhead, a lit horizon line, and below it the fog colour, so the
  // floor fades into a horizon you can see instead of melting into one gradient.
  const sky = lwCanvas(4, 512), sctx = sky.getContext('2d'), grad = sctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, plan.bg); grad.addColorStop(0.38, plan.bg); grad.addColorStop(0.47, plan.haze);
  grad.addColorStop(0.497, plan.horizon); grad.addColorStop(0.503, plan.horizon); grad.addColorStop(0.512, plan.haze); grad.addColorStop(1, plan.haze);
  sctx.fillStyle = grad; sctx.fillRect(0, 0, 4, 512);
  const skyTex = new THREE.CanvasTexture(sky); skyTex.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(70, 32, 32), new THREE.MeshBasicMaterial({map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false}));
  dome.renderOrder = -1;
  scene.add(dome);
  scene.fog = new THREE.Fog(plan.haze, plan.fog?.[0] ?? 10, plan.fog?.[1] ?? 32);
  scene.environment = lwEnvironment(THREE, renderer);
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-4, 9, 6);
  scene.add(key, new THREE.HemisphereLight(0x9fb4c8, 0x050607, 0.35));

  // Floor, a two-weight grid (fine lines every half unit, brighter ones every four) and a pool of light under the action.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({color: plan.floor, roughness: 0.82, metalness: 0.0}));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshBasicMaterial({map: lwRadialTexture(THREE, [[0, 'rgba(255,255,255,0.13)'], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false}));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.001;
  scene.add(pool);
  // The grid is a mipmapped texture, not GL lines: one-pixel lines vanish at video sizes and shimmer as the camera moves.
  const tile = lwCanvas(512, 512), gctx = tile.getContext('2d');
  gctx.fillStyle = plan.grid;
  for (let i = 1; i < 8; i++) { gctx.fillRect(i * 64 - 1, 0, 3, 512); gctx.fillRect(0, i * 64 - 1, 512, 3); }
  gctx.fillStyle = plan.gridMajor;
  gctx.fillRect(0, 0, 6, 512); gctx.fillRect(0, 0, 512, 6); gctx.fillRect(506, 0, 6, 512); gctx.fillRect(0, 506, 512, 6);
  const gridTex = new THREE.CanvasTexture(tile);
  gridTex.colorSpace = THREE.SRGBColorSpace; gridTex.wrapS = gridTex.wrapT = THREE.RepeatWrapping; gridTex.repeat.set(20, 20); gridTex.anisotropy = 8;
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshBasicMaterial({map: gridTex, transparent: true, opacity: 0.85, depthWrite: false}));
  grid.rotation.x = -Math.PI / 2; grid.position.set(2, 0.002, 2);
  scene.add(grid);
  const shadowTex = lwRadialTexture(THREE, [[0, 'rgba(0,0,0,0.85)'], [1, 'rgba(0,0,0,0)']]);
  const ringTex = lwRadialTexture(THREE, [[0, 'rgba(255,255,255,0)'], [0.7, 'rgba(255,255,255,0)'], [0.86, 'rgba(255,255,255,1)'], [0.93, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']], 256);
  const dotTex = lwRadialTexture(THREE, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.85)'], [1, 'rgba(255,255,255,0)']], 64);
  const font = plan.font, mono = plan.mono;
  const impacts = [];
  const addImpact = (t, x, y, z, size, strength, color) => impacts.push({t, x, y, z, size, strength, color});

  const devices = new Map();
  for (const dv of plan.devices) {
    const g = new THREE.Group();
    g.position.set(dv.x, 0, dv.z);
    const leds = lwDeviceBody(THREE, g, dv);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(dv.w * 1.7, dv.d * 1.9), new THREE.MeshBasicMaterial({map: shadowTex, transparent: true, depthWrite: false}));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.004;
    // The shadow stays on the floor while the device falls, so it is not a child of the falling group.
    shadow.position.x = dv.x; shadow.position.z = dv.z;
    scene.add(shadow);
    // Ports along the front face, each a dark inset with a lit back.
    const portMat = new THREE.MeshStandardMaterial({color: 0x15181b, roughness: 0.6, emissive: new THREE.Color(dv.portGlow), emissiveIntensity: 0});
    const ports = [];
    for (let i = 0; i < dv.ports; i++) {
      const p = lwPortAt(dv, i), small = dv.form !== 'box';
      const m = new THREE.Mesh(new THREE.BoxGeometry(small ? 0.1 : dv.w * 0.11, small ? (dv.form === 'rack' ? dv.unit * 0.4 : dv.h * 0.22) : dv.h * 0.26, 0.06), portMat.clone());
      m.position.set(p[0] - dv.x, p[1], dv.d / 2 - (dv.form === 'rack' ? 0.05 : 0.02));
      g.add(m); ports.push(m);
    }
    // The logo on the top face: coloured tiles or a word, printed flat.
    if (dv.logo) {
      const c = lwCanvas(512, 256), ctx = c.getContext('2d');
      if (dv.logo.tiles?.length) {
        const n = dv.logo.tiles.length, tw = 440 / n;
        dv.logo.tiles.forEach((col, i) => { ctx.fillStyle = col; lwRound(ctx, 36 + i * tw + 6, 92, tw - 12, 72, 22); ctx.fill(); });
      } else if (dv.logo.text) {
        ctx.fillStyle = dv.logo.color || '#20252b'; ctx.font = `800 120px ${font}`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(dv.logo.text, 256, 132);
      }
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      const logo = new THREE.Mesh(new THREE.PlaneGeometry(dv.w * 0.62, dv.w * 0.31), new THREE.MeshStandardMaterial({map: tex, transparent: true, roughness: 0.4}));
      logo.rotation.x = -Math.PI / 2; logo.position.set(0, dv.h + 0.003, dv.form === 'box' ? dv.d * 0.12 : 0);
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
      socket = {rim, mod, light, rest: dv.h + 0.05, hit: dv.socket.at + 0.45};
      addImpact(socket.hit, dv.x, dv.h + 0.06, dv.z - dv.d * 0.16, dv.w * 0.5, 0.8, dv.socket.glow);
    }
    if (dv.label) {
      const {tex, aspect} = lwTextTexture(THREE, dv.label, {font: mono, color: 'rgba(255,255,255,0.78)', size: 40, weight: 600});
      const lw = Math.max(0.7, dv.w * 0.42), m = new THREE.Mesh(new THREE.PlaneGeometry(lw, lw / aspect), new THREE.MeshBasicMaterial({map: tex, transparent: true, toneMapped: false, depthWrite: false}));
      m.rotation.x = -Math.PI / 2; m.position.set(dv.x - dv.w * 0.3, 0.01, dv.z + dv.d / 2 + 0.45);
      scene.add(m);
    }
    scene.add(g);
    const height = dv.form === 'mini' ? 2.2 : 3.2;
    addImpact(dv.at + LW_FALL, dv.x, 0.005, dv.z, Math.max(dv.w, dv.d), dv.form === 'mini' ? 0.55 : 1, plan.glow);
    devices.set(dv.id, {group: g, shadow, ports, leds, socket, def: dv, height});
  }

  // Junctions: where a trunk cable splits into branches; each drops in like a device and glows once its trunk is in.
  const junctions = [];
  for (const jn of plan.junctions || []) {
    const g = new THREE.Group();
    g.position.set(jn.x, 0, jn.z);
    g.add(new THREE.Mesh(lwRoundedBox(THREE, jn.w, 0.26, 0.5, 0.06), new THREE.MeshPhysicalMaterial({color: 0x1a1e23, roughness: 0.35, metalness: 0.4, clearcoat: 0.5})));
    const strip = new THREE.Mesh(new THREE.BoxGeometry(jn.w * 0.78, 0.02, 0.07), new THREE.MeshStandardMaterial({color: 0x0a0c0e, emissive: new THREE.Color(jn.color), emissiveIntensity: 0}));
    strip.position.y = 0.265;
    g.add(strip);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(jn.w * 1.8, 1.2), new THREE.MeshBasicMaterial({map: shadowTex, transparent: true, depthWrite: false}));
    shadow.rotation.x = -Math.PI / 2; shadow.position.set(jn.x, 0.004, jn.z);
    scene.add(g, shadow);
    addImpact(jn.at + LW_FALL, jn.x, 0.005, jn.z, jn.w, 0.6, jn.color);
    junctions.push({group: g, strip, shadow, def: jn});
  }

  // Cables: a tube along a Bézier into its end, drawn up to the plug as it travels in. Glowing cables carry an
  // additive halo tube and beads of light that run along them in the direction of flow.
  const cables = [];
  const sparks = [];
  for (const cb of plan.cables) {
    const P0 = new THREE.Vector3(...cb.from), P3 = new THREE.Vector3(...cb.to);
    const P2 = P3.clone().addScaledVector(new THREE.Vector3(...cb.dir), cb.lead ?? 0.9);
    const P1 = cb.fromDir
      ? P0.clone().addScaledVector(new THREE.Vector3(...cb.fromDir), cb.lead ?? 0.6).add(new THREE.Vector3(0, cb.arc ?? 0.3, 0))
      : new THREE.Vector3((P0.x + P2.x) / 2, Math.max(P0.y, P2.y) + (cb.arc ?? 1.2), (P0.z + P2.z) / 2);
    const curve = new THREE.CubicBezierCurve3(P0, P1, P2, P3);
    const segs = 160, radial = 10, r = cb.radius ?? 0.045;
    const mat = new THREE.MeshPhysicalMaterial({color: cb.color, roughness: cb.glow ? 0.25 : 0.55, clearcoat: 0.5, emissive: new THREE.Color(cb.glow ? cb.color : 0x000000), emissiveIntensity: cb.glow ? 0.8 : 0});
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
    const beads = [];
    if (cb.glow && cb.flow && cb.flow !== 'none') {
      const n = Math.max(3, Math.min(14, Math.round(curve.getLength() / 0.9)));
      const tint = new THREE.Color(cb.color).lerp(new THREE.Color(0xffffff), 0.55);
      for (let i = 0; i < n; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({map: dotTex, color: tint, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false}));
        s.scale.setScalar(r * 5);
        scene.add(s); beads.push(s);
      }
    }
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({map: dotTex, color: new THREE.Color(cb.color).lerp(new THREE.Color(0xffffff), 0.5), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false}));
    flash.position.copy(P3); flash.visible = false;
    scene.add(flash);
    sparks.push({t: cb.at + cb.dur, o: P3.toArray(), dir: cb.dir, color: cb.color, n: cb.glow ? 22 : 14});
    cables.push({def: cb, curve, tube, halo, plug, beads, flash, segs, radial, haloRadial: 8, device: cb.device ? devices.get(cb.device) : null, junction: cb.junction === undefined ? null : junctions[cb.junction]});
  }
  for (const dv of plan.devices) if (dv.socket) sparks.push({t: dv.socket.at + 0.45, o: [dv.x, dv.h + 0.1, dv.z - dv.d * 0.16], dir: [0, 1, 0], color: dv.socket.glow, n: 30});

  // Sparks: one Points cloud for every burst, positions written per frame from the burst's hash.
  const total = sparks.reduce((n, s) => n + s.n, 0);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(1, total) * 3), 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Math.max(1, total) * 3), 3));
  const sparkCloud = new THREE.Points(sparkGeo, new THREE.PointsMaterial({size: 0.07, map: dotTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, sizeAttenuation: true}));
  sparkCloud.frustumCulled = false;
  scene.add(sparkCloud);
  for (const s of sparks) { const c = new THREE.Color(s.color).lerp(new THREE.Color(0xffffff), 0.45); s.rgb = [c.r, c.g, c.b]; }

  // Impact waves: a luminous ring (and a fainter echo) racing out across the grid, and a flash under the hit.
  const waves = impacts.map((im) => {
    const make = (tex, opacity) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({map: tex, color: im.color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false}));
      m.rotation.x = -Math.PI / 2; m.position.set(im.x, im.y, im.z); m.visible = false;
      scene.add(m);
      return m;
    };
    return {im, rings: [make(ringTex, 0), make(ringTex, 0)], flash: make(dotTex, 0)};
  });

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

  const camera = new THREE.PerspectiveCamera(plan.camera[0].fov, plan.width / plan.height, 0.05, 160);
  const posCurve = plan.camera.length > 1 ? new THREE.CatmullRomCurve3(plan.camera.map(k => new THREE.Vector3(...k.pos)), false, 'centripetal') : null;
  const lookCurve = plan.camera.length > 1 ? new THREE.CatmullRomCurve3(plan.camera.map(k => new THREE.Vector3(...k.look)), false, 'centripetal') : null;
  return {renderer, scene, camera, dome, devices, junctions, cables, cards, sparks, sparkGeo, waves, posCurve, lookCurve, font, mono};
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
  // Devices fall under gravity, squash on the hit and ring down; the shadow tightens as they near the floor.
  for (const {group, shadow, ports, socket, def, height} of state.devices.values()) {
    const y = lwDrop(t, def.at, LW_FALL, height), hit = def.at + LW_FALL, k = lwSettle(t, hit);
    const falling = t >= def.at && t < hit ? (t - def.at) / LW_FALL : 0;
    group.position.y = y;
    group.visible = t >= def.at;
    group.scale.set(1 + 0.07 * k - 0.03 * falling, 1 - 0.14 * k + 0.06 * falling, 1 + 0.07 * k - 0.03 * falling);
    shadow.visible = group.visible;
    shadow.material.opacity = group.visible ? 0.35 + 0.65 * (1 - y / height) : 0;
    shadow.scale.setScalar(1 + 0.6 * (y / height));
    if (socket) {
      const s = def.socket, drop = lwDrop(t, s.at, 0.45, 2.4);
      socket.mod.position.y = socket.rest + drop - 0.03 * lwSettle(t, socket.hit);
      socket.mod.visible = t >= s.at;
      const seated = lwSpan(t, socket.hit, 0.3);
      const pulse = seated * (0.85 + 0.15 * Math.sin(t * 5.1)) + 1.5 * Math.max(0, 1 - (t - socket.hit) / 0.4) * (t >= socket.hit ? 1 : 0);
      socket.rim.material.emissiveIntensity = 2.2 * pulse;
      socket.light.intensity = 6 * pulse;
    }
    for (const p of ports) p.material.emissiveIntensity = 0;
  }
  for (const j of state.junctions) {
    const d = j.def, hit = d.at + LW_FALL, k = lwSettle(t, hit);
    j.group.visible = t >= d.at;
    j.shadow.visible = j.group.visible;
    j.group.position.y = lwDrop(t, d.at, LW_FALL, 2.4);
    j.shadow.material.opacity = 0.35 + 0.65 * (1 - j.group.position.y / 2.4);
    j.group.scale.set(1 + 0.08 * k, 1 - 0.16 * k, 1 + 0.08 * k);
    j.strip.material.emissiveIntensity = 0;
  }
  const v = new THREE.Vector3();
  for (const c of state.cables) {
    const d = c.def, u = lwOut(lwSpan(t, d.at, d.dur)), out = d.out === undefined ? 0 : lwInOut(lwSpan(t, d.out, d.dur * 0.7));
    // Unplugging pulls the plug back out the way it came.
    const p = Math.max(0, u - out);
    const shown = Math.floor(p * c.segs);
    c.tube.visible = shown > 0;
    c.tube.geometry.setDrawRange(0, shown * c.radial * 6);
    if (d.glow) c.tube.material.emissiveIntensity = 0.7 + 0.25 * Math.sin(t * 4 + d.at * 2);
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
    // Beads of light run the drawn part of the cable: toward its end when the flow is in, back out when it is out.
    const n = c.beads.length;
    for (let i = 0; i < n; i++) {
      const b = c.beads[i], f = ((((t - d.at) * 1.9) / c.curve.getLength() + i / n) % 1 + 1) % 1;
      const s = d.flow === 'out' ? 1 - f : f;
      b.visible = p > 0.05 && s <= p && t >= d.at;
      if (!b.visible) continue;
      b.position.copy(c.curve.getPointAt(Math.min(1, s)));
      b.material.opacity = Math.min(1, Math.min(s, p - s) * 8 + 0.15);
    }
    // A flash where the plug lands.
    const since = t - (d.at + d.dur);
    c.flash.visible = since >= 0 && since < 0.3 && out === 0;
    if (c.flash.visible) { const e = 1 - since / 0.3; c.flash.material.opacity = e; c.flash.scale.setScalar((d.radius ?? 0.045) * 16 * (0.6 + 0.6 * (1 - e))); }
    if (p >= 0.999) {
      const lit = (d.glow ? 2.4 : 1.2) * lwSpan(t, d.at + d.dur * 0.85, 0.3) + 2 * Math.max(0, 1 - Math.max(0, since) / 0.35) * (since >= 0 ? 1 : 0);
      if (c.device && d.port >= 0) { const port = c.device.ports[d.port]; port.material.emissiveIntensity = Math.max(port.material.emissiveIntensity, lit); }
      if (c.junction) c.junction.strip.material.emissiveIntensity = Math.max(c.junction.strip.material.emissiveIntensity, 1.8 + 0.4 * Math.sin(t * 5) );
    }
  }
  // Status lights: a rack unit's lights flicker with traffic once its port is lit; a mini's light comes on.
  for (const {ports, leds, def} of state.devices.values()) {
    leds.forEach((row, u) => {
      const live = def.form === 'rack' ? (ports[u]?.material.emissiveIntensity ?? 0) > 0.5 : ports.some(p => p.material.emissiveIntensity > 0.5);
      row.forEach((led, j) => {
        const blink = Math.sin(t * (7 + j * 3.1 + u * 1.7) + u * 2 + j) > (live ? -0.2 : 0.85) ? 1 : 0;
        led.material.emissiveIntensity = live ? 0.6 + 2 * blink : 0.15 + 0.4 * blink;
      });
    });
  }
  // Sparks: each burst flies out from its point under gravity and fades.
  const pos = state.sparkGeo.attributes.position.array, col = state.sparkGeo.attributes.color.array;
  let w = 0;
  state.sparks.forEach((s, e) => {
    for (let i = 0; i < s.n; i++, w++) {
      const age = t - s.t, life = 0.35 + 0.4 * lwHash(e, i);
      if (age < 0 || age > life) { pos[w * 3 + 1] = -50; col[w * 3] = col[w * 3 + 1] = col[w * 3 + 2] = 0; continue; }
      const speed = 1.2 + 2.6 * lwHash(e + 0.3, i);
      const vx = s.dir[0] * speed + (lwHash(e + 0.7, i) - 0.5) * 2.6, vy = s.dir[1] * speed + 0.6 + lwHash(e + 1.1, i) * 2.2, vz = s.dir[2] * speed + (lwHash(e + 1.9, i) - 0.5) * 2.6;
      pos[w * 3] = s.o[0] + vx * age; pos[w * 3 + 1] = Math.max(0.01, s.o[1] + vy * age - 4.9 * age * age); pos[w * 3 + 2] = s.o[2] + vz * age;
      const b = Math.pow(1 - age / life, 1.5);
      col[w * 3] = s.rgb[0] * b; col[w * 3 + 1] = s.rgb[1] * b; col[w * 3 + 2] = s.rgb[2] * b;
    }
  });
  state.sparkGeo.attributes.position.needsUpdate = true;
  state.sparkGeo.attributes.color.needsUpdate = true;
  // Impact waves, and the camera's jolt from every hit.
  let shake = 0;
  for (const {im, rings, flash} of state.waves) {
    const age = t - im.t;
    rings.forEach((ring, j) => {
      const u = (age - j * 0.14) / 1.1;
      ring.visible = u > 0 && u < 1;
      if (!ring.visible) return;
      ring.scale.setScalar(im.size * (0.6 + 4.6 * lwOut(u)));
      ring.material.opacity = im.strength * (j ? 0.45 : 0.95) * (1 - u) * (1 - u);
    });
    flash.visible = age >= 0 && age < 0.4;
    if (flash.visible) { flash.scale.setScalar(im.size * 2.4); flash.material.opacity = 0.55 * im.strength * Math.pow(1 - age / 0.4, 2); }
    if (age >= 0 && age < 0.8) shake += im.strength * 0.045 * Math.exp(-9 * age) * Math.sin(38 * age);
  }
  const cam = state.camera;
  // Cards fall into place too (a short drop with a damped settle), and shrink away when they leave.
  for (const c of state.cards) {
    const d = c.def, gone = d.out === undefined ? 0 : lwInOut(lwSpan(t, d.out, 0.3));
    const vis = lwSpan(t, d.at, 0.15) * (1 - gone);
    c.group.visible = vis > 0.002;
    if (!c.group.visible) continue;
    const key = lwDrawCard(c.ctx, d, t, state.font, state.mono);
    if (key !== c.key) { c.key = key; c.tex.needsUpdate = true; }
    c.mesh.material.opacity = vis;
    c.group.position.set(d.x, d.y + lwDrop(t, d.at, 0.42, 1.3) - 0.1 * lwSettle(t, d.at + 0.42) + Math.sin(t * 0.9 + d.x) * 0.02 + gone * 0.3, d.z);
    c.group.scale.setScalar(1 - 0.3 * gone);
  }
  const view = lwCameraAt(THREE, state, plan, t);
  cam.position.copy(view.pos);
  cam.position.y += shake;
  cam.fov = view.fov; cam.updateProjectionMatrix();
  cam.lookAt(v.copy(view.look).setY(view.look.y + shake * 0.5));
  state.dome.position.copy(cam.position);
  // Cards turn to face the camera across the floor (a cut-out standing in the world): they keep their
  // perspective, never show their back, and lean by ry at most a little.
  for (const c of state.cards) {
    if (!c.group.visible) continue;
    const yaw = Math.atan2(cam.position.x - c.group.position.x, cam.position.z - c.group.position.z);
    c.group.rotation.set(0, yaw + (c.def.ry ?? 0) * 0.35, 0);
  }
  state.renderer.render(state.scene, cam);
}

const RUNTIME_FUNCTIONS = [lwOut, lwBack, lwInOut, lwSpan, lwHash, lwRgba, lwDrop, lwSettle, lwRoundedBox, lwEnvironment, lwCanvas, lwRound, lwRadialTexture, lwTextTexture, lwGloss, lwTitleBar, lwGlowBar, lwDrawCard, lwCameraAt, lwPortAt, lwDeviceBody, lwBuild, paintWorld];

/** The painter as one inline script for HyperFrames: window.lcPaintWorld(THREE, canvas, plan, t). */
export const WORLD_RUNTIME = `window.lcPaintWorld = window.lcPaintWorld || (function () {\nconst LW_FALL = ${LW_FALL};\n${RUNTIME_FUNCTIONS.map(String).join('\n')}\nreturn paintWorld;\n})();`;

/** Modules drawn by this painter: they need WebGL (kit/remotion/webgl.ts lists the same). */
export const WORLD_MODULES = Object.freeze(['hardware-world']);

/** How long a dropped thing falls before it hits the floor (resolve times events by it). */
export const WORLD_FALL = LW_FALL;

export {paintWorld, lwCameraAt as worldCameraAt, lwPortAt as worldPortAt, lwSpan as worldSpan};
