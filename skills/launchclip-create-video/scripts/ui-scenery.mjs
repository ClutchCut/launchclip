// The ui-scene's big drawings: a prop that fills the stage and has its own
// camera, depth and light, for a moment the whole frame should carry. Each tells
// one story any topic can use: steps (versions of a thing, one of them lit), dial
// (one value among its neighbours, or a ride through them), burner (how
// much something burns), stopwatch, and render (a film being made).
// They share one prop: levels [{text, at, note, tone, size}]. Same rules as
// ui-objects.mjs, which lists them in uiArtTable; a pure function of t.

import {uiClamp, uiP, uiLerp, uiOutExpo, uiOutCubic, uiHash, uiN, uiTone, uiGrad, uiSvgText} from './ui-paint.mjs';

/** Two #rrggbb colours mixed. */
function uiMix(a, b, q) {
  let s = '#';
  for (let i = 1; i < 7; i += 2) s += Math.round(uiLerp(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), uiClamp(q))).toString(16).padStart(2, '0');
  return s;
}

/** Which level is on at t (-1 before the first), and how long it has been. */
function uiLevelAt(levels, t) {
  let i = -1;
  while (i + 1 < levels.length && t >= levels[i + 1].at) i++;
  return {i: i, age: i < 0 ? 0 : t - levels[i].at};
}

/** A soft round light. */
function uiGlow(x, y, rx, ry, tone, strength) {
  const id = 'lcsG' + tone.slice(1);
  return '<defs>' + uiGrad(id, tone + ' 0 .9,' + tone + ' .35 .36,' + tone + ' .7 .08,' + tone + ' 1 0', [0.5, 0.5, 0.5]) + '</defs><ellipse cx="' + uiN(x) + '" cy="' + uiN(y) + '" rx="' + uiN(rx) + '" ry="' + uiN(ry) + '" fill="url(#' + id + ')" opacity="' + uiN(uiClamp(strength)) + '"/>';
}

/** A camera on a stage: yaw and pitch (deg), where it looks and how close. Returns a projector for (x, y up, z away). */
function uiCam(yaw, pitch, zoom, cx, cy, lookY) {
  const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180;
  return function (x, y0, z) {
    const y = y0 - lookY, x1 = x * Math.cos(a) - z * Math.sin(a), z1 = x * Math.sin(a) + z * Math.cos(a), y1 = y * Math.cos(b) - z1 * Math.sin(b) * -1, z2 = -y * Math.sin(b) + z1 * Math.cos(b);
    const k = zoom * 1900 / Math.max(200, 1900 + z2);
    return [cx + x1 * k, cy - y1 * k, k];
  };
}

/** steps: solid blocks with a number on each, dropping in at their `at`; the one at focus is lit. {levels, focus, litAt}. */
function uiSteps(p, t, ctx, at) {
  const levels = p.levels, n = levels.length, focus = p.focus === undefined ? -1 : p.focus, tone = uiTone(ctx.c, p.tone, 'accent');
  const lit = uiOutCubic(uiP(t, p.litAt === undefined ? at : p.litAt, 0.3)), w = 226, gap = 20, d = 200;
  let shake = 0;
  for (let i = 0; i < n; i++) { const age = t - levels[i].at - 0.16; if (age > 0 && age < 0.35) shake += Math.sin(age * 70) * 9 * (1 - age / 0.35); }
  const age = t - at, cam = uiCam(uiLerp(26, -20, uiP(age, -0.2, 4.4)), 9, uiLerp(1.5, 0.93, uiOutCubic(uiP(age, 0, 1.1))), 540 + 330 * (1 - uiOutCubic(uiP(age, 0, 1.1))), 520 + shake, 270);
  const q = function (points) { return points.map(function (a) { return uiN(a[0]) + ' ' + uiN(a[1]); }).join(' '); };
  let s = '<defs>' + uiGrad('lcsSf', '#5b606b 0,#30333b .5,#15171b 1', 'y') + uiGrad('lcsSl', '#fff6d8 0,' + tone + ' .34,' + uiMix(tone, '#3a1400', 0.45) + ' 1', 'y') + uiGrad('lcsSt', '#ffffff 0,#c9ced8 .46,#767c89 .54,#dfe3ea 1', 'y') + '</defs>';
  if (lit && focus >= 0) { const c = cam((focus - (n - 1) / 2) * (w + gap), 160, 0); s += uiGlow(c[0], c[1], 560, 480, tone, 0.55 * lit); }
  const order = levels.map(function (l, i) { return i; }).sort(function (a, b) { const x = function (i) { return cam((i - (n - 1) / 2) * (w + gap), 0, 0)[2]; }; return x(a) - x(b); });
  for (let j = 0; j < n; j++) {
    const i = order[j], l = levels[i];
    if (t < l.at) continue;
    const fall = 1 - uiClamp((t - l.at) / 0.16), h = 300 + i * 92, x0 = (i - (n - 1) / 2) * (w + gap) - w / 2, x1 = x0 + w, y0 = 900 * fall * fall, on = i === focus ? lit : 0;
    const face = function (points, fill, more) {
      let area = 0;
      for (let k = 0; k < points.length; k++) { const a = points[k], b = points[(k + 1) % points.length]; area += a[0] * b[1] - b[0] * a[1]; }
      return area > 0 ? '<polygon points="' + q(points) + '" fill="' + fill + '" ' + (more || '') + '/>' : '';
    };
    const f = -d / 2, r = d / 2, y1 = y0 + h;
    // Its reflection on the floor, then the block.
    s += '<g opacity="' + uiN(0.2 * (1 - fall)) + '">' + face([cam(x0, 0, f), cam(x1, 0, f), cam(x1, -110, f), cam(x0, -110, f)], on ? tone : '#4a4e58') + '</g>';
    const near = focus >= 0 && i !== focus ? lit * 0.75 / Math.abs(i - focus) : 0;
    const side = function (toward) { return on ? uiMix('#15171b', uiMix(tone, '#3a1400', 0.5), on) : uiMix('#1b1d22', tone, toward ? near : 0); };
    s += face([cam(x0, y1, r), cam(x0, y1, f), cam(x0, y0, f), cam(x0, y0, r)], side(i > focus)) + face([cam(x1, y1, f), cam(x1, y1, r), cam(x1, y0, r), cam(x1, y0, f)], side(i < focus));
    s += face([cam(x0, y1, r), cam(x1, y1, r), cam(x1, y1, f), cam(x0, y1, f)], on ? '#fff2c4' : '#8a909c');
    const a = cam(x0, y1, f), b = cam(x1, y1, f), c = cam(x0, y0, f), edge = 'stroke="#fff" stroke-opacity="' + (on ? 0.9 : 0.35) + '" stroke-width="3" stroke-linejoin="round"';
    const front = [a, b, cam(x1, y0, f), c];
    s += face(front, 'url(#lcsSf)', edge) + (on ? '<g opacity="' + uiN(on) + '">' + face(front, 'url(#lcsSl)', edge) + '</g>' : '');
    s += '<g transform="matrix(' + [(b[0] - a[0]) / w, (b[1] - a[1]) / w, (c[0] - a[0]) / h, (c[1] - a[1]) / h].map(function (v) { return v.toFixed(4); }).join(' ') + ' ' + uiN(a[0]) + ' ' + uiN(a[1]) + ')">' + uiSvgText(w / 2 + 4, 232, 250, ctx.fonts.display, 800, '#000', l.text, 'text-anchor="middle" opacity=".5"') + uiSvgText(w / 2, 226, 250, ctx.fonts.display, 800, on > 0.5 ? '#2a1300' : 'url(#lcsSt)', l.text, 'text-anchor="middle"') + '</g>';
    // Dust where it lands.
    const hit = uiP(t, l.at + 0.16, 0.4);
    if (hit > 0 && hit < 1) { const m = cam((x0 + x1) / 2, 0, f); s += '<ellipse cx="' + uiN(m[0]) + '" cy="' + uiN(m[1]) + '" rx="' + uiN(90 + 190 * uiOutCubic(hit)) + '" ry="' + uiN(12 + 20 * hit) + '" fill="none" stroke="#fff" stroke-width="' + uiN(7 * (1 - hit)) + '" opacity="' + uiN(0.8 * (1 - hit)) + '"/>'; }
  }
  return s;
}

/** Where a drive through stops [{at, level}] has got to: it eases between them, and may hold, rush or go back. */
function uiTravel(stops, t) {
  const last = stops.length - 1;
  const rate = function (i) { return (stops[i + 1].level - stops[i].level) / (stops[i + 1].at - stops[i].at); };
  const slope = function (i) { if (i <= 0 || i >= last) return 0; const a = rate(i - 1), b = rate(i); return a * b > 0 ? 2 * a * b / (a + b) : 0; };
  let i = 0;
  while (i < last - 1 && t >= stops[i + 1].at) i++;
  const span = stops[i + 1].at - stops[i].at, u = uiClamp((t - stops[i].at) / span), u2 = u * u, u3 = u2 * u;
  return uiLerp(stops[i].level, stops[i + 1].level, 3 * u2 - 2 * u3) + ((u3 - 2 * u2 + u) * slope(i) + (u3 - u2) * slope(i + 1)) * span;
}

/**
 * dial: a heavy drum of values. It spins in and stops on the one at focus, or turns as
 * travel [{at, level}] says (level 0 is the first value): hold, rush or go back.
 */
function uiDial(p, t, ctx, at) {
  const levels = p.levels, n = levels.length, focus = p.focus || 0, stops = p.travel || [{at: at - 0.25, level: focus + 5}, {at: at + 0.5, level: focus - 0.06}, {at: at + 0.75, level: focus}];
  // A drum with notes needs taller places.
  const turn = uiTravel(stops, t), speed = (uiTravel(stops, t + 0.01) - uiTravel(stops, t - 0.01)) / 0.02, fast = uiClamp(Math.abs(speed), 0, 14), tall = levels.some(function (l) { return l.note; }), R = tall ? 700 : 520, gap = 0.5, cy = 452;
  const tone = function (i) { return uiTone(ctx.c, levels[(i % n + n) % n].tone || p.tone, 'accent'); }, now = uiMix(tone(Math.floor(turn)), tone(Math.ceil(turn)), turn - Math.floor(turn)), id = 'lcsD' + now.slice(1);
  let s = '<defs>' + uiGrad('lcsDd', '#000 0,#15171c .2,#3b3f49 .5,#15171c .8,#000 1', 'y') + uiGrad(id, now + ' 0 0,' + now + ' .5 .42,' + now + ' 1 0', 'y') + '</defs>' + uiGlow(540, cy, 700, 420, now, 0.5) + '<rect x="70" y="-30" width="940" height="960" fill="url(#lcsDd)"/>';
  for (let i = -15; i < 16; i++) { const a = (i / 5 - (turn % 0.2)) * gap; if (Math.abs(a) * R < 470) { const y = cy + Math.sin(a) * R; s += '<path d="M70 ' + uiN(y) + ' h44 M1010 ' + uiN(y) + ' h-44" stroke="#fff" stroke-width="' + uiN(6 * Math.cos(a)) + '" opacity="' + uiN(0.5 * (1 - Math.abs(y - cy) / 480)) + '"/>'; } }
  const tallBand = tall ? 190 : 150;
  s += '<rect x="70" y="' + (cy - tallBand) + '" width="940" height="' + 2 * tallBand + '" fill="url(#' + id + ')"/>';
  for (let i = Math.floor(turn) - 2; i < turn + 3; i++) {
    // Off the ends it only wraps round while it spins.
    if ((i < 0 || i >= n) && (fast < 1 || p.travel)) continue;
    const l = levels[(i % n + n) % n], ghosts = fast > 1 ? 3 : 1;
    for (let j = 0; j < ghosts; j++) {
      const a = (i - turn + j * speed * 0.009) * gap, y = cy + Math.sin(a) * R, k = Math.cos(a), on = uiClamp(1 - Math.abs(i - turn) * 2), edge = uiClamp((500 - Math.abs(y - cy)) / 200);
      if (Math.abs(a) > 1.45 || !edge) continue;
      s += '<g transform="translate(540 ' + uiN(y) + ') scale(' + uiN(0.8 + 0.2 * k) + ' ' + uiN(k) + ')" opacity="' + uiN((0.16 + 0.84 * on) * k * edge / ghosts * (ghosts > 1 ? 1.7 : 1)) + '">' + uiSvgText(0, l.note ? 62 : 120, 340, ctx.fonts.display, 800, on > 0.4 ? '#fff' : '#c8ccd6', l.text, 'text-anchor="middle" letter-spacing="-.03em"');
      if (l.note) s += uiSvgText(0, 172, 118, ctx.fonts.display, 800, on > 0.4 ? uiMix(now, '#ffffff', 0.35) : '#8d93a0', l.note, 'text-anchor="middle" opacity="' + uiN(l.noteAt === undefined ? 1 : uiP(t, l.noteAt, 0.15)) + '"');
      s += '</g>';
    }
  }
  return s + '<path d="M40 ' + (cy - 46) + ' l58 46 -58 46 Z M1040 ' + (cy - 46) + ' l-58 46 58 46 Z" fill="' + now + '"/>';
}

/** A live flame standing on (x, y), w wide and h tall: heat 0 is a calm gas flame, 1 roars. */
function uiFlame(x, y, w, h, t, tone, heat, id) {
  const rise = t * (240 + 1100 * heat), wild = 14 + w * (0.06 + 0.2 * heat), n = Math.round(3 + 6 * heat);
  const tongue = function (cx, tw, th, fill) {
    const hw = tw / 2, lean = Math.sin(t * (5 + 5 * heat) + cx) * tw * 0.12;
    return '<path d="M' + uiN(cx - hw * 0.6) + ' 8 C' + uiN(cx - hw * 1.5) + ' ' + uiN(-th * 0.3) + ' ' + uiN(cx - hw * 0.3) + ' ' + uiN(-th * 0.5) + ' ' + uiN(cx + lean) + ' ' + uiN(-th) + ' C' + uiN(cx + hw * 0.4) + ' ' + uiN(-th * 0.55) + ' ' + uiN(cx + hw * 1.5) + ' ' + uiN(-th * 0.3) + ' ' + uiN(cx + hw * 0.6) + ' 8 Q' + uiN(cx) + ' ' + uiN(hw * 0.5) + ' ' + uiN(cx - hw * 0.6) + ' 8 Z" fill="' + fill + '"/>';
  };
  // A ring of tongues, tallest in the middle, each flickering at its own pace.
  const ring = function (wide, tall, fill) {
    let g = '';
    for (let i = 0; i < n; i++) {
      const q = n === 1 ? 0 : i / (n - 1) * 2 - 1, flick = 1 + (0.06 + 0.12 * heat) * Math.sin(t * (9 + 7 * uiHash(i)) + i * 2.4);
      g += tongue(q * w * wide * (0.2 + 0.2 * heat), w * wide * (1.15 / Math.sqrt(n)), h * tall * (1 - 0.55 * q * q) * flick, fill);
    }
    return g;
  };
  const warm = heat > 0.15, deep = uiMix(tone, warm ? '#d01200' : '#1030ff', 0.55), pale = warm ? '#ffd24a' : '#9fd0ff', f = 2.6 / Math.max(160, w * 0.75);
  // The noise stands still in the flame's own space and that space rises, so the fire licks upward.
  let s = '<defs><filter id="' + id + '" filterUnits="userSpaceOnUse" x="' + uiN(-w) + '" y="' + uiN(-h * 1.5 - 60 + rise) + '" width="' + uiN(w * 2) + '" height="' + uiN(h * 1.6 + 160) + '" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="' + f.toFixed(5) + ' ' + (f * 0.7).toFixed(5) + '" numOctaves="3" seed="4"/><feDisplacementMap in="SourceGraphic" scale="' + uiN(wild) + '" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="' + uiN(1 + w * 0.004) + '"/></filter>';
  s += uiGrad(id + 'o', deep + ' 0 .15,' + deep + ' .35 .8,' + tone + ' 1', 'y') + uiGrad(id + 'm', tone + ' 0 .5,' + uiMix(tone, pale, 0.6) + ' .55,' + pale + ' 1', 'y') + uiGrad(id + 'i', pale + ' 0 .7,#fffbe6 .5,#ffffff 1', 'y') + '</defs>';
  s += uiGlow(x, y - h * 0.42, w * 1.1 + 160, h * 0.8 + 180, warm ? uiMix(tone, '#ff4a00', 0.4) : tone, 0.35 + 0.4 * heat + 0.06 * Math.sin(t * 23));
  return s + '<g transform="translate(' + uiN(x) + ' ' + uiN(y - rise) + ')"><g filter="url(#' + id + ')"><g transform="translate(0 ' + uiN(rise) + ')">' + ring(1, 1, 'url(#' + id + 'o)') + ring(0.78, 0.72, 'url(#' + id + 'm)') + ring(0.5, 0.42, 'url(#' + id + 'i)') + '</g></g></g>';
}

/**
 * burner: a letter or number that burns, with what it uses on a battery under it. Each
 * level {text, at, note, tone, size (how big the fire is, 0-1)} grows out of the last.
 */
function uiBurner(p, t, ctx, at) {
  const levels = p.levels, now = uiLevelAt(levels, t), i = Math.max(0, now.i), l = levels[i], was = levels[i - 1];
  const turn = uiOutCubic(uiP(now.age, 0, 0.3)), jump = i ? 0.28 * Math.sin(uiP(now.age, 0, 0.55) * Math.PI) : 0;
  const size = was ? uiLerp(was.size, l.size, turn) : l.size * uiOutCubic(uiP(t, at + 0.06, 0.45)), power = size * (1 + jump), col = function (level) { return uiTone(ctx.c, level.tone, 'accent'); }, tone = was ? uiMix(col(was), col(l), turn) : col(l), heat = uiClamp((size - 0.25) * 1.3);
  const id = 'lcsB' + Math.round(Math.abs(levels[0].at) * 100) + levels[0].text.charCodeAt(0), kick = heat * heat * 11 + jump * 50, x = 540 + Math.sin(t * 61) * kick * 0.6, y = 668 + Math.sin(t * 83 + 1) * kick * 0.5;
  const ts = 400 + 90 * size, cap = ts * 0.72;
  // The fire fades out at the top of its box, so it never runs behind the captions above.
  let s = '<defs>' + uiGrad(id + 'k', '#fff 0 0,#fff .07 1', 'y') + '<mask id="' + id + 'K" maskUnits="userSpaceOnUse" x="-700" y="0" width="2480" height="1500"><rect x="-700" y="0" width="2480" height="1500" fill="url(#' + id + 'k)"/></mask></defs><g mask="url(#' + id + 'K)">' + (heat > 0.3 ? uiGlow(540, 400, 1000, 900, uiMix(tone, '#ff4a00', 0.45), 0.45 * heat) : '');
  s += uiFlame(x, y - cap * (0.22 + 0.58 * (1 - heat)), 70 + 640 * power + 1400 * Math.max(0, size - 0.82), 40 + 450 * size * (1 + 0.4 * jump), t, tone, heat, id);
  // Sparks.
  for (let j = 0; j < Math.round(80 * heat); j++) {
    const life = 0.5 + uiHash(j) * 0.8, u = (t / life + uiHash(j + 5)) % 1, sx = x + (uiHash(j + 9) - 0.5) * 900 * size * (0.4 + u) + Math.sin(u * 9 + j) * 24, sy = y - 160 - u * (500 + 600 * uiHash(j + 3)) * power;
    s += '<path d="M' + uiN(sx) + ' ' + uiN(sy) + ' v' + uiN(14 + 26 * uiHash(j + 2)) + '" stroke="' + uiMix('#fff6d0', tone, u * 1.6) + '" stroke-width="' + uiN((3 + 7 * uiHash(j + 7)) * (1 - u)) + '" stroke-linecap="round"/>';
  }
  s += '</g>';
  // The letter: black iron, its edge glowing.
  const pop = 1 + (i ? 0.45 * (1 - uiOutCubic(uiP(now.age, 0, 0.22))) : 0), edge = uiMix(tone, '#ffffff', 0.75);
  s += '<g transform="translate(' + uiN(x) + ' ' + uiN(y) + ') scale(' + pop.toFixed(3) + ')">' + uiSvgText(0, 0, ts, ctx.fonts.display, 800, '#0b0a0c', l.text, 'text-anchor="middle" letter-spacing="-.02em" stroke="' + tone + '" stroke-opacity=".5" stroke-width="' + uiN(ts * 0.1) + '" stroke-linejoin="round" paint-order="stroke"') + uiSvgText(0, 0, ts, ctx.fonts.display, 800, '#0b0a0c', l.text, 'text-anchor="middle" letter-spacing="-.02em" stroke="' + edge + '" stroke-width="' + uiN(ts * 0.045) + '" stroke-linejoin="round" paint-order="stroke"') + '</g>';
  if (!l.note) return s;
  // The battery: a calm one hardly goes down, a fierce one drains as we look.
  const left = uiClamp(1 - Math.max(0, t - l.at) * (0.015 + 0.42 * heat)), show = uiOutCubic(uiP(t, levels.filter(function (each) { return each.note; })[0].at + 0.1, 0.25)), num = uiP(t, l.noteAt === undefined ? l.at : l.noteAt, 0.14);
  s += '<g transform="translate(540 ' + uiN(796 + 60 * (1 - show)) + ')" opacity="' + uiN(show) + '"><rect x="-340" y="-92" width="660" height="184" rx="40" fill="#07080a" stroke="#fff" stroke-width="8"/><path d="M332 -34 h14 q12 0 12 12 v44 q0 12 -12 12 h-14 Z" fill="#fff"/><rect x="-324" y="-76" width="' + uiN(44 + 584 * left) + '" height="152" rx="26" fill="' + uiMix(tone, '#000000', 0.35) + '"/>';
  return s + '<g transform="scale(' + uiN(uiLerp(1.6, 1, uiOutCubic(num))) + ')" opacity="' + uiN(num) + '">' + uiSvgText(-10, 60, 168, ctx.fonts.display, 800, '#fff', l.note, 'text-anchor="middle" letter-spacing="-.03em"') + '</g></g>';
}

/** stopwatch: it ticks; its ring fills over duration (s). {duration, tone}. */
function uiStopwatch(p, t, ctx, at) {
  const tone = uiTone(ctx.c, p.tone, 'accent'), age = Math.max(0, t - at), beat = age / 0.25, tick = Math.floor(beat) + uiOutExpo(uiClamp((beat % 1) * 2.6)), a = tick * 12, full = uiP(age, 0, p.duration || 8);
  let s = '<defs>' + uiGrad('lcsWm', '#ffffff 0,#a9afbb .25,#4b505b .5,#c9ced8 .75,#6a707c 1') + uiGrad('lcsWf', '#3a3f4b 0,#14161b .6,#08090b 1', [0.5, 0.35, 0.7]) + '</defs>' + uiGlow(300, 340, 420, 420, tone, 0.35);
  s += '<rect x="266" y="10" width="68" height="60" rx="14" fill="url(#lcsWm)"/><rect x="248" y="0" width="104" height="34" rx="12" fill="url(#lcsWm)"/><g transform="rotate(42 300 340)"><rect x="276" y="36" width="48" height="46" rx="10" fill="url(#lcsWm)"/></g>';
  s += '<circle cx="300" cy="340" r="272" fill="url(#lcsWm)"/><circle cx="300" cy="340" r="240" fill="url(#lcsWf)" stroke="#000" stroke-width="6"/>';
  s += '<circle cx="300" cy="340" r="222" fill="none" stroke="' + tone + '" stroke-width="20" pathLength="100" stroke-dasharray="' + uiN(full * 100) + ' 100" transform="rotate(-90 300 340)"/>';
  for (let i = 0; i < 60; i++) s += '<path d="M300 ' + (i % 5 ? 152 : 146) + ' V' + (i % 5 ? 164 : 186) + '" stroke="#fff" stroke-width="' + (i % 5 ? 3 : 9) + '" opacity="' + (i % 5 ? 0.5 : 1) + '" transform="rotate(' + i * 6 + ' 300 340)"/>';
  s += '<g transform="rotate(' + uiN(a) + ' 300 340)"><path d="M291 400 L296 150 h8 L309 400 Z" fill="#ff4b3e"/></g><circle cx="300" cy="340" r="20" fill="#fff"/><circle cx="300" cy="340" r="8" fill="#14161b"/>';
  return s + '<path d="M110 250 A212 212 0 0 1 330 130 Q220 190 180 330 Z" fill="#fff" opacity=".09"/>';
}

/** render: a film being made, its picture filling in block by block as the count runs. {value, to, duration, tone}. */
function uiRender(p, t, ctx, at, count) {
  const tone = uiTone(ctx.c, p.tone, 'accent'), v = uiClamp(count / 100), cols = 12, rows = 4, W = 1000, H = 360, done = v * cols * rows, pan = (t - at) * 14, id = 'lcsV' + tone.slice(1);
  let s = '<defs>' + uiGrad(id, '#1d2a5c 0,#8a3d6b .42,#ff8a4c .7,#ffd98a 1', 'y') + '<clipPath id="' + id + 'c"><rect width="' + W + '" height="' + H + '" rx="26"/></clipPath></defs><g clip-path="url(#' + id + 'c)"><rect width="' + W + '" height="' + H + '" fill="url(#' + id + ')"/><circle cx="' + uiN(690 - pan * 0.3) + '" cy="215" r="62" fill="#fff3c9"/>' + uiGlow(690 - pan * 0.3, 215, 260, 200, '#ffd27a', 0.7);
  const ridge = function (y, amp, seed, move, fill) { let d = 'M0 ' + H; for (let x = 0; x <= W; x += 25) { const q = x + move; d += ' L' + x + ' ' + uiN(y - amp * (0.5 * Math.sin(q * 0.011 + seed) + 0.32 * Math.sin(q * 0.027 + seed * 2) + 0.18 * Math.sin(q * 0.07 + seed))); } return '<path d="' + d + ' L' + W + ' ' + H + ' Z" fill="' + fill + '"/>'; };
  s += ridge(235, 80, 1, pan, '#6b3560') + ridge(275, 60, 4, pan * 2, '#3d2148') + ridge(320, 34, 7, pan * 4, '#190f26');
  // What is not made yet is dark; the block being made is white hot.
  for (let i = Math.floor(done); i < cols * rows; i++) { const x = Math.floor(i / rows) * W / cols, y = i % rows * H / rows, q = i === Math.floor(done) ? 1 : 0; s += '<rect x="' + uiN(x) + '" y="' + y + '" width="' + uiN(W / cols + 0.6) + '" height="' + (H / rows + 0.6) + '" fill="' + (q ? tone : '#0c0e13') + '" opacity="' + (q ? 0.85 : 0.93) + '" stroke="' + tone + '" stroke-opacity="' + (q ? 1 : 0.16) + '" stroke-width="2"/>'; }
  return s + '<rect y="' + (H - 18) + '" width="' + W + '" height="18" fill="#000" opacity=".6"/><rect y="' + (H - 18) + '" width="' + uiN(W * v) + '" height="18" fill="' + tone + '"/></g><rect width="' + W + '" height="' + H + '" rx="26" fill="none" stroke="' + tone + '" stroke-width="6"/>';
}

export {uiMix, uiLevelAt, uiGlow, uiCam, uiSteps, uiTravel, uiDial, uiFlame, uiBurner, uiStopwatch, uiRender};
