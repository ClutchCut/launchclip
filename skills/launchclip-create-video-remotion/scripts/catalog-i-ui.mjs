// Catalogue I: ui-scene, an animated interface scene. The director lays out
// tuned UI components (an editor timeline, a loudness meter, locked tool
// cards, a terminal, search results, a card wall, a downloads list, a comment
// box...) as elements with rects, entrance times and timed beats; the painter
// (kit/core/ui-runtime.mjs) draws them as DOM, a pure function of time, in both
// renderers. Registered in kit/core/catalog-h.mjs, so catalogue H's emitters
// carry it; they paint every host in model.content.ui (docs/KIT_CONTRACTS.md,
// "UI scenes").
//
// Element rects are design px (1080 wide in 9:16). Text (headlines and
// chips) is checked at the size it sets: inside the platform safe zone and
// clear of the caption band. Panels may use the whole stage (the full width
// less a 40 px margin, from just above the safe zone to its foot) and run
// under the captions, whose word chips are opaque, as the reference reels
// do. An element marked bleed (a decorative waveform or card wall) may run
// to the canvas edge. Settled elements hold still: the module opts out of
// the hold drift (layout.drift false); the camera carries the life.
//
// A top-level stack with arrange (fan, wall, stack, orbit) lays its children
// out as a collage in depth layers across its region (kit/core/ui-arrange.mjs);
// they resolve as ordinary top-level elements. A portrait scene declares its
// stage (layout.fill), so the layout check warns when a band of it stays
// empty (stage-fill).

import {createHBase, r2, rt} from './catalog-h-base.mjs';
import {timingRules} from './catalog-b-base.mjs';
import {mixColor} from './catalog-b-base.mjs';
import {abs, el} from './catalog-h-view.mjs';
import {UI_KINDS} from './ui-runtime.mjs';
import {uiHostPoses} from './ui-host.mjs';
import {uiDepthAt, uiHeadlineLines, uiHeadlinePlain, uiPoseAt, uiStageProject} from './ui-paint.mjs';
import {uiCommentHeight} from './ui-components.mjs';
import {uiArtTable} from './ui-objects.mjs';
import {objectImages, objectNeeds, objectProps} from './ui-object-props.mjs';
import {captionBandAt, profileGeometry} from './layout-check.mjs';
import {ARRANGEMENTS, expandArrangements} from './ui-arrange.mjs';

const ENTERS = Object.freeze(['up', 'down', 'left', 'right', 'zoom', 'slam', 'pop', 'drop', 'fade', 'focus', 'hop', 'cut', 'toss']);
// A headline's lines take every entrance but the toss, which throws a whole element.
const LINE_ENTERS = ENTERS.filter((enter) => enter !== 'toss');
const EXITS = Object.freeze(['lift', 'rack']);
const ELEMENT_KEYS = ['id', 'kind', 'rect', 'at', 'enter', 'enterDuration', 'dist', 'overshoot', 'out', 'exit', 'props', 'beats', 'children', 'tilt', 'z', 'depth', 'flashAt', 'flashTone', 'bleed', 'cue', 'lift', 'screen', 'moves', 'from', 'becomes'];
// Cut-out part shapes and the path commands a part's d may use (a planner writes these).
const PART_SHAPES = new Set(['rect', 'circle', 'ellipse', 'path', 'text']);
const PATH_D = /^[MLHVCSQTAZmlhvcsqtaz0-9eE,.\s+-]+$/;
const MAX_PARTS = 80;
// The entrance an element makes when it names none: a headline racks into
// focus, a bloom and a burst are their own swell, a host hops in, everything else rises.
const DEFAULT_ENTER = Object.freeze({headline: 'focus', bloom: 'cut', burst: 'cut', host: 'hop'});
// Light kinds: drawn over the scene, never content (no layout part, not the
// scene's first thing on screen, free to run off the stage).
const LIGHT_KINDS = new Set(['bloom', 'burst']);
// A burst centred on a target without a rect of its own reaches this far (design px square).
const BURST_SIZE = 920;
const MAX_FLASHES = 12;
const MAX_ELEMENTS = 120;
// Text props checked for length and escaped by the painter; headline text must fit its rect.
const HEADLINE_ADVANCE = 0.6;
// The smallest a headline sets, as written or once a move has shrunk it (design px).
const MIN_HEADLINE = 28;
const MOVE_EASES = Object.freeze(['out', 'smooth', 'back']);
const MAX_MOVES = 12;
// The sound an entrance asks for when the element names none.
const ENTER_CUES = Object.freeze({slam: 'impact', pop: 'pop-soft', zoom: 'whoosh-soft', drop: 'thud', hop: 'pop-soft', toss: 'whoosh-soft'});
// Kinds whose text the safe zone and caption band rules apply to.
const TEXT_KINDS = new Set(['headline', 'chip']);
// The smallest rect a panel draws legibly in (design px), and paints within
// (test/ui_painted_bounds.test.js); lock-cards also
// needs LOCK_CARD_MIN px a card.
export const MIN_SIZE = Object.freeze({post: {width: 200, height: 417}, laptop: {width: 240, height: 200}, prop: {width: 40, height: 40}, token: {width: 200, height: 90}, leader: {width: 80, height: 28}, reading: {width: 400, height: 400}, host: {width: 132, height: 102}, cutout: {width: 40, height: 40}, limb: {width: 60, height: 60}, 'paper-fold': {width: 240, height: 120}, 'paper-sheet': {width: 240, height: 240}, 'torn-strip': {width: 100, height: 40}, tape: {width: 40, height: 16}, 'callout-pin': {width: 140, height: 44}, bloom: {width: 200, height: 200}, burst: {width: 200, height: 200}, meter: {width: 560, height: 320}, timeline: {width: 600, height: 340}, terminal: {width: 560, height: 320}, results: {width: 560, height: 420}, downloads: {width: 560, height: 300}, 'frame-ruler': {width: 800, height: 440}, 'marker-snap': {width: 560, height: 240}, 'scan-plane': {width: 600, height: 360}, comment: {width: 560, height: 120}});
const LOCK_CARD_MIN = 110;
// A pad-grid's pads need this much (design px) to keep their labels legible; pads sit 20 px apart.
const PAD_MIN = Object.freeze({width: 150, height: 130});
// A comment scales its stacked parts to fit its rect, to no less than this.
const COMMENT_MIN_SCALE = 0.75;
// The host mascot (kit/core/ui-host.mjs): its poses, its props, what a beat
// may set, the poses that keep moving while held, and where a perch rests it
// along its element's top edge by default (0 left, 1 right).
const HOST_POSES = Object.freeze(uiHostPoses());
const HOST_PROPS = ['pose', 'tone', 'from', 'perch', 'along'];
const HOST_BEAT_PROPS = ['pose', 'tone'];
const HOST_LOOPS = new Set(['hop', 'cheer']);
const HOST_ALONG = 0.8;

/** The box a headline or chip's text sets in (design px): its width and line height at its size, placed by its align. */
export function uiTextBox(kind, props, rect, beats = []) {
  let width = 0, height = 0;
  for (const state of headlineStates(props, beats)) {
    if (kind === 'headline') {
      const m = headlineMeasure(state);
      width = Math.max(width, m.width);
      height = Math.max(height, m.height);
      continue;
    }
    const text = String(state.text ?? '');
    const size = Number(state.size) || 30;
    width = Math.max(width, text.length * size * 0.62 + size * 1.2);
    height = Math.max(height, size * 1.45);
  }
  width = Math.min(rect.width, width);
  height = Math.min(rect.height, height);
  const align = props.align ?? 'center';
  const x = align === 'left' ? rect.x : align === 'right' ? rect.x + rect.width - width : rect.x + (rect.width - width) / 2;
  return {x: r2(x), y: r2(rect.y + (rect.height - height) / 2), width: r2(width), height: r2(height)};
}

/**
 * Every state an element's text shows: its props, its swap (whose text
 * stands in for the lines, as the painter's uiHeadlineState) and each beat
 * merged in, in order (uiPropsAt).
 */
function headlineStates(props, beats) {
  const states = [props];
  if (props.swap) {
    const swapped = {...props, ...props.swap};
    if (props.swap.text !== undefined && props.swap.lines === undefined) delete swapped.lines;
    states.push(swapped);
  }
  let at = props;
  for (const beat of beats) { at = {...at, ...beat.set}; states.push(at); }
  return states;
}

/**
 * A headline state's text block (design px): its single line at its size,
 * or its rich lines stacked, each at its own size, tracking and gap, as the
 * painter sets them (uiHeadlineLines).
 */
function headlineMeasure(state) {
  const rich = Array.isArray(state.lines) && state.lines.length;
  const lines = uiHeadlineLines(state, 0);
  if (!rich) return {width: lines[0].text.length * lines[0].size * HEADLINE_ADVANCE, height: lines[0].size * 1.05, lines: [{width: lines[0].text.length * lines[0].size * HEADLINE_ADVANCE}]};
  const each = lines.map((line) => ({width: uiHeadlinePlain(line.text).length * line.size * line.advance, height: line.size + line.gap}));
  return {width: Math.max(...each.map((line) => line.width)), height: each.reduce((sum, line) => sum + line.height, 0), lines: each};
}

/** A tilted element's footprint: the rect turned by tilt.z, grown for the perspective of tilt.x and tilt.y. */
export function uiTiltBox(rect, tilt) {
  if (!tilt) return rect;
  const rad = (deg) => Math.abs(deg ?? 0) * Math.PI / 180;
  const z = rad(tilt.z), grow = 1 + 0.5 * Math.sin(Math.max(rad(tilt.x), rad(tilt.y)));
  const width = (rect.width * Math.cos(z) + rect.height * Math.sin(z)) * grow;
  const height = (rect.width * Math.sin(z) + rect.height * Math.cos(z)) * grow;
  const cx = rect.x + rect.width / 2, cy = rect.y + rect.height / 2;
  return {x: r2(cx - width / 2), y: r2(cy - height / 2), width: r2(width), height: r2(height)};
}

/**
 * A top-level box as the stage shows it (design px): moved by its depth and
 * the stage's dolly, then turned by the stage's tilt, as the painter does
 * (uiDepthAt, uiStageProject). The dolly runs on straight lines, so the
 * bounds of the box at the scene's start and end hold it all scene long.
 */
export function uiStageBox(box, depth, stage, width, height) {
  if (!stage && !depth) return box;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of [0, stage?.duration ?? 0]) {
    const d = uiDepthAt(depth, stage, t, width, height);
    for (const [px, py] of [[box.x, box.y], [box.x + box.width, box.y], [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]]) {
      const mx = d.cx + d.x + (px - d.cx) * d.s, my = d.cy + d.y + (py - d.cy) * d.s;
      const [sx, sy] = stage?.tilt ? uiStageProject(mx, my, stage.tilt, width, height) : [mx, my];
      x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
    }
  }
  return {x: r2(x0), y: r2(y0), width: r2(x1 - x0), height: r2(y1 - y0)};
}

/**
 * The painter's theme from the brand: dark surfaces from bg, text from paper,
 * the accent for state, and an alert colour (params.alert, default a warm red)
 * for the broken "before" state.
 */
export function uiTheme(colors, alert = '#ff4b3e') {
  const {bg, paper, accent} = colors;
  const m = (fg, a) => mixColor(fg, bg, a);
  return {
    bg, ink: paper, muted: m(paper, 0.52), dim: m(paper, 0.26), soft: m(paper, 0.8), accent, accentDim: m(accent, 0.24), onAccent: bg,
    tint: m(accent, 0.12), alert, alertDeep: mixColor(alert, '#000000', 0.76), alertBg: m(alert, 0.12),
    panel: m(paper, 0.03), panel2: m(paper, 0.07), panel3: m(paper, 0.15), well: m(paper, 0.02), lane: m(paper, 0.045), line: m(paper, 0.12), line2: m(paper, 0.2)
  };
}

function uiResolve(params, ctx) {
  const b = createHBase('ui-scene', params, ctx, {allowed: ['elements', 'alert', 'stage'], required: ['elements']});
  const {check, unit} = b;
  const p = b.params;
  const W = r2(b.canvas.width / unit), H = r2(b.canvas.height / unit);
  // The stage: the full width less a 40 px margin, from just above the safe
  // zone's top to its bottom; elements stay out of the caption band.
  const geometry = profileGeometry(b.canvas, b.portrait ? 'shorts' : 'landscape');
  const zone = geometry.safeZone, cap = geometry.captionBand;
  const margin = 40;
  const safe = {x: r2(zone.x / unit), y: r2(zone.y / unit), width: r2(zone.width / unit), height: r2(zone.height / unit)};
  const stage = {x: margin, y: r2(zone.y / unit - margin), width: r2(W - 2 * margin), height: r2((zone.y + zone.height) / unit - zone.y / unit + margin)};
  // The caption band where the story puts its captions (bottom by default,
  // mid-frame with position "middle", near the top with "top"), placed as
  // the layout check places it (captionBandAt).
  const placedBand = captionBandAt(cap, b.canvas, ctx.captions ?? 'auto');
  const band = {x: r2(placedBand.x / unit), y: r2(placedBand.y / unit), width: r2(placedBand.width / unit), height: r2(placedBand.height / unit)};
  const alert = p.alert === undefined ? '#ff4b3e' : b.resolveColor(p.alert, 'params.alert', '#ff4b3e');
  const stageView = p.stage === undefined ? undefined : stageOf(check, p.stage, b.duration);
  // Where a top-level box shows once depth and the stage have moved it.
  const shown = (box, depth) => uiStageBox(box, depth, stageView, W, H);
  let count = 0;
  const ids = new Set();
  let firstAt = Infinity;
  const time = (value, path) => check.num(value, path, 0, b.duration);

  // Top-level elements by id, for a host's perch (it may name one listed after it).
  const byId = new Map();
  for (const raw of Array.isArray(p.elements) ? p.elements : []) if (raw && typeof raw === 'object' && typeof raw.id === 'string') byId.set(raw.id, raw);
  /** A perched host's rect: its feet on its element's top edge, centred at along (0–1) of its width; and that element's layer, entrance and out. */
  const perchOf = (raw, path, parent, size) => {
    const id = check.str(raw.props.perch, `${path}.props.perch`, 40);
    if (parent) check.fail(`${path}.props.perch`, 'rests a top-level host on a top-level element; a host inside a window or stack places itself with its rect');
    const target = byId.get(id);
    if (!target || target === raw) check.fail(`${path}.props.perch`, `names "${id}", which is not ${target === raw ? 'another' : 'a top-level'} element's id${byId.size ? ` (ids: ${[...byId.keys()].filter((key) => byId.get(key) !== raw).join(', ')})` : ''}`);
    if (target.kind === 'host' || LIGHT_KINDS.has(target.kind)) check.fail(`${path}.props.perch`, `names "${id}", a ${target.kind}; a host perches on a panel, a headline or a chip`);
    if (target.tilt !== undefined) check.fail(`${path}.props.perch`, `names "${id}", which is tilted; a host perches on a flat element's top edge`);
    if (target.moves !== undefined || target.becomes !== undefined) check.fail(`${path}.props.perch`, `names "${id}", which moves; a host perches on an element that stays put`);
    const r = target.rect ?? {};
    if (![r.x, r.y, r.width].every(Number.isFinite)) check.fail(`${path}.props.perch`, `names "${id}", whose rect is not set in numbers`);
    const along = raw.props.along === undefined ? HOST_ALONG : check.num(raw.props.along, `${path}.props.along`, 0, 1);
    const rect = {x: r2(r.x + along * r.width - size.width / 2), y: r2(r.y - size.height), ...size};
    return {id, rect, depth: Number.isFinite(target.depth) ? target.depth : 0, at: Number.isFinite(target.at) ? target.at : 0, out: Number.isFinite(target.out) ? target.out : undefined};
  };
  /**
   * A host's pose events: each pose change is a change on screen (with its
   * beat's cue), and a looping pose (hop, cheer) keeps moving until the next
   * change, its leaving or the scene's end, so its event spans that time.
   */
  const hostEvents = (beats, props, at, out, n) => {
    const changes = beats.filter((beat) => beat.set.pose !== undefined);
    const end = out ?? b.duration;
    const span = (pose, from, k) => (HOST_LOOPS.has(pose) ? {endTime: rt(b.start + Math.max(from, (k < changes.length ? changes[k].at : end)))} : {});
    // A host that enters already looping (cheer from the start) moves from its entrance on.
    if (HOST_LOOPS.has(props.pose)) b.events.push({id: `${b.id}-pose-${n}-0`, name: 'pose', time: rt(b.start + at), role: 'emphasis', ...span(props.pose, at, 0)});
    changes.forEach((beat, k) => b.events.push({id: `${b.id}-pose-${n}-${k + 1}`, name: 'pose', time: rt(b.start + beat.at), role: 'emphasis', ...span(beat.set.pose, beat.at, k + 1), ...(beat.cue ? {cue: beat.cue} : {})}));
  };

  const element = (raw, path, parent) => {
    // A burst aimed at another element (props.target) may leave its rect out.
    const aimed = raw?.kind === 'burst' && raw?.props?.target !== undefined;
    check.obj(raw, path, ELEMENT_KEYS, aimed ? ['kind', 'at'] : ['kind', 'rect', 'at']);
    if (++count > MAX_ELEMENTS) check.fail(path, `is one element too many: a ui-scene draws at most ${MAX_ELEMENTS}`);
    const kind = check.oneOf(raw.kind, `${path}.kind`, UI_KINDS);
    // A burst aimed at a target may leave its rect out; a perched host takes only its size: the perch places it.
    const rawRect = raw.rect ?? {x: 0, y: 0, width: BURST_SIZE, height: BURST_SIZE};
    const perched = kind === 'host' && raw.props && typeof raw.props === 'object' && raw.props.perch !== undefined;
    check.obj(rawRect, `${path}.rect`, ['x', 'y', 'width', 'height'], perched ? ['width', 'height'] : ['x', 'y', 'width', 'height']);
    const size = {width: check.num(rawRect.width, `${path}.rect.width`, 4, 2 * W), height: check.num(rawRect.height, `${path}.rect.height`, 4, 2 * H)};
    const perch = perched ? perchOf(raw, path, parent, size) : null;
    const rect = perch ? perch.rect : {x: check.num(rawRect.x, `${path}.rect.x`, -W, 2 * W), y: check.num(rawRect.y, `${path}.rect.y`, -H, 2 * H), ...size};
    const bleed = raw.bleed === undefined ? false : check.bool(raw.bleed, `${path}.bleed`);
    const min = MIN_SIZE[kind];
    if (min && (rect.width + 0.5 < min.width || rect.height + 0.5 < min.height)) check.fail(`${path}.rect`, `is ${rect.width}×${rect.height}; a ${kind} needs at least ${min.width}×${min.height} to draw legibly`);
    const tilt = raw.tilt === undefined ? undefined : tiltOf(check, raw.tilt, `${path}.tilt`);
    // A perched host shares its element's layer, so depth and the dolly keep it on the edge.
    let depth = perch && raw.depth === undefined ? perch.depth : 0;
    if (raw.depth !== undefined) {
      if (parent) check.fail(`${path}.depth`, 'sets a layer of the scene; only top-level elements take depth (a child sits at its parent\'s)');
      depth = check.num(raw.depth, `${path}.depth`, 0, 1);
    }
    const footprint = parent ? uiTiltBox(rect, tilt) : shown(uiTiltBox(rect, tilt), depth);
    // Light (a bloom, a burst) fades to nothing at its edges: it may run off the stage.
    // On a rig the camera decides what the 3D world shows, so only what stays flat on the screen has a box here.
    const onStage = (r, where) => {
      const eps = 0.5;
      if (stageView?.rig && raw.screen !== true || parent || bleed || TEXT_KINDS.has(kind) || LIGHT_KINDS.has(kind)) return;
      if (r.x < stage.x - eps || r.y < stage.y - eps || r.x + r.width > stage.x + stage.width + eps || r.y + r.height > stage.y + stage.height + eps) {
        check.fail(`${where}.rect`, `${tilt || depth || stageView ? `${tilt ? 'turned by its tilt' : 'placed by its depth and the stage'}, it covers {x: ${r.x}, y: ${r.y}, width: ${r.width}, height: ${r.height}}, which ` : ''}must sit on the stage, {x: ${stage.x}, y: ${stage.y}, width: ${stage.width}, height: ${stage.height}} (design px); mark a decorative element bleed: true to let it run to the edge`);
      }
    };
    onStage(footprint, path);
    const at = time(raw.at, `${path}.at`);
    if (parent && at + 1e-9 < parent.at) check.fail(`${path}.at`, `is before its parent enters (${parent.at} s)`);
    if (perch && at + 1e-9 < perch.at) check.fail(`${path}.at`, `is before "${perch.id}", the element it perches on, enters (${perch.at} s)`);
    // A bloom or a burst is light, not something on screen.
    if (!LIGHT_KINDS.has(kind)) firstAt = Math.min(firstAt, at);
    // A perched host leaves with its element unless it names its own out.
    const out = raw.out === undefined ? perch?.out : time(raw.out, `${path}.out`);
    if (out !== undefined && out <= at) check.fail(`${path}.out`, 'must be after at');
    const enter = raw.enter === undefined ? DEFAULT_ENTER[kind] ?? 'up' : check.oneOf(raw.enter, `${path}.enter`, ENTERS);
    // An element that racked into focus racks out of it.
    const exit = raw.exit === undefined ? (enter === 'focus' ? 'rack' : 'lift') : check.oneOf(raw.exit, `${path}.exit`, EXITS);
    let flashAt = undefined;
    if (raw.flashAt !== undefined) {
      const list = Array.isArray(raw.flashAt) ? raw.flashAt : [raw.flashAt];
      if (!list.length || list.length > MAX_FLASHES) check.fail(`${path}.flashAt`, `must be a time or a list of 1–${MAX_FLASHES} times`);
      flashAt = list.map((value, k) => time(value, `${path}.flashAt${Array.isArray(raw.flashAt) ? `[${k}]` : ''}`)).sort((x, y) => x - y);
    }
    const flashTone = raw.flashTone === undefined ? undefined : check.oneOf(raw.flashTone, `${path}.flashTone`, ['white', 'accent']);
    let id = undefined;
    if (raw.id !== undefined) {
      id = check.str(raw.id, `${path}.id`, 40);
      if (ids.has(id)) check.fail(`${path}.id`, `repeats "${id}"`);
      ids.add(id);
    }
    const props = objectProps(check, kind, raw.props === undefined ? {} : raw.props, `${path}.props`, b.colors);
    objectNeeds(check, kind, props, path);
    check.obj(props, `${path}.props`, kind === 'host' ? HOST_PROPS : Object.keys(props));
    if (kind === 'headline') {
      headlineFits(check, props, rect, `${path}.props`, {at, time});
      if (props.swap !== undefined) {
        check.obj(props.swap, `${path}.props.swap`, Object.keys(props.swap), ['at']);
        if (props.swap.text !== undefined || props.swap.lines !== undefined) headlineFits(check, headlineStates(props, [])[1], rect, `${path}.props.swap`, {at, time});
      }
    }
    if (kind === 'burst') burstProps(check, props, `${path}.props`);
    if (kind === 'host') hostProps(check, props, `${path}.props`);
    let state = props;
    const beats = (raw.beats ?? []).map((beat, k) => {
      check.obj(beat, `${path}.beats[${k}]`, ['at', 'set', 'cue'], ['at', 'set']);
      check.obj(beat.set, `${path}.beats[${k}].set`, kind === 'host' ? HOST_BEAT_PROPS : Object.keys(beat.set));
      if (kind === 'headline') {
        if (Array.isArray(state.lines) && beat.set.text !== undefined && beat.set.lines === undefined) check.fail(`${path}.beats[${k}].set.text`, 'changes a headline set in lines; change them with set.lines');
        state = {...state, ...beat.set};
        if (beat.set.text !== undefined || beat.set.lines !== undefined) headlineFits(check, state, rect, `${path}.beats[${k}].set`, {at, time});
      }
      if (kind === 'host') hostProps(check, beat.set, `${path}.beats[${k}].set`);
      const beatAt = time(beat.at, `${path}.beats[${k}].at`);
      const cue = beat.cue === undefined ? null : check.str(beat.cue, `${path}.beats[${k}].cue`, 32);
      // Every beat is a change on screen (the holds gate counts events); only a cue makes a sound.
      // A host's pose change is a pose event, pushed below once the poses are in order.
      if (!(kind === 'host' && beat.set.pose !== undefined)) b.events.push({id: `${b.id}-beat-${count}-${k}`, name: 'beat', time: rt(b.start + beatAt), role: 'emphasis', ...(cue ? {cue} : {})});
      return {at: beatAt, set: objectProps(check, kind, beat.set, `${path}.beats[${k}].set`, b.colors), ...(cue ? {cue} : {})};
    }).sort((x, y) => x.at - y.at);
    paperProps(check, kind, props, rect, path, time);
    if (kind === 'host') hostEvents(beats, props, at, out, count);
    for (const beat of beats) delete beat.cue;
    const readable = (box, where) => {
      const eps = 0.5;
      if (parent || bleed || !TEXT_KINDS.has(kind)) return;
      const outside = box.x < safe.x - eps || box.y < safe.y - eps || box.x + box.width > safe.x + safe.width + eps || box.y + box.height > safe.y + safe.height + eps;
      const inBand = box.y < band.y + band.height && box.y + box.height > band.y && box.x < band.x + band.width && box.x + box.width > band.x;
      if (outside || inBand) check.fail(`${where}.rect`, `sets its text in {x: ${box.x}, y: ${box.y}, width: ${box.width}, height: ${box.height}}, which must sit inside the platform safe zone {x: ${safe.x}, y: ${safe.y}, width: ${safe.width}, height: ${safe.height}} (design px) and clear of the caption band (y ${band.y}–${r2(band.y + band.height)}): headlines and chips are the text people read`);
    };
    const textBox = TEXT_KINDS.has(kind) ? uiTextBox(kind, props, rect, beats) : null;
    if (textBox) readable(shown(textBox, depth), path);
    if (kind === 'pad-grid') {
      const n = Array.isArray(props.pads) ? props.pads.length : 9, cols = Math.max(1, Math.min(n, Number(props.cols) || 3)), rows = Math.ceil(n / cols);
      const need = {width: cols * (PAD_MIN.width + 20) - 20, height: rows * (PAD_MIN.height + 20) - 20};
      if (rect.width + 0.5 < need.width || rect.height + 0.5 < need.height) check.fail(`${path}.rect`, `is ${rect.width}×${rect.height}; ${n} pads in ${cols} columns (${rows} rows) need at least ${need.width}×${need.height} (${PAD_MIN.width}×${PAD_MIN.height} a pad); widen it, or set more cols for fewer rows`);
    }
    if (kind === 'comment') {
      const need = Math.ceil(uiCommentHeight(props) * COMMENT_MIN_SCALE);
      if (rect.height + 0.5 < need) check.fail(`${path}.rect`, `is ${rect.height} px tall; this comment stacks to ${uiCommentHeight(props)} px (its box, the sent bubble${props.reply ? ', the reply' : ''}) and needs a height of ${need} or more to draw legibly (it scales to fit)`);
    }
    if (kind === 'lock-cards') {
      const n = Array.isArray(props.cards) ? props.cards.length : 0;
      const room = (rect.height - (props.title ? 64 : 0) - (props.counter === false ? 0 : 120) - 26 - 20 * Math.max(0, n - 1)) / Math.max(1, n);
      if (n && room + 0.5 < LOCK_CARD_MIN) check.fail(`${path}.rect`, `gives each of its ${n} cards ${Math.round(room)} px; a card needs at least ${LOCK_CARD_MIN} px (height ${Math.ceil(rect.height + (LOCK_CARD_MIN - room) * n)} or more)`);
    }
    const cue = raw.cue === undefined ? ENTER_CUES[enter] ?? null : raw.cue === null ? null : check.str(raw.cue, `${path}.cue`, 32);
    // The component's own timed changes (typing, a line arriving, an unlock, a scan, a snap: any
    // prop named at or ending in At) are changes on screen too, so the holds gate sees them.
    for (const t of propTimes(props).filter((v) => v > at && v <= b.duration).slice(0, 24)) b.events.push({id: `${b.id}-state-${count}-${b.events.length}`, name: 'state', time: rt(b.start + t), role: 'emphasis'});
    // A moving entrance (a focus pull included) and each flash are changes on screen; a cut is not.
    if (!parent && enter !== 'cut') b.events.push({id: `${b.id}-el-${count}`, name: 'enter', time: rt(b.start + at), role: enter === 'slam' ? 'emphasis' : 'enter', ...(cue ? {cue} : {})});
    if (flashAt) flashAt.forEach((t, k) => b.events.push({id: `${b.id}-flash-${count}-${k}`, name: 'flash', time: rt(b.start + t), endTime: rt(b.start + t + 0.35), role: 'emphasis'}));
    // A burst is the hero beat: an emphasis on screen (with its cue, if it names one).
    if (kind === 'burst') b.events.push({id: `${b.id}-burst-${count}`, name: 'burst', time: rt(b.start + at), endTime: rt(b.start + at + (props.duration ?? 0.6)), role: 'emphasis', ...(cue ? {cue} : {})});
    // A running count keeps the screen changing until it lands.
    if ((kind === 'post' || kind === 'laptop') && props.to !== undefined) b.events.push({id: `${b.id}-count-${count}`, name: 'count', time: rt(b.start + at), endTime: rt(Math.min(b.end, b.start + at + (props.duration ?? 3))), role: 'emphasis'});
    const node = {kind, rect, at, enter, props, beats,
      ...(id ? {id} : {}), ...(out !== undefined ? {out} : {}), ...(exit !== 'lift' ? {exit} : {}), ...(tilt ? {tilt} : {}),
      ...(depth ? {depth} : {}), ...(flashAt ? {flashAt} : {}), ...(flashTone ? {flashTone} : {}),
      ...(raw.z !== undefined ? {z: check.int(raw.z, `${path}.z`, 0, 50)} : {}),
      ...(raw.lift !== undefined ? {lift: check.num(raw.lift, `${path}.lift`, -600, 900)} : {}),
      ...(raw.screen === true ? {screen: true} : {}),
      ...(raw.enterDuration !== undefined ? {enterDuration: check.num(raw.enterDuration, `${path}.enterDuration`, 0.1, 1.5)} : {}),
      ...(raw.dist !== undefined ? {dist: check.num(raw.dist, `${path}.dist`, 0, 2000)} : {}),
      ...(raw.overshoot !== undefined ? {overshoot: check.num(raw.overshoot, `${path}.overshoot`, 0, 3)} : {})};
    if (raw.moves !== undefined) {
      if (parent || LIGHT_KINDS.has(kind)) check.fail(`${path}.moves`, 'takes a top-level element between layouts; a child moves with its parent, and light does not move');
      node.moves = movesOf(check, raw.moves, `${path}.moves`, {node, time, W, H});
      // Every place it rests is checked as its first one is.
      uiStops(node).slice(1).forEach((stop) => {
        const where = `${path}.moves[${stop.move}]`;
        onStage(shown(stop.box, depth), where);
        readable(shown(stop.box, depth), where);
        if (kind === 'headline' && Math.min(...uiHeadlineLines(props, 0).map((line) => line.size)) * stop.s < MIN_HEADLINE) check.fail(`${where}.rect`, `shrinks its text under ${MIN_HEADLINE} px; make it bigger`);
      });
      node.moves.forEach((move, k) => b.events.push({id: `${b.id}-move-${count}-${k}`, name: 'move', time: rt(b.start + move.at), endTime: rt(b.start + move.at + move.duration), role: 'emphasis'}));
    }
    if (raw.from !== undefined || raw.becomes !== undefined) links.push({raw, node, path});
    parents.set(node, parent);
    if (kind === 'burst' && props.target !== undefined) {
      if (parent) check.fail(`${path}.props.target`, 'aims a top-level burst; a child burst sits in its parent, so give it a rect instead');
      aims.push({node, sized: raw.rect !== undefined, path: `${path}.props.target`});
    }
    if (raw.children !== undefined) {
      if (!Array.isArray(raw.children)) check.fail(`${path}.children`, 'must be an array of elements');
      node.children = raw.children.map((child, k) => element(child, `${path}.children[${k}]`, node));
    }
    return node;
  };

  if (!Array.isArray(p.elements) || !p.elements.length) check.fail('params.elements', 'must be a non-empty array of elements');
  const aims = [], links = [], parents = new Map();
  // Arranged stacks (arrange fan, wall, stack, orbit) become their children, placed in depth layers.
  const placed = expandArrangements(check, p.elements, {stage, band, minSize: MIN_SIZE, footprint: (rect, tilt, depth) => shown(uiTiltBox(rect, tilt), depth)});
  const raws = placed.map(({raw}) => raw);
  const elements = placed.map(({raw, path}) => element(raw, path, null));
  linkElements(check, links, parents);
  // A burst aimed at an element centres its rect on that element's centre
  // (where its text sets, for a headline or chip; children by their parent's offset).
  if (aims.length) {
    for (const {node, sized, path} of aims) {
      const target = [...parents.keys()].find((other) => other.id !== undefined && other.id === node.props.target);
      if (!target || target === node) check.fail(path, `names "${node.props.target}", which is not the id of another element in this scene`);
      const box = uiBoxAt(target, Math.max(node.at, target.at + 1), parents), centre = {x: box.x + box.width / 2, y: box.y + box.height / 2};
      const width = sized ? node.rect.width : BURST_SIZE, height = sized ? node.rect.height : BURST_SIZE;
      node.rect = {x: r2(centre.x - width / 2), y: r2(centre.y - height / 2), width, height};
    }
  }
  // A scene that opens the video should show something at frame 0: enter: "cut" at 0.
  if (firstAt > 0.6) check.fail('params.elements', `leave the scene empty until ${r2(firstAt)} s; put something on screen by 0.6 s`);

  const spec = {start: b.start, width: W, height: H, unit: r2(unit), theme: uiTheme(b.colors, alert), fonts: {display: b.fonts.display, body: b.fonts.body, mono: b.fonts.meta}, elements, ...(stageView ? {stage: stageView} : {})};
  const content = {ui: {[`${b.id}-ui`]: spec}, elementCount: count, captionBand: band};
  const model = b.finish(content);
  // The layout checks see each element: text as text at the box it sets in,
  // panels as media at their (tilted) footprint, which may run under the
  // captions, both where depth and the stage show them. The largest text box
  // is the module's rect (the hero), else the largest panel. Blooms are light
  // and do not count. No hold drift: settled elements hold still (the
  // stage's dolly is the camera).
  const scale = (r) => ({x: r2(r.x * unit), y: r2(r.y * unit), width: r2(r.width * unit), height: r2(r.height * unit)});
  // Bleed panels count too (they fill the frame); bleed text is decoration.
  // On a rig the world turns in 3D, so only what stays flat on the screen has a box to check.
  const rigged = Boolean(stageView?.rig);
  // An element that moves is a part at each place it rests, for as long as it rests there.
  const parts = elements.flatMap((element, k) => uiStops(element).map((stop, i) => ({k: i ? `${k}-${i}` : k, element, text: TEXT_KINDS.has(element.kind), at: stop.start, out: stop.end, moved: Boolean(element.moves), rect: shown(stop.box, element.depth)}))
    .filter(({element: {kind, screen}, text}) => !LIGHT_KINDS.has(kind) && !(rigged && !screen) && !(text && raws[k].bleed)))
    // A full-frame drawing that places its own things (a flat art: a spark on a path, a light over a room) lays over the
    // scene beneath, as light does: it is no box of its own.
    .filter(({element}) => !(element.kind === 'prop' && uiArtTable()[element.props?.name]?.flat));
  // The 3D world is one part to the checks: it fills the stage the camera moves over.
  if (rigged) parts.push({k: 'world', text: false, at: 0, rect: stage});
  model.layout.drift = false;
  // A portrait scene fills its stage top to bottom: the layout check's
  // stage-fill rule warns when a band of it stays empty (STAGE_FILL). Objects
  // tossed in stand in open space, which is the look, not a gap.
  if (b.portrait && !elements.some((element) => element.enter === 'toss')) model.layout.fill = {group: b.id, stage: scale(stage)};
  // Only overlays: the scene draws over another and holds no place on its own.
  if (!parts.length && elements.length) model.layout.role = 'decor';
  if (parts.length) {
    const area = (r) => r.width * r.height;
    const pool = parts.some((part) => part.text) ? parts.filter((part) => part.text) : parts;
    const hero = pool.reduce((best, part) => (area(part.rect) > area(best.rect) ? part : best));
    const others = parts.filter((part) => part !== hero);
    model.layout.rect = scale(hero.rect);
    if (!hero.text) model.layout.role = 'media';
    // A hero that moves is there only while it rests.
    if (hero.moved) model.layout.motion = {...model.layout.motion, enterEnd: rt(b.start + hero.at), exitStart: hero.out === undefined ? model.layout.motion.exitStart : rt(b.start + hero.out)};
    // The director composes the scene: chips sit on panels and panels stack,
    // so its elements may overlap each other (never another scene's).
    model.layout.allowOcclusion = others.map((part) => `${b.id}-el-${part.k}`);
    model.layout.parts = others.map((part) => ({
      id: `el-${part.k}`, rect: scale(part.rect), role: part.text ? 'text' : 'media', start: rt(b.start + part.at), end: part.out === undefined ? b.end : rt(b.start + part.out + 0.3),
      over: ['self', ...others.filter((other) => other !== part).map((other) => `el-${other.k}`)]
    }));
  }
  return model;
}

/**
 * params.stage: {tilt (deg, the whole scene turned top-away about rotateX, a
 * camera looking down), dolly {x, y (design px the front layer travels over
 * the scene), scale (the front layer's zoom by the scene's end)}}. The spec
 * carries the scene's duration, which the dolly runs over.
 */
function stageOf(check, stage, duration) {
  check.obj(stage, 'params.stage', ['tilt', 'dolly', 'rig'], []);
  const out = {tilt: stage.tilt === undefined ? 0 : check.num(stage.tilt, 'params.stage.tilt', -20, 20)};
  if (stage.dolly !== undefined) {
    check.obj(stage.dolly, 'params.stage.dolly', ['x', 'y', 'scale'], []);
    out.dolly = {x: stage.dolly.x === undefined ? 0 : check.num(stage.dolly.x, 'params.stage.dolly.x', -400, 400),
      y: stage.dolly.y === undefined ? 0 : check.num(stage.dolly.y, 'params.stage.dolly.y', -400, 400),
      scale: stage.dolly.scale === undefined ? 1 : check.num(stage.dolly.scale, 'params.stage.dolly.scale', 0.8, 1.3)};
  }
  if (stage.rig !== undefined) {
    const rig = stage.rig;
    check.obj(rig, 'params.stage.rig', ['keys', 'explode', 'steps', 'float'], ['keys']);
    if (!Array.isArray(rig.keys) || !rig.keys.length) check.fail('params.stage.rig.keys', 'must be a non-empty array of {at, rx, ry, rz, scale, x, y, ease}');
    let previous = -Infinity;
    const keys = rig.keys.map((key, k) => {
      const path = `params.stage.rig.keys[${k}]`;
      check.obj(key, path, ['at', 'rx', 'ry', 'rz', 'scale', 'x', 'y', 'ease'], ['at']);
      const at = check.num(key.at, `${path}.at`, -60, 600);
      if (at < previous) check.fail(`${path}.at`, 'must not be before the key above it');
      previous = at;
      const out2 = {at};
      for (const name of ['rx', 'ry', 'rz']) if (key[name] !== undefined) out2[name] = check.num(key[name], `${path}.${name}`, -85, 85);
      if (key.scale !== undefined) out2.scale = check.num(key.scale, `${path}.scale`, 0.3, 2);
      for (const name of ['x', 'y']) if (key[name] !== undefined) out2[name] = check.num(key[name], `${path}.${name}`, -600, 600);
      if (key.ease !== undefined) { if (!['back', 'smooth'].includes(key.ease)) check.fail(`${path}.ease`, 'must be back or smooth'); out2.ease = key.ease; }
      return out2;
    });
    out.rig = {keys};
    if (rig.explode !== undefined) {
      check.obj(rig.explode, 'params.stage.rig.explode', ['at', 'dur'], ['at']);
      out.rig.explode = {at: check.num(rig.explode.at, 'params.stage.rig.explode.at', -60, 600), dur: rig.explode.dur === undefined ? 0.8 : check.num(rig.explode.dur, 'params.stage.rig.explode.dur', 0.1, 4)};
    }
    if (rig.steps !== undefined) out.rig.steps = check.num(rig.steps, 'params.stage.rig.steps', 6, 30);
    if (rig.float !== undefined) out.rig.float = check.num(rig.float, 'params.stage.rig.float', 0, 6);
  }
  out.duration = r2(duration);
  return out;
}

/** The paper kinds' props: what the painter cannot draw, or a planner would get wrong silently. */
function paperProps(check, kind, props, rect, path) {
  if (kind === 'cutout') {
    if (!Array.isArray(props.parts) || !props.parts.length) check.fail(`${path}.props.parts`, 'must be a non-empty array of shapes');
    if (props.parts.length > MAX_PARTS) check.fail(`${path}.props.parts`, `has ${props.parts.length} parts; at most ${MAX_PARTS}`);
    if (props.view !== undefined && !(Array.isArray(props.view) && props.view.length === 2 && props.view.every((v) => Number.isFinite(v) && v > 0))) check.fail(`${path}.props.view`, 'must be [width, height]');
    props.parts.forEach((part, k) => {
      const at = `${path}.props.parts[${k}]`;
      if (!PART_SHAPES.has(part?.shape)) check.fail(`${at}.shape`, `must be one of ${[...PART_SHAPES].join(', ')}`);
      if (part.shape === 'path') {
        if (typeof part.d !== 'string' || !PATH_D.test(part.d)) check.fail(`${at}.d`, 'must be SVG path commands and numbers');
        if (part.shade && !(Array.isArray(part.box) && part.box.length === 4)) check.fail(`${at}.box`, 'must be [x, y, width, height]: a shaded path needs the box its shading fills');
      }
      if (part.shape === 'text' && typeof part.text !== 'string') check.fail(`${at}.text`, 'must be text');
      if (part.shape === 'rect' && !(Number.isFinite(part.width) && part.width > 0 && Number.isFinite(part.height) && part.height > 0)) check.fail(`${at}`, 'a rect needs width and height (view units)');
      if (part.shade && !['dots', 'lines'].includes(part.shade.kind)) check.fail(`${at}.shade.kind`, 'must be dots or lines');
    });
  }
  if (kind === 'limb') {
    if (!Array.isArray(props.path) || props.path.length < 2) check.fail(`${path}.props.path`, 'must be at least two [x, y] points');
    props.path.forEach(([x, y], k) => {
      if (!(x >= 0 && x <= rect.width && y >= 0 && y <= rect.height)) check.fail(`${path}.props.path[${k}]`, `[${x}, ${y}] is outside its rect (${rect.width}×${rect.height}); points are px inside the rect`);
    });
  }
  if (kind === 'paper-fold') {
    if (!Array.isArray(props.panels) || props.panels.length < 2 || props.panels.length > 12) check.fail(`${path}.props.panels`, 'must be 2–12 panels');
    if (rect.width / props.panels.length < 70) check.fail(`${path}.rect`, `gives each of its ${props.panels.length} panels ${Math.round(rect.width / props.panels.length)} px; a panel needs at least 70`);
  }
  if (kind === 'paper-sheet' && props.meta !== undefined && !(Array.isArray(props.meta) && props.meta.every((line) => typeof line === 'string'))) check.fail(`${path}.props.meta`, 'must be a list of lines (strings)');
  if (kind === 'torn-strip') {
    const text = String(props.text ?? '').replace(/\*/g, '');
    const width = text.length * (props.size ?? 56) * 0.62;
    if (!text) check.fail(`${path}.props.text`, 'is required');
    if (width > rect.width - 24) check.fail(`${path}.props.text`, `"${text}" at size ${props.size ?? 56} needs about ${Math.round(width)} px; its strip is ${rect.width} wide`);
  }
}

/** The box an element's content fills in its own coordinates: where its text sets, else its rect. */
const contentBox = (node) => (TEXT_KINDS.has(node.kind) ? uiTextBox(node.kind, node.props, node.rect, node.beats) : node.rect);
/** A box of node's, as its pose (uiPoseAt) shows it. */
const posed = (node, pose, box) => ({x: r2(pose.x + (box.x - node.rect.x - node.rect.width / 2) * pose.s), y: r2(pose.y + (box.y - node.rect.y - node.rect.height / 2) * pose.s), width: r2(box.width * pose.s), height: r2(box.height * pose.s)});

/** An element's content box on the stage at scene time t, inside its (moving) parents. parents: node → its parent or null. */
function uiBoxAt(node, t, parents) {
  let box = posed(node, uiPoseAt(node, t), contentBox(node));
  for (let up = parents.get(node); up; up = parents.get(up)) box = posed(up, uiPoseAt(up, t), {...box, x: box.x + up.rect.x, y: box.y + up.rect.y});
  return box;
}

/** The pose that centres a node's content on a box and scales it to fit inside by fit (1: edge to edge). */
function poseInto(node, box, fit = 1) {
  const own = contentBox(node), s = Math.min(box.width / own.width, box.height / own.height) * fit;
  const off = (axis, size) => own[axis] + own[size] / 2 - node.rect[axis] - node.rect[size] / 2;
  return {x: r2(box.x + box.width / 2 - off('x', 'width') * s), y: r2(box.y + box.height / 2 - off('y', 'height') * s), s: Math.round(s * 1e4) / 1e4};
}

/** params moves [{at, rect?, tilt?, dim?, duration?, ease?}] as the painter reads them: {at, duration, ease, to (uiPoseAt's pose)}. */
function movesOf(check, moves, path, {node, time, W, H}) {
  if (!Array.isArray(moves) || !moves.length || moves.length > MAX_MOVES) check.fail(path, `must be a list of 1–${MAX_MOVES} moves [{at, rect, tilt, dim, duration, ease}]`);
  let previous = node.at;
  return moves.map((move, k) => {
    const at = `${path}[${k}]`;
    check.obj(move, at, ['at', 'rect', 'tilt', 'dim', 'duration', 'ease'], ['at']);
    const start = time(move.at, `${at}.at`);
    if (start < previous) check.fail(`${at}.at`, `is before ${k ? 'the move above it' : 'its element enters'} (${previous} s)`);
    if (node.out !== undefined && start >= node.out) check.fail(`${at}.at`, `is after its element leaves (${node.out} s)`);
    previous = start;
    const to = {};
    if (move.rect !== undefined) {
      check.obj(move.rect, `${at}.rect`, ['x', 'y', 'width', 'height'], ['x', 'y', 'width', 'height']);
      const r = {x: check.num(move.rect.x, `${at}.rect.x`, -W, 2 * W), y: check.num(move.rect.y, `${at}.rect.y`, -H, 2 * H), width: check.num(move.rect.width, `${at}.rect.width`, 4, 2 * W), height: check.num(move.rect.height, `${at}.rect.height`, 4, 2 * H)};
      Object.assign(to, {x: r2(r.x + r.width / 2), y: r2(r.y + r.height / 2), s: Math.round(Math.min(r.width / node.rect.width, r.height / node.rect.height) * 1e4) / 1e4});
    }
    if (move.tilt !== undefined) for (const [axis, deg] of Object.entries(tiltOf(check, move.tilt, `${at}.tilt`))) to[`r${axis}`] = deg;
    if (move.dim !== undefined) to.dim = check.num(move.dim, `${at}.dim`, 0, 1);
    if (!Object.keys(to).length) check.fail(at, 'changes nothing; give it a rect, a tilt or a dim');
    return {at: start, duration: move.duration === undefined ? 0.4 : check.num(move.duration, `${at}.duration`, 0.1, 2), ease: move.ease === undefined ? 'out' : check.oneOf(move.ease, `${at}.ease`, MOVE_EASES), to};
  });
}

/** Every place a top-level element rests: [{box (its content or tilted footprint), s, start, end, move (its index; undefined for the first)}]. */
function uiStops(node) {
  const moves = node.moves ?? [], tilt = node.tilt ?? {};
  let pose = {x: node.rect.x + node.rect.width / 2, y: node.rect.y + node.rect.height / 2, s: 1, rx: tilt.x, ry: tilt.y, rz: tilt.z};
  const stop = (start, move) => {
    const box = posed(node, pose, contentBox(node));
    return {box: TEXT_KINDS.has(node.kind) ? box : uiTiltBox(box, {x: pose.rx, y: pose.ry, z: pose.rz}), s: pose.s, start, end: node.out, move};
  };
  const stops = [stop(node.at)];
  moves.forEach((move, k) => {
    pose = {...pose, ...move.to};
    // A dim changes no layout, and turning into another element (linkElements) is leaving.
    if (move.becomes || Object.keys(move.to).every((key) => key === 'dim')) return;
    stops.at(-1).end = move.at;
    stops.push(stop(r2(move.at + move.duration), k));
  });
  return stops.filter((each, k) => !k || each.end === undefined || each.end > each.start);
}

/**
 * The elements that come out of others. from: it shoots out of that
 * element's centre. becomes: at its out it turns into that element, which
 * grows from its box; a child (a row in a panel) fades where it is.
 */
function linkElements(check, links, parents) {
  const nodes = [...parents.keys()];
  const other = (id, node, path) => {
    const found = nodes.find((each) => each.id !== undefined && each.id === id);
    if (!found || found === node) check.fail(path, `names "${id}", which is not the id of another element in this scene`);
    return found;
  };
  const arrives = (node, raw, path) => {
    if (parents.get(node)) check.fail(path, 'brings on a top-level element; a child sits in its parent');
    if (raw.enter !== undefined) check.fail(path, 'is how the element arrives; drop its enter');
    if (node.source) check.fail(path, 'is a second place to come from; keep one');
  };
  const entries = new Map(links.map((link) => [link.node, link.raw]));
  // In time order, so an element that came out of another is already placed when the next comes out of it.
  const when = ({raw, node}) => (raw.becomes !== undefined ? node.out ?? 0 : node.at);
  for (const {raw, node, path} of [...links].sort((a, b) => when(a) - when(b))) {
    if (raw.from !== undefined) {
      const source = other(check.str(raw.from, `${path}.from`, 40), node, `${path}.from`);
      arrives(node, raw, `${path}.from`);
      if (source.at > node.at || (source.out !== undefined && source.out < node.at)) check.fail(`${path}.from`, `names "${raw.from}", which is not on screen at ${node.at} s`);
      const start = poseInto(node, uiBoxAt(source, node.at, parents), 0.5);
      node.source = {...start, s: Math.min(0.4, start.s)};
    }
    if (raw.becomes !== undefined) {
      const at = `${path}.becomes`, next = other(check.str(raw.becomes, at, 40), node, at);
      if (node.out === undefined) check.fail(at, 'needs an out: the moment it turns into the other element');
      arrives(next, entries.get(next) ?? {}, at);
      if (Math.abs(next.at - node.out) > 0.1) check.fail(at, `turns into "${raw.becomes}" at ${node.out} s, which enters at ${next.at} s; give both the same time`);
      next.at = node.out;
      next.enterDuration ??= 0.34;
      // Text that turns into text is one line growing: a cross-fade would show it twice.
      const line = TEXT_KINDS.has(node.kind) && TEXT_KINDS.has(next.kind);
      next.fade = line ? 0 : 0.14;
      next.source = poseInto(next, uiBoxAt(node, node.out, parents));
      node.exit = line ? 'swap' : 'become';
      if (!parents.get(node)) node.moves = [...(node.moves ?? []), {at: node.out, duration: next.enterDuration, ease: 'out', to: poseInto(node, contentBox(next)), becomes: true}];
    }
  }
}

/** Every time (seconds from the scene start) among a component's props: keys named at or ending in At, at any depth. */
function propTimes(value, key = '') {
  if (typeof value === 'number') return /^(at|[a-z][a-z0-9]*At)$/.test(key) && Number.isFinite(value) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((item) => propTimes(item, key));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => propTimes(v, k));
  return [];
}

function tiltOf(check, tilt, path) {
  check.obj(tilt, path, ['x', 'y', 'z'], []);
  const out = {};
  for (const axis of ['x', 'y', 'z']) if (tilt[axis] !== undefined) out[axis] = check.num(tilt[axis], `${path}.${axis}`, -60, 60);
  return out;
}

/** A host's props (or a beat's set): a pose it draws, a tone, a side to hop in from, a perch id and where along it. */
function hostProps(check, props, path) {
  if (props.pose !== undefined) check.oneOf(props.pose, `${path}.pose`, HOST_POSES);
  if (props.tone !== undefined && (typeof props.tone !== 'string' || !/^(ink|muted|accent|alert|#[0-9a-fA-F]{6})$/.test(props.tone))) check.fail(`${path}.tone`, 'must be ink, muted, accent, alert or #rrggbb');
  if (props.from !== undefined) check.oneOf(props.from, `${path}.from`, ['below', 'left', 'right']);
  if (props.along !== undefined) check.num(props.along, `${path}.along`, 0, 1);
}

/** A burst's props: its ray count, length, strength, tone and target. */
function burstProps(check, props, path) {
  if (props.rays !== undefined) check.int(props.rays, `${path}.rays`, 6, 24);
  if (props.duration !== undefined) check.num(props.duration, `${path}.duration`, 0.3, 1.2);
  if (props.strength !== undefined) check.num(props.strength, `${path}.strength`, 0, 1.5);
  if (props.tone !== undefined) check.str(props.tone, `${path}.tone`, 16);
  if (props.target !== undefined) check.str(props.target, `${path}.target`, 40);
}

const LINE_KEYS = ['text', 'size', 'accent', 'weight', 'tone', 'count', 'enter', 'at'];
const LINE_SIZES = ['s', 'm', 'l', 'xl'];
const MAX_LINES = 4;

/**
 * A headline's text must be a short string that sets inside its rect at its
 * size; rich lines (props.lines) each fit its width and together its height.
 */
function headlineFits(check, props, rect, path, {at, time}) {
  const rich = props.lines !== undefined && props.lines !== null;
  if (!rich) {
    const text = check.str(props.text, `${path}.text`, 40);
    const size = props.size === undefined ? 112 : check.num(props.size, `${path}.size`, MIN_HEADLINE, 320);
    const width = text.length * size * HEADLINE_ADVANCE;
    if (width > rect.width * 1.04) check.fail(`${path}.text`, `"${text}" at ${size} px sets about ${Math.round(width)} px wide, wider than its rect (${Math.round(rect.width)} px); shorten it, lower size or widen the rect`);
    return;
  }
  if (props.text !== undefined && props.text !== null && props.lines !== undefined && path.endsWith('.props')) check.fail(`${path}`, 'sets text or lines, not both');
  if (!Array.isArray(props.lines) || !props.lines.length || props.lines.length > MAX_LINES) check.fail(`${path}.lines`, `must be a list of 1–${MAX_LINES} lines [{text, size (${LINE_SIZES.join(', ')} or px), accent, weight, tone, count, enter, at}]`);
  if (props.stagger !== undefined) check.num(props.stagger, `${path}.stagger`, 0, 1);
  props.lines.forEach((line, k) => {
    const lp = `${path}.lines[${k}]`;
    check.obj(line, lp, LINE_KEYS, ['text']);
    const text = check.str(line.text, `${lp}.text`, 44);
    const marks = (text.match(/\*/g) ?? []).length;
    if (marks % 2) check.fail(`${lp}.text`, `"${text}" opens an accent with * it does not close (*word* sets a word in the accent)`);
    if (uiHeadlinePlain(text).length > 40) check.fail(`${lp}.text`, 'must be at most 40 characters');
    if (line.size !== undefined && !(typeof line.size === 'number' ? (check.num(line.size, `${lp}.size`, 28, 320), true) : LINE_SIZES.includes(line.size))) check.fail(`${lp}.size`, `must be one of ${LINE_SIZES.join(', ')} or px (28–320)`);
    if (line.accent !== undefined) check.bool(line.accent, `${lp}.accent`);
    if (line.weight !== undefined) check.int(line.weight, `${lp}.weight`, 300, 900);
    if (line.tone !== undefined) check.str(line.tone, `${lp}.tone`, 16);
    if (line.enter !== undefined) check.oneOf(line.enter, `${lp}.enter`, LINE_ENTERS);
    if (line.at !== undefined && time(line.at, `${lp}.at`) + 1e-9 < at) check.fail(`${lp}.at`, `is before its headline enters (${at} s)`);
    if (line.count !== undefined) {
      if (typeof line.count === 'object' && line.count !== null) {
        check.obj(line.count, `${lp}.count`, ['from', 'dur'], []);
        if (line.count.from !== undefined) check.num(line.count.from, `${lp}.count.from`, -1e12, 1e12);
        if (line.count.dur !== undefined) check.num(line.count.dur, `${lp}.count.dur`, 0.2, 3);
      } else check.bool(line.count, `${lp}.count`);
      if (line.count && !/\d/.test(text)) check.fail(`${lp}.count`, `counts up the number in its text, and "${text}" has none`);
    }
  });
  const m = headlineMeasure(props);
  m.lines.forEach((line, k) => {
    if (line.width > rect.width * 1.04) check.fail(`${path}.lines[${k}].text`, `"${uiHeadlinePlain(props.lines[k].text)}" at size ${props.lines[k].size ?? 'l'} sets about ${Math.round(line.width)} px wide, wider than its rect (${Math.round(rect.width)} px); shorten it, pick a smaller size or widen the rect`);
  });
  if (m.height > rect.height * 1.04) check.fail(`${path}.lines`, `stack about ${Math.round(m.height)} px tall, taller than their rect (${Math.round(rect.height)} px); raise the rect's height, drop a line or pick smaller sizes`);
}

/** The host every element is painted into: the whole canvas, under the module rect's origin. */
function uiView(model) {
  const {rect, canvas} = model;
  // The painter's images, loaded (and held for) before the first frame that shows them.
  const images = objectImages(model.content.ui[`${model.id}-ui`].elements).map((src) => el('img', null, abs(0, 0, 1, 1, {opacity: 0}), [], {src, alt: ''}));
  return [...images, el('div', `${model.id}-ui`, abs(-rect.x, -rect.y, canvas.width, canvas.height, {overflow: 'visible'}))];
}

/**
 * No root entrance: every element enters on its own. The scene keeps the
 * root's exit (the cut or transition takes it out).
 */
function uiTimeline(model, ops) {
  const root = model.id;
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i];
    if (op.target !== root) continue;
    if ((op.type === 'set' && op.time === model.start) || (op.type === 'tween' && op.start === model.motion.enterStart)) ops.splice(i, 1);
  }
  ops.push({type: 'set', target: root, time: model.start, props: {opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1}});
}

/**
 * The words a viewer has to read in a ui-scene: its headlines (each at its
 * longest state). Panel labels, chips and clip names are glanced at, like a
 * real interface, so the text-hold gate does not count them.
 */
export function uiReadingWords(params) {
  let words = 0;
  const count = (text) => (typeof text === 'string' ? text.split(/\s+/).filter(Boolean).length : 0);
  const walk = (elements) => {
    for (const element of Array.isArray(elements) ? elements : []) {
      if (!element || typeof element !== 'object') continue;
      if (element.kind === 'headline') {
        // A state's words: its text, or its rich lines read together (markup out).
        const read = (state) => (Array.isArray(state?.lines) ? state.lines.map((line) => uiHeadlinePlain(line?.text ?? '')).join(' ') : state?.text);
        const states = [element.props, element.props?.swap, ...(element.beats ?? []).map((beat) => beat?.set)];
        words += Math.max(0, ...states.map((state) => count(read(state))));
      }
      walk(element.children);
    }
  };
  walk(params?.elements);
  return words;
}

export const uiScene = {
  id: 'ui-scene',
  describe: 'An animated interface scene built from tuned UI components (editor timeline, loudness meter, locked tool cards, terminal, search results, card wall, downloads list, comment box, frame ruler, pad grid, scan plane, headlines and chips) and a pixel mascot host that hops in, idles and reacts, each placed with a rect, an entrance time and timed beats, and painted frame by frame. For a reel that explains a tool or a workflow on screen.',
  params: {elements: `[{kind (${UI_KINDS.join(', ')}), rect {x, y, width, height} design px inside the safe zone, at (s), enter (${ENTERS.join(', ')}; headline default focus), out (s, optional), exit (${EXITS.join(', ')}; rack after focus), props {...the component's props}, beats [{at, set {...props}, cue}] (optional), children (window and stack), tilt {x, y, z} deg (optional), z, depth 0–1 (top level; 0 front), flashAt (s or a list), flashTone (white, accent), bleed, cue, moves [{at, rect, tilt, dim 0–1 (how far it fades), duration, ease (${MOVE_EASES.join(', ')})}] (top level: it travels between layouts and stays where it lands), from (the id it shoots out of), becomes (the id it turns into at its out)}] (at most ${MAX_ELEMENTS} in all); a top-level {kind: "stack", arrange (${ARRANGEMENTS.join(', ')}), rect (region, default the stage), at, enter, children [panels without rect, depth or tilt, the first the front hero]} lays its children out as a layered collage`,
    alert: 'the "before" / broken-state colour, #rrggbb (default #ff4b3e)',
    stage: '{tilt deg (look-down, e.g. 8), dolly {x, y design px, scale} (a slow camera move over the scene; far layers move less)} (optional)'},
  events: ['enter', 'beat', 'pose'],
  timing: {...timingRules({rules: ['the first element enters by 0.6 s; a scene that opens on a whip-pan or opens the video enters its hero panel with enter "cut" at 0, so it is built when the move lands', 'every time is seconds from the scene start, inside the scene', 'a child enters no earlier than its parent']}), leadIn: 0},
  variants: ['default'],
  resolve: uiResolve, view: uiView, timeline: uiTimeline
};

export const UI_MODULES = [uiScene];
