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
// sprites instead of a bloom pass, and impact waves as floor decals. A plan
// with `finish` (finish: "cinematic") is drawn through lwFinish instead: true
// motion blur by averaging sub-frames, a restrained bloom and one grade.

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
  if (dv.form === 'laptop') return leds;
  g.add(new THREE.Mesh(lwRoundedBox(THREE, dv.w, dv.h, dv.d, dv.h * 0.16), new THREE.MeshPhysicalMaterial({color: dv.body, roughness: 0.32, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.25})));
  return leds;
}

/** Thousands commas, the same in every runtime. */
function lwNumber(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

/** A laptop: a thin base with keys and an optional sticker, and a lid that swings open on a live screen. */
function lwLaptop(THREE, g, dv, font, mono) {
  const metal = new THREE.MeshPhysicalMaterial({color: dv.body, metalness: 0.7, roughness: 0.34, clearcoat: 0.3});
  const base = new THREE.Mesh(lwRoundedBox(THREE, dv.w, dv.h, dv.d, 0.05), metal);
  g.add(base);
  const c = lwCanvas(1024, 720), ctx = c.getContext('2d');
  ctx.fillStyle = '#07090d'; lwRound(ctx, 40, 24, 944, 400, 26); ctx.fill();
  for (let r = 0; r < 5; r++) for (let k = 0; k < 14; k++) {
    if (r === 4 && k > 3 && k < 10) { if (k === 4) { ctx.fillStyle = '#1c222b'; lwRound(ctx, 54 + 4 * 66, 36 + 4 * 76, 388, 64, 9); ctx.fill(); } continue; }
    ctx.fillStyle = '#1c222b'; lwRound(ctx, 54 + k * 66, 36 + r * 76, 58, 64, 9); ctx.fill();
    ctx.fillStyle = lwRgba(dv.screen.glow, 0.75); ctx.fillRect(76 + k * 66, 64 + r * 76, 14, 5);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 4; lwRound(ctx, 352, 452, 320, 220, 18); ctx.stroke();
  const keys = new THREE.CanvasTexture(c); keys.colorSpace = THREE.SRGBColorSpace; keys.anisotropy = 8;
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(dv.w * 0.94, dv.d * 0.94), new THREE.MeshStandardMaterial({map: keys, transparent: true, roughness: 0.5, emissiveMap: keys, emissive: 0xffffff, emissiveIntensity: 0.35}));
  deck.rotation.x = -Math.PI / 2; deck.position.y = dv.h + 0.004;
  g.add(deck);
  let sticker = null;
  if (dv.sticker) {
    const sc = lwCanvas(512, 512), sx = sc.getContext('2d'), [head, tail] = dv.sticker;
    const grad = sx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, '#1b222d'); grad.addColorStop(1, '#0a0d13');
    sx.fillStyle = grad; lwRound(sx, 8, 8, 496, 496, 64); sx.fill();
    sx.strokeStyle = dv.screen.glow; sx.lineWidth = 14; lwRound(sx, 15, 15, 482, 482, 58); sx.stroke();
    sx.textAlign = 'center'; sx.textBaseline = 'middle';
    sx.fillStyle = dv.screen.glow; sx.font = `800 ${tail ? 210 : 150}px ${font}`; sx.fillText(head, 256, tail ? 200 : 262, 430);
    if (tail) { sx.fillStyle = '#ffffff'; sx.font = `700 104px ${mono}`; sx.fillText(tail, 256, 378, 420); }
    const tex = new THREE.CanvasTexture(sc); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
    sticker = new THREE.Mesh(new THREE.PlaneGeometry(dv.door.w, dv.door.w), new THREE.MeshBasicMaterial({map: tex, transparent: true}));
    sticker.rotation.x = -Math.PI / 2;
    sticker.position.set(dv.door.x - dv.x, dv.door.y + 0.012, dv.door.z - dv.z);
    g.add(sticker);
  }
  const hinge = new THREE.Group();
  hinge.position.set(0, dv.h, -dv.d / 2 + 0.05);
  const back = new THREE.Mesh(lwRoundedBox(THREE, dv.w, 0.06, dv.lid, 0.028), metal);
  back.position.z = dv.lid / 2;
  const sc = lwCanvas(1024, 640), tex = new THREE.CanvasTexture(sc);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(dv.w * 0.95, dv.lid * 0.92), new THREE.MeshBasicMaterial({map: tex}));
  face.rotation.x = Math.PI / 2; face.position.set(0, -0.004, dv.lid / 2);
  hinge.add(back, face);
  g.add(hinge);
  return {hinge, face, sticker, ctx: sc.getContext('2d'), tex, key: null};
}

/** The laptop's screen at t: its value counting up over a progress bar, or (with a road) a glowing way in. */
function lwDrawScreen(ctx, dv, t, font, mono) {
  const s = dv.screen, u = s.to === undefined ? 0 : lwSpan(t, s.at, s.dur), text = s.to === undefined ? (s.text || '') : lwNumber((s.to) * u);
  const road = s.road === undefined ? 0 : lwOut(lwSpan(t, s.road, 0.5)), on = lwSpan(t, dv.at + 0.35, 0.3), key = `${text}|${Math.round(road * 12)}|${Math.round(on * 10)}`;
  if (dv.key === key) return key;
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#04060a'; ctx.fillRect(0, 0, 1024, 640);
  ctx.globalAlpha = on;
  const g = ctx.createRadialGradient(512, 640, 30, 512, 640, 900);
  g.addColorStop(0, lwRgba(s.glow, 0.5 + 0.5 * road)); g.addColorStop(0.55 + 0.2 * road, lwRgba(s.glow, 0.12 + 0.2 * road)); g.addColorStop(1, lwRgba(s.glow, 0.03));
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 640);
  if (road < 1) {
    ctx.globalAlpha = on * (1 - road);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff'; ctx.font = `800 ${text.length > 5 ? 250 : 280}px ${font}`; ctx.fillText(text, 512, 290, 920);
    if (s.label) { ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = `600 50px ${mono}`; ctx.fillText(s.label, 512, 90, 900); }
    if (s.to !== undefined) {
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; lwRound(ctx, 90, 490, 844, 46, 23); ctx.fill();
      ctx.fillStyle = s.glow; lwRound(ctx, 90, 490, Math.max(46, 844 * u * (s.fill ?? 1)), 46, 23); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  return key;
}

/** A road's height s units along it: it can start on top of something (rise) and run down to the floor. */
function lwRoadY(rd, s) { return 0.05 + rd.rise * (1 - lwInOut(lwSpan(s, rd.hold, 5))); }

/** How far traffic has driven by t, from speed changes [{t, v}]; each change takes 0.7 s. */
function lwDriven(speed, t) {
  let d = 0, last = 0;
  for (const k of speed) {
    const x = t - k.t, r = k === speed[0] ? 0 : 0.7;
    if (x <= 0) break;
    d += (k.v - last) * (x < r ? (x * x) / (2 * r) : x - r / 2);
    last = k.v;
  }
  return d;
}

/** A flat strip following the road, from x0 to x1 across it; v runs along it. */
function lwStrip(THREE, rd, x0, x1, lift, repeat) {
  const n = 120, pos = new Float32Array((n + 1) * 6), uv = new Float32Array((n + 1) * 4), index = [];
  for (let i = 0; i <= n; i++) {
    const s = Math.pow(i / n, 1.5) * rd.length, y = lwRoadY(rd, s) + lift;
    pos.set([x0, y, -s, x1, y, -s], i * 6); uv.set([0, (s / rd.length) * repeat, 1, (s / rd.length) * repeat], i * 4);
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

/**
 * Roads: lanes that switch on one by one and carry traffic. A road belongs to
 * the city, or pours out of a laptop's screen toward the viewer. Returns an
 * update(t, dark) that places every car.
 */
function lwRoads(THREE, parent, roads) {
  const glow = (w, h, draw) => { const c = lwCanvas(w, h); draw(c.getContext('2d')); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; return tex; };
  const lane = glow(64, 4, x => { const g = x.createLinearGradient(0, 0, 64, 0); g.addColorStop(0, '#000'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 64, 4); });
  // A light streak: thin and hot at the car, fading to nothing behind it.
  const streak = glow(32, 256, x => { const d = x.createImageData(32, 256); for (let j = 0; j < 256; j++) for (let i = 0; i < 32; i++) { const a = Math.pow(j / 255, 2.2) * Math.exp(-Math.pow((i - 15.5) / 6, 2)) * 255, k = (j * 32 + i) * 4; d.data[k] = d.data[k + 1] = d.data[k + 2] = a; d.data[k + 3] = 255; } x.putImageData(d, 0, 0); });
  const beam = glow(64, 128, x => { const d = x.createImageData(64, 128); for (let j = 0; j < 128; j++) for (let i = 0; i < 64; i++) { const v = j / 127, a = Math.pow(v, 1.6) * Math.min(1, (1 - v) * 12) * Math.exp(-Math.pow((i - 31.5) / (9 + 20 * (1 - v)), 2)) * 255, k = (j * 64 + i) * 4; d.data[k] = d.data[k + 1] = d.data[k + 2] = a; d.data[k + 3] = 255; } x.putImageData(d, 0, 0); });
  const dash = glow(4, 64, x => { x.clearRect(0, 0, 4, 64); x.fillStyle = '#fff'; x.fillRect(0, 0, 4, 22); });
  dash.wrapT = THREE.RepeatWrapping;
  const add = (o) => new THREE.MeshBasicMaterial({transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, ...o});
  const D = new THREE.Object3D(), white = new THREE.Color(0xffffff), W = 0.8;
  const built = roads.map((rd) => {
    const g = new THREE.Group(), tone = new THREE.Color(rd.color), half = rd.lanes * W / 2;
    g.position.fromArray(rd.pos); g.rotation.y = rd.turn ? Math.PI : 0; g.scale.setScalar(rd.scale); parent.add(g);
    const deck = new THREE.Mesh(lwStrip(THREE, rd, -half - 0.3, half + 0.3, 0, 1), new THREE.MeshStandardMaterial({color: 0x0a0d12, roughness: 0.42, metalness: 0.35, side: THREE.DoubleSide}));
    const edges = [-1, 1].map(s => new THREE.Mesh(lwStrip(THREE, rd, s * (half + 0.16) - 0.045, s * (half + 0.16) + 0.045, 0.02, 1), new THREE.MeshBasicMaterial({color: tone.clone().multiplyScalar(1.5), side: THREE.DoubleSide})));
    const lanes = [], lines = [];
    for (let k = 0; k < rd.lanes; k++) {
      const x = (k + 0.5) * W - half;
      lanes.push(new THREE.Mesh(lwStrip(THREE, rd, x - W * 0.5, x + W * 0.5, 0.01, 1), add({map: lane, color: tone})));
      if (k) lines.push(new THREE.Mesh(lwStrip(THREE, rd, x - W / 2 - 0.022, x - W / 2 + 0.022, 0.015, rd.length / 3), new THREE.MeshBasicMaterial({map: dash, color: 0x9aa4b2, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide})));
    }
    g.add(deck, ...edges, ...lanes, ...lines);
    const per = Math.round(rd.length / 5.2), n = per * rd.lanes, inst = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; g.add(m); return m; };
    const flat = (w, l, shift) => { const p = new THREE.PlaneGeometry(w, l); p.rotateX(-Math.PI / 2); p.translate(0, 0, shift); return p; };
    const cars = {
      body: inst(lwRoundedBox(THREE, 0.42, 0.15, 0.98, 0.06), new THREE.MeshPhysicalMaterial({color: tone.clone().lerp(white, 0.25).multiplyScalar(0.55), metalness: 0.5, roughness: 0.28, clearcoat: 0.8})),
      cabin: inst(lwRoundedBox(THREE, 0.34, 0.13, 0.5, 0.06), new THREE.MeshStandardMaterial({color: 0x05070a, metalness: 0.8, roughness: 0.12})),
      tail: inst(new THREE.BoxGeometry(0.36, 0.022, 0.02), new THREE.MeshBasicMaterial({color: tone.clone().multiplyScalar(2.2)})),
      head: inst(new THREE.BoxGeometry(0.34, 0.03, 0.02), new THREE.MeshBasicMaterial({color: tone.clone().lerp(white, 0.7).multiplyScalar(2.6)})),
      beam: inst(flat(0.7, 3, -1.5), add({map: beam, color: tone.clone().lerp(white, 0.45), opacity: 0.42})),
      streak: inst(flat(0.3, 1, 0.5), add({map: streak, color: tone.clone().multiplyScalar(1.1), opacity: 0.8}))
    };
    // The plane's v runs toward −z: the streak is hottest at the car, the beam at the bumper.
    // Gates: frames of light over the road that spring up one after another, so speed has something to rush past.
    const gates = rd.gates === undefined ? [] : Array.from({length: Math.floor(rd.length / 8)}, (_, i) => {
      const f = new THREE.Group(), mat = new THREE.MeshBasicMaterial({color: tone.clone().multiplyScalar(i % 4 ? 0.7 : 1.7)}), H = 4.6;
      for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, H, 0.1), mat); p.position.set(s * (half + 0.5), H / 2, 0); f.add(p); }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 1.1, 0.1, 0.1), mat); bar.position.y = H; f.add(bar);
      f.position.z = -(i + 1) * 8; g.add(f);
      return f;
    });
    return {rd, g, edges, lanes, lines, cars, gates, per, n};
  });
  return (t, dark) => {
    for (const {rd, g, edges, lanes, lines, cars, gates, per, n} of built) {
      const laid = lwOut(lwSpan(t, rd.at, 0.9)), seg = v => Math.floor(120 * v) * 6, left = rd.out === undefined ? 0 : lwSpan(t, rd.out + 0.6, 2), lit = dark * (1 - 0.6 * left);
      g.visible = laid > 0;
      if (!g.visible) continue;
      for (const e of edges) { e.geometry.setDrawRange(0, seg(laid)); e.material.color.set(rd.color).multiplyScalar(1.5 * lit); }
      for (const l of lines) { l.geometry.setDrawRange(0, seg(laid)); l.material.opacity = 0.55 * lit; }
      lanes.forEach((m, k) => {
        const since = t - rd.lanesAt - k * rd.step, u = lwSpan(since, 0, 0.45);
        m.visible = since > 0;
        m.geometry.setDrawRange(0, seg(lwOut(u)));
        m.material.opacity = (0.13 + 0.75 * Math.exp(-3.2 * Math.max(0, since))) * lit;
      });
      gates.forEach((f, i) => { const u = lwBack(lwSpan(t, rd.gates + i * 0.04, 0.3)) * (rd.gatesOut === undefined ? 1 : 1 - lwInOut(lwSpan(t, rd.gatesOut, 0.3))); f.visible = u > 0.01 && dark > 0.05; f.scale.y = Math.max(0.001, u); });
      const L = rd.length, now = lwDriven(rd.speed, t), began = lwDriven(rd.speed, rd.cars), ended = rd.out === undefined ? null : lwDriven(rd.speed, rd.out);
      const speed = (lwDriven(rd.speed, t + 0.02) - lwDriven(rd.speed, t - 0.02)) / 0.04, trail = Math.min(9, 0.6 + speed * 0.14);
      for (let i = 0; i < n; i++) {
        const k = i % rd.lanes, j = Math.floor(i / rd.lanes), v = 0.86 + 0.28 * lwHash(k, rd.lanes + 3), start = ((j + 0.75 * lwHash(i, 5)) / per) * L;
        const q = start + (now - began) * v, s = ((q % L) + L) % L;
        // Traffic pours in from the near end once it starts, and after out nobody new turns up.
        const shown = t >= rd.cars && (rd.full || q >= L) && (ended === null || Math.floor(q / L) <= Math.floor((start + (ended - began) * v) / L)) && s < L * 0.995;
        const y = lwRoadY(rd, s), slope = Math.atan2(lwRoadY(rd, s + 0.4) - y, 0.4), x = (k + 0.5 - rd.lanes / 2) * W;
        const near = Math.min(1, s / 1.2);
        for (const name in cars) {
          D.scale.setScalar(shown ? Math.max(0.001, near) : 0);
          D.position.set(x, y + (name === 'body' ? 0.05 : name === 'cabin' ? 0.17 : name === 'tail' || name === 'head' ? 0.14 : 0.035), -s);
          D.rotation.set(slope, 0, 0);
          if (name === 'tail') D.position.z += 0.5; else if (name === 'head' || name === 'beam') D.position.z -= 0.5; else if (name === 'cabin') D.position.z += 0.06;
          else if (name === 'streak') { D.position.z += 0.45; D.position.y += 0.08; D.scale.z *= Math.min(trail, s + 0.1); }
          D.updateMatrix(); cars[name].setMatrixAt(i, D.matrix);
        }
      }
      for (const name in cars) cars[name].instanceMatrix.needsUpdate = true;
    }
  };
}

/**
 * The city inside a device: a night town built from circuits. Chips and
 * capacitors for buildings, traces for streets, the story's roads running
 * through it, depots (shelves that fill) beside them and a town at the far end.
 */
function lwCity(THREE, scene, plan) {
  const city = plan.city, g = new THREE.Group();
  g.position.fromArray(city.origin); scene.add(g);
  const tex = (w, h, draw, rep) => { const c = lwCanvas(w, h); draw(c.getContext('2d'), w, h); const m = new THREE.CanvasTexture(c); m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 8; if (rep) { m.wrapS = m.wrapT = THREE.RepeatWrapping; m.repeat.set(rep, rep); } return m; };
  const cool = plan.glow, warm = city.warm;
  // The ground: the world's grid, with circuit traces etched into it.
  const ground = tex(1024, 1024, (x, w) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, w, w);
    x.strokeStyle = lwRgba(cool, 0.1); x.lineWidth = 2;
    for (let i = 0; i <= 16; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, w); x.moveTo(0, i * 64); x.lineTo(w, i * 64); x.stroke(); }
    for (let i = 0; i < 46; i++) {
      const col = lwHash(i, 2) < 0.75 ? cool : warm, gx = Math.round(lwHash(i, 3) * 64) * 16, gy = Math.round(lwHash(i, 4) * 64) * 16, a = (2 + Math.round(lwHash(i, 5) * 14)) * 16, b = (1 + Math.round(lwHash(i, 6) * 5)) * 16, s = lwHash(i, 7) < 0.5 ? 1 : -1;
      x.strokeStyle = lwRgba(col, 0.35 + 0.4 * lwHash(i, 8)); x.fillStyle = x.strokeStyle; x.lineWidth = 4;
      x.beginPath(); x.moveTo(gx, gy); x.lineTo(gx, gy + a); x.lineTo(gx + s * b, gy + a + b); x.lineTo(gx + s * b, gy + 2 * a + b); x.stroke();
      for (const [px, py] of [[gx, gy], [gx + s * b, gy + 2 * a + b]]) { x.beginPath(); x.arc(px, py, 9, 0, 7); x.fill(); }
    }
  }, 12);
  const groundMat = new THREE.MeshStandardMaterial({color: 0x05080c, roughness: 0.55, metalness: 0.4, emissiveMap: ground, emissive: 0xffffff, emissiveIntensity: 0.9});
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), groundMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, -0.02, -70); g.add(floor);

  // Buildings. The lit face of each is a second, additive box in its own colour, so a block can go dark by itself.
  const side = tex(128, 128, (x) => { x.fillStyle = '#000'; x.fillRect(0, 0, 128, 128); for (let r = 0; r < 9; r++) for (let k = 0; k < 12; k++) { x.fillStyle = `rgba(255,255,255,${lwHash(r, k + 20) < 0.5 ? 0.04 : 0.3 + 0.7 * lwHash(k, r)})`; x.fillRect(6 + k * 10, 8 + r * 13, 6, 4); } });
  const roof = tex(128, 128, (x) => { x.fillStyle = '#000'; x.fillRect(0, 0, 128, 128); x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 3; x.strokeRect(5, 5, 118, 118); x.lineWidth = 2; x.strokeStyle = 'rgba(255,255,255,0.4)'; x.strokeRect(40, 40, 48, 48); for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(44 + i * 8, 40); x.lineTo(44 + i * 8, 14); x.moveTo(44 + i * 8, 88); x.lineTo(44 + i * 8, 114); x.moveTo(40, 44 + i * 8); x.lineTo(14, 44 + i * 8); x.moveTo(88, 44 + i * 8); x.lineTo(114, 44 + i * 8); x.stroke(); } });
  const blocks = [];
  const clear = (x, z, w, d) => !city.keep.some(k => Math.abs(x - k[0]) < (w + k[2]) / 2 && Math.abs(z - k[1]) < (d + k[3]) / 2);
  for (let i = 0; blocks.length < 420 && i < 1400; i++) {
    const w = 1.2 + 2.4 * lwHash(i, 12), d = 1.2 + 3 * lwHash(i, 13), x = (lwHash(i, 14) - 0.5) * 74, z = 14 - lwHash(i, 16) * 150;
    if (!clear(x, z, w + 0.5, d + 0.5) || blocks.some(b => Math.abs(b.x - x) < (b.w + w) / 2 + 0.25 && Math.abs(b.z - z) < (b.d + d) / 2 + 0.25)) continue;
    const far = Math.max(0, Math.min(1, (Math.abs(x) - 7) / 20));
    blocks.push({x, z, w, d, h: 0.35 + Math.pow(lwHash(i, 15), 2.2) * (2 + 9 * far), warm: lwHash(i, 17) < 0.14, k: 0.35 + 0.65 * lwHash(i, 18), off: lwHash(i, 19)});
  }
  // The town at the end of the road: tall, warm and close together.
  const town = [];
  if (city.town) for (let i = 0; i < 110; i++) { const x = (lwHash(i, 32) + lwHash(i, 33) - 1) * 46, h = 3 + 17 * Math.pow(lwHash(i, 34), 1.5) * Math.exp(-Math.pow(x / 20, 2)); town.push({x, z: -city.length - 4 - 16 * lwHash(i, 35), w: 1.4 + 1.8 * lwHash(i, 36), d: 2, h, warm: lwHash(i, 37) < 0.85, k: 0.9, off: 0.97, town: true}); }
  const all = [...blocks, ...town], D = new THREE.Object3D(), K = new THREE.Color();
  const solid = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({color: 0x10161f, metalness: 0.55, roughness: 0.36}), all.length);
  const wall = new THREE.MeshBasicMaterial({map: side, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false}), top = new THREE.MeshBasicMaterial({map: roof, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false});
  const shell = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), [wall, wall, top, top, wall, wall], all.length);
  all.forEach((b, i) => {
    D.position.set(b.x, b.h / 2, b.z); D.scale.set(b.w, b.h, b.d); D.updateMatrix(); solid.setMatrixAt(i, D.matrix);
    D.scale.set(b.w + 0.02, b.h + 0.02, b.d + 0.02); D.updateMatrix(); shell.setMatrixAt(i, D.matrix); shell.setColorAt(i, K.set(0xffffff));
  });
  solid.frustumCulled = shell.frustumCulled = false;
  g.add(solid, shell);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(110, 40), new THREE.MeshBasicMaterial({map: lwRadialTexture(THREE, [[0, lwRgba(warm, 0.55)], [0.5, lwRgba(warm, 0.14)], [1, lwRgba(warm, 0)]]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false}));
  halo.position.set(0, 4, -city.length - 24); halo.visible = Boolean(city.town); g.add(halo);

  const roads = lwRoads(THREE, g, plan.roads.filter(r => !r.turn));

  // Depots: a frame of shelves and the crates that fill them.
  const depots = city.depots.map((dp) => {
    const dg = new THREE.Group(); dg.position.set(dp.x, 0, dp.z); g.add(dg);
    const metal = new THREE.MeshStandardMaterial({color: 0x39424f, metalness: 0.7, roughness: 0.35}), H = dp.shelves * dp.pitch;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, H + 0.1, 0.07), metal); p.position.set(sx * dp.w / 2, H / 2, sz * 0.5); dg.add(p); }
    for (let i = 0; i <= dp.shelves; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(dp.w + 0.1, 0.05, 1.1), metal); p.position.y = i * dp.pitch; dg.add(p); }
    const n = dp.shelves * 3, crates = new THREE.InstancedMesh(lwRoundedBox(THREE, dp.w / 3 - 0.08, dp.pitch - 0.14, 0.8, 0.04), new THREE.MeshStandardMaterial({color: 0xffffff, metalness: 0.2, roughness: 0.35}), n);
    const faces = new THREE.InstancedMesh(new THREE.PlaneGeometry(dp.w / 3 - 0.16, dp.pitch - 0.24), new THREE.MeshBasicMaterial({color: 0xffffff}), n);
    for (let i = 0; i < n; i++) { crates.setColorAt(i, K.set(dp.color).multiplyScalar(0.35)); faces.setColorAt(i, K.set(dp.color)); }
    crates.frustumCulled = faces.frustumCulled = false;
    dg.add(crates, faces);
    return {dp, dg, crates, faces, n};
  });
  return {g, update: (t) => {
    const dk = city.dark, dim = dk ? 1 - lwSpan(t, dk.t, dk.dur) : 1;
    all.forEach((b, i) => {
      const gone = dk ? lwSpan(t, dk.t + dk.dur * b.off * 0.9, 0.12) : 0, up = b.town ? 0.35 + 0.9 * lwOut(lwSpan(t, city.town.t, 0.8)) : 1;
      shell.setColorAt(i, K.set(b.warm ? warm : cool).multiplyScalar(1.5 * b.k * up * (1 - gone)));
    });
    shell.instanceColor.needsUpdate = true;
    groundMat.emissiveIntensity = 0.9 * dim;
    halo.material.opacity = (city.town ? 0.25 + 0.75 * lwOut(lwSpan(t, city.town.t, 0.8)) : 0) * dim;
    roads(t, dim);
    for (const {dp, dg, crates, faces, n} of depots) {
      dg.visible = t >= dp.t;
      const up = lwBack(lwSpan(t, dp.t, 0.45));
      dg.scale.set(1, Math.max(0.001, up), 1);
      for (let i = 0; i < n; i++) {
        const row = Math.floor(i / 3), at = dp.fill + (row + (i % 3) * 0.3) * dp.dur / dp.shelves, u = lwSpan(t, at, 0.22), gone = dp.out === undefined ? 0 : lwSpan(t, dp.out + (dp.shelves - row) * 0.6 / dp.shelves, 0.15), s = u * (1 - gone);
        D.rotation.set(0, 0, 0); D.scale.setScalar(Math.max(0, s));
        D.position.set(((i % 3) - 1) * dp.w / 3, row * dp.pitch + 0.05, (1 - lwOut(u)) * 2.5); D.updateMatrix(); crates.setMatrixAt(i, D.matrix);
        D.position.y += dp.pitch / 2 - 0.05; D.position.z += 0.42; D.updateMatrix(); faces.setMatrixAt(i, D.matrix);
        faces.setColorAt(i, K.set(dp.color).multiplyScalar((0.7 + 1.6 * Math.exp(-5 * Math.max(0, t - at))) * dim));
      }
      crates.instanceMatrix.needsUpdate = faces.instanceMatrix.needsUpdate = faces.instanceColor.needsUpdate = true;
    }
  }};
}

/** A number standing in the world (or pinned to the lens), counting up, optionally lifted by a column of light. */
function lwFigure(THREE, scene, fg, font, mono) {
  const g = new THREE.Group(), c = lwCanvas(1600, 640), tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(fg.size * 2.5, fg.size), new THREE.MeshBasicMaterial({map: tex, transparent: true, depthWrite: false, depthTest: !fg.pin, fog: false}));
  face.renderOrder = fg.pin ? 20 : 5;
  g.add(face); scene.add(g);
  let column = null;
  if (fg.column) {
    const grad = lwCanvas(4, 256), x = grad.getContext('2d'), k = x.createLinearGradient(0, 0, 0, 256);
    k.addColorStop(0, '#ffffff'); k.addColorStop(0.03, '#8a8a8a'); k.addColorStop(0.3, '#4c4c4c'); k.addColorStop(1, '#161616');
    x.fillStyle = k; x.fillRect(0, 0, 4, 256);
    const map = new THREE.CanvasTexture(grad); map.colorSpace = THREE.SRGBColorSpace;
    const w = fg.width, tone = new THREE.Color(fg.color), m = o => new THREE.MeshBasicMaterial({color: tone, map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, ...o});
    column = new THREE.Group(); column.position.fromArray(fg.pos);
    const box = new THREE.BoxGeometry(w, 1, w); box.translate(0, 0.5, 0);
    const core = new THREE.BoxGeometry(w * 0.42, 1, w * 0.42); core.translate(0, 0.5, 0);
    column.add(new THREE.Mesh(box, m({opacity: 0.55})), new THREE.Mesh(core, m({opacity: 0.9})));
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 1.04, 0.05, w * 1.04), new THREE.MeshBasicMaterial({color: tone.clone().multiplyScalar(1.9)}));
    const rings = Array.from({length: Math.floor(fg.column / 0.5)}, (_, i) => { const r = new THREE.Mesh(new THREE.BoxGeometry(w * 1.03, 0.018, w * 1.03), new THREE.MeshBasicMaterial({color: tone, transparent: true, opacity: 0.5})); r.userData.y = (i + 1) * 0.5; scene.add(r); r.position.set(fg.pos[0], fg.pos[1] + r.userData.y, fg.pos[2]); return r; });
    scene.add(column, cap);
    column.userData = {cap, rings};
  }
  return {def: fg, g, face, column, ctx: c.getContext('2d'), tex, key: null, font, mono};
}

function lwDrawFigure(f, t) {
  const fg = f.def, u = lwOut(lwSpan(t, fg.t, fg.dur)), text = fg.to === undefined ? fg.text : (fg.prefix || '') + lwNumber(fg.from + (fg.to - fg.from) * (fg.even ? lwSpan(t, fg.t, fg.dur) : u)) + (fg.suffix || '');
  if (f.key === text) return;
  f.key = text; f.tex.needsUpdate = true;
  const x = f.ctx;
  x.clearRect(0, 0, 1600, 640);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `800 ${fg.label ? 400 : 480}px ${f.font}`;
  const fit = Math.min(1, 1500 / x.measureText(text).width);
  x.font = `800 ${(fg.label ? 400 : 480) * fit}px ${f.font}`;
  x.lineWidth = 26; x.lineJoin = 'round'; x.strokeStyle = 'rgba(3,5,9,0.55)'; x.strokeText(text, 800, fg.label ? 250 : 320);
  x.fillStyle = fg.color; x.fillText(text, 800, fg.label ? 250 : 320);
  if (fg.label) { x.font = `700 92px ${f.font}`; x.fillStyle = 'rgba(255,255,255,0.85)'; x.fillText(fg.label, 800, 545, 1500); }
}

/** A badge (a glass tile with a word on it) or a crown: a small thing that sits on others, hops between them or falls off. */
function lwToken(THREE, scene, tk, font) {
  const g = new THREE.Group();
  if (tk.kind === 'crown') {
    const gold = new THREE.MeshPhysicalMaterial({color: 0xffc23d, metalness: 1, roughness: 0.22, emissive: 0xff9d1a, emissiveIntensity: 0.22, side: THREE.DoubleSide, clearcoat: 0.5});
    const n = 120, pos = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, spike = 1 - Math.abs(((i / n) * 5) % 1 - 0.5) * 2, h = 0.26 + 0.3 * spike, r = 0.42 + 0.1 * spike;
      pos.push(Math.sin(a) * 0.4, 0, Math.cos(a) * 0.4, Math.sin(a) * r, h, Math.cos(a) * r);
      if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    }
    const wall = new THREE.BufferGeometry(); wall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wall.setIndex(idx); wall.computeVertexNormals();
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.045, 12, 60), gold); band.rotation.x = Math.PI / 2; band.position.y = 0.04;
    g.add(new THREE.Mesh(wall, gold), band);
    for (let i = 0; i < 5; i++) { const a = ((i + 0.5) / 5) * Math.PI * 2, s = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), gold); s.position.set(Math.sin(a) * 0.53, 0.59, Math.cos(a) * 0.53); g.add(s); }
    for (const c of g.children) c.position.y -= 0.05;
  } else {
    const body = new THREE.Mesh(lwRoundedBox(THREE, 0.86, 0.14, 0.86, 0.065), new THREE.MeshPhysicalMaterial({color: 0x11161f, metalness: 0.5, roughness: 0.2, clearcoat: 1}));
    body.rotation.x = Math.PI / 2; body.position.set(0, 0.5, -0.075);
    const c = lwCanvas(512, 512), x = c.getContext('2d'), grad = x.createLinearGradient(0, 0, 400, 512);
    grad.addColorStop(0, tk.color); grad.addColorStop(1, lwRgba(tk.color, 0.55));
    x.fillStyle = '#05070b'; lwRound(x, 10, 10, 492, 492, 70); x.fill();
    x.fillStyle = grad; lwRound(x, 10, 10, 492, 492, 70); x.fill();
    x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 7; lwRound(x, 24, 24, 464, 464, 60); x.stroke();
    x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 ${tk.text.length > 2 ? 210 : 310}px ${font}`; x.fillText(tk.text, 256, 276, 430);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.94), new THREE.MeshBasicMaterial({map: tex, transparent: true}));
    face.position.set(0, 0.5, 0.073);
    g.add(body, face);
  }
  // Layer 1 is what stays when a light cue leaves one thing alone in the dark.
  g.traverse(o => o.layers.enable(1));
  scene.add(g);
  return {def: tk, g};
}

/** Where a token is at t: it drops onto its first spot, hops in an arc to the next, or tips off and falls to the floor. */
function lwTokenAt(tk, t) {
  let i = 0;
  while (i < tk.spots.length - 1 && t >= tk.spots[i + 1].t) i++;
  const b = tk.spots[i], since = t - b.t, lift = s => s.grow ? s.grow.h * lwOut(lwSpan(t, s.grow.t, s.grow.dur)) : 0, to = [b.pos[0], b.pos[1] + lift(b), b.pos[2]];
  const sway = 0.06 * Math.sin(t * 1.7 + tk.spots[0].t);
  if (i === 0) return {pos: [to[0], to[1] + lwDrop(since, 0, 0.34, 2.2), to[2]], rot: [0, sway, 0.5 * lwSettle(t, b.t + 0.34) * 0.3], pop: 1 - 0.16 * lwSettle(t, b.t + 0.34)};
  const a = tk.spots[i - 1], from = [a.pos[0], a.pos[1] + lift(a), a.pos[2]];
  if (b.floor) {
    // Peel: it tips forward for a moment, then falls, tumbles, bounces once and lies there.
    const peel = lwInOut(lwSpan(since, 0, 0.22)), h = Math.max(0.2, from[1] - to[1]), fall = Math.sqrt(h / 5.5), s = since - 0.2, hit = s / fall, b2 = Math.max(0, s - fall), hop = 0.32;
    const y = s < 0 ? from[1] : hit < 1 ? from[1] - h * hit * hit : to[1] + (b2 < hop ? 1.1 * b2 * (1 - b2 / hop) * 2 : 0);
    const go = lwOut(lwSpan(s, 0, fall + hop));
    return {pos: [from[0] + (to[0] - from[0]) * go, y, from[2] + (to[2] - from[2]) * go], rot: [0.5 * peel + b.spin * lwSpan(s, 0, fall + hop), sway * (1 - go), 0.35 * Math.sin(Math.PI * go)], pop: 1};
  }
  const u = lwInOut(lwSpan(since, 0, 0.5)), up = Math.sin(Math.PI * u) * (0.9 + 0.25 * Math.abs(to[1] - from[1]));
  return {pos: [0, 1, 2].map(k => from[k] + (to[k] - from[k]) * u + (k === 1 ? up : 0)), rot: [0, sway + Math.PI * 2 * u, 0], pop: 1 - 0.16 * lwSettle(t, b.t + 0.5)};
}

/** A shot's pose at t. It never rests: it creeps in and round, and a ride keeps driving down the road. */
function lwShotAt(k, t) {
  const since = t - k.t, grow = k.grow ? k.grow.h * lwOut(lwSpan(t, k.grow.t, k.grow.dur)) : 0;
  return {look: [k.look[0], k.look[1] + grow, k.look[2] - (k.ride || 0) * since], yaw: k.yaw + 0.014 * since, rise: k.rise, dist: k.dist * Math.exp(-0.014 * Math.max(-2, since)), fov: k.fov, roll: k.roll, inside: k.inside, door: k.door};
}

/**
 * The cinematic camera: every move eases in, travels fast and lands on its
 * shot's own time. A move between the two sides of a door (a device's sticker)
 * is flown in the city's scale, so it passes through the door with no cut.
 * → {pos, look, fov, roll, inside, through?: the door, eye: the city-side camera while outside}
 */
function lwShotCamera(plan, t) {
  const keys = plan.camera;
  let i = 0;
  while (i < keys.length - 1 && t >= keys[i + 1].t - keys[i + 1].travel) i++;
  const b = lwShotAt(keys[i], t);
  let p = b, door = null, open = 0;
  if (i > 0 && t < keys[i].t) {
    const a = lwShotAt(keys[i - 1], t), w = lwSpan(t, keys[i].t - keys[i].travel, keys[i].travel), u = 1 - Math.pow(1 - Math.pow(w, 1.8), 3), mix = (x, y) => x + (y - x) * u;
    if (a.inside !== b.inside) {
      door = keys[i].door;
      open = b.inside ? lwSpan(w, 0, 0.3) : 1 - lwSpan(w, 0.65, 0.3);
      for (const s of [a, b]) if (!s.inside) { s.look = s.look.map((v, k) => door.to[k] + (v - door.pos[k]) * door.scale); s.dist *= door.scale; }
    }
    const dist = Math.exp(mix(Math.log(a.dist), Math.log(b.dist)));
    // Through a door the aim follows the distance, so the camera goes out or in by the middle of it.
    const aim = door ? (dist - a.dist) / (b.dist - a.dist || 1) : u;
    p = {look: a.look.map((v, k) => v + (b.look[k] - v) * aim), yaw: mix(a.yaw, b.yaw), rise: mix(a.rise, b.rise) + (door ? 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.02)) : 0), dist, fov: mix(a.fov, b.fov), roll: mix(a.roll, b.roll), inside: b.inside};
    p.rise = Math.min(1.52, p.rise);
  }
  const d = plan.drift ?? 1, sway = door || keys[i].ride ? 0 : 0.012 * p.dist * d, c = Math.cos(p.rise) * p.dist;
  const pos = [p.look[0] + Math.sin(p.yaw) * c + Math.sin(t * 0.61 + 0.4) * sway, p.look[1] + Math.sin(p.rise) * p.dist + Math.sin(t * 0.47 + 1.3) * sway * 0.6, p.look[2] + Math.cos(p.yaw) * c];
  const view = {pos, look: p.look, fov: p.fov, roll: p.roll, inside: p.inside, near: p.dist};
  if (!door) return view;
  if (pos[1] < door.to[1] + 0.07 * door.scale) return {...view, inside: true};
  const out = v => v.map((x, k) => door.pos[k] + (x - door.to[k]) / door.scale);
  return {...view, pos: out(pos), look: out(p.look), near: p.dist / door.scale, inside: false, through: door, eye: view, open};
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
  const fill = new THREE.HemisphereLight(0x9fb4c8, 0x050607, 0.35);
  key.layers.enable(1); fill.layers.enable(1);
  scene.add(key, fill);

  // Floor, a two-weight grid (fine lines every half unit, brighter ones every four) and a pool of light under the action.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({color: new THREE.Color(plan.floor).multiplyScalar(plan.finish ? 0.3 : 1), roughness: plan.finish ? 0.95 : 0.82, metalness: 0.0}));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshBasicMaterial({map: lwRadialTexture(THREE, [[0, `rgba(255,255,255,${plan.finish ? 0.016 : 0.13})`], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false}));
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
    const leds = lwDeviceBody(THREE, g, dv), laptop = dv.form === 'laptop' ? lwLaptop(THREE, g, dv, font, mono) : null;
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
    const height = dv.form === 'mini' ? 2.2 : dv.form === 'laptop' ? 2.6 : 3.2;
    addImpact(dv.at + LW_FALL, dv.x, 0.005, dv.z, Math.max(dv.w, dv.d), dv.form === 'mini' ? 0.55 : 1, dv.screen?.glow ?? plan.glow);
    devices.set(dv.id, {group: g, shadow, ports, leds, socket, laptop, def: dv, height});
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

  const city = plan.city ? lwCity(THREE, scene, plan) : null;
  const poured = plan.roads?.some(r => r.turn) ? lwRoads(THREE, scene, plan.roads.filter(r => r.turn)) : null;
  const figures = (plan.figures || []).map(f => lwFigure(THREE, scene, f, plan.display, mono));
  const tokens = (plan.tokens || []).map(k => lwToken(THREE, scene, k, plan.display));
  const camera = new THREE.PerspectiveCamera(plan.camera[0].fov, plan.width / plan.height, 0.05, 160);
  const posCurve = !plan.finish && plan.camera.length > 1 ? new THREE.CatmullRomCurve3(plan.camera.map(k => new THREE.Vector3(...k.pos)), false, 'centripetal') : null;
  const lookCurve = !plan.finish && plan.camera.length > 1 ? new THREE.CatmullRomCurve3(plan.camera.map(k => new THREE.Vector3(...k.look)), false, 'centripetal') : null;
  return {renderer, scene, camera, dome, city, poured, figures, tokens, finish: plan.finish ? lwFinish(THREE, renderer, plan) : null, devices, junctions, cables, cards, sparks, sparkGeo, waves, posCurve, lookCurve, font, mono};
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
  if (state.finish) state.finish(state, t);
  else { lwPose(THREE, state, plan, t); state.renderer.render(state.scene, state.camera); }
}

/** Put everything in the world where it is at t, the camera included. */
function lwPose(THREE, state, plan, t) {
  // Devices fall under gravity, squash on the hit and ring down; the shadow tightens as they near the floor.
  for (const {group, shadow, ports, socket, laptop, def, height} of state.devices.values()) {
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
    if (laptop) {
      laptop.hinge.rotation.x = -def.lean * lwBack(lwSpan(t, def.open, 0.5));
      const key = lwDrawScreen(laptop.ctx, {...def, key: laptop.key}, t, plan.display, state.mono);
      if (key !== laptop.key) { laptop.key = key; laptop.tex.needsUpdate = true; }
    }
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
  if (plan.finish) { lwPoseParts(THREE, state, plan, t, shake); return; }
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
}

/** The cinematic half of a pose: its camera, the city, roads, figures and tokens. */
function lwPoseParts(THREE, state, plan, t, shake) {
  const cam = state.camera, view = lwShotCamera(plan, t);
  state.view = view;
  lwAim(state, plan, cam, view, shake);
  if (state.city) { state.city.g.visible = view.inside || Boolean(view.through); if (state.city.g.visible) state.city.update(t); }
  if (state.poured) state.poured(t, 1);
  for (const f of state.figures) {
    const d = f.def, gone = d.out === undefined ? 0 : lwInOut(lwSpan(t, d.out, 0.2)), land = lwOut(lwSpan(t, d.t, 0.3)), h = d.column ? d.column * lwOut(lwSpan(t, d.t, d.dur)) : 0;
    f.g.visible = t >= d.t && gone < 1;
    if (f.column) {
      f.column.visible = f.column.userData.cap.visible = f.g.visible;
      f.column.scale.y = Math.max(0.001, h * (1 - gone));
      f.column.userData.cap.position.set(d.pos[0], d.pos[1] + h * (1 - gone), d.pos[2]);
      for (const r of f.column.userData.rings) r.visible = f.g.visible && r.userData.y < h * (1 - gone);
    }
    if (!f.g.visible) continue;
    f.face.material.opacity = Math.min(1, lwSpan(t, d.t, 0.12)) * (1 - gone);
    f.g.scale.setScalar(1 + 0.7 * (1 - land) - 0.04 * lwSettle(t, d.t + 0.25));
    if (d.pin) {
      const k = 2 * Math.tan(cam.fov * Math.PI / 360);
      f.g.position.set((d.pin[0] - 0.5) * k * cam.aspect, (0.5 - d.pin[1]) * k, -1).applyMatrix4(cam.matrixWorld);
      f.g.scale.multiplyScalar(k * cam.aspect / 2.5 * d.wide / d.size);
      f.g.quaternion.copy(cam.quaternion);
    } else {
      f.g.position.set(d.pos[0], d.pos[1] + h + (d.pos[0] < 300 ? d.size * 0.5 + 0.1 : 0), d.pos[2]);
      f.g.quaternion.copy(cam.quaternion);
    }
  }
  for (const k of state.tokens) {
    const at = lwTokenAt(k.def, t);
    k.g.visible = t >= k.def.spots[0].t && (k.def.out === undefined || t < k.def.out);
    k.g.position.fromArray(at.pos); k.g.rotation.set(...at.rot); k.g.scale.set(k.def.size / Math.sqrt(at.pop), k.def.size * at.pop, k.def.size / Math.sqrt(at.pop));
  }
}

/** Point a camera at a view, and set the air of the side it is on. */
function lwAim(state, plan, cam, view, shake) {
  const o = view.inside && plan.city ? plan.city.origin : [0, 0, 0], fog = state.scene.fog;
  cam.position.set(view.pos[0] + o[0], view.pos[1] + o[1] + shake, view.pos[2] + o[2]);
  cam.fov = view.fov; cam.near = view.inside ? 0.08 : 0.02; cam.far = view.inside ? 420 : 160; cam.updateProjectionMatrix();
  cam.lookAt(view.look[0] + o[0], view.look[1] + o[1] + shake * 0.5, view.look[2] + o[2]);
  cam.rotateZ(view.roll);
  cam.updateMatrixWorld();
  state.dome.position.copy(cam.position);
  const up = Math.max(0, view.pos[1]);
  if (view.inside) { fog.color.set(plan.city.haze); fog.near = 30 + up * 1.2; fog.far = 135 + up * 2.2; } else { fog.color.set(plan.haze); fog.near = 12; fog.far = 40; }
  state.dome.material.color.set(view.inside ? 0x8899aa : 0xffffff);
  state.scene.environmentIntensity = view.inside ? 0.45 : 1;
}

/**
 * The cinematic finish. A frame is the average of several moments inside the
 * shutter (as many as the motion needs), drawn in linear light; then a soft
 * glow from what is brighter than white, the light cues, and the tone map.
 * Through a door the other side is drawn first and shown on it.
 */
function lwFinish(THREE, renderer, plan) {
  const W = plan.width, H = plan.height, target = (w, h, o) => new THREE.WebGLRenderTarget(w, h, {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o});
  const shot = target(W, H, {samples: 4, depthBuffer: true}), sum = target(W, H, {type: THREE.FloatType}), far = plan.city ? target(W, H, {samples: 4, depthBuffer: true}) : null;
  const glow = [4, 10].map(k => [0, 1].map(() => target(Math.round(W / k), Math.round(H / k))));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.Scene();
  quad.frustumCulled = false; flat.add(quad);
  const pass = (uniforms, body, o) => new THREE.ShaderMaterial({uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, {value: v}])), depthTest: false, depthWrite: false, ...o,
    vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `varying vec2 u; uniform sampler2D map;
${body}`});
  const add = pass({map: null, k: 1}, 'uniform float k; void main() { gl_FragColor = vec4(min(texture2D(map, u).rgb, vec3(12.0)) * k, 1.0); }', {blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation});
  const bright = pass({map: null}, 'void main() { vec3 c = texture2D(map, u).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(0.85, 1.9, l) / (1.0 + 0.25 * l), 1.0); }');
  const blur = pass({map: null, dir: new THREE.Vector2()}, 'uniform vec2 dir; void main() { vec3 c = vec3(0.0); float n = 0.0; for (int i = -10; i <= 10; i++) { float w = exp(-float(i * i) / 36.0); c += texture2D(map, u + dir * float(i)).rgb * w; n += w; } gl_FragColor = vec4(c / n, 1.0); }');
  const grade = pass({map: null, a: null, b: null, exposure: plan.exposure ?? 1.05, light: 1, pool: new THREE.Vector3(0.5, 0.5, 0), aspect: H / W, seed: 0}, `uniform sampler2D a, b; uniform float exposure, light, aspect, seed; uniform vec3 pool;
    vec3 aces(vec3 c) { mat3 m = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), n = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
      c = m * c; c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081); return clamp(n * c, 0.0, 1.0); }
    void main() {
      vec3 c = texture2D(map, u).rgb + 0.30 * texture2D(a, u).rgb + 0.22 * texture2D(b, u).rgb;
      float near = pool.z > 0.0 ? 1.0 - smoothstep(pool.z * 0.55, pool.z, length((u - pool.xy) * vec2(1.0, aspect))) : 0.0;
      c = aces(c * exposure / 0.6 * mix(light, 1.0, near));
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      gl_FragColor = vec4(c + (fract(sin(dot(gl_FragCoord.xy + seed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0, 1.0);
    }`);
  const draw = (mat, map, to) => { quad.material = mat; mat.uniforms.map.value = map; renderer.setRenderTarget(to); renderer.render(flat, cam); };
  // The way through: a hole in a device that shows the other side from where the camera would be.
  let hole = null;
  if (far) {
    hole = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({uniforms: {map: {value: far.texture}, size: {value: new THREE.Vector2(W, H)}, rim: {value: new THREE.Color()}}, transparent: true,
      vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 u; uniform sampler2D map; uniform vec2 size; uniform vec3 rim; void main() { vec2 q = abs(u - 0.5) - 0.37; float d = length(max(q, 0.0)) - 0.12; if (d > 0.0) discard; gl_FragColor = vec4(texture2D(map, gl_FragCoord.xy / size).rgb + rim * 2.2 * smoothstep(-0.022, 0.0, d), 1.0); }'}));
    hole.rotation.x = -Math.PI / 2; hole.visible = false;
  }
  const eye = new THREE.PerspectiveCamera(50, W / H, 0.08, 420), v = new THREE.Vector3();
  return (state, t) => {
    const {scene, camera} = state, shutter = 0.6 / 30;
    if (hole && !hole.parent) scene.add(hole);
    // How far the picture moves while the shutter is open decides how many moments it takes.
    const p = lwShotCamera(plan, t), q = lwShotCamera(plan, t + shutter);
    const angle = Math.hypot(...p.pos.map((x, k) => (q.pos[k] - q.look[k]) / q.near - (x - p.look[k]) / p.near)), move = p.inside === q.inside ? Math.hypot(...p.pos.map((x, k) => q.pos[k] - x)) / Math.max(0.05, Math.min(p.near, Math.abs(p.pos[1]) + 0.4)) : 1;
    const cars = (plan.roads || []).filter(r => Boolean(r.turn) !== p.inside && t > r.cars).reduce((m, r) => Math.max(m, (lwDriven(r.speed, t + shutter) - lwDriven(r.speed, t)) * r.scale), 0);
    const n = Math.min(32, 1 + Math.ceil((angle + move) * H / 14 + cars * H / 3 / Math.max(2, Math.abs(p.pos[1]))));
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(sum); renderer.setClearColor(0, 1); renderer.clear();
    // A cue that takes the light to nothing but one token leaves only that token.
    const cue = (plan.light || []).filter(c => t >= c.t).pop(), alone = cue && cue.to === 0 && cue.on !== undefined;
    for (let i = 0; i < n; i++) {
      const at = t + (shutter * i) / n;
      lwPose(THREE, state, plan, at);
      for (const f of state.figures) if (i === 0 && f.g.visible) lwDrawFigure(f, t);
      const view = state.view;
      if (alone) { camera.layers.set(1); state.tokens.forEach((k, j) => { k.g.visible = k.g.visible && j === cue.on; }); } else camera.layers.set(0);
      if (hole) hole.visible = false;
      if (view.through) {
        const dr = view.through, open = lwOut(view.open);
        lwAim(state, plan, eye, {...view.eye, inside: true}, 0);
        renderer.setRenderTarget(far); renderer.autoClear = true; renderer.render(scene, eye);
        lwAim(state, plan, camera, view, 0);
        hole.visible = true; hole.material.uniforms.rim.value.set(dr.color);
        hole.position.set(dr.pos[0], dr.pos[1] + 0.02, dr.pos[2]); 
        // It opens wider as the camera reaches it, so it fills the frame by the time it is crossed.
        hole.scale.setScalar(dr.w * Math.max(0.02, open) * (1 + 14 * lwInOut(lwSpan(0.75 - camera.position.y + dr.pos[1], 0, 0.6))));
        state.city.g.visible = false;
      }
      renderer.setRenderTarget(shot); renderer.render(scene, camera);
      renderer.autoClear = false; add.uniforms.k.value = 1 / n; draw(add, shot.texture, sum); renderer.autoClear = true;
    }
    draw(bright, sum.texture, glow[0][0]);
    glow.forEach(([a, b], k) => {
      if (k) { blur.uniforms.dir.value.set(0, 0); draw(blur, glow[0][0].texture, a); }
      blur.uniforms.dir.value.set(1 / a.width, 0); draw(blur, a.texture, b);
      blur.uniforms.dir.value.set(0, 1 / a.height); draw(blur, b.texture, a);
    });
    // The light cues: the whole world dims, or everything but a pool round one thing.
    let light = 1; const pool = grade.uniforms.pool.value.set(0.5, 0.5, 0);
    for (const c of plan.light || []) {
      if (t < c.t) break;
      light += (c.to - light) * lwOut(lwSpan(t, c.t, c.dur));
      const tk = c.on === undefined ? null : state.tokens[c.on];
      if (tk) { v.copy(tk.g.position).setY(tk.g.position.y + 0.4 * tk.def.size).project(camera); pool.set(v.x / 2 + 0.5, v.y / 2 + 0.5, c.r); } else pool.z = 0;
    }
    Object.assign(grade.uniforms.a, {value: glow[0][0].texture}); Object.assign(grade.uniforms.b, {value: glow[1][0].texture});
    if (alone) light = 1;
    grade.uniforms.light.value = light; grade.uniforms.seed.value = Math.round(t * 30) % 97;
    draw(grade, sum.texture, null);
  };
}

const RUNTIME_FUNCTIONS = [lwOut, lwBack, lwInOut, lwSpan, lwHash, lwRgba, lwDrop, lwSettle, lwRoundedBox, lwEnvironment, lwCanvas, lwRound, lwRadialTexture, lwTextTexture, lwGloss, lwTitleBar, lwGlowBar, lwDrawCard, lwCameraAt, lwPortAt, lwDeviceBody, lwNumber, lwLaptop, lwDrawScreen, lwRoadY, lwDriven, lwStrip, lwRoads, lwCity, lwFigure, lwDrawFigure, lwToken, lwTokenAt, lwShotAt, lwShotCamera, lwBuild, lwPose, lwPoseParts, lwAim, lwFinish, paintWorld];

/** The painter as one inline script for HyperFrames: window.lcPaintWorld(THREE, canvas, plan, t). */
export const WORLD_RUNTIME = `window.lcPaintWorld = window.lcPaintWorld || (function () {\nconst LW_FALL = ${LW_FALL};\n${RUNTIME_FUNCTIONS.map(String).join('\n')}\nreturn paintWorld;\n})();`;

/** Modules drawn by this painter: they need WebGL (kit/remotion/webgl.ts lists the same). */
export const WORLD_MODULES = Object.freeze(['hardware-world']);

/** How long a dropped thing falls before it hits the floor (resolve times events by it). */
export const WORLD_FALL = LW_FALL;

export {paintWorld, lwCameraAt as worldCameraAt, lwShotCamera as worldShotCamera, lwDriven as worldDriven, lwPortAt as worldPortAt, lwSpan as worldSpan};
