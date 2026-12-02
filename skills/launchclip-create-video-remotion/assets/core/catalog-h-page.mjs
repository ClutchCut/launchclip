// Catalogue H page-scroll: a page, article or screenshot (one tall image)
// filling the frame, scrolled and zoomed to each marked passage as it is
// said, with a highlight drawn over it. The Notes presenter editing style
// (kit/layouts/notes-presenter.json) puts the cut-out presenter over it.
// Registered in kit/core/catalog-h.mjs.
//
// The page is drawn at the canvas width and moves as one layer (the image and
// its marks), one sample per frame, so the marks ride the scroll in both
// renderers. Each mark brings the camera in on the passage (ease in-out, no
// overshoot, a little blur at peak speed), then the highlight sweeps on at
// `at`. Between marks the page keeps creeping so the frame never holds still.
// In a footage layout with a panel (a cutout's area above the presenter) the
// passage is framed in that area, so the presenter never covers it.

import {abs, el, set, tw} from './catalog-h-view.mjs';
import {VARIANT_PARAM, createHBase, r2, rt} from './catalog-h-base.mjs';
import {CATALOG_B_TIMING} from './catalog-b-base.mjs';
import {getEase} from './motion.mjs';

export const PAGE_SCROLL_TIMING = Object.freeze({minDuration: 1.6, move: 0.5, lead: 0.42, sweep: 0.32, creep: 0.032, drift: 22, blur: 7});
const T = PAGE_SCROLL_TIMING;
export const PAGE_MARKS = Object.freeze(['marker', 'underline', 'circle', 'box']);
const VARIANTS = Object.freeze(['bleed']);
const COLORS = ['primary', 'accent'];
const ease = getEase('power2.inOut');

// The layer transform that puts page point (fx, fy) (layer px at scale 1) on
// the focal point at scale s, clamped so the page keeps covering the canvas.
// `slack`: how far the page's end may rise above the canvas bottom (the
// presenter's band, which hides it), so a passage near the end still reaches
// the focal point.
function cameraFor({s, fx, fy}, focal, layer, canvas, slack = 0) {
  const axis = (focus, size, full, target, spare) => {
    const scaled = s * size;
    if (scaled + spare <= full) return (full - scaled) / 2;
    return Math.min(0, Math.max(full - spare - scaled, target - s * focus));
  };
  return {scale: s, x: axis(fx, layer.width, canvas.width, focal.x, 0), y: axis(fy, layer.height, canvas.height, focal.y, slack)};
}

function resolvePage(params, ctx) {
  const b = createHBase('page-scroll', params, ctx, {allowed: ['page', 'marks', 'zoom', 'from'], required: ['page', 'marks'], variants: VARIANTS});
  const {check, canvas, start, end, duration, fps, u} = b;
  const p = b.params;
  check.obj(p.page, 'params.page', ['src', 'width', 'height'], ['src', 'width', 'height']);
  const page = {src: check.asset(p.page.src, 'params.page.src'), width: check.num(p.page.width, 'params.page.width', 200, 8000), height: check.num(p.page.height, 'params.page.height', 200, 40000)};
  const zoom = p.zoom === undefined ? 1.3 : check.num(p.zoom, 'params.zoom', 1, 2);
  const startY = p.from === undefined ? 0 : check.num(p.from, 'params.from', 0, page.height);
  const k = canvas.width / page.width;
  const layer = {width: canvas.width, height: r2(page.height * k)};
  // Where a passage is framed: the middle of the area above the presenter in
  // a footage layout's panel (a cutout), else a little above the canvas middle.
  const panel = ctx.layout?.safe ?? null;
  const slack = panel ? Math.max(0, canvas.height - (panel.y + panel.height)) : 0;
  const focal = panel ? {x: canvas.width / 2, y: r2(panel.y + panel.height / 2)} : {x: canvas.width / 2, y: r2(canvas.height * 0.44)};

  const raw = check.arr(p.marks, 'params.marks', 1, 8);
  let previous = -Infinity;
  const marks = raw.map((mark, i) => {
    const path = `params.marks[${i}]`;
    check.obj(mark, path, ['at', 'box', 'style', 'color'], ['at', 'box']);
    const at = b.timeOf(`mark-${i}`, mark.at, `${path}.at`, 0, {min: T.lead, max: duration - T.sweep - CATALOG_B_TIMING.exitHold});
    if (at < previous + T.move + T.sweep - 1e-6) check.fail(`${path}.at`, `must come at least ${r2(T.move + T.sweep)} s after the mark before it (the page moves, then the mark draws)`);
    previous = at;
    check.obj(mark.box, `${path}.box`, ['x', 'y', 'width', 'height'], ['x', 'y', 'width', 'height']);
    const box = {x: check.num(mark.box.x, `${path}.box.x`, 0, page.width), y: check.num(mark.box.y, `${path}.box.y`, 0, page.height), width: check.num(mark.box.width, `${path}.box.width`, 8, page.width), height: check.num(mark.box.height, `${path}.box.height`, 8, page.height)};
    if (box.x + box.width > page.width + 1e-6 || box.y + box.height > page.height + 1e-6) check.fail(`${path}.box`, `must lie inside the page (${page.width} × ${page.height} px)`);
    const style = mark.style === undefined ? 'marker' : check.oneOf(mark.style, `${path}.style`, PAGE_MARKS);
    const color = b.colors[mark.color === undefined ? 'primary' : check.oneOf(mark.color, `${path}.color`, COLORS)];
    const rect = {x: r2(box.x * k), y: r2(box.y * k), width: r2(box.width * k), height: r2(box.height * k)};
    // The camera comes in on the passage, never so close it outgrows the frame's width.
    const s = Math.max(1, Math.min(zoom, (canvas.width * 0.92) / Math.max(1, rect.width)));
    b.events.push({id: `${b.id}-mark-${i}`, name: `mark-${i}`, time: at, endTime: rt(at + T.sweep), role: 'emphasis', cue: style === 'marker' || style === 'underline' ? 'pen-scribble' : 'pop'});
    // Keep the text column centred while the passage fits the zoomed frame; centre the passage when it does not.
    const fits = rect.x * s >= canvas.width * (s - 1) / 2 - 1e-6 && (rect.x + rect.width) * s <= canvas.width * (s + 1) / 2 + 1e-6;
    return {index: i, at, style, color, rect, key: {t: rt(at - T.lead), s, fx: fits ? canvas.width / 2 : rect.x + rect.width / 2, fy: rect.y + rect.height / 2}};
  });

  // Camera keys: the opening view, then one move onto each mark. Between
  // keys the page creeps on (scale and a little travel), so no frame is still.
  const keys = [{t: start, s: 1, fx: canvas.width / 2, fy: startY * k + focal.y}, ...marks.map(mark => mark.key)];
  // One sample per frame: settled on the last key (creeping), or moving onto the next.
  const samples = [];
  let last = null;
  const firstFrame = Math.ceil(start * fps - 1e-6), lastFrame = Math.floor(end * fps + 1e-6);
  for (let frame = firstFrame; frame <= lastFrame; frame++) {
    const t = frame / fps;
    let state = null;
    for (let i = keys.length - 1; i >= 1; i--) {
      if (t >= keys[i].t) {
        const since = t - keys[i].t;
        const before = settled(keys[i - 1], keys[i].t - keys[i - 1].t - (i > 1 ? T.move : 0), b.unit);
        if (since < T.move) {
          const q = ease(since / T.move);
          state = {s: before.s + (keys[i].s - before.s) * q, fx: before.fx + (keys[i].fx - before.fx) * q, fy: before.fy + (keys[i].fy - before.fy) * q};
        } else state = settled(keys[i], since - T.move, b.unit);
        break;
      }
    }
    state ??= settled(keys[0], t - start, b.unit);
    const cam = cameraFor(state, focal, layer, canvas, slack);
    const speed = last ? Math.hypot(cam.x - last.x, cam.y - last.y) + Math.abs(cam.scale - last.scale) * canvas.height : 0;
    last = cam;
    samples.push({t: rt(t), x: r2(cam.x), y: r2(cam.y), scale: Math.round(cam.scale * 1e5) / 1e5, blur: r2(Math.min(T.blur * b.unit, speed * 0.06))});
  }

  const content = {variant: b.variant, page, layer, samples, marks: marks.map(({key, ...mark}) => mark), sweep: T.sweep, paper: b.colors.paper, radius: u(36), thick: r2(Math.max(6, 10 * b.unit))};
  const model = b.finish(content);
  // The page fills the frame (behind the presenter in a cutout); others may sit over it.
  model.rect = {x: 0, y: 0, width: canvas.width, height: canvas.height};
  model.motion.enterFrom = {opacity: 0, x: 0, y: 0, scale: 1.04};
  model.layout.rect = {...model.rect};
  model.layout.role = 'media';
  model.layout.allowOcclusion = ['*'];
  model.layout.drift = false;
  model.layout.live = true;
  return model;
}

// The page's state `since` seconds after it settled on a key: it creeps in
// and drifts down the page, so the frame keeps moving between marks.
function settled(key, since, unit) {
  const t = Math.max(0, since);
  return {s: key.s * (1 + Math.min(0.2, T.creep * t)), fx: key.fx, fy: key.fy + t * T.drift * unit};
}

function pageView(model) {
  const {id, canvas} = model;
  const c = model.content;
  const marks = c.marks.map(mark => {
    const {x, y, width, height} = mark.rect;
    const pad = c.thick;
    if (mark.style === 'marker') return el('div', `${id}-mark-${mark.index}`, abs(x - pad / 2, y, width + pad, height, {background: `${mark.color}73`, borderRadius: pad / 2, mixBlendMode: 'multiply'}));
    if (mark.style === 'underline') return el('div', `${id}-mark-${mark.index}`, abs(x, y + height - c.thick / 2, width, c.thick, {background: mark.color, borderRadius: c.thick}));
    const grow = mark.style === 'circle' ? 0.18 : 0.06;
    return el('div', `${id}-mark-${mark.index}`, abs(x - width * grow / 2 - pad, y - height * grow / 2 - pad, width * (1 + grow) + 2 * pad, height * (1 + grow) + 2 * pad, {
      boxSizing: 'border-box', border: `${c.thick}px solid ${mark.color}`, borderRadius: mark.style === 'circle' ? '50%' : pad, transformOrigin: '50% 50%'}));
  });
  const image = el('img', null, abs(0, 0, c.layer.width, c.layer.height, {objectFit: 'fill', display: 'block'}), [], {src: c.page.src, alt: ''});
  const layer = el('div', `${id}-page`, abs(0, 0, c.layer.width, c.layer.height, {transformOrigin: '0px 0px', background: c.paper}), [image, ...marks]);
  return [el('div', `${id}-view`, abs(0, 0, canvas.width, canvas.height, {overflow: 'hidden', background: c.paper}), [layer])];
}

function pageTimeline(model, ops) {
  const {id, start} = model;
  const c = model.content;
  for (const sample of c.samples) ops.push({type: 'set', target: `${id}-page`, time: Math.max(0, Math.round((sample.t - 0.0005) * 1e6) / 1e6), props: {x: sample.x, y: sample.y, scaleX: sample.scale, scaleY: sample.scale, blur: sample.blur}});
  for (const mark of c.marks) {
    const target = `${id}-mark-${mark.index}`;
    if (mark.style === 'marker' || mark.style === 'underline') {
      set(ops, target, start, {opacity: 1, clipT: 0, clipR: 100, clipB: 0, clipL: 0});
      tw(ops, target, mark.at, c.sweep, 'power2.out', {clipT: 0, clipR: 100, clipB: 0, clipL: 0}, {clipT: 0, clipR: 0, clipB: 0, clipL: 0});
    } else {
      set(ops, target, start, {opacity: 0, scaleX: 1.35, scaleY: 1.35});
      tw(ops, target, mark.at, 0.12, 'power1.out', {opacity: 0}, {opacity: 1});
      tw(ops, target, mark.at, c.sweep, 'power3.out', {scaleX: 1.35, scaleY: 1.35}, {scaleX: 1, scaleY: 1});
    }
  }
}

export const pageScroll = {
  id: 'page-scroll',
  describe: 'A page, article or screenshot (one tall image) filling the frame, scrolled and zoomed to each marked passage as it is said, with a highlighter, underline, circle or box drawn on it. Behind a cut-out presenter (Notes presenter) the passage is framed above them.',
  params: {
    page: '{src: "assets/… .png|.jpg|.webp|.svg", width, height}: the image and its size in px (a tall page scrolls)',
    marks: '[{at: seconds from scene start or a word anchor ("word:<text>"), box: {x, y, width, height} page px, style?: marker|underline|circle|box (default marker), color?: primary|accent}] 1–8, in order, each at least 0.82 s after the one before',
    zoom: '1–2: how close the camera comes to a marked passage (default 1.3; never wider than the frame)',
    from: 'page px from the top where the opening view is (default 0)',
    variant: VARIANT_PARAM
  },
  events: ['enter', 'mark-<i>'],
  timing: {minDuration: T.minDuration, leadIn: 0, leadOut: CATALOG_B_TIMING.leadOut, gaps: [], rules: [`the page moves to each mark ${T.lead} s before its at (over ${T.move} s), then the mark draws over ${T.sweep} s`]},
  variants: VARIANTS,
  resolve: resolvePage, view: pageView, timeline: pageTimeline
};

export const PAGE_MODULES = [pageScroll];
