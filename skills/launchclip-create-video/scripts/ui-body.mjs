// Drawings of the body for ui-scene props (ui-objects.mjs uiArtTable): a skin
// close-up the camera dives into and back out of, an itch spark that travels,
// a lab mouse whose bacteria run away, a swollen-skin inset, and a room's
// lamp and screen light. Same rules as ui-paint.mjs: plain function
// declarations that call only each other and the helpers, a pure function of t.
//
// The full-frame drawings (view = the 1080 × 1920 canvas) place what they draw
// by a path [{at, x, y, k, a}] (uiBodyAt): screen px, a scale and an opacity at
// scene times, straight lines between points. A story that moves the camera
// under an overlay gives it dense points, so the spark stays on the skin it
// sits on. k is the size against the close-up: 1 draws the bite at r 90 and
// the spark at r 14 (its glow r 40); further away the spark shrinks more
// slowly than the bite (k^0.3), so it stays readable in a wide shot.

import {uiClamp, uiP, uiLerp, uiOutCubic, uiInOut, uiHash, uiN} from './ui-paint.mjs';
import {uiGrad, uiSvgText} from './ui-objects.mjs';

/** Where a path is at t: {x, y, k, a}, held before its first point and after its last. */
function uiBodyAt(path, t) {
  const list = path || [];
  if (!list.length) return {x: 540, y: 1150, k: 1, a: 1};
  const get = function (q) { return {x: q.x, y: q.y, k: q.k === undefined ? 1 : q.k, a: q.a === undefined ? 1 : q.a}; };
  if (t <= list[0].at) return get(list[0]);
  for (let i = 1; i < list.length; i++) {
    if (t < list[i].at) {
      const a = get(list[i - 1]), b = get(list[i]), e = (t - list[i - 1].at) / (list[i].at - list[i - 1].at);
      return {x: uiLerp(a.x, b.x, e), y: uiLerp(a.y, b.y, e), k: uiLerp(a.k, b.k, e), a: uiLerp(a.a, b.a, e)};
    }
  }
  return get(list[list.length - 1]);
}

/** The itch's three quick pulses in each 1.2 s, 0–1. */
function uiItchPulse(t) {
  const ph = ((t % 1.2) + 1.2) % 1.2;
  let v = 0;
  for (let i = 0; i < 3; i++) { const d = ph - i * 0.15; if (d >= 0 && d < 0.12) v = Math.max(v, Math.sin(Math.PI * d / 0.12)); }
  return v;
}

/** The spark at (x, y) for size k: a #ffd2c4 glow and a #ff4b3e dot, pulsing, with a small tickle of a jitter. */
function uiSparkMarks(x, y, k, t, a) {
  const r = 14 * Math.pow(k, 0.3), v = uiItchPulse(t), j = r * 0.11;
  const jx = (uiHash(Math.floor(t * 15) * 3 + 1) - 0.5) * 2 * j, jy = (uiHash(Math.floor(t * 15) * 5 + 2) - 0.5) * 2 * j;
  const cx = uiN(x + jx), cy = uiN(y + jy);
  return '<g opacity="' + uiN(uiClamp(a)) + '"><circle cx="' + cx + '" cy="' + cy + '" r="' + uiN(r * 40 / 14 * (1 + 0.28 * v)) + '" fill="url(#lcbGlow)" opacity="' + uiN(0.8 + 0.2 * v) + '"/>'
    + '<circle cx="' + cx + '" cy="' + cy + '" r="' + uiN(r * (1 + 0.3 * v)) + '" fill="#ff4b3e"/></g>';
}

/** A mosquito bite of radius r at (x, y): raised, with a darker ring. */
function uiBiteMarks(x, y, r, a) {
  return '<g opacity="' + uiN(uiClamp(a)) + '"><circle cx="' + uiN(x) + '" cy="' + uiN(y) + '" r="' + uiN(r) + '" fill="#d4664f"/><circle cx="' + uiN(x) + '" cy="' + uiN(y) + '" r="' + uiN(r * 80 / 90) + '" fill="#e8806b"/></g>';
}

function uiBodyDefs() {
  return '<defs>' + uiGrad('lcbGlow', '#ffd2c4 0 .95,#ffd2c4 .45 .5,#ffd2c4 1 0', [0.5, 0.5, 0.5]) + '</defs>';
}

/**
 * itch-spark: the spark on its path {path, bite (true: a bite under it),
 * face (from this time on it has two eyes and a grin: the itch as a little
 * creature)}. Full frame; the path places it.
 */
function uiItchSpark(p, t) {
  const at = uiBodyAt(p.path, t);
  if (at.a <= 0.002) return '';
  const face = p.face == null || t < p.face ? '' : uiSparkFace(at.x, at.y, 14 * Math.pow(at.k, 0.3), uiClamp(at.a * (t - p.face) / 0.15));
  return uiBodyDefs() + (p.bite ? uiBiteMarks(at.x, at.y, 90 * at.k, at.a) : '') + uiSparkMarks(at.x, at.y, at.k, t, at.a) + face;
}

/** Two eyes and a grin on a spark of radius r at (x, y). */
function uiSparkFace(x, y, r, a) {
  const e = r * 0.17, w = r * 0.5;
  return '<g opacity="' + uiN(a) + '"><circle cx="' + uiN(x - r * 0.36) + '" cy="' + uiN(y - r * 0.2) + '" r="' + uiN(e) + '" fill="#3a1410"/><circle cx="' + uiN(x + r * 0.36) + '" cy="' + uiN(y - r * 0.2) + '" r="' + uiN(e) + '" fill="#3a1410"/>'
    + '<path d="M' + uiN(x - w) + ' ' + uiN(y + r * 0.2) + ' Q' + uiN(x) + ' ' + uiN(y + r * 0.75) + ' ' + uiN(x + w) + ' ' + uiN(y + r * 0.2) + '" fill="none" stroke="#3a1410" stroke-width="' + uiN(r * 0.14) + '" stroke-linecap="round"/></g>';
}

/**
 * skin-close: bare lower-leg skin filling the frame, a soft highlight top
 * left, one raised bite (r 90 at 540, 1150) and the spark at its centre.
 * dive {at, dur, x, y, k, out}: the camera dives in from the bite seen at
 * (x, y) at size k (the patch of skin round it grows from there until it
 * fills the frame), or with out: true pulls back out to it, the patch
 * shrinking into the leg and fading. Without a dive it is the close-up.
 */
function uiSkinClose(p, t) {
  const d = p.dive, B = [540, 1150];
  let e = 1;
  if (d) { e = uiInOut(uiP(t, d.at, d.dur)); if (d.out) e = 1 - e; }
  if (d && e <= 0.0005) return '';
  const s0 = d ? d.k : 1, s = Math.pow(s0, 1 - e);
  // A zoom about the fixed point F that carries the bite from (x, y) at s0 to B at 1.
  const F = d && s0 < 1 ? [(d.x - s0 * B[0]) / (1 - s0), (d.y - s0 * B[1]) / (1 - s0)] : B;
  const tx = (1 - s) * F[0], ty = (1 - s) * F[1];
  const R = 216 * Math.pow(1500 / 216, e), op = d ? uiClamp(e / 0.14) : 1;
  let skin = '<rect x="-2000" y="-2000" width="5080" height="5920" fill="#f2a990"/><ellipse cx="290" cy="420" rx="760" ry="900" fill="url(#lcbSkinHi)"/>' + uiBiteMarks(B[0], B[1], 90, 1);
  skin = '<g transform="translate(' + uiN(tx) + ' ' + uiN(ty) + ') scale(' + s.toFixed(5) + ')">' + (e < 1 ? '<g mask="url(#lcbSkinMask)">' + skin + '</g>' : skin) + '</g>';
  const defs = '<defs>' + uiGrad('lcbSkinHi', '#f7c2ad 0 .95,#f7c2ad .55 .4,#f7c2ad 1 0', [0.5, 0.5, 0.5]) + uiGrad('lcbSkinEdge', '#fff 0 1,#fff .88 1,#fff 1 0', [0.5, 0.5, 0.5])
    + '<mask id="lcbSkinMask" maskUnits="userSpaceOnUse" x="-4000" y="-4000" width="9080" height="9920"><circle cx="' + B[0] + '" cy="' + B[1] + '" r="' + uiN(R) + '" fill="url(#lcbSkinEdge)"/></mask></defs>';
  return uiBodyDefs() + defs + '<g opacity="' + uiN(op) + '">' + skin + uiSparkMarks(tx + s * B[0], ty + s * B[1], s, t, 1) + '</g>';
}

/** One staph cluster (a few golden balls, two dot eyes) at (x, y), size r. */
function uiStaph(x, y, r) {
  let s = '';
  const balls = [[0, 0], [-0.9, 0.35], [0.85, 0.4], [-0.1, 0.95], [0.2, -0.85]];
  for (let i = 0; i < balls.length; i++) s += '<circle cx="' + uiN(x + balls[i][0] * r) + '" cy="' + uiN(y + balls[i][1] * r) + '" r="' + uiN(r * 0.62) + '" fill="#f2c14e" stroke="#c98a1c" stroke-width="' + uiN(r * 0.12) + '"/>';
  return s + '<circle cx="' + uiN(x - r * 0.25) + '" cy="' + uiN(y - r * 0.1) + '" r="' + uiN(r * 0.14) + '" fill="#3a2410"/><circle cx="' + uiN(x + r * 0.25) + '" cy="' + uiN(y - r * 0.1) + '" r="' + uiN(r * 0.14) + '" fill="#3a2410"/>';
}

/**
 * lab-mouse: a small white lab mouse sitting on its haunches, a hind foot
 * scratching its side, at its path (x, y its feet, k its size: 1 is about
 * 170 px nose to tail); facing right, or left with flip. A few staph
 * bacteria sit on the scratched patch; from fleeAt they pop off one by one
 * and run away. Full frame.
 */
function uiLabMouse(p, t) {
  const at = uiBodyAt(p.path, t);
  if (at.a <= 0.002) return '';
  const k = at.k, f = p.flip ? -1 : 1, pop = uiOutCubic(uiP(t, p.popAt === undefined ? -1 : p.popAt, 0.25));
  const sc = k * (0.6 + 0.4 * pop) * (1 + 0.12 * Math.sin(Math.PI * uiP(t, p.popAt === undefined ? -1 : p.popAt, 0.3)));
  const scratch = Math.sin(t * Math.PI * 2 / 0.14) * 22;
  let m = '<ellipse cx="0" cy="2" rx="62" ry="9" fill="#000" opacity=".18"/>';
  // Tail, body, haunch, the scratching hind foot, head, ears, eye, nose and whiskers (local: feet centre at 0, 0, nose to +x).
  m += '<path d="M-48 -8 C-90 -4 -110 -30 -84 -46 C-70 -54 -66 -40 -78 -36" fill="none" stroke="#f0a7b4" stroke-width="5" stroke-linecap="round"/>';
  m += '<ellipse cx="-6" cy="-36" rx="50" ry="36" fill="#f7f4f1"/><ellipse cx="-14" cy="-22" rx="34" ry="22" fill="#e9e3de"/>';
  m += '<ellipse cx="-10" cy="-40" rx="13" ry="10" fill="#f6b8b0"/><path d="M-16 -44 l12 6 M-14 -36 l12 -2" stroke="#e08a86" stroke-width="2.4" stroke-linecap="round"/>';
  m += '<g transform="translate(-22 -14) rotate(' + uiN(-30 + scratch) + ')"><path d="M0 0 L0 -26" stroke="#e9e3de" stroke-width="12" stroke-linecap="round"/><ellipse cx="0" cy="-30" rx="7" ry="5" fill="#f0a7b4"/></g>';
  m += '<ellipse cx="12" cy="-4" rx="9" ry="5" fill="#f0a7b4"/>';
  m += '<ellipse cx="40" cy="-58" rx="28" ry="23" fill="#f7f4f1"/><circle cx="26" cy="-82" r="14" fill="#f7f4f1"/><circle cx="26" cy="-82" r="9" fill="#f6b8b0"/><circle cx="46" cy="-80" r="11" fill="#f7f4f1"/><circle cx="46" cy="-80" r="7" fill="#f6b8b0"/>';
  m += '<circle cx="50" cy="-62" r="4.2" fill="#d23a4a"/><circle cx="51.2" cy="-63.4" r="1.3" fill="#fff"/><circle cx="68" cy="-54" r="4" fill="#f08a9b"/>';
  m += '<path d="M62 -52 l18 -5 M62 -50 l19 1 M62 -48 l16 6" stroke="#bdb3ad" stroke-width="1.4" stroke-linecap="round"/>';
  let s = '<g opacity="' + uiN(uiClamp(at.a)) + '" transform="translate(' + uiN(at.x) + ' ' + uiN(at.y) + ') scale(' + uiN(f * sc) + ' ' + uiN(sc) + ')">' + m;
  // The bacteria: on the patch, then off and away, one after another.
  for (let i = 0; i < 5; i++) {
    const home = [-12 + (i % 3 - 1) * 9, -42 + (i > 2 ? 9 : -2)], go = p.fleeAt === undefined ? 1e9 : p.fleeAt + i * 0.16, q = uiP(t, go, 0.75);
    if (q >= 1) continue;
    const dir = [-1.1 + i * 0.55, -1], dist = 150 + uiHash(i * 7 + 3) * 70;
    const x = home[0] + dir[0] * dist * uiOutCubic(q), y = home[1] + dir[1] * dist * 0.45 * uiOutCubic(q) - Math.sin(Math.PI * q) * 60;
    const wob = q > 0 ? 1 + 0.5 * Math.sin(Math.PI * uiP(t, go, 0.14)) : 1 + 0.06 * Math.sin(t * 9 + i);
    s += '<g opacity="' + uiN(1 - uiP(q, 0.6, 0.4)) + '">' + uiStaph(x, y, 5.2 * wob) + '</g>';
  }
  return s + '</g>';
}

/**
 * swollen-skin: a round inset of allergic mouse skin (pink, a few fine
 * hairs) whose bumps puff up and redden from swellAt, scratch marks first;
 * a small mouse peeks over its rim and a label hangs under it. In its own
 * rect: view 400 × 470.
 */
function uiSwollenSkin(p, t, ctx) {
  const sw = uiOutCubic(uiP(t, p.swellAt === undefined ? 0 : p.swellAt, 1.4)), sc = uiP(t, p.swellAt === undefined ? 0 : p.swellAt - 0.5, 0.4);
  let s = '<defs><clipPath id="lcbSwClip"><circle cx="200" cy="210" r="176"/></clipPath>' + uiGrad('lcbSwBump', '#ffd0c6 0,#f08a7e .6,#d9605a 1', [0.4, 0.35, 0.7]) + '</defs>';
  s += '<circle cx="200" cy="214" r="190" fill="#000" opacity=".22"/><circle cx="200" cy="210" r="190" fill="#fff8f2"/>';
  let inner = '<rect x="0" y="0" width="400" height="420" fill="#f6c2bb"/>';
  for (let i = 0; i < 46; i++) { const x = 30 + uiHash(i) * 340, y = 40 + uiHash(i + 50) * 340, a = (uiHash(i + 90) - 0.5) * 0.8; inner += '<path d="M' + uiN(x) + ' ' + uiN(y) + ' l' + uiN(Math.sin(a) * 14) + ' ' + uiN(-Math.cos(a) * 14) + '" stroke="#fff" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/>'; }
  const bumps = [[150, 190, 62], [245, 230, 54], [190, 290, 46], [270, 140, 34]];
  for (let i = 0; i < bumps.length; i++) {
    const b = bumps[i], r = b[2] * (0.55 + 0.6 * sw);
    inner += '<ellipse cx="' + b[0] + '" cy="' + uiN(b[1] + 6) + '" rx="' + uiN(r) + '" ry="' + uiN(r * 0.9) + '" fill="#b8504c" opacity=".25"/><ellipse cx="' + b[0] + '" cy="' + b[1] + '" rx="' + uiN(r) + '" ry="' + uiN(r * 0.9) + '" fill="url(#lcbSwBump)"/><ellipse cx="' + uiN(b[0] - r * 0.3) + '" cy="' + uiN(b[1] - r * 0.35) + '" rx="' + uiN(r * 0.3) + '" ry="' + uiN(r * 0.18) + '" fill="#fff" opacity=".55"/>';
  }
  for (let i = 0; i < 3; i++) inner += '<path d="M' + (120 + i * 26) + ' ' + (130 + i * 8) + ' l70 ' + (120 - i * 6) + '" stroke="#e0605a" stroke-width="5" stroke-linecap="round" opacity="' + uiN(0.7 * sc) + '" stroke-dasharray="160" stroke-dashoffset="' + uiN(160 * (1 - sc)) + '"/>';
  s += '<g clip-path="url(#lcbSwClip)">' + inner + '</g><circle cx="200" cy="210" r="182" fill="none" stroke="#fff8f2" stroke-width="12"/>';
  // The mouse peeking over the rim, so the picture says whose skin it is.
  s += '<g transform="translate(330 70)"><circle cx="-14" cy="-20" r="13" fill="#f7f4f1"/><circle cx="-14" cy="-20" r="8" fill="#f6b8b0"/><circle cx="14" cy="-20" r="13" fill="#f7f4f1"/><circle cx="14" cy="-20" r="8" fill="#f6b8b0"/><ellipse cx="0" cy="0" rx="26" ry="22" fill="#f7f4f1"/><circle cx="-9" cy="-2" r="3.6" fill="#d23a4a"/><circle cx="9" cy="-2" r="3.6" fill="#d23a4a"/><circle cx="0" cy="9" r="4" fill="#f08a9b"/></g>';
  const label = p.label || 'allergic mouse skin', size = 30, w = label.length * size * 0.56 + 44;
  s += '<rect x="' + uiN(200 - w / 2) + '" y="402" width="' + uiN(w) + '" height="54" rx="27" fill="#fff8f2"/>' + uiSvgText(200, 439, size, ctx.fonts.body, 700, '#5a2f2c', label, 'text-anchor="middle"');
  return s;
}

/**
 * room-light: a lamp's warm pool and a screen's cool glow over a room, the
 * cool one flickering a little. {warm: {x, y, r, a}, cool: {x, y, r, a}}. Full frame.
 */
function uiRoomLight(p, t) {
  let s = '<defs>' + uiGrad('lcbWarm', '#ffb45a 0 .55,#ffb45a .5 .22,#ffb45a 1 0', [0.5, 0.5, 0.5]) + uiGrad('lcbCool', '#7fb2ff 0 .5,#7fb2ff .5 .2,#7fb2ff 1 0', [0.5, 0.5, 0.5]) + '</defs>';
  const w = p.warm, c = p.cool;
  if (w) s += '<circle cx="' + w.x + '" cy="' + w.y + '" r="' + w.r + '" fill="url(#lcbWarm)" opacity="' + uiN(w.a === undefined ? 1 : w.a) + '" style="mix-blend-mode:screen"/>';
  if (c) { const f = 0.85 + 0.15 * uiHash(Math.floor(t * 6) + 11); s += '<circle cx="' + c.x + '" cy="' + c.y + '" r="' + c.r + '" fill="url(#lcbCool)" opacity="' + uiN((c.a === undefined ? 1 : c.a) * f) + '" style="mix-blend-mode:screen"/>'; }
  return s;
}

export {uiBodyAt, uiItchPulse, uiSparkMarks, uiSparkFace, uiBiteMarks, uiBodyDefs, uiItchSpark, uiSkinClose, uiStaph, uiLabMouse, uiSwollenSkin, uiRoomLight};
