// The hardware world: a frame-pure three.js painter for the hardware-world
// module (kit/core/catalog-i-hardware.mjs). resolve() writes a plan (plain
// JSON) into model.content.paint; both renderers call
// paintWorld(THREE, canvas, plan, t) with the absolute composition time on
// every frame, the way the particle engine is called (docs/KIT_CONTRACTS.md,
// "Hardware world"). THREE is handed in, so HyperFrames can inline
// it as a string (WORLD_RUNTIME), the street's half (world3d-street.mjs), the path (world3d-path.mjs) and the
// toon world (world3d-toon.mjs) included.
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
import {lwStreet} from './world3d-street.mjs';
import {lwPath, lwPathAt, lwPathS, lwPathSet} from './world3d-path.mjs';
import {lwMascot, lwProps} from './world3d-props.mjs';
import {uiHostGrid, uiHostMix} from './ui-host.mjs';
import {lwToonEase, lwToonShadowFit, lwToonAt, lwToonShown, lwToonHold, lwToonTarget, lwToonCamera, lwToonCard, lwToonTexture, lwToonSet, lwToonBuild, lwToonPaint} from './world3d-toon.mjs';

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
    sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.52), new THREE.MeshBasicMaterial({map: tex, transparent: true}));
    sticker.rotation.x = -Math.PI / 2;
    sticker.position.set(dv.w * 0.32, dv.h + 0.012, dv.d * 0.27);
    g.add(sticker);
  }
  const hinge = new THREE.Group();
  hinge.position.set(0, dv.h, -dv.d / 2 + 0.05);
  const back = new THREE.Mesh(lwRoundedBox(THREE, dv.w, 0.06, dv.lid, 0.028), metal);
  back.position.z = dv.lid / 2;
  const sc = lwCanvas(2048, 1280), tex = new THREE.CanvasTexture(sc);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(dv.w * 0.95, dv.lid * 0.92), new THREE.MeshBasicMaterial({map: tex}));
  face.rotation.x = Math.PI / 2; face.position.set(0, -0.004, dv.lid / 2);
  hinge.add(back, face);
  g.add(hinge);
  // The screen lights the keys and the table in front of it.
  const light = new THREE.PointLight(dv.screen.glow, 0, 6, 1.6);
  light.position.set(0, 1.1, 0.15); g.add(light);
  sc.getContext('2d').scale(2, 2);
  return {hinge, face, sticker, light, ctx: sc.getContext('2d'), tex, key: null};
}

/** A progress bar's fill (0–1) at t, from its keys [{t, v, dur}]. */
function lwProgress(keys, t) { let v = keys[0].v; for (const k of keys.slice(1)) v += (k.v - v) * lwInOut(lwSpan(t, k.t, k.dur)); return v; }

/** A small drawn person standing at (px, y), 205 px tall at k = 1. Each arm is the points it passes through. */
function lwPerson(x, px, y, k, top, legs, arms, bend = 0) {
  const h = 205 * k, hip = y - h * 0.42, neck = y - h * 0.76;
  const line = (w, col, ...p) => { x.strokeStyle = col; x.lineWidth = w * k; x.beginPath(); x.moveTo(p[0], p[1]); for (let j = 2; j < p.length; j += 2) x.lineTo(p[j], p[j + 1]); x.stroke(); };
  x.lineCap = x.lineJoin = 'round';
  for (const side of [-1, 1]) line(17, '#c98e63', px + side * 12 * k, hip, px + side * (17 * k + bend), y - h * 0.2, px + side * 15 * k, y);
  for (const side of [-1, 1]) line(27, legs, px + side * 10 * k, hip, px + side * 13 * k, hip + 30 * k);
  line(46, top, px, hip - 8, px, neck + 18 * k);
  for (const a of arms) line(14, '#d99f73', px + Math.sign(a[0] - px) * 20 * k, neck + 12 * k, ...a);
  x.fillStyle = '#d99f73'; x.beginPath(); x.arc(px, neck - 22 * k, 25 * k, 0, 7); x.fill();
  x.fillStyle = '#3a2418'; x.beginPath(); x.arc(px, neck - 28 * k, 26 * k, Math.PI * 0.98, Math.PI * 2.02); x.fill();
  x.strokeStyle = '#5a2e1c'; x.lineWidth = 3.5 * k; x.beginPath(); x.arc(px, neck - 19 * k, 10 * k, 0.25, Math.PI - 0.25); x.stroke();
}

/** A home film: two small figures on a beach, the sea running up to their feet. */
function lwFilm(x, W, H, s) {
  const sky = x.createLinearGradient(0, 0, 0, H * 0.52);
  sky.addColorStop(0, '#63b4d6'); sky.addColorStop(0.6, '#f9d7a5'); sky.addColorStop(1, '#ffb877');
  x.fillStyle = sky; x.fillRect(0, 0, W, H);
  const sun = x.createRadialGradient(W * 0.7, H * 0.36, 10, W * 0.7, H * 0.36, W * 0.34);
  sun.addColorStop(0, '#fffbe6'); sun.addColorStop(0.16, '#fff0bd'); sun.addColorStop(0.2, 'rgba(255,226,150,0.6)'); sun.addColorStop(1, 'rgba(255,200,120,0)');
  x.fillStyle = sun; x.fillRect(0, 0, W, H * 0.52);
  const sea = x.createLinearGradient(0, H * 0.5, 0, H * 0.8); sea.addColorStop(0, '#2f8ea8'); sea.addColorStop(1, '#8fd9cf');
  x.fillStyle = sea; x.fillRect(0, H * 0.5, W, H * 0.5);
  for (let i = 0; i < 46; i++) {
    const d = lwHash(i, 1), y = H * (0.51 + 0.2 * d), near = Math.exp(-Math.pow(((lwHash(i, 2) * W + s * 14 * (0.4 + d)) % W - W * 0.7) / (W * 0.2), 2));
    x.fillStyle = `rgba(255,${236 - 20 * d},${190 + 40 * d},${0.14 + 0.6 * near})`; x.fillRect((lwHash(i, 2) * W + s * 14 * (0.4 + d)) % W - 30, y, 24 + 60 * d, 2 + 3 * d);
  }
  // The wave runs up the sand and back; its foam edge is what they jump over.
  const wave = Math.sin(s * 1.5), edge = px => H * (0.76 + 0.05 * wave) + 7 * Math.sin(px / 70 + s) + 4 * Math.sin(px / 27 - s * 1.4);
  const run = (lift, fill) => { x.fillStyle = fill; x.beginPath(); x.moveTo(0, H); for (let px = 0; px <= W; px += 16) x.lineTo(px, edge(px) + lift); x.lineTo(W, H); x.closePath(); x.fill(); };
  run(-9, '#ffffff'); run(4, '#c99f67'); const sand = x.createLinearGradient(0, H * 0.75, 0, H); sand.addColorStop(0, '#e9c48a'); sand.addColorStop(1, '#f6dba8'); run(26, sand);
  const hop = Math.pow(Math.max(0, Math.sin(s * 1.5 - 0.5)), 3);
  x.lineCap = x.lineJoin = 'round';
  [[0.36, 1, '#3f6fd8', '#24304a', 0], [0.49, 0.86, '#e2574c', '#f3efe4', 0.5]].forEach(([fx, k, top, legs, lag], i) => {
    const up = 44 * hop * (1 + 0.2 * i), px = W * fx, ground = H * 0.93, neck = ground - up - 156 * k, arm = Math.sin(s * 7 + lag), out = i ? 1 : -1;
    x.fillStyle = 'rgba(90,55,30,0.28)'; x.beginPath(); x.ellipse(px + 14, ground + 4, 46 * k * (1 - 0.3 * hop), 9, 0, 0, 7); x.fill();
    // The outside arm waves at the camera; the inside ones meet.
    lwPerson(x, px, ground - up, k, top, legs, [[px + out * 50 * k, neck - 14 * k, px + out * (54 + 15 * arm) * k, neck - 62 * k], [W * 0.428, ground - up - 86 * k - 6 - 14 * hop]], 18 * hop);
  });
}

/** The laptop's screen at t: a word, a value counting up, a progress bar, or a film the bar opens into. */
function lwDrawScreen(ctx, dv, t, font, mono) {
  const s = dv.screen, warm = s.warm === undefined ? 0 : lwInOut(lwSpan(t, s.warm, 1.4)), film = s.film === undefined ? 0 : lwInOut(lwSpan(t, s.film, 0.8)), p = s.bar ? lwProgress(s.bar, t) : 0;
  const u = s.to === undefined ? 0 : lwSpan(t, s.at, s.dur), score = s.score && t >= s.score.t && t < s.score.out ? s.score : null, text = score ? lwNumber(score.value * (0.75 + 0.25 * lwOut(lwSpan(t, score.t, 0.5)))) : s.bar ? (p > 0 && !(s.score && t < s.score.out) ? `${Math.round(p * 100)}%` : '') : s.to === undefined ? (s.text || '') : lwNumber(s.to * u) + (s.suffix || ''), on = lwSpan(t, dv.at + 0.35, 0.3);
  const key = `${text}|${Math.round(p * 900)}|${Math.round(warm * 30)}|${Math.round(on * 10)}|${film ? Math.round(t * 30) : 0}`;
  if (dv.key === key) return key;
  const mixed = (a, b) => `rgb(${[1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - warm) + parseInt(b.slice(i, i + 2), 16) * warm)).join(',')})`;
  ctx.globalAlpha = 1; ctx.fillStyle = '#05070b'; ctx.fillRect(0, 0, 1024, 640);
  if (film < 1) {
    ctx.globalAlpha = on;
    if (!s.bar) {
      const g = ctx.createRadialGradient(512, 640, 30, 512, 640, 900);
      g.addColorStop(0, lwRgba(s.glow, 0.5)); g.addColorStop(0.55, lwRgba(s.glow, 0.12)); g.addColorStop(1, lwRgba(s.glow, 0.03));
      ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 640);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = s.bar && !score ? mixed(s.glow, '#ffe2ae') : '#ffffff';
    ctx.font = `800 ${score ? 250 : s.bar ? 190 : text.length > 5 ? 250 : 280}px ${font}`; ctx.fillText(text, 512, s.bar ? (score ? 160 : 178) : 290, 920);
    if (score?.label) { ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.font = `600 62px ${font}`; ctx.fillText(score.label, 512, 440, 900); }
    if (s.label) { ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = `600 50px ${mono}`; ctx.fillText(s.label, 512, 90, 900); }
    if (s.to !== undefined || s.bar) {
      const w = s.bar ? (p > 0 ? Math.max(84, 800 * p) : 0) : Math.max(46, 844 * u * (s.fill ?? 1));
      ctx.fillStyle = '#1b2230'; s.bar ? lwRound(ctx, 112, 278, 800, 84, 42) : lwRound(ctx, 90, 490, 844, 46, 23); ctx.fill();
      ctx.fillStyle = mixed(s.glow, '#ffb020'); s.bar ? lwRound(ctx, 112, 278, w, 84, 42) : lwRound(ctx, 90, 490, w, 46, 23); if (w) ctx.fill();
    }
  }
  if (film > 0) {
    ctx.save(); ctx.globalAlpha = 1;
    // The film opens out of the bar.
    lwRound(ctx, 112 * (1 - film), 278 * (1 - film), 800 + 224 * film, 84 + 556 * film, 42 * (1 - film)); ctx.clip();
    lwFilm(ctx, 1024, 640, t - s.film);
    ctx.restore();
    const note = s.done === undefined ? 0 : 1 - lwSpan(t, s.done - 0.15, 0.15);
    if (note > 0) {
      ctx.globalAlpha = note; ctx.fillStyle = 'rgba(5,7,11,0.82)'; lwRound(ctx, 262, 196, 400, 122, 26); ctx.fill();
      ctx.fillStyle = s.glow; ctx.beginPath(); ctx.arc(318, 242, 27, 0, 7); ctx.fill();
      ctx.strokeStyle = '#05070b'; ctx.lineWidth = 8; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(306, 243); ctx.lineTo(315, 252); ctx.lineTo(331, 233); ctx.stroke();
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff'; ctx.font = `800 58px ${font}`; ctx.fillText('DONE', 364, 245); ctx.fillStyle = s.glow; ctx.font = `800 36px ${font}`; ctx.fillText('100%', 552, 246);
      lwRound(ctx, 292, 286, 340, 16, 8); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  return key;
}

/** How far a lane's flow has come by t, from speed changes [{t, v}]; each change takes 0.7 s. */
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

/** People as instances: a lathed body, and a head with hair and two eyes that can lean out and look at something. */
function lwPeople(THREE, parent, n) {
  const pts = [[0, 0], [0.15, 0], [0.16, 0.06], [0.13, 0.5], [0.2, 0.78], [0.21, 0.98], [0.15, 1.1], [0.06, 1.15], [0, 1.16]].map(p => new THREE.Vector2(...p));
  const c = lwCanvas(256, 128), x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#4a342a'; x.fillRect(0, 0, 256, 30); x.fillRect(112, 0, 144, 78); x.fillRect(0, 0, 16, 78);
  x.fillStyle = '#15100e'; for (const ex of [53, 75]) { x.beginPath(); x.ellipse(ex, 64, 5, 8, 0, 0, 7); x.fill(); }
  const face = new THREE.CanvasTexture(c); face.colorSpace = THREE.SRGBColorSpace; face.anisotropy = 4;
  const body = new THREE.InstancedMesh(new THREE.LatheGeometry(pts, 20), new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.7}), n), head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 24, 18), new THREE.MeshStandardMaterial({color: 0xffffff, map: face, roughness: 0.6}), n);
  const K = new THREE.Color();
  for (let i = 0; i < n; i++) { body.setColorAt(i, K.set(['#5b7fb0', '#c0604f', '#a9798a', '#d0a24c', '#56637d', '#d8d3c6', '#8a639c'][Math.floor(lwHash(i, 1) * 7)]).multiplyScalar(0.7 + 0.4 * lwHash(i, 3))); head.setColorAt(i, K.set(['#f0c49c', '#d29a6c', '#96613f', '#f6d3b2', '#74492f'][Math.floor(lwHash(i, 4) * 5)])); }
  body.frustumCulled = head.frustumCulled = false; parent.add(body, head);
  const D = new THREE.Object3D();
  return {body, head, put: (i, px, z, scale, walk, lean = 0, look = 0) => {
    // A walker bobs and leans a little from side to side.
    const tip = 0.05 * Math.sin(walk * 9) + lean, y = 0.03 * Math.abs(Math.sin(walk * 9));
    scale = Math.max(0, scale);
    D.rotation.set(0, 0, tip); D.scale.setScalar(scale); D.position.set(px, y, z); D.updateMatrix(); body.setMatrixAt(i, D.matrix);
    D.position.set(px - Math.sin(tip) * 1.29 * scale, y + Math.cos(tip) * 1.29 * scale, z); D.rotation.set(0.1 * Math.abs(lean), look, tip * 0.5); D.updateMatrix(); head.setMatrixAt(i, D.matrix);
  }, done: () => { body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true; }};
}

/** One year's memory, 512 px square: the same two people, a little taller each year. */
function lwMemory(x, i) {
  const poly = (col, ...p) => { x.fillStyle = col; x.beginPath(); for (let j = 0; j < p.length; j += 2) x.lineTo(p[j], p[j + 1]); x.fill(); };
  const box = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a, b, w, h); }, disc = (col, a, b, r, ry = r) => { x.fillStyle = col; x.beginPath(); x.ellipse(a, b, r, ry, 0, 0, 7); x.fill(); };
  const stroke = (col, w, ...p) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); for (let j = 0; j < p.length; j += 2) x.lineTo(p[j], p[j + 1]); x.stroke(); };
  const [sky, ground] = [['#a9dcf7', '#86b862'], ['#ffc2cf', '#c98d6a'], ['#ffe08a', '#7dbb5c'], ['#8fb9ea', '#ffffff'], ['#26336b', '#4a6b4c'], ['#8ad4f0', '#55a552'], ['#ffb37a', '#a9764f'], ['#7d2f3f', '#b07c4e'], ['#cdbdf5', '#8674c4']][i];
  box(sky, 0, 0, 512, 512); box(ground, 0, 400, 512, 112); x.lineCap = x.lineJoin = 'round';
  // Behind them: school, bunting, the sun, a snowman, a tent, a goal, a big wheel, a tree, balloons.
  if (i === 0) { box('#c8573f', 76, 150, 360, 260); poly('#8d3a2c', 50, 156, 256, 30, 462, 156); disc('#fff6dd', 256, 108, 30); for (const a of [106, 346]) box('#ffe9a8', a, 190, 60, 60); box('#5a2c22', 212, 270, 88, 140); }
  if (i === 1) for (let k = 0; k < 7; k++) poly(['#3f6fd8', '#ffd04f', '#ffffff'][k % 3], k * 74, 20, k * 74 + 66, 20, k * 74 + 33, 92);
  if (i === 2) disc('#fff6cf', 410, 90, 52);
  if (i === 3) { for (const [y, r] of [[380, 74], [270, 54], [186, 38]]) disc('#ffffff', 256, y, r); disc('#22262e', 243, 178, 6); disc('#22262e', 269, 178, 6); poly('#ff8a2b', 256, 188, 256, 202, 300, 196); box('#e2574c', 216, 216, 80, 18); box('#22262e', 222, 96, 68, 58); }
  if (i === 4) { poly('#ff9d3d', 256, 90, 20, 430, 492, 430); poly('#ffd98a', 256, 150, 176, 430, 336, 430); disc('#fff6d8', 440, 76, 32); for (let k = 0; k < 9; k++) disc('#ffffff', 30 + lwHash(k, 1) * 380, 20 + lwHash(k, 2) * 110, 5); }
  if (i === 5) { for (let k = 1; k < 9; k++) { stroke('rgba(255,255,255,0.5)', 4, 50 + k * 46, 130, 50 + k * 46, 410); stroke('rgba(255,255,255,0.5)', 4, 50, 130 + k * 32, 462, 130 + k * 32); } stroke('#ffffff', 18, 50, 420, 50, 130, 462, 130, 462, 420); }
  if (i === 6) { x.strokeStyle = '#ffffff'; x.lineWidth = 12; x.beginPath(); x.arc(256, 190, 150, 0, 7); x.stroke(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, px = 256 + 150 * Math.cos(a), py = 190 + 150 * Math.sin(a); stroke('#ffffff', 6, 256, 190, px, py); disc(['#e2574c', '#3f6fd8', '#ffd04f', '#4fb08a'][k % 4], px, py, 26); } }
  if (i === 7) { for (const [y, w] of [[60, 90], [140, 130], [230, 170]]) poly('#2f8f5b', 256, y, 256 - w, y + 160, 256 + w, y + 160); disc('#ffd04f', 256, 56, 26); for (let k = 0; k < 8; k++) disc(['#ffd04f', '#ff6f61', '#ffffff'][k % 3], 190 + (k * 53) % 140, 170 + k * 25, 11); }
  if (i === 8) [['#ffd04f', 80, 90], ['#ff6f61', 256, 60], ['#3fb8a8', 432, 90]].forEach(([col, a, b]) => { stroke('#ffffff', 4, a, b, 256, 400); disc(col, a, b, 44, 52); });
  const k = 1.05 + 0.065 * i, apart = i === 3 ? 160 : 118;
  [[-1, k, '#3f6fd8', '#24304a'], [1, k * 0.86, '#e2574c', '#f3efe4']].forEach(([side, n, top, legs]) => {
    const px = 256 + side * apart, y = 492, neck = y - 156 * n, crown = neck - 48 * n;
    if (i === 0) disc(side < 0 ? '#ffd04f' : '#4fb08a', px, neck + 46 * n, 40 * n, 46 * n);
    lwPerson(x, px, y, n, top, legs, [[px + side * 46 * n, neck - 8 * n, px + side * 50 * n, neck - 56 * n], [px - side * 46 * n, neck + 54 * n]]);
    if (i === 1) poly('#ffd04f', px - 24 * n, crown + 8, px + 24 * n, crown + 8, px, crown - 50);
    if (i === 8) { poly('#221b3a', px - 50 * n, crown + 2, px, crown - 22, px + 50 * n, crown + 2, px, crown + 26); stroke('#ffd04f', 6, px, crown, px + 44 * n, crown + 6, px + 44 * n, crown + 40); }
  });
  // Between them: a cake, a dog, a ball.
  if (i === 1) { box('#ffffff', 186, 380, 140, 90); box('#e2574c', 186, 380, 140, 24); for (let c = 0; c < 4; c++) { box('#3f6fd8', 204 + c * 32, 340, 9, 40); disc('#ffb020', 208 + c * 32, 330, 9, 13); } }
  if (i === 2) { stroke('#8a5230', 20, 322, 400, 350, 350); disc('#a8673c', 262, 418, 66, 42); for (const a of [216, 246, 284, 314]) stroke('#a8673c', 20, a, 430, a, 492); disc('#a8673c', 206, 360, 42); disc('#6d3f22', 172, 366, 15, 34); disc('#6d3f22', 240, 366, 15, 34); disc('#22160f', 194, 352, 6); disc('#22160f', 218, 352, 6); disc('#22160f', 206, 374, 11, 8); }
  if (i === 5) { disc('#ffffff', 256, 460, 38); disc('#22262e', 256, 460, 13); for (let c = 0; c < 5; c++) disc('#22262e', 256 + 30 * Math.cos(c * 1.257), 460 + 30 * Math.sin(c * 1.257), 7); }
}

/** Ten frames on the wall: a memory for each year lights up in turn, and the film's own picture flies into the last. */
function lwPhotos(THREE, scene, ph, font) {
  const texture = (w, h, draw) => { const c = lwCanvas(w, h); draw(c.getContext('2d')); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; return tex; };
  const plane = (w, h, map) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({map, transparent: true, fog: false})); scene.add(m); return m; };
  const spot = i => [(i % 5 - 2) * ph.pitch, ph.y + (i < 5 ? ph.pitch * 1.12 : 0), -5.8], w = ph.pitch * 0.94, n = 9;
  const frames = Array.from({length: n + 1}, (_, i) => plane(w, w * 1.14, texture(600, 684, x => {
    x.fillStyle = '#6b4226'; lwRound(x, 0, 0, 600, 684, 22); x.fill(); x.fillStyle = '#fff8ea'; x.fillRect(22, 22, 556, 640);
    x.save(); x.translate(44, 44); x.beginPath(); x.rect(0, 0, 512, 512); x.clip();
    if (i < n) lwMemory(x, i); else { x.fillStyle = '#d9c8ab'; x.fillRect(0, 0, 512, 512); }
    x.restore();
    if (i < n) { x.fillStyle = '#4a2f1d'; x.font = `800 88px ${font}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(2017 + i), 300, 612); }
  })));
  const print = plane(w * 512 / 600, w * 512 / 600, texture(512, 512, x => { x.scale(1.35, 1.35); x.translate(-248, -255); lwFilm(x, 1024, 640, 1.2); }));
  print.material.depthTest = false; print.renderOrder = 6;
  return (t) => {
    frames.forEach((m, i) => {
      const at = i < n ? ph.t + ph.dur * i / (n - 1) : ph.t, lit = lwInOut(lwSpan(t, at, 0.45)), swell = i < n ? Math.sin(Math.PI * lwSpan(t, at, 0.8)) : 0.7 * lwSettle(t, ph.lands);
      m.position.set(...spot(i)); m.position.z += 0.02 * i * swell + 0.1 * swell; m.renderOrder = swell > 0 ? 4 : 3;
      m.scale.setScalar(1 + 0.2 * swell); m.material.color.setScalar(0.012 + 0.058 * lwSpan(t, ph.t - 0.6, 0.6) + (i < n ? 0.86 : 0.3 + 0.56 * lwSpan(t, ph.lands - 0.1, 0.2)) * lit);
    });
    // It lifts off the laptop's screen and lands exactly on the last note.
    const u = lwSpan(t, ph.lands - 0.6, 0.6), go = u * u * (3 - 2 * u), to = spot(n);
    print.visible = u > 0; to[1] += w * 0.083;
    print.position.set(...to.map((v, k) => ph.from[k] + (v - ph.from[k]) * go)); print.position.y += 0.9 * Math.sin(Math.PI * go);
    print.scale.setScalar((0.35 + 0.65 * go) * (1 + 0.14 * lwSettle(t, ph.lands))); print.material.opacity = lwSpan(u, 0, 0.2);
  };
}

/** A kitchen table at night: the table top, a dark wall and a window behind it, and a mug. */
function lwRoom(THREE, scene, floor, lift) {
  for (const m of floor) m.visible = false;
  const c = lwCanvas(1024, 512), x = c.getContext('2d');
  x.fillStyle = '#6b452b'; x.fillRect(0, 0, 1024, 512);
  for (let b = 0; b < 5; b++) {
    x.fillStyle = `rgba(${lwHash(b, 1) < 0.5 ? '40,22,10' : '190,130,80'},0.14)`; x.fillRect(0, b * 103, 1024, 103);
    for (let i = 0; i < 46; i++) { const y = b * 103 + lwHash(i, b) * 103; x.strokeStyle = `rgba(35,18,8,${0.08 + 0.2 * lwHash(i, b + 9)})`; x.lineWidth = 1 + 2 * lwHash(i, b + 4); x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(300, y + 9 * (lwHash(i, 2) - 0.5), 700, y - 9 * (lwHash(i, 3) - 0.5), 1024, y); x.stroke(); }
    x.fillStyle = 'rgba(20,10,4,0.7)'; x.fillRect(0, b * 103, 1024, 3);
  }
  const wood = new THREE.CanvasTexture(c); wood.colorSpace = THREE.SRGBColorSpace; wood.anisotropy = 8;
  const top = new THREE.Mesh(lwRoundedBox(THREE, 8.4, 0.2, 6.6, 0.06), new THREE.MeshPhysicalMaterial({color: 0x54341f, roughness: 0.5})), grain = new THREE.Mesh(new THREE.PlaneGeometry(8.3, 6.5), new THREE.MeshPhysicalMaterial({map: wood, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.4}));
  top.position.set(0, -0.205, 0.1); grain.rotation.x = -Math.PI / 2; grain.position.set(0, -0.001, 0.1);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({color: 0x27313f, roughness: 0.95, emissive: 0x111d33})); wall.position.set(0, 2, -6);
  scene.add(top, grain, wall);
  const panes = [];
  for (let i = 0; i < 6; i++) { const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), new THREE.MeshBasicMaterial({color: new THREE.Color(0x16243a).multiplyScalar(1.5 + 0.5 * (i >> 1)), fog: false})); pane.userData.night = pane.material.color.clone(); pane.position.set(-0.55 + (i % 2) * 1.06, lift + 2.9 + (i >> 1) * 1.06, -5.97); panes.push(pane); scene.add(pane); }
  const moon = new THREE.Mesh(new THREE.CircleGeometry(0.21, 40), new THREE.MeshBasicMaterial({color: 0xd9e4f5, transparent: true, fog: false})); moon.position.set(0.62, lift + 5.1, -5.96); scene.add(moon);
  // Curtains: cloth in folds, hung from a rail.
  for (const side of [-1, 1]) {
    const cloth = new THREE.PlaneGeometry(1.15, 4.1, 48, 1), at = cloth.attributes.position;
    for (let i = 0; i < at.count; i++) at.setZ(i, 0.09 * Math.sin(at.getX(i) * 21 + side));
    cloth.computeVertexNormals();
    const curtain = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({color: 0x8c4a3c, roughness: 0.95, side: THREE.DoubleSide})); curtain.position.set(-0.02 + side * 1.48, lift + 3.85, -5.8); scene.add(curtain);
  }
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 4.6, 12).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({color: 0x3a2c22, roughness: 0.6})); rail.position.set(-0.02, lift + 5.95, -5.75); scene.add(rail);
  // Moonlight through it, lying across the wall.
  const beam = lwCanvas(256, 384), bx = beam.getContext('2d'); bx.filter = 'blur(7px)'; bx.fillStyle = '#fff';
  for (let i = 0; i < 6; i++) bx.fillRect(34 + (i % 2) * 98, 36 + (i >> 1) * 106, 86, 94);
  const cold = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.5), new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(beam), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false}));
  cold.geometry.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, -0.32, 0, 0, 0)); scene.add(cold);
  const clay = new THREE.MeshPhysicalMaterial({color: 0xb9c0c6, roughness: 0.35, clearcoat: 0.5, side: THREE.DoubleSide}), mug = new THREE.Group(), ear = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.03, 10, 24), clay);
  ear.position.set(-0.22, 0.24, 0); mug.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.46, 32, 1, true).translate(0, 0.23, 0), clay), ear); mug.position.set(-3.05, 0, 0.35); scene.add(mug);
  const wash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({map: lwRadialTexture(THREE, [[0, 'rgba(255,255,255,0.9)'], [0.45, 'rgba(255,255,255,0.34)'], [1, 'rgba(255,255,255,0)']]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false}));
  wash.position.set(0, 1.2, -5.985); scene.add(wash);
  // Moonlight from the window, along the edges of things.
  const rim = new THREE.DirectionalLight(0x7ea8ff, 1); rim.position.set(1.5, 4.2, -6); scene.add(rim);
  return {panes, wall, wash, moon, cold, rim, paint: wall.material.color.clone()};
}

/**
 * A plate over the world, drawn flat and in exact colours: near black and
 * progress bars, with a number for each. The same bar another scene can start
 * or end on. Returns how much of it covers the frame.
 */
function lwPlate(x, plan, t) {
  const pl = (plan.plate || []).find(p => t >= p.t - 1e-6 && t < p.out + 1e-6);
  if (!pl) return 0;
  const k = plan.width / 1080;
  x.globalAlpha = 1; x.fillStyle = '#05070b'; x.fillRect(0, 0, plan.width, plan.height);
  for (const b of pl.bars) {
    const shown = lwOut(lwSpan(t, b.t, b.grow)), gone = b.out === undefined ? 0 : lwInOut(lwSpan(t, b.out, 0.3)), fat = pl.swell === undefined ? 0 : lwInOut(lwSpan(t, pl.swell, 0.35)), h = 16 + 68 * fat * (b.main ? 1 : 0), y = b.y + 8 - h / 2;
    if (b.t > t || gone >= 1) continue;
    x.globalAlpha = 1 - gone;
    if (b.main) { x.fillStyle = '#1b2230'; lwRound(x, 140 * k, y * k, 800 * k, h * k, h / 2 * k); x.fill(); }
    x.fillStyle = b.color; lwRound(x, 140 * k, y * k, Math.max(h, 800 * b.v * (b.main ? 1 : shown)) * k, h * k, h / 2 * k); x.fill();
    if (b.value !== undefined) {
      const u = lwSpan(t, b.say, 0.18) * (1 - (pl.swell === undefined ? 0 : lwSpan(t, pl.swell - 0.35, 0.25)));
      x.globalAlpha = u * (1 - gone); x.textAlign = 'left'; x.textBaseline = 'alphabetic';
      x.fillStyle = b.main ? b.color : '#f4efe4'; x.font = `800 ${b.size * k}px ${plan.display}`; x.fillText(lwNumber(b.value * (0.75 + 0.25 * lwOut(lwSpan(t, b.say, 0.5)))), 136 * k, (b.y - 34) * k);
      if (b.label) { x.fillStyle = 'rgba(244,239,228,0.55)'; x.font = `600 ${34 * k}px ${plan.display}`; x.fillText(b.label, 140 * k, (b.y + 66) * k); }
    }
  }
  x.globalAlpha = 1;
  return Math.min(pl.fadeIn ? lwSpan(t, pl.t, pl.fadeIn) : 1, pl.fadeOut ? 1 - lwSpan(t, pl.out - pl.fadeOut, pl.fadeOut) : 1);
}

/**
 * The shop inside a device: its lights bang on aisle by aisle; groups of
 * checkouts open one by one, goods move on their belts and queues move up;
 * code lists stand by the tills; something with no barcode stops all of it,
 * and someone has to walk to a far aisle.
 */
function lwShop(THREE, scene, plan) {
  const shop = plan.shop, g = new THREE.Group(), D = new THREE.Object3D(), K = new THREE.Color(), white = new THREE.Color(0xffffff), W = shop.pitch, Q = 13;
  g.position.fromArray(shop.origin); scene.add(g);
  const tex = (w, h, draw) => { const c = lwCanvas(w, h); draw(c.getContext('2d')); const m = new THREE.CanvasTexture(c); m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 8; return m; };
  const inst = (geo, mat, n, to = g) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; to.add(m); return m; };
  const tile = tex(512, 512, x => { x.fillStyle = '#05070a'; x.fillRect(0, 0, 512, 512); x.fillStyle = plan.grid; for (let i = 0; i < 4; i++) { x.fillRect(i * 128, 0, 3, 512); x.fillRect(0, i * 128, 512, 3); } x.fillStyle = plan.gridMajor; x.fillRect(0, 0, 6, 512); x.fillRect(0, 0, 512, 6); });
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.repeat.set(50, 50);
  const slab = tex(256, 256, x => { for (let i = 0; i < 4; i++) { x.fillStyle = ['#e9dcc0', '#dccba8', '#dccba8', '#e9dcc0'][i]; x.fillRect(i % 2 * 128, (i >> 1) * 128, 128, 128); } x.strokeStyle = 'rgba(120,96,60,0.35)'; x.lineWidth = 3; x.strokeRect(0, 0, 128, 128); x.strokeRect(128, 128, 128, 128); });
  slab.wrapS = slab.wrapT = THREE.RepeatWrapping; slab.repeat.set(100, 100);
  const floorMat = new THREE.MeshStandardMaterial({map: slab, color: 0xd8cebc, roughness: 0.32, emissiveMap: tile, emissive: 0xffffff, emissiveIntensity: 0.5});
  const wall = new THREE.MeshBasicMaterial({color: 0x000000, side: THREE.BackSide}), roof = wall.clone(), hall = new THREE.Mesh(new THREE.BoxGeometry(136, 9, 130).translate(0, 4.45, -38), [wall, wall, roof, wall, wall, wall]);
  g.add(hall);
  const lamps = inst(new THREE.BoxGeometry(0.22, 0.08, 3.2), new THREE.MeshBasicMaterial({color: 0xffffff}), 19 * 8);
  for (let i = 0; i < 19 * 8; i++) { D.position.set((i % 19 - 9) * 4.2 + 2.1, 8.2, -18 + Math.floor(i / 19) * 5.4); D.updateMatrix(); lamps.setMatrixAt(i, D.matrix); lamps.setColorAt(i, white); }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.z = -60; g.add(floor);

  // Aisles: shelving in blocks, packed with goods, a strip light over each.
  const goodsTex = tex(512, 256, x => {
    x.fillStyle = '#080a0e'; x.fillRect(0, 0, 512, 256);
    for (let r = 0; r < 4; r++) {
      let px = 4;
      for (let k = 0; px < 504; k++) {
        const w = 12 + Math.floor(lwHash(k, r) * 20), h = 30 + lwHash(k, r + 9) * 20, run = Math.floor(k / 3);
        x.fillStyle = ['#d8dde4', '#8fa3d6', '#c9a56a', '#b4584a', '#c98a6a', '#8a93a3', '#dfd3b4'][Math.floor(lwHash(run, r + 40) * 7)];
        x.fillRect(px, 58 + r * 64 - h, w - 2, h); x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(px, 58 + r * 64 - h * 0.55, w - 2, h * 0.2); px += w;
      }
      x.fillStyle = '#e9eef5'; x.fillRect(0, 58 + r * 64, 512, 3);
    }
  });
  const units = [];
  for (let a = -9; a <= 9; a++) for (let k = 0; k < 14; k++) units.push({x: a * 4.2, z: shop.aisles - 2 - k * 4.6 - (k > 6 ? 5 : 0), off: lwHash(a + 20, k)});
  const side = new THREE.MeshBasicMaterial({map: goodsTex}), dull = new THREE.MeshStandardMaterial({color: 0x59636e, roughness: 0.6});
  const shelves = inst(new THREE.BoxGeometry(1, 2.5, 4.4).translate(0, 1.25, 0), [side, side, dull, dull, dull, dull], units.length), tubes = inst(new THREE.BoxGeometry(0.1, 0.05, 3.8), new THREE.MeshBasicMaterial({color: 0xffffff}), units.length);
  units.forEach((u, i) => { D.position.set(u.x, 0, u.z); D.updateMatrix(); shelves.setMatrixAt(i, D.matrix); D.position.set(u.x + 2.1, 6.2, u.z); D.updateMatrix(); tubes.setMatrixAt(i, D.matrix); shelves.setColorAt(i, white); tubes.setColorAt(i, white); });

  const pools = inst(new THREE.PlaneGeometry(3.4, 4.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({map: lwRadialTexture(THREE, [[0, 'rgba(255,255,255,0.5)'], [1, 'rgba(255,255,255,0)']]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false}), units.length), shoppers = lwPeople(THREE, g, 90);
  units.forEach((u, i) => { D.position.set(u.x + 2.1, 0.015, u.z); D.updateMatrix(); pools.setMatrixAt(i, D.matrix); pools.setColorAt(i, white); });

  const groups = plan.lanes.map((ln) => {
    const lg = new THREE.Group(), tone = new THREE.Color(ln.color), n = ln.count; lg.position.fromArray(ln.pos); g.add(lg);
    const at = k => (k + 0.5 - n / 2) * W;
    const counter = inst(lwRoundedBox(THREE, 0.62, 0.78, 4.6, 0.06).translate(0, 0, -1.6), new THREE.MeshPhysicalMaterial({color: 0x46505e, metalness: 0.2, roughness: 0.4, clearcoat: 0.5}), n);
    const trim = inst(new THREE.BoxGeometry(0.66, 0.04, 4.62).translate(0, 0.7, -1.6), new THREE.MeshBasicMaterial({color: 0xffffff}), n);
    const rib = tex(4, 32, x => { x.fillStyle = '#0c1016'; x.fillRect(0, 0, 4, 32); x.fillStyle = '#39465a'; x.fillRect(0, 0, 4, 4); });
    rib.wrapT = THREE.RepeatWrapping; rib.repeat.y = 22;
    const belt = inst(new THREE.PlaneGeometry(0.46, 4.4).rotateX(-Math.PI / 2).translate(0, 0.79, -1.55), new THREE.MeshStandardMaterial({map: rib, roughness: 0.5}), n);
    const scan = inst(new THREE.BoxGeometry(0.46, 0.015, 0.05).translate(0, 0.8, -0.55), new THREE.MeshBasicMaterial({color: 0xffffff}), n);
    const beam = inst(new THREE.PlaneGeometry(0.5, 0.75).translate(0, 1.16, -0.55), new THREE.MeshBasicMaterial({map: tex(4, 64, x => { const k = x.createLinearGradient(0, 64, 0, 0); k.addColorStop(0, '#fff'); k.addColorStop(1, '#000'); x.fillStyle = k; x.fillRect(0, 0, 4, 64); }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}), n);
    const post = inst(new THREE.BoxGeometry(0.025, 4, 0.025).translate(0, 6.7, 0.3), dull, n), glow = inst(new THREE.PlaneGeometry(W * 0.96, 22).rotateX(-Math.PI / 2).translate(0.1, 0.012, -9), new THREE.MeshBasicMaterial({map: tex(64, 64, x => { const d = x.createImageData(64, 64); for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { const a = Math.exp(-Math.pow((i - 32) / 15, 2)) * Math.pow(j / 63, 1.4) * 255, q = (j * 64 + i) * 4; d.data[q] = d.data[q + 1] = d.data[q + 2] = a; d.data[q + 3] = 255; } x.putImageData(d, 0, 0); }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false}), n);
    for (let k = 0; k < n; k++) { D.rotation.set(0, 0, 0); D.scale.setScalar(1); D.position.set(at(k) - 0.35, 0, 0); D.updateMatrix(); for (const m of [counter, trim, belt, scan, beam, post]) m.setMatrixAt(k, D.matrix); D.position.x = at(k); D.updateMatrix(); glow.setMatrixAt(k, D.matrix); }
    // The lit number over each till: it lights when the checkout opens.
    const signs = Array.from({length: n}, (_, k) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshBasicMaterial({transparent: true, side: THREE.DoubleSide, map: tex(128, 128, x => { x.fillStyle = '#fff'; lwRound(x, 4, 4, 120, 120, 22); x.fill(); x.fillStyle = '#05070a'; x.font = `800 84px ${plan.display}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(k + 1), 64, 70); })}));
      m.position.set(at(k) - 0.35, 4.35, 0.3); lg.add(m); return m;
    });
    for (const m of [counter, trim, belt, scan, beam, post, glow]) lg.add(m);
    const hands = inst(new THREE.SphereGeometry(0.065, 12, 10), new THREE.MeshStandardMaterial({color: 0xe0ab80, roughness: 0.6}), n * 2, lg);
    const staff = lwPeople(THREE, lg, n), crowd = lwPeople(THREE, lg, n * Q);
    for (let k = 0; k < n; k++) staff.body.setColorAt(k, K.copy(tone).multiplyScalar(0.8));
    const wire = tex(64, 64, x => { x.clearRect(0, 0, 64, 64); x.strokeStyle = '#c4ccd8'; x.lineWidth = 4; x.strokeRect(0, 0, 64, 64); x.lineWidth = 2; for (let i = 1; i < 6; i++) { x.beginPath(); x.moveTo(i * 11, 0); x.lineTo(i * 11, 64); x.moveTo(0, i * 11); x.lineTo(64, i * 11); x.stroke(); } });
    const cart = inst(new THREE.BoxGeometry(0.36, 0.34, 0.5).translate(0, 0.62, 0), new THREE.MeshBasicMaterial({map: wire, color: 0x8b95a5, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide}), n * Q, lg);
    const load = inst(lwRoundedBox(THREE, 0.28, 0.26, 0.4, 0.05).translate(0, 0.48, 0), new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.6}), n * Q, lg);
    for (let i = 0; i < n * Q; i++) load.setColorAt(i, K.copy(tone).lerp(white, lwHash(i, 8)).multiplyScalar(0.6));
    const G = 13, goods = inst(lwRoundedBox(THREE, 0.2, 0.2, 0.2, 0.03), new THREE.MeshPhysicalMaterial({color: 0xffffff, roughness: 0.4, clearcoat: 0.6}), n * G, lg);
    for (let i = 0; i < n * G; i++) goods.setColorAt(i, K.copy(tone).lerp(white, 0.8 * lwHash(i, 9)).multiplyScalar(0.5 + 0.5 * lwHash(i, 10)));
    return {ln, at, n, tone, trim, scan, beam, glow, signs, staff, hands, crowd, cart, load, goods, rib, G};
  });

  // People strolling between two groups of checkouts; they are gone by the time a code list stands there.
  const [left, right] = plan.lanes, between = right ? (left.pos[0] + right.pos[0] + (left.count - right.count) * W / 2) / 2 : 0, strollers = right ? lwPeople(THREE, g, 14) : null;
  // The code list by the till: a board whose rows light up as they are written in.
  const lists = shop.lists.map((ls) => {
    const b = new THREE.Group(); b.position.set(ls.x, 0, ls.z); g.add(b);
    const H = ls.rows * ls.pitch + 0.2, back = new THREE.Mesh(lwRoundedBox(THREE, ls.w + 0.2, H, 0.12, 0.04), new THREE.MeshStandardMaterial({color: 0xfbf4e2, roughness: 0.7}));
    back.position.set(0, 0.6, -0.08); b.add(back);
    for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.7, 0.07), dull); leg.position.set(s * ls.w * 0.4, 0.3, -0.06); b.add(leg); }
    const rows = Array.from({length: ls.rows}, (_, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(ls.w, ls.pitch * 0.82), new THREE.MeshBasicMaterial({transparent: true, map: tex(512, 112, x => {
        // The last line of the longest list is the thing the other one is missing.
        const found = shop.melon && i === ls.rows - 1 && shop.lists.length > 1 && shop.lists.every(o => o.rows <= ls.rows);
        x.fillStyle = found ? '#8ee05a' : lwRgba(ls.color, 0.9); lwRound(x, 2, 2, 508, 108, 16); x.fill(); x.fillStyle = '#05070a';
        let px = 26; for (let k = 0; px < 220; k++) { const w = 3 + Math.floor(lwHash(i, k) * 4) * 3; if (k % 2 === 0) x.fillRect(px, 22, w, 68); px += w + 2; }
        x.font = `800 66px ${plan.display}`; x.textBaseline = 'middle'; x.fillText(String(1000 + Math.floor(lwHash(i, 77) * 8999)), 262, 60);
        if (found) { x.fillStyle = '#2a7034'; x.beginPath(); x.arc(462, 56, 38, 0, 7); x.fill(); x.strokeStyle = '#9be36a'; x.lineWidth = 7; for (const k of [-18, 0, 18]) { x.beginPath(); x.ellipse(462, 56, Math.abs(k) + 2, 34, 0, k < 0 ? 1.57 : -1.57, k < 0 ? 4.71 : 1.57); x.stroke(); } }
      })}));
      m.position.set(0, 0.72 + (i + 0.5) * ls.pitch, 0.07); b.add(m); return m;
    });
    return {ls, b, rows};
  });

  // Something round with no barcode.
  const ml = shop.melon, rind = new THREE.MeshPhysicalMaterial({roughness: 0.35, clearcoat: 0.6, map: tex(512, 256, x => {
    x.fillStyle = '#7fbf4d'; x.fillRect(0, 0, 512, 256);
    for (let k = 0; k < 9; k++) { x.strokeStyle = k % 2 ? '#1f5d2b' : '#2a7034'; x.lineWidth = 20; x.beginPath(); for (let y = -8; y <= 264; y += 8) x.lineTo(28 + k * 57 + 8 * Math.sin(y / 11 + k * 2) + 4 * lwHash(y, k), y); x.stroke(); }
  })}), melon = ml ? new THREE.Mesh(new THREE.SphereGeometry(ml.r, 48, 32), rind) : null;
  if (melon) { melon.geometry.rotateZ(Math.PI / 2); g.add(melon); }
  // The errand: someone walks off towards a wall of melons, with a progress bar at their feet.
  const er = shop.errand, walker = er ? lwPeople(THREE, g, 1) : null, strip = (color) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.057).translate(0.5, 0, 0.02), new THREE.MeshBasicMaterial({color, fog: false})); g.add(m); return m; };
  const track = er ? strip('#1b2230') : null, come = er ? strip(er.color) : null, queue = er ? new THREE.Group() : null, waiting = er ? lwPeople(THREE, queue, 40) : null, behind = er ? lwPeople(THREE, g, 36) : null;
  let glass = null;
  const fruit = new THREE.Group(); g.add(fruit);
  if (er) {
    const rows = 17, cols = 19, pile = inst(new THREE.SphereGeometry(0.3, 28, 18).rotateZ(Math.PI / 2), rind, rows * cols), wood = new THREE.MeshStandardMaterial({color: 0x8a5a35, roughness: 0.8});
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) { const i = r * cols + c; D.rotation.set(lwHash(i, 1) * 6, 0.6 * (lwHash(i, 2) - 0.5), 0.5 * (lwHash(i, 3) - 0.5)); D.scale.setScalar(0.92 + 0.14 * lwHash(i, 4)); D.position.set(er.x + (c - 9) * 0.6 + (r % 2) * 0.3, 0.5 + r * 0.58, er.wall - r * 0.12); D.updateMatrix(); pile.setMatrixAt(i, D.matrix); }
      const plank = new THREE.Mesh(new THREE.BoxGeometry(12, 0.11, 0.1), wood); plank.position.set(er.x, 0.22 + r * 0.58, er.wall + 0.3 - r * 0.12); fruit.add(plank);
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(14, 14, 0.2), wood); back.position.set(er.x, 6.9, er.wall - 2.6); fruit.add(back, pile);
    // A round shop mirror: the queue is still standing there.
    glass = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshBasicMaterial({color: 0xffffff})); glass.position.z = -0.02; queue.add(glass);
    const rimMat = new THREE.MeshStandardMaterial({color: 0xd9472f, roughness: 0.4}), ring = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.06, 14, 72), rimMat), arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 4, 0.05), rimMat); arm.position.set(0, 3, -0.1); queue.add(ring, arm);
    // Further back in the queue is higher up and smaller, as a bulging mirror shows it.
    const deep = new THREE.Group(); deep.matrixAutoUpdate = false; deep.matrix.set(1, 0, 0, 0, 0, 1, -1, 0, 0, 0, 0.05, 0, 0, 0, 0, 1); queue.add(deep); deep.add(waiting.body, waiting.head);
    queue.position.set(er.x + 0.55, 2.95, er.wall + 1.3); queue.scale.setScalar(0.72); g.add(queue);
  }
  if (walker) walker.body.setColorAt(0, K.set(er.color));

  const lv = {noon: 0};
  return {g, lv, update: (t) => {
    const dk = shop.dark, up = shop.lights, rows = 19;
    // Lights bang on aisle by aisle from the middle out, and go off the same way; the hall's light follows how many are on.
    const row = (x, off) => { const k = Math.floor(Math.abs(x) / 4.2 / 10 * 6) / 6, last = er ? Math.floor(Math.min(1, Math.abs(x - er.x) / 42) * 6) / 6 : k; return (up ? lwSpan(t, up.t + k * up.dur, 0.06) * (1 + 0.5 * Math.exp(-9 * Math.max(0, t - up.t - k * up.dur))) : 1) * (dk ? 1 - lwSpan(t, dk.t + (1 - last) * dk.dur * 0.9 + 0.05 * off, 0.08) : 1); };
    let on = 0; for (let a = 0; a < rows; a++) on += Math.min(1, row((a - 9) * 4.2, 0)) / rows;
    lv.noon = on; const dim = dk ? Math.max(0, 1 - lwSpan(t, dk.t, dk.dur)) : 1;
    wall.color.set(0xe6c890).multiplyScalar(0.55 * on); roof.color.set(0x2c5560).multiplyScalar(0.6 * on);
    for (let i = 0; i < 19 * 8; i++) lamps.setColorAt(i, K.set(0xfff0d0).multiplyScalar(2.4 * row((i % 19 - 9) * 4.2, 0)));
    lamps.instanceColor.needsUpdate = true;
    units.forEach((u, i) => {
      const k = row(u.x, u.off);
      shelves.setColorAt(i, K.set(0xfff2dc).multiplyScalar(0.05 + 0.95 * k)); tubes.setColorAt(i, K.set(0xfff4de).multiplyScalar(1.9 * k)); pools.setColorAt(i, K.set(0xffe2b4).multiplyScalar(0.12 * k));
    });
    for (let i = 0; i < 90; i++) { const a = Math.floor(lwHash(i, 51) * 18) - 9, v = (0.4 + 0.8 * lwHash(i, 52)) * (lwHash(i, 53) < 0.5 ? 1 : -1), z = (((lwHash(i, 54) * 34 + v * t) % 34) + 34) % 34, px = a * 4.2 + 2.1 + 1.4 * (lwHash(i, 55) - 0.5); shoppers.put(i, px, shop.aisles - 1 - z, er && Math.abs(px - er.x) < 2 ? 0 : Math.min(1, z * 2, (34 - z) * 2), t * 0.8 + i); }
    shoppers.done();
    pools.instanceColor.needsUpdate = shelves.instanceColor.needsUpdate = tubes.instanceColor.needsUpdate = true;
    floorMat.emissiveIntensity = 0.5 * dim * (1 - 0.8 * on);
    // It rolls in on its belt, rocks once at the scanner and sits there.
    let mz = -99;
    if (ml) { mz = -0.62 - 3.3 * (1 - lwOut(lwSpan(t, ml.t - ml.dur, ml.dur))) + 0.1 * lwSettle(t, ml.t - 0.12); melon.visible = t >= ml.t - ml.dur; melon.position.set(ml.x, 0.8 + ml.r, mz); melon.rotation.set((mz + 0.62) / ml.r, 0.35, 0.12); }
    for (const {ln, at, n, tone, trim, scan, beam, glow, signs, staff, hands, crowd, cart, load, goods, rib, G} of groups) {
      const run = lwDriven(ln.speed, t), pace = Math.max(0, lwDriven(ln.speed, t + 0.02) - lwDriven(ln.speed, t - 0.02)) / 0.04;
      rib.offset.y = (run * 0.3 * 5) % 1;
      for (let k = 0; k < n; k++) {
        const open = ln.opens + k * ln.step, u = lwSpan(t, open, 0.25), flash = Math.exp(-4 * Math.max(0, t - open)) * (t >= open ? 1 : 0), call = ln.call === undefined || t < ln.call + k * ln.step ? 0 : Math.exp(-5 * (t - ln.call - k * ln.step)), lit = u * dim, x = at(k);
        trim.setColorAt(k, K.copy(tone).multiplyScalar(0.06 + lit * (0.9 + 2 * flash)));
        glow.setColorAt(k, K.copy(tone).multiplyScalar(lit * (0.16 + 0.9 * flash)));
        signs[k].material.color.copy(tone).multiplyScalar(0.07 + lit * (1.1 + 1.2 * Math.max(flash, call)));
        signs[k].scale.setScalar(1 + 0.5 * Math.max(flash, call));
        // Every item that crosses the scanner blinks it.
        const blink = u > 0 && pace > 0.2 ? Math.exp(-5 * ((run * 0.3 + lwHash(k, 6) * 0.35) / 0.35 % 1)) : 0;
        scan.setColorAt(k, K.copy(tone).lerp(white, 0.5).multiplyScalar(0.2 + lit * 3 * blink)); beam.setColorAt(k, K.copy(tone).multiplyScalar(lit * 0.9 * blink));
        const stuck = ml && t >= ml.t ? lwBack(lwSpan(t, ml.t + 0.12, 0.3)) : 0, here = ml ? ml.x - ln.pos[0] : 0, mine = ml && Math.abs(x - 0.35 - here) < 0.1;
        staff.put(k, x - 0.95, -0.5, u * 0.98, pace > 0.2 ? t * 0.8 + k : 0, 0, stuck * (mine ? 1.2 : Math.atan2(here - x, 0.9) * 0.8));
        if (mine && t >= ml.wrong) { const wrong = Math.exp(-2 * (t - ml.wrong)); scan.setColorAt(k, K.set(0xff3b30).multiplyScalar(0.4 + 3 * wrong)); beam.setColorAt(k, K.set(0xff3b30).multiplyScalar(1.4 * wrong + 0.15)); signs[k].material.color.set(0xff4d40).multiplyScalar(1.1); }
        // Hands pass things over the scanner in time with it.
        for (let h = 0; h < 2; h++) { const a = (run * 0.3 / 0.35 + h * 0.5 + lwHash(k, 6)) * Math.PI * 2; D.rotation.set(0, 0, 0); D.scale.setScalar(u); D.position.set(x - 0.62 + 0.2 * Math.max(0, Math.sin(a)), 0.95 + 0.07 * Math.cos(a), -0.55 + (h - 0.5) * 0.28 + 0.14 * Math.cos(a)); D.updateMatrix(); hands.setMatrixAt(k * 2 + h, D.matrix); }
        for (let i = 0; i < G; i++) {
          const s = ((i * 0.35 + lwHash(k, 6) * 0.35 + run * 0.3) % (G * 0.35)), id = k * G + i;
          D.rotation.set(0, 2 * lwHash(id, 2), 0); D.position.set(x - 0.35 + 0.16 * (lwHash(id, 3) - 0.5), 0.8, -3.75 + s); D.scale.set(0.8 + 0.5 * lwHash(id, 4), 0.6 + 1.3 * lwHash(id, 5), 0.8 + 0.5 * lwHash(id, 6)).multiplyScalar(mine && Math.abs(D.position.z - mz) < ml.r + 0.35 || (mine && D.position.z > mz && t > ml.t - ml.dur) ? 0 : u * Math.min(1, s * 5, (G * 0.35 - s) * 6)); D.updateMatrix(); goods.setMatrixAt(id, D.matrix);
        }
        // The queue shuffles up one place each time someone has been served; they leave past the viewer.
        const m = run * 0.11 + lwHash(k, 12), done = Math.floor(m) + lwInOut(lwSpan(m % 1, 0.5, 0.5));
        for (let i = 0; i < Q; i++) {
          const id = k * Q + i, slot = (((i - done) % Q) + Q) % Q, q = slot > Q - 2.5 ? slot - Q : slot, come = lwOut(lwSpan(t, open + 0.05 * Math.max(0, q), 0.55)), moving = (m % 1) > 0.5 && pace > 0.2 ? t : 0;
          const px = x + 0.3 + 0.07 * (lwHash(id, 13) - 0.5), pz = (q < 0 ? -q * 2.6 - 0.8 : -0.8 - q * 1.42) - (1 - come) * 9, size = (q < 0 && ml ? 1 - lwSpan(t, ml.t - 1.2, 0.2) : 1) * come * Math.min(1, Math.max(0, (ln.queue - 0.5 - q) * 2), (Q - 2.5 - q) * 2, 2 * (q + 2.5)) * (0.92 + 0.16 * lwHash(id, 14));
          // Everyone leans out of their queue, front first, to see what has stopped it.
          const peek = ml ? lwBack(lwSpan(t, ml.t + 0.22 + 0.055 * Math.max(0, q), 0.32)) : 0, way = mine ? ((i % 2) * 2 - 1) : Math.sign(here - x);
          crowd.put(id, px + way * 0.26 * peek, pz, size, moving + id, -way * (0.34 + 0.14 * lwHash(id, 15)) * peek, peek * Math.atan2(here - px, mz - pz > 0 ? mz - pz + 0.4 : 0.6) * 0.9);
          D.rotation.set(0, 0, 0); D.scale.setScalar(Math.max(0, size)); D.position.set(px, 0, pz + 0.55); D.updateMatrix(); cart.setMatrixAt(id, D.matrix); load.setMatrixAt(id, D.matrix);
        }
      }
      for (const m of [trim, glow, scan, beam]) m.instanceColor.needsUpdate = true;
      for (const m of [cart, load, goods, hands]) m.instanceMatrix.needsUpdate = true;
      staff.done(); crowd.done();
    }
    if (strollers) {
      const now = ml ? Math.min(t, ml.t) : t, here = lists.length && t >= lists[0].ls.t - 0.3 ? 0 : 1;
      for (let i = 0; i < 14; i++) { const z = (i * 1.15 + 0.9 * now) % 16.1; strollers.put(i, between + (i % 2 - 0.5) * 1.5 + 0.4 * (lwHash(i, 61) - 0.5), z - 11.5, here * Math.min(1, z * 2, (16.1 - z) * 2), now * 0.8 + i); }
      strollers.done();
    }
    for (const {ls, b, rows} of lists) {
      b.visible = t >= ls.t; b.scale.y = Math.max(0.001, lwBack(lwSpan(t, ls.t, 0.4)));
      rows.forEach((m, i) => { const on = ls.fill + i * ls.dur / ls.rows, u = lwOut(lwSpan(t, on, 0.2)); m.visible = u > 0; m.scale.x = Math.max(0.001, u); m.material.color.setScalar((0.85 + 1.1 * Math.exp(-6 * Math.max(0, t - on))) * dim); });
    }
    if (er) {
      // However far they walk, the bar at their feet stays a quarter full.
      const at = er.z - er.speed * Math.max(0, t - er.t), shown = t >= er.t - 0.1, half = er.length / 2;
      for (const m of [track, come]) { m.visible = shown; m.position.set(er.x - half, 0.03, at + (m === come ? 0.005 : 0)); }
      track.scale.x = er.length; come.scale.x = er.length / 4;
      // They hurry off, glancing back over a shoulder at a queue that keeps growing and leaning out to see.
      const since = t - er.t, glance = [0.35, 1.75].reduce((v, from) => v + lwInOut(lwSpan(since, from, 0.18)) * (1 - lwInOut(lwSpan(since, from + 0.55, 0.2))), 0);
      walker.put(0, er.x - half / 2 + 0.25, at - 0.25, shown ? 1.15 : 0, t * 1.9, 0.05, Math.PI * (1 - 0.82 * glance)); walker.done();
      for (let i = 0; i < 36; i++) { const r = Math.floor(i / 3), c = i % 3 - 1; behind.put(i, er.x + c * 0.95 + 0.2 * Math.sin(r * 2.1), er.z + 1.5 + r * 0.85 - 2.6 * Math.max(0, since), shown ? 1.1 * lwOut(lwSpan(since, -0.3 + i * 0.045, 0.2)) : 0, t, 0.24 * Math.sin(i * 2.4 + 5 * t), Math.PI + 0.3 * Math.sin(i + 3 * t)); }
      behind.done();
      queue.visible = fruit.visible = shown;
      glass.material.color.set(0xcdbb98).multiplyScalar(0.7 * on + 0.01);
      for (let i = 0; i < 40; i++) { const r = Math.floor(i / 5), far = Math.pow(0.8, r), px = (i % 5 - 2) * 0.4 * far, py = 0.4 - 1.2 * far; waiting.put(i, px, -py, Math.hypot(px, py) > 0.84 ? 0 : 0.5 * far, 0, 0.22 * Math.sin(i * 2.4 + 0.8 * t), 0.4 * Math.sin(i + t)); }
      waiting.done();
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

/** A shot's pose at t. It never rests: it creeps in and round, and a ride keeps travelling down the lane. */
function lwShotAt(k, t) {
  const since = t - k.t, grow = k.grow ? k.grow.h * lwOut(lwSpan(t, k.grow.t, k.grow.dur)) : 0;
  return {look: [k.look[0], k.look[1] + grow, k.look[2] - (k.ride || 0) * since], yaw: k.yaw + 0.014 * since, rise: k.rise, dist: k.dist * Math.exp(-(k.creep ?? 0.014) * Math.max(k.creep ? 0 : -2, since)), fov: k.fov, roll: k.roll, inside: k.inside, door: k.door};
}

/**
 * The cinematic camera: every move eases in, travels fast and lands on its
 * shot's own time. A move between the two sides of a door (the progress bar on a laptop's screen)
 * is flown in the shop's scale, so it passes through the door with no cut.
 * → {pos, look, fov, roll, inside, through?: the door, eye: the shop-side camera while outside}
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
    // Between two stops on the path the camera drives the road (always forward), looking the way it runs.
    if (plan.path && keys[i - 1].s !== undefined && keys[i].s !== undefined) {
      const to = keys[i].s + (keys[i].s <= keys[i - 1].s ? plan.path.total : 0), at = lwPathAt(plan.path, keys[i - 1].s + (to - keys[i - 1].s) * u);
      p = {look: [at.x, mix(a.look[1], b.look[1]), at.z], yaw: Math.atan2(-at.tx, -at.tz) + 0.014 * Math.max(0, t - keys[i - 1].t) * (1 - u), rise: mix(a.rise, b.rise), dist, fov: mix(a.fov, b.fov), roll: mix(a.roll, b.roll), inside: false};
      return lwShotView(plan, keys[i], p, t);
    }
    // Through a door the aim follows the distance, so the camera goes out or in by the middle of it.
    const aim = door ? (dist - a.dist) / (b.dist - a.dist || 1) : u;
    p = {look: a.look.map((v, k) => v + (b.look[k] - v) * aim), yaw: mix(a.yaw, b.yaw), rise: mix(a.rise, b.rise), dist, fov: mix(a.fov, b.fov), roll: mix(a.roll, b.roll), inside: b.inside};
    p.rise = Math.min(1.52, p.rise);
  }
  const view = lwShotView(plan, door || keys[i].ride ? null : keys[i], p, t);
  if (!door) return view;
  if (view.pos[2] < door.to[2] + 0.07 * door.scale) return {...view, inside: true};
  const out = v => v.map((x, k) => door.pos[k] + (x - door.to[k]) / door.scale);
  return {...view, pos: out(view.pos), look: out(p.look), near: p.dist / door.scale, inside: false, through: door, eye: view, open};
}

/** Where the camera stands for a framing p ({look, yaw, rise, dist, …}), with its hand-held sway unless key is null. */
function lwShotView(plan, key, p, t) {
  const sway = key ? 0.012 * p.dist * (plan.drift ?? 1) : 0, c = Math.cos(p.rise) * p.dist;
  const pos = [p.look[0] + Math.sin(p.yaw) * c + Math.sin(t * 0.61 + 0.4) * sway, p.look[1] + Math.sin(p.rise) * p.dist + Math.sin(t * 0.47 + 1.3) * sway * 0.6, p.look[2] + Math.cos(p.yaw) * c];
  return {pos, look: p.look, fov: p.fov, roll: p.roll, inside: p.inside, near: p.dist};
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
  const sun = {key, fill};

  // Floor, a two-weight grid (fine lines every half unit, brighter ones every four) and a pool of light under the action.
  // The neon stage is a matte black floor with no grid: a glossy one catches the key light as a grey wash
  // over the bottom of the frame (measured against the reference: the floor there stays under 0.09 grey).
  const neon = plan.stage === 'neon';
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({color: new THREE.Color(plan.floor).multiplyScalar(plan.finish && !neon ? 0.3 : 1), roughness: neon ? 0.9 : plan.finish ? 0.95 : 0.82, metalness: 0.0}));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshBasicMaterial({map: lwRadialTexture(THREE, [[0, `rgba(255,255,255,${plan.finish ? 0.016 : 0.13})`], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false}));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.001;
  // Not on the neon stage: at its faint opacity the browser dithers the gradient into rings of dots on black.
  pool.visible = !neon;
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
  grid.visible = !neon;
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

  const shop = plan.shop ? lwShop(THREE, scene, plan) : null;
  const room = plan.room ? lwRoom(THREE, scene, [floor, pool, grid, dome], plan.photos?.lift ?? 0) : null, photos = plan.photos ? lwPhotos(THREE, scene, plan.photos, plan.display) : null;
  const street = plan.street ? lwStreet(THREE, scene, plan, [floor, pool, grid, dome]) : null;
  const path = plan.path ? lwPath(THREE, scene, plan) : null, props = plan.props ? lwProps(THREE, scene, plan) : null, mascot = plan.mascot ? lwMascot(THREE, scene, plan) : null;
  const figures = (plan.figures || []).map(f => lwFigure(THREE, scene, f, plan.display, mono));
  const tokens = (plan.tokens || []).map(k => lwToken(THREE, scene, k, plan.display));
  const camera = new THREE.PerspectiveCamera(plan.camera[0].fov, plan.width / plan.height, 0.05, 160);
  const posCurve = !plan.finish && plan.camera.length > 1 ? new THREE.CatmullRomCurve3(plan.camera.map(k => new THREE.Vector3(...k.pos)), false, 'centripetal') : null;
  const lookCurve = !plan.finish && plan.camera.length > 1 ? new THREE.CatmullRomCurve3(plan.camera.map(k => new THREE.Vector3(...k.look)), false, 'centripetal') : null;
  return {renderer, scene, camera, dome, sun, room, photos, warm: new THREE.Color('#ffb765'), bg: new THREE.Color(plan.bg), sunrise: ['#ff9d5c', '#ffc07f', '#ffd9a0'].map(c => new THREE.Color(c)), shop, street, path, props, mascot, figures, tokens, finish: plan.finish ? lwFinish(THREE, renderer, plan) : null, devices, junctions, cables, cards, sparks, sparkGeo, waves, posCurve, lookCurve, font, mono};
}

/** Paint the hardware world at absolute time t onto canvas. */
function paintWorld(THREE, canvas, plan, t) {
  // A toon world (catalog-i-toon.mjs) has its own build and passes (world3d-toon.mjs).
  if (plan.toon) return lwToonPaint(THREE, canvas, plan, t);
  const cache = paintWorld.cache || (paintWorld.cache = new WeakMap());
  let state = cache.get(canvas);
  // A plan equal to the cached one keeps the built scene: rebuilding costs a WebGL context and an environment map.
  if (state && state.plan !== plan && state.json === JSON.stringify(plan)) state.plan = plan;
  // The lettering is drawn once, as the world is built, so fonts that arrive later build it again.
  const faces = Array.from(document.fonts).filter(f => f.status === 'loaded').length;
  if (!state || state.plan !== plan || state.faces !== faces) {
    if (state) state.renderer.dispose();
    state = lwBuild(THREE, canvas, plan);
    state.plan = plan; state.faces = faces;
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
      const shut = def.shut === undefined ? 0 : lwInOut(lwSpan(t, def.shut, 0.7));
      laptop.hinge.rotation.x = -def.lean * lwBack(lwSpan(t, def.open, 0.5)) * (1 - shut);
      const key = lwDrawScreen(laptop.ctx, {...def, key: laptop.key}, t, plan.display, state.mono);
      if (key !== laptop.key) { laptop.key = key; laptop.tex.needsUpdate = true; }
      const s = def.screen, film = s.film === undefined ? 0 : lwSpan(t, s.film, 0.8), warm = Math.max(film, s.warm === undefined ? 0 : lwInOut(lwSpan(t, s.warm, 1.4)));
      // An old machine breathes a little, like its fan.
      laptop.light.color.set(s.glow).lerp(state.warm, warm);
      laptop.light.intensity = plan.room ? (2 + 2.2 * warm + 14 * film) * (1 + 0.16 * Math.sin(t * 2.1)) * (1 - shut) : 0;
      if (laptop.sticker && (def.peel ?? def.fall) !== undefined) {
        // One edge lifts; later it lets go, slides off and settles on the table.
        const lift = def.peel === undefined ? 0 : 0.5 * lwBack(lwSpan(t, def.peel, 0.55)), f = def.fall === undefined ? 0 : lwInOut(lwSpan(t, def.fall - 0.7, 0.7)), flat = 1 - f;
        laptop.sticker.position.set(def.w * 0.32 + f * (def.w * 0.18 + 0.42), (def.h + 0.012) * flat + 0.012 + 0.26 * Math.sin(lift) * flat + 0.5 * Math.sin(Math.PI * f), def.d * 0.27 + 0.1 * f);
        laptop.sticker.rotation.set(-Math.PI / 2, lift * flat, -0.35 * f);
      }
      if (laptop.sticker) laptop.sticker.material.color.setScalar((plan.room ? 0.34 + 0.5 * warm : 1) + (def.glint === undefined ? 0 : 1.5 * Math.exp(-Math.pow((t - def.glint - 0.3) / 0.28, 2)) + 0.5 * lwSpan(t, def.glint, 0.4)));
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

/** The cinematic half of a pose: its camera, the shop, lanes, figures and tokens. */
function lwPoseParts(THREE, state, plan, t, shake) {
  const lamp = plan.devices.reduce((m, d) => Math.max(m, d.screen?.warm === undefined || d.screen.warm < plan.start ? 0 : lwInOut(lwSpan(t, d.screen.warm, 1.4))), 0);
  state.home = lamp;
  if (state.room) {
    // Once the film plays, morning comes up in the window behind it.
    const dawn = plan.devices.reduce((m, d) => Math.max(m, d.screen?.film === undefined || d.screen.film < plan.start ? 0 : lwInOut(lwSpan(t, d.screen.film, 3.5))), 0);
    state.room.panes.forEach((p, i) => p.material.color.copy(p.userData.night).lerp(state.sunrise[i >> 1], dawn));
    state.room.wall.material.color.copy(state.room.paint).lerp(state.warm, 0.05 * lamp + 0.3 * dawn);
    state.room.wall.material.emissiveIntensity = 1 - lamp;
    state.room.moon.material.opacity = 1 - dawn;
    // The last cold patch slides off the wall while the room warms.
    const turn = Math.min(...plan.devices.map(d => (d.screen?.warm ?? -1) < plan.start ? Infinity : d.screen.warm)), left = lwSpan(t, turn + 0.4, 6.4);
    state.room.cold.visible = !state.photos; state.room.cold.position.set(-2.5 - 1.5 * left, 3.3 - 0.9 * left, -5.94); state.room.cold.material.color.set(0x5f8fd8).multiplyScalar(0.16 * (1 - left) * (1 + 0.6 * lamp));
    // The light spreads out from behind the laptop, breathing with its fan.
    state.room.wash.scale.setScalar(4 + 16 * lamp + 4 * dawn); state.room.wash.material.color.set(0xff9a3d).multiplyScalar((0.3 * lamp + 0.16 * dawn) * (1 + 0.07 * Math.sin(t * 2.1)));
  }
  if (state.photos) state.photos(t);
  const cam = state.camera, view = lwShotCamera(plan, t);
  state.view = view;
  if (state.shop) { state.shop.g.visible = view.inside || Boolean(view.through); if (state.shop.g.visible) state.shop.update(t); }
  lwAim(state, plan, cam, view, shake);
  if (state.street) state.street(t, state);
  if (state.path) state.path(t);
  if (state.props) state.props(t);
  if (state.mascot) state.mascot(t);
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
    if (k.def.lose !== undefined) {
      // It tips over on its corner, swings, and its light goes out.
      const since = Math.max(0, t - k.def.lose), down = 1 - Math.exp(-2.4 * since) * Math.cos(8 * since);
      k.g.rotation.z += 0.42 * down; k.g.position.y -= 0.12 * down;
      k.g.traverse(o => { if (o.material?.map) o.material.color.setScalar(1 - 0.68 * lwSpan(t, k.def.lose, 0.5)); });
    }
  }
}

/** Point a camera at a view, and set the air of the side it is on. */
function lwAim(state, plan, cam, view, shake) {
  const o = view.inside && plan.shop ? plan.shop.origin : [0, 0, 0], fog = state.scene.fog;
  cam.position.set(view.pos[0] + o[0], view.pos[1] + o[1] + shake, view.pos[2] + o[2]);
  cam.fov = view.fov; cam.near = view.inside ? 0.08 : 0.02; cam.far = view.inside ? 420 : 160; cam.updateProjectionMatrix();
  cam.lookAt(view.look[0] + o[0], view.look[1] + o[1] + shake * 0.5, view.look[2] + o[2]);
  cam.rotateZ(view.roll);
  cam.updateMatrixWorld();
  state.dome.position.copy(cam.position);
  const up = Math.max(0, view.pos[1]);
  if (view.inside) { fog.color.set(0xe6c890).multiplyScalar(0.01 + 0.52 * state.shop.lv.noon); fog.near = 30 + up * 1.2; fog.far = 120 + up * 2.2; } else { fog.color.set(plan.haze); fog.near = 12; fog.far = 40; }
  state.scene.background.copy(view.inside ? fog.color : state.bg);
  const noon = view.inside ? state.shop.lv.noon : 0, night = !view.inside && plan.room;
  state.sun.key.intensity = view.inside ? 0.15 + 1.5 * noon : night ? 0.05 + 1.5 * state.home : 1.4;
  state.sun.key.color.set(night || view.inside ? 0xffe3bd : 0xffffff);
  state.sun.fill.intensity = view.inside ? 0.15 + 1.5 * noon : night ? 0.56 + 0.46 * state.home : 0.35;
  if (state.room) state.room.rim.intensity = view.inside ? 0 : 2.2 * (1 - state.home);
  state.dome.material.color.set(view.inside ? 0x8899aa : 0xffffff);
  state.scene.environmentIntensity = view.inside ? 0.15 + 0.5 * noon : night ? 0.2 + 0.2 * state.home : 1;
}

/**
 * The cinematic finish. A frame is the average of several moments inside the
 * shutter (as many as the motion needs), drawn in linear light; then a soft
 * glow from what is brighter than white, the light cues, and the tone map.
 * Through a door the other side is drawn first and shown on it.
 */
function lwFinish(THREE, renderer, plan) {
  const W = plan.width, H = plan.height, target = (w, h, o) => new THREE.WebGLRenderTarget(w, h, {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o});
  const shot = target(W, H, {samples: 4, depthBuffer: true}), sum = target(W, H, {type: THREE.FloatType}), far = plan.shop ? target(W, H, {samples: 4, depthBuffer: true}) : null;
  const glow = [4, 10].map(k => [0, 1].map(() => target(Math.round(W / k), Math.round(H / k))));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.Scene();
  quad.frustumCulled = false; flat.add(quad);
  const pass = (uniforms, body, o) => new THREE.ShaderMaterial({uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, {value: v}])), depthTest: false, depthWrite: false, ...o,
    vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `varying vec2 u; uniform sampler2D map;
${body}`});
  const add = pass({map: null, k: 1}, 'uniform float k; void main() { gl_FragColor = vec4(min(texture2D(map, u).rgb, vec3(12.0)) * k, 1.0); }', {blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation});
  const bright = pass({map: null}, 'void main() { vec3 c = texture2D(map, u).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(0.85, 1.9, l) / (1.0 + 0.25 * l), 1.0); }');
  const blur = pass({map: null, dir: new THREE.Vector2()}, 'uniform vec2 dir; void main() { vec3 c = vec3(0.0); float n = 0.0; for (int i = -10; i <= 10; i++) { float w = exp(-float(i * i) / 36.0); c += texture2D(map, u + dir * float(i)).rgb * w; n += w; } gl_FragColor = vec4(c / n, 1.0); }');
  const grade = pass({map: null, a: null, b: null, ka: plan.bloom?.[0] ?? 0.30, kb: plan.bloom?.[1] ?? 0.22, grain: plan.grain ?? 0, exposure: plan.exposure ?? 1.05, light: 1, pool: new THREE.Vector3(0.5, 0.5, 0), aspect: H / W, seed: 0, plate: null, cover: 0}, `uniform sampler2D a, b, plate; uniform float ka, kb, grain, exposure, light, aspect, seed, cover; uniform vec3 pool;
    vec3 aces(vec3 c) { mat3 m = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), n = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
      c = m * c; c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081); return clamp(n * c, 0.0, 1.0); }
    void main() {
      vec3 c = texture2D(map, u).rgb + ka * texture2D(a, u).rgb + kb * texture2D(b, u).rgb;
      float near = pool.z > 0.0 ? 1.0 - smoothstep(pool.z * 0.55, pool.z, length((u - pool.xy) * vec2(1.0, aspect))) : 0.0;
      c *= 1.0 - 0.45 * smoothstep(0.45, 0.95, length((u - vec2(0.5, 0.52)) * vec2(1.15, 1.0)));
      c = aces(c * exposure / 0.6 * mix(light, 1.0, near));
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      // Film grain where the plan asks for it, from a hash with no lattice (the sine hash below bands into rings of
      // dots on near-black); otherwise the old dither, unchanged.
      vec3 q = fract(vec3(gl_FragCoord.xy, seed) * 0.1031); q += dot(q, q.yzx + 33.33);
      c += grain > 0.0 ? (fract((q.x + q.y) * q.z) - 0.5) * grain : (fract(sin(dot(gl_FragCoord.xy + seed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
      gl_FragColor = vec4(mix(c, texture2D(plate, u).rgb, cover), 1.0);
    }`);
  const pc = plan.plate ? lwCanvas(W, H).getContext('2d') : null, plate = pc ? new THREE.CanvasTexture(pc.canvas) : null;
  if (plate) { plate.generateMipmaps = false; plate.minFilter = THREE.LinearFilter; grade.uniforms.plate.value = plate; }
  const draw = (mat, map, to) => { quad.material = mat; mat.uniforms.map.value = map; renderer.setRenderTarget(to); renderer.render(flat, cam); };
  // The way through: a hole in a device that shows the other side from where the camera would be.
  let hole = null;
  if (far) {
    hole = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({uniforms: {map: {value: far.texture}, size: {value: new THREE.Vector2(W, H)}, rim: {value: new THREE.Color()}, shape: {value: new THREE.Vector2(1, 1)}}, transparent: true,
      vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 u; uniform sampler2D map; uniform vec2 size, shape; uniform vec3 rim; void main() { float r = min(shape.x, shape.y) * 0.5; float d = length(max(abs(u - 0.5) * shape - shape * 0.5 + r, 0.0)) - r; if (d > 0.0) discard; gl_FragColor = vec4(texture2D(map, gl_FragCoord.xy / size).rgb + rim * 1.6 * smoothstep(-0.03, 0.0, d), 1.0); }'}));
    hole.visible = false;
  }
  const eye = new THREE.PerspectiveCamera(50, W / H, 0.08, 420), v = new THREE.Vector3();
  return (state, t) => {
    const {scene, camera} = state, shutter = 0.6 / 30;
    if (hole && !hole.parent) scene.add(hole);
    // How far the picture moves while the shutter is open decides how many moments it takes.
    const p = lwShotCamera(plan, t), q = lwShotCamera(plan, t + shutter);
    const angle = Math.hypot(...p.pos.map((x, k) => (q.pos[k] - q.look[k]) / q.near - (x - p.look[k]) / p.near)), move = p.inside === q.inside ? Math.hypot(...p.pos.map((x, k) => q.pos[k] - x)) / Math.max(0.05, Math.min(p.near, Math.abs(p.pos[1]) + 0.4)) : 1;
    const cars = (p.inside ? plan.lanes : []).filter(r => t > r.opens).reduce((m, r) => Math.max(m, (lwDriven(r.speed, t + shutter) - lwDriven(r.speed, t)) * 0.3), 0);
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
        hole.position.set(dr.pos[0], dr.pos[1], dr.pos[2] + 0.015); hole.rotation.set(-dr.tilt, 0, 0);
        // The bar opens as the camera reaches it, so it fills the frame by the time it is crossed.
        const wide = lwInOut(lwSpan(view.near, 1.6, -1.45) ? lwSpan(1.6 - view.near, 0, 1.45) : 0);
        hole.scale.set(dr.w * (1 + 5 * wide), dr.h * open * (1 + 60 * wide), 1); hole.material.uniforms.shape.value.set(hole.scale.x, hole.scale.y);
        state.shop.g.visible = false;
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
    grade.uniforms.cover.value = pc ? lwPlate(pc, plan, t) : 0;
    if (grade.uniforms.cover.value > 0) plate.needsUpdate = true;
    draw(grade, sum.texture, null);
  };
}

const RUNTIME_FUNCTIONS = [lwStreet, lwToonEase, lwToonShadowFit, lwToonAt, lwToonShown, lwToonHold, lwToonTarget, lwToonCamera, lwToonCard, lwToonTexture, lwToonSet, lwToonBuild, lwToonPaint, lwOut, lwBack, lwInOut, lwSpan, lwHash, lwRgba, lwDrop, lwSettle, lwRoundedBox, lwEnvironment, lwCanvas, lwRound, lwRadialTexture, lwTextTexture, lwGloss, lwTitleBar, lwGlowBar, lwDrawCard, lwCameraAt, lwPortAt, lwDeviceBody, lwNumber, lwLaptop, lwDrawScreen, lwDriven, lwProgress, lwPerson, lwFilm, lwMemory, lwPhotos, lwPlate, lwRoom, lwPeople, lwShop, lwFigure, lwDrawFigure, lwToken, lwTokenAt, lwShotAt, lwShotCamera, lwShotView, lwPath, lwPathAt, lwPathS, lwPathSet, lwProps, lwMascot, uiHostGrid, uiHostMix, lwBuild, lwPose, lwPoseParts, lwAim, lwFinish, paintWorld];

/** The painter as one inline script for HyperFrames: window.lcPaintWorld(THREE, canvas, plan, t). */
export const WORLD_RUNTIME = `window.lcPaintWorld = window.lcPaintWorld || (function () {\nconst LW_FALL = ${LW_FALL};\n${RUNTIME_FUNCTIONS.map(String).join('\n')}\nreturn paintWorld;\n})();`;

/** Modules drawn by this painter: they need WebGL (kit/remotion/webgl.ts lists the same). */
export const WORLD_MODULES = Object.freeze(['hardware-world', 'toon-world']);

/** How long a dropped thing falls before it hits the floor (resolve times events by it). */
export const WORLD_FALL = LW_FALL;

export {lwBack, lwHash, lwInOut, lwOut, lwSpan, lwCanvas, lwRound, lwRadialTexture, lwPeople, lwProgress, lwRoundedBox, paintWorld, lwCameraAt as worldCameraAt, lwShotCamera as worldShotCamera, lwDriven as worldDriven, lwPortAt as worldPortAt, lwSpan as worldSpan};
