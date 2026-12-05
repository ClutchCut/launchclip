// The body world's painter (catalogue I, body-world): a flat, saturated
// vector world inside the body, drawn on a 2D canvas as a pure function of
// (plan, t), so both renderers draw the same frame. Remotion calls
// paintBody from PaintCanvas; HyperFrames inlines BODY_RUNTIME once per page
// (kit/hyperframes/catalog-h.mjs, paintMotion). The plan comes from
// kit/core/catalog-i-body.mjs.
//
// One continuous world, one camera, no cuts:
//
//   surface  a patch of skin with a raised bite, drawn ten times larger
//            than the world inside it; diving in opens the bite
//   skin     a coral landscape of cells round a nerve ending at the bite
//   road     the nerve: a long violet night road up the leg
//   spine    a teal switchboard where the road plugs into a jack, a side
//            line comes in from the right and a cable leaves for the brain
//   brain    a magenta brain with a gold reward centre that blooms
//
// and a separate place, the hall: a lecture hall full of people who start
// scratching one by one. Signals (sparks) travel along the routes, chemicals
// drift as particles, and a camera of shots moves through it all: a shot
// lands at its time after travelling, zooming about the one point that stays
// put, so a dive into the bite is a single zoom.
//
// Every runtime function is self-contained (no module scope), because
// HyperFrames inlines their source.

function lcBGeo() {
  const R = 9000;
  // The main route: the bite (the nerve ending), up the fibre and the road,
  // through the switchboard's gate to its jack, then up the cable to the brain.
  const main = [[0, 0], [0, -200], [0, -400]];
  for (let y = -500; y > -R; y -= 100) {
    const k = Math.min(1, (-y - 400) / 900) * Math.min(1, (R + y) / 900);
    main.push([Math.round(180 * Math.sin(-y / 760) * k), y]);
  }
  const roadEnd = main.length;
  main.push([0, -R]);
  const gate = main.length;
  main.push([0, -R - 70]);
  const jack = main.length;
  main.push([0, -R - 560], [0, -R - 1100], [0, -R - 1700]);
  main.push([0, -R - 1950]);
  // The side line (pain) starts in a patch of skin where nails scratch (site) and runs into the jack.
  const side = [[2300, -R + 640], [1800, -R + 430], [1150, -R + 120], [720, -R - 300], [430, -R - 520], [0, -R - 560]];
  const measure = (pts) => {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return cum;
  };
  const mainC = measure(main), sideC = measure(side);
  const cells = [];
  for (let i = 0; i < 34; i++) {
    const a = lcBHash(i * 3.1) * Math.PI * 2, r = 300 + lcBHash(i * 7.7) * 900;
    cells.push([Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.9 + 120, 50 + lcBHash(i * 1.3) * 45, lcBHash(i * 5.9)]);
  }
  const mast = [];
  for (let i = 0; i < 12; i++) {
    const a = -Math.PI / 2 + (i + 0.5) * (Math.PI * 2 / 12) + (lcBHash(i + 40) - 0.5) * 0.3;
    const r = 250 + (i % 2) * 120 + lcBHash(i + 70) * 40;
    mast.push([Math.cos(a) * r, Math.sin(a) * r + 30, 58 + lcBHash(i + 90) * 16]);
  }
  return {R, main, side, mainC, sideC, roadStart: 2, roadEnd, gate, jack, cells, mast,
    site: [2300, -R + 640], spine: [0, -R - 560], brain: [0, -R - 2280], panel: {x: -430, y: -R - 1060, w: 860, h: 990}, S: 10};
}

function lcBHash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function lcBClamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function lcBSmooth(a, b, x) { const s = lcBClamp((x - a) / (b - a)); return s * s * (3 - 2 * s); }
function lcBEase(s) { s = lcBClamp(s); return s < 0.5 ? 4 * s * s * s : 1 - Math.pow(-2 * s + 2, 3) / 2; }
function lcBBack(s) { s = lcBClamp(s); const c = 1.9; return 1 + (c + 1) * Math.pow(s - 1, 3) + c * Math.pow(s - 1, 2); }

function lcBRgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function lcBMix(a, b, s) { const A = lcBRgb(a), B = lcBRgb(b); return 'rgb(' + Math.round(A[0] + (B[0] - A[0]) * s) + ',' + Math.round(A[1] + (B[1] - A[1]) * s) + ',' + Math.round(A[2] + (B[2] - A[2]) * s) + ')'; }
function lcBA(hex, a) { const c = lcBRgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + Math.max(0, Math.min(1, a)) + ')'; }

/** A point `d` along a polyline with cumulative lengths `cum`. */
function lcBAt(pts, cum, d) {
  if (d <= 0) return [pts[0][0], pts[0][1]];
  const n = pts.length;
  if (d >= cum[n - 1]) return [pts[n - 1][0], pts[n - 1][1]];
  let i = 1;
  while (cum[i] < d) i++;
  const s = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * s, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * s];
}

/** A value from keys [{t, v, d}]: each key eases from wherever the value is to v over d seconds. */
function lcBKeys(keys, t, def) {
  let cur = def;
  if (!keys) return cur;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (t < k.t) break;
    const until = i + 1 < keys.length && keys[i + 1].t <= t ? keys[i + 1].t : t;
    const s = k.d > 0 ? lcBEase((until - k.t) / k.d) : 1;
    cur = cur + (k.v - cur) * s;
  }
  return cur;
}

/** Ambient time: the clock that stops while the world is stopped (plan.stops). */
function lcBAmbient(plan, t) {
  let out = t;
  for (const s of plan.stops || []) if (t > s.t) out -= Math.min(t, s.out) - s.t;
  return out;
}

function lcBStopped(plan, t) {
  let v = 0;
  for (const s of plan.stops || []) if (t >= s.t) v = Math.max(v, 1 - lcBSmooth(s.out, s.out + 0.3, t));
  return v;
}

/** A signal's world position at t. */
function lcBSignalAt(G, sig, t) {
  const ks = sig.keys;
  const place = (k) => k.route === 'side' ? lcBAt(G.side, G.sideC, k.d) : lcBAt(G.main, G.mainC, k.d);
  if (t <= ks[0].t) return place(ks[0]);
  for (let i = 0; i + 1 < ks.length; i++) {
    const a = ks[i], b = ks[i + 1];
    if (t >= b.t) continue;
    if (b.ease === 'snap') return place(a);
    let s = (t - a.t) / (b.t - a.t || 1);
    if (b.ease === 'crawl') {
      const n = Math.max(1, Math.round((b.t - a.t) / 0.55)), f = s * n, k = Math.floor(f);
      s = (k + lcBEase(Math.min(1, (f - k) * 1.7))) / n;
    } else if (b.ease !== 'linear') s = lcBEase(s);
    if (a.route === b.route) return place({route: a.route, d: a.d + (b.d - a.d) * s});
    const p = place(a), q = place(b);
    return [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];
  }
  return place(ks[ks.length - 1]);
}

function lcBTarget(G, shot, t) {
  return shot.signal ? lcBSignalAt(G, shot.signal, t) : [shot.x, shot.y];
}

/** One shot's view at t: the target held at its frame point, creeping slowly closer. */
function lcBShotView(G, plan, shot, t, ta) {
  const p = lcBTarget(G, shot, t);
  const z = shot.zoom * (1 + (shot.creep || 0) * Math.max(0, ta - shot.ta));
  return {x: p[0] - (shot.fx - 0.5) * plan.width / z, y: p[1] - (shot.fy - 0.5) * plan.height / z, z};
}

/** The camera at t: {x, y, z, out} (the world point at the frame centre, the zoom, and 1 when the skin outside may show). */
function lcBCamera(G, plan, t, ta) {
  const shots = plan.camera;
  let k = 0;
  while (k + 1 < shots.length && shots[k + 1].go <= t) k++;
  const shot = shots[k];
  if (k === 0 || t >= shot.t) { const v = lcBShotView(G, plan, shot, t, ta); v.out = shot.outside ? 1 : 0; return v; }
  const prev = shots[k - 1];
  const v0 = lcBShotView(G, plan, prev, shot.go, lcBAmbient(plan, shot.go));
  const v1 = lcBShotView(G, plan, shot, shot.t, shot.ta);
  const s = lcBEase((t - shot.go) / (shot.t - shot.go || 1));
  const z = Math.exp(Math.log(v0.z) + (Math.log(v1.z) - Math.log(v0.z)) * s);
  // The skin outside shows only on the way to or from a shot outside it.
  const out = prev.outside || shot.outside ? 1 : 0;
  if (Math.abs(Math.log(v1.z / v0.z)) < 0.12) return {x: v0.x + (v1.x - v0.x) * s, y: v0.y + (v1.y - v0.y) * s, z, out};
  // Zoom about the one world point that sits at the same place on screen in both views.
  const px = (v0.x * v0.z - v1.x * v1.z) / (v0.z - v1.z), py = (v0.y * v0.z - v1.y * v1.z) / (v0.z - v1.z);
  return {x: px - (px - v0.x) * v0.z / z, y: py - (py - v0.y) * v0.z / z, z, out};
}

/** The colour of the inside world at height y: coral skin, violet night, teal spine, magenta brain. */
function lcBSky(G, y) {
  const R = G.R;
  const keys = [[900, '#ec8b70'], [0, '#f3a185'], [-650, '#f6b195'], [-1050, '#8e5aa8'], [-1500, '#34206c'], [-R + 700, '#26175a'], [-R + 150, '#0e4d57'], [-R - 560, '#127174'], [-R - 1300, '#0f5a62'], [-R - 1650, '#6a1a5d'], [-R - 2300, '#8a2072'], [-R - 3300, '#4a0d40']];
  if (y >= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (y >= keys[i][0]) return lcBMix(keys[i - 1][1], keys[i][1], (keys[i - 1][0] - y) / (keys[i - 1][0] - keys[i][0]));
  return keys[keys.length - 1][1];
}

/** Fills a ribbon along route points [i0, i1] with a width per point. */
function lcBRibbon(ctx, pts, i0, i1, width) {
  const L = [], Rt = [];
  for (let i = i0; i <= i1; i++) {
    const a = pts[Math.max(i0, i - 1)], b = pts[Math.min(i1, i + 1)];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const len = Math.hypot(nx, ny) || 1;
    nx /= len; ny /= len;
    const w = width(pts[i]) / 2;
    L.push([pts[i][0] + nx * w, pts[i][1] + ny * w]);
    Rt.push([pts[i][0] - nx * w, pts[i][1] - ny * w]);
  }
  ctx.beginPath();
  ctx.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i < L.length; i++) ctx.lineTo(L[i][0], L[i][1]);
  for (let i = Rt.length - 1; i >= 0; i--) ctx.lineTo(Rt[i][0], Rt[i][1]);
  ctx.closePath();
}

function lcBLine(ctx, pts, i0, i1) {
  ctx.beginPath();
  ctx.moveTo(pts[i0][0], pts[i0][1]);
  for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(pts[i][0], pts[i][1]);
}

function lcBBlob(ctx, x, y, r, fill, shade, light) {
  ctx.fillStyle = shade;
  ctx.beginPath(); ctx.arc(x + r * 0.12, y + r * 0.14, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  if (light) {
    ctx.fillStyle = light;
    ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.38, r * 0.34, r * 0.22, -0.6, 0, Math.PI * 2); ctx.fill();
  }
}

function lcBSkin(ctx, G, plan, t, ta) {
  // Tissue in soft bands, lighter fibres, the background cells.
  const bands = [[420, '#ee9579'], [620, '#e98a6f'], [860, '#e27f66']];
  for (let b = 0; b < bands.length; b++) {
    ctx.fillStyle = bands[b][1];
    ctx.beginPath(); ctx.moveTo(-1500, 1500);
    for (let x = -1500; x <= 1500; x += 60) ctx.lineTo(x, bands[b][0] + Math.sin(x / 260 + b * 1.7) * 46);
    ctx.lineTo(1500, 1500); ctx.closePath(); ctx.fill();
  }
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(252,206,186,0.55)';
  ctx.lineWidth = 16;
  for (let f = 0; f < 7; f++) {
    ctx.beginPath();
    const y0 = -820 + f * 170;
    for (let x = -1300; x <= 1300; x += 50) {
      const y = y0 + Math.sin(x / 300 + f * 2.1 + ta * 0.4) * 34;
      if (x === -1300) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (let i = 0; i < G.cells.length; i++) {
    const c = G.cells[i], bob = Math.sin(ta * 1.3 + c[3] * 6) * 5;
    lcBBlob(ctx, c[0], c[1] + bob, c[2], '#f8bea5', '#eb9a80', 'rgba(255,226,212,0.7)');
    ctx.fillStyle = '#f0a189';
    ctx.beginPath(); ctx.arc(c[0] + c[2] * 0.15, c[1] + bob + c[2] * 0.1, c[2] * 0.32, 0, Math.PI * 2); ctx.fill();
  }
  // The nerve ending: violet branches round the bite, the fibre leaving upward.
  ctx.strokeStyle = '#6a4bd0';
  const branches = [[-0.5, 230], [0.25, 260], [1.05, 210], [2.0, 250], [2.7, 230], [3.5, 200]];
  for (let i = 0; i < branches.length; i++) {
    const a = branches[i][0] + Math.PI / 2, L = branches[i][1], w = Math.sin(ta * 1.1 + i) * 0.08;
    const ex = Math.cos(a + w) * L, ey = Math.sin(a + w) * L;
    ctx.lineWidth = 22;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(Math.cos(a - 0.4) * L * 0.6, Math.sin(a - 0.4) * L * 0.6, ex, ey); ctx.stroke();
    ctx.fillStyle = '#8b70f0';
    ctx.beginPath(); ctx.arc(ex, ey, 20, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#7656e0';
  ctx.beginPath(); ctx.arc(0, 0, 46, 0, Math.PI * 2); ctx.fill();
  // Mast cells: they appear (plan.cells) and squeeze as they let out histamine.
  const count = Math.round(lcBKeys(plan.cells, t, 0));
  for (let i = 0; i < Math.min(count, G.mast.length); i++) {
    const m = G.mast[i];
    let born = -1;
    for (const k of plan.cells || []) if (k.v > i) { born = k.t + (i - (k.from || 0)) * 0.12; break; }
    const grow = born < 0 ? 1 : lcBBack((t - born) / 0.45);
    let squeeze = 0;
    for (const ch of plan.chems || []) if (ch.from === 'cells') { const ti = ch.t + ((i % ch.count) / ch.count) * ch.dur * 0.5; squeeze = Math.max(squeeze, Math.exp(-Math.pow((t - ti - 0.08) / 0.12, 2))); }
    const r = m[2] * grow, sx = 1 + squeeze * 0.14, sy = 1 - squeeze * 0.12;
    if (r <= 0.5) continue;
    ctx.save();
    ctx.translate(m[0], m[1] + Math.sin(ta * 1.7 + i) * 4);
    ctx.scale(sx, sy);
    lcBBlob(ctx, 0, 0, r, '#ffd0bb', '#f09b84', 'rgba(255,240,230,0.85)');
    ctx.fillStyle = '#f2a08a';
    ctx.beginPath(); ctx.arc(r * 0.1, r * 0.08, r * 0.36, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e0705a';
    for (let g = 0; g < 9; g++) {
      const a = g * 2.4 + i, rr = r * (0.5 + 0.3 * lcBHash(g + i * 9));
      ctx.beginPath(); ctx.arc(Math.cos(a) * rr * 0.9, Math.sin(a) * rr * 0.9, r * 0.09, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

function lcBRoad(ctx, G, view, z) {
  const pts = G.main, R = G.R;
  // Cool specks in the violet night.
  const y0 = Math.max(view.y0, -R + 200), y1 = Math.min(view.y1, -1000);
  if (y1 > y0) {
    const T = 420;
    for (let ty = Math.floor(y0 / T); ty <= Math.floor(y1 / T); ty++) for (let tx = Math.floor(view.x0 / T); tx <= Math.floor(view.x1 / T); tx++) for (let k = 0; k < 3; k++) {
      const h = lcBHash(tx * 31.7 + ty * 57.3 + k * 13.1), x = (tx + lcBHash(h * 91 + k)) * T, y = (ty + lcBHash(h * 37 + 2 + k)) * T;
      if (Math.abs(x - 180 * Math.sin(-y / 760)) < 160) continue;
      ctx.fillStyle = 'rgba(178,160,255,' + (0.25 + 0.35 * h) + ')';
      ctx.beginPath(); ctx.arc(x, y, 3 + h * 6, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Far away the road thickens so it still reads on a phone.
  const far = Math.max(1, Math.pow(0.45 / z, 0.75));
  const width = (p) => (44 + 150 * lcBSmooth(-300, -900, p[1]) * (1 - lcBSmooth(-R + 260, -R, p[1]) * 0.55)) * (1 + (far - 1) * lcBSmooth(-700, -1300, p[1]) * (1 - lcBSmooth(-R + 600, -R + 250, p[1])));
  // A soft shadow to one side, the road, its lit edges, the centre dashes.
  ctx.save(); ctx.translate(14, 16);
  lcBRibbon(ctx, pts, 1, G.gate, width); ctx.fillStyle = 'rgba(20,10,50,0.35)'; ctx.fill();
  ctx.restore();
  lcBRibbon(ctx, pts, 1, G.gate, width); ctx.fillStyle = '#4c3299'; ctx.fill();
  ctx.lineWidth = 7; ctx.strokeStyle = '#8f76ee'; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.save();
  ctx.setLineDash([46, 58]); ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(176,160,255,0.6)'; ctx.lineCap = 'round';
  lcBLine(ctx, pts, G.roadStart + 3, G.roadEnd - 3); ctx.stroke();
  ctx.restore();
  // Roadside markers, cool and small.
  for (let i = G.roadStart + 4; i < G.roadEnd - 2; i += 6) {
    const p = pts[i], side = (i / 6) % 2 < 1 ? -1 : 1;
    ctx.fillStyle = '#2d1e64';
    ctx.fillRect(p[0] + side * 150 - 4, p[1] - 30, 8, 34);
    ctx.fillStyle = '#7d67e6';
    ctx.beginPath(); ctx.arc(p[0] + side * 150, p[1] - 34, 11, 0, Math.PI * 2); ctx.fill();
  }
}

/** The spine: a column of vertebrae round the cable, the switchboard set in it. */
function lcBColumn(ctx, G) {
  const R = G.R;
  for (let y = -R + 520; y > -R - 1760; y -= 240) {
    if (y < -R - 10 && y > -R - 1110) continue;
    ctx.fillStyle = 'rgba(4,36,40,0.35)';
    ctx.beginPath(); ctx.ellipse(16, y + 16, 250, 92, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d9c6a6';
    ctx.beginPath(); ctx.moveTo(-230, y - 20); ctx.lineTo(-420, y - 70); ctx.lineTo(-430, y - 20); ctx.lineTo(-230, y + 30); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(230, y - 20); ctx.lineTo(420, y - 70); ctx.lineTo(430, y - 20); ctx.lineTo(230, y + 30); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f1e3c8'; ctx.beginPath(); ctx.ellipse(0, y, 250, 92, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,250,238,0.8)'; ctx.beginPath(); ctx.ellipse(-90, y - 40, 110, 28, -0.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e7a0ae'; ctx.beginPath(); ctx.ellipse(0, y + 120, 200, 26, 0, 0, Math.PI * 2); ctx.fill();
  }
}

/** The patch of skin at the start of the side line, and the giant nails that rake it (plan.nails). */
function lcBSite(ctx, G, plan, t) {
  const x = G.site[0], y = G.site[1];
  const rr = (X, Y, w, h, r) => { ctx.beginPath(); ctx.moveTo(X + r, Y); ctx.arcTo(X + w, Y, X + w, Y + h, r); ctx.arcTo(X + w, Y + h, X, Y + h, r); ctx.arcTo(X, Y + h, X, Y, r); ctx.arcTo(X, Y, X + w, Y, r); ctx.closePath(); };
  ctx.fillStyle = 'rgba(4,36,40,0.35)'; rr(x - 560, y - 210, 1160, 560, 90); ctx.fill();
  ctx.fillStyle = '#f2a990'; rr(x - 580, y - 230, 1160, 560, 90); ctx.fill();
  ctx.fillStyle = '#f7c2ad'; rr(x - 580, y - 230, 1160, 90, 60); ctx.fill();
  ctx.fillStyle = '#e8907a'; ctx.beginPath(); ctx.ellipse(x - 200, y + 120, 150, 70, 0, 0, Math.PI * 2); ctx.ellipse(x + 260, y + 170, 120, 60, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#bfe3e4'; ctx.lineWidth = 22; ctx.lineCap = 'round';
  for (const a of [-0.9, -0.3, 0.3, 0.9]) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(a) * 260, y - Math.cos(a) * 190); ctx.stroke(); }
  for (const n of plan.nails || []) {
    if (t < n.t - 0.4 || t > n.t + n.dur + 0.5) continue;
    const inA = lcBEase((t - n.t + 0.4) / 0.4), outA = lcBEase((t - n.t - n.dur) / 0.5), come = inA * (1 - outA);
    const strokes = Math.max(1, Math.round(n.dur / 0.38)), q = lcBClamp((t - n.t) / n.dur) * strokes, k = Math.min(strokes - 1, Math.floor(q)), f = q - Math.floor(q);
    const sweep = t < n.t ? -1 : t > n.t + n.dur ? 1 : (k % 2 ? 1 - 2 * lcBEase(f) : -1 + 2 * lcBEase(f));
    // Rake marks fade where the nails have been.
    ctx.strokeStyle = 'rgba(255,236,228,' + (0.85 * lcBClamp((t - n.t) / 0.3) * (1 - lcBClamp((t - n.t - n.dur - 0.8) / 1))) + ')'; ctx.lineWidth = 14;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x - 430, y - 150 + i * 62); ctx.quadraticCurveTo(x, y - 120 + i * 62, x + 430, y - 160 + i * 62); ctx.stroke(); }
    ctx.save(); ctx.translate(x + sweep * 380, y - 170 - (1 - come) * 900); ctx.rotate(-0.25 + sweep * 0.08);
    for (let i = 0; i < 3; i++) {
      const fx = -140 + i * 130, len = 900 - Math.abs(i - 1) * 90;
      ctx.fillStyle = '#c98466'; rr(fx - 52 + 14, -len + 14, 118, len, 58); ctx.fill();
      ctx.fillStyle = '#e9b08f'; rr(fx - 58, -len, 118, len, 58); ctx.fill();
      ctx.fillStyle = '#f6d3bd'; rr(fx - 46, -len + 40, 30, len - 120, 15); ctx.fill();
      ctx.fillStyle = '#fbe3dc'; rr(fx - 44, -150, 92, 140, 44); ctx.fill();
      ctx.fillStyle = '#ffffff'; rr(fx - 44, -40, 92, 34, 17); ctx.fill();
    }
    ctx.restore();
    // Each stroke flashes white at the nerve ending.
    const flash = Math.exp(-Math.pow((f - 0.5) / 0.18, 2)) * come * (t >= n.t && t <= n.t + n.dur ? 1 : 0);
    if (flash > 0.02) { const g = ctx.createRadialGradient(x, y, 10, x, y, 260); g.addColorStop(0, 'rgba(255,255,255,' + flash + ')'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 260, 0, Math.PI * 2); ctx.fill(); }
  }
}

/** The leg round the road: ankle, knee and hip as landmarks, named when the camera is far. */
function lcBLeg(ctx, G, z) {
  const R = G.R, y0 = -900, y1 = -R + 200;
  const hw = (y) => { const u = (y0 - y) / (y0 - y1); return 620 + 520 * Math.sin(Math.min(1, u * 2.2) * Math.PI / 2) - 200 * Math.exp(-Math.pow((u - 0.45) / 0.08, 2)) + 900 * Math.pow(Math.max(0, u - 0.5) / 0.5, 1.6); };
  const cxAt = (y) => 180 * Math.sin(-y / 760) * 0.5;
  ctx.beginPath();
  for (let y = y0; y >= y1; y -= 150) ctx.lineTo(cxAt(y) - hw(y), y);
  for (let y = y1; y <= y0; y += 150) ctx.lineTo(cxAt(y) + hw(y), y);
  ctx.closePath();
  ctx.fillStyle = '#33206f'; ctx.fill();
  ctx.lineWidth = 40; ctx.strokeStyle = 'rgba(120,96,230,0.45)'; ctx.stroke();
  const road = (u) => -400 - u * (R - 400);
  // Ankle bone, kneecap, hip.
  ctx.fillStyle = '#5a45bf';
  ctx.beginPath(); ctx.arc(-380, road(0.04), 150, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-520, road(0.45), 230, 300, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-900, road(0.93), 560, 300, -0.3, 0, Math.PI * 2); ctx.fill();
  if (z < 0.4) {
    const a = 1 - lcBSmooth(0.25, 0.4, z), size = Math.round(46 / z);
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#d8ceff'; ctx.font = '800 ' + size + 'px sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText('ankle', -600, road(0.04)); ctx.fillText('knee', -800, road(0.45)); ctx.fillText('hip', -1500, road(0.93));
    ctx.restore();
  }
}

function lcBSpine(ctx, G, plan, t, ta) {
  const P = G.panel, R = G.R, jx = G.spine[0], jy = G.spine[1];
  // The side line (pain) in from the right, under the panel.
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(5,40,45,0.4)'; ctx.lineWidth = 46;
  ctx.save(); ctx.translate(10, 12); lcBLine(ctx, G.side, 0, G.side.length - 1); ctx.stroke(); ctx.restore();
  ctx.strokeStyle = '#bfe3e4'; ctx.lineWidth = 40;
  lcBLine(ctx, G.side, 0, G.side.length - 1); ctx.stroke();
  // The cable up to the brain.
  ctx.strokeStyle = '#3aa7a3'; ctx.lineWidth = 64;
  lcBLine(ctx, G.main, G.jack, G.main.length - 1); ctx.stroke();
  ctx.strokeStyle = '#6fd6cd'; ctx.lineWidth = 20;
  ctx.beginPath(); ctx.moveTo(-14, jy); ctx.lineTo(-14, G.main[G.main.length - 1][1]); ctx.stroke();
  // The panel: shadow, body lit from the top left, inner face.
  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
  ctx.fillStyle = 'rgba(4,36,40,0.45)'; rr(P.x + 22, P.y + 26, P.w, P.h, 70); ctx.fill();
  const g = ctx.createLinearGradient(P.x, P.y, P.x + P.w, P.y + P.h);
  g.addColorStop(0, '#24b3a8'); g.addColorStop(1, '#108078');
  ctx.fillStyle = g; rr(P.x, P.y, P.w, P.h, 70); ctx.fill();
  ctx.fillStyle = '#0b5a5e'; rr(P.x + 48, P.y + 48, P.w - 96, P.h - 96, 44); ctx.fill();
  // The cable inside from the gate to the jack.
  ctx.strokeStyle = '#4c3299'; ctx.lineWidth = 50;
  ctx.beginPath(); ctx.moveTo(0, -R - 40); ctx.lineTo(jx, jy); ctx.stroke();
  // Sockets light one by one (plan.sockets).
  const lit = lcBKeys(plan.sockets, t, 0);
  let n = 0;
  for (let row = 0; row < 5; row++) for (let col = 0; col < 4; col++) {
    const sx = P.x + 150 + col * 187, sy = P.y + 150 + row * 172;
    if (Math.abs(sx - jx) < 190 && Math.abs(sy - jy) < 130) continue;
    // Sockets light in a scattered order: the nth lights at rank (7n mod 18).
    const on = lcBClamp(lit - (n * 7) % 18);
    n++;
    ctx.fillStyle = '#06343a';
    ctx.beginPath(); ctx.arc(sx, sy, 34, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 8; ctx.strokeStyle = '#2aa59c'; ctx.stroke();
    if (on > 0) {
      const flick = 0.85 + 0.15 * Math.sin(ta * 5 + row * 2 + col);
      ctx.fillStyle = lcBA('#7ff5e6', on * flick);
      ctx.beginPath(); ctx.arc(sx, sy, 22, 0, Math.PI * 2); ctx.fill();
      const halo = ctx.createRadialGradient(sx, sy, 10, sx, sy, 80);
      halo.addColorStop(0, lcBA('#7ff5e6', 0.45 * on)); halo.addColorStop(1, 'rgba(127,245,230,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(sx, sy, 80, 0, Math.PI * 2); ctx.fill();
    }
  }
  // The jack.
  ctx.fillStyle = '#e9fbf8'; ctx.beginPath(); ctx.arc(jx, jy, 84, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0a4b50'; ctx.beginPath(); ctx.arc(jx, jy, 56, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#13706f'; ctx.beginPath(); ctx.arc(jx, jy, 30, 0, Math.PI * 2); ctx.fill();
}

function lcBBrain(ctx, G, plan, t, ta) {
  const bx = G.brain[0], by = G.brain[1];
  const bloom = lcBKeys(plan.bloom, t, 0);
  if (bloom > 0.01) {
    const r = 420 + 700 * bloom;
    const g = ctx.createRadialGradient(bx, by + 40, 40, bx, by + 40, r);
    g.addColorStop(0, lcBA('#ffd36b', 0.75 * bloom)); g.addColorStop(0.45, lcBA('#ff6fb7', 0.4 * bloom)); g.addColorStop(1, 'rgba(255,111,183,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx, by + 40, r, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(bx, by + 40); ctx.rotate(ta * 0.15);
    ctx.fillStyle = lcBA('#ffe39a', 0.28 * bloom);
    for (let i = 0; i < 14; i++) {
      ctx.rotate(Math.PI * 2 / 14);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-40, -r * 1.05); ctx.lineTo(40, -r * 1.05); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  // Stem into the cable.
  ctx.fillStyle = '#c4468f';
  ctx.beginPath(); ctx.moveTo(bx - 60, by + 200); ctx.lineTo(bx + 60, by + 200); ctx.lineTo(bx + 44, by + 380); ctx.lineTo(bx - 44, by + 380); ctx.closePath(); ctx.fill();
  // Brain: lobes round an ellipse, shaded from the top left.
  const shape = (ox, oy, s) => {
    ctx.beginPath();
    ctx.ellipse(bx + ox, by + oy, 400 * s, 270 * s, 0, 0, Math.PI * 2);
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2, x = bx + ox + Math.cos(a) * 360 * s, y = by + oy + Math.sin(a) * 230 * s;
      ctx.moveTo(x + 120 * s, y); ctx.arc(x, y, 120 * s, 0, Math.PI * 2);
    }
  };
  const glow = 0.25 * bloom;
  shape(24, 30, 1); ctx.fillStyle = '#9c2f74'; ctx.fill('nonzero');
  shape(0, 0, 1); ctx.fillStyle = lcBMix('#e2609f', '#ff9fcb', glow); ctx.fill('nonzero');
  ctx.save(); shape(0, 0, 1); ctx.clip();
  ctx.fillStyle = lcBA('#ffc1df', 0.6); ctx.beginPath(); ctx.ellipse(bx - 170, by - 170, 260, 130, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.lineCap = 'round'; ctx.strokeStyle = lcBA('#b23d84', 0.85); ctx.lineWidth = 16;
  ctx.beginPath(); ctx.moveTo(bx, by - 330); ctx.bezierCurveTo(bx - 30, by - 150, bx + 30, by + 80, bx, by + 300); ctx.stroke();
  ctx.strokeStyle = lcBA('#f7a7d0', 0.9); ctx.lineWidth = 12;
  const folds = [[-300, -120, -150, -40, -260, 60], [-260, 120, -120, 40, -60, 170], [-120, -250, -40, -120, -170, -60], [300, -120, 150, -40, 260, 60], [260, 120, 120, 40, 60, 170], [120, -250, 40, -120, 170, -60]];
  for (const f of folds) { ctx.beginPath(); ctx.moveTo(bx + f[0], by + f[1]); ctx.quadraticCurveTo(bx + f[2], by + f[3], bx + f[4], by + f[5]); ctx.stroke(); }
  // The reward centre: a gold cluster that brightens with the bloom.
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + ta * 0.6, r = 50 + 8 * Math.sin(ta * 3 + i);
    ctx.fillStyle = lcBMix('#e8a93a', '#fff2b8', bloom);
    ctx.beginPath(); ctx.arc(bx + Math.cos(a) * r, by + 40 + Math.sin(a) * r * 0.7, 20 + 12 * bloom, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = lcBMix('#f5b942', '#ffffff', bloom * 0.7);
  ctx.beginPath(); ctx.arc(bx, by + 40, 34 + 16 * bloom, 0, Math.PI * 2); ctx.fill();
}

function lcBChems(ctx, G, plan, t, ta) {
  for (let c = 0; c < (plan.chems || []).length; c++) {
    const ch = plan.chems[c];
    if (t < ch.t || t > ch.t + ch.dur + 0.6) continue;
    for (let i = 0; i < ch.count; i++) {
      const ti = ch.t + (i / ch.count) * ch.dur * 0.5, tr = ch.dur * 0.6, p = (t - ti) / tr;
      if (p <= 0 || p >= 1.15) continue;
      let sx, sy;
      if (ch.from === 'cells') { const m = G.mast[i % G.mast.length]; sx = m[0]; sy = m[1]; } else { sx = ch.from[0] + (lcBHash(i + c * 50) - 0.5) * ch.spread; sy = ch.from[1] + (lcBHash(i * 3 + c) - 0.5) * ch.spread * 0.4; }
      const tx = ch.to[0] + (lcBHash(i * 7 + c) - 0.5) * 90, ty = ch.to[1] + (lcBHash(i * 11 + c) - 0.5) * 60;
      const bend = (lcBHash(i * 13 + c) - 0.5) * 0.8;
      const mx = (sx + tx) / 2 - (ty - sy) * bend, my = (sy + ty) / 2 + (tx - sx) * bend;
      const s = lcBEase(Math.min(1, p)), u = 1 - s;
      const x = u * u * sx + 2 * u * s * mx + s * s * tx, y = u * u * sy + 2 * u * s * my + s * s * ty;
      const a = Math.min(1, p * 6) * (1 - lcBSmooth(0.85, 1.15, p));
      const wob = Math.sin(ta * 9 + i * 2) * 0.12;
      if (ch.shape === 'drop') {
        const dx = 2 * u * (mx - sx) + 2 * s * (tx - mx), dy = 2 * u * (my - sy) + 2 * s * (ty - my);
        const ang = Math.atan2(dy, dx) - Math.PI / 2, r = ch.size;
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.globalAlpha = a;
        ctx.fillStyle = lcBA(ch.color, 0.35); ctx.beginPath(); ctx.arc(0, 0, r * 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = ch.color;
        ctx.beginPath(); ctx.moveTo(0, -r * 2.1); ctx.bezierCurveTo(r * 0.9, -r * 0.8, r * 1.1, r * 0.2, 0, r); ctx.bezierCurveTo(-r * 1.1, r * 0.2, -r * 0.9, -r * 0.8, 0, -r * 2.1); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.1, r * 0.25, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      } else {
        const r = ch.size * (1 + wob) * (0.6 + 0.4 * Math.min(1, p * 3));
        ctx.globalAlpha = a;
        ctx.fillStyle = lcBA(ch.color, 0.3); ctx.beginPath(); ctx.arc(x, y, r * 2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = ch.color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
  ctx.globalAlpha = 1;
}

function lcBWalkers(ctx, G, plan, t) {
  for (const w of plan.walkers || []) {
    if (t < w.t - 0.01 || t > w.t + w.dur + 0.01) continue;
    const s = (t - w.t) / w.dur, d = w.d0 + (w.d1 - w.d0) * s;
    const p = lcBAt(G.main, G.mainC, d), q = lcBAt(G.main, G.mainC, d + 20);
    const ang = Math.atan2(q[1] - p[1], q[0] - p[0]) + Math.PI / 2;
    const phase = d / 46, swing = Math.sin(phase), bob = (1 - Math.cos(2 * phase)) * 3;
    const a = Math.min(1, s * 8, (1 - s) * 8);
    ctx.save(); ctx.translate(p[0] + 40, p[1]); ctx.rotate(ang); ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(15,8,40,0.4)'; ctx.beginPath(); ctx.ellipse(8, 10, 46, 22, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineCap = 'round';
    // Legs, then body, arms and head (seen from behind, walking up the road).
    ctx.strokeStyle = '#2a2350'; ctx.lineWidth = 18;
    ctx.beginPath(); ctx.moveTo(-12, -40 - bob); ctx.lineTo(-14, -2 + swing * 22); ctx.moveTo(12, -40 - bob); ctx.lineTo(14, -2 - swing * 22); ctx.stroke();
    ctx.fillStyle = '#58c7f0';
    ctx.beginPath(); ctx.ellipse(0, -78 - bob, 34, 46, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3aa3d0'; ctx.beginPath(); ctx.ellipse(10, -74 - bob, 20, 40, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#58c7f0'; ctx.lineWidth = 15;
    ctx.beginPath(); ctx.moveTo(-28, -100 - bob); ctx.lineTo(-36, -60 - bob - swing * 18); ctx.moveTo(28, -100 - bob); ctx.lineTo(36, -60 - bob + swing * 18); ctx.stroke();
    ctx.fillStyle = '#c98b62'; ctx.beginPath(); ctx.arc(0, -138 - bob, 27, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a2a22'; ctx.beginPath(); ctx.arc(0, -142 - bob, 26, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function lcBClock(ctx, plan, t) {
  const c = plan.clock;
  if (!c || t < c.t || t > c.out + 0.4) return;
  const s = lcBBack((t - c.t) / 0.4) * (1 - lcBEase((t - c.out) / 0.4));
  if (s <= 0.01) return;
  ctx.save(); ctx.translate(c.x, c.y); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(4,30,34,0.4)'; ctx.beginPath(); ctx.arc(10, 12, c.r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0b5d61'; ctx.fillRect(-18, -c.r - 34, 36, 30); ctx.fillRect(-30, -c.r - 44, 60, 16);
  ctx.fillStyle = '#f5fbfb'; ctx.beginPath(); ctx.arc(0, 0, c.r, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 16; ctx.strokeStyle = '#0b5d61'; ctx.stroke();
  ctx.fillStyle = '#0b5d61';
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; ctx.beginPath(); ctx.arc(Math.sin(a) * c.r * 0.78, -Math.cos(a) * c.r * 0.78, i % 3 ? 5 : 9, 0, Math.PI * 2); ctx.fill(); }
  let step = 0;
  for (const tk of c.ticks) step += lcBBack((t - tk) / 0.18);
  const ding = c.ding ? lcBClamp((t - c.ding) / 0.6) : 0;
  if (ding > 0 && ding < 1) {
    ctx.strokeStyle = lcBA('#ffd36b', 1 - ding); ctx.lineWidth = 14;
    ctx.beginPath(); ctx.arc(0, 0, c.r * (1 + ding * 0.9), 0, Math.PI * 2); ctx.stroke();
  }
  // The wedge the hand has swept, then the hand.
  const ang = step / 12 * Math.PI * 2;
  if (step > 0.01) {
    ctx.fillStyle = lcBA(ding > 0 ? '#ffd36b' : '#7ff5e6', 0.6);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, c.r * 0.66, -Math.PI / 2, -Math.PI / 2 + ang); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = '#0a3f44'; ctx.lineWidth = 12; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.sin(ang) * c.r * 0.7, -Math.cos(ang) * c.r * 0.7); ctx.stroke();
  ctx.fillStyle = '#0a3f44'; ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function lcBMouse(ctx, m, t, ta) {
  if (t < m.t || t > m.out + 0.4) return;
  const s = lcBBack((t - m.t) / 0.45) * (1 - lcBEase((t - m.out) / 0.35));
  if (s <= 0.01) return;
  ctx.save(); ctx.translate(m.x, m.y); ctx.scale(s * m.size, s * m.size);
  ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.arc(8, 10, 120, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fdf8f2'; ctx.beginPath(); ctx.arc(0, 0, 120, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 12; ctx.strokeStyle = m.ring; ctx.stroke();
  const twitch = Math.sin(ta * 14) * 0.06 * lcBEase((Math.sin(ta * 1.7) - 0.5) / 0.4);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#f3a9b6'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(-52, 22); ctx.bezierCurveTo(-110, 30, -95, 75, -60, 70); ctx.stroke();
  ctx.fillStyle = '#d9d1cb'; ctx.beginPath(); ctx.ellipse(-2, 18, 62, 40, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#efe9e4'; ctx.beginPath(); ctx.ellipse(-8, 10, 58, 36, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.translate(46, -6); ctx.rotate(twitch);
  ctx.fillStyle = '#efe9e4'; ctx.beginPath(); ctx.ellipse(10, 4, 36, 28, 0.25, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f5b5c0'; ctx.beginPath(); ctx.arc(-6, -26, 20, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#efe9e4'; ctx.beginPath(); ctx.arc(-6, -26, 20, Math.PI * 0.1, Math.PI * 0.9, true); ctx.fill();
  ctx.fillStyle = '#f5b5c0'; ctx.beginPath(); ctx.arc(-6, -26, 12, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2b2b2b'; ctx.beginPath(); ctx.arc(16, -2, 5.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f08fa0'; ctx.beginPath(); ctx.arc(44, 10, 7, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(120,110,105,0.6)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(40, 14); ctx.lineTo(70, 6); ctx.moveTo(40, 16); ctx.lineTo(70, 22); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#f3a9b6'; ctx.beginPath(); ctx.ellipse(20, 54, 12, 6, 0, 0, Math.PI * 2); ctx.ellipse(-30, 54, 12, 6, 0, 0, Math.PI * 2); ctx.fill();
  if (m.person !== null && t >= m.person) {
    // "Scientists think we're the same": a person beside the mouse, with an approximately-equal sign.
    const k = lcBBack((t - m.person) / 0.45);
    ctx.save(); ctx.translate(300, 0); ctx.scale(k, k);
    ctx.fillStyle = '#fdf8f2'; ctx.font = '900 70px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('≈', -150, 0);
    ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.arc(8, 10, 120, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fdf8f2'; ctx.beginPath(); ctx.arc(0, 0, 120, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 12; ctx.strokeStyle = m.ring; ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, 114, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#5b8def'; ctx.beginPath(); ctx.ellipse(0, 110, 80, 70, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e0a882'; ctx.beginPath(); ctx.arc(0, -10, 46, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a2a22'; ctx.beginPath(); ctx.arc(0, -18, 48, Math.PI * 1.02, Math.PI * 1.98); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2b2220'; ctx.beginPath(); ctx.arc(-15, -6, 5, 0, Math.PI * 2); ctx.arc(15, -6, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a3b2e'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 8, 12, 0.3, Math.PI - 0.3); ctx.stroke();
    ctx.restore(); ctx.restore();
  }
  ctx.restore();
}

/** A station icon on the loop: the spark, a scratch, pain, a calming drop. */
function lcBIcon(ctx, kind, x, y, r, on) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(3,30,34,0.35)'; ctx.beginPath(); ctx.arc(6, 8, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = lcBMix('#0d6a6c', '#16938f', on); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 8; ctx.strokeStyle = lcBMix('#2fb5ad', '#d6fffa', on); ctx.stroke();
  ctx.lineCap = 'round';
  if (kind === 'itch') {
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, r * 0.75);
    g.addColorStop(0, '#ffd2c4'); g.addColorStop(1, 'rgba(255,210,196,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 0.75, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff4b3e'; ctx.beginPath(); ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'scratch') {
    // Three fingertips, nails down, tilted as they rake.
    ctx.rotate(-0.35);
    for (let i = -1; i <= 1; i++) {
      const fx = i * r * 0.26, fw = r * 0.22, top = -r * 0.6 + Math.abs(i) * r * 0.08, bot = r * 0.42;
      ctx.fillStyle = '#f2a990'; ctx.beginPath(); ctx.moveTo(fx - fw / 2, top); ctx.lineTo(fx + fw / 2, top); ctx.lineTo(fx + fw / 2, bot - fw / 2); ctx.arc(fx, bot - fw / 2, fw / 2, 0, Math.PI); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fde8de'; ctx.beginPath(); ctx.ellipse(fx, bot - fw * 0.55, fw * 0.36, fw * 0.48, 0, 0, Math.PI * 2); ctx.fill();
    }
  } else if (kind === 'pain') {
    ctx.fillStyle = '#ffffff'; ctx.beginPath();
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, rr = i % 2 ? r * 0.25 : r * 0.58; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
  } else {
    const s = r * 0.26;
    ctx.fillStyle = '#6ec6ff'; ctx.beginPath(); ctx.moveTo(0, -s * 2.1); ctx.bezierCurveTo(s * 0.9, -s * 0.8, s * 1.1, s * 0.4, 0, s * 1.2); ctx.bezierCurveTo(-s * 1.1, s * 0.4, -s * 0.9, -s * 0.8, 0, -s * 2.1); ctx.fill();
  }
  ctx.restore();
}

function lcBLoop(ctx, G, plan, t) {
  const L = plan.loop;
  if (!L || t < L.t || t > L.out + 0.4) return;
  const cx = G.spine[0], cy = G.spine[1], R = L.r, a0 = -Math.PI / 4, k = R / 360;
  const fade = 1 - lcBEase((t - L.out) / 0.4), draw = lcBEase((t - L.t) / 0.5);
  ctx.globalAlpha = fade;
  // A dark disc inside the ring quiets the switchboard so the loop reads first.
  ctx.fillStyle = 'rgba(4,34,40,' + (0.55 * draw) + ')'; ctx.beginPath(); ctx.arc(cx, cy, R + 30, 0, Math.PI * 2); ctx.fill();
  // The ring draws on, then a traveller goes round it once, clockwise from the top.
  ctx.lineWidth = 22 * k; ctx.strokeStyle = 'rgba(214,255,250,0.28)';
  ctx.beginPath(); ctx.arc(cx, cy, R, a0, a0 + Math.PI * 2 * draw); ctx.stroke();
  const go = lcBClamp((t - L.t - 0.4) / (L.dur - 0.4));
  const round = go, head = a0 + Math.PI * 2 * round;
  if (go > 0) {
    ctx.lineWidth = 22 * k; ctx.strokeStyle = 'rgba(255,214,196,0.9)'; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, R, Math.max(a0, head - 0.9), head); ctx.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const a = a0 + (i + 0.5) * Math.PI / 2, x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI);
    ctx.fillStyle = 'rgba(214,255,250,' + (0.5 * draw) + ')';
    ctx.beginPath(); ctx.moveTo(-14 * k, -24 * k); ctx.lineTo(16 * k, 0); ctx.lineTo(-14 * k, 24 * k); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  const kinds = ['itch', 'scratch', 'pain', 'calm'];
  for (let i = 0; i < 4; i++) {
    const a = a0 + i * Math.PI / 2, x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
    const reach = i === 0 ? 1 : i / 4, passed = go > 0 && round >= reach - 0.002;
    const at = L.t + 0.4 + (L.dur - 0.4) * reach;
    const bump = Math.exp(-Math.pow((t - at) / 0.18, 2));
    const pop = lcBBack((t - L.t - i * 0.12) / 0.4);
    if (pop <= 0.01) continue;
    const ir = 82 * k * pop * (1 + bump * 0.22);
    // Lit as the traveller reaches it: a ring bursts out from the station.
    const since = t - at;
    if (since > 0 && since < 0.5) { ctx.save(); ctx.globalAlpha = fade * (1 - since / 0.5); ctx.strokeStyle = '#fff3e6'; ctx.lineWidth = 10 * k; ctx.beginPath(); ctx.arc(x, y, ir * (1.1 + since * 1.6), 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
    lcBIcon(ctx, kinds[i], x, y, ir, passed || (i === 0 && go > 0) ? 1 : 0.25);
  }
  if (go > 0 && go < 1 && !L.rider) {
    const x = cx + Math.cos(head) * R, y = cy + Math.sin(head) * R;
    const g = ctx.createRadialGradient(x, y, 4, x, y, 60);
    g.addColorStop(0, 'rgba(255,240,230,1)'); g.addColorStop(1, 'rgba(255,210,196,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 60, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * The itch creature: a small round warm-red character with two eyes and a
 * mouth, wiggling in three quick beats. Self-contained (no other runtime
 * function), so another scene can inline it (ITCH_CRITTER_RUNTIME) and draw
 * it identically. r is its radius in px; face 0–1 fades the face in (0 is
 * the plain spark dot); level dims (below 1) or brightens it; mood is one of
 * happy, trudge, startled, eager, sleep, peek, delight; t is seconds (it
 * drives the wiggle, the feet and the extras).
 */
function lcItchCritter(ctx, x, y, r, mood, t, face, level, glow) {
  if (face === undefined) face = 1;
  // glow: its halo's strength (1 the full spark glow; less where it passes close to a face).
  if (glow === undefined) glow = 1;
  if (level === undefined) level = 1;
  const beat = ((t % 1.4) + 1.4) % 1.4;
  let p = 0;
  for (let i = 0; i < 3; i++) p += Math.exp(-Math.pow((beat - 0.06 - i * 0.17) / 0.06, 2));
  const sleep = mood === 'sleep', lift = level > 1 ? Math.min(1, level - 1) : 0, dim = level < 1 ? 0.7 * (1 - Math.max(0, level)) : 0;
  // Its beats swell it evenly (never a squash) and a trudge bobs it on an eased wave.
  const wig = sleep ? 0 : p, sx = 1 + 0.06 * wig, sy = sx, bob = mood === 'trudge' ? r * 0.05 * (1 - Math.cos(t * 9)) : 0;
  // Mixes nest (a mix of a mix), so a colour may come as #rrggbb or rgb(r,g,b).
  const rgb = (c) => (c[0] === '#' ? [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)] : c.slice(c.indexOf('(') + 1, -1).split(',').map(Number));
  const mix = (a, b, s) => { const A = rgb(a), B = rgb(b); return 'rgb(' + A.map((v, i) => Math.round(v + (B[i] - v) * s)).join(',') + ')'; };
  const body = mix(mix('#ff4b3e', '#7c3a52', dim * 0.75), '#ff7d5c', lift * 0.6), shade = mix(mix('#d8332c', '#5a2a40', dim * 0.75), '#ef5a3f', lift * 0.5);
  const gr = r * (40 / 14) * (1 + 0.15 * lift) * (0.35 + 0.65 * Math.max(0.15, Math.min(1, level)));
  const g = ctx.createRadialGradient(x, y, r * 0.4, x, y, gr);
  g.addColorStop(0, 'rgba(255,210,196,' + (0.95 * glow * Math.max(0.2, Math.min(1, level))) + ')'); g.addColorStop(1, 'rgba(255,210,196,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, gr, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.translate(x, y - bob);
  if (face > 0.01) {
    // Tiny feet, stepping when it trudges.
    const step = mood === 'trudge' ? Math.sin(t * 9) : 0;
    ctx.globalAlpha = face; ctx.fillStyle = shade;
    ctx.beginPath(); ctx.ellipse(-r * 0.38, r * 0.92 - Math.max(0, step) * r * 0.18, r * 0.26, r * 0.15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(r * 0.38, r * 0.92 - Math.max(0, -step) * r * 0.18, r * 0.26, r * 0.15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.scale(sx, sy);
  ctx.fillStyle = shade; ctx.beginPath(); ctx.arc(r * 0.08, r * 0.1, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = body; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  // A light rim, strongest when dimmed, so it reads on the dark road even asleep.
  if (face > 0.01) { ctx.globalAlpha = face * (0.45 + 0.55 * dim / 0.7); ctx.strokeStyle = '#ffd2c4'; ctx.lineWidth = Math.max(2, r * 0.07); ctx.stroke(); ctx.globalAlpha = 1; }
  if (face > 0.01) {
    ctx.globalAlpha = face;
    ctx.fillStyle = 'rgba(255,170,150,0.75)'; ctx.beginPath(); ctx.ellipse(-r * 0.38, -r * 0.48, r * 0.3, r * 0.17, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,140,140,0.55)'; ctx.beginPath(); ctx.arc(-r * 0.58, r * 0.22, r * 0.14, 0, Math.PI * 2); ctx.arc(r * 0.58, r * 0.22, r * 0.14, 0, Math.PI * 2); ctx.fill();
    const ink = '#3a1418', ex = r * 0.33, ey = -r * 0.1, er = r * 0.2;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.5, r * 0.09);
    const open = (cx, big) => {
      const rr = er * (big ? 1.3 : 1);
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(cx, ey, rr * 0.85, rr, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(cx + rr * 0.15, ey + rr * 0.1, rr * (big ? 0.35 : 0.55), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(cx + rr * 0.3, ey - rr * 0.2, rr * 0.18, 0, Math.PI * 2); ctx.fill();
    };
    const shut = (cx, up) => { ctx.beginPath(); if (up) ctx.arc(cx, ey + er * 0.4, er * 0.8, Math.PI * 1.15, Math.PI * 1.85); else ctx.arc(cx, ey - er * 0.3, er * 0.8, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke(); };
    if (mood === 'sleep') { shut(-ex, false); shut(ex, false); }
    else if (mood === 'peek') { shut(-ex, false); open(ex, true); }
    else if (mood === 'delight') { shut(-ex, true); shut(ex, true); }
    else if (mood === 'startled') { open(-ex, true); open(ex, true); }
    else {
      open(-ex, false); open(ex, false);
      if (mood === 'trudge') { ctx.fillStyle = body; ctx.fillRect(-ex - er, ey - er * 1.1, er * 2, er * 0.95); ctx.fillRect(ex - er, ey - er * 1.1, er * 2, er * 0.95); ctx.beginPath(); ctx.moveTo(-ex - er, ey - er * 0.15); ctx.lineTo(-ex + er, ey - er * 0.15); ctx.moveTo(ex - er, ey - er * 0.15); ctx.lineTo(ex + er, ey - er * 0.15); ctx.stroke(); }
    }
    const my = r * 0.38;
    ctx.fillStyle = ink;
    if (mood === 'happy' || mood === 'eager') { ctx.beginPath(); ctx.arc(0, my - r * 0.12, r * 0.28, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke(); }
    else if (mood === 'delight') { ctx.beginPath(); ctx.moveTo(-r * 0.34, my - r * 0.1); ctx.quadraticCurveTo(0, my + r * 0.52, r * 0.34, my - r * 0.1); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#ff9a8a'; ctx.beginPath(); ctx.ellipse(0, my + r * 0.16, r * 0.14, r * 0.08, 0, 0, Math.PI * 2); ctx.fill(); }
    else if (mood === 'startled') { ctx.beginPath(); ctx.ellipse(0, my, r * 0.12, r * 0.16, 0, 0, Math.PI * 2); ctx.fill(); }
    else if (mood === 'trudge') { const o = 0.7 + 0.3 * Math.sin(t * 9); ctx.beginPath(); ctx.ellipse(0, my, r * 0.1, r * 0.12 * o, 0, 0, Math.PI * 2); ctx.fill(); }
    else if (mood === 'sleep') { ctx.beginPath(); ctx.moveTo(-r * 0.12, my); ctx.lineTo(r * 0.12, my); ctx.stroke(); }
    else { ctx.beginPath(); ctx.moveTo(-r * 0.16, my); ctx.quadraticCurveTo(-r * 0.05, my - r * 0.08, 0, my); ctx.quadraticCurveTo(r * 0.05, my + r * 0.08, r * 0.16, my); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  if (face <= 0.01) return;
  ctx.save(); ctx.globalAlpha = face;
  if (mood === 'trudge') {
    // A sweat drop, and puffs of breath behind.
    const d = (t * 1.3) % 1;
    ctx.fillStyle = '#9fdcff'; ctx.beginPath(); const dx = x + r * 0.95, dy = y - r * 0.5 + d * r * 0.6, s = r * 0.16;
    ctx.moveTo(dx, dy - s * 2); ctx.bezierCurveTo(dx + s, dy - s * 0.5, dx + s, dy + s, dx, dy + s); ctx.bezierCurveTo(dx - s, dy + s, dx - s, dy - s * 0.5, dx, dy - s * 2); ctx.fill();
    for (let i = 0; i < 2; i++) { const q = (t * 1.6 + i * 0.5) % 1; ctx.fillStyle = 'rgba(255,240,235,' + (0.7 * (1 - q)) + ')'; ctx.beginPath(); ctx.arc(x - r * (1.1 + q * 0.8), y + r * (0.5 - q * 0.3), r * (0.12 + q * 0.18), 0, Math.PI * 2); ctx.fill(); }
  } else if (mood === 'sleep') {
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#1a1240'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, r * 0.12); ctx.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const q = (t * 0.6 + i / 3) % 1, zx = x + r * (0.8 + q * 0.8), zy = y - r * (0.8 + q * 1.5);
      ctx.globalAlpha = face * Math.min(1, 1.6 * Math.sin(q * Math.PI)); ctx.font = '900 ' + Math.round(Math.max(26, r * (0.6 + q * 0.5))) + 'px sans-serif';
      ctx.strokeText('Z', zx, zy); ctx.fillText('Z', zx, zy);
    }
  } else if (mood === 'delight' || mood === 'startled') {
    ctx.fillStyle = mood === 'delight' ? '#fff3b0' : '#ffffff'; ctx.strokeStyle = '#ffffff'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * 0.1);
    for (let i = 0; i < 4; i++) {
      const a = -Math.PI / 2 + (i - 1.5) * 0.55, d = r * (1.45 + 0.12 * Math.sin(t * 8 + i));
      if (mood === 'startled') { ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 1.25, y + Math.sin(a) * r * 1.25); ctx.lineTo(x + Math.cos(a) * r * 1.6, y + Math.sin(a) * r * 1.6); ctx.stroke(); continue; }
      const sx2 = x + Math.cos(a) * d, sy2 = y + Math.sin(a) * d, k = r * (0.16 + 0.06 * Math.sin(t * 10 + i * 2));
      ctx.beginPath(); ctx.moveTo(sx2, sy2 - k * 2); ctx.lineTo(sx2 + k * 0.5, sy2 - k * 0.5); ctx.lineTo(sx2 + k * 2, sy2); ctx.lineTo(sx2 + k * 0.5, sy2 + k * 0.5); ctx.lineTo(sx2, sy2 + k * 2); ctx.lineTo(sx2 - k * 0.5, sy2 + k * 0.5); ctx.lineTo(sx2 - k * 2, sy2); ctx.lineTo(sx2 - k * 0.5, sy2 - k * 0.5); ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

/** The pulse of a spark: three quick beats, then a rest. */
function lcBPulse(ta) {
  const x = ((ta % 1.4) + 1.4) % 1.4;
  let v = 0;
  for (let i = 0; i < 3; i++) v += Math.exp(-Math.pow((x - 0.05 - i * 0.15) / 0.045, 2));
  return v;
}

function lcBSignal(ctx, x, y, sig, level, ta, z, t, out) {
  if (level <= 0.01) return 0;
  // minPx keeps the creature readable at any zoom; near the ankle shot it hands over to the surface's own spark.
  const m = sig.character && sig.minPx ? (out ? lcBSmooth(0.3, 0.55, z) : 1) : 0;
  // A character signal grows into the itch creature as the camera comes close.
  const c = sig.character ? Math.max(m, lcBSmooth(0.22, 0.55, z)) : 0;
  if (c > 0) {
    let mood = 'happy';
    for (const m of sig.mood || []) if (t >= m.t) mood = m.v;
    // About 85 px across at zoom 1, bigger on close framings so the face reads on a phone.
    const r = Math.max((16 + 26 * c) * sig.size * Math.max(1, Math.min(2.2, z)), m * sig.minPx / 2) * (level > 1 ? 1 + 0.25 * Math.min(1, level - 1) : 1);
    ctx.save(); ctx.globalAlpha = Math.min(1, level / 0.12);
    lcItchCritter(ctx, x, y, r, mood, ta + sig.phase, c, level);
    ctx.restore();
    return r;
  }
  const tone = sig.kind === 'pain' ? ['#ffffff', '#dff4ff'] : sig.kind === 'calm' ? ['#6ec6ff', '#cfeeff'] : ['#ff4b3e', '#ffd2c4'];
  const pulse = sig.pulse ? lcBPulse(ta + sig.phase) : 0;
  const k = sig.size * Math.min(level, 1.6) * (1 + 0.32 * pulse) * Math.max(1, Math.min(1.6, z));
  const jx = sig.pulse ? Math.sin(ta * 31) * 1.2 + Math.sin(ta * 17.3) * 0.8 : 0, jy = sig.pulse ? Math.cos(ta * 27.1) * 1.2 : 0;
  const gr = 40 * k, cr = 14 * k, a = Math.min(1, level);
  const g = ctx.createRadialGradient(x + jx, y + jy, cr * 0.4, x + jx, y + jy, gr);
  g.addColorStop(0, lcBA(tone[1], 0.95 * a)); g.addColorStop(1, lcBA(tone[1], 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x + jx, y + jy, gr, 0, Math.PI * 2); ctx.fill();
  if (sig.kind === 'pain') {
    ctx.strokeStyle = lcBA('#ffffff', 0.5 * a * (1 - (ta * 1.5 % 1))); ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(x, y, gr * (0.6 + (ta * 1.5 % 1)), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = lcBA(tone[0], a); ctx.beginPath(); ctx.arc(x + jx, y + jy, cr, 0, Math.PI * 2); ctx.fill();
  return cr;
}

/** Where a signal riding the loop is: out from its place to the top of the ring, once round, and back. */
function lcBRider(G, plan, sig, t, p) {
  const L = plan.loop;
  if (!L || L.rider !== sig.id || t < L.t || t > L.t + L.dur + 0.4) return p;
  const cx = G.spine[0], cy = G.spine[1], a0 = -Math.PI / 4, top = [cx + Math.cos(a0) * L.r, cy + Math.sin(a0) * L.r];
  if (t < L.t + 0.4) { const s = lcBEase((t - L.t) / 0.4); return [p[0] + (top[0] - p[0]) * s, p[1] + (top[1] - p[1]) * s]; }
  if (t > L.t + L.dur) { const s = lcBEase((t - L.t - L.dur) / 0.4); return [top[0] + (p[0] - top[0]) * s, top[1] + (p[1] - top[1]) * s]; }
  const a = a0 + Math.PI * 2 * lcBClamp((t - L.t - 0.4) / (L.dur - 0.4));
  return [cx + Math.cos(a) * L.r, cy + Math.sin(a) * L.r];
}

function lcBFlag(ctx, x, y, a) {
  ctx.save(); ctx.globalAlpha = a;
  ctx.strokeStyle = '#fdf8f2'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 120); ctx.stroke();
  ctx.font = '800 34px sans-serif'; ctx.textBaseline = 'middle';
  const w = ctx.measureText('you are here').width + 36;
  ctx.fillStyle = '#ffd36b'; ctx.beginPath(); ctx.moveTo(x, y - 120); ctx.lineTo(x + w, y - 120); ctx.lineTo(x + w - 16, y - 95); ctx.lineTo(x + w, y - 70); ctx.lineTo(x, y - 70); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2b1a5c'; ctx.fillText('you are here', x + 14, y - 95);
  ctx.restore();
}

function lcBSignals(ctx, G, plan, t, ta, cam, onlyBite) {
  const W = plan.width, H = plan.height;
  for (const sig of plan.signals || []) {
    if (t < sig.keys[0].t) continue;
    const level = lcBKeys(sig.level, t, 1);
    if (level <= 0.01) continue;
    const at = (u) => lcBRider(G, plan, sig, u, lcBSignalAt(G, sig, u));
    const p = at(t);
    const near = Math.hypot(p[0], p[1]) < 60;
    if (onlyBite && !near) continue;
    // A fast signal leaves a fading trail.
    for (let j = 6; j >= 1; j--) {
      const q = at(t - j * 0.035), dx = (q[0] - p[0]) * cam.z, dy = (q[1] - p[1]) * cam.z;
      if (dx * dx + dy * dy < 36) continue;
      lcBSignal(ctx, (q[0] - cam.x) * cam.z + W / 2, (q[1] - cam.y) * cam.z + H / 2, {kind: sig.kind, size: sig.size * (1 - j * 0.1), pulse: false}, level * 0.3 * (1 - j / 7), ta, cam.z, t);
    }
    const sx = (p[0] - cam.x) * cam.z + W / 2, sy = (p[1] - cam.y) * cam.z + H / 2;
    const r = lcBSignal(ctx, sx, sy, sig, level, ta, cam.z, t, cam.out);
    for (const f of sig.flag || []) if (t >= f.t && t <= f.out + 0.3) lcBFlag(ctx, sx, sy - r - 6, lcBClamp((t - f.t) / 0.2) * (1 - lcBClamp((t - f.out) / 0.3)));
  }
}

/** The skin outside (the ankle with its bite), ten times the scale of the world inside; opens as the camera dives in. */
function lcBSurface(ctx, G, plan, cam) {
  const W = plan.width, H = plan.height, k = G.S * cam.z;
  const alpha = (1 - lcBSmooth(0.3, 0.55, cam.z)) * cam.out;
  if (alpha <= 0.001) return;
  const bx = (0 - cam.x) * cam.z + W / 2, by = (0 - cam.y) * cam.z + H / 2;
  const sx = (u) => bx + (u - 540) * k, sy = (v) => by + (v - 1150) * k;
  const open = lcBSmooth(0.12, 0.32, cam.z), hole = 90 * k * open * (1 + 3 * lcBSmooth(0.26, 0.55, cam.z));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath(); ctx.rect(0, 0, W, H);
  if (hole > 0.5) { ctx.moveTo(bx + hole, by); ctx.arc(bx, by, hole, 0, Math.PI * 2, true); }
  ctx.clip('evenodd');
  ctx.fillStyle = '#f2a990'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(sx(260), sy(430), 0, sx(260), sy(430), 820 * k);
  g.addColorStop(0, 'rgba(247,194,173,1)'); g.addColorStop(0.55, 'rgba(247,194,173,0.45)'); g.addColorStop(1, 'rgba(247,194,173,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#e8806b'; ctx.beginPath(); ctx.arc(bx, by, 90 * k, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 10 * k; ctx.strokeStyle = '#d4664f';
  ctx.beginPath(); ctx.arc(bx, by, Math.max(hole, 85 * k), 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

/** The world inside: places, chemicals, walkers, the clock, mice and the loop. */
function lcBInside(ctx, G, plan, t, ta, cam) {
  const W = plan.width, H = plan.height;
  const view = {x0: cam.x - W / 2 / cam.z, x1: cam.x + W / 2 / cam.z, y0: cam.y - H / 2 / cam.z, y1: cam.y + H / 2 / cam.z};
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  for (let i = 0; i <= 24; i++) sky.addColorStop(i / 24, lcBSky(G, view.y0 + (view.y1 - view.y0) * i / 24));
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(cam.z, 0, 0, cam.z, W / 2 - cam.x * cam.z, H / 2 - cam.y * cam.z);
  const R = G.R, sees = (y0, y1) => view.y1 > y0 && view.y0 < y1;
  if (sees(-R + 100, -800)) lcBLeg(ctx, G, cam.z);
  if (sees(-1600, 1600)) lcBSkin(ctx, G, plan, t, ta);
  if (sees(-R - 1900, -R + 700)) lcBColumn(ctx, G);
  lcBRoad(ctx, G, view, cam.z);
  if (sees(-R - 1800, -R + 1000)) { lcBSpine(ctx, G, plan, t, ta); lcBSite(ctx, G, plan, t); }
  if (sees(-R - 2900, -R - 1600)) lcBBrain(ctx, G, plan, t, ta);
  lcBChems(ctx, G, plan, t, ta);
  lcBWalkers(ctx, G, plan, t);
  lcBClock(ctx, plan, t);
  lcBLoop(ctx, G, plan, t);
  for (const m of plan.mice || []) lcBMouse(ctx, m, t, ta);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function lcBPerson(ctx, x, y, s, i, seed, scratch, ta) {
  const h = (k) => lcBHash(i * 17.3 + seed * 5.1 + k * 3.7);
  const skins = ['#f1c7a8', '#e0a882', '#c68a62', '#9c6644', '#6f4630'], hairs = ['#2b2220', '#5a3a26', '#a8743d', '#e3c27a', '#1c1c28', '#8a8f99', '#b5482e'];
  const shirts = ['#5b8def', '#ef6f6c', '#58c28f', '#f3b64a', '#9a7bea', '#4fb6c7', '#ee8fb8', '#7c8796', '#2f6fbf', '#e9895a'];
  const skin = skins[Math.floor(h(1) * skins.length)], hair = hairs[Math.floor(h(2) * hairs.length)], shirt = shirts[Math.floor(h(3) * shirts.length)];
  const tilt = scratch > 0 ? Math.sin(ta * 2 + i) * 0.05 + 0.06 * (h(4) > 0.5 ? 1 : -1) * scratch : Math.sin(ta * 0.8 + i * 1.3) * 0.02;
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = lcBMix(shirt, '#1d2533', 0.3);
  ctx.beginPath(); ctx.ellipse(6, 30, 70, 62, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = shirt;
  ctx.beginPath(); ctx.ellipse(0, 26, 66, 60, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillRect(-66, 26, 132, 60);
  ctx.fillStyle = skin; ctx.fillRect(-12, -46, 24, 20);
  ctx.save(); ctx.translate(0, -62); ctx.rotate(tilt);
  ctx.fillStyle = lcBMix(skin, '#40281c', 0.18); ctx.beginPath(); ctx.arc(3, 3, 36, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(0, 0, 36, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = hair;
  const style = Math.floor(h(5) * 4);
  ctx.beginPath(); ctx.arc(0, -4, 38, Math.PI * 1.02, Math.PI * 1.98); ctx.closePath(); ctx.fill();
  if (style === 1) { ctx.beginPath(); ctx.arc(0, -40, 15, 0, Math.PI * 2); ctx.fill(); }
  if (style === 2) { ctx.fillRect(-38, -8, 12, 46); ctx.fillRect(26, -8, 12, 46); }
  ctx.fillStyle = '#2b2220';
  if (scratch > 0.3) { ctx.fillRect(-17, 4, 12, 4); ctx.fillRect(6, 4, 12, 4); }
  else { ctx.beginPath(); ctx.arc(-11, 5, 4.5, 0, Math.PI * 2); ctx.arc(12, 5, 4.5, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = '#7a3b2e'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  ctx.beginPath();
  if (scratch > 0.3) { ctx.moveTo(-8, 20); ctx.lineTo(8, 18); } else { ctx.arc(0, 14, 9, 0.3, Math.PI - 0.3); }
  ctx.stroke();
  ctx.restore();
  if (scratch > 0) {
    // An arm comes up to a spot (the head, the neck, the other arm) and scratches.
    const spot = Math.floor(h(6) * 3), side = h(7) > 0.5 ? 1 : -1, up = lcBEase(scratch);
    const wig = Math.sin(ta * 14 + i * 3) * 7 * up;
    const tx = spot === 0 ? side * 22 : spot === 1 ? side * 34 : -side * 50, ty = spot === 0 ? -96 : spot === 1 ? -36 : 30;
    const shx = side * 56, shy = 30, hx = shx + (tx - shx) * up + wig, hy = 90 + (ty - 90) * up;
    const ex = (shx + hx) / 2 + side * 34, ey = (shy + hy) / 2 + 22;
    ctx.strokeStyle = shirt; ctx.lineWidth = 26; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(shx, shy); ctx.quadraticCurveTo(ex, ey, hx, hy); ctx.stroke();
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(hx, hy, 15, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** Someone in the audience seen from behind: shoulders, head and hair; an arm comes up to scratch. */
function lcBAudience(ctx, x, y, s, i, seed, scratch, ta) {
  const h = (k) => lcBHash(i * 17.3 + seed * 5.1 + k * 3.7);
  const skins = ['#f1c7a8', '#e0a882', '#c68a62', '#9c6644', '#6f4630'], hairs = ['#2b2220', '#5a3a26', '#a8743d', '#e3c27a', '#1c1c28', '#8a8f99', '#b5482e'];
  const shirts = ['#5b8def', '#ef6f6c', '#58c28f', '#f3b64a', '#9a7bea', '#4fb6c7', '#ee8fb8', '#7c8796', '#2f6fbf', '#e9895a'];
  const skin = skins[Math.floor(h(1) * skins.length)], hair = hairs[Math.floor(h(2) * hairs.length)], shirt = shirts[Math.floor(h(3) * shirts.length)];
  const side = h(7) > 0.5 ? 1 : -1, up = lcBEase(scratch), tilt = up * side * 0.12 + Math.sin(ta * 0.7 + i) * 0.02;
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = lcBMix(shirt, '#1d2533', 0.28); ctx.beginPath(); ctx.ellipse(8, 70, 88, 90, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = shirt; ctx.beginPath(); ctx.ellipse(0, 66, 84, 86, 0, Math.PI, Math.PI * 2); ctx.fill(); ctx.fillRect(-84, 66, 168, 90);
  ctx.fillStyle = lcBMix(skin, '#40281c', 0.15); ctx.fillRect(-16, -26, 32, 30);
  ctx.save(); ctx.translate(0, -52); ctx.rotate(tilt);
  ctx.fillStyle = skin; ctx.beginPath(); ctx.ellipse(-44, 2, 10, 15, 0, 0, Math.PI * 2); ctx.ellipse(44, 2, 10, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill();
  const style = Math.floor(h(5) * 5);
  ctx.fillStyle = hair;
  ctx.beginPath(); ctx.arc(0, -4, 46, Math.PI * 0.92, Math.PI * 2.08); ctx.lineTo(40, style === 4 ? 10 : 22); ctx.quadraticCurveTo(0, style === 4 ? 30 : 46, -40, style === 4 ? 10 : 22); ctx.closePath(); ctx.fill();
  if (style === 1) { ctx.beginPath(); ctx.arc(0, -38, 20, 0, Math.PI * 2); ctx.fill(); }
  if (style === 2) { ctx.beginPath(); ctx.ellipse(0, 40, 16, 34, 0, 0, Math.PI * 2); ctx.fill(); }
  if (style === 3) { ctx.fillRect(-46, 0, 92, 58); }
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.ellipse(-16, -26, 18, 9, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  if (scratch > 0) {
    // A whole arm goes up: to the top of the head, or the back of the neck.
    const spot = h(6) < 0.7 ? 0 : 1, wig = Math.sin(ta * 14 + i * 3) * 10 * up;
    const tx = spot === 0 ? side * 22 : side * 14, ty = spot === 0 ? -104 : -30;
    const shx = side * 70, shy = 40, hx = shx + (tx - shx) * up + wig, hy = 150 + (ty - 150) * up;
    const ex = (shx + hx) / 2 + side * 48, ey = (shy + hy) / 2 + 30 * (1 - up) - 10 * up;
    ctx.strokeStyle = shirt; ctx.lineWidth = 34; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(shx, shy); ctx.quadraticCurveTo(ex, ey, hx, hy); ctx.stroke();
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(hx, hy, 19, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function lcBMosquito(ctx, x, y, s, ta) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.strokeStyle = '#3b3f4a'; ctx.lineCap = 'round'; ctx.lineWidth = 5;
  for (let k = 0; k < 3; k++) for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-10 + k * 22, 10); ctx.lineTo(-30 + k * 30 + d * 10, 60); ctx.lineTo(-60 + k * 50 + d * 30, 120); ctx.stroke(); }
  const flap = Math.sin(ta * 40) * 0.15;
  ctx.fillStyle = 'rgba(190,220,245,0.75)'; ctx.strokeStyle = '#8fb3cf'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(-30, -60, 30, 90, -0.6 + flap, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(30, -60, 30, 90, 0.6 - flap, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#4a4f5c'; ctx.beginPath(); ctx.ellipse(-80, 20, 90, 26, 0.25, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#6b7180'; ctx.lineWidth = 4;
  for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(-130 + k * 30, -2 + k * 8); ctx.lineTo(-124 + k * 30, 40 + k * 8); ctx.stroke(); }
  ctx.fillStyle = '#3b3f4a'; ctx.beginPath(); ctx.arc(10, 10, 30, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(52, 22, 18, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3b3f4a'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(66, 30); ctx.lineTo(150, 74); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(58, 16, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/**
 * The hall: a lecture hall seen from behind the audience, a lecturer beside
 * a screen with a mosquito on it; the camera tracks along the rows as people
 * catch the itch one after another from the one beside them.
 */
function lcBHall(ctx, plan, t, ta) {
  const W = plan.width, H = plan.height, hall = plan.hall;
  // The camera tracks to each foreground person just before they start; with none, a steady drift.
  const prog = lcBClamp((t - plan.t0) / Math.max(0.1, plan.t1 - plan.t0)), nf = hall.front || 0;
  const fStart = (k) => hall.wave.t + hall.wave.dur * (0.2 + 0.3 * k), fPan = (k) => hall.pan * (-0.1 + 0.55 * k);
  let pan = nf ? fPan(0) + 0.06 * hall.pan * prog : hall.pan * (0.15 + 0.85 * prog) - hall.pan * 0.15 * (1 - prog);
  for (let k = 1; k < nf; k++) pan += (fPan(k) - fPan(k - 1)) * lcBSmooth(fStart(k) - 0.75, fStart(k) - 0.05, t);
  ctx.fillStyle = '#e7ecf2'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(-pan * 0.3, 0);
  ctx.fillStyle = '#dde3ea'; ctx.fillRect(-200, 0, W + 800, 440);
  ctx.fillStyle = '#c3ccd8'; ctx.fillRect(70, 440, 660, 330);
  ctx.fillStyle = '#fbfcfd'; ctx.fillRect(86, 456, 628, 298);
  lcBMosquito(ctx, 420, 600, 1, ta);
  ctx.fillStyle = '#cfd6df'; ctx.fillRect(-200, 770, W + 800, 70);
  const wend = hall.wave.t + hall.wave.dur;
  lcBPerson(ctx, 880, 690, 1.15, 7, hall.seed + 3, lcBClamp((t - wend - 0.1) / 0.5), ta);
  ctx.fillStyle = '#8e9bad'; ctx.fillRect(780, 740, 210, 120); ctx.fillStyle = '#a7b3c3'; ctx.fillRect(770, 730, 230, 26);
  ctx.restore();
  const rows = hall.rows, people = [];
  for (let r = 0; r < rows; r++) {
    const f = r / (rows - 1), s = 0.62 + 0.95 * Math.pow(f, 1.3), y = 930 + (H - 40 - 930) * Math.pow(f, 1.15);
    const gap = 200 * s, n = Math.ceil((W + hall.pan * 1.6 + 400) / gap) + 1, off = (r % 2) * gap / 2 - 200;
    for (let i = 0; i < n; i++) people.push({r, x: off + i * gap, y, s, i: r * 40 + i});
  }
  let x0 = Infinity, x1 = -Infinity;
  for (const q of people) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); }
  for (let r = 0; r < rows; r++) {
    const row = people.filter((q) => q.r === r), s = row[0].s, y = row[0].y, shift = pan * s;
    for (const q of row) {
      // Each catches it from the one beside: the wave runs along the rows, back rows a beat behind.
      const start = hall.wave.t + hall.wave.dur * 0.88 * (q.x - x0) / (x1 - x0) + r * 0.05 + lcBHash(q.i + hall.seed) * 0.12;
      const sx = q.x - shift;
      if (sx < -200 * s || sx > W + 200 * s) continue;
      lcBAudience(ctx, sx, y, s, q.i, hall.seed, lcBClamp((t - start) / 0.5), ta);
      const spark = Math.exp(-Math.pow((t - start) / 0.25, 2));
      if (spark > 0.05) lcItchCritter(ctx, sx + 30 * s, y - 150 * s, 16 * s * (0.6 + spark), 'happy', ta + q.i, 0, spark);
    }
    ctx.fillStyle = lcBMix('#9aa7b8', '#7d8a9c', r / rows); ctx.fillRect(0, y + 80 * s, W, 140 * s);
    ctx.fillStyle = lcBMix('#b8c3d1', '#97a4b6', r / rows); ctx.fillRect(0, y + 80 * s, W, 18 * s);
  }
  // Big people right in front, cut off by the frame, catching it one after another.
  for (let k = 0; k < nf; k++) {
    const fs = 3.4, sx = 400 + (fPan(k) - pan) * 2.2, y = H - 150, start = fStart(k);
    if (sx < -300 || sx > W + 300) continue;
    lcBAudience(ctx, sx, y, fs, 900 + k * 7, hall.seed, lcBClamp((t - start) / 0.55), ta);
    const spark = Math.exp(-Math.pow((t - start) / 0.3, 2));
    if (spark > 0.05) lcItchCritter(ctx, sx + 40 * fs, y - 170 * fs, 14 * fs * (0.6 + spark), 'happy', ta + k, 0.5 * spark, spark);
  }
}

function paintBody(ctx, plan, t) {
  const cache = paintBody.cache || (paintBody.cache = new WeakMap());
  let G = cache.get(plan);
  if (!G) { G = lcBGeo(); cache.set(plan, G); }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; ctx.setLineDash([]);
  const ta = lcBAmbient(plan, t);
  if (plan.hall) { lcBHall(ctx, plan, t, ta); return; }
  const cam = lcBCamera(G, plan, t, ta);
  // Inside the skin only once the bite has started to open.
  if (cam.z > 0.12 || !cam.out) lcBInside(ctx, G, plan, t, ta, cam);
  const stop = lcBStopped(plan, t);
  if (stop > 0.01) {
    // The grey sweeps across left to right in 0.3 s, a bright edge leading it, so the stop reads as meant.
    let sweep = 1;
    for (const s of plan.stops || []) if (t >= s.t && t <= s.out) sweep = lcBEase((t - s.t) / 0.3);
    const w = plan.width * sweep;
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = 'rgba(128,128,128,' + (0.7 * stop) + ')'; ctx.fillRect(0, 0, w, plan.height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(6,20,26,' + (0.25 * stop) + ')'; ctx.fillRect(0, 0, w, plan.height);
    if (sweep < 1) { ctx.fillStyle = 'rgba(235,250,255,0.85)'; ctx.fillRect(w - 10, 0, 10, plan.height); }
  }
  lcBSignals(ctx, G, plan, t, ta, cam, false);
  lcBSurface(ctx, G, plan, cam);
  if (cam.z < 0.55 && cam.out) lcBSignals(ctx, G, plan, t, ta, cam, true);
}

const RUNTIME_FUNCTIONS = [lcBGeo, lcBHash, lcBClamp, lcBSmooth, lcBEase, lcBBack, lcBRgb, lcBMix, lcBA, lcBAt, lcBKeys, lcBAmbient, lcBStopped, lcBSignalAt, lcBTarget, lcBShotView, lcBCamera, lcBSky, lcBRibbon, lcBLine, lcBBlob, lcBSkin, lcBRoad, lcBColumn, lcBSite, lcBLeg, lcBSpine, lcBBrain,
  lcBChems, lcBWalkers, lcBClock, lcBMouse, lcBIcon, lcBLoop, lcBPulse, lcBSignal, lcBRider, lcBFlag, lcBSignals, lcBSurface, lcBInside, lcBPerson, lcBAudience, lcBMosquito, lcBHall, lcItchCritter, paintBody];

/** The painter's source, for HyperFrames to inline: defines window.lcPaintBody once. */
export const BODY_RUNTIME = `window.lcPaintBody = window.lcPaintBody || (function () {\n${RUNTIME_FUNCTIONS.map(String).join('\n')}\nreturn paintBody;\n})();`;

/** The itch creature on its own, for other scenes to inline: defines window.lcItchCritter(ctx, x, y, r, mood, t, face?, level?). */
export const ITCH_CRITTER_RUNTIME = `window.lcItchCritter = window.lcItchCritter || ${String(lcItchCritter)};`;

export {paintBody, lcItchCritter as drawItchCritter, lcBGeo as bodyGeometry, lcBAt as bodyPointAt, lcBCamera as bodyCameraAt, lcBSignalAt as bodySignalAt, lcBAmbient as bodyAmbient};
