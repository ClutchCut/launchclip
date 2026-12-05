// Two ui-scene object kinds that carry a whole scene: reading (one name or code
// read part by part on a lit bar) and tills (a row of checkouts opening). Same rules as
// ui-objects.mjs, which lists them in uiObjectTable; a pure function of t.

import {uiClamp, uiP, uiLerp, uiOutCubic, uiInOut, uiN, uiTone} from './ui-paint.mjs';
import {uiSvgBox, uiCount, uiGrad, uiSvgText} from './ui-objects.mjs';

/** Two #rrggbb colours mixed. */
function uiMix(a, b, q) {
  let s = '#';
  for (let i = 1; i < 7; i += 2) s += Math.round(uiLerp(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), uiClamp(q))).toString(16).padStart(2, '0');
  return s;
}

/** A soft round light. */
function uiGlow(x, y, rx, ry, tone, strength) {
  const id = 'lcsG' + tone.slice(1);
  return '<defs>' + uiGrad(id, tone + ' 0 .9,' + tone + ' .35 .36,' + tone + ' .7 .08,' + tone + ' 1 0', [0.5, 0.5, 0.5]) + '</defs><ellipse cx="' + uiN(x) + '" cy="' + uiN(y) + '" rx="' + uiN(rx) + '" ry="' + uiN(ry) + '" fill="url(#' + id + ')" opacity="' + uiN(uiClamp(strength)) + '"/>';
}

/**
 * reading: a name or code read part by part on one bar. The parts being read swell on the
 * bar, the rest shrink and dim, and the bar is lit under what is read. {line (the bar's y in
 * the rect), views: [{at, text, lit: [character], grow, rest, fill: [from, to] 0-1, notes:
 * [{under, text, at, size}], glow, tone, duration}], peel: {under, at, shineAt}}: that character is a sticker, and falls off at `at`.
 */
function uiReading(el, t, ctx) {
  const p = el.props, w = el.rect.width, h = el.rect.height, line = p.line === undefined ? h * 0.62 : p.line, views = p.views || [], adv = 0.6, peel = p.peel;
  if (!views.length) return '';
  let n = 0;
  while (n + 1 < views.length && t >= views[n + 1].at) n++;
  const now = views[n], was = n ? views[n - 1] : now, next = views[n + 1];
  const q = n ? uiInOut(uiP(t, now.at, Math.min(now.duration || 0.6, next ? next.at - now.at : 9))) : 1;
  const tone = function (v) { return uiTone(ctx.c, v.tone, 'accent'); };
  // Where each character of a view stands.
  const layout = function (v) {
    const text = Array.from(v.text || ''), lit = v.lit || [], rest = v.rest === undefined ? (lit.length ? 0.28 : 1) : v.rest;
    const weight = function (i) { return lit.indexOf(i) >= 0 ? v.grow || 1 : lit.length && !rest ? 0 : 1; };
    let sum = 0, x = 0, most = 0;
    text.forEach(function (c, i) { sum += weight(i); most = Math.max(most, weight(i)); });
    const unit = Math.min(w / (sum || 1), line * 1.5 * adv / (most || 1));
    x = (w - sum * unit) / 2;
    return text.map(function (c, i) { const a = {c: c, x: x, w: weight(i) * unit, lit: lit.indexOf(i) >= 0 ? 1 : 0, op: lit.indexOf(i) >= 0 ? 1 : rest}; x += a.w; return a; });
  };
  const A = layout(was), B = layout(now), same = was.text === now.text;
  const mixed = same ? B.map(function (b, i) { const a = A[i]; return {c: b.c, x: uiLerp(a.x, b.x, q), w: uiLerp(a.w, b.w, q), lit: uiLerp(a.lit, b.lit, q), op: uiLerp(a.op, b.op, q)}; }) : B;
  const colour = uiMix(tone(was), tone(now), q), bright = function (v) { return v.glow === undefined ? 0.22 : v.glow; }, glow = uiLerp(bright(was), bright(now), q);
  const named = peel && views.filter(function (v) { return v.at <= peel.at; }).pop().text, peeled = peel && Array.from(named)[peel.under];
  const sheen = peel && peel.shineAt !== undefined ? uiP(t, peel.shineAt, 1.1) : 0;
  const sticker = function (size, shine) {
    const m = size * 0.3;
    let s = '<defs>' + uiGrad('lcrS', '#8fb6ff 0,' + tone(views[0]) + ' .5,#2f62c8 1', 'y') + '<linearGradient id="lcrG" gradientUnits="userSpaceOnUse" x1="' + uiN(size * (shine * 2.2 - 1)) + '" y1="' + uiN(-size * 0.75) + '" x2="' + uiN(size * (shine * 2.2 - 0.6)) + '" y2="' + uiN(-size * 0.6) + '"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>';
    const text = function (fill, more) { return uiSvgText(m, 0, size, ctx.fonts.mono, 800, fill, peeled, 'text-anchor="middle" stroke-linejoin="round" ' + more); };
    s += text('#eef3ff', 'stroke="#eef3ff" stroke-width="' + uiN(size * 0.075) + '"') + text('url(#lcrS)', '');
    return s + (shine > 0 && shine < 1 ? text('url(#lcrG)', 'stroke="url(#lcrG)" stroke-width="' + uiN(size * 0.075) + '"') : '');
  };
  const chars = function (list, text, show) {
    let s = '';
    list.forEach(function (a, i) {
      const size = a.w / adv, op = a.op * show;
      if (size < 4 || op < 0.005) return;
      if (glow && a.lit && !(peel && i === peel.under && t >= peel.at && text === named)) s += uiGlow(a.x + a.w / 2, line - 16 - size * 0.34, a.w * 0.75 + 40, size * 0.62, colour, a.lit * show * glow * (0.94 + 0.06 * Math.sin(t * 5)));
      if (peel && i === peel.under && text === named) {
        if (t < peel.at) s += '<g transform="translate(' + uiN(a.x) + ' ' + uiN(line - 16) + ')" opacity="' + uiN(op) + '">' + sticker(size, sheen) + '</g>';
        // What the sticker leaves behind: its outline in the dust.
        else {
          const before = was.at <= peel.at, end = B[i] || a, dust = now.at <= peel.at ? 0 : before ? end.lit * q : a.lit;
          const seen = now.at <= peel.at ? 0.3 * uiP(t, peel.at + 0.2, 0.5) : before ? uiLerp(0.3, end.op * (end.lit ? 1 : 1.5), q) : a.op * (a.lit ? 1 : 1.5);
          s += uiSvgText(a.x, line - 16, size, ctx.fonts.mono, 700, '#0b0f17', a.c, 'stroke="' + uiMix('#8592ab', colour, dust) + '" stroke-width="' + uiN(Math.max(3, size * 0.014)) + '" opacity="' + uiN(uiClamp(show * seen)) + '"');
        }
        return;
      }
      s += uiSvgText(a.x, line - 16, size, ctx.fonts.mono, 700, uiMix('#eef3ff', colour, a.lit * 0.85), a.c, 'opacity="' + uiN(op) + '"');
    });
    return s;
  };
  let s = same ? chars(mixed, now.text, 1) : chars(A, was.text, 1 - uiP(q, 0, 0.5)) + chars(B, now.text, uiP(q, 0.45, 0.55));
  // The bar, and the part of it that is lit.
  const runs = function (v, list) {
    if (v.fill) return [[v.fill[0] * w, v.fill[1] * w]];
    const out = [];
    (v.lit || []).forEach(function (i) { const a = list[i], b = out[out.length - 1]; if (b && Math.abs(b[1] - a.x) < 1) b[1] = a.x + a.w; else out.push([a.x, a.x + a.w]); });
    return out;
  };
  const from = runs(was, A), to = runs(now, B), bar = uiLerp(was.bar === undefined ? 1 : was.bar, now.bar === undefined ? 1 : now.bar, q), id = 'lcrB' + Math.round(el.at * 100);
  s += '<g opacity="' + uiN(bar) + '"><rect y="' + line + '" width="' + w + '" height="16" rx="8" fill="#1b2230"/>';
  for (let i = 0; i < Math.max(from.length, to.length); i++) {
    const mid = function (r) { return [(r[0] + r[1]) / 2, (r[0] + r[1]) / 2]; }, a = from[i] || mid(to[i]), b = to[i] || mid(from[i]), x = uiLerp(a[0], b[0], q), x2 = uiLerp(a[1], b[1], q);
    // The lit stretch throws a little light on what the bar stands on.
    if (x2 - x > 1) s += uiGlow((x + x2) / 2, line + 16, (x2 - x) * 0.7, 70, colour, 0.35 * bar * uiLerp(was.fill ? 0 : 1, now.fill ? 0 : 1, q)) + '<rect x="' + uiN(x) + '" y="' + line + '" width="' + uiN(x2 - x) + '" height="16" rx="' + uiN(Math.min(8, (x2 - x) / 2)) + '" fill="' + colour + '"/>';
  }
  s += '</g>';
  // What a part means, under it.
  const notes = function (v, list, show) {
    (v.notes || []).forEach(function (note) {
      const a = list[note.under], size = note.size || 120, half = note.text.length * size * 0.29, held = v === now && n && (was.notes || []).some(function (b) { return b.text === note.text; }), on = (held ? 1 : uiOutCubic(uiP(t, note.at === undefined ? v.at : note.at, 0.35))) * show;
      if (on) s += uiSvgText(uiClamp(a.x + a.w / 2, half, w - half), line + 36 + size * 0.84 + 14 * (1 - on), size, ctx.fonts.display, 800, '#eef3ff', note.text, 'text-anchor="middle" letter-spacing="-.02em" opacity="' + uiN(on) + '"');
    });
  };
  const keep = function (v, other) { return {at: v.at, notes: (v.notes || []).filter(function (a) { return !(other.notes || []).some(function (b) { return b.text === a.text; }); })}; };
  notes(now, mixed, 1);
  if (n) notes(keep(was, now), A, 1 - uiP(q, 0, 0.4));
  let html = uiSvgBox(w, h, [w, h], s);
  if (peel && t >= peel.at && t < peel.at + 2.6) {
    // The glue gives up: a corner lifts, it swings by the other one, then it drifts down like a leaf.
    const v = views.filter(function (x) { return x.at <= peel.at; }).pop(), a = layout(v)[peel.under], size = a.w / adv, age = t - peel.at, go = Math.max(0, age - 0.62);
    const lift = uiInOut(uiP(age, 0, 0.4)), swing = 17 * (1 - Math.exp(-5 * age) * Math.cos(9 * age)) * lift;
    const x = 80 * Math.sin(go * 3.3), y = 230 * go + 620 * go * go, ry = -22 * lift + 30 * Math.sin(go * 3.2), rx = 16 * lift + 12 * Math.sin(go * 2.7), rz = swing - 30 * Math.sin(go * 2.2);
    const W = size * 0.8, H = size * 0.95;
    html += '<div style="position:absolute;left:' + uiN(a.x - size * 0.1) + 'px;top:' + uiN(line - 16 - size * 0.84) + 'px;width:' + uiN(W) + 'px;height:' + uiN(H) + 'px;transform-origin:' + uiN(uiLerp(12, 50, uiP(go, 0, 0.5))) + '% ' + uiN(uiLerp(10, 50, uiP(go, 0, 0.5))) + '%;transform:translate(' + uiN(x) + 'px,' + uiN(y) + 'px) perspective(1600px) rotateX(' + uiN(rx) + 'deg) rotateY(' + uiN(ry) + 'deg) rotate(' + uiN(rz) + 'deg)">' + uiSvgBox(W, H, [W, H], '<g transform="translate(' + uiN(size * 0.1) + ' ' + uiN(size * 0.84) + ')">' + sticker(size, uiClamp(0.5 + ry / 100)) + '</g>') + '</div>';
  }
  return html;
}

/** tills: a row of checkouts opening left to right as the count runs; we step back as they come. {count (the fewest it shows room for), faint, value, to, duration}. */
function uiTills(el, t, ctx) {
  const w = el.rect.width, h = el.rect.height, open = uiCount(el, t), n = Math.ceil(open), step = w / Math.max(el.props.count || 4, open), lh = Math.min(step * 0.66, h * 0.36), lw = lh / 0.82;
  let s = '<defs>' + uiGrad('lctC', '#e9f1ff 0 .5,#e9f1ff .55 .14,#e9f1ff 1 0', 'y') + '</defs>';
  for (let i = 0; i < n; i++) {
    const on = uiClamp(open - i), x = (i + 0.5) * step, top = h * 0.12;
    if (!on) continue;
    s += '<g opacity="' + uiN(on) + '"><path d="M' + uiN(x - lw * 0.4) + ' ' + uiN(top + lh) + ' L' + uiN(x - step * 0.95) + ' ' + uiN(h) + ' H' + uiN(x + step * 0.95) + ' L' + uiN(x + lw * 0.4) + ' ' + uiN(top + lh) + ' Z" fill="url(#lctC)" opacity=".7"/>';
    s += '<path d="M' + uiN(x) + ' ' + uiN(top + lh) + ' V' + uiN(h * 0.72) + '" stroke="#8d9ab2" stroke-width="5"/><rect x="' + uiN(x - lw / 2) + '" y="' + uiN(top) + '" width="' + uiN(lw) + '" height="' + uiN(lh) + '" rx="8" fill="#f4f8ff"/>' + uiSvgText(x, top + lh * 0.79, lh * 0.8, ctx.fonts.display, 800, '#111827', String(i + 1), 'text-anchor="middle"');
    // The cashier behind the belt.
    s += '<circle cx="' + uiN(x) + '" cy="' + uiN(h * 0.7) + '" r="' + uiN(step * 0.17) + '" fill="#dfe8f8"/><path d="M' + uiN(x - step * 0.28) + ' ' + uiN(h * 0.86) + ' q0 ' + uiN(-h * 0.1) + ' ' + uiN(step * 0.28) + ' ' + uiN(-h * 0.1) + ' t' + uiN(step * 0.28) + ' ' + uiN(h * 0.1) + ' Z" fill="#4f8cff"/><rect x="' + uiN(x - step * 0.42) + '" y="' + uiN(h * 0.85) + '" width="' + uiN(step * 0.84) + '" height="' + uiN(h * 0.13) + '" rx="5" fill="#5c6880"/><rect x="' + uiN(x - step * 0.42) + '" y="' + uiN(h * 0.85) + '" width="' + uiN(step * 0.84) + '" height="9" rx="4" fill="#cfdaf0"/></g>';
  }
  return uiSvgBox(w, h, [w, h], '<g opacity="' + (el.props.faint === undefined ? 1 : el.props.faint) + '">' + s + '</g>');
}

export {uiMix, uiGlow, uiReading, uiTills};
