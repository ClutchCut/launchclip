// The ui-scene object kinds' props, checked before the painter (ui-objects.mjs)
// sees them. A prop's name may be one of the painter's drawings, an editorial
// object (illustration-objects.mjs) or an icon (icons.mjs): the last two are baked
// to markup here, so the page the painter runs in does not carry the icon set.

import {EDITORIAL_OBJECTS, OBJECT_ASPECT, objectGeometry, objectLook, objectNodes} from './illustration-objects.mjs';
import {ICON_SOLIDS, iconPath, isIcon} from './icons.mjs';
import {UNITLESS} from './catalog-b-view.mjs';
import {uiArtTable} from './ui-objects.mjs';

const ART = Object.freeze(Object.keys(uiArtTable()));
const OBJECT_KINDS = new Set(['post', 'laptop', 'prop', 'token', 'leader']);
// The drawings told in levels (ui-scenery.mjs).
const LEVELLED = new Set(['steps', 'milestones', 'dial', 'burner']);
const STATS = ['likes', 'comments', 'saves', 'shares'];
const kebab = (key) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** A view node (catalog-b-view.mjs) of fixed drawing as markup; text in it is the kit's own. */
function markup(node) {
  const style = Object.entries(node.style ?? {}).map(([k, v]) => `${kebab(k)}:${typeof v === 'number' && !UNITLESS.has(k) ? `${v}px` : v}`).join(';');
  const attrs = Object.entries(node.attrs ?? {}).map(([k, v]) => ` ${/^(viewBox|pathLength)$/.test(k) ? k : kebab(k)}="${v}"`).join('');
  return `<${node.tag}${style ? ` style="${style}"` : ''}${attrs}>${(node.children ?? []).map(markup).join('')}</${node.tag}>`;
}

/** An editorial object's drawing, 400 px wide, in the brand's colours. */
function editorialObject(name, colors) {
  const width = 400, height = Math.round(width / OBJECT_ASPECT[name]), box = {x: 0, y: 0, width, height};
  const {nodes, over} = objectNodes(name, objectGeometry(name, box), objectLook(colors, 1), 'prop', box, name);
  return {view: [width, height], markup: [...nodes, ...over].map(markup).join('')};
}

/** An object kind's props (or a beat's set), checked, with a named icon or illustration baked in; another kind's pass through. */
export function objectProps(check, kind, props, path, colors) {
  if (!OBJECT_KINDS.has(kind)) return props;
  const num = (key, min, max) => { if (props[key] !== undefined) check.num(props[key], `${path}.${key}`, min, max); };
  num('value', 0, 1e12);
  num('to', 0, 1e12);
  num('duration', 0.1, 600);
  if (props.image !== undefined) check.asset(props.image, `${path}.image`);
  if (props.stats !== undefined) {
    check.obj(props.stats, `${path}.stats`, STATS, []);
    for (const key of Object.keys(props.stats)) check.num(props.stats[key], `${path}.stats.${key}`, 0, 1e12);
  }
  if (props.parts !== undefined) {
    if (!Array.isArray(props.parts) || !props.parts.length || props.parts.length > 12) check.fail(`${path}.parts`, 'must be 1–12 parts [{text, tone, label, at}]');
    props.parts.forEach((part, k) => {
      check.obj(part, `${path}.parts[${k}]`, ['text', 'tone', 'label', 'at', 'dropAt'], ['text']);
      if (typeof part.text !== 'string' || !part.text.length || part.text.length > 40) check.fail(`${path}.parts[${k}].text`, 'must be 1–40 characters');
      if (part.label !== undefined) check.str(part.label, `${path}.parts[${k}].label`, 32);
    });
  }
  num('zoom', 0, 1);
  num('faint', 0, 1);
  if (props.levels !== undefined) {
    if (!Array.isArray(props.levels) || !props.levels.length || props.levels.length > 8) check.fail(`${path}.levels`, 'must be 1–8 levels [{text, at, note, noteAt, litAt, tone, size}]');
    props.levels.forEach((level, k) => {
      const at = `${path}.levels[${k}]`;
      check.obj(level, at, ['text', 'at', 'note', 'noteAt', 'litAt', 'tone', 'size'], ['text', ...(['dial', 'milestones'].includes(props.name) ? [] : ['at']), ...(props.name === 'burner' ? ['size'] : [])]);
      check.str(level.text, `${at}.text`, 8);
      if (level.note !== undefined) check.str(level.note, `${at}.note`, 12);
      if (level.tone !== undefined && !/^(ink|muted|accent|alert|#[0-9a-fA-F]{6})$/.test(level.tone)) check.fail(`${at}.tone`, 'must be ink, muted, accent, alert or #rrggbb');
      if (level.size !== undefined) check.num(level.size, `${at}.size`, 0.05, 1);
      for (const key of ['at', 'noteAt', 'litAt']) if (level[key] !== undefined) check.num(level[key], `${at}.${key}`, -60, 600);
      if (k && level.at <= props.levels[k - 1].at) check.fail(`${at}.at`, 'must be after the level before it');
    });
  }
  if (props.travel !== undefined) {
    if (!Array.isArray(props.travel) || props.travel.length < 2 || props.travel.length > 12) check.fail(`${path}.travel`, 'must be 2–12 stops [{at, level}]');
    props.travel.forEach((stop, k) => {
      const at = `${path}.travel[${k}]`;
      check.obj(stop, at, ['at', 'level'], ['at', 'level']);
      check.num(stop.level, `${at}.level`, 0, 8);
      if (check.num(stop.at, `${at}.at`, -60, 600) <= props.travel[k - 1]?.at) check.fail(`${at}.at`, 'must be after the stop before it');
    });
  }
  if (props.points !== undefined) {
    if (!Array.isArray(props.points) || props.points.length < 2 || props.points.length > 60) check.fail(`${path}.points`, 'must be 2–60 percentages');
    props.points.forEach((v, k) => check.num(v, `${path}.points[${k}]`, 0, 100));
  }
  if (props.walkers !== undefined) check.int(props.walkers, `${path}.walkers`, 0, 12);
  if (props.lines !== undefined && !(Array.isArray(props.lines) && props.lines.length && props.lines.length <= 3 && props.lines.every((line) => typeof line === 'string'))) check.fail(`${path}.lines`, 'must be 1–3 lines of text');
  if (props.name === undefined) return props;
  if (ART.includes(props.name)) return props;
  if (kind === 'post') check.fail(`${path}.name`, `must be one of ${ART.join(', ')}, or set image`);
  if (EDITORIAL_OBJECTS.includes(props.name)) return {...props, icon: null, ...editorialObject(props.name, colors)};
  if (!isIcon(props.name)) check.fail(`${path}.name`, `"${props.name}" is not a drawing (${[...ART, ...EDITORIAL_OBJECTS].join(', ')}) or an icon`);
  const line = (d, fill) => `<path d="${d}" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  return {...props, icon: line(iconPath(props.name), 'none') + (ICON_SOLIDS[props.name] ? line(ICON_SOLIDS[props.name], 'currentColor') : '')};
}

/** What an object kind cannot draw without. */
export function objectNeeds(check, kind, props, path) {
  if (kind === 'token' && props.parts === undefined) check.fail(`${path}.props.parts`, 'is required: [{text, tone, label, at}]');
  if (kind === 'leader') check.str(props.text, `${path}.props.text`, 40);
  if ((kind === 'prop' || kind === 'post') && props.name === undefined && props.image === undefined) check.fail(`${path}.props`, `needs a name (${ART.join(', ')}${kind === 'prop' ? `, ${EDITORIAL_OBJECTS.join(', ')} or an icon` : ''}) or an image`);
  if (kind === 'prop' && LEVELLED.has(props.name) && !(props.levels?.length > (props.name === 'milestones' ? 2 : 0))) check.fail(`${path}.props.levels`, `is required: what the ${props.name} shows, [{text, at, note, tone, size}]${props.name === 'milestones' ? ', three or more' : ''}`);
  if (kind === 'prop' && props.name === 'milestones' && props.travel === undefined) check.fail(`${path}.props.travel`, 'is required: the drive, [{at, level}]');
}

/** Every image the scene's elements show, so the page can load them before the first frame. */
export function objectImages(elements) {
  return [...new Set((elements ?? []).flatMap((element) => [element.props.image, ...(element.beats ?? []).map((beat) => beat.set.image), ...objectImages(element.children)]).filter((src) => typeof src === 'string'))];
}
