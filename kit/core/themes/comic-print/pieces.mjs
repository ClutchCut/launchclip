// The comic-print theme's own pieces (docs/THEMES_RFC.md §3.2): a panel
// layout, a sound-word burst and a narrator caption box. They follow the
// catalogue C contract (resolve → view tree → op list), so both renderers draw
// them with the same code as the frame furniture, and they are offered only
// when a style's theme.pieces lists them (kit/core/themes/index.mjs).
//
// catalog-c.mjs adds these definitions to its own; this file calls
// createFootageBase only at resolve time, so the circular import is safe.

import {createFootageBase} from '../../catalog-c.mjs';
import {contrastRatio as contrast, fitText, r2, rt, textWidth} from '../../catalog-b-base.mjs';
import {luminance} from '../../oklch.mjs';
import {abs, el, set, tw} from '../../catalog-b-view.mjs';

export const COMIC_TIMING = Object.freeze({
  'comic-panels': Object.freeze({minDuration: 2, leadOut: 0.6, stagger: 0.22, pop: 0.35}),
  'comic-burst': Object.freeze({minDuration: 0.8, leadOut: 0.35, pop: 0.32, out: 0.2}),
  'comic-caption': Object.freeze({minDuration: 1.5, leadOut: 0.5, in: 0.3})
});

const at = 'seconds from scene start (optional; else a matching hit, else a default)';
// Sound words of our own for a burst: generic noises, no comic's catchphrases.
export const COMIC_WORDS = Object.freeze(['BOOM', 'ZING', 'THWOK', 'KA-CHUNK', 'FWIP', 'SPLAT', 'CLONK', 'BZZT', 'WHUMP', 'SKREE']);
export const PANEL_LAYOUTS = Object.freeze(['stack-2', 'side-2', 'l-3', 'grid-4']);
const PANEL_COUNTS = {'stack-2': 2, 'side-2': 2, 'l-3': 3, 'grid-4': 4};
const TONES = ['clear', 'bg', 'primary', 'accent'];
// Ink lettering: an outline of hard shadows round the glyphs, then a hard drop.
// Lines and shadows take the darker of the text colours, gutters the lighter
// of bg and paper, so the look holds on a light page and on a dark one;
// lettering on a fill takes whichever colour reads best on it.
const darkest = (...hexes) => hexes.reduce((a, c) => (luminance(c) < luminance(a) ? c : a));
const lightest = (...hexes) => hexes.reduce((a, c) => (luminance(c) > luminance(a) ? c : a));
const letterOn = (fill, colors) => [colors.paper, colors.ink, colors.bg].reduce((a, c) => (contrast(c, fill) > contrast(a, fill) ? c : a));
const inked = (ink, w, drop) => [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].map(([x, y]) => `${r2(x * w)}px ${r2(y * w)}px 0 ${ink}`).concat(drop ? [`${drop}px ${drop}px 0 ${ink}`] : []).join(', ');

// ---------------------------------------------------------------------------
// comic-panels: two to four panels in ink boxes with paper gutters. A clear
// panel is a window onto what is under it (the footage or the scene below); a
// toned one is a card with a line of lettering.

/** Panel rects inside box (x, y, width, height) for a layout, gutter g apart. */
export function panelRects(layout, box, g) {
  const {x, y, width: w, height: h} = box;
  const half = (n) => r2((n - g) / 2);
  switch (layout) {
    case 'stack-2': return [{x, y, width: w, height: half(h)}, {x, y: r2(y + half(h) + g), width: w, height: half(h)}];
    case 'side-2': return [{x, y, width: half(w), height: h}, {x: r2(x + half(w) + g), y, width: half(w), height: h}];
    case 'l-3': return [{x, y, width: w, height: half(h)}, {x, y: r2(y + half(h) + g), width: half(w), height: half(h)}, {x: r2(x + half(w) + g), y: r2(y + half(h) + g), width: half(w), height: half(h)}];
    default: return [0, 1].flatMap((row) => [0, 1].map((col) => ({x: r2(x + col * (half(w) + g)), y: r2(y + row * (half(h) + g)), width: half(w), height: half(h)})));
  }
}

function resolvePanels(params, ctx) {
  const T = COMIC_TIMING['comic-panels'];
  const b = createFootageBase('comic-panels', params, ctx, {allowed: ['panels', 'layout', 'at'], required: ['panels'], minDuration: T.minDuration});
  const {check, u, canvas, safe, colors, portrait, duration} = b;
  const p = b.params;
  if (!Array.isArray(p.panels) || p.panels.length < 2 || p.panels.length > 4) check.fail('params.panels', 'must be 2–4 panels');
  const layout = p.layout === undefined ? ({2: portrait ? 'stack-2' : 'side-2', 3: 'l-3', 4: 'grid-4'})[p.panels.length] : check.oneOf(p.layout, 'params.layout', PANEL_LAYOUTS);
  if (PANEL_COUNTS[layout] !== p.panels.length) check.fail('params.layout', `${layout} holds ${PANEL_COUNTS[layout]} panels; params.panels has ${p.panels.length}`);
  const W = canvas.width, H = canvas.height, outer = u(28), g = u(24), border = u(7), pad = u(26);
  const rects = panelRects(layout, {x: outer, y: outer, width: r2(W - 2 * outer), height: r2(H - 2 * outer)}, g);
  const t0 = b.timeOf('panels', p.at, 'params.at', 0, {min: 0, max: duration - T.leadOut - T.stagger * (rects.length - 1) - T.pop});
  const fill = {clear: null, bg: colors.bg, primary: colors.primary, accent: colors.accent};
  const panels = p.panels.map((panel, i) => {
    const path = `params.panels[${i}]`;
    check.obj(panel, path, ['text', 'kicker', 'tone'], []);
    const tone = panel.tone === undefined ? (panel.text ? 'primary' : 'clear') : check.oneOf(panel.tone, `${path}.tone`, TONES);
    const rect = rects[i];
    const out = {index: i, rect, tone, fill: fill[tone], time: rt(t0 + i * T.stagger)};
    if (panel.text === undefined) return out;
    if (tone === 'clear') check.fail(`${path}.tone`, 'a panel with text needs a tone (bg, primary or accent): lettering is drawn on the panel');
    const text = check.str(panel.text, `${path}.text`, 60);
    const kicker = panel.kicker === undefined ? null : check.str(panel.kicker, `${path}.kicker`, 24).toUpperCase();
    const ink = letterOn(out.fill, colors);
    b.requireContrast(`panel-${i}`, ink, out.fill, `${path} lettering (${tone})`);
    // The lettering sits at the panel's top, above the caption band: it gets
    // the part of the panel inside the safe area.
    const top = Math.max(rect.y + border + pad, safe.y), bottom = Math.min(rect.y + rect.height - border - pad, safe.y + safe.height);
    const left = Math.max(rect.x + border + pad, safe.x), width = r2(Math.min(rect.x + rect.width - border - pad, safe.x + safe.width) - left);
    const kickerSize = kicker ? r2(Math.max(b.min.meta, u(26))) : 0, kickerH = kicker ? r2(kickerSize * 1.6) : 0;
    const room = bottom - top - kickerH;
    const preferred = u(78);
    const maxLines = Math.max(1, Math.min(3, Math.floor(room / (b.min.key * 1.08))));
    if (room < b.min.key * 1.08) check.fail(`${path}.text`, `has no room above the caption band in panel ${i + 1} of ${layout}; letter an upper panel instead`);
    const fit = fitText(check, `${path}.text`, text, {family: 'display', width, preferred: Math.min(preferred, room / 1.08), min: b.min.key, maxLines});
    return {...out, text, kicker, ink, kickerSize, box: {x: r2(left), y: r2(top), width, height: r2(fit.size * 1.08 * fit.lines + kickerH)}, size: fit.size};
  });
  b.events.push({id: `${b.id}-panels`, name: 'panels', time: t0, endTime: panels.at(-1).time, role: 'enter', cue: 'impact'});
  const lettered = panels.filter((panel) => panel.text);
  const content = {layout, panels, outer, g, border, gutter: lightest(colors.bg, colors.paper), inkLine: darkest(colors.paper, colors.ink), shadow: u(10)};
  const minTextPx = lettered.length ? Math.min(...lettered.map((panel) => panel.size)) : null;
  // Laid out as its toned panels (cards with lettering), clipped to the safe
  // area; with none it is the frame's furniture.
  const clip = (r) => { const x = Math.max(r.x, safe.x), y = Math.max(r.y, safe.y); return {x, y, width: Math.min(r.x + r.width, safe.x + safe.width) - x, height: Math.min(r.y + r.height, safe.y + safe.height) - y}; };
  const boxes = panels.filter((panel) => panel.fill).map((panel) => clip(panel.rect)).filter((r) => r.width > 0 && r.height > 0);
  const rect = boxes.length ? {x: Math.min(...boxes.map((r) => r.x)), y: Math.min(...boxes.map((r) => r.y)), width: r2(Math.max(...boxes.map((r) => r.x + r.width)) - Math.min(...boxes.map((r) => r.x))), height: r2(Math.max(...boxes.map((r) => r.y + r.height)) - Math.min(...boxes.map((r) => r.y)))} : {x: 0, y: 0, width: W, height: H};
  return b.finish(content, {rect, role: lettered.length ? 'text' : 'decor', minTextPx,
    motion: {enterEnd: rt(panels.at(-1).time + T.pop), exitStart: rt(b.end - 0.3), exitTo: {opacity: 0}}});
}

function panelsView(model) {
  const {id, fonts} = model;
  const c = model.content, W = model.canvas.width, H = model.canvas.height;
  // Gutters: the outer margin and the bars between panels, in the paper colour.
  const kids = [el('div', `${id}-gutter`, abs(0, 0, W, H, {boxSizing: 'border-box', border: `${c.outer}px solid ${c.gutter}`}))];
  const xs = new Set(), ys = new Set();
  for (const r of c.panels.map((panel) => panel.rect)) { if (r.x > c.outer + 1) xs.add(r.x); if (r.y > c.outer + 1) ys.add(r.y); }
  for (const y of ys) kids.push(el('div', null, abs(0, r2(y - c.g), W, c.g, {background: c.gutter})));
  for (const x of xs) {
    // In l-3 the upright gutter runs only through the bottom row.
    const top = c.layout === 'l-3' ? Math.min(...c.panels.slice(1).map((panel) => panel.rect.y)) : 0;
    kids.push(el('div', null, abs(r2(x - c.g), top, c.g, H - top, {background: c.gutter})));
  }
  for (const panel of c.panels) {
    const r = panel.rect;
    const inner = [];
    if (panel.text) {
      const B = panel.box;
      if (panel.kicker) inner.push(el('div', null, abs(B.x - r.x, B.y - r.y, B.width, r2(panel.kickerSize * 1.6), {margin: 0, fontFamily: fonts.meta, fontWeight: 700, fontSize: panel.kickerSize, letterSpacing: '0.12em', color: panel.ink, whiteSpace: 'nowrap'}), [panel.kicker]));
      inner.push(el('div', `${id}-text-${panel.index}`, abs(B.x - r.x, r2(B.y - r.y + (panel.kicker ? panel.kickerSize * 1.6 : 0)), B.width, undefined, {margin: 0, fontFamily: fonts.display, fontSize: panel.size, lineHeight: `${r2(panel.size * 1.08)}px`, color: panel.ink, textTransform: 'uppercase'}), [panel.text]));
    }
    kids.push(el('div', `${id}-panel-${panel.index}`, abs(r.x, r.y, r.width, r.height, {boxSizing: 'border-box', border: `${c.border}px solid ${c.inkLine}`, background: panel.fill ?? 'transparent',
      boxShadow: panel.fill ? `${c.shadow}px ${c.shadow}px 0 ${c.inkLine}` : 'none', opacity: 0, transformOrigin: '50% 50%'}), inner));
  }
  return kids;
}

function panelsTimeline(model, ops) {
  const {id, start} = model;
  const K = COMIC_TIMING['comic-panels'];
  // Opening its scene at the start, the page is drawn on frame 0: the gutters and the first panel are there, the rest pop in.
  const opens = model.content.panels[0].time <= start + 1e-6;
  set(ops, `${id}-gutter`, start, {opacity: opens ? 1 : 0});
  if (!opens) tw(ops, `${id}-gutter`, model.content.panels[0].time, 0.2, 'power2.out', {opacity: 0}, {opacity: 1});
  for (const panel of model.content.panels) {
    const target = `${id}-panel-${panel.index}`;
    if (opens && panel.index === 0) { set(ops, target, start, {opacity: 1, scaleX: 1, scaleY: 1}); continue; }
    set(ops, target, start, {opacity: 0, scaleX: 0.9, scaleY: 0.9});
    tw(ops, target, panel.time, K.pop, 'power3.out', {opacity: 0, scaleX: 0.9, scaleY: 0.9}, {opacity: 1, scaleX: 1, scaleY: 1});
  }
}

// ---------------------------------------------------------------------------
// comic-burst: one sound word slams in on a spiky burst, inked and tilted.

/** The burst's outline: `spikes` points round (cx, cy), inner radius ratio k, jittered by a seed from the word. */
export function burstPoints(word, cx, cy, rx, ry, spikes = 14, k = 0.7) {
  let seed = [...word].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const points = [];
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
    const s = i % 2 ? k * (0.92 + 0.12 * rand()) : 1 + 0.16 * (rand() - 0.5);
    points.push(`${r2(cx + Math.cos(a) * rx * s)},${r2(cy + Math.sin(a) * ry * s)}`);
  }
  return points.join(' ');
}

function resolveBurst(params, ctx) {
  const T = COMIC_TIMING['comic-burst'];
  const b = createFootageBase('comic-burst', params, ctx, {allowed: ['word', 'position', 'tilt', 'fill', 'at'], required: ['word'], minDuration: T.minDuration});
  const {check, u, safe, colors, duration} = b;
  const p = b.params;
  const word = check.str(p.word, 'params.word', 10).toUpperCase();
  const position = p.position === undefined ? 'upper' : check.oneOf(p.position, 'params.position', ['upper', 'center', 'top-left', 'top-right']);
  const tilt = p.tilt === undefined ? -8 : check.num(p.tilt, 'params.tilt', -15, 15);
  const line = darkest(colors.paper, colors.ink);
  const fill = b.resolveColor(p.fill, 'params.fill', 'primary', line, 'the ink outline');
  // The word in the brand colour that stands off the burst most; the outline carries it.
  const letter = [colors.primary, colors.accent, colors.bg, colors.paper].filter((hex) => hex !== fill).reduce((a, c) => (contrast(c, fill) > contrast(a, fill) ? c : a));
  const fit = fitText(check, 'params.word', word, {family: 'display', width: safe.width * (position.startsWith('top') ? 0.5 : 0.7), preferred: u(170), min: b.min.key, maxLines: 1, spacing: 0.02});
  const textW = textWidth(word, fit.size, 'display', 0.02);
  const rx = r2(textW / 2 + u(90)), ry = r2(fit.size * 0.62 + u(90));
  // The whole burst, spikes and shadow included, stays inside the safe area.
  const reachX = rx * 1.1 + u(12), reachY = ry * 1.1 + u(12);
  const cx = position === 'top-left' ? safe.x + reachX : position === 'top-right' ? safe.x + safe.width - reachX : safe.x + safe.width / 2;
  const cy = position === 'center' ? Math.max(safe.y + reachY, safe.y + safe.height * 0.42) : safe.y + reachY;
  if (2 * reachY > safe.height || 2 * reachX > safe.width + 1e-6) check.fail('params.word', `is too big for the safe area at ${fit.size} px; shorten it`);
  const t0 = b.timeOf('burst', p.at, 'params.at', 0.05, {min: 0, max: duration - T.leadOut - T.pop});
  b.events.push({id: `${b.id}-burst`, name: 'burst', time: t0, endTime: rt(t0 + T.pop), role: 'enter', cue: 'impact'});
  const box = {x: r2(cx - rx * 1.1), y: r2(cy - ry * 1.1), width: r2(rx * 2.2), height: r2(ry * 2.2)};
  const content = {word, tilt, fill, letter, ink: line, size: fit.size, cx: r2(cx), cy: r2(cy), rx, ry, stroke: u(9), outline: u(5), drop: u(12), points: burstPoints(word, rx * 1.1, ry * 1.1, rx, ry), box, times: {pop: t0, out: rt(b.end - T.out)}};
  return b.finish(content, {rect: box, role: 'text', minTextPx: fit.size,
    motion: {enterEnd: rt(t0 + T.pop), exitStart: rt(b.end - T.out), exitTo: {opacity: 0, scale: 1.1}, origin: {x: r2(cx), y: r2(cy)}}});
}

function burstView(model) {
  const {id, fonts} = model;
  const c = model.content, B = c.box;
  return [el('div', `${id}-burst`, abs(B.x, B.y, B.width, B.height, {transformOrigin: '50% 50%', opacity: 0}), [
    el('div', null, abs(0, 0, B.width, B.height, {transform: `rotate(${c.tilt}deg)`}), [
      el('svg', null, abs(0, 0, B.width, B.height, {overflow: 'visible'}), [
        el('polygon', null, null, [], {points: c.points, fill: c.ink, transform: `translate(${c.drop} ${c.drop})`}),
        el('polygon', null, null, [], {points: c.points, fill: c.fill, stroke: c.ink, strokeWidth: c.stroke, strokeLinejoin: 'round'})
      ], {width: B.width, height: B.height, viewBox: `0 0 ${B.width} ${B.height}`}),
      el('div', `${id}-word`, abs(0, 0, B.width, B.height, {display: 'flex', alignItems: 'center', justifyContent: 'center', margin: 0, fontFamily: fonts.display, fontSize: c.size, lineHeight: `${c.size}px`, letterSpacing: '0.02em',
        color: c.letter, whiteSpace: 'nowrap', textShadow: inked(c.ink, c.outline, c.drop)}), [c.word])
    ])
  ])];
}

function burstTimeline(model, ops) {
  const {id, start} = model;
  const c = model.content, K = COMIC_TIMING['comic-burst'];
  set(ops, `${id}-burst`, start, {opacity: 0, scaleX: 0.2, scaleY: 0.2});
  tw(ops, `${id}-burst`, c.times.pop, 0.08, 'none', {opacity: 0}, {opacity: 1});
  tw(ops, `${id}-burst`, c.times.pop, K.pop, 'back.out(2.4)', {scaleX: 0.2, scaleY: 0.2}, {scaleX: 1, scaleY: 1});
}

// ---------------------------------------------------------------------------
// comic-caption: the narrator's box in a top corner, inked with a hard shadow.

function resolveCaption(params, ctx) {
  const T = COMIC_TIMING['comic-caption'];
  const b = createFootageBase('comic-caption', params, ctx, {allowed: ['text', 'corner', 'tone', 'at'], required: ['text'], minDuration: T.minDuration});
  const {check, u, safe, colors, duration} = b;
  const p = b.params;
  const text = check.str(p.text, 'params.text', 90);
  const corner = p.corner === undefined ? 'top-left' : check.oneOf(p.corner, 'params.corner', ['top-left', 'top-right']);
  const tone = p.tone ?? 'primary';
  const fill = {primary: colors.primary, accent: colors.accent, bg: colors.bg}[tone] ?? (typeof tone === 'string' && /^#[0-9a-fA-F]{6}$/.test(tone) ? tone.toLowerCase() : check.fail('params.tone', 'must be primary, accent, bg or a six-digit hex colour'));
  const ink = letterOn(fill, colors);
  b.requireContrast('caption', ink, fill, `params.tone (${tone}) lettering`);
  const pad = u(22), border = u(6), maxW = r2(safe.width * 0.82);
  const fit = fitText(check, 'params.text', text.toUpperCase(), {family: 'body', width: maxW - 2 * (pad + border), preferred: Math.max(u(52), b.min.key), min: b.min.key, maxLines: 4, spacing: 0.02});
  const lineW = Math.max(...fit.rows.map((row) => textWidth(row, fit.size, 'body', 0.02)));
  const width = r2(Math.min(maxW, lineW + 2 * (pad + border) + u(4)));
  const height = r2(fit.size * 1.2 * fit.lines + 2 * (pad + border));
  const x = corner === 'top-left' ? safe.x : r2(safe.x + safe.width - width);
  const t0 = b.timeOf('caption', p.at, 'params.at', 0, {min: 0, max: duration - T.leadOut - T.in});
  b.events.push({id: `${b.id}-caption`, name: 'caption', time: t0, endTime: rt(t0 + T.in), role: 'enter', cue: 'pop'});
  const rect = {x, y: safe.y, width, height};
  const content = {text: text.toUpperCase(), rows: fit.rows, size: fit.size, fill, ink, line: darkest(colors.paper, colors.ink), pad, border, drop: u(9), rect, times: {in: t0}};
  return b.finish(content, {rect, role: 'text', minTextPx: fit.size, motion: {enterEnd: rt(t0 + T.in), exitStart: rt(b.end - 0.25), exitTo: {opacity: 0}}});
}

function captionView(model) {
  const {id, fonts} = model;
  const c = model.content, R = c.rect;
  return [el('div', `${id}-box`, abs(R.x, R.y, R.width, R.height, {boxSizing: 'border-box', background: c.fill, border: `${c.border}px solid ${c.line}`, boxShadow: `${c.drop}px ${c.drop}px 0 ${c.line}`, padding: c.pad, opacity: 0}),
    c.rows.map((row, i) => el('div', i ? null : `${id}-text`, {margin: 0, fontFamily: fonts.body, fontWeight: 700, fontSize: c.size, lineHeight: `${r2(c.size * 1.2)}px`, letterSpacing: '0.02em', color: c.ink, whiteSpace: 'nowrap'}, [row])))];
}

function captionTimeline(model, ops) {
  const {id, start} = model;
  const t = model.content.times.in, K = COMIC_TIMING['comic-caption'];
  set(ops, `${id}-box`, start, {opacity: 0, y: -model.content.drop * 2});
  tw(ops, `${id}-box`, t, K.in, 'power3.out', {opacity: 0, y: -model.content.drop * 2}, {opacity: 1, y: 0});
}

// ---------------------------------------------------------------------------

const timing = (id) => ({minDuration: COMIC_TIMING[id].minDuration, leadIn: 0, leadOut: COMIC_TIMING[id].leadOut, gaps: [], rules: [`at ≤ scene − ${COMIC_TIMING[id].leadOut} s`]});

export const COMIC_DEFINITIONS = [
  {id: 'comic-panels', describe: 'comic-print theme: the frame splits into two to four comic panels in ink boxes with paper gutters. A clear panel is a window onto the footage or scene below; a toned panel is a card with a line of lettering at its top. Panels pop in one by one.',
    params: {panels: '2–4 of {text?: ≤ 60 chars (uppercased), kicker?: ≤ 24, tone?: clear (default without text)|bg|primary (default with text)|accent}', layout: 'stack-2|side-2|l-3|grid-4 (default by count: stack-2 in portrait, side-2 in landscape, l-3, grid-4)', at},
    events: ['panels'], mood: ['playful', 'bold'], timing: timing('comic-panels'), resolve: resolvePanels, view: panelsView, timeline: panelsTimeline},
  {id: 'comic-burst', describe: 'comic-print theme: one sound word slams in on a spiky burst, inked and tilted, for an impact, a reveal or a punchline. Use a generic noise of your own (BOOM, ZING, THWOK, SPLAT, CLONK…).',
    params: {word: '≤ 10 chars (uppercased), a sound word', position: 'upper (default)|center|top-left|top-right', tilt: 'degrees −15–15 (default −8)', fill: 'primary (default)|accent|bg or #hex (≥ 3:1 against the ink outline)', at},
    events: ['burst'], mood: ['playful', 'bold'], timing: timing('comic-burst'), resolve: resolveBurst, view: burstView, timeline: burstTimeline},
  {id: 'comic-caption', describe: 'comic-print theme: the narrator\'s caption box in a top corner, lettered in capitals, with an ink border and a hard shadow ("Meanwhile…", "Three weeks later…"). Keeps the captions.',
    params: {text: '≤ 90 chars, up to 4 lines (uppercased)', corner: 'top-left (default)|top-right', tone: 'primary (default)|accent|bg or #hex (the box; the lettering takes the brand colour that reads best on it)', at},
    events: ['caption'], mood: ['playful'], timing: timing('comic-caption'), resolve: resolveCaption, view: captionView, timeline: captionTimeline}
];
