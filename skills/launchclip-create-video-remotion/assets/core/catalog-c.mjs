// Catalogue C: footage-led modules (RFC §3 footage-led lane, §5 punch-in and
// callout). Contract: docs/KIT_CONTRACTS.md ("Footage-led lane").
//
//   punch-in          word-timed zoom on the base recording (a camera, not an overlay)
//   zoom-through      rush into a cut and burst out of the next take (a camera)
//   footage-callout   claim sticker anchored to a point on the footage by a leader line
//   lower-third       name and title bar above the caption band
//   emphasis-caption  big word-pop over the footage; hides the captions
//   masthead          one huge word behind the presenter's head (layer behind)
//   dolly-zoom        the room plate pushes in behind a still presenter
//   cinema-bars       bars crop the frame top and bottom, with a title and a running counter
//   frame             a border round the picture: hairline, gutter, notched, brackets, letterbox
//   corner-notes      small tracked labels type on in the corners, each with a hairline
//   edge-type         heavy capitals running up one frame edge, letter by letter
//   bar-word          a bar opens from a line to a word's width and closes again
//
// (`callout` is already an editorial kind, a text card, so the anchored
// sticker is `footage-callout`.)
//
// Same conventions as catalogue B (kit/core/catalog-b.mjs): MODULES[id].resolve
// (params, ctx) → a JSON-only model; catalogCView(model) is the static element
// tree both renderers draw (HyperFrames serialises it, Remotion renders it as
// React elements), and catalogCTimeline(model) is the renderer-neutral op list
// (GSAP tl.set/tl.fromTo on one side, frameState() on the other). Times are
// absolute seconds; params give them as seconds from the scene start (`at`),
// and a story hit whose event matches a module event name times that event
// when params do not.
//
// Camera. A module that moves the base carries `model.camera`:
//   {target: "base", focus: {x, y} (canvas px), scale, punchAt, releaseAt,
//    samples: [{t, scale, x, y}]}   one sample per frame over the scene.
// The samples scale the full-frame base about `focus` (transform-origin at
// the canvas centre, so x = (1 - s)(fx - W/2), y = (1 - s)(fy - H/2)); with
// s ≥ 1 the scaled frame always covers the canvas. cameraOps(models) merges
// every camera into one op list on the BASE_CAMERA target: HyperFrames sets
// it on each root base <video>, Remotion on the base layer wrapper. The spring
// is integrated per frame by motion.mjs springValue, so the samples are a pure
// function of time and seeking is safe.
//
// Hard rules (RFC §5): boxes inside the Shorts safe zone (or landscape
// title-safe zone) and above the caption band unless the module hides
// captions; key text at least 44 px at 1080 (scaled by min(width, height) /
// 1080); every text/fill pair at least 3:1 (throws otherwise); no blur.

import {formatBound, withinBounds} from './bounds.mjs';
import {motionBlurPx, springValue} from './motion.mjs';
import {grammarEase, grammarStagger, grammarTweens} from './grammar.mjs';
import {CATALOG_B_STYLE, carouselZone, contrastRatio, fitText, glyphBoxes, makeCheck, mixColor, r2, rt, setBrandTextScale, textWidth} from './catalog-b-base.mjs';
import {abs, clipInset, el, sampleTime, set, svgRoot, transformString, tw} from './catalog-b-view.mjs';
import {profileGeometry} from './layout-check.mjs';
import {subjectCoverShare} from './subject.mjs';
import {baseMediaStyle} from './story.mjs';
import {luminance} from './oklch.mjs';
// Theme pieces drawn with this catalogue's contract (docs/THEMES_RFC.md); they call back into createFootageBase at resolve time only.
import {COMIC_DEFINITIONS} from './themes/comic-print.mjs';

export const BASE_CAMERA = 'lc-base-camera';
export const CAMERA_IDENTITY = Object.freeze({x: 0, y: 0, scaleX: 1, scaleY: 1});
// in is critically damped (damping 2·√170 ≈ 26): a punch-in is a camera move, and the camera never overshoots.
export const PUNCH_SPRING = Object.freeze({in: {damping: 26, stiffness: 170, overshootClamping: true}, out: {damping: 22, stiffness: 220, overshootClamping: true}});

const ROLE_NAMES = ['primary', 'accent', 'paper'];
const FONT_FALLBACK = {
  display: "Impact,'Arial Narrow Bold','Arial Black',sans-serif",
  body: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
  meta: "ui-monospace,'SF Mono',Menlo,Consolas,monospace"
};
const HEX6 = /^#[0-9a-fA-F]{6}$/;
const at = 'seconds from scene start (optional; else a matching hit, else a default)';

function fontStack(name, role, check, path) {
  if (name === undefined) return FONT_FALLBACK[role];
  if (typeof name !== 'string' || !/^[a-zA-Z0-9 -]{1,40}$/.test(name)) check.fail(path, 'must be a font name of letters, digits, spaces or hyphens');
  const family = name.split(/[-\s]+/).filter(Boolean).map(part => part[0].toUpperCase() + part.slice(1)).join(' ');
  return `'${family}',${FONT_FALLBACK[role]}`;
}

// ---------------------------------------------------------------------------
// Shared base (catalogue B's createBase, with shorter minimum durations, a
// full-canvas root and footage-aware context)

export function createFootageBase(moduleId, params, ctx, {allowed, required = [], hidesCaptions = false, minDuration = 1.5}) {
  if (!ctx || typeof ctx !== 'object') throw new Error(`${moduleId}: ctx is required`);
  const id = ctx.id;
  if (typeof id !== 'string' || !/^[a-z][a-z0-9_-]{0,59}$/.test(id)) throw new Error(`${moduleId}: ctx.id must be a lowercase DOM-safe id`);
  const prefix = `${id} (${moduleId}): `;
  const check = makeCheck(prefix);
  check.obj(params ?? {}, 'params', allowed, required);
  params = params ?? {};
  const format = ctx.format ?? {};
  const width = check.int(format.width, 'format.width', 240, 7680), height = check.int(format.height, 'format.height', 240, 7680);
  const fps = check.num(format.fps ?? 30, 'format.fps', 1, 120);
  const start = check.num(ctx.start, 'start', 0, 86400), duration = check.num(ctx.duration, 'duration', minDuration, 3600);
  const canvas = {width, height};
  const portrait = height > width;
  const unit = Math.min(width, height) / 1080;
  const u = v => r2(v * unit);

  const colorsIn = ctx.brand?.colors ?? {};
  const colors = {};
  for (const key of ['bg', 'primary', 'accent', 'ink', 'paper']) {
    if (!HEX6.test(colorsIn[key] ?? '')) check.fail(`brand.colors.${key}`, 'must be a six-digit hex colour');
    colors[key] = colorsIn[key].toLowerCase();
  }
  const fontsIn = ctx.brand?.fonts ?? {};
  // fitText reads this scene's brand width scale; without it, the last module built's leaks in.
  setBrandTextScale(fontsIn);
  const fonts = {display: fontStack(fontsIn.display, 'display', check, 'brand.fonts.display'), body: fontStack(fontsIn.body, 'body', check, 'brand.fonts.body'), meta: fontStack(fontsIn.meta, 'meta', check, 'brand.fonts.meta')};
  const theme = {surface: colors.bg, foreground: colors.paper, muted: mixColor(colors.paper, colors.bg, 0.62), border: mixColor(colors.paper, colors.bg, 0.18), accentText: colors.ink,
    primary: colors.primary, accent: colors.accent, ink: colors.ink, paper: colors.paper, bg: colors.bg, panel: mixColor(colors.paper, colors.bg, 0.06)};
  const contrast = {};
  const requireContrast = (name, fg, bg, label) => {
    const ratio = contrastRatio(fg, bg);
    contrast[name] = Math.round(ratio * 100) / 100;
    if (ratio < 3) check.fail(label, `has contrast ${ratio.toFixed(2)}:1 (${fg} on ${bg}); text needs at least 3:1`);
    return ratio;
  };
  const resolveColor = (value, path, fallback, on, onLabel) => {
    const raw = value ?? fallback;
    let hex;
    if (ROLE_NAMES.includes(raw)) hex = colors[raw];
    else if (typeof raw === 'string' && HEX6.test(raw)) hex = raw.toLowerCase();
    else check.fail(path, `must be ${ROLE_NAMES.join(', ')} or a six-digit hex colour`);
    requireContrast(`${path}/${onLabel}`, hex, on, `${path} (${raw}) on ${onLabel}`);
    return hex;
  };

  const geometry = profileGeometry(canvas, portrait ? 'shorts' : 'landscape');
  const zone = carouselZone(ctx, canvas) ?? geometry.safeZone, band = geometry.captionBand;
  // A carousel slide has no captions (ctx.noCaptions), so its text may use the band.
  const bottom = hidesCaptions || ctx.noCaptions ? zone.y + zone.height : Math.min(zone.y + zone.height, band.y - 30 * unit);
  const up = v => Math.ceil(v * 100 - 1e-6) / 100, down = v => Math.floor(v * 100 + 1e-6) / 100;
  const sx = up(zone.x), sy = up(zone.y);
  let safe = {x: sx, y: sy, width: r2(down(zone.x + zone.width) - sx), height: r2(down(bottom) - sy)};
  // A brand frame's safe area (ctx.frame.safe, kit/core/brand-frame.mjs):
  // text over the footage (callouts, titles, stickers) stays clear of the
  // logo kicker and section labels, as the card modules do.
  const frame = ctx?.frame?.safe;
  if (frame && ['x', 'y', 'width', 'height'].every(key => Number.isFinite(frame[key]))) {
    const fx = Math.max(safe.x, up(frame.x)), fy = Math.max(safe.y, up(frame.y));
    const fw = r2(Math.min(safe.x + safe.width, down(frame.x + frame.width)) - fx), fh = r2(Math.min(safe.y + safe.height, down(frame.y + frame.height)) - fy);
    if (fw > 0 && fh > 0) safe = {x: fx, y: fy, width: fw, height: fh};
  }

  const end = rt(start + duration);
  const hits = Array.isArray(ctx.hits) ? ctx.hits.filter(hit => hit && typeof hit.event === 'string' && typeof hit.at === 'number') : [];
  /** Absolute time for event `name`: params `at` (scene-relative) > ctx hit > fallback (scene-relative). */
  const timeOf = (name, value, path, fallback, {min = 0, max = duration} = {}) => {
    let rel;
    if (value !== undefined) rel = check.num(value, path, 0, duration);
    else {
      const hit = hits.find(entry => entry.event === name);
      rel = hit ? hit.at - start : fallback;
    }
    if (!withinBounds(rel, min, max)) check.fail(value !== undefined ? path : `${path} (default for "${name}")`, `must fall between ${formatBound(min)} s and ${formatBound(max)} s after the scene start; got ${r2(rel)} s${value === undefined ? ' — lengthen the scene or set it explicitly' : ''}`, {timing: {path, min, max, got: rel, explicit: value !== undefined}});
    return rt(start + rel);
  };
  const min = {key: Math.ceil(CATALOG_B_STYLE.minKeyText * unit * 100 - 1e-6) / 100, meta: Math.ceil(CATALOG_B_STYLE.minMetaText * unit * 100 - 1e-6) / 100};
  const events = [];
  const model = {id, module: moduleId, canvas, aspect: ctx.aspect ?? (portrait ? '9:16' : '16:9'), fps, unit: r2(unit), start: rt(start), duration: rt(duration), end, track: 2,
    rect: {x: 0, y: 0, width, height}, safe, motion: null, content: null, events, layout: null, hidesCaptions, theme, fonts, contrast, objects: {}, minTextPx: null};
  /** motion: {enterStart?, enterEnd, exitStart, exitDuration?, enterFrom?, exitTo?, enterEase?, exitEase?, origin?}. */
  const finish = (content, {rect, role = 'text', minTextPx = null, motion}) => {
    const enterFrom = {opacity: 1, x: 0, y: 0, scale: 1, ...(motion.enterFrom ?? {})};
    const exitTo = {opacity: 0, x: 0, y: 0, scale: 1, ...(motion.exitTo ?? {})};
    const exitStart = rt(motion.exitStart);
    model.motion = {enterStart: rt(motion.enterStart ?? start), enterEnd: rt(motion.enterEnd), exitStart, end, enterDuration: rt(motion.enterEnd - (motion.enterStart ?? start)), exitDuration: rt(end - exitStart),
      enterFrom, exitTo, enterEase: grammarEase(ctx.grammar, motion.enterEase ?? 'power3.out'), exitEase: grammarEase(ctx.grammar, motion.exitEase ?? 'power2.in'), origin: motion.origin ?? {x: r2(width / 2), y: r2(height / 2)}};
    model.content = content;
    model.rect = {...rect};
    model.minTextPx = minTextPx;
    if (minTextPx !== null && minTextPx + 1e-9 < min.key) throw new Error(`${prefix}key text ${minTextPx}px is below ${min.key}px`);
    model.events.sort((a, b) => a.time - b.time);
    model.layout = {canvas, rect: {...rect}, motion: {enterEnd: model.motion.enterEnd, exitStart, end}, role, minTextPx, hidesCaptions};
    return model;
  };
  return {id, check, params, canvas, portrait, unit, u, fps, start, duration, end, safe, zone, band, colors, theme, fonts, requireContrast, resolveColor, timeOf, min, events, model, finish};
}

const fraction = (check, value, path, low = 0, high = 1) => {
  check.obj(value, path, ['x', 'y'], ['x', 'y']);
  return {x: check.num(value.x, `${path}.x`, low, high), y: check.num(value.y, `${path}.y`, low, high)};
};

// ---------------------------------------------------------------------------
// punch-in: a spring zoom on the base toward a focus point

// Each step springs from the previous scale to its own (in: a zoom-in step,
// out: a zoom-out step); the release springs whatever is left back to 1.
function punchScale(t, {steps, releaseAt, fps}) {
  let s = 1, previous = 1;
  for (const step of steps) {
    if (t < step.at - 1e-9) break;
    const spring = step.scale >= previous ? PUNCH_SPRING.in : PUNCH_SPRING.out;
    s += (step.scale - previous) * springValue(t, {start: step.at, fps, ...spring});
    previous = step.scale;
  }
  const pout = t < releaseAt - 1e-9 ? 0 : springValue(t, {start: releaseAt, fps, ...PUNCH_SPRING.out});
  return Math.max(1, 1 + (s - 1) * (1 - pout));
}

// Velocity-shaped zoom blur (motion.mjs motionBlurPx): the speed of the frame
// edge, so a step or release blurs for a few frames and settles to 0.
function punchBlur(s, previous, {half, max}) {
  return r2(motionBlurPx(Math.abs(s - previous) * half, {max, shutter: 0.5}));
}

function resolvePunchIn(params, ctx) {
  const b = createFootageBase('punch-in', params, ctx, {allowed: ['scale', 'at', 'focus', 'release', 'steps', 'blur'], minDuration: CATALOG_C_TIMING['punch-in'].minDuration});
  const {check, canvas, fps, start, end, duration} = b;
  const p = b.params;
  const baseFocus = ctx.base?.focus && Number.isFinite(ctx.base.focus.x) && Number.isFinite(ctx.base.focus.y) ? ctx.base.focus : {x: 0.5, y: 0.42};
  const focusIn = p.focus === undefined ? baseFocus : fraction(check, p.focus, 'params.focus');
  const release = p.release === undefined ? Math.min(0.5, r2(duration * 0.3)) : check.num(p.release, 'params.release', 0.3, 2);
  const latest = duration - release - CATALOG_C_TIMING['punch-in'].releaseHold;
  let steps;
  if (p.steps !== undefined) {
    if (p.at !== undefined || p.scale !== undefined) check.fail('params.steps', 'replaces at and scale; set either steps or at/scale');
    if (!Array.isArray(p.steps) || p.steps.length < 1 || p.steps.length > 4) check.fail('params.steps', 'must be 1–4 steps [{at, scale}]');
    steps = p.steps.map((step, i) => {
      check.obj(step, `params.steps[${i}]`, ['at', 'scale'], ['at', 'scale']);
      return {at: b.timeOf(`step-${i}`, step.at, `params.steps[${i}].at`, 0, {min: 0, max: latest}), scale: check.num(step.scale, `params.steps[${i}].scale`, 1, 1.35)};
    });
    steps.forEach((step, i) => {
      if (i && step.at - steps[i - 1].at < CATALOG_C_TIMING['punch-in'].stepGap - 1e-6) check.fail(`params.steps[${i}].at`, `must be at least ${CATALOG_C_TIMING['punch-in'].stepGap} s after the step before it`);
      if (i && Math.abs(step.scale - steps[i - 1].scale) < 0.03) check.fail(`params.steps[${i}].scale`, 'must differ from the step before it by at least 0.03');
    });
    if (steps[0].scale < 1.06) check.fail('params.steps[0].scale', 'must zoom in (1.06 or more)');
  } else {
    const scale = p.scale === undefined ? 1.12 : check.num(p.scale, 'params.scale', 1.06, 1.25);
    steps = [{at: b.timeOf('punch', p.at, 'params.at', 0, {min: 0, max: latest}), scale}];
  }
  const blurMax = p.blur === undefined || p.blur === false ? 0 : p.blur === true ? b.u(14) : check.num(p.blur, 'params.blur', 2, 30);
  const punchAt = steps[0].at;
  const scale = Math.max(...steps.map(step => step.scale));
  const releaseAt = rt(end - release);
  if (releaseAt - steps.at(-1).at < 0.25 - 1e-6) check.fail('params.release', `leaves ${r2(releaseAt - steps.at(-1).at)} s between the last step and the release; it needs 0.25 s`);
  const focus = {x: r2(focusIn.x * canvas.width), y: r2(focusIn.y * canvas.height)};
  const cx = canvas.width / 2, cy = canvas.height / 2;
  const half = Math.hypot(canvas.width, canvas.height) / 2;
  const at = t => punchScale(t, {steps, releaseAt, fps});
  const sample = t => {
    const s = at(t);
    const out = {scale: Math.round(s * 1e5) / 1e5, x: r2((1 - s) * (focus.x - cx)) || 0, y: r2((1 - s) * (focus.y - cy)) || 0};
    if (blurMax) out.blur = punchBlur(s, at(t - 1 / fps), {half, max: blurMax});
    return out;
  };
  const samples = [];
  const first = Math.ceil(start * fps - 1e-6), last = Math.floor(end * fps + 1e-6);
  for (let f = first; f <= last; f++) samples.push({t: rt(f / fps), ...sample(f / fps)});
  // The camera always lands back on identity at the scene end.
  const identity = {scale: 1, x: 0, y: 0, ...(blurMax ? {blur: 0} : {})};
  if (!samples.length || samples.at(-1).t < end - 1e-6) samples.push({t: end, ...identity});
  else Object.assign(samples.at(-1), identity);
  b.events.push({id: `${b.id}-punch`, name: 'punch', time: punchAt, endTime: rt(Math.min(releaseAt, punchAt + 0.45)), role: 'emphasis', cue: 'whoosh'});
  steps.slice(1).forEach((step, i) => b.events.push({id: `${b.id}-step-${i + 1}`, name: `step-${i + 1}`, time: step.at, endTime: rt(Math.min(releaseAt, step.at + 0.45)), role: 'emphasis', cue: step.scale > steps[i].scale ? 'whoosh' : 'whoosh-soft'}));
  b.events.push({id: `${b.id}-release`, name: 'release', time: releaseAt, endTime: end, role: 'release'});
  b.model.camera = {target: 'base', focus, scale, punchAt, releaseAt, samples, ...(p.steps !== undefined ? {steps} : {}), ...(blurMax ? {blur: blurMax} : {})};
  return b.finish({scale, focus, focusFraction: {x: focusIn.x, y: focusIn.y}, punchAt, releaseAt, release, ...(p.steps !== undefined ? {steps} : {}), ...(blurMax ? {blur: blurMax} : {})}, {
    rect: {x: 0, y: 0, width: canvas.width, height: canvas.height}, role: 'decor', minTextPx: null,
    motion: {enterEnd: Math.min(releaseAt, punchAt + 0.45), exitStart: releaseAt, exitTo: {opacity: 1}}
  });
}

// ---------------------------------------------------------------------------
// zoom-through: hide a cut in the recording. The base rushes toward the
// presenter with zoom blur over the last frames before the cut, and bursts
// back out of the next take after it. A camera on the base, like punch-in;
// the cut is a base trim boundary (default: the one nearest the scene's middle).

export function baseCuts(base) {
  const segments = base?.segments ?? [];
  return segments.slice(0, -1).map(segment => segment.end);
}

function resolveZoomThrough(params, ctx) {
  const b = createFootageBase('zoom-through', params, ctx, {allowed: ['at', 'scale', 'rush', 'burst', 'focus', 'blur'], minDuration: CATALOG_C_TIMING['zoom-through'].minDuration});
  const {check, canvas, fps, start, end, duration, portrait} = b;
  const p = b.params;
  const scale = p.scale === undefined ? 2.6 : check.num(p.scale, 'params.scale', 1.6, 3.5);
  const rush = p.rush === undefined ? 0.3 : check.num(p.rush, 'params.rush', 0.15, 0.6);
  const burst = p.burst === undefined ? 0.4 : check.num(p.burst, 'params.burst', 0.2, 0.8);
  const blurMax = p.blur === false ? 0 : p.blur === undefined || p.blur === true ? b.u(24) : check.num(p.blur, 'params.blur', 2, 40);
  // The cut: params.at, a hit named "cut", else the base cut nearest the
  // middle of the scene, else the middle itself (one take: a fake cut).
  const cuts = baseCuts(ctx.base).filter(t => t - rush >= start - 1e-6 && t + burst <= end + 1e-6);
  const middle = start + duration / 2;
  const nearest = cuts.length ? cuts.reduce((best, t) => (Math.abs(t - middle) < Math.abs(best - middle) ? t : best)) - start : duration / 2;
  const cutAt = b.timeOf('cut', p.at, 'params.at', r2(nearest), {min: rush, max: duration - burst});
  const head = ctx.subject?.head ?? null;
  const focusIn = p.focus !== undefined ? fraction(check, p.focus, 'params.focus')
    : head ? {x: (head.x + head.width / 2) / canvas.width, y: (head.y + head.height * 0.7) / canvas.height}
    : ctx.base?.focus ?? {x: 0.5, y: portrait ? 0.45 : 0.5};
  const focus = {x: r2(focusIn.x * canvas.width), y: r2(focusIn.y * canvas.height)};
  const cx = canvas.width / 2, cy = canvas.height / 2;
  const half = Math.hypot(canvas.width, canvas.height) / 2;
  const rushAt = rt(cutAt - rush), doneAt = rt(cutAt + burst);
  // Accelerate in (power3.in) to the cut, decelerate out (power3.out) after it.
  const at = t => {
    if (t < rushAt - 1e-9 || t >= doneAt - 1e-9) return 1;
    if (t < cutAt - 1e-9) return 1 + (scale - 1) * ((t - rushAt) / rush) ** 3;
    return scale - (scale - 1) * (1 - (1 - (t - cutAt) / burst) ** 3);
  };
  const samples = [];
  for (let f = Math.ceil(start * fps - 1e-6); f <= Math.floor(end * fps + 1e-6); f++) {
    const t = f / fps;
    const s = at(t);
    const sample = {t: rt(t), scale: Math.round(s * 1e5) / 1e5, x: r2((1 - s) * (focus.x - cx)) || 0, y: r2((1 - s) * (focus.y - cy)) || 0};
    if (blurMax) {
      // Blur from the frame edge's speed; across the cut, the speed either side.
      const prev = t - 1 / fps < cutAt - 1e-9 && t >= cutAt - 1e-9 ? at(t + 1 / fps) : at(t - 1 / fps);
      sample.blur = punchBlur(s, prev, {half, max: blurMax});
    }
    samples.push(sample);
  }
  const identity = {scale: 1, x: 0, y: 0, ...(blurMax ? {blur: 0} : {})};
  if (!samples.length || samples.at(-1).t < end - 1e-6) samples.push({t: end, ...identity});
  else Object.assign(samples.at(-1), identity);
  b.events.push({id: `${b.id}-rush`, name: 'rush', time: rushAt, endTime: cutAt, role: 'transition', cue: 'whoosh'});
  b.events.push({id: `${b.id}-cut`, name: 'cut', time: cutAt, endTime: doneAt, role: 'emphasis', cue: 'impact'});
  b.model.camera = {target: 'base', focus, scale, punchAt: rushAt, releaseAt: doneAt, samples, cut: cutAt, onCut: cuts.some(t => Math.abs(t - cutAt) < 1e-3), ...(blurMax ? {blur: blurMax} : {})};
  return b.finish({scale, focus, cutAt, rushAt, doneAt, rush, burst, onCut: b.model.camera.onCut}, {
    rect: {x: 0, y: 0, width: canvas.width, height: canvas.height}, role: 'decor', minTextPx: null,
    motion: {enterStart: rushAt, enterEnd: cutAt, exitStart: cutAt, exitTo: {opacity: 1}}
  });
}

function punchInView() {
  return [];
}

function punchInTimeline() {}

// ---------------------------------------------------------------------------
// footage-callout: a claim sticker with a leader line to a point on the footage

const STICKER_TONES = ['primary', 'paper', 'dark'];
const SIDES = ['auto', 'above', 'below', 'left', 'right'];

function rotatePoint(p, c, deg) {
  const a = deg * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  return {x: c.x + (p.x - c.x) * cos - (p.y - c.y) * sin, y: c.y + (p.x - c.x) * sin + (p.y - c.y) * cos};
}

function resolveCallout(params, ctx) {
  const b = createFootageBase('footage-callout', params, ctx, {allowed: ['text', 'label', 'point', 'side', 'tone', 'tilt', 'at'], required: ['text', 'point'], minDuration: 1.5});
  const {check, u, canvas, safe, colors, theme, start, end, duration} = b;
  const p = b.params;
  const claim = check.str(p.text, 'params.text', 42);
  const label = p.label === undefined ? null : check.str(p.label, 'params.label', 24).toUpperCase();
  const point = fraction(check, p.point, 'params.point', 0.04, 0.96);
  const side = p.side === undefined ? 'auto' : check.oneOf(p.side, 'params.side', SIDES);
  const tone = p.tone === undefined ? 'primary' : check.oneOf(p.tone, 'params.tone', STICKER_TONES);
  const tilt = p.tilt === undefined ? -2 : check.num(p.tilt, 'params.tilt', -6, 6);
  const fill = tone === 'primary' ? colors.primary : tone === 'paper' ? colors.paper : colors.bg;
  const ink = tone === 'dark' ? colors.paper : colors.ink;
  b.requireContrast('text/sticker', ink, fill, `params.text on the ${tone} sticker`);
  const labelInk = tone === 'dark' ? colors.primary : mixColor(ink, fill, 0.78);
  if (label) b.requireContrast('label/sticker', labelInk, fill, `params.label on the ${tone} sticker`);
  const lineColor = tone === 'dark' ? colors.primary : fill;
  const halo = colors.bg;

  // Size: claim in the display face, up to two lines.
  const padX = u(34), padY = u(24), maxW = Math.min(safe.width, u(700));
  const fit = fitText(check, 'params.text', claim, {family: 'display', width: maxW - padX * 2, preferred: u(66), min: b.min.key, maxLines: 2});
  const labelSize = r2(Math.max(b.min.meta, u(30)));
  const claimW = fit.lines === 1 ? textWidth(claim, fit.size, 'display') : maxW - padX * 2;
  const labelW = label ? textWidth(label, labelSize, 'meta', 0.14) : 0;
  if (label && labelW > maxW - padX * 2) check.fail('params.label', `is too long for the sticker (${Math.round(labelW)} px in ${Math.round(maxW - padX * 2)} px); shorten it`);
  const boxW = r2(Math.min(maxW, Math.max(claimW, labelW, u(220)) + padX * 2));
  const labelBlock = label ? labelSize * 1.25 + u(10) : 0;
  const boxH = r2(padY * 2 + labelBlock + fit.lines * fit.size * 1.06);

  // Placement: beside the point at a leader-line gap, inside the safe zone.
  const P = {x: r2(point.x * canvas.width), y: r2(point.y * canvas.height)};
  const gap = u(120);
  const sin = Math.abs(Math.sin(tilt * Math.PI / 180));
  const mx = (boxH / 2) * sin, my = (boxW / 2) * sin; // rotated bounding-box growth
  const zx0 = safe.x + mx, zx1 = safe.x + safe.width - mx, zy0 = safe.y + my, zy1 = safe.y + safe.height - my;
  const clampX = x => Math.min(Math.max(x, zx0), zx1 - boxW), clampY = y => Math.min(Math.max(y, zy0), zy1 - boxH);
  const place = s => {
    let x, y;
    if (s === 'above') { x = clampX(P.x - boxW / 2); y = P.y - gap - boxH; }
    else if (s === 'below') { x = clampX(P.x - boxW / 2); y = P.y + gap; }
    else if (s === 'left') { x = P.x - gap - boxW; y = clampY(P.y - boxH / 2); }
    else { x = P.x + gap; y = clampY(P.y - boxH / 2); }
    const fits = x >= zx0 - 1e-6 && x + boxW <= zx1 + 1e-6 && y >= zy0 - 1e-6 && y + boxH <= zy1 + 1e-6;
    const covers = P.x > x - u(24) && P.x < x + boxW + u(24) && P.y > y - u(24) && P.y < y + boxH + u(24);
    return fits && !covers ? {x: r2(x), y: r2(y), side: s} : null;
  };
  const vertical = P.y > safe.y + safe.height / 2 ? ['above', 'below'] : ['below', 'above'];
  const horizontal = P.x > canvas.width / 2 ? ['left', 'right'] : ['right', 'left'];
  const order = side === 'auto' ? [...vertical, ...horizontal] : [side];
  const placed = order.map(place).find(Boolean);
  if (!placed) check.fail(side === 'auto' ? 'params.point' : 'params.side', `leaves no room for a ${Math.round(boxW)}×${Math.round(boxH)} px sticker ${side === 'auto' ? 'on any side' : side} of the point inside the safe zone${b.hidesCaptions ? '' : ' above the caption band'}; move the point, pick another side or shorten the text`);
  const box = {x: placed.x, y: placed.y, width: boxW, height: boxH};
  const centre = {x: box.x + boxW / 2, y: box.y + boxH / 2};
  // Leader: from the point to the nearest box edge (rotated with the sticker), tucked under the box.
  const near = {x: Math.min(Math.max(P.x, box.x + u(28)), box.x + boxW - u(28)), y: Math.min(Math.max(P.y, box.y + u(20)), box.y + boxH - u(20))};
  if (placed.side === 'above') near.y = box.y + boxH - u(6);
  if (placed.side === 'below') near.y = box.y + u(6);
  if (placed.side === 'left') near.x = box.x + boxW - u(6);
  if (placed.side === 'right') near.x = box.x + u(6);
  const anchor = rotatePoint(near, centre, tilt);
  const corners = [[box.x, box.y], [box.x + boxW, box.y], [box.x, box.y + boxH], [box.x + boxW, box.y + boxH]].map(([x, y]) => rotatePoint({x, y}, centre, tilt));
  const xs = corners.map(c => c.x), ys = corners.map(c => c.y);
  const bounds = {x: r2(Math.min(...xs)), y: r2(Math.min(...ys)), width: r2(Math.max(...xs) - Math.min(...xs)), height: r2(Math.max(...ys) - Math.min(...ys))};

  const dotAt = b.timeOf('point', p.at, 'params.at', 0.1, {min: 0, max: duration - CATALOG_C_TIMING['footage-callout'].leadOut});
  const lineAt = rt(dotAt + 0.12), stickerAt = rt(dotAt + 0.36);
  const exitStart = rt(end - 0.3);
  b.events.push({id: `${b.id}-point`, name: 'point', time: dotAt, endTime: rt(dotAt + 0.3), role: 'anchor', cue: 'tick'});
  b.events.push({id: `${b.id}-sticker`, name: 'sticker', time: stickerAt, endTime: rt(stickerAt + 0.45), role: 'emphasis', cue: 'pop'});
  const content = {text: claim, label, tone, tilt, side: placed.side, point: P, box, bounds, anchor: {x: r2(anchor.x), y: r2(anchor.y)},
    textSize: fit.size, lines: fit.lines, labelSize, padX, padY, fill, ink, labelInk, lineColor, halo,
    dot: {radius: u(15), ring: u(38), ringWidth: u(5), haloWidth: u(6)}, lineWidth: u(6), radius: u(18),
    times: {dot: dotAt, line: lineAt, sticker: stickerAt}};
  return b.finish(content, {rect: bounds, role: 'text', minTextPx: fit.size,
    motion: {enterEnd: rt(stickerAt + 0.45), exitStart, exitTo: {opacity: 0, scale: 0.96}, origin: {x: r2(centre.x), y: r2(centre.y)}}});
}

function calloutView(model) {
  const {id, fonts} = model;
  const c = model.content, B = c.box, D = c.dot, u = model.unit;
  const line = `M${c.point.x} ${c.point.y} L${c.anchor.x} ${c.anchor.y}`;
  const dash = {strokeDasharray: 1, strokeDashoffset: 1};
  const kids = [
    svgRoot(model.canvas.width, model.canvas.height, [
      el('path', `${id}-halo`, {...dash, opacity: 0.55}, [], {d: line, stroke: c.halo, strokeWidth: c.lineWidth + c.dot.haloWidth * 2, strokeLinecap: 'round', pathLength: 1}),
      el('path', `${id}-line`, {...dash}, [], {d: line, stroke: c.lineColor, strokeWidth: c.lineWidth, strokeLinecap: 'round', pathLength: 1})
    ]),
    el('div', `${id}-ring`, abs(c.point.x - D.ring, c.point.y - D.ring, D.ring * 2, D.ring * 2, {boxSizing: 'border-box', borderRadius: '50%', border: `${D.ringWidth}px solid ${c.lineColor}`, opacity: 0, transform: transformString({scaleX: 0.4, scaleY: 0.4}), transformOrigin: '50% 50%'})),
    el('div', `${id}-dot`, abs(c.point.x - D.radius, c.point.y - D.radius, D.radius * 2, D.radius * 2, {boxSizing: 'border-box', borderRadius: '50%', background: c.lineColor, border: `${D.ringWidth}px solid ${c.halo}`, transform: transformString({scaleX: 0, scaleY: 0}), transformOrigin: '50% 50%'}))
  ];
  const inner = [];
  if (c.label) inner.push(el('div', null, {margin: 0, whiteSpace: 'nowrap', fontFamily: fonts.meta, fontSize: c.labelSize, lineHeight: '1.25', letterSpacing: '0.14em', fontWeight: 600, color: c.labelInk, marginBottom: 10 * u}, [c.label]));
  inner.push(el('div', null, {margin: 0, fontFamily: fonts.display, fontSize: c.textSize, lineHeight: '1.06', fontWeight: 400, color: c.ink, overflowWrap: 'break-word'}, [c.text]));
  kids.push(el('div', `${id}-sticker`, abs(B.x, B.y, B.width, B.height, {boxSizing: 'border-box', padding: `${c.padY}px ${c.padX}px`, borderRadius: c.radius, background: c.fill,
    border: c.tone === 'dark' ? `${3 * u}px solid ${c.lineColor}` : 'none', boxShadow: `0 ${14 * u}px ${36 * u}px #00000073`, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center',
    opacity: 0, transform: transformString({rotation: c.tilt, scaleX: 0.6, scaleY: 0.6}), transformOrigin: '50% 50%'}), inner));
  return kids;
}

function calloutTimeline(model, ops) {
  const {id, start} = model;
  const c = model.content, T = c.times;
  set(ops, `${id}-dot`, start, {scaleX: 0, scaleY: 0});
  tw(ops, `${id}-dot`, T.dot, 0.3, 'power3.out', {scaleX: 0, scaleY: 0}, {scaleX: 1, scaleY: 1});
  set(ops, `${id}-ring`, start, {opacity: 0, scaleX: 0.4, scaleY: 0.4});
  tw(ops, `${id}-ring`, T.dot, 0.42, 'power2.out', {opacity: 0, scaleX: 0.4, scaleY: 0.4}, {opacity: 0.9, scaleX: 1, scaleY: 1});
  for (const part of ['halo', 'line']) {
    set(ops, `${id}-${part}`, start, {strokeDashoffset: 1});
    tw(ops, `${id}-${part}`, T.line, 0.3, 'power2.out', {strokeDashoffset: 1}, {strokeDashoffset: 0});
  }
  set(ops, `${id}-sticker`, start, {opacity: 0, rotation: c.tilt, scaleX: 0.6, scaleY: 0.6});
  tw(ops, `${id}-sticker`, T.sticker, 0.18, 'power1.out', {opacity: 0}, {opacity: 1});
  tw(ops, `${id}-sticker`, T.sticker, 0.45, 'power3.out', {scaleX: 0.6, scaleY: 0.6}, {scaleX: 1, scaleY: 1});
}

// ---------------------------------------------------------------------------
// lower-third: name and title bar

// pill: the name in bold capitals inside a glowing brand pill, the role on
// its own line under it (the explainer's person ID over footage).
const LOWER_THIRD_TONES = ['dark', 'primary', 'pill'];
// Designed variants (docs/SEEDED_STYLES_RFC.md §3.2), the default first: bar
// (the dark panel with a primary bar, the original look), band (the primary
// panel), pill, and outline (the dark panel ringed in primary, with an
// underline that draws across instead of the bar). params.variant wins, then
// the style's variants["lower-third"]; an explicit params.tone wins over the
// variant's tone.
export const LOWER_THIRD_VARIANTS = Object.freeze(['bar', 'band', 'pill', 'outline']);
const VARIANT_TONE = Object.freeze({bar: 'dark', band: 'primary', pill: 'pill', outline: 'dark'});

function resolveLowerThird(params, ctx) {
  const b = createFootageBase('lower-third', params, ctx, {allowed: ['name', 'title', 'at', 'align', 'tone', 'variant'], required: ['name'], minDuration: CATALOG_C_TIMING['lower-third'].minDuration});
  const {check, u, safe, colors, theme, end, duration} = b;
  const p = b.params;
  const name = check.str(p.name, 'params.name', 32);
  const title = p.title === undefined ? null : check.str(p.title, 'params.title', 48);
  const align = p.align === undefined ? 'left' : check.oneOf(p.align, 'params.align', ['left', 'center']);
  const styled = ctx.variants && typeof ctx.variants === 'object' ? ctx.variants['lower-third'] : undefined;
  const variant = check.oneOf(p.variant ?? styled ?? LOWER_THIRD_VARIANTS[0], p.variant !== undefined ? 'params.variant' : 'style variants.lower-third', LOWER_THIRD_VARIANTS);
  const tone = p.tone === undefined ? VARIANT_TONE[variant] : check.oneOf(p.tone, 'params.tone', LOWER_THIRD_TONES);
  const outline = variant === 'outline' && tone !== 'pill';
  if (tone === 'pill') return resolveLowerThirdPill(b, name, title, align);
  const panel = tone === 'dark' ? colors.bg : colors.primary;
  const nameInk = tone === 'dark' ? colors.paper : colors.ink;
  const titleInk = tone === 'dark' ? theme.muted : mixColor(colors.ink, colors.primary, 0.8);
  const bar = tone === 'dark' ? colors.primary : colors.ink;
  b.requireContrast('name/panel', nameInk, panel, `params.name on the ${tone} panel`);
  if (title) b.requireContrast('title/panel', titleInk, panel, `params.title on the ${tone} panel`);
  const barW = outline ? 0 : u(12), padL = outline ? u(36) : u(30), padR = u(40), padY = u(24);
  const maxText = safe.width - barW - padL - padR;
  const nameFit = fitText(check, 'params.name', name, {family: 'body', width: maxText, preferred: u(62), min: b.min.key, maxLines: 1});
  const titleFit = title ? fitText(check, 'params.title', title, {family: 'body', width: maxText, preferred: u(44), min: b.min.key, maxLines: 1}) : null;
  const textW = Math.max(textWidth(name, nameFit.size, 'body'), title ? textWidth(title, titleFit.size, 'body') : 0);
  const width = r2(Math.min(safe.width, Math.max(u(420), textW + barW + padL + padR)));
  const gapLines = u(6);
  const height = r2(padY * 2 + nameFit.size * 1.15 + (titleFit ? gapLines + titleFit.size * 1.2 : 0));
  const x = r2(align === 'left' ? safe.x : safe.x + (safe.width - width) / 2);
  const y = r2(safe.y + safe.height - height);
  const t0 = b.timeOf('name', p.at, 'params.at', 0, {min: 0, max: duration - CATALOG_C_TIMING['lower-third'].leadOut});
  const exitStart = rt(end - 0.32);
  b.events.push({id: `${b.id}-name`, name: 'name', time: t0, endTime: rt(t0 + 0.55), role: 'title', cue: 'whoosh'});
  if (title) b.events.push({id: `${b.id}-title`, name: 'title', time: rt(t0 + 0.3), endTime: rt(t0 + 0.65), role: 'subtitle'});
  const content = {name, title, align, tone, outline, ring: outline ? colors.primary : null, line: u(6), panel, nameInk, titleInk, bar: outline ? colors.primary : bar, barW, padL, padR, padY, gapLines, nameSize: nameFit.size, titleSize: titleFit?.size ?? null,
    box: {x, y, width, height}, slide: u(60), radius: u(10), times: {bar: t0, panel: rt(t0 + 0.08), name: rt(t0 + 0.18), title: rt(t0 + 0.3)}};
  return b.finish(content, {rect: {x, y, width, height}, role: 'text', minTextPx: Math.min(nameFit.size, titleFit?.size ?? Infinity),
    motion: {enterEnd: rt(t0 + 0.65), exitStart, exitTo: {opacity: 0, x: -u(40)}}});
}

function resolveLowerThirdPill(b, name, title, align) {
  const {check, u, safe, colors, end, duration} = b;
  const p = b.params;
  const caps = name.toUpperCase();
  const nameInk = [colors.ink, colors.paper, colors.bg].reduce((best, ink) => (contrastRatio(ink, colors.primary) > contrastRatio(best, colors.primary) ? ink : best), colors.ink);
  b.requireContrast('name/pill', nameInk, colors.primary, 'params.name on the primary pill');
  const padX = u(34), padY = u(14);
  const nameFit = fitText(check, 'params.name', caps, {family: 'body', width: safe.width - 2 * padX, preferred: u(52), min: b.min.key, maxLines: 1});
  const titleFit = title ? fitText(check, 'params.title', title, {family: 'body', width: safe.width, preferred: u(44), min: b.min.key, maxLines: 1}) : null;
  const pillW = r2(textWidth(caps, nameFit.size, 'body', 0.04) + 2 * padX), pillH = r2(nameFit.size * 1.2 + 2 * padY);
  const titleW = title ? r2(textWidth(title, titleFit.size, 'body') + u(8)) : 0;
  const width = r2(Math.min(safe.width, Math.max(pillW, titleW))), gapLines = u(14);
  const height = r2(pillH + (titleFit ? gapLines + titleFit.size * 1.25 : 0));
  const x = r2(align === 'left' ? safe.x : safe.x + (safe.width - width) / 2);
  const y = r2(safe.y + safe.height - height);
  const t0 = b.timeOf('name', p.at, 'params.at', 0, {min: 0, max: duration - CATALOG_C_TIMING['lower-third'].leadOut});
  b.events.push({id: `${b.id}-name`, name: 'name', time: t0, endTime: rt(t0 + 0.55), role: 'title', cue: 'whoosh'});
  if (title) b.events.push({id: `${b.id}-title`, name: 'title', time: rt(t0 + 0.3), endTime: rt(t0 + 0.65), role: 'subtitle'});
  const pillX = r2(align === 'left' ? x : x + (width - pillW) / 2);
  const content = {name: caps, title, align, tone: 'pill', nameInk, titleInk: colors.paper, fill: colors.primary, nameSize: nameFit.size, titleSize: titleFit?.size ?? null, padX, padY,
    box: {x, y, width, height}, pill: {x: pillX, y, width: pillW, height: pillH}, titleBox: title ? {x: r2(align === 'left' ? x : x + (width - titleW) / 2), y: r2(y + pillH + gapLines), width: titleW} : null,
    slide: u(60), times: {panel: t0, name: rt(t0 + 0.12), title: rt(t0 + 0.3)}, shadow: colors.bg};
  return b.finish(content, {rect: {x, y, width, height}, role: 'text', minTextPx: Math.min(nameFit.size, titleFit?.size ?? Infinity),
    motion: {enterEnd: rt(t0 + 0.65), exitStart: rt(end - 0.32), exitTo: {opacity: 0, x: -u(40)}}});
}

function lowerThirdPillView(model) {
  const {id, fonts, unit: u} = model;
  const c = model.content, P = c.pill;
  const kids = [el('div', `${id}-panel`, abs(P.x, P.y, P.width, P.height, {boxSizing: 'border-box', borderRadius: 999, background: c.fill, opacity: 0, transform: transformString({x: -c.slide}),
    boxShadow: `0 0 ${r2(28 * u)}px ${c.fill}99, 0 0 ${r2(6 * u)}px ${c.fill}`}), [
    el('div', `${id}-name`, abs(c.padX, c.padY, r2(P.width - 2 * c.padX), undefined, {margin: 0, whiteSpace: 'nowrap', fontFamily: fonts.body, fontWeight: 800, fontSize: c.nameSize, lineHeight: '1.2', letterSpacing: '0.04em', color: c.nameInk, opacity: 0, transform: transformString({y: 16 * u})}), [c.name])
  ])];
  if (c.title) kids.push(el('div', `${id}-title`, abs(c.titleBox.x, c.titleBox.y, c.titleBox.width, undefined, {margin: 0, whiteSpace: 'nowrap', fontFamily: fonts.body, fontWeight: 600, fontSize: c.titleSize, lineHeight: '1.25', color: c.titleInk,
    textShadow: `0 ${r2(2 * u)}px ${r2(12 * u)}px ${c.shadow}`, opacity: 0, transform: transformString({y: 16 * u})}), [c.title]));
  return kids;
}

function lowerThirdView(model) {
  if (model.content.tone === 'pill') return lowerThirdPillView(model);
  const {id, fonts} = model;
  const c = model.content, B = c.box;
  const kids = [
    el('div', `${id}-panel`, abs(B.x, B.y, B.width, B.height, {boxSizing: 'border-box', borderRadius: c.radius, background: c.panel, ...(c.outline ? {border: `${r2(3 * model.unit)}px solid ${c.ring}`} : {}), boxShadow: `0 ${12 * model.unit}px ${32 * model.unit}px #00000066`, opacity: 0, transform: transformString({x: -c.slide})}), [
      el('div', `${id}-name`, abs(c.barW + c.padL, c.padY, B.width - c.barW - c.padL - c.padR, undefined, {margin: 0, whiteSpace: 'nowrap', fontFamily: fonts.body, fontWeight: 700, fontSize: c.nameSize, lineHeight: '1.15', color: c.nameInk, opacity: 0, transform: transformString({y: 16 * model.unit})}), [c.name]),
      ...(c.title ? [el('div', `${id}-title`, abs(c.barW + c.padL, c.padY + c.nameSize * 1.15 + c.gapLines, B.width - c.barW - c.padL - c.padR, undefined, {margin: 0, whiteSpace: 'nowrap', fontFamily: fonts.body, fontWeight: 500, fontSize: c.titleSize, lineHeight: '1.2', color: c.titleInk, opacity: 0, transform: transformString({y: 16 * model.unit})}), [c.title])] : [])
    ]),
    c.outline
      ? el('div', `${id}-bar`, abs(B.x + c.padL, B.y + B.height + c.line, B.width - c.padL - c.padR, c.line, {background: c.bar, borderRadius: c.line, transform: transformString({scaleX: 0}), transformOrigin: '0% 50%'}))
      : el('div', `${id}-bar`, abs(B.x, B.y, c.barW, B.height, {background: c.bar, borderRadius: `${c.radius}px 0 0 ${c.radius}px`, transform: transformString({scaleY: 0}), transformOrigin: '50% 100%'}))
  ];
  return kids;
}

function lowerThirdTimeline(model, ops) {
  const {id, start} = model;
  const c = model.content, T = c.times, lift = 16 * model.unit;
  if (c.outline) {
    set(ops, `${id}-bar`, start, {scaleX: 0, scaleY: 1});
    tw(ops, `${id}-bar`, T.title ?? T.name, 0.4, 'power3.inOut', {scaleX: 0}, {scaleX: 1});
  } else if (c.tone !== 'pill') {
    set(ops, `${id}-bar`, start, {scaleX: 1, scaleY: 0});
    tw(ops, `${id}-bar`, T.bar, 0.3, 'power3.out', {scaleY: 0}, {scaleY: 1});
  }
  set(ops, `${id}-panel`, start, {opacity: 0, x: -c.slide});
  tw(ops, `${id}-panel`, T.panel, 0.45, 'power3.out', {opacity: 0, x: -c.slide}, {opacity: 1, x: 0});
  for (const part of c.title ? ['name', 'title'] : ['name']) {
    set(ops, `${id}-${part}`, start, {opacity: 0, y: lift});
    tw(ops, `${id}-${part}`, T[part], 0.35, 'power2.out', {opacity: 0, y: lift}, {opacity: 1, y: 0});
  }
}

// ---------------------------------------------------------------------------
// emphasis-caption: a big word-pop over the footage (hides the captions)

const POSITIONS = ['center', 'upper', 'lower'];

function resolveEmphasis(params, ctx) {
  const b = createFootageBase('emphasis-caption', params, ctx, {allowed: ['text', 'at', 'stagger', 'color', 'position', 'label'], required: ['text'], hidesCaptions: true, minDuration: 0.8});
  const {check, u, safe, colors, canvas, end, duration, portrait} = b;
  const p = b.params;
  const text = check.str(p.text, 'params.text', 24);
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length > 3) check.fail('params.text', `must be 1–3 words; got ${words.length}`);
  if (p.label !== undefined) return resolveEmphasisLabel(b, text);
  const stroke = colors.bg;
  const color = b.resolveColor(p.color, 'params.color', 'primary', stroke, 'brand.colors.bg (outline)');
  const position = p.position === undefined ? 'center' : check.oneOf(p.position, 'params.position', POSITIONS);
  const stagger = p.stagger === undefined ? grammarStagger(ctx.grammar, 0.09, {max: 0.3}) : check.num(p.stagger, 'params.stagger', 0, 0.3);
  // The word block spans 88% of the safe width (the RFC hero fill is 70–90%).
  const blockW = r2(safe.width * 0.88);
  const fit = fitText(check, 'params.text', text, {family: 'display', width: blockW - u(24), preferred: u(portrait ? 180 : 150), min: Math.max(b.min.key, u(96)), maxLines: 2});
  const height = r2(fit.lines * fit.size * 1.04 + u(24));
  const ref = canvas.height / (portrait ? 1920 : 1080);
  const centreY = position === 'upper' ? (portrait ? 520 : 300) * ref : position === 'lower' ? (portrait ? 1250 : 800) * ref : (portrait ? 860 : 540) * ref;
  const y = r2(Math.min(Math.max(centreY - height / 2, safe.y), safe.y + safe.height - height));
  const rect = {x: r2(safe.x + (safe.width - blockW) / 2), y, width: blockW, height};
  const t0 = b.timeOf('pop', p.at, 'params.at', 0.05, {min: 0, max: Math.max(0, duration - CATALOG_C_TIMING['emphasis-caption'].leadOut - stagger * (words.length - 1))});
  const exitStart = rt(Math.max(t0 + stagger * (words.length - 1) + 0.4, end - 0.25));
  const items = words.map((word, i) => ({index: i, text: word, time: rt(t0 + i * stagger)}));
  b.events.push({id: `${b.id}-pop`, name: 'pop', time: t0, endTime: rt(t0 + 0.38), role: 'emphasis', cue: 'impact'});
  for (const item of items.slice(1)) b.events.push({id: `${b.id}-word-${item.index}`, name: `word-${item.index}`, time: item.time, endTime: rt(item.time + 0.38), role: 'beat'});
  const content = {text, words: items, color, stroke, strokeWidth: u(10), size: fit.size, lines: fit.lines, position, stagger, rise: u(30), shadow: `0 ${u(10)}px ${u(28)}px #000000a6`};
  return b.finish(content, {rect, role: 'hero', minTextPx: fit.size,
    motion: {enterEnd: rt(items.at(-1).time + 0.38), exitStart, exitTo: {opacity: 0, scale: 1.08}, origin: {x: r2(rect.x + rect.width / 2), y: r2(rect.y + rect.height / 2)}}});
}

// label: true: the words on a plain white label where the captions sit, there from the scene's first frame to its last, with no motion.
function resolveEmphasisLabel(b, text) {
  const {check, u, band, start, end} = b;
  for (const key of ['at', 'stagger', 'color', 'position']) if (b.params[key] !== undefined) check.fail(`params.${key}`, 'is not used with label');
  if (b.params.label !== true) check.fail('params.label', 'must be true');
  // Inside the caption band, clear of the platform's side margin.
  const width = r2(band.width - u(40));
  const fit = fitText(check, 'params.text', text, {family: 'body', width: width - u(48), preferred: u(62), min: b.min.key, maxLines: 1});
  const height = r2(fit.size * 1.2 + u(24));
  const rect = {x: r2(band.x + u(20)), y: r2(band.y + (band.height - height) / 2), width, height};
  return b.finish({text, label: true, size: fit.size, padding: `${u(12)}px ${u(24)}px`, radius: u(14)}, {rect, minTextPx: fit.size, motion: {enterEnd: start, exitStart: end}});
}

function emphasisView(model) {
  const {id, fonts} = model;
  const c = model.content, R = model.rect;
  if (c.label) {
    return [el('div', `${id}-words`, abs(R.x, R.y, R.width, R.height, {display: 'flex', justifyContent: 'center', alignItems: 'center'}),
      [el('span', `${id}-label`, {padding: c.padding, borderRadius: c.radius, backgroundColor: '#ffffff', color: '#101010', fontFamily: fonts.body, fontWeight: 600, fontSize: c.size, lineHeight: '1.2', whiteSpace: 'nowrap'}, [c.text])])];
  }
  const words = c.words.map(word => el('span', `${id}-w-${word.index}`, {display: 'inline-block', margin: `0 ${0.12 * c.size}px`, opacity: 0, transform: transformString({y: c.rise, scaleX: 0.3, scaleY: 0.3}), transformOrigin: '50% 70%'}, [word.text]));
  return [el('div', `${id}-words`, abs(R.x, R.y, R.width, R.height, {display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignContent: 'center', textAlign: 'center',
    fontFamily: fonts.display, fontWeight: 400, fontSize: c.size, lineHeight: '1.04', color: c.color, WebkitTextStroke: `${c.strokeWidth}px ${c.stroke}`, paintOrder: 'stroke fill', textShadow: c.shadow}), words)];
}

function emphasisTimeline(model, ops) {
  const {id, start} = model;
  const c = model.content;
  if (c.label) return;
  for (const word of c.words) {
    const target = `${id}-w-${word.index}`;
    set(ops, target, start, {opacity: 0, x: 0, y: c.rise, scaleX: 0.3, scaleY: 0.3});
    tw(ops, target, word.time, 0.12, 'none', {opacity: 0}, {opacity: 1});
    tw(ops, target, word.time, 0.38, 'power3.out', {y: c.rise, scaleX: 0.3, scaleY: 0.3}, {y: 0, scaleX: 1, scaleY: 1});
  }
}

// ---------------------------------------------------------------------------
// masthead: one huge word behind the presenter, like a magazine cover
// (layer "behind": the head covers the lower part of the letters)

// Where a head sits when the matte has no summary yet (canvas fractions).
const DEFAULT_HEAD = {portrait: {x: 0.4, y: 0.26, w: 0.2, h: 0.12}, landscape: {x: 0.44, y: 0.18, w: 0.12, h: 0.24}};
// The letters' baseline sits up to this far down the head, so the head covers
// their lower part; Anton-like display faces have caps about 0.72 em tall.
// By default the baseline rises until the head box covers at most
// MASTHEAD_COVER of the cap height, which leaves layout-check's behind-text
// rule (60% of each glyph visible) a margin for the head's motion.
const MASTHEAD_BASELINE = 0.35;
const MASTHEAD_COVER = 0.3;
const MASTHEAD_VISIBLE = 0.6;
const CAP = 0.72;
// The ink sits this far above the bottom of the 0.9 line box.
const MASTHEAD_DESCENT = 0.05;
const MASTHEAD_SPACING = 0.01;

export function headRect(ctx, canvas, portrait) {
  if (ctx.subject?.head) return {...ctx.subject.head, measured: true};
  const d = DEFAULT_HEAD[portrait ? 'portrait' : 'landscape'];
  return {x: d.x * canvas.width, y: d.y * canvas.height, width: d.w * canvas.width, height: d.h * canvas.height, measured: false};
}

function resolveMasthead(params, ctx) {
  const b = createFootageBase('masthead', params, ctx, {allowed: ['word', 'kicker', 'color', 'at', 'stagger', 'baseline'], required: ['word'], minDuration: CATALOG_C_TIMING.masthead.minDuration});
  const {check, u, safe, colors, canvas, portrait, end, duration} = b;
  const p = b.params;
  const word = check.str(p.word, 'params.word', 12).toUpperCase();
  if (/\s/.test(word)) check.fail('params.word', 'must be one word');
  const kicker = p.kicker === undefined ? null : check.str(p.kicker, 'params.kicker', 32).toUpperCase();
  const color = b.resolveColor(p.color, 'params.color', 'paper', colors.bg, 'brand.colors.bg (shadow)');
  const stagger = p.stagger === undefined ? grammarStagger(ctx.grammar, 0.05, {max: 0.12}) : check.num(p.stagger, 'params.stagger', 0, 0.12);
  const head = headRect(ctx, canvas, portrait);
  // Size: the word spans up to 90% of the safe width, then shrinks if the
  // headroom cannot hold it with the baseline on the head.
  const blockW = r2(safe.width * 0.9);
  const fit = fitText(check, 'params.word', word, {family: 'display', width: blockW, preferred: u(portrait ? 420 : 300), min: u(150), maxLines: 1});
  const kickerSize = r2(Math.max(b.min.meta, u(30)));
  const kickerH = kicker ? r2(kickerSize * 1.3 + u(12)) : 0;
  // The baseline's depth into the head: params.baseline (a share of the head
  // height), else as deep as MASTHEAD_BASELINE while the head covers at most
  // MASTHEAD_COVER of the cap height. A shallower baseline also shrinks the
  // letters into the headroom, so this settles in a few steps, and it never
  // rises past the depth where the letters reach their minimum size (with
  // too little headroom layout-check's behind-text rule reports the rest).
  const sizeAt = (depth) => Math.min(fit.size, (head.y + depth - safe.y - kickerH) / 0.9);
  let depth = p.baseline === undefined ? head.height * MASTHEAD_BASELINE : check.num(p.baseline, 'params.baseline', 0, MASTHEAD_BASELINE) * head.height;
  if (p.baseline === undefined) {
    const floor = safe.y + kickerH + u(150) * 0.9 - head.y;
    for (let i = 0; i < 32; i += 1) {
      const limit = Math.max(0, floor, sizeAt(depth) * CAP * MASTHEAD_COVER);
      if (depth <= limit + 1e-6) break;
      depth = limit;
    }
  }
  const baseline = head.y + depth;
  const room = baseline - safe.y - kickerH;
  const size = r2(Math.min(fit.size, room / 0.9));
  if (size < u(150) - 1e-6) check.fail('params.word', `needs headroom: with the presenter's head at ${Math.round(head.y)} px there is room for ${Math.max(0, Math.round(room))} px of letters above it, and a masthead needs ${Math.round(u(150) * 0.9)} px. Use it on a medium or wide shot, or pick another module`);
  const lineH = r2(size * 0.9);
  const top = r2(Math.max(safe.y + kickerH, baseline - lineH));
  const rect = {x: r2(safe.x + (safe.width - blockW) / 2), y: r2(top - kickerH), width: blockW, height: r2(lineH + kickerH)};
  // How much of the letters' cap height the head covers in its column.
  const capTop = top + lineH - size * CAP - size * MASTHEAD_DESCENT;
  const covered = r2(Math.max(0, Math.min(1, (top + lineH - Math.max(capTop, head.y)) / (size * CAP))));
  const t0 = b.timeOf('title', p.at, 'params.at', 0.05, {min: 0, max: Math.max(0, duration - CATALOG_C_TIMING.masthead.leadOut - stagger * (word.length - 1))});
  const letters = [...word].map((char, i) => ({index: i, char, time: rt(t0 + i * stagger)}));
  const settle = rt(letters.at(-1).time + 0.5);
  b.events.push({id: `${b.id}-title`, name: 'title', time: t0, endTime: settle, role: 'title', cue: 'whoosh'});
  b.model.layer = 'behind';
  const exitStart = rt(Math.max(settle, end - 0.35));
  const content = {word, kicker, color, size, lineH, kickerSize, kickerH, letters, stagger, rise: r2(size * 0.32), covered, baseline: r2(depth / head.height), placement: head.measured ? 'measured' : 'default',
    head: {x: r2(head.x), y: r2(head.y), width: r2(head.width), height: r2(head.height)}, shadow: `0 ${u(8)}px ${u(30)}px #00000080`};
  const model = b.finish(content, {rect, role: 'hero', minTextPx: size,
    motion: {enterEnd: settle, exitStart, exitTo: {opacity: 0, y: -u(30)}, origin: {x: r2(rect.x + rect.width / 2), y: r2(rect.y + rect.height / 2)}}});
  // A measured head that hides most of the word (more than half its letters
  // under MASTHEAD_VISIBLE clear) fails here, so a re-resolve against the
  // real framing refuses it early; layout-check's behind-text rule checks
  // every letter at every frame it samples.
  if (head.measured) {
    const subject = {head, body: ctx.subject?.body ?? null};
    const visible = mastheadGlyphs(model).map(glyph => 1 - subjectCoverShare(glyph, subject));
    const hidden = visible.filter(share => share < MASTHEAD_VISIBLE - 1e-6).length;
    if (hidden * 2 > visible.length) check.fail('params.word', `is mostly hidden behind the presenter's head: ${hidden} of ${visible.length} letters keep under ${Math.round(MASTHEAD_VISIBLE * 100)}% visible (the least ${Math.round(Math.min(...visible) * 100)}%). Raise or shrink it: set params.baseline lower (now ${content.baseline}), ${kicker ? 'drop the kicker, ' : ''}use a longer word that reaches past the head, or use it on a shot with more headroom`);
  }
  return model;
}

function mastheadView(model) {
  const {id, fonts} = model;
  const c = model.content, R = model.rect;
  const kids = [];
  if (c.kicker) kids.push(el('div', `${id}-kicker`, abs(R.x, R.y, R.width, c.kickerH, {textAlign: 'center', whiteSpace: 'nowrap', fontFamily: fonts.meta, fontSize: c.kickerSize, lineHeight: '1.3', letterSpacing: '0.24em', fontWeight: 600, color: c.color, textShadow: c.shadow, opacity: 0}), [c.kicker]));
  const letters = c.letters.map(letter => el('span', `${id}-l-${letter.index}`, {display: 'inline-block', opacity: 0, transform: transformString({y: c.rise})}, [letter.char]));
  kids.push(el('div', `${id}-word`, abs(R.x, R.y + c.kickerH, R.width, c.lineH, {display: 'flex', justifyContent: 'center', alignItems: 'flex-end', whiteSpace: 'nowrap',
    fontFamily: fonts.display, fontWeight: 400, fontSize: c.size, lineHeight: '0.9', letterSpacing: `${MASTHEAD_SPACING}em`, color: c.color, textShadow: c.shadow}), letters));
  return kids;
}

/**
 * The masthead's key glyphs on the canvas, settled (letters risen), from the
 * advance model: [{index, char, x, y, width, height}]. Layout-check measures
 * how much of each one the presenter covers.
 */
export function mastheadGlyphs(model) {
  const c = model.content, R = model.rect;
  const width = textWidth(c.word, c.size, 'display', MASTHEAD_SPACING);
  return glyphBoxes(c.word, {x: R.x + (R.width - width) / 2, baseline: R.y + c.kickerH + c.lineH - c.size * MASTHEAD_DESCENT, size: c.size, family: 'display', letterSpacingEm: MASTHEAD_SPACING, capHeight: CAP});
}

function mastheadTimeline(model, ops) {
  const {id, start} = model;
  const c = model.content;
  if (c.kicker) {
    set(ops, `${id}-kicker`, start, {opacity: 0});
    tw(ops, `${id}-kicker`, c.letters.at(-1).time, 0.4, 'power2.out', {opacity: 0}, {opacity: 1});
  }
  for (const letter of c.letters) {
    const target = `${id}-l-${letter.index}`;
    set(ops, target, start, {opacity: 0, y: c.rise});
    tw(ops, target, letter.time, 0.3, 'power1.out', {opacity: 0}, {opacity: 1});
    tw(ops, target, letter.time, 0.5, 'power3.out', {y: c.rise}, {y: 0});
  }
}

// ---------------------------------------------------------------------------
// dolly-zoom: the room pushes in or falls away while the presenter holds
// still. It scales the matte's room plate (the room without the presenter)
// behind the subject, so the presenter's own outline never shows around the
// cut-out, and holds the subject at identity with a subjectCamera.

function resolveDollyZoom(params, ctx) {
  const b = createFootageBase('dolly-zoom', params, ctx, {allowed: ['direction', 'scale', 'at', 'move', 'release'], minDuration: CATALOG_C_TIMING['dolly-zoom'].minDuration});
  const {check, canvas, fps, start, end, duration} = b;
  const p = b.params;
  const direction = p.direction === undefined ? 'push' : check.oneOf(p.direction, 'params.direction', ['push', 'pull']);
  const scale = p.scale === undefined ? 1.3 : check.num(p.scale, 'params.scale', 1.12, 1.6);
  const move = p.move === undefined ? Math.min(1.6, r2(duration * 0.6)) : check.num(p.move, 'params.move', 1, 2.5);
  const release = direction === 'pull' ? 0 : p.release === undefined ? 0.5 : check.num(p.release, 'params.release', 0.3, 1);
  if (direction === 'pull' && p.release !== undefined) check.fail('params.release', 'applies to a push only; a pull ends on the recording\'s own framing');
  const moveAt = b.timeOf('move', p.at, 'params.at', 0, {min: 0, max: duration - move - release - CATALOG_C_TIMING['dolly-zoom'].hold});
  if (ctx.subject?.framing === 'close-up') check.fail('params', 'needs room around the presenter (framing medium or wide); this stretch of the recording is a close-up. Use punch-in instead');
  const head = headRect(ctx, canvas, canvas.height > canvas.width);
  const origin = {x: r2(head.x + head.width / 2), y: r2(head.y + head.height / 2)};
  const plate = ctx.subject?.plate ?? null;
  const releaseAt = rt(end - release);
  const from = direction === 'push' ? 1 : scale, to = direction === 'push' ? scale : 1;
  // The subject holds still: identity on every frame of the scene.
  const samples = [];
  for (let f = Math.ceil(start * fps - 1e-6); f <= Math.floor(end * fps + 1e-6); f++) samples.push({t: rt(f / fps), scale: 1, x: 0, y: 0});
  b.model.layer = 'behind';
  b.model.subjectCamera = {samples};
  b.events.push({id: `${b.id}-move`, name: 'move', time: moveAt, endTime: rt(moveAt + move), role: 'emphasis', cue: 'riser'});
  if (release) b.events.push({id: `${b.id}-release`, name: 'release', time: releaseAt, endTime: end, role: 'release'});
  const content = {direction, scale, from, to, move, moveAt, release, releaseAt, origin, plate, ease: 'power2.inOut'};
  return b.finish(content, {rect: {x: 0, y: 0, width: canvas.width, height: canvas.height}, role: 'decor', minTextPx: null,
    motion: {enterEnd: rt(moveAt + move), exitStart: release ? releaseAt : end, exitTo: {opacity: 1}}});
}

function dollyZoomView(model) {
  const {id} = model;
  const c = model.content, W = model.canvas.width, H = model.canvas.height;
  if (!c.plate) return [];
  // Drawn exactly like the base (with base.crop, the recording's crop box).
  const {left, top, width, height, transformOrigin, ...fit} = baseMediaStyle(c.plate, model.canvas, c.plate.size ?? undefined);
  const img = el('img', `${id}-plate`, abs(left, top, width, height, fit), [], {src: c.plate.src, alt: ''});
  return [el('div', `${id}-room`, abs(0, 0, W, H, {overflow: 'hidden', transformOrigin: `${c.origin.x}px ${c.origin.y}px`, transform: transformString({scaleX: c.from, scaleY: c.from})}), [img])];
}

function dollyZoomTimeline(model, ops) {
  const {id, start} = model;
  const c = model.content;
  if (!c.plate) return;
  set(ops, `${id}-room`, start, {scaleX: c.from, scaleY: c.from});
  tw(ops, `${id}-room`, c.moveAt, c.move, c.ease, {scaleX: c.from, scaleY: c.from}, {scaleX: c.to, scaleY: c.to});
  if (c.release) tw(ops, `${id}-room`, c.releaseAt, c.release, 'power2.inOut', {scaleX: c.to, scaleY: c.to}, {scaleX: 1, scaleY: 1});
}

// ---------------------------------------------------------------------------
// Frame furniture: bars and small type dressed over the footage. cinema-bars
// and corner-notes are decor (small tracked labels, placed inside the safe
// zone here, since layout-check does not check decor); edge-type and bar-word
// carry key text. Each takes its colours from the brand and its variant from
// params.variant, then the style's variants[<module>], then the first listed.

const pickVariant = (b, ctx, id, list) => b.check.oneOf(b.params.variant ?? ctx.variants?.[id] ?? list[0], b.params.variant !== undefined ? 'params.variant' : `style variants.${id}`, list);
// Small type straight on the footage: a tight dark edge and a soft halo in the brand bg.
const footageShadow = (u, bg) => `0 ${u(2)}px ${u(3)}px ${bg}e6, 0 0 ${u(16)}px ${bg}99`;
const bestInk = (colors, fill) => [colors.ink, colors.paper, colors.bg].reduce((best, ink) => (contrastRatio(ink, fill) > contrastRatio(best, fill) ? ink : best));
// One span per character, so type builds without the line reflowing.
const charSpans = (text, idOf, style) => [...text].map((char, i) => el('span', idOf(i), style, [char === ' ' ? ' ' : char]));

// cinema-bars: a cinematic crop. Bars slide in at the top and bottom; a small
// tracked title and a running timecode (or frame number) sit on one row.

export const CINEMA_BARS_VARIANTS = Object.freeze(['solid', 'rule', 'feather']);
const pad2 = n => String(n).padStart(2, '0');

/** The counter's text at timeline frame f: HH:MM:SS:FF, or "F 00000". */
export function counterText(kind, f, fps) {
  if (kind === 'frame') return `F ${String(f).padStart(5, '0')}`;
  const base = Math.round(fps), s = Math.floor(f / base);
  return `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}:${pad2(f % base)}`;
}

function resolveCinemaBars(params, ctx) {
  const T = CATALOG_C_TIMING['cinema-bars'];
  const b = createFootageBase('cinema-bars', params, ctx, {allowed: ['title', 'counter', 'size', 'slide', 'variant', 'at'], minDuration: T.minDuration});
  const {check, u, canvas, safe, colors, fps, start, end, duration} = b;
  const p = b.params;
  const title = p.title === undefined ? null : check.str(p.title, 'params.title', 32).toUpperCase();
  const counter = p.counter === undefined ? 'timecode' : check.oneOf(p.counter, 'params.counter', ['timecode', 'frame', 'none']);
  const size = p.size === undefined ? 0.12 : check.num(p.size, 'params.size', 0.06, 0.16);
  const slide = p.slide === undefined ? 'both' : check.oneOf(p.slide, 'params.slide', ['both', 'in', 'out', 'none']);
  const variant = pickVariant(b, ctx, 'cinema-bars', CINEMA_BARS_VARIANTS);
  b.requireContrast('labels/bars', colors.paper, colors.bg, 'the labels on the bars (brand.colors.paper on brand.colors.bg)');
  const barH = r2(canvas.height * size);
  const labelSize = r2(Math.max(b.min.meta, u(28))), lineH = r2(labelSize * 1.3);
  const dot = u(10), dotGap = u(14);
  const counterW = counter === 'none' ? 0 : r2(textWidth(counterText(counter, 0, fps), labelSize, 'meta', 0.08) + dot + dotGap);
  const titleFit = title ? fitText(check, 'params.title', title, {family: 'meta', width: safe.width - (counterW ? counterW + u(40) : 0), preferred: labelSize, min: b.min.meta, maxLines: 1, spacing: 0.2}) : null;
  // The label row sits in the top bar where the bar reaches far enough into
  // the safe zone to hold it (16:9); otherwise on the picture just under the
  // bar (9:16, where the platform's own interface covers the bar).
  const inBar = barH - safe.y >= lineH;
  const labelY = r2(inBar ? Math.max(safe.y, (barH - lineH) / 2) : Math.max(safe.y, barH + u(20)));
  const slideIn = slide === 'both' || slide === 'in';
  const t0 = b.timeOf('bars', p.at, 'params.at', 0, {min: 0, max: duration - T.leadOut});
  const outAt = rt(end - T.out);
  b.events.push({id: `${b.id}-bars`, name: 'bars', time: t0, endTime: rt(t0 + T.in), role: 'enter', ...(slideIn ? {cue: 'whoosh-soft'} : {})});
  const content = {title, counter, variant, slide, barH, drawH: variant === 'feather' ? r2(barH * 1.5) : barH, fill: colors.bg, ink: colors.paper, rule: colors.primary, ruleH: u(3),
    labelSize, titleSize: titleFit?.size ?? null, lineH, labelY, inBar, counterW, dot, dotGap, shadow: footageShadow(u, colors.bg),
    frames: {first: Math.ceil(start * fps - 1e-6), last: Math.ceil(end * fps - 1e-6) - 1}, times: {bars: t0, labels: rt(t0 + (slideIn ? 0.4 : 0)), out: outAt}};
  return b.finish(content, {rect: {x: 0, y: 0, width: canvas.width, height: r2(Math.max(barH, labelY + lineH))}, role: 'decor', minTextPx: null,
    motion: {enterEnd: rt(t0 + T.in), exitStart: outAt, exitTo: {opacity: 1}}});
}

function cinemaBarsView(model) {
  const {id, fonts} = model;
  const c = model.content, W = model.canvas.width, H = model.canvas.height, S = model.safe;
  const off = c.slide === 'both' || c.slide === 'in' ? c.drawH : 0;
  const bar = (part, top) => el('div', `${id}-${part}`, abs(0, top ? 0 : H - c.drawH, W, c.drawH, {
    background: c.variant === 'feather' ? `linear-gradient(to ${top ? 'bottom' : 'top'}, ${c.fill} 0%, ${c.fill} 50%, ${c.fill}00 100%)` : c.fill, transform: transformString({y: top ? -off : off})}),
  c.variant === 'rule' ? [el('div', `${id}-${part}-rule`, abs(0, top ? c.drawH - c.ruleH : 0, W, c.ruleH, {background: c.rule, transform: transformString({scaleX: 0}), transformOrigin: top ? '0% 50%' : '100% 50%'}))] : []);
  const label = {margin: 0, whiteSpace: 'nowrap', fontFamily: fonts.meta, fontWeight: 600, lineHeight: `${c.lineH}px`, color: c.ink, textShadow: c.shadow, opacity: 0};
  const kids = [bar('top', true), bar('bottom', false)];
  if (c.title) kids.push(el('div', `${id}-title`, abs(S.x, c.labelY, undefined, c.lineH, {...label, fontSize: c.titleSize, letterSpacing: '0.2em'}), [c.title]));
  if (c.counter !== 'none') kids.push(el('div', `${id}-counter`, abs(S.x + S.width - c.counterW, c.labelY, c.counterW, c.lineH, {...label, fontSize: c.labelSize, letterSpacing: '0.08em', display: 'flex', justifyContent: 'flex-end', alignItems: 'center', fontVariantNumeric: 'tabular-nums'}), [
    el('span', null, {display: 'block', width: c.dot, height: c.dot, borderRadius: '50%', background: c.rule, marginRight: c.dotGap}),
    el('span', `${id}-count`, {display: 'block', marginRight: '-0.08em'}, [counterText(c.counter, c.frames.first, model.fps)])
  ]));
  return kids;
}

function cinemaBarsTimeline(model, ops) {
  const {id, start, fps} = model;
  const c = model.content, T = c.times, K = CATALOG_C_TIMING['cinema-bars'];
  const slideIn = c.slide === 'both' || c.slide === 'in', slideOut = c.slide === 'both' || c.slide === 'out';
  for (const [part, sign] of [['top', -1], ['bottom', 1]]) {
    const away = sign * c.drawH;
    set(ops, `${id}-${part}`, start, {y: slideIn ? away : 0});
    if (slideIn) tw(ops, `${id}-${part}`, T.bars, K.in, 'power3.inOut', {y: away}, {y: 0});
    if (slideOut) tw(ops, `${id}-${part}`, T.out, K.out, 'power3.inOut', {y: 0}, {y: away});
    if (c.variant === 'rule') {
      set(ops, `${id}-${part}-rule`, start, {scaleX: 0, scaleY: 1});
      tw(ops, `${id}-${part}-rule`, T.labels, 0.6, 'power3.inOut', {scaleX: 0}, {scaleX: 1});
    }
  }
  for (const part of [c.title ? 'title' : null, c.counter !== 'none' ? 'counter' : null].filter(Boolean)) {
    set(ops, `${id}-${part}`, start, {opacity: 0});
    tw(ops, `${id}-${part}`, T.labels, 0.4, 'power2.out', {opacity: 0}, {opacity: 1});
    if (slideOut) tw(ops, `${id}-${part}`, T.out, 0.25, 'power2.in', {opacity: 1}, {opacity: 0});
  }
  // One set per frame, a pure function of the frame number, so seeking is safe.
  if (c.counter !== 'none') for (let f = c.frames.first; f <= c.frames.last; f++) set(ops, `${id}-count`, Math.max(0, sampleTime(f / fps)), {text: counterText(c.counter, f, fps)});
}

// frame: a border around the whole picture, in one of five looks a theme
// reaches for (docs/THEMES_RFC.md §4 gap 2). Everything sits in a band along
// the frame's edges, so the face in the middle and the caption band stay
// clear; only the letterbox carries text, in its top bar as cinema-bars does.

export const FRAME_VARIANTS = Object.freeze(['hairline', 'gutter', 'notched', 'brackets', 'letterbox']);

function resolveFrame(params, ctx) {
  const T = CATALOG_C_TIMING.frame;
  const b = createFootageBase('frame', params, ctx, {allowed: ['variant', 'color', 'inset', 'label', 'sub', 'at'], minDuration: T.minDuration});
  const {check, u, canvas, safe, colors, start, end, duration} = b;
  const p = b.params;
  const variant = pickVariant(b, ctx, 'frame', FRAME_VARIANTS);
  const W = canvas.width, H = canvas.height;
  const color = b.resolveColor(p.color, 'params.color', variant === 'notched' || variant === 'brackets' ? 'primary' : 'paper', colors.bg, 'brand.colors.bg');
  const inset = u(p.inset === undefined ? (variant === 'gutter' ? 28 : 36) : check.num(p.inset, 'params.inset', 12, 90));
  const line = u(variant === 'hairline' ? 2 : variant === 'gutter' ? 6 : 4);
  const t0 = b.timeOf('frame', p.at, 'params.at', 0, {min: 0, max: duration - T.leadOut});
  b.events.push({id: `${b.id}-frame`, name: 'frame', time: t0, endTime: rt(t0 + T.in), role: 'enter', cue: 'whoosh-soft'});
  const box = {x: inset, y: inset, width: r2(W - 2 * inset), height: r2(H - 2 * inset)};
  // The gutter is the lighter of bg and paper, its rule the darker of paper and ink, on a light page as on a dark one.
  const lum = hex => luminance(hex);
  const content = {variant, color, line, inset, box, ink: lum(colors.ink) <= lum(colors.paper) ? colors.ink : colors.paper, paper: lum(colors.paper) >= lum(colors.bg) ? colors.paper : colors.bg,
    // Letterbox bars: the darkest brand colour, so the light labels read on them.
    fill: [colors.bg, colors.paper, colors.ink].reduce((a, c) => (lum(c) < lum(a) ? c : a)), times: {in: t0}};
  if (variant === 'hairline') content.mark = u(26);
  if (variant === 'notched') content.notch = u(44);
  if (variant === 'brackets') content.arm = u(72);
  let rect = {x: 0, y: 0, width: W, height: H};
  if (variant === 'letterbox') {
    const label = p.label === undefined ? null : check.str(p.label, 'params.label', 32).toUpperCase();
    const sub = p.sub === undefined ? null : check.str(p.sub, 'params.sub', 32).toUpperCase();
    if (label || sub) b.requireContrast('labels/bars', colors.paper, colors.bg, 'the labels on the bars (brand.colors.paper on brand.colors.bg)');
    const barH = r2(H * 0.1), size = r2(Math.max(b.min.meta, u(26))), lineH = r2(size * 1.3);
    // In the top bar when it reaches far enough into the safe zone (16:9), else just under it.
    const inBar = barH - safe.y >= lineH;
    const labelY = r2(inBar ? Math.max(safe.y, (barH - lineH) / 2) : Math.max(safe.y, barH + u(18)));
    const half = r2(safe.width / 2 - u(20));
    const fit = (text, path) => (text ? fitText(check, path, text, {family: 'meta', width: half, preferred: size, min: b.min.meta, maxLines: 1, spacing: 0.2}).size : null);
    Object.assign(content, {label, sub, barH, lineH, labelY, labelSize: fit(label, 'params.label'), subSize: fit(sub, 'params.sub'), shadow: footageShadow(u, colors.bg)});
    rect = {x: 0, y: 0, width: W, height: r2(Math.max(barH, labelY + lineH))};
  }
  return b.finish(content, {rect, role: 'decor', minTextPx: null, motion: {enterEnd: rt(t0 + T.in), exitStart: rt(end - T.out), exitTo: {opacity: 0}}});
}

function frameView(model) {
  const {id, fonts} = model;
  const c = model.content, W = model.canvas.width, H = model.canvas.height, B = c.box, L = c.line;
  const bar = (part, x, y, w, h, extra = {}) => el('div', `${id}-${part}`, abs(x, y, w, h, {background: c.color, ...extra}));
  // The four sides of a box, each drawn on from one end.
  const sides = (prefix, r, w, gap = 0) => [
    bar(`${prefix}-top`, r.x + gap, r.y, r.width - 2 * gap, w, {transformOrigin: '0% 50%'}),
    bar(`${prefix}-right`, r.x + r.width - w, r.y + gap, w, r.height - 2 * gap, {transformOrigin: '50% 0%'}),
    bar(`${prefix}-bottom`, r.x + gap, r.y + r.height - w, r.width - 2 * gap, w, {transformOrigin: '100% 50%'}),
    bar(`${prefix}-left`, r.x, r.y + gap, w, r.height - 2 * gap, {transformOrigin: '50% 100%'})
  ];
  if (c.variant === 'hairline') {
    // Registration marks: a ringed crosshair centred on each side, out in the margin.
    const m = c.mark, o = r2(c.inset / 2);
    const marks = [[W / 2, o], [W - o, H / 2], [W / 2, H - o], [o, H / 2]].map(([x, y], i) => el('div', `${id}-mark-${i}`, abs(r2(x - m / 2), r2(y - m / 2), m, m, {opacity: 0}), [
      el('div', null, abs(r2(m * 0.2), r2(m * 0.2), r2(m * 0.6), r2(m * 0.6), {boxSizing: 'border-box', border: `${L}px solid ${c.color}`, borderRadius: '50%'})),
      el('div', null, abs(0, r2((m - L) / 2), m, L, {background: c.color})),
      el('div', null, abs(r2((m - L) / 2), 0, L, m, {background: c.color}))
    ]));
    return [...sides('side', B, L), ...marks];
  }
  if (c.variant === 'gutter') {
    // A comic panel: a paper gutter round the edge and an ink rule inside it.
    const g = c.inset;
    return [
      el('div', `${id}-gutter`, abs(0, 0, W, H, {boxSizing: 'border-box', border: `${g}px solid ${c.paper}`, opacity: 0})),
      ...sides('side', B, L).map(node => ({...node, style: {...node.style, background: c.ink}}))
    ];
  }
  if (c.variant === 'notched') {
    // Sides that stop short of the corners, and a diagonal across each cut corner.
    const n = c.notch;
    const corners = [[B.x, B.y, '135deg'], [B.x + B.width - n, B.y, '45deg'], [B.x + B.width - n, B.y + B.height - n, '135deg'], [B.x, B.y + B.height - n, '45deg']].map(([x, y, angle], i) => el('div', `${id}-notch-${i}`, abs(r2(x), r2(y), n, n, {
      opacity: 0, background: `linear-gradient(${angle}, transparent calc(50% - ${r2(L * 0.71)}px), ${c.color} calc(50% - ${r2(L * 0.71)}px), ${c.color} calc(50% + ${r2(L * 0.71)}px), transparent calc(50% + ${r2(L * 0.71)}px))`})));
    return [...sides('side', B, L, n), ...corners];
  }
  if (c.variant === 'brackets') {
    const a = c.arm;
    return [[B.x, B.y, 1, 1], [B.x + B.width, B.y, -1, 1], [B.x + B.width, B.y + B.height, -1, -1], [B.x, B.y + B.height, 1, -1]].flatMap(([x, y, sx, sy], i) => [
      bar(`bracket-${i}-h`, r2(sx > 0 ? x : x - a), r2(sy > 0 ? y : y - L), a, L, {transformOrigin: sx > 0 ? '0% 50%' : '100% 50%'}),
      bar(`bracket-${i}-v`, r2(sx > 0 ? x : x - L), r2(sy > 0 ? y : y - a), L, a, {transformOrigin: sy > 0 ? '50% 0%' : '50% 100%'})
    ]);
  }
  // letterbox
  const S = model.safe;
  const label = {margin: 0, whiteSpace: 'nowrap', fontFamily: fonts.meta, fontWeight: 600, lineHeight: `${c.lineH}px`, color: c.paper, textShadow: c.shadow, letterSpacing: '0.2em', opacity: 0};
  const kids = [el('div', `${id}-top`, abs(0, 0, W, c.barH, {background: c.fill})), el('div', `${id}-bottom`, abs(0, H - c.barH, W, c.barH, {background: c.fill}))];
  if (c.label) kids.push(el('div', `${id}-label`, abs(S.x, c.labelY, undefined, c.lineH, {...label, fontSize: c.labelSize}), [c.label]));
  if (c.sub) kids.push(el('div', `${id}-sub`, abs(S.x + S.width / 2, c.labelY, S.width / 2, c.lineH, {...label, fontSize: c.subSize, textAlign: 'right'}), [c.sub]));
  return kids;
}

function frameTimeline(model, ops) {
  const {id, start} = model;
  const c = model.content, t = c.times.in, K = CATALOG_C_TIMING.frame;
  const draw = (target, axis, at) => {
    const zero = axis === 'x' ? {scaleX: 0} : {scaleY: 0}, one = axis === 'x' ? {scaleX: 1} : {scaleY: 1};
    set(ops, target, start, zero);
    tw(ops, target, at, K.in, 'power3.inOut', zero, one);
  };
  const fade = (target, at, dur = 0.4) => { set(ops, target, start, {opacity: 0}); tw(ops, target, at, dur, 'power2.out', {opacity: 0}, {opacity: 1}); };
  if (c.variant === 'letterbox') {
    for (const [part, sign] of [['top', -1], ['bottom', 1]]) {
      set(ops, `${id}-${part}`, start, {y: sign * c.barH});
      tw(ops, `${id}-${part}`, t, K.in, 'power3.inOut', {y: sign * c.barH}, {y: 0});
    }
    for (const part of [c.label ? 'label' : null, c.sub ? 'sub' : null].filter(Boolean)) fade(`${id}-${part}`, rt(t + 0.4));
    return;
  }
  if (c.variant === 'brackets') {
    for (let i = 0; i < 4; i++) { draw(`${id}-bracket-${i}-h`, 'x', rt(t + i * 0.08)); draw(`${id}-bracket-${i}-v`, 'y', rt(t + i * 0.08)); }
    return;
  }
  for (const side of ['top', 'right', 'bottom', 'left']) draw(`${id}-side-${side}`, side === 'top' || side === 'bottom' ? 'x' : 'y', t);
  if (c.variant === 'hairline') for (let i = 0; i < 4; i++) fade(`${id}-mark-${i}`, rt(t + K.in * 0.6 + i * 0.06));
  if (c.variant === 'gutter') fade(`${id}-gutter`, t, 0.3);
  if (c.variant === 'notched') for (let i = 0; i < 4; i++) fade(`${id}-notch-${i}`, rt(t + K.in * 0.7), 0.2);
}

// corner-notes: small tracked labels type on in the corners of the safe area
// in turn, each with a short hairline.

export const CORNER_NOTES_VARIANTS = Object.freeze(['rule', 'bracket', 'tick']);
// Where 1–4 notes go; two sit on the diagonal.
const CORNERS = [['tl'], ['tl', 'br'], ['tl', 'tr', 'bl'], ['tl', 'tr', 'bl', 'br']];

function resolveCornerNotes(params, ctx) {
  const T = CATALOG_C_TIMING['corner-notes'];
  const b = createFootageBase('corner-notes', params, ctx, {allowed: ['notes', 'color', 'pace', 'variant', 'at'], required: ['notes'], minDuration: T.minDuration});
  const {check, u, safe, colors, end, duration} = b;
  const p = b.params;
  if (!Array.isArray(p.notes) || p.notes.length < 1 || p.notes.length > 4) check.fail('params.notes', 'must be 1–4 short labels');
  const texts = p.notes.map((note, i) => check.str(note, `params.notes[${i}]`, 24).toUpperCase());
  const color = b.resolveColor(p.color, 'params.color', 'paper', colors.bg, 'brand.colors.bg (shadow)');
  const mark = color === colors.primary ? colors.paper : colors.primary;
  const pace = p.pace === undefined ? 0.035 : check.num(p.pace, 'params.pace', 0.02, 0.08);
  const variant = pickVariant(b, ctx, 'corner-notes', CORNER_NOTES_VARIANTS);
  const size = r2(Math.max(b.min.meta, u(28))), lineH = r2(size * 1.3), spacing = 0.18;
  const line = u(3), arm = u(variant === 'bracket' ? 40 : 72), gap = u(variant === 'bracket' ? 20 : 14);
  const inset = variant === 'rule' ? 0 : variant === 'bracket' ? gap : line + gap;
  const maxW = r2(safe.width * 0.47 - inset);
  const x0 = safe.x, x1 = r2(safe.x + safe.width), y0 = safe.y, y1 = r2(safe.y + safe.height);
  let cursor = 0;
  const notes = texts.map((text, index) => {
    const corner = CORNERS[texts.length - 1][index], top = corner[0] === 't', left = corner[1] === 'l';
    const width = r2(textWidth(text, size, 'meta', spacing));
    if (width > maxW) check.fail(`params.notes[${index}]`, `is too long for its corner (${Math.round(width)} px in ${Math.round(maxW)} px); shorten it`);
    const across = {x: left ? x0 : r2(x1 - arm), y: top ? y0 : r2(y1 - line), width: arm, height: line, axis: 'x', origin: left ? '0% 50%' : '100% 50%'};
    const down = length => ({x: left ? x0 : r2(x1 - line), y: top ? y0 : r2(y1 - length), width: line, height: length, axis: 'y', origin: top ? '50% 0%' : '50% 100%'});
    const marks = variant === 'rule' ? [across] : variant === 'bracket' ? [across, down(arm)] : [down(lineH)];
    const lead = variant === 'rule' ? line + u(12) : variant === 'bracket' ? gap : 0;
    // The box is maxW wide and the text aligns to its outer edge; a right-aligned line loses its trailing tracking.
    const box = {x: r2(left ? x0 + inset : x1 - inset - maxW + spacing * size), y: r2(top ? y0 + lead : y1 - lead - lineH), width: maxW};
    const times = {mark: cursor, type: rt(cursor + 0.22)};
    cursor = rt(times.type + [...text].length * pace + 0.12);
    return {index, corner, left, top, text, width, marks, box, times};
  });
  const total = rt(cursor - 0.12);
  const t0 = b.timeOf('notes', p.at, 'params.at', 0.1, {min: 0, max: Math.max(0, duration - total - T.hold)});
  for (const note of notes) {
    note.times = {mark: rt(t0 + note.times.mark), type: rt(t0 + note.times.type)};
    b.events.push({id: `${b.id}-note-${note.index}`, name: note.index ? `note-${note.index}` : 'notes', time: note.times.mark, endTime: rt(note.times.type + [...note.text].length * pace), role: note.index ? 'beat' : 'enter', cue: 'keystroke-soft'});
  }
  const done = rt(t0 + total);
  const boxes = notes.flatMap(note => [...note.marks, {x: note.left ? note.box.x : x1 - inset - note.width, y: note.box.y, width: note.width, height: lineH}]);
  const bx = Math.min(...boxes.map(r => r.x)), by = Math.min(...boxes.map(r => r.y));
  const rect = {x: r2(bx), y: r2(by), width: r2(Math.max(...boxes.map(r => r.x + r.width)) - bx), height: r2(Math.max(...boxes.map(r => r.y + r.height)) - by)};
  const content = {notes, variant, color, mark, size, lineH, spacing, pace, shadow: footageShadow(u, colors.bg), markShadow: `0 0 ${u(8)}px ${colors.bg}80`};
  return b.finish(content, {rect, role: 'decor', minTextPx: null, motion: {enterEnd: done, exitStart: rt(Math.max(done, end - 0.3))}});
}

function cornerNotesView(model) {
  const {id, fonts} = model;
  const c = model.content;
  return c.notes.flatMap(n => [
    ...n.marks.map((m, k) => el('div', `${id}-n${n.index}-m${k}`, abs(m.x, m.y, m.width, m.height, {background: c.mark, boxShadow: c.markShadow, transform: transformString(m.axis === 'x' ? {scaleX: 0} : {scaleY: 0}), transformOrigin: m.origin}))),
    el('div', `${id}-n${n.index}`, abs(n.box.x, n.box.y, n.box.width, c.lineH, {margin: 0, whiteSpace: 'nowrap', textAlign: n.left ? 'left' : 'right', fontFamily: fonts.meta, fontWeight: 600, fontSize: c.size, lineHeight: `${c.lineH}px`, letterSpacing: `${c.spacing}em`, color: c.color, textShadow: c.shadow}),
      charSpans(n.text, j => `${id}-n${n.index}-c${j}`, {opacity: 0}))
  ]);
}

function cornerNotesTimeline(model, ops) {
  const {id, start} = model;
  const c = model.content;
  for (const n of c.notes) {
    n.marks.forEach((m, k) => {
      const hidden = m.axis === 'x' ? {scaleX: 0, scaleY: 1} : {scaleX: 1, scaleY: 0};
      set(ops, `${id}-n${n.index}-m${k}`, start, hidden);
      tw(ops, `${id}-n${n.index}-m${k}`, n.times.mark, 0.25, 'power3.out', hidden, {scaleX: 1, scaleY: 1});
    });
    [...n.text].forEach((_, j) => {
      set(ops, `${id}-n${n.index}-c${j}`, start, {opacity: 0});
      set(ops, `${id}-n${n.index}-c${j}`, rt(n.times.type + j * c.pace), {opacity: 1});
    });
  }
}

// edge-type: heavy capitals running up one edge of the safe area, building
// letter by letter, with a small tracked line beside them. The block is laid
// out left to right and turned a quarter turn, so it reads bottom to top and
// ends at the top of the safe area.

export const EDGE_TYPE_VARIANTS = Object.freeze(['solid', 'outline', 'block']);
const EDGE_SPACING = 0.02;

function resolveEdgeType(params, ctx) {
  const T = CATALOG_C_TIMING['edge-type'];
  const b = createFootageBase('edge-type', params, ctx, {allowed: ['text', 'sub', 'side', 'color', 'stagger', 'variant', 'at'], required: ['text'], minDuration: T.minDuration});
  const {check, u, safe, colors, portrait, end, duration} = b;
  const p = b.params;
  const text = check.str(p.text, 'params.text', 18).toUpperCase();
  const sub = p.sub === undefined ? null : check.str(p.sub, 'params.sub', 36).toUpperCase();
  const side = p.side === undefined ? 'left' : check.oneOf(p.side, 'params.side', ['left', 'right']);
  const variant = pickVariant(b, ctx, 'edge-type', EDGE_TYPE_VARIANTS);
  const block = variant === 'block';
  const color = b.resolveColor(p.color, 'params.color', block ? 'primary' : 'paper', colors.bg, block ? 'brand.colors.bg' : 'brand.colors.bg (shadow)');
  const ink = block ? bestInk(colors, color) : color;
  if (block) b.requireContrast('text/strip', ink, color, 'params.text on the strip');
  const stagger = p.stagger === undefined ? grammarStagger(ctx.grammar, 0.05, {max: 0.12}) : check.num(p.stagger, 'params.stagger', 0, 0.12);
  const run = safe.height, padAlong = block ? u(26) : 0, padAcross = block ? u(6) : 0;
  const fit = fitText(check, 'params.text', text, {family: 'display', width: run - 2 * padAlong, preferred: u(portrait ? 170 : 150), min: Math.max(b.min.key, u(72)), maxLines: 1, spacing: EDGE_SPACING});
  const big = r2(fit.size * 0.92 + 2 * padAcross), wordW = r2(textWidth(text, fit.size, 'display', EDGE_SPACING) + 2 * padAlong);
  const subSize = r2(Math.max(b.min.meta, u(26))), subT = sub ? r2(subSize * 1.3) : 0, gap = sub ? u(14) : 0;
  const subW = sub ? r2(textWidth(sub, subSize, 'meta', 0.22)) : 0;
  if (subW > run) check.fail('params.sub', `is too long for the edge (${Math.round(subW)} px in ${Math.round(run)} px); shorten it`);
  const thick = r2(big + gap + subT);
  const x = r2(side === 'left' ? safe.x : safe.x + safe.width - thick);
  const t0 = b.timeOf('title', p.at, 'params.at', 0.05, {min: 0, max: Math.max(0, duration - T.leadOut - stagger * ([...text].length - 1))});
  const lettersAt = rt(t0 + (block ? 0.2 : 0));
  const letters = [...text].map((char, i) => ({index: i, char, time: rt(lettersAt + i * stagger)}));
  const settle = rt(letters.at(-1).time + 0.5);
  b.events.push({id: `${b.id}-title`, name: 'title', time: t0, endTime: settle, role: 'title', cue: 'whoosh'});
  const rect = {x, y: safe.y, width: thick, height: r2(Math.min(run, Math.max(wordW, subW)))};
  // Across the block: the capitals hug the frame edge, the small line sits on the inner side.
  const content = {text, sub, side, variant, color, ink, size: fit.size, big, padAlong, run, thick, bigY: side === 'left' ? 0 : r2(subT + gap), subY: side === 'left' ? r2(big + gap) : 0, subSize, subT,
    subInk: colors.paper, backing: `${colors.bg}73`, letters, stagger, rise: r2(fit.size * 0.3), stroke: u(4), shadow: `0 ${u(6)}px ${u(24)}px #00000080`, subShadow: footageShadow(u, colors.bg), times: {title: t0, sub: letters.at(-1).time}};
  return b.finish(content, {rect, role: 'text', minTextPx: fit.size,
    motion: {enterEnd: settle, exitStart: rt(Math.max(settle, end - 0.35)), origin: {x: r2(rect.x + rect.width / 2), y: r2(rect.y + rect.height / 2)}}});
}

function edgeTypeView(model) {
  const {id, fonts} = model;
  const c = model.content, S = model.safe;
  const block = c.variant === 'block', outline = c.variant === 'outline';
  const letters = charSpans(c.text, i => `${id}-l-${i}`, {display: 'inline-block', opacity: 0, transform: transformString({x: -c.rise})});
  const kids = [el('div', null, abs(0, c.bigY, c.run, c.big, {display: 'flex', justifyContent: 'flex-end'}), [
    el('div', `${id}-word`, {boxSizing: 'border-box', height: c.big, padding: `0 ${c.padAlong}px`, display: 'flex', alignItems: 'center', whiteSpace: 'nowrap', fontFamily: fonts.display, fontWeight: 400, fontSize: c.size, lineHeight: '0.92', letterSpacing: `${EDGE_SPACING}em`,
      ...(block ? {background: c.color, color: c.ink, clipPath: clipInset({clipR: 100})} : outline ? {color: c.backing, WebkitTextStroke: `${c.stroke}px ${c.color}`, paintOrder: 'stroke fill'} : {color: c.ink, textShadow: c.shadow})}, letters)
  ])];
  if (c.sub) kids.push(el('div', `${id}-sub`, abs(0, c.subY, c.run, c.subT, {margin: 0, textAlign: 'right', whiteSpace: 'nowrap', fontFamily: fonts.meta, fontWeight: 600, fontSize: c.subSize, lineHeight: '1.3', letterSpacing: '0.22em', color: c.subInk, textShadow: c.subShadow, opacity: 0}), [c.sub]));
  // A quarter turn about the block's top left corner, placed at the bottom of the run.
  return [el('div', null, abs(model.rect.x, S.y + c.run, c.run, c.thick, {transformOrigin: '0 0', transform: 'rotate(-90deg)'}), kids)];
}

function edgeTypeTimeline(model, ops) {
  const {id, start} = model;
  const c = model.content;
  if (c.variant === 'block') {
    set(ops, `${id}-word`, start, {clipR: 100});
    tw(ops, `${id}-word`, c.times.title, 0.4, 'power3.inOut', {clipR: 100}, {clipR: 0});
  }
  for (const letter of c.letters) {
    const target = `${id}-l-${letter.index}`;
    set(ops, target, start, {opacity: 0, x: -c.rise});
    tw(ops, target, letter.time, 0.3, 'power1.out', {opacity: 0}, {opacity: 1});
    tw(ops, target, letter.time, 0.5, 'power3.out', {x: -c.rise}, {x: 0});
  }
  if (c.sub) {
    set(ops, `${id}-sub`, start, {opacity: 0});
    tw(ops, `${id}-sub`, c.times.sub, 0.4, 'power2.out', {opacity: 0}, {opacity: 1});
  }
}

// bar-word: a thin line stands up, opens into a bar the width of a word, the
// word builds inside it and a small tab label drops under it; then the bar
// closes back to the line and the line goes.

export const BAR_WORD_VARIANTS = Object.freeze(['slab', 'ink', 'rule']);
const BAR_SPACING = 0.02;

function resolveBarWord(params, ctx) {
  const T = CATALOG_C_TIMING['bar-word'];
  const b = createFootageBase('bar-word', params, ctx, {allowed: ['word', 'label', 'position', 'align', 'stagger', 'variant', 'at'], required: ['word'], minDuration: T.minDuration});
  const {check, u, safe, colors, end, duration} = b;
  const p = b.params;
  const word = check.str(p.word, 'params.word', 20).toUpperCase();
  const label = p.label === undefined ? null : check.str(p.label, 'params.label', 28).toUpperCase();
  const position = p.position === undefined ? 'lower' : check.oneOf(p.position, 'params.position', ['upper', 'lower']);
  const align = p.align === undefined ? 'left' : check.oneOf(p.align, 'params.align', ['left', 'center']);
  const variant = pickVariant(b, ctx, 'bar-word', BAR_WORD_VARIANTS);
  const stagger = p.stagger === undefined ? grammarStagger(ctx.grammar, 0.04, {max: 0.1}) : check.num(p.stagger, 'params.stagger', 0, 0.1);
  // slab: the primary bar; ink: the dark bar with a primary line and tab; rule: two hairlines straight on the footage.
  const fill = variant === 'slab' ? colors.primary : variant === 'ink' ? colors.bg : null;
  const ink = variant === 'slab' ? bestInk(colors, colors.primary) : colors.paper;
  b.requireContrast('word/bar', ink, fill ?? colors.bg, `params.word on the ${variant} bar`);
  const tabFill = variant === 'slab' ? colors.bg : variant === 'ink' ? colors.primary : null;
  const tabInk = variant === 'ink' ? bestInk(colors, colors.primary) : colors.paper;
  if (label) b.requireContrast('label/tab', tabInk, tabFill ?? colors.bg, 'params.label on its tab');
  const post = u(8), padX = u(28), padY = u(8);
  const fit = fitText(check, 'params.word', word, {family: 'display', width: safe.width - post - 2 * padX, preferred: u(104), min: Math.max(b.min.key, u(64)), maxLines: 1, spacing: BAR_SPACING});
  const barH = r2(fit.size * 1.1 + 2 * padY), barW = r2(Math.min(safe.width - post, textWidth(word, fit.size, 'display', BAR_SPACING) + 2 * padX));
  const tabSize = r2(Math.max(b.min.meta, u(26))), tabPad = tabFill ? u(14) : 0, tabH = label ? r2(tabSize * 1.3 + u(14)) : 0;
  const tabX = tabFill ? 0 : post + padX;
  const tabW = label ? r2(textWidth(label, tabSize, 'meta', 0.16) + 2 * tabPad) : 0;
  if (tabX + tabW > safe.width) check.fail('params.label', `is too long for its tab (${Math.round(tabW)} px in ${Math.round(safe.width - tabX)} px); shorten it`);
  const width = r2(Math.max(post + barW, tabX + tabW)), height = r2(barH + tabH);
  const x = r2(align === 'left' ? safe.x : safe.x + (safe.width - post - barW) / 2);
  const y = r2(position === 'upper' ? safe.y : safe.y + safe.height - height);
  const openAt = b.timeOf('open', p.at, 'params.at', 0.05, {min: 0, max: Math.max(0, duration - T.leadOut - stagger * ([...word].length - 1))});
  const letters = [...word].map((char, i) => ({index: i, char, time: rt(openAt + 0.3 + i * stagger)}));
  const settle = rt(letters.at(-1).time + 0.35);
  const closeAt = rt(Math.max(settle, end - T.close));
  b.events.push({id: `${b.id}-open`, name: 'open', time: openAt, endTime: settle, role: 'title', cue: 'whoosh'});
  b.events.push({id: `${b.id}-close`, name: 'close', time: closeAt, endTime: end, role: 'release', cue: 'whoosh-soft'});
  const content = {word, label, position, align, variant, fill, ink, line: colors.primary, rule: variant === 'rule' ? colors.paper : null, ruleH: u(4), tabFill, tabInk, post, padX, size: fit.size, barH, tabSize, tabH, tabPad, tabX,
    box: {x, y, width, height}, letters, stagger, rise: r2(fit.size * 0.4), shadow: `0 ${u(4)}px ${u(18)}px #00000099`, tabShadow: footageShadow(u, colors.bg), times: {open: openAt, bar: rt(openAt + 0.15), tab: rt(openAt + 0.55), close: closeAt, post: rt(Math.max(closeAt + 0.3, end - 0.2))}};
  return b.finish(content, {rect: {x, y, width, height}, role: 'text', minTextPx: fit.size, motion: {enterEnd: settle, exitStart: closeAt, exitTo: {opacity: 1}}});
}

function barWordView(model) {
  const {id, fonts} = model;
  const c = model.content, S = model.safe;
  const letters = charSpans(c.word, i => `${id}-l-${i}`, {display: 'inline-block', opacity: 0, transform: transformString({y: c.rise})});
  const group = [
    el('div', `${id}-post`, {width: c.post, height: c.barH, background: c.line, transform: transformString({scaleY: 0}), transformOrigin: '50% 100%'}),
    el('div', `${id}-bar`, {boxSizing: 'border-box', height: c.barH, padding: `0 ${c.padX}px`, display: 'flex', alignItems: 'center', whiteSpace: 'nowrap', overflow: 'hidden', fontFamily: fonts.display, fontWeight: 400, fontSize: c.size, lineHeight: '1.1', letterSpacing: `${BAR_SPACING}em`, color: c.ink, clipPath: clipInset({clipR: 100}),
      ...(c.fill ? {background: c.fill} : {borderTop: `${c.ruleH}px solid ${c.rule}`, borderBottom: `${c.ruleH}px solid ${c.rule}`, textShadow: c.shadow})}, letters)
  ];
  if (c.label) group.push(el('div', `${id}-tab`, abs(c.tabX, c.barH, undefined, c.tabH, {boxSizing: 'border-box', padding: `0 ${c.tabPad}px`, whiteSpace: 'nowrap', fontFamily: fonts.meta, fontWeight: 600, fontSize: c.tabSize, lineHeight: `${c.tabH}px`, letterSpacing: '0.16em', color: c.tabInk,
    ...(c.tabFill ? {background: c.tabFill} : {textShadow: c.tabShadow}), opacity: 0, transform: transformString({y: -c.tabH / 2})}), [c.label]));
  // The bar takes the word's real width, so the row places it (left, or centred).
  return [el('div', null, abs(S.x, c.box.y, S.width, c.barH, {display: 'flex', justifyContent: c.align === 'left' ? 'flex-start' : 'center'}), [el('div', null, {position: 'relative', display: 'flex'}, group)])];
}

function barWordTimeline(model, ops) {
  const {id, start, end} = model;
  const c = model.content, T = c.times;
  set(ops, `${id}-post`, start, {scaleX: 1, scaleY: 0});
  tw(ops, `${id}-post`, T.open, 0.2, 'power3.out', {scaleY: 0}, {scaleY: 1});
  tw(ops, `${id}-post`, T.post, rt(end - T.post), 'power2.in', {scaleY: 1}, {scaleY: 0});
  set(ops, `${id}-bar`, start, {clipR: 100});
  tw(ops, `${id}-bar`, T.bar, 0.45, 'power3.inOut', {clipR: 100}, {clipR: 0});
  tw(ops, `${id}-bar`, T.close, 0.3, 'power3.in', {clipR: 0}, {clipR: 100});
  for (const letter of c.letters) {
    const target = `${id}-l-${letter.index}`;
    set(ops, target, start, {opacity: 0, y: c.rise});
    tw(ops, target, letter.time, 0.2, 'power1.out', {opacity: 0}, {opacity: 1});
    tw(ops, target, letter.time, 0.35, 'power3.out', {y: c.rise}, {y: 0});
  }
  if (c.label) {
    set(ops, `${id}-tab`, start, {opacity: 0, y: -c.tabH / 2});
    tw(ops, `${id}-tab`, T.tab, 0.3, 'power3.out', {opacity: 0, y: -c.tabH / 2}, {opacity: 1, y: 0});
    tw(ops, `${id}-tab`, T.close, 0.2, 'power2.in', {opacity: 1}, {opacity: 0});
  }
}

// ---------------------------------------------------------------------------
// Registry, root, camera

// Timing constants per module (seconds, scene-relative), the single source for
// the checks above and each MODULES entry's `timing` table.
export const CATALOG_C_TIMING = Object.freeze({
  'punch-in': Object.freeze({minDuration: 0.8, releaseHold: 0.25, stepGap: 0.3}),
  'zoom-through': Object.freeze({minDuration: 0.8}),
  'footage-callout': Object.freeze({minDuration: 1.5, leadOut: 1.1}),
  'lower-third': Object.freeze({minDuration: 2, leadOut: 1.2}),
  'emphasis-caption': Object.freeze({minDuration: 0.8, leadOut: 0.45}),
  masthead: Object.freeze({minDuration: 1.5, leadOut: 0.9}),
  'dolly-zoom': Object.freeze({minDuration: 1.8, hold: 0.2}),
  'cinema-bars': Object.freeze({minDuration: 2, leadOut: 1.4, in: 0.7, out: 0.6}),
  'corner-notes': Object.freeze({minDuration: 2, hold: 0.6}),
  'edge-type': Object.freeze({minDuration: 1.5, leadOut: 0.9}),
  'bar-word': Object.freeze({minDuration: 2, leadOut: 1.3, close: 0.55}),
  frame: Object.freeze({minDuration: 1.5, leadOut: 0.9, in: 0.6, out: 0.4})
});
const TIMING_C = {
  'punch-in': {minDuration: CATALOG_C_TIMING['punch-in'].minDuration, leadIn: 0, leadOut: null, gaps: [], rules: [`at (and every steps[i].at) ≤ scene − release − ${CATALOG_C_TIMING['punch-in'].releaseHold} s (release 0.3–2 s, default min(0.5, 0.3 × scene))`, `steps at least ${CATALOG_C_TIMING['punch-in'].stepGap} s apart`]},
  'zoom-through': {minDuration: CATALOG_C_TIMING['zoom-through'].minDuration, leadIn: null, leadOut: null, gaps: [], rules: ['the cut (at) needs rush before it and burst after it inside the scene (rush 0.15–0.6 s, default 0.3; burst 0.2–0.8 s, default 0.4)']},
  'footage-callout': {minDuration: CATALOG_C_TIMING['footage-callout'].minDuration, leadIn: 0, leadOut: CATALOG_C_TIMING['footage-callout'].leadOut, gaps: [], rules: []},
  'lower-third': {minDuration: CATALOG_C_TIMING['lower-third'].minDuration, leadIn: 0, leadOut: CATALOG_C_TIMING['lower-third'].leadOut, gaps: [], rules: []},
  'emphasis-caption': {minDuration: CATALOG_C_TIMING['emphasis-caption'].minDuration, leadIn: 0, leadOut: CATALOG_C_TIMING['emphasis-caption'].leadOut, gaps: [], rules: [`at ≤ scene − ${CATALOG_C_TIMING['emphasis-caption'].leadOut} s − stagger × (words − 1) (stagger 0–0.3 s, default 0.09)`]},
  masthead: {minDuration: CATALOG_C_TIMING.masthead.minDuration, leadIn: 0, leadOut: CATALOG_C_TIMING.masthead.leadOut, gaps: [], rules: [`at ≤ scene − ${CATALOG_C_TIMING.masthead.leadOut} s − stagger × (letters − 1) (stagger 0–0.12 s, default 0.05)`]},
  'dolly-zoom': {minDuration: CATALOG_C_TIMING['dolly-zoom'].minDuration, leadIn: 0, leadOut: null, gaps: [], rules: [`at ≤ scene − move − release − ${CATALOG_C_TIMING['dolly-zoom'].hold} s (move 1–2.5 s, default min(1.6, 0.6 × scene); release 0.3–1 s, push only)`]},
  'cinema-bars': {minDuration: CATALOG_C_TIMING['cinema-bars'].minDuration, leadIn: 0, leadOut: CATALOG_C_TIMING['cinema-bars'].leadOut, gaps: [], rules: []},
  'corner-notes': {minDuration: CATALOG_C_TIMING['corner-notes'].minDuration, leadIn: 0, leadOut: null, gaps: [], rules: [`at ≤ scene − ${CATALOG_C_TIMING['corner-notes'].hold} s − the typing time (per note: 0.22 s + pace × characters, 0.12 s between notes; pace 0.02–0.08 s, default 0.035)`]},
  'edge-type': {minDuration: CATALOG_C_TIMING['edge-type'].minDuration, leadIn: 0, leadOut: CATALOG_C_TIMING['edge-type'].leadOut, gaps: [], rules: [`at ≤ scene − ${CATALOG_C_TIMING['edge-type'].leadOut} s − stagger × (letters − 1) (stagger 0–0.12 s, default 0.05)`]},
  frame: {minDuration: CATALOG_C_TIMING.frame.minDuration, leadIn: 0, leadOut: CATALOG_C_TIMING.frame.leadOut, gaps: [], rules: [`at ≤ scene − ${CATALOG_C_TIMING.frame.leadOut} s`]},
  'bar-word': {minDuration: CATALOG_C_TIMING['bar-word'].minDuration, leadIn: 0, leadOut: CATALOG_C_TIMING['bar-word'].leadOut, gaps: [], rules: [`at ≤ scene − ${CATALOG_C_TIMING['bar-word'].leadOut} s − stagger × (letters − 1) (stagger 0–0.1 s, default 0.04)`]}
};

const DEFINITIONS = [
  {id: 'punch-in', describe: 'Footage-led: a spring zoom on the base recording toward a focus point, timed to a word (a camera on the base, not an overlay). Steps punch in, further in or back out on successive words; blur adds a few frames of zoom blur on each move.',
    params: {scale: '1.06–1.25 (default 1.12)', at, focus: '{x, y} canvas fractions (default base.focus, else {0.5, 0.42})', release: 'seconds before the scene end when the zoom springs back (0.3–2, default min(0.5, 30% of the scene))',
      steps: '[{at, scale}] 1–4, instead of at/scale: each springs to its scale (1–1.35; the first ≥ 1.06), at least 0.3 s apart', blur: 'true (14 px at 1080) or 2–30 px: velocity-shaped zoom blur, 0 once settled (default off)'},
    events: ['punch', 'step-<i>', 'release'], resolve: resolvePunchIn, view: punchInView, timeline: punchInTimeline},
  {id: 'zoom-through', describe: 'Footage-led: hides a cut in the recording. The frame rushes toward the presenter with zoom blur into the cut and bursts back out of the next take, for "but wait", a contrast or a jump between takes. A camera on the base; defaults to the edit\'s cut nearest the scene\'s middle.',
    params: {at: 'the cut, seconds from scene start (default: the nearest cut in the edit, else the middle)', scale: '1.6–3.5 (default 2.6)', rush: 'seconds into the cut (0.15–0.6, default 0.3)', burst: 'seconds out of it (0.2–0.8, default 0.4)', focus: '{x, y} canvas fractions (default the presenter\'s face)', blur: 'true (default, 24 px at 1080), false, or 2–40 px'},
    events: ['rush', 'cut'], resolve: resolveZoomThrough, view: punchInView, timeline: punchInTimeline},
  {id: 'footage-callout', describe: 'Footage-led: a claim sticker anchored to a point on the footage by a leader line, placed inside the safe zone.',
    params: {text: 'claim ≤ 42 chars, up to 2 lines', label: 'kicker ≤ 24 (optional)', point: '{x, y} canvas fractions 0.04–0.96 (the anchored spot)', side: 'auto|above|below|left|right', tone: 'primary|paper|dark', tilt: 'degrees −6–6 (default −2)', at},
    events: ['point', 'sticker'], resolve: resolveCallout, view: calloutView, timeline: calloutTimeline},
  {id: 'lower-third', describe: 'Footage-led: a name and title bar that slides in above the caption band.',
    params: {name: 'string ≤ 32', title: 'string ≤ 48 (optional; the role)', align: 'left|center', tone: 'dark|primary|pill (the name in bold capitals in a glowing brand pill, the role under it; default: the variant\'s)', variant: 'bar|band|pill|outline (optional; default: the style\'s variants["lower-third"], else bar); usually leave it to the style', at},
    events: ['name', 'title'], variants: LOWER_THIRD_VARIANTS, resolve: resolveLowerThird, view: lowerThirdView, timeline: lowerThirdTimeline},
  {id: 'emphasis-caption', describe: 'Footage-led: one to three big words that pop over the footage; hides the captions while on screen.',
    params: {text: '1–3 words, ≤ 24 chars', color: 'primary|accent|paper or #hex (≥ 3:1 on the bg outline)', position: 'center|upper|lower', stagger: 'seconds between words (default 0.09)', label: 'true: the words on a still white label where the captions sit, for a plain yap (text only, no other params)', at},
    events: ['pop', 'word-<i>'], resolve: resolveEmphasis, view: emphasisView, timeline: emphasisTimeline},
  {id: 'masthead', describe: 'Footage-led, behind the presenter: one huge word (a product name or the one idea) rises in letter by letter at the top of the frame, and the presenter\'s head covers its lower part like a magazine cover. Needs headroom: medium or wide shots.',
    params: {word: 'one word ≤ 12 chars (uppercased)', kicker: 'small line above it ≤ 32 (optional)', color: 'paper (default)|primary|accent or #hex (≥ 3:1 on brand bg)', stagger: 'seconds between letters (0–0.12, default 0.05)', baseline: 'how far down the head the letters stand, as a share of its height (0–0.35; default as deep as keeps 70% of the letters clear). Lower raises them and shrinks them into the headroom', at},
    events: ['title'], needs: ['subject'], layer: 'behind', aspects: ['9:16', '16:9'], mood: ['bold', 'editorial', 'premium', 'launch'],
    resolve: resolveMasthead, view: mastheadView, timeline: mastheadTimeline, glyphs: mastheadGlyphs},
  {id: 'dolly-zoom', describe: 'Footage-led, behind the presenter: the room pushes in (or falls away) over one eased beat while the presenter holds still, a dolly zoom for a realisation or a turn. Needs a medium or wide shot and the matte\'s room plate.',
    params: {direction: 'push (default) | pull (starts on a cut, the room falls away)', scale: '1.12–1.6 (default 1.3)', move: 'seconds the zoom takes (1–2.5)', release: 'push: seconds to ease back before the scene end (0.3–1, default 0.5)', at},
    events: ['move', 'release'], needs: ['subject'], layer: 'behind', aspects: ['9:16', '16:9'], mood: ['cinematic', 'dramatic', 'premium'],
    resolve: resolveDollyZoom, view: dollyZoomView, timeline: dollyZoomTimeline},
  {id: 'cinema-bars', describe: 'Footage-led: dark bars slide in at the top and bottom as a cinematic crop, with a small tracked title and a running timecode or frame number. Can run a whole clip; keeps the captions.',
    params: {title: 'string ≤ 32 (optional; uppercased)', counter: 'timecode (default) | frame | none', size: 'each bar as a share of the frame height, 0.06–0.16 (default 0.12)', slide: 'both (default) | in | out | none: whether the bars slide in and out or are simply there (none for a crop over the whole video)',
      variant: 'solid|rule|feather (optional; default: the style\'s variants["cinema-bars"], else solid): plain bars, bars edged with a primary hairline, or bars that fade into the picture', at},
    events: ['bars'], variants: CINEMA_BARS_VARIANTS, resolve: resolveCinemaBars, view: cinemaBarsView, timeline: cinemaBarsTimeline},
  {id: 'frame', describe: 'A border round the whole picture in a theme\'s look: a hairline with registration marks, a comic panel gutter, a notched sci-fi frame, corner brackets, or a labelled letterbox. It sits on the frame\'s edges, so the face and the captions stay clear; on a higher track it can run a whole video.',
    params: {variant: 'hairline|gutter|notched|brackets|letterbox (optional; default: the style\'s variants["frame"], else hairline)', color: 'line colour: paper (default; primary for notched and brackets)|primary|accent or #hex (≥ 3:1 on brand bg)',
      inset: 'px at 1080 from the edge to the line, 12–90 (default 36; the gutter\'s width for gutter, default 28)', label: 'letterbox only: a small tracked label at the top left ≤ 32 (uppercased)', sub: 'letterbox only: a second label at the top right ≤ 32', at},
    events: ['frame'], variants: FRAME_VARIANTS, resolve: resolveFrame, view: frameView, timeline: frameTimeline},
  {id: 'corner-notes', describe: 'Footage-led: one to four small tracked labels type on in the corners of the safe area in turn, each with a short hairline: the place, the date, the take, the gear. Keeps the captions.',
    params: {notes: '1–4 strings ≤ 24 chars (uppercased): top left, top right, bottom left, bottom right; two sit on the diagonal', color: 'paper (default)|primary|accent or #hex (≥ 3:1 on brand bg)', pace: 'seconds per character, 0.02–0.08 (default 0.035)',
      variant: 'rule|bracket|tick (optional; default: the style\'s variants["corner-notes"], else rule): a hairline over each label, a corner bracket around it, or a short upright beside it', at},
    events: ['notes', 'note-<i>'], variants: CORNER_NOTES_VARIANTS, resolve: resolveCornerNotes, view: cornerNotesView, timeline: cornerNotesTimeline},
  {id: 'edge-type', describe: 'Footage-led: heavy capitals run up one edge of the frame, building letter by letter, with a small tracked line beside them: a series, chapter or topic name that leaves the presenter clear.',
    params: {text: 'string ≤ 18 (uppercased)', sub: 'small line beside it ≤ 36 (optional)', side: 'left (default) | right', color: 'paper (default; primary for block)|primary|accent or #hex (≥ 3:1 on brand bg)', stagger: 'seconds between letters (0–0.12, default 0.05)',
      variant: 'solid|outline|block (optional; default: the style\'s variants["edge-type"], else solid): filled letters, outlined letters, or letters on a strip of colour', at},
    events: ['title'], variants: EDGE_TYPE_VARIANTS, resolve: resolveEdgeType, view: edgeTypeView, timeline: edgeTypeTimeline},
  {id: 'bar-word', describe: 'Footage-led: a thin line opens into a bar the width of a word, the word builds inside it with a small tab label underneath, and it closes back to a line: one term or name worth remembering.',
    params: {word: 'string ≤ 20, one or two words (uppercased)', label: 'tab under the bar ≤ 28 (optional)', position: 'lower (default, above the caption band) | upper', align: 'left|center', stagger: 'seconds between letters (0–0.1, default 0.04)',
      variant: 'slab|ink|rule (optional; default: the style\'s variants["bar-word"], else slab): a primary bar, a dark bar with a primary line and tab, or two hairlines straight on the footage', at},
    events: ['open', 'close'], variants: BAR_WORD_VARIANTS, resolve: resolveBarWord, view: barWordView, timeline: barWordTimeline},
  ...COMIC_DEFINITIONS
];

export const MODULES = Object.fromEntries(DEFINITIONS.map(def => [def.id, {describe: def.describe, params: def.params, events: def.events, timing: def.timing ?? TIMING_C[def.id], resolve: def.resolve,
  ...(def.needs ? {needs: def.needs} : {}), ...(def.layer ? {layer: def.layer} : {}), ...(def.aspects ? {aspects: def.aspects} : {}), ...(def.mood ? {mood: def.mood} : {}), ...(def.glyphs ? {glyphs: def.glyphs} : {}), ...(def.variants ? {variants: def.variants} : {})}]));
const BY_ID = Object.fromEntries(DEFINITIONS.map(def => [def.id, def]));

function definition(model) {
  const def = model && BY_ID[model.module];
  if (!def) throw new Error(`catalogue C: unknown module ${model?.module}`);
  return def;
}

/** Static element tree for a catalogue C model: a full-canvas root (initial state at scene start). */
export function catalogCView(model) {
  const m = model.motion, f = m.enterFrom;
  return el('div', model.id, abs(0, 0, model.canvas.width, model.canvas.height, {
    boxSizing: 'border-box', opacity: f.opacity, transform: transformString({x: f.x, y: f.y, scaleX: f.scale, scaleY: f.scale}), transformOrigin: `${m.origin.x}px ${m.origin.y}px`
  }), definition(model).view(model));
}

/** Renderer-neutral animation ops for a catalogue C model, root first. */
export function catalogCTimeline(model) {
  const def = definition(model);
  const m = model.motion, f = m.enterFrom, e = m.exitTo;
  const from = {opacity: f.opacity, x: f.x, y: f.y, scaleX: f.scale, scaleY: f.scale};
  const identity = {opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1};
  const ops = [];
  set(ops, model.id, model.start, from);
  if (m.enterDuration > 0 && JSON.stringify(from) !== JSON.stringify(identity)) tw(ops, model.id, m.enterStart, m.enterDuration, m.enterEase, from, identity);
  if (m.exitDuration > 0) tw(ops, model.id, m.exitStart, m.exitDuration, m.exitEase, identity, {opacity: e.opacity, x: e.x, y: e.y, scaleX: e.scale, scaleY: e.scale});
  set(ops, model.id, model.end, {opacity: 0});
  def.timeline(model, ops);
  // Motion grammar: pops (back/elastic eases) follow the story's grammar.
  if (model.grammar) grammarTweens(ops, model.grammar, {roles: ['emphasis']});
  return ops;
}

/**
 * One op list for every camera in `models` (any resolved models; those without
 * `camera` are ignored), on `target` (default BASE_CAMERA): identity at 0, then
 * one tl.set-style op per camera sample (at t - SAMPLE_LEAD), cameras applied
 * in start order. Both compilers apply it to the base layer.
 */
// roomFilterAt(t): the base's room filter at t ("none" when untreated; the
// subject layer's room treatments). A blurred sample sets the whole filter,
// so it carries the room's filter too, and the room is not lost.
export function cameraOps(models, {target = BASE_CAMERA, roomFilterAt = null} = {}) {
  const cameras = (models ?? []).filter(model => model?.camera && Array.isArray(model.camera.samples)).sort((a, b) => a.start - b.start);
  if (!cameras.length) return [];
  const ops = [{type: 'set', target, time: 0, props: {...CAMERA_IDENTITY}}];
  for (const model of cameras) {
    for (const s of model.camera.samples) ops.push({type: 'set', target, time: Math.max(0, sampleTime(s.t)), props: cameraSampleProps(s, roomFilterAt ? roomFilterAt(s.t) : 'none')});
  }
  return ops;
}

/** A camera sample as set props: transform, plus a CSS filter when the sample carries zoom blur. */
export function cameraSampleProps(s, roomFilter = 'none') {
  const props = {x: s.x, y: s.y, scaleX: s.scale, scaleY: s.scale};
  if (s.blur !== undefined) {
    const parts = [roomFilter && roomFilter !== 'none' ? roomFilter : null, s.blur > 0 ? `blur(${s.blur}px)` : null].filter(Boolean);
    props.filter = parts.length ? parts.join(' ') : 'none';
  }
  return props;
}

/** Camera windows that overlap in time ([[idA, idB], …]); the later camera wins while both run. */
export function cameraOverlaps(models) {
  const cameras = (models ?? []).filter(model => model?.camera).sort((a, b) => a.start - b.start);
  const out = [];
  for (let i = 1; i < cameras.length; i++) for (let j = 0; j < i; j++) if (cameras[j].end > cameras[i].start + 1e-6) out.push([cameras[j].sceneId ?? cameras[j].id, cameras[i].sceneId ?? cameras[i].id]);
  return out;
}
