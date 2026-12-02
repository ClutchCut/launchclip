// Catalogue D module `reaction-clip`: the clip someone reacts to, in a
// rounded window above the cut-out presenter (the Reaction editing style,
// kit/layouts/reaction.json). It plays with its own sound, and on each of
// the presenter's lines (`pauses`) it freezes, dims, shows a pause badge and
// goes quiet, then plays on from where it stopped.
//
// Rights: the clip is one the person supplies from the project's assets/
// and says they may use (`rights`); LaunchClip never downloads one. The
// layout check reports the clip on every run (src/layout_check.js), and the
// window stays smaller than the presenter's band.
//
// Same shape as the media layouts (kit/core/catalog-d-media-layouts.mjs):
// resolve → a JSON-only model, reactionClipView(model) → {base, videos,
// audios, overlay}, reactionClipTimeline(model) → renderer-neutral ops. The
// clip is one <video> per stretch (a play or a pause), each timed to its
// stretch; a pause plays at the slowest rate both renderers allow (0.1×),
// ending on the frame it stopped at, so it reads as a freeze and the clip
// resumes where it left off. HyperFrames hoists the
// videos and their <audio> to the root and the overlay one z-index above;
// Remotion draws the same stretches in Sequences (ReactionClip.tsx).

import {fitText, r2, rt} from './catalog-b-base.mjs';
import {abs, el, set, tw} from './catalog-b-view.mjs';
import {createFootageBase} from './catalog-c.mjs';
import {getEase} from './motion.mjs';

export const REACTION_CLIP_TIMING = Object.freeze({minDuration: 1.5, enter: 0.35, minPause: 0.5, minPlay: 0.4, dim: 0.12, badge: 0.22, punch: 0.06, sway: 0.03, swayPeriod: 2.4, freezeRate: 0.1});
const T = REACTION_CLIP_TIMING;
export const REACTION_RIGHTS = Object.freeze(['own', 'licensed', 'permission']);
const ASPECTS = Object.freeze({'16:9': 16 / 9, '4:3': 4 / 3, '1:1': 1, '4:5': 4 / 5, '9:16': 9 / 16});
const VIDEO = /\.(mp4|webm|mov|m4v)$/i;

function clipSource(check, value, path) {
  const media = typeof value === 'string' ? {src: value} : check.obj(value, path, ['src', 'sourceStart'], ['src']);
  const src = media.src;
  if (typeof src !== 'string' || !src.startsWith('assets/') || src.split(/[\\/]/).includes('..') || !/^[a-zA-Z0-9_./ -]+$/.test(src) || !VIDEO.test(src)) {
    check.fail(typeof value === 'string' ? path : `${path}.src`, `must be a project-local assets/ video (.mp4, .webm, .mov, .m4v) the person supplied; got ${JSON.stringify(src)}`);
  }
  return {src, sourceStart: media.sourceStart === undefined ? 0 : check.num(media.sourceStart, `${path}.sourceStart`, 0, 86400)};
}

/** Pauses → the stretches the scene plays: [{kind: 'play'|'pause', start, end, sourceStart, rate}] (absolute seconds). */
export function reactionStretches(start, end, pauses, sourceStart) {
  const out = [];
  let clock = start, source = sourceStart;
  const push = (kind, from, to) => {
    if (to - from < 1e-6) return;
    // A pause crawls (0.1×) up to the frame it stopped on, so the clip plays on from exactly there: nothing it says is skipped.
    if (kind === 'pause') { out.push({kind, start: rt(from), end: rt(to), sourceStart: rt(Math.max(0, source - (to - from) * T.freezeRate)), rate: T.freezeRate}); return; }
    out.push({kind, start: rt(from), end: rt(to), sourceStart: rt(source), rate: 1});
    source += to - from;
  };
  for (const pause of pauses) {
    push('play', clock, pause.at);
    push('pause', pause.at, pause.until);
    clock = pause.until;
  }
  push('play', clock, end);
  return out;
}

function resolveReactionClip(params, ctx) {
  const b = createFootageBase('reaction-clip', params, ctx, {allowed: ['media', 'rights', 'pauses', 'volume', 'aspect', 'credit', 'focus', 'rect'], required: ['media', 'rights'], minDuration: T.minDuration});
  const {check, canvas, safe, start, end, duration, u, colors} = b;
  const p = b.params;
  const media = clipSource(check, p.media, 'params.media');
  const rights = check.oneOf(p.rights, 'params.rights', REACTION_RIGHTS);
  const volume = p.volume === undefined ? 0.9 : check.num(p.volume, 'params.volume', 0, 1);
  const aspect = p.aspect === undefined ? '16:9' : check.oneOf(p.aspect, 'params.aspect', Object.keys(ASPECTS));
  let focus = {x: 0.5, y: 0.5};
  if (p.focus !== undefined) {
    check.obj(p.focus, 'params.focus', ['x', 'y'], ['x', 'y']);
    focus = {x: check.num(p.focus.x, 'params.focus.x', 0, 1), y: check.num(p.focus.y, 'params.focus.y', 0, 1)};
  }
  const credit = p.credit === undefined ? null : check.str(p.credit, 'params.credit', 40);

  // Pauses: the presenter's lines. Each freezes the clip; they keep order and leave the clip room to play.
  const pauses = (p.pauses === undefined ? [] : check.arr(p.pauses, 'params.pauses', 1, 12)).map((raw, i) => {
    const path = `params.pauses[${i}]`;
    check.obj(raw, path, ['at', 'until'], ['at', 'until']);
    const at = b.timeOf(`pause-${i}`, raw.at, `${path}.at`, 0, {min: 0, max: duration - T.minPause});
    const until = rt(start + check.num(raw.until, `${path}.until`, 0, duration));
    if (until - at < T.minPause - 1e-6) check.fail(`${path}.until`, `must be at least ${T.minPause} s after at (a pause is a line said over the frozen clip)`);
    return {index: i, at, until};
  });
  pauses.forEach((pause, i) => {
    if (i && pause.at < pauses[i - 1].until + T.minPlay - 1e-6) check.fail(`params.pauses[${i}].at`, `must come at least ${T.minPlay} s after the pause before it ends (the clip plays between lines)`);
    b.events.push({id: `${b.id}-pause-${i}`, name: `pause-${i}`, time: pause.at, endTime: pause.until, role: 'emphasis', cue: 'snap'});
    if (pause.until < end - 1e-6) b.events.push({id: `${b.id}-play-${i}`, name: `play-${i}`, time: pause.until, role: 'beat', cue: 'click'});
  });

  // The window: as wide as its area allows, at the clip's aspect. The area is the space above
  // the presenter, or params.rect (inside the safe zone) to leave room for graphics beside the clip.
  let area = ctx.layout?.safe ?? safe;
  if (p.rect !== undefined) {
    const r = check.obj(p.rect, 'params.rect', ['x', 'y', 'width', 'height'], ['x', 'y', 'width', 'height']);
    check.num(r.width, 'params.rect.width', u(200), safe.width);
    check.num(r.height, 'params.rect.height', u(150), safe.height);
    check.num(r.x, 'params.rect.x', safe.x, safe.x + safe.width - r.width);
    check.num(r.y, 'params.rect.y', safe.y, safe.y + safe.height - r.height);
    area = {x: r.x, y: r.y, width: r.width, height: r.height};
  }
  const gap = u(24);
  const chip = credit ? Math.max(b.min.key, u(40)) : 0;
  const chipFit = credit ? fitText(check, 'params.credit', credit, {family: 'meta', width: area.width * 0.9, preferred: chip, min: b.min.key, maxLines: 1}) : null;
  const room = {width: area.width, height: area.height - (chipFit ? chipFit.size * 1.6 + gap : 0)};
  let width = room.width, height = width / ASPECTS[aspect];
  if (height > room.height) { height = room.height; width = height * ASPECTS[aspect]; }
  const win = {x: r2(area.x + (area.width - width) / 2), y: r2(area.y + (room.height - height) / 2), width: r2(width), height: r2(height)};
  const stretches = reactionStretches(start, end, pauses, media.sourceStart);
  b.events.push({id: `${b.id}-enter`, name: 'enter', time: rt(start + T.enter), role: 'enter'});

  const content = {media, rights, volume, aspect, credit: chipFit ? {text: credit, size: chipFit.size, y: r2(win.y + win.height + gap)} : null, window: win, stretches, pauses,
    objectPosition: `${r2(focus.x * 100)}% ${r2(focus.y * 100)}%`, radius: u(34), ring: r2(Math.max(3, u(5))), ringColor: colors.paper, dimColor: '#000000', badge: u(150), badgeColor: colors.primary,
    chipColor: colors.paper, chipBg: `${colors.bg}d9`, origin: {x: r2(win.x + win.width / 2), y: r2(win.y + win.height / 2)}};
  const model = b.finish(content, {rect: win, role: 'media', minTextPx: chipFit ? chipFit.size : null,
    motion: {enterEnd: rt(start + T.enter), exitStart: end, enterFrom: {opacity: 0, scale: 0.9}, exitTo: {opacity: 1}, enterEase: 'power3.out', origin: content.origin}});
  model.layout.allowOcclusion = ['*'];
  model.layout.drift = false;
  model.layout.live = true;
  return model;
}

// ---------------------------------------------------------------------------
// View and timeline

const videoId = (model, i) => `${model.id}-v${i}`;

/** {base: the window's shadow, videos: one per stretch, overlay: ring, dim, pause badge and credit}. */
export function reactionClipView(model) {
  const {id, canvas, fonts} = model;
  const c = model.content, W = c.window;
  const base = el('div', `${id}-shadow`, abs(W.x, W.y, W.width, W.height, {borderRadius: c.radius, background: '#000000', boxShadow: `0 ${r2(c.radius * 0.8)}px ${r2(c.radius * 2)}px #000000b3`, opacity: 0, transformOrigin: '50% 50%'}));
  const videos = c.stretches.map((stretch, i) => el('video', videoId(model, i), abs(W.x, W.y, W.width, W.height, {objectFit: 'cover', objectPosition: c.objectPosition, borderRadius: c.radius, opacity: 0, transformOrigin: '50% 50%', background: '#000000'}),
    [], {src: c.media.src, muted: '', playsinline: ''}));
  const bar = (n) => el('div', null, abs(r2(c.badge * (0.3 + n * 0.25)), r2(c.badge * 0.28), r2(c.badge * 0.15), r2(c.badge * 0.44), {background: '#ffffff', borderRadius: r2(c.badge * 0.04)}));
  const kids = [
    el('div', `${id}-dim`, abs(W.x, W.y, W.width, W.height, {borderRadius: c.radius, background: c.dimColor, opacity: 0})),
    el('div', `${id}-ring`, abs(W.x, W.y, W.width, W.height, {boxSizing: 'border-box', borderRadius: c.radius, border: `${c.ring}px solid ${c.ringColor}`, opacity: 0.9})),
    el('div', `${id}-badge`, abs(r2(c.origin.x - c.badge / 2), r2(c.origin.y - c.badge / 2), c.badge, c.badge, {borderRadius: '50%', background: c.badgeColor, opacity: 0, transformOrigin: '50% 50%', boxShadow: `0 ${r2(c.badge * 0.08)}px ${r2(c.badge * 0.3)}px #00000080`}), [bar(0), bar(1)])
  ];
  if (c.credit) kids.push(el('div', `${id}-credit`, abs(W.x, c.credit.y, W.width, r2(c.credit.size * 1.4), {margin: 0, whiteSpace: 'nowrap', textAlign: 'center', fontFamily: fonts.meta, fontSize: c.credit.size, lineHeight: '1.4', color: c.chipColor}), [c.credit.text]));
  const overlay = el('div', `${id}-overlay`, abs(0, 0, canvas.width, canvas.height, {opacity: 0, pointerEvents: 'none', transformOrigin: `${c.origin.x}px ${c.origin.y}px`}), kids);
  return {base, videos, overlay};
}

/** Renderer-neutral ops: the window pops in, each stretch shows for its time, and each pause dims, punches in and shows the badge. */
export function reactionClipTimeline(model) {
  const {id, start, end} = model;
  const c = model.content, m = model.motion;
  const ops = [];
  const frames = [`${id}-shadow`, `${id}-overlay`, ...c.stretches.map((_, i) => videoId(model, i))];
  const scale = s => ({scaleX: s, scaleY: s});
  // The window's scale, one sample per frame: it pops in, breathes (so the frame never sits still), and punches in on each pause.
  const enterEase = getEase(m.enterEase), punchEase = getEase('power3.out');
  const punchAt = t => Math.max(0, ...c.pauses.map(p => t < p.at ? 0 : t < p.until ? punchEase(Math.min(1, (t - p.at) / 0.18)) : 1 - punchEase(Math.min(1, (t - p.until) / 0.22))));
  const scaleAt = t => {
    const enter = m.enterFrom.scale + (1 - m.enterFrom.scale) * enterEase(Math.min(1, (t - start) / Math.max(1e-6, m.enterDuration)));
    return Math.round(enter * (1 + T.sway * Math.sin((2 * Math.PI * (t - start)) / T.swayPeriod)) * (1 + T.punch * punchAt(t)) * 1e5) / 1e5;
  };
  const first = Math.ceil(start * model.fps - 1e-6), last = Math.floor(end * model.fps + 1e-6);
  for (const target of frames) {
    const shown = target.startsWith(`${id}-v`) ? c.stretches[Number(target.slice(`${id}-v`.length))] : null;
    set(ops, target, start, {opacity: shown && shown.start > start + 1e-6 ? 0 : m.enterFrom.opacity, x: 0, y: 0, ...scale(m.enterFrom.scale)});
    if (!shown || shown.start <= start + 1e-6) tw(ops, target, start, Math.min(0.15, m.enterDuration), 'power1.out', {opacity: m.enterFrom.opacity}, {opacity: 1});
    if (shown && shown.start > start + 1e-6) set(ops, target, shown.start, {opacity: 1});
    if (shown) set(ops, target, shown.end, {opacity: 0});
    for (let frame = first + 1; frame <= last; frame++) ops.push({type: 'set', target, time: Math.round((frame / model.fps - 0.0005) * 1e6) / 1e6, props: scale(scaleAt(frame / model.fps))});
    set(ops, target, end, {opacity: 0});
  }
  set(ops, `${id}-badge`, start, {opacity: 0, ...scale(1.6)});
  set(ops, `${id}-dim`, start, {opacity: 0});
  for (const pause of c.pauses) {
    tw(ops, `${id}-dim`, pause.at, T.dim, 'power1.out', {opacity: 0}, {opacity: 0.38});
    tw(ops, `${id}-dim`, pause.until, T.dim, 'power1.in', {opacity: 0.38}, {opacity: 0});
    tw(ops, `${id}-badge`, pause.at, 0.1, 'power1.out', {opacity: 0}, {opacity: 1});
    tw(ops, `${id}-badge`, pause.at, T.badge, 'power3.out', {...scale(1.6)}, {...scale(1)});
    tw(ops, `${id}-badge`, pause.until, 0.1, 'power1.in', {opacity: 1}, {opacity: 0});
  }
  return ops;
}

export const reactionClip = {
  id: 'reaction-clip',
  describe: 'The clip being reacted to, in a rounded window above the cut-out presenter (the Reaction editing style): it plays with its own sound and freezes, dims and goes quiet on each of the presenter\'s lines (pauses), then plays on. Only a clip the person supplies and says they may use; LaunchClip never downloads one.',
  params: {
    media: '"assets/…" video (.mp4|.webm|.mov|.m4v) the person supplied, or {src, sourceStart? (s into the file, default 0)}',
    rights: 'own|licensed|permission (required): the person\'s word that they may use the clip',
    pauses: '[{at, until}] 1–12: seconds from scene start or word anchors ("word:<text>"); the clip freezes for each of the presenter\'s lines (at least 0.5 s) and plays at least 0.4 s between them',
    volume: '0–1, the clip\'s own sound while it plays (default 0.9; silent while paused)',
    aspect: '16:9|4:3|1:1|4:5|9:16, the window (default 16:9), as wide as the area above the presenter allows',
    focus: '{x, y} 0–1, the point of the clip kept in the window when it is cropped (default the middle)',
    credit: 'string ≤ 40 under the window: whose clip it is (optional, recommended)',
    rect: '{x, y, width, height} inside the safe zone: the area the window and credit fit in (default the area above the presenter); set it to leave a zone for graphics above the clip'
  },
  events: ['enter', 'pause-<i>', 'play-<i>'],
  timing: {minDuration: T.minDuration, leadIn: 0, leadOut: 0, gaps: [], rules: [`each pause lasts at least ${T.minPause} s; the clip plays at least ${T.minPlay} s between pauses`]},
  resolve: resolveReactionClip
};
