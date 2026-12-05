// The ui-scene objects: real things standing on an empty ground, for explainers
// that show a subject instead of a panel. A phone with a post playing on it, a
// laptop running a count, free-standing props, a line of text taken apart piece by
// piece, and a thin line to a small label.
// Same rules as ui-paint.mjs: plain function declarations that call only each other
// and the helpers, listed in uiObjectTable. Everything is a pure function of t.
// Props are checked, and icons and illustrations baked to markup, in
// ui-object-props.mjs. Contract: docs/KIT_CONTRACTS.md, "UI scenes".

import {uiClamp, uiP, uiLerp, uiOutExpo, uiOutCubic, uiHash, uiEsc, uiN, uiTone, uiDiv, uiGrad, uiSvgText, uiPoseAt} from './ui-paint.mjs';
import {uiSteps, uiMilestones, uiDial, uiBurner, uiStopwatch, uiRender} from './ui-scenery.mjs';

/** Kind → draw function for the object kinds. */
function uiObjectTable() {
  return {post: uiPost, laptop: uiLaptop, prop: uiProp, token: uiToken, leader: uiLeader};
}

/** The drawings a prop or a post can show: name → {view [w, h], draw (p, t, ctx, at, count) → SVG}. */
function uiArtTable() {
  return {
    crown: {view: [200, 160], draw: uiCrown}, 'wedding-cake': {view: [300, 430], draw: uiCake}, croissant: {view: [300, 190], draw: uiCroissant},
    'business-card': {view: [360, 250], draw: uiBusinessCard}, 'shop-front': {view: [1000, 700], draw: uiShopFront}, 'drop-off': {view: [900, 560], draw: uiDropOff},
    steps: {view: [1080, 904], draw: uiSteps}, milestones: {view: [1080, 904], draw: uiMilestones}, dial: {view: [1080, 904], draw: uiDial}, burner: {view: [1080, 904], draw: uiBurner}, stopwatch: {view: [600, 620], draw: uiStopwatch}, render: {view: [1000, 360], draw: uiRender}
  };
}

// ---------------------------------------------------------------------------
// Helpers

function uiSvgBox(w, h, view, inner, align) {
  return '<svg style="position:absolute;left:0;top:0;overflow:visible;-webkit-font-smoothing:antialiased" width="' + uiN(w) + '" height="' + uiN(h) + '" viewBox="0 0 ' + view[0] + ' ' + view[1] + '" preserveAspectRatio="' + (align || 'xMidYMax meet') + '">' + inner + '</svg>';
}

/**
 * A running number at t: from value to `to` over duration (s) at a steady rate,
 * from the element's entrance. A beat that sets any of them starts a new run from
 * where the number has got to. key names another number to run the same way.
 */
function uiCount(el, t) {
  const first = el.first || el.props, beats = el.beats || [];
  let from = first.value || 0, to = first.to === undefined ? from : first.to, at = el.at, d = first.duration || 3;
  for (let i = 0; i < beats.length && beats[i].at <= t; i++) {
    const set = beats[i].set;
    if (set.value === undefined && set.to === undefined) continue;
    from = set.value === undefined ? uiLerp(from, to, uiP(beats[i].at, at, d)) : set.value;
    to = set.to === undefined ? from : set.to;
    at = beats[i].at;
    d = set.duration || d;
  }
  return uiLerp(from, to, uiP(t, at, d));
}

/** A number as a counter shows it: commas, and one decimal for a percentage. */
function uiCountFormat(v, suffix) {
  const parts = v.toFixed(suffix === '%' ? 1 : 0).split('.');
  return parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (parts[1] ? '.' + parts[1] : '');
}

/** A count on a post's side rail: 1,240 reads 1.2K. */
function uiCountShort(v) {
  return v >= 1e6 ? uiN(Math.floor(v / 1e5) / 10) + 'M' : v >= 1e4 ? Math.floor(v / 1e3) + 'K' : v >= 1e3 ? uiN(Math.floor(v / 100) / 10) + 'K' : String(Math.floor(v));
}

/** Words set in at most `rows` lines of n characters; the last one ends in … when there is more. */
function uiWrapText(text, n, rows) {
  const words = String(text || '').split(/\s+/).filter(Boolean), out = [''];
  for (let i = 0; i < words.length; i++) {
    const last = out[out.length - 1], next = last ? last + ' ' + words[i] : words[i];
    if (next.length <= n || !last) out[out.length - 1] = next;
    else if (out.length < rows) out.push(words[i]);
    else { out[out.length - 1] = last.slice(0, n - 1) + '…'; break; }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Drawings

function uiCrown(p, t, ctx) {
  const tips = [[14, 50], [57, 30], [100, 16], [143, 30], [186, 50]];
  const defs = '<defs>' + uiGrad('lcoCr', '#a85f06 0,#f6b21c .14,#ffe88a .3,#f7b51f .5,#ffdf6b .68,#e2920d .86,#8f4d03 1') + uiGrad('lcoCrB', '#7c4203 0,#c27a0c .5,#6c3802 1') + uiGrad('lcoCrD', '#fff6c8 0 .75,#ffd24a .35 0,#8a4600 1 .55', 'y')
    + uiGrad('lcoCrR', '#ffb3bd 0,#e3173d .45,#7d0520 1', [0.35, 0.3, 0.8]) + uiGrad('lcoCrU', '#c9e6ff 0,#2f7df0 .45,#0b2f86 1', [0.35, 0.3, 0.8]) + uiGrad('lcoCrP', '#fffbe0 0,#ffd13d .45,#9a5500 1', [0.35, 0.28, 0.8]) + '</defs>';
  // The far side of the ring, seen through the points.
  let s = '<path d="M30 108 L34 62 L62 88 L80 48 L100 84 L120 48 L138 88 L166 62 L170 108 Z" fill="url(#lcoCrB)"/><ellipse cx="100" cy="106" rx="71" ry="13" fill="#5d3002"/>';
  const front = 'M28 122 L14 52 L46 88 L57 32 L80 80 L100 18 L120 80 L143 32 L154 88 L186 52 L172 122 Q100 152 28 122 Z';
  s += '<path d="' + front + '" fill="url(#lcoCr)" stroke="#8a4b04" stroke-width="1.6" stroke-linejoin="round"/><path d="' + front + '" fill="url(#lcoCrD)" opacity=".55"/>';
  s += '<path d="M17 56 L46 92 L58 38 L80 86 L100 24 L120 86 L142 38 L154 92 L183 56" fill="none" stroke="#fff3b8" stroke-width="2.2" stroke-linejoin="round" opacity=".8"/>';
  // The band: two rolled edges and its stones.
  s += '<path d="M25 108 Q100 138 175 108 L172 128 Q100 158 28 128 Z" fill="url(#lcoCr)" stroke="#8a4b04" stroke-width="1.4"/><path d="M25 109 Q100 139 175 109" fill="none" stroke="#fff0ae" stroke-width="3"/><path d="M28 127 Q100 157 172 127" fill="none" stroke="#8c4d05" stroke-width="3"/>';
  const stones = [[46, 124, 'P'], [71, 130.5, 'U'], [100, 133, 'R'], [129, 130.5, 'U'], [154, 124, 'P']];
  for (let i = 0; i < stones.length; i++) s += '<ellipse cx="' + stones[i][0] + '" cy="' + stones[i][1] + '" rx="' + (i === 2 ? 10 : 6) + '" ry="' + (i === 2 ? 7.5 : 5.4) + '" fill="url(#lcoCr' + stones[i][2] + ')" stroke="#7b4103" stroke-width="1.5"/>';
  for (let i = 0; i < tips.length; i++) s += '<circle cx="' + tips[i][0] + '" cy="' + tips[i][1] + '" r="' + (i === 2 ? 11 : 9) + '" fill="url(#lcoCrP)" stroke="#8a4b04" stroke-width="1.3"/>';
  return defs + s;
}

/** A sugar rose: ruffled outer petals, then tighter ones toward the heart. */
function uiRose(x, y, r, light, deep) {
  let s = '<circle cx="' + uiN(x + r * 0.12) + '" cy="' + uiN(y + r * 0.22) + '" r="' + uiN(r * 1.02) + '" fill="#3a1418" opacity=".28"/>';
  for (let ring = 0; ring < 3; ring++) {
    const n = 6 - ring, dist = r * (0.52 - ring * 0.18), size = r * (0.52 - ring * 0.1);
    for (let i = 0; i < n; i++) {
      const a = i * 2 * Math.PI / n + ring * 0.7 + x;
      s += '<circle cx="' + uiN(x + Math.cos(a) * dist) + '" cy="' + uiN(y + Math.sin(a) * dist) + '" r="' + uiN(size) + '" fill="' + light + '" stroke="' + deep + '" stroke-width="' + uiN(r * 0.055) + '"/>';
    }
  }
  return s + '<path d="M' + uiN(x - r * 0.16) + ' ' + uiN(y) + ' a' + uiN(r * 0.16) + ' ' + uiN(r * 0.15) + ' 0 1 1 ' + uiN(r * 0.2) + ' ' + uiN(r * 0.14) + '" fill="none" stroke="' + deep + '" stroke-width="' + uiN(r * 0.1) + '" stroke-linecap="round"/>';
}

function uiLeaf(x, y, r, turn) {
  return '<g transform="translate(' + x + ' ' + y + ') rotate(' + turn + ')"><path d="M0 0 Q' + uiN(r * 0.5) + ' ' + uiN(-r * 0.5) + ' ' + r + ' 0 Q' + uiN(r * 0.5) + ' ' + uiN(r * 0.45) + ' 0 0" fill="#6f8f5f"/><path d="M0 0 H' + uiN(r * 0.85) + '" stroke="#b4cca2" stroke-width="1"/></g>';
}

/** A three-tier wedding cake on a gold stand: pearls, draped icing, a fall of sugar roses. */
function uiCake(p, t, ctx) {
  const tiers = [[238, 92, 104], [160, 78, 74], [98, 62, 46]];
  let s = '<defs>' + uiGrad('lcoCk', '#a08d88 0,#e6dad2 .12,#fffaf4 .34,#ffffff .46,#f0e6df .68,#bfaea8 .9,#8d7a77 1') + uiGrad('lcoCkT', '#ffffff 0,#e9ddd5 1', 'y') + uiGrad('lcoCkS', '#4a2c1e 0 .34,#4a2c1e 1 0', 'y')
    + uiGrad('lcoCkG', '#6d4a16 0,#d9a646 .2,#fff0b8 .4,#c98f31 .62,#f1cf7c .8,#664210 1') + uiGrad('lcoCkF', '#ffe9c7 0 .2,#ffe9c7 1 0', [0.5, 0.5, 0.5]) + '</defs>';
  s += '<ellipse cx="150" cy="412" rx="148" ry="17" fill="url(#lcoCkF)"/>';
  s += '<path d="M136 344 L142 392 Q100 398 92 408 A58 10 0 0 0 208 408 Q200 398 158 392 L164 344 Z" fill="url(#lcoCkG)"/><path d="M22 334 A128 22 0 0 0 278 334 V342 A128 22 0 0 1 22 342 Z" fill="url(#lcoCkG)"/><ellipse cx="150" cy="334" rx="128" ry="21" fill="#e9c676"/><ellipse cx="150" cy="333" rx="119" ry="18" fill="#b98837"/>';
  for (let k = 0; k < 3; k++) {
    const y = tiers[k][0], h = tiers[k][1], rx = tiers[k][2], ry = rx * 0.165;
    const at = function (a, yy) { return uiN(150 - Math.cos(a) * rx) + ' ' + uiN(yy + Math.sin(a) * ry); };
    s += '<path d="M' + (150 - rx) + ' ' + y + ' v' + h + ' a' + rx + ' ' + uiN(ry) + ' 0 0 0 ' + (rx * 2) + ' 0 v' + (-h) + ' Z" fill="url(#lcoCk)"/>';
    s += '<ellipse cx="150" cy="' + y + '" rx="' + rx + '" ry="' + uiN(ry) + '" fill="url(#lcoCkT)"/>';
    // The middle tier is combed; the others carry drapes with a pearl at each pin.
    if (k === 1) for (let i = 1; i < 26; i++) s += '<path d="M' + at(i * Math.PI / 26, y + 5) + ' v' + (h - 8) + '" stroke="#a58f86" stroke-opacity=".34" stroke-width="1.6"/>';
    else {
      const n = k ? 4 : 6;
      for (let i = 0; i < n; i++) {
        const a = i * Math.PI / n, b = (i + 1) * Math.PI / n, m = (a + b) / 2;
        for (let q = 0; q < 3; q++) s += '<path d="M' + at(a, y + 14) + ' Q' + at(m, y + 14 + h * (0.34 + q * 0.17)) + ' ' + at(b, y + 14) + '" fill="none" stroke="' + (q === 1 ? '#ffffff' : '#d5c3b8') + '" stroke-width="' + (3.6 - q * 0.6) + '"/>';
      }
      for (let i = 0; i <= n; i++) { const q = at(i * Math.PI / n, y + 14).split(' '); s += '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="4" fill="#fffdf9" stroke="#bda99c" stroke-width=".8"/>'; }
    }
    for (let i = 0; i <= Math.round(rx / 3.6); i++) { const q = at(i * Math.PI / Math.round(rx / 3.6), y + h).split(' '); s += '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="5" fill="#fffaf3" stroke="#b5a096" stroke-width=".9"/><circle cx="' + uiN(q[0] - 1.4) + '" cy="' + uiN(q[1] - 1.6) + '" r="1.5" fill="#fff"/>'; }
    // The tier above shades the one it stands on.
    if (k < 2) s += '<ellipse cx="150" cy="' + (y + 1) + '" rx="' + (tiers[k + 1][2] + 12) + '" ry="' + uiN(tiers[k + 1][2] * 0.2) + '" fill="#6b4a3c" opacity=".26"/>';
  }
  // Topper: two rings.
  s += '<path d="M150 98 V82" stroke="#c48f35" stroke-width="3"/><circle cx="139" cy="64" r="18" fill="none" stroke="#8c5d16" stroke-width="6.5"/><circle cx="139" cy="64" r="18" fill="none" stroke="#f3cd74" stroke-width="3.6"/><circle cx="161" cy="64" r="18" fill="none" stroke="#8c5d16" stroke-width="6.5"/><circle cx="161" cy="64" r="18" fill="none" stroke="#ffe5a1" stroke-width="3.6"/><path d="M139 34 l8 7 -8 9 -8 -9 Z" fill="#e8f8ff" stroke="#8cc3dc" stroke-width="1.4"/>';
  const leaves = [[180, 108, 22, -20], [146, 106, 20, 190], [208, 168, 25, -14], [171, 176, 24, 150], [232, 250, 28, 16], [188, 258, 27, 140], [224, 318, 28, 30], [110, 326, 26, 170], [76, 312, 24, -30]];
  for (let i = 0; i < leaves.length; i++) s += uiLeaf(leaves[i][0], leaves[i][1], leaves[i][2], leaves[i][3]);
  const roses = [[165, 103, 15, 0], [188, 124, 11, 1], [191, 164, 17, 0], [213, 188, 12, 1], [206, 226, 13, 1], [214, 254, 21, 0], [186, 246, 12, 2], [236, 284, 14, 1], [214, 312, 17, 2], [96, 318, 16, 0], [122, 327, 11, 1]];
  const tones = [['#f6b9bd', '#c9707c'], ['#fff0e6', '#d6a998'], ['#e58d98', '#a94a5c']];
  for (let i = 0; i < roses.length; i++) s += uiRose(roses[i][0], roses[i][1], roses[i][2], tones[roses[i][3]][0], tones[roses[i][3]][1]);
  return s;
}

/** A baked croissant: overlapping rolls, darkest at their edges. */
function uiCroissant(p, t, ctx) {
  let s = '<defs>' + uiGrad('lcoCs', '#ffe0a0 0,#eda949 .32,#c4701f .66,#7a3a0c 1', [0.45, 0.26, 0.78]) + '</defs><ellipse cx="150" cy="172" rx="128" ry="12" fill="#000" opacity=".4"/>';
  const order = [-3, 3, -2, 2, -1, 1, 0], thick = [62, 58, 47, 27];
  for (let i = 0; i < order.length; i++) {
    const k = order[i], n = Math.abs(k), a = k * 13.5, rad = a * Math.PI / 180, r = thick[n], w = [50, 46, 41, 33][n];
    const x = 150 + Math.sin(rad) * 166, y = 246 - Math.cos(rad) * 160 + n * n * 2;
    // Each roll is fat in the middle and tucks under the next one in.
    let lines = '';
    for (let j = -2; j <= 2; j++) lines += '<path d="M' + uiN(j * w * 0.26) + ' ' + uiN(-r * (0.9 - Math.abs(j) * 0.1)) + ' Q' + uiN(j * w * 0.4) + ' 0 ' + uiN(j * w * 0.2) + ' ' + uiN(r * (0.88 - Math.abs(j) * 0.07)) + '" fill="none" stroke="' + (j % 2 ? '#ffe3a6' : '#7c3a0c') + '" stroke-opacity="' + (j % 2 ? 0.42 : 0.3) + '" stroke-width="1.5"/>';
    s += '<g transform="translate(' + uiN(x) + ' ' + uiN(y) + ') rotate(' + uiN(a * 1.5) + ')">' + (n < 3 ? '<ellipse rx="' + uiN(w * 0.95) + '" ry="' + uiN(r * 0.96) + '" cy="2" fill="#3b1704" opacity=".3"/>' : '') + '<path d="M0 ' + (-r) + ' C' + w + ' ' + (-r) + ' ' + uiN(w * 1.15) + ' ' + r + ' 0 ' + r + ' C' + uiN(-w * 1.15) + ' ' + r + ' ' + (-w) + ' ' + (-r) + ' 0 ' + (-r) + ' Z" fill="url(#lcoCs)" stroke="#5f2a08" stroke-width="1.8"/>' + lines + '</g>';
  }
  return s;
}

/** A printed business card on thick stock, a second one under it. {lines [name, what they do, contact]}. */
function uiBusinessCard(p, t, ctx) {
  const lines = p.lines || ['Your name', 'What you make', 'How to reach you'], tone = uiTone(ctx.c, p.tone, '#1f4d3f');
  const face = '<rect x="5" y="8" width="300" height="176" rx="7" fill="#8f8474"/><rect width="300" height="176" rx="7" y="3" fill="#c9bda9"/><rect width="300" height="176" rx="7" fill="url(#lcoBc)"/>';
  const size = Math.min(27, 246 / (Math.max(1, lines[0].length) * 0.56));
  let s = '<defs>' + uiGrad('lcoBc', '#fffdf6 0,#f6efe0 .55,#ddd1bb 1') + uiGrad('lcoBcF', '#9b6a1d 0,#f4d488 .45,#b27d28 1') + '</defs><g transform="translate(40 44) rotate(7 150 88)"><g opacity=".999">' + face + '</g><rect width="300" height="176" rx="7" fill="' + tone + '"/><rect x="11" y="11" width="278" height="154" rx="3" fill="none" stroke="url(#lcoBcF)" stroke-width="1.6"/></g>';
  s += '<g transform="translate(22 32) rotate(-5 150 88)">' + face + '<rect width="12" height="176" rx="5" fill="' + tone + '"/>'
    // The mark: an ear of wheat in foil.
    + '<g transform="translate(262 42)" stroke="url(#lcoBcF)" fill="url(#lcoBcF)"><path d="M0 28 V-16" stroke-width="2.4"/>' + [0, 1, 2, 3].map(function (i) { return '<path d="M0 ' + (18 - i * 11) + ' q-13 -3 -12 -14 q11 2 12 14 M0 ' + (18 - i * 11) + ' q13 -3 12 -14 q-11 2 -12 14" stroke="none"/>'; }).join('') + '</g>'
    + uiSvgText(34, 78, size, ctx.fonts.display, 700, '#26211b', lines[0])
    + (lines[1] ? uiSvgText(34, 101, 14, ctx.fonts.body, 500, '#6f6455', lines[1]) : '') + '<path d="M34 122 h42" stroke="url(#lcoBcF)" stroke-width="3"/>'
    + (lines[2] ? uiSvgText(34, 150, 15, ctx.fonts.body, 600, tone, lines[2]) : '') + '</g>';
  return s;
}

/**
 * Someone out on the street, feet at (0, 0), 236 units tall. phase (radians) is the
 * walk; still stands them with their back to us, looking in.
 */
function uiPasser(i, phase, still) {
  const look = [['#c2452f', '#262c3d', '#3a2418', '#e2a77f'], ['#d9a441', '#3d4250', '#16120f', '#8d5a3b'], ['#3d6f8e', '#2a2523', '#8a5a2c', '#f0c3a0'], ['#5c7a52', '#4a3f38', '#1d1714', '#c58a62'], ['#8a5578', '#20242f', '#c9a25c', '#f2c9a8'], ['#e4ddd0', '#31445c', '#2b1a12', '#74462c']][i % 6];
  const limb = function (x, y, a, b, la, lb, w, c, end) {
    const kx = x + Math.sin(a) * la, ky = y + Math.cos(a) * la, fx = kx + Math.sin(b) * lb, fy = ky + Math.cos(b) * lb;
    return '<path d="M' + uiN(x) + ' ' + uiN(y) + ' L' + uiN(kx) + ' ' + uiN(ky) + ' L' + uiN(fx) + ' ' + uiN(fy) + '" fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>' + end(fx, fy);
  };
  const shoe = function (x, y) { return '<path d="M' + uiN(x - 8) + ' ' + uiN(y - 5) + ' h12 q14 4 15 12 h-28 Z" fill="#14110f"/>'; };
  const hand = function (x, y) { return '<circle cx="' + uiN(x) + '" cy="' + uiN(y + 3) + '" r="6.5" fill="' + look[3] + '"/>'; };
  const leg = function (q, c) {
    const swing = still ? 0.03 * (q ? 1 : -1) : Math.sin(phase + q) * 0.46, bend = still ? 0 : Math.max(0, Math.cos(phase + q)) * 0.85;
    return limb(still ? (q ? 9 : -9) : 0, -112, swing, swing - bend, 54, 50, 19, c, still ? function (x, y) { return '<ellipse cx="' + uiN(x) + '" cy="' + uiN(y + 4) + '" rx="10" ry="6" fill="#14110f"/>'; } : shoe);
  };
  const arm = function (q, c) { const swing = still ? (q ? 0.12 : -0.12) : Math.sin(phase + q) * 0.42; return limb(still ? (q ? 23 : -23) : 0, -178, swing, swing + (still ? 0 : 0.3), 38, 34, 15, c, hand); };
  const dip = still ? 0 : Math.pow(Math.sin(phase), 2) * 10;
  const long = i % 3 === 1 ? 30 : 8;
  const shade = '<path d="M-21 -188 Q-25 -140 -22 ' + (-104 + long) + ' H-6 Q-12 -150 -8 -192 Z" fill="#000" opacity=".2"/>';
  let s = '<ellipse cx="4" cy="4" rx="44" ry="7" fill="#000" opacity=".5"/><g transform="translate(0 ' + uiN(dip) + ')">';
  s += (still ? '' : arm(0, look[0]) + '<g opacity=".999">' + arm(0, '#0004') + '</g>') + leg(Math.PI, look[1]) + '<g opacity=".4">' + leg(Math.PI, '#000') + '</g>' + leg(0, look[1]);
  s += '<path d="M-6 -206 h14 v18 h-14 Z" fill="' + look[3] + '"/><path d="M-20 -186 Q-14 -199 0 -199 Q17 -199 21 -186 Q26 -140 23 ' + (-104 + long) + ' Q0 ' + (-96 + long) + ' -22 ' + (-104 + long) + ' Q-25 -150 -20 -186 Z" fill="' + look[0] + '"/>' + shade;
  if (still) s += arm(0, look[0]) + arm(Math.PI, look[0]);
  // Head: hair all round from behind, a face in profile when walking.
  s += '<circle cx="2" cy="-218" r="18" fill="' + look[3] + '"/>';
  s += still ? '<path d="M-17 -216 a19 20 0 0 1 38 0 q0 ' + (i % 2 ? 30 : 14) + ' -19 ' + (i % 2 ? 30 : 14) + ' q-19 0 -19 ' + (i % 2 ? -30 : -14) + ' Z" fill="' + look[2] + '"/>'
    : '<path d="M19 -219 l5 6 -6 3 Z" fill="' + look[3] + '"/><path d="M19 -226 Q14 -240 0 -239 Q-19 -237 -18 -214 Q-18 ' + (i % 2 ? '-188 -8 -190' : '-203 -8 -203') + ' Q-5 -214 1 -220 Q10 -222 19 -226 Z" fill="' + look[2] + '"/>';
  if (!still) s += i % 2 ? '<path d="M0 -190 Q-18 -160 -16 -134" fill="none" stroke="#2a1a10" stroke-width="4"/><rect x="-30" y="-136" width="30" height="30" rx="5" fill="#7a4a26"/>' : '';
  if (i % 3 === 0) s += '<path d="M-11 -196 Q2 -188 13 -197" fill="none" stroke="' + look[1] + '" stroke-width="10" stroke-linecap="round"/>';
  return s + (still ? '' : '<g transform="translate(-2.5 1)" opacity=".28">' + arm(Math.PI, '#000') + '</g>' + arm(Math.PI, look[0])) + '</g>';
}

/**
 * A shop on a street, people walking past. {text (the sign), walkers (5), stopAt (s:
 * from then on some of them stop at the window), stops (how many, 2)}.
 */
function uiShopFront(p, t, ctx) {
  const text = p.text || 'BAKERY', walkers = p.walkers === undefined ? 5 : p.walkers, paint = uiTone(ctx.c, p.tone, '#173f38');
  let s = '<defs>' + uiGrad('lcoSf', '#fff 0 0,#fff .12 1,#fff .88 1,#fff 1 0') + uiGrad('lcoSfV', '#000 0,#000 .02 0,#000 .2 0,#000 1 0', 'y') + '<mask id="lcoSfM"><rect width="1000" height="700" fill="url(#lcoSf)"/></mask>'
    + uiGrad('lcoSfT', '#000 0 1,#000 1 0', 'y') + uiGrad('lcoSfB', '#000 0 0,#000 1 1', 'y') + uiGrad('lcoSfW', '#ffe2a6 0,#f3a94e .5,#8c4517 1', [0.5, 0.2, 0.85]) + uiGrad('lcoSfL', '#fff4d2 0 1,#ffcf7a .3 .55,#ffb34d 1 0', [0.5, 0.5, 0.5])
    + uiGrad('lcoSfP', '#ffc374 0 .62,#ffb35c .5 .24,#ffb35c 1 0', [0.5, 0.5, 0.5]) + uiGrad('lcoSfG', '#fff 0 .28,#fff .4 .04,#fff 1 0') + uiGrad('lcoSfA', '#000 0 0,#000 1 .42', 'y') + uiGrad('lcoSfD', '#fff3d6 0,#e9b566 .5,#a65f22 1', 'y') + '</defs><g mask="url(#lcoSfM)">';
  // Brick above the shop, going up into the dark.
  s += '<rect y="0" width="1000" height="560" fill="#5a3026"/>';
  for (let r = 0; r < 7; r++) for (let k = -1; k < 17; k++) s += '<rect x="' + (k * 62 + (r % 2) * 31) + '" y="' + (r * 19) + '" width="59" height="16" fill="' + ['#6d3a2c', '#7a4433', '#623328', '#804a38'][Math.floor(uiHash(r * 31 + k) * 4)] + '"/>';
  s += '<rect width="1000" height="128" fill="url(#lcoSfT)"/>';
  // The painted timber front and its sign.
  s += '<rect x="90" y="104" width="820" height="456" fill="' + paint + '"/><rect x="78" y="96" width="844" height="12" fill="' + paint + '"/><rect x="78" y="96" width="844" height="5" fill="#fff" opacity=".22"/><rect x="104" y="116" width="792" height="66" fill="#000" opacity=".24"/><rect x="104" y="180" width="792" height="2" fill="#fff" opacity=".14"/>';
  const size = Math.min(48, 700 / (Math.max(1, text.length) * 0.72));
  s += uiSvgText(502, 167, size, ctx.fonts.display, 800, '#000', text, 'text-anchor="middle" letter-spacing=".08em" opacity=".5"') + uiSvgText(500, 164, size, ctx.fonts.display, 800, '#f6d48c', text, 'text-anchor="middle" letter-spacing=".08em"');
  for (let k = 0; k < 4; k++) s += '<path d="M' + (200 + k * 200) + ' 98 q0 -24 18 -24" fill="none" stroke="#1b1512" stroke-width="5"/><path d="M' + (206 + k * 200) + ' 82 l24 -12 6 16 -20 8 Z" fill="#2a211c"/><ellipse cx="' + (222 + k * 200) + '" cy="120" rx="74" ry="56" fill="url(#lcoSfL)" opacity=".34"/>';
  // The lit room behind the window: lamps, shelves of bread, the counter's cakes.
  s += '<rect x="122" y="214" width="528" height="286" fill="#120b07"/><rect x="132" y="222" width="508" height="270" fill="url(#lcoSfW)"/>';
  for (let r = 0; r < 2; r++) {
    s += '<rect x="132" y="' + (318 + r * 56) + '" width="508" height="7" fill="#5c2f13"/><rect x="132" y="' + (325 + r * 56) + '" width="508" height="9" fill="#000" opacity=".2"/>';
    for (let k = 0; k < 12; k++) {
      const x = 156 + k * 42, y = 318 + r * 56, h = 13 + uiHash(k + r * 9) * 9;
      s += '<ellipse cx="' + x + '" cy="' + uiN(y - h * 0.75) + '" rx="18" ry="' + uiN(h) + '" fill="' + ['#b5651f', '#cf8a3a', '#8f4a17', '#dba256'][Math.floor(uiHash(k * 5 + r) * 4)] + '"/><path d="M' + (x - 10) + ' ' + uiN(y - h) + ' q10 -8 20 0" fill="none" stroke="#ffe2ae" stroke-width="2.4" opacity=".75"/>';
    }
    s += '<rect x="132" y="' + (318 + r * 56) + '" width="508" height="3" fill="#a9632c"/>';
  }
  s += '<rect x="132" y="452" width="508" height="40" fill="#4b2410"/><rect x="132" y="448" width="508" height="6" fill="#d99a56"/>';
  for (let k = 0; k < 4; k++) s += '<path d="M' + (190 + k * 132) + ' 222 v26" stroke="#2c1608" stroke-width="2.5"/><circle cx="' + (190 + k * 132) + '" cy="258" r="54" fill="url(#lcoSfL)"/><circle cx="' + (190 + k * 132) + '" cy="257" r="9" fill="#fffbe8"/>';
  s += '<svg x="404" y="334" width="92" height="122" viewBox="0 0 300 430">' + uiCake(p, t, ctx) + '</svg><svg x="168" y="398" width="104" height="58" viewBox="0 0 300 190">' + uiCroissant(p, t, ctx) + '</svg><svg x="524" y="402" width="92" height="52" viewBox="0 0 300 190">' + uiCroissant(p, t, ctx) + '</svg>';
  s += '<path d="M132 222 H320 L210 492 H132 Z" fill="url(#lcoSfG)"/><path d="M386 222 v270" stroke="' + paint + '" stroke-width="9"/><rect x="127" y="217" width="518" height="280" fill="none" stroke="' + paint + '" stroke-width="10"/><rect x="122" y="212" width="528" height="290" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="2"/>';
  // Panels under the window, then the door.
  for (let k = 0; k < 4; k++) s += '<rect x="' + (128 + k * 131) + '" y="512" width="120" height="38" fill="#000" opacity=".2"/><path d="M' + (128 + k * 131) + ' 550 h120 v-38" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="2"/>';
  s += '<rect x="690" y="212" width="182" height="348" fill="#0f1d1a"/><rect x="700" y="222" width="162" height="338" fill="' + paint + '"/><rect x="720" y="242" width="122" height="206" fill="url(#lcoSfD)"/><path d="M720 242 h66 l-44 206 h-22 Z" fill="url(#lcoSfG)"/><rect x="720" y="242" width="122" height="206" fill="none" stroke="#000" stroke-opacity=".4" stroke-width="3"/><rect x="720" y="466" width="122" height="76" fill="#000" opacity=".22"/><rect x="846" y="384" width="6" height="58" rx="3" fill="#f0c569"/>'
    + '<path d="M762 296 L781 276 L800 296" fill="none" stroke="#33241a" stroke-width="2"/><rect x="744" y="296" width="74" height="32" rx="4" fill="#fffaf0"/>' + uiSvgText(781, 319, 20, ctx.fonts.display, 800, '#1d3a33', 'OPEN', 'text-anchor="middle"');
  // The awning: striped cloth, a scalloped edge, its shadow on the glass.
  s += '<rect x="122" y="238" width="528" height="44" fill="url(#lcoSfT)" opacity=".6"/>';
  for (let k = 0; k < 14; k++) {
    const x0 = 118 + k * 38.3, x1 = x0 + 38.3, b0 = 92 + k * 41.6, b1 = b0 + 41.6, c = k % 2 ? '#f4ead7' : '#b23a2e';
    s += '<path d="M' + uiN(x0) + ' 188 H' + uiN(x1) + ' L' + uiN(b1) + ' 240 H' + uiN(b0) + ' Z" fill="' + c + '"/><path d="M' + uiN(b0) + ' 240 H' + uiN(b1) + ' v12 a20.8 13 0 0 1 -41.6 0 Z" fill="' + c + '"/><path d="M' + uiN(b0) + ' 240 H' + uiN(b1) + ' v12 a20.8 13 0 0 1 -41.6 0 Z" fill="#000" opacity=".16"/>';
  }
  s += '<path d="M118 188 H654 L674 240 H92 Z" fill="url(#lcoSfA)"/>';
  // The pavement, lit from the window.
  s += '<rect y="560" width="1000" height="140" fill="#2d2b2c"/><rect y="556" width="1000" height="7" fill="#15110f"/>';
  for (let k = -8; k < 20; k++) s += '<path d="M' + (k * 62 + 170) + ' 560 L' + (k * 88 + 2) + ' 700" stroke="#161415" stroke-width="2.4"/>';
  s += '<path d="M0 592 H1000 M0 636 H1000" stroke="#161415" stroke-width="2.4"/><svg x="0" y="563" width="1000" height="137" viewBox="0 0 1000 137" style="overflow:hidden"><ellipse cx="386" cy="0" rx="400" ry="132" fill="url(#lcoSfP)"/><ellipse cx="781" cy="0" rx="150" ry="104" fill="url(#lcoSfP)"/></svg><rect y="640" width="1000" height="60" fill="url(#lcoSfB)"/>';
  // People: each walks the street at their own pace and comes round again.
  const stops = p.stopAt === undefined ? 0 : p.stops === undefined ? 2 : p.stops, lap = 1300, people = [];
  for (let i = 0; i < walkers; i++) {
    const way = i % 2 ? -1 : 1, speed = 118 + uiHash(i + 3) * 46, off = (i + 0.35 + uiHash(i) * 0.3) / walkers * lap;
    const at = function (time) { return (((off + speed * time) % lap) + lap) % lap; };
    // Someone at the window when stopAt comes stops there; anyone else on reaching it.
    const x0 = at(p.stopAt || 0), near = way > 0 ? 340 : 550, spot = x0 >= near && x0 <= near + 410 ? x0 : near + 40 + i * 45 % 330;
    people.push({way: way, x: at(t), spot: spot, arrive: (p.stopAt || 0) + (((spot - x0) % lap) + lap) % lap / speed});
  }
  const last = people.map(function (who) { return who.arrive; }).sort(function (m, n) { return m - n; })[Math.min(stops, walkers) - 1];
  let back = '', front = '';
  for (let i = 0; i < walkers; i++) {
    const way = people[i].way, still = people[i].arrive <= last && t >= people[i].arrive, x = still ? people[i].spot : people[i].x;
    const px = way > 0 ? x - 150 : 1150 - x, row = still ? 0 : i % 3;
    const who = '<g transform="translate(' + uiN(px) + ' ' + (604 + row * 26) + ') scale(' + uiN(way * (0.98 + row * 0.07)) + ' ' + uiN(0.98 + row * 0.07) + ')">' + uiPasser(i, x / 31, still) + '</g>';
    if (row) front += who; else back += who;
  }
  return s + back + front + '</g>';
}

/**
 * A drop-off line: who is still there, second by second. {points (0-100, evenly
 * spaced), duration (s the line takes, 1.6), labels [start, end], tone}.
 */
function uiDropOff(p, t, ctx, at) {
  const c = ctx.c, points = p.points || [100, 64, 52, 46, 41, 38], labels = p.labels || [], tone = uiTone(c, p.tone, '#ff5a4f');
  const x0 = 92, x1 = 820, y0 = 60, y1 = 470, n = points.length - 1;
  const q = uiP(t, at, p.duration || 1.6) * n, k = Math.min(n - 1, Math.floor(q)), f = q - k;
  const px = function (i) { return uiLerp(x0, x1, i / n); }, py = function (v) { return uiLerp(y1, y0, v / 100); };
  // Monotone curve: level at the ends of each step it eases between, never above its points.
  const slope = function (i) { const a = i > 0 ? points[i] - points[i - 1] : null, b = i < n ? points[i + 1] - points[i] : null; return a === null ? b : b === null ? a : a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const value = function (i, u) { const a = points[i], b = points[i + 1], u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * slope(i) + (3 * u2 - 2 * u3) * b + (u3 - u2) * slope(i + 1); };
  let d = 'M' + x0 + ' ' + uiN(py(points[0]));
  for (let i = 0; i <= k; i++) for (let j = 1; j <= 12; j++) { const u = Math.min(j / 12, i === k ? f : 1); d += ' L' + uiN(px(i + u)) + ' ' + uiN(py(value(i, u))); if (u < j / 12) break; }
  const v = value(k, f), hx = px(q), hy = py(v);
  let s = '<defs>' + uiGrad('lcoDl' + tone.slice(1), '#ffffff 0,' + tone + ' .34,' + tone + ' 1') + uiGrad('lcoDa' + tone.slice(1), tone + ' 0 .42,' + tone + ' 1 0', 'y') + '</defs>';
  for (let i = 0; i < 3; i++) s += '<path d="M' + x0 + ' ' + py(i * 50) + ' H' + x1 + '" stroke="#fff" stroke-opacity="' + (i ? 0.13 : 0.4) + '" stroke-width="2"' + (i ? ' stroke-dasharray="3 9"' : '') + '/>' + uiSvgText(x0 - 18, py(i * 50) + 8, 22, ctx.fonts.mono, 500, '#8d8d92', i * 50 + '%', 'text-anchor="end"');
  s += '<path d="' + d + ' V' + y1 + ' H' + x0 + ' Z" fill="url(#lcoDa' + tone.slice(1) + ')"/><path d="' + d + '" fill="none" stroke="' + tone + '" stroke-opacity=".25" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/><path d="' + d + '" fill="none" stroke="url(#lcoDl' + tone.slice(1) + ')" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>';
  // People keep falling off the line, most of them where it drops the most.
  for (let j = 0; j < 6; j++) {
    const left = uiLerp(points[0], points[n], (j + 0.5) / 7), u = (t - at) / 1.8 + (j * 3 % 7) / 7, g = u - Math.floor(u);
    let i = 0;
    while (i < n - 1 && points[i + 1] > left) i++;
    const x = px(i + uiClamp((points[i] - left) / Math.max(1, points[i] - points[i + 1]))), y = py(left);
    if (x > hx || u < 1) continue;
    s += '<g transform="translate(' + uiN(x + 40 + 90 * g) + ' ' + uiN(y - 40 + 170 * g * g) + ') rotate(' + uiN(80 * g) + ') scale(1.5)" opacity="' + (0.95 * Math.min(1, g * 6) * (1 - g)).toFixed(3) + '" fill="#fff"><circle cy="-15" r="10"/><path d="M-14 20 V8 a14 14 0 0 1 28 0 V20 Z"/></g>';
  }
  s += '<path d="M' + uiN(hx) + ' ' + uiN(hy) + ' V' + y1 + '" stroke="#fff" stroke-opacity=".5" stroke-width="2"/><circle cx="' + uiN(hx) + '" cy="' + uiN(hy) + '" r="22" fill="' + tone + '" opacity=".3"/><circle cx="' + uiN(hx) + '" cy="' + uiN(hy) + '" r="11" fill="#fff"/>';
  s += uiSvgText(Math.min(hx, 730) + 18, hy - 30, 66, ctx.fonts.display, 800, '#fff', Math.round(v) + '%');
  if (labels[0]) s += uiSvgText(x0, y1 + 44, 24, ctx.fonts.mono, 600, '#b6b6ba', labels[0]);
  if (labels[1]) s += uiSvgText(x1, y1 + 44, 24, ctx.fonts.mono, 600, '#b6b6ba', labels[1], 'text-anchor="end"');
  return s;
}

// ---------------------------------------------------------------------------
// Kinds

/**
 * prop: one thing standing free. {name (a drawing, an illustration or an icon, which
 * sits on a lit tile in tone) or image, and the drawing's own props}.
 */
function uiProp(el, t, ctx) {
  const p = el.props, w = el.rect.width, h = el.rect.height, art = uiArtTable()[p.name];
  let inner = '';
  if (p.image) inner = '<img src="' + uiEsc(ctx.asset(p.image)) + '" decoding="sync" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain">';
  else if (art) inner = uiSvgBox(w, h, art.view, art.draw(p, t, ctx, el.at, uiCount(el, t)));
  else if (p.icon) {
    const tone = uiTone(ctx.c, p.tone, 'accent'), id = 'lcoIc' + tone.slice(1);
    inner = uiSvgBox(w, h, [100, 100], '<defs>' + uiGrad(id, '#ffffff 0 .42,#ffffff .45 .04,#000000 1 .3', 'y') + '</defs><rect x="4" y="4" width="92" height="92" rx="20" fill="' + tone + '"/><rect x="4" y="4" width="92" height="92" rx="20" fill="url(#' + id + ')"/><rect x="5.2" y="5.2" width="89.6" height="89.6" rx="18.8" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.6"/><g transform="translate(23 25) scale(2.25)" opacity=".35">' + p.icon.replace(/currentColor/g, '#000') + '</g><g transform="translate(23 23) scale(2.25)">' + p.icon.replace(/currentColor/g, '#fff') + '</g>');
  } else if (p.markup) {
    const k = Math.min(w / p.view[0], h / p.view[1]);
    inner = uiDiv('left:' + uiN((w - p.view[0] * k) / 2) + 'px;top:' + uiN(h - p.view[1] * k) + 'px;width:' + p.view[0] + 'px;height:' + p.view[1] + 'px;transform-origin:0 0;transform:scale(' + k.toFixed(4) + ')', p.markup);
  }
  return '<div style="position:absolute;inset:0;filter:drop-shadow(0 ' + uiN(h * 0.03) + 'px ' + uiN(h * 0.04) + 'px rgba(0,0,0,.55))">' + inner + '</div>';
}

/** The picture a post plays: its image, or a drawing on a counter in a warm room, pushing in slowly. */
function uiPostPicture(p, t, ctx, zoom) {
  if (p.image) return '<img src="' + uiEsc(ctx.asset(p.image)) + '" decoding="sync" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(' + zoom.toFixed(4) + ')">';
  const art = uiArtTable()[p.name] || uiArtTable().croissant, wide = art.view[0] > art.view[1] * 1.2, w = wide ? 292 : 262, h = w * art.view[1] / art.view[0];
  const key = (p.name || '').length;
  let s = '<defs>' + uiGrad('lcoPb', key % 2 ? '#6b5348 0,#3d2c26 .6,#1b1210 1' : '#2f5650 0,#1b3833 .6,#0c1a18 1', 'y') + uiGrad('lcoPb' + key, key % 2 ? '#a77b62 0,#694536 .55,#2c1b15 1' : '#4b7a70 0,#27504a .55,#0f2522 1', 'y') + uiGrad('lcoPw', '#d79a5d 0,#8f5527 .2,#4b2810 1', 'y') + uiGrad('lcoPk', '#fff1cf 0 .9,#ffd28a .4 .5,#ffc870 1 0', [0.5, 0.5, 0.5]) + uiGrad('lcoPs', '#000 0 .55,#000 1 0', [0.5, 0.5, 0.5]) + '</defs><rect width="372" height="806" fill="url(#lcoPb' + key + ')"/>';
  for (let i = 0; i < 15; i++) s += '<circle cx="' + uiN(uiHash(i + key) * 372) + '" cy="' + uiN(170 + uiHash(i * 3 + key) * 270) + '" r="' + uiN(14 + uiHash(i * 7) * 34) + '" fill="url(#lcoPk)" opacity="' + uiN(0.16 + uiHash(i * 11) * 0.34) + '"/>';
  s += '<ellipse cx="186" cy="380" rx="260" ry="250" fill="url(#lcoPk)" opacity=".4"/><rect y="560" width="372" height="246" fill="url(#lcoPw)"/><rect y="560" width="372" height="4" fill="#ffd9a3" opacity=".8"/>';
  for (let i = 0; i < 6; i++) s += '<path d="M0 ' + (580 + i * i * 7) + ' q90 ' + (6 - i * 2) + ' 190 0 t190 2" fill="none" stroke="#3a1c09" stroke-opacity=".35" stroke-width="2"/>';
  s += '<ellipse cx="172" cy="604" rx="' + uiN(w * 0.56) + '" ry="22" fill="url(#lcoPs)"/><svg x="' + uiN(172 - w / 2) + '" y="' + uiN(610 - h) + '" width="' + w + '" height="' + uiN(h) + '" viewBox="0 0 ' + art.view[0] + ' ' + art.view[1] + '">' + art.draw(p, t, ctx, -9) + '</svg>';
  return uiDiv('inset:0;transform-origin:50% 62%;transform:scale(' + zoom.toFixed(4) + ')', uiSvgBox(372, 806, [372, 806], s));
}

/**
 * post: a phone with a short video playing on it. {name (a drawing) or image, title,
 * handle, value, to, duration, suffix, label [views], stats {likes, comments, saves,
 * shares} (each runs up with the count), playing (true; false pauses it)}.
 */
function uiPost(el, t, ctx) {
  const p = el.props, w = el.rect.width, h = el.rect.height, k = Math.min(w / 400, h / 834), fonts = ctx.fonts;
  // A pause holds the picture where it was: time runs only while it plays.
  let ran = 0, from = el.at, on = (el.first || p).playing !== false;
  const beats = el.beats || [];
  for (let i = 0; i < beats.length && beats[i].at <= t; i++) if (beats[i].set.playing !== undefined) { if (on) ran += beats[i].at - from; from = beats[i].at; on = beats[i].set.playing !== false; }
  if (on) ran += t - from;
  const v = uiCount(el, t), goal = p.to === undefined ? p.value || 1 : p.to, share = goal ? uiClamp(v / goal) : 1;
  const number = uiCountFormat(v, p.suffix) + (p.suffix || ''), widest = Math.max(number.length, (uiCountFormat(goal, p.suffix) + (p.suffix || '')).length);
  const size = Math.min(92, 316 / (widest * 0.6));
  let over = '<defs>' + uiGrad('lcoPt', '#000 0 .82,#000 .6 .5,#000 1 0', 'y') + uiGrad('lcoPf', '#000 0 0,#000 .5 .6,#000 1 .9', 'y') + '</defs><rect width="372" height="330" fill="url(#lcoPt)"/><rect y="540" width="372" height="266" fill="url(#lcoPf)"/>';
  over += uiSvgText(30, 33, 16, fonts.body, 700, '#fff', '9:41') + '<rect x="312" y="21" width="27" height="13" rx="4" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.5"/><rect x="314.5" y="23.5" width="18" height="8" rx="2" fill="#fff"/><rect x="341" y="25" width="2" height="5" fill="#fff" opacity=".7"/><path d="M286 34 v-4 M291 34 v-7 M296 34 v-10 M301 34 v-13" stroke="#fff" stroke-width="3" stroke-linecap="round"/>';
  over += uiSvgText(186, 100 + size * 0.72, size, fonts.display, 800, '#fff', number, 'text-anchor="middle" letter-spacing="-.03em" style="font-variant-numeric:tabular-nums"') + uiSvgText(186, 100 + size * 0.72 + 46, 25, fonts.body, 600, '#fff', p.label || 'views', 'text-anchor="middle" opacity=".82"');
  // The side rail: a heart, a speech bubble, a bookmark, an arrow.
  const stats = p.stats || {}, rail = [['likes', 'M0 11 C-17 -1 -12 -14 -5 -13 Q-1 -12 0 -8 Q1 -12 5 -13 C12 -14 17 -1 0 11 Z'], ['comments', 'M-13 -2 a13 11.5 0 1 1 7 9.5 l-7 4 2 -7 q-2 -3 -2 -6.5 Z'], ['saves', 'M-9 -13 H9 V12 L0 5 L-9 12 Z'], ['shares', 'M-13 10 Q-11 -4 2 -5 V-12 L14 0 L2 11 V4 Q-7 3 -13 10 Z']].filter(function (item) { return stats[item[0]] !== undefined; });
  for (let i = 0; i < rail.length; i++) {
    const y = 678 - (rail.length - 1 - i) * 72;
    over += '<g transform="translate(337 ' + y + ') scale(1.25)"><path d="' + rail[i][1] + '" fill="#000" opacity=".35" transform="translate(0 1.5)"/><path d="' + rail[i][1] + '" fill="' + (i === 0 && rail[i][0] === 'likes' ? '#ff4262' : '#fff') + '"/></g>' + uiSvgText(337, y + 35, 17, fonts.body, 700, '#fff', uiCountShort(stats[rail[i][0]] * share), 'text-anchor="middle"');
  }
  const lines = p.title ? uiWrapText(p.title, 27, 2) : [], top = 772 - lines.length * 25;
  if (p.handle) over += '<circle cx="36" cy="' + (top - 24) + '" r="17" fill="' + uiTone(ctx.c, p.tone, 'accent') + '" stroke="#fff" stroke-width="2"/>' + uiSvgText(36, top - 17.5, 18, fonts.display, 800, '#fff', String(p.handle).replace('@', '').charAt(0).toUpperCase(), 'text-anchor="middle"') + uiSvgText(62, top - 18, 18, fonts.body, 700, '#fff', p.handle);
  for (let i = 0; i < lines.length; i++) over += uiSvgText(20, top + 17 + i * 25, 19, fonts.body, 500, '#fff', lines[i]);
  over += '<rect x="20" y="782" width="332" height="4" rx="2" fill="#fff" opacity=".3"/><rect x="20" y="782" width="' + uiN(4 + 328 * ((ran / 9) % 1)) + '" height="4" rx="2" fill="#fff"/>';
  if (!on) over += '<circle cx="186" cy="420" r="54" fill="#000" opacity=".5"/><path d="M168 388 L218 420 L168 452 Z" fill="#fff" stroke="#fff" stroke-width="7" stroke-linejoin="round"/>';
  over += '<rect x="130" y="12" width="112" height="32" rx="16" fill="#000"/><circle cx="224" cy="28" r="6" fill="#10182b"/><circle cx="222.5" cy="26.5" r="1.8" fill="#4e6aa5"/><path d="M0 0 H236 L44 806 H0 Z" fill="#fff" opacity=".045"/>';
  // The body: a metal band, its buttons, the black border of the glass.
  const body = '<defs>' + uiGrad('lcoPm', '#4a4c52 0,#c9ccd2 .012,#7b7e86 .03,#3c3e44 .5,#7b7e86 .97,#d5d8de .988,#4a4c52 1') + '</defs><rect x="0" y="152" width="6" height="32" rx="2" fill="#8d9097"/><rect x="0" y="208" width="6" height="62" rx="2" fill="#8d9097"/><rect x="0" y="284" width="6" height="62" rx="2" fill="#8d9097"/><rect x="394" y="226" width="6" height="96" rx="2" fill="#8d9097"/><rect x="3" y="0" width="394" height="834" rx="64" fill="url(#lcoPm)"/><rect x="4.2" y="1.2" width="391.6" height="831.6" rx="63" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.6"/><rect x="8" y="5" width="384" height="824" rx="59" fill="#050506"/>';
  return uiDiv('left:' + uiN((w - 400 * k) / 2) + 'px;top:' + uiN((h - 834 * k) / 2) + 'px;width:400px;height:834px;transform-origin:0 0;transform:scale(' + k.toFixed(4) + ')',
    uiSvgBox(400, 834, [400, 834], body) + uiDiv('left:14px;top:14px;width:372px;height:806px;border-radius:50px;overflow:hidden;background:#111', uiPostPicture(p, t, ctx, 1 + 0.07 * (1 - Math.exp(-ran / 5))) + uiSvgBox(372, 806, [372, 806], over)));
}

/**
 * laptop: an open laptop running a count. {title, value, to, duration, suffix (% adds a
 * bar, and a tick when it is done), tone silver | dark, image (its screen instead)}.
 */
function uiLaptop(el, t, ctx) {
  const p = el.props, w = el.rect.width, h = el.rect.height, k = Math.min(w / 480, h / 400), dark = p.tone === 'dark', v = uiCount(el, t), id = dark ? 'lcoLd' : 'lcoLs';
  const keys = dark ? '#0d0e10' : '#a3a6ac';
  let s = '<defs>' + uiGrad(id, dark ? '#45484e 0,#2c2e33 .5,#1b1c20 1' : '#f1f2f4 0,#cfd2d7 .5,#a9adb4 1', 'y') + uiGrad('lcoLf', '#cfd8ff 0 .2,#cfd8ff 1 0', [0.5, 0.5, 0.5]) + '</defs><ellipse cx="240" cy="384" rx="238" ry="15" fill="url(#lcoLf)"/>';
  s += '<rect x="38" y="2" width="404" height="262" rx="14" fill="' + (dark ? '#5b5e65' : '#e9ebee') + '"/><rect x="41" y="5" width="398" height="258" rx="12" fill="#08090a"/>';
  s += '<path d="M40 262 H440 L474 366 Q476 374 468 374 H12 Q4 374 6 366 Z" fill="url(#' + id + ')"/><path d="M6 366 Q4 374 12 374 H468 Q476 374 474 366 L476 374 Q474 384 462 384 H18 Q6 384 4 374 Z" fill="' + (dark ? '#0e0f11' : '#878b92') + '"/><path d="M40 262 H440 l1.6 5 H38.4 Z" fill="#000" opacity=".5"/>';
  for (let r = 0; r < 5; r++) {
    const y = 274 + r * 10.4, half = 178 + r * 4.4, n = 14 - (r % 2), gap = 3, kw = (half * 2 - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) s += '<rect x="' + uiN(240 - half + i * (kw + gap)) + '" y="' + uiN(y) + '" width="' + uiN(kw) + '" height="8" rx="1.8" fill="' + keys + '"/>';
  }
  s += '<path d="M176 332 H304 L309 366 H171 Z" fill="' + (dark ? '#3b3d43' : '#c3c6cc') + '" stroke="#000" stroke-opacity=".18"/><path d="M12 371 H468" stroke="#fff" stroke-opacity="' + (dark ? 0.22 : 0.8) + '" stroke-width="1.6"/>';
  let face = '';
  if (p.image) face = '<img src="' + uiEsc(ctx.asset(p.image)) + '" decoding="sync" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">';
  else {
    const number = uiCountFormat(v, p.suffix), goal = uiCountFormat(Math.max(v, p.to || 0), p.suffix), size = Math.min(84, 300 / ((goal.length + (p.suffix || '').length * 0.6) * 0.58)), done = p.suffix === '%' && v >= 100;
    let g = '<rect width="378" height="234" fill="#fbfbfd"/><rect width="378" height="26" fill="#e8e9ee"/><circle cx="15" cy="13" r="4.5" fill="#ff5f57"/><circle cx="30" cy="13" r="4.5" fill="#febc2e"/><circle cx="45" cy="13" r="4.5" fill="#28c840"/>' + (p.title ? uiSvgText(28, 64, 19, ctx.fonts.body, 600, '#6a6d78', p.title) : '');
    g += '<text x="26" y="' + uiN(82 + size * 0.78) + '" font-family="' + ctx.fonts.display + '" font-weight="800" font-size="' + uiN(size) + '" fill="#111318" letter-spacing="-.03em" style="font-variant-numeric:tabular-nums">' + number + (p.suffix ? '<tspan font-size="' + uiN(size * 0.6) + '">' + uiEsc(p.suffix) + '</tspan>' : '') + '</text>';
    if (p.suffix === '%') g += '<rect x="28" y="186" width="322" height="15" rx="7.5" fill="#e2e4ec"/><rect x="28" y="186" width="' + uiN(Math.max(15, 322 * uiClamp(v / 100))) + '" height="15" rx="7.5" fill="' + (done ? '#1fa854' : '#2866f0') + '"/>';
    if (done) g += '<circle cx="336" cy="56" r="17" fill="#1fa854"/><path d="M328 56 l6 6 10 -12" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>';
    face = uiSvgBox(378, 234, [378, 234], g);
  }
  return uiDiv('left:' + uiN((w - 480 * k) / 2) + 'px;top:' + uiN(h - 400 * k) + 'px;width:480px;height:400px;transform-origin:0 0;transform:scale(' + k.toFixed(4) + ')',
    uiSvgBox(480, 400, [480, 400], s) + uiDiv('left:51px;top:15px;width:378px;height:234px;border-radius:4px;overflow:hidden', face));
}

/**
 * token: one line of text taken apart. {parts [{text, tone, label, at, dropAt}], size,
 * focus, zoom, faint}. A part takes its colour and underline at its `at` (the element's
 * entrance by default); a part without a tone stays plain; at dropAt it is struck out
 * and falls away. focus (a part's index or several, changed on beats) dims the rest to
 * faint (0.25) and hangs that part's label under it; null lets go. zoom (0-1) brings the
 * camera in until the focused part is that share of the width.
 */
function uiToken(el, t, ctx) {
  const p = el.props, parts = p.parts || [], w = el.rect.width, h = el.rect.height, beats = el.beats || [];
  const chars = parts.reduce(function (n, part) { return n + part.text.length; }, 0) || 1, adv = 0.6;
  const size = Math.min(p.size || 999, w / (chars * adv), h * 0.48), x0 = (w - chars * adv * size) / 2, base = size * 0.93;
  // The view now, the one before it, and how far the change has come.
  let now = el.first || p, was = now, since = el.at;
  for (let i = 0; i < beats.length && beats[i].at <= t; i++) { const set = beats[i].set; if (set.focus !== undefined || set.zoom !== undefined || set.faint !== undefined) { was = now; now = Object.assign({}, now, set); since = beats[i].at; } }
  const turn = uiOutCubic(uiP(t, since, 0.22)), dive = uiOutExpo(uiP(t, since, 0.5));
  const has = function (view, i) { return Array.isArray(view.focus) ? view.focus.indexOf(i) >= 0 : view.focus === i; };
  const lit = function (view, i) { return view.focus === undefined || view.focus === null || has(view, i) ? 1 : view.faint === undefined ? 0.25 : view.faint; };
  // Where a view's camera is: [middle of what it looks at, how close].
  const shot = function (view) {
    let n = 0, a = chars, b = 0;
    for (let i = 0; i < parts.length; i++) { if (view.zoom && has(view, i)) { a = Math.min(a, n); b = Math.max(b, n + parts[i].text.length); } n += parts[i].text.length; }
    return b > a ? [x0 + (a + b) / 2 * adv * size, view.zoom * w / ((b - a) * adv * size)] : [w / 2, 1];
  };
  const from = shot(was), to = shot(now), close = Math.exp(uiLerp(Math.log(from[1]), Math.log(to[1]), dive)) * (to[1] > 1 ? 1 + 0.03 * Math.max(0, t - since) : 1), mid = uiLerp(from[0], to[0], dive);
  let s = '', n = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i], x = x0 + n * adv * size, pw = part.text.length * adv * size, at = part.at === undefined ? el.at : part.at;
    n += part.text.length;
    const tone = part.tone ? uiTone(ctx.c, part.tone) : '#ffffff', on = part.tone && t >= at, grow = uiOutExpo(uiP(t, at, 0.4)), flash = on ? 1 - uiP(t, at, 0.45) : 0;
    let g = uiSvgText(x, base, size, ctx.fonts.mono, 700, on ? tone : '#ffffff', part.text, 'xml:space="preserve" textLength="' + uiN(pw) + '" lengthAdjust="spacingAndGlyphs"');
    if (on && now.zoom === undefined) g += '<rect x="' + uiN(x + size * 0.04) + '" y="' + uiN(size * 1.04) + '" width="' + uiN((pw - size * 0.08) * grow) + '" height="' + uiN(Math.max(3, size * 0.055)) + '" fill="' + tone + '"/>';
    if (flash > 0 && part.at !== undefined) g += '<rect x="' + uiN(x - size * 0.05) + '" y="' + uiN(size * 0.02) + '" width="' + uiN(pw + size * 0.1) + '" height="' + uiN(size * 1.16) + '" rx="' + uiN(size * 0.1) + '" fill="' + tone + '" fill-opacity="' + uiN(flash * 0.16) + '" stroke="' + tone + '" stroke-opacity="' + uiN(flash * 0.8) + '" stroke-width="2"/>';
    if (part.dropAt !== undefined && t >= part.dropAt) {
      const cut = uiOutCubic(uiP(t, part.dropAt, 0.14)), fall = Math.max(0, t - part.dropAt - 0.3), gone = 1 - uiP(fall, 0.35, 0.2);
      g = gone ? '<g transform="translate(0 ' + uiN(size * 9 * fall * fall) + ') rotate(' + uiN(70 * fall) + ' ' + uiN(x + pw / 2) + ' ' + uiN(size * 0.6) + ')" opacity="' + uiN(gone) + '">' + g + '<path d="M' + uiN(x - size * 0.06) + ' ' + uiN(size * 0.86) + ' l' + uiN((pw + size * 0.12) * cut) + ' ' + uiN(-size * 0.6 * cut) + '" stroke="' + ctx.c.alert + '" stroke-width="' + uiN(size * 0.12) + '" stroke-linecap="round"/></g>' : '';
    }
    s += '<g opacity="' + uiN(uiLerp(lit(was, i), lit(now, i), turn)) + '">' + g + '</g>';
    const label = part.label && (has(now, i) ? turn : has(was, i) ? 1 - turn : 0);
    if (label) {
      const ls = Math.max(20, Math.min(30, size * 0.27)), half = part.label.length * ls * 0.39, mid2 = x + pw / 2, lx = uiClamp(mid2, Math.min(w / 2, half), Math.max(w / 2, w - half)), y = size * 1.14;
      s += '<g opacity="' + uiN(label) + '"><path d="M' + uiN(mid2) + ' ' + uiN(y) + ' v' + uiN(size * 0.22 * label) + '" stroke="' + tone + '" stroke-width="2.5"/><circle cx="' + uiN(mid2) + '" cy="' + uiN(y + size * 0.22 * label) + '" r="4.5" fill="' + tone + '"/>' + uiSvgText(lx, y + size * 0.22 + ls * 1.3, ls, ctx.fonts.body, 600, '#fff', part.label.toUpperCase(), 'text-anchor="middle" letter-spacing=".1em"') + '</g>';
    }
  }
  if (close !== 1) s = '<g transform="translate(' + uiN(w / 2) + ' ' + uiN(size * 0.6) + ') scale(' + close.toFixed(4) + ') translate(' + uiN(-mid) + ' ' + uiN(-size * 0.6) + ')">' + s + '</g>';
  return uiSvgBox(w, h, [w, h], s);
}

/**
 * leader: a small uppercase label in its rect, and a thin line drawn to it from the
 * element it names. {text, sub, target (a top-level element's id)}.
 */
function uiLeader(el, t, ctx) {
  const p = el.props, w = el.rect.width, h = el.rect.height, size = Math.min(26, h * 0.5), text = String(p.text || '').toUpperCase();
  const target = (ctx.list || []).filter(function (other) { return other.id && other.id === p.target; })[0];
  let s = '';
  if (target) {
    // From the near edge of the label's words to the nearest point of the target, wherever it has travelled to.
    const pose = uiPoseAt(target, t), rw = target.rect.width * pose.s, rh = target.rect.height * pose.s, r = {x: pose.x - rw / 2, y: pose.y - rh / 2, width: rw, height: rh}, cx = pose.x - el.rect.x, cy = pose.y - el.rect.y;
    const side = cx < 0 ? -1 : cx > w ? 1 : 0, up = cy < h / 2, half = Math.min(w / 2, text.length * size * 0.38) + 12, from = side ? [w / 2 + side * half, h / 2] : [w / 2, up ? -8 : h + 8];
    const to = [uiClamp(from[0], r.x - el.rect.x, r.x + r.width - el.rect.x), uiClamp(from[1], r.y - el.rect.y, r.y + r.height - el.rect.y)];
    const q = uiOutCubic(uiP(t, el.at, 0.3));
    s = '<path d="M' + uiN(to[0]) + ' ' + uiN(to[1]) + ' L' + uiN(uiLerp(to[0], from[0], q)) + ' ' + uiN(uiLerp(to[1], from[1], q)) + '" stroke="#fff" stroke-opacity=".55" stroke-width="2"/><circle cx="' + uiN(to[0]) + '" cy="' + uiN(to[1]) + '" r="4.5" fill="#fff"/>';
  }
  return uiSvgBox(w, h, [w, h], s + uiSvgText(w / 2, p.sub ? h * 0.42 : h / 2 + size * 0.36, size, ctx.fonts.body, 600, '#fff', text, 'text-anchor="middle" letter-spacing=".1em"') + (p.sub ? uiSvgText(w / 2, h * 0.86, size * 0.88, ctx.fonts.body, 400, '#a5a5aa', p.sub, 'text-anchor="middle"') : ''));
}

export {uiObjectTable, uiArtTable, uiSvgBox, uiCount, uiCountFormat, uiCountShort, uiWrapText, uiCrown, uiRose, uiLeaf, uiCake, uiCroissant, uiBusinessCard, uiPasser, uiShopFront, uiDropOff, uiProp, uiPostPicture, uiPost, uiLaptop, uiToken, uiLeader};
