// Editing styles (docs/FORMATS_CATALOGUE_RFC.md §4.2): the binding edit spec of
// an editing style (kit/layouts/<id>.json `edit`), and how it reaches a story.
// Plain ESM: the loader (src/editing_style.js) reads the file.
//
//   story.editing_style = "motion-graphics"     the editing style, by id
//   story.energy        = "high" | "balanced" | "calm"   (default: the spec's own)
//
// A long-form story (LONG_FORM_SECONDS and up, or the youtube-long-form
// profile) keeps the style's look but not its short-form cadence: no pace,
// render bands or profile of its own (the long-form band and profile hold
// it), no automatic zoom kicks, sound on accents.
//
// applyEditingStyle(story, layout) fills what the story leaves open, the way a
// style pack fills colours: motion grammar, feel, camera, background, sound
// and the footage layout. A grammar outside the style's allowed range is
// replaced. It stamps story.meta.edit (the spec at the story's energy), which
// the pace and edit gates read, so an agent cannot leave the cadence out.

import { LONG_FORM_SECONDS } from './long-form.mjs';

export const ENERGY_LEVELS = Object.freeze(['calm', 'balanced', 'high']);

// How a lower energy loosens the high (short-form) numbers.
const ENERGY_SCALE = Object.freeze({
  high: { rate: 1, seconds: 1, hook: 0 },
  balanced: { rate: 0.75, seconds: 1.35, hook: 1 },
  calm: { rate: 0.5, seconds: 1.8, hook: 2 }
});

const SFX_DENSITY = Object.freeze({ 'every-hit': 'high', accents: 'normal', none: 0 });

const round = (value) => Math.round(value * 100) / 100;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Whether a story is long form: the edit specs' short-form numbers do not hold it. */
export const isLongFormStory = (story) => story?.profile === 'youtube-long-form' || Number(story?.format?.duration) >= LONG_FORM_SECONDS;

// No automatic kicks: a punch every second or two reads as a Short over minutes.
const noKicks = (feel) => (typeof feel === 'string' ? { preset: feel, kicks: false } : isObject(feel) ? { ...feel, kicks: false } : feel);

// live_base: the style's footage moves on its own the whole time (a screen recording with its zooms baked in), so the plan's pace and hold gates leave it to the render.
// as_filmed: the recording is the whole video, so the gates ask for no direction map, graphics or cutaways.
const liveBase = (edit) => ({ ...(edit.live_base === true ? { live_base: true } : {}), ...(edit.as_filmed === true ? { as_filmed: true } : {}) });

/** The spec's numbers at an energy: {id, energy, pace, busyness, motion, sound}, or null without an edit block. longForm: see isLongFormStory. */
export function editSpec(layout, energy, { longForm = false } = {}) {
  const edit = layout?.edit;
  if (!isObject(edit)) return null;
  if (longForm) {
    const motion = { ...(edit.motion ?? {}), feel: noKicks(edit.motion?.feel), ...(Array.isArray(edit.motion?.treatments) ? { treatments: edit.motion.treatments.map((treatment) => ({ ...treatment, feel: noKicks(treatment.feel) })) } : {}) };
    const sound = { ...(edit.sound ?? {}), ...(edit.sound?.sfx === 'every-hit' ? { sfx: 'accents' } : {}) };
    return { id: layout.id, energy: 'calm', long_form: true, pace: {}, busyness: { ...(edit.busyness ?? {}) }, motion, sound, render: {}, ...liveBase(edit), ...(Array.isArray(layout.scene_modules) && layout.scene_modules.length ? { scene_modules: [...layout.scene_modules] } : {}) };
  }
  const level = ENERGY_LEVELS.includes(energy) ? energy : ENERGY_LEVELS.includes(edit.energy) ? edit.energy : 'high';
  const scale = ENERGY_SCALE[level];
  const pace = { ...(edit.pace ?? {}) };
  if (isObject(pace.per_min)) pace.per_min = Object.fromEntries(Object.entries(pace.per_min).map(([key, value]) => [key, round(Number(value) * scale.rate)]));
  for (const key of ['hook_window', 'gap_warn', 'gap_fail', 'max_still']) if (Number.isFinite(pace[key])) pace[key] = round(pace[key] * scale.seconds);
  if (Number.isFinite(pace.hook_events)) pace.hook_events = Math.max(1, pace.hook_events - scale.hook);
  // render: bands measured from the rendered pixels (still share, longest still, camera moves, big changes), read by the render's motion gate.
  // scene_modules: the scene a style is built on (Notes presenter's page, Reaction's clip); the edit gate asks for one.
  const modules = Array.isArray(layout.scene_modules) && layout.scene_modules.length ? { scene_modules: [...layout.scene_modules] } : {};
  // profile: the cadence profile the style's stories are gated against, where automatic choice would pick another.
  return { id: layout.id, energy: level, pace, busyness: { ...(edit.busyness ?? {}) }, motion: { ...(edit.motion ?? {}) }, sound: { ...(edit.sound ?? {}) }, render: { ...(edit.render ?? {}) }, ...(typeof edit.profile === 'string' ? { profile: edit.profile } : {}), ...liveBase(edit), ...modules };
}

// Looks: busyness.background may list several moving backgrounds,
// motion.treatments several camera treatments ({name, feel, camera?}) and
// sound.music several genres, so a style's videos do not all look and sound alike. One of each is picked per video from
// the story's seed or title; a batch passes the looks its last few videos
// used (recent) and gets another. story.meta.look pins a pick by name.
const hash = (text) => { let h = 2166136261; for (const ch of String(text)) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; return h; };
const pick = (list, key, recent = [], pinned) => {
  if (!Array.isArray(list)) return list ?? undefined;
  const named = list.find((item) => (item?.name ?? item) === pinned);
  if (named !== undefined) return named;
  const fresh = list.filter((item) => !recent.includes(item?.name ?? item));
  const pool = fresh.length ? fresh : list;
  return pool[hash(key) % pool.length];
};

/** {background?, treatment?, music?}: the editing style's look for this story. recent = {background: [kinds], treatment: [names], music: [genres]} to skip. */
export function chooseLook(layout, story, recent = {}) {
  const edit = isLongFormStory(story) ? editSpec(layout, null, { longForm: true }) ?? {} : isObject(layout?.edit) ? layout.edit : {};
  const key = `${story?.seed ?? ''}|${story?.title ?? ''}`;
  const pinned = isObject(story?.meta?.look) ? story.meta.look : {};
  const background = pick(edit.busyness?.background, `${key}|background`, recent.background, pinned.background);
  const treatment = pick(edit.motion?.treatments, `${key}|treatment`, recent.treatment, pinned.treatment);
  const music = pick(edit.sound?.music, `${key}|music`, recent.music, pinned.music);
  return { ...(background ? { background } : {}), ...(isObject(treatment) ? { treatment } : {}), ...(music ? { music } : {}) };
}

/**
 * The story with its editing style applied: {story, applied: [what was filled
 * or replaced]}. Never overrides what the story sets, except a grammar the
 * style does not allow.
 */
export function applyEditingStyle(story, layout, { recent } = {}) {
  const spec = editSpec(layout, story?.energy, { longForm: isLongFormStory(story) });
  if (!spec) return { story, applied: [] };
  const out = structuredClone(story);
  const applied = [];
  const fill = (owner, key, value, label) => {
    if (value === undefined || value === null || owner[key] !== undefined) return;
    owner[key] = value; applied.push(label);
  };
  // The spec's motion is binding: it wins over what a style pack filled (a seeded
  // calm look's world camera left a short mostly still), never over the story's own.
  const styled = new Set(Array.isArray(story?.meta?.style?.applied) ? story.meta.style.applied : []);
  const motionFill = (owner, key, value, label) => {
    if (styled.has(label) && value !== undefined && value !== null && JSON.stringify(owner[key]) !== JSON.stringify(value)) { owner[key] = value; applied.push(`${label} (over the style's)`); }
    else fill(owner, key, value, label);
  };
  const { motion, busyness, sound } = spec;
  const look = chooseLook(layout, story, recent);

  out.motion = isObject(out.motion) ? out.motion : {};
  const allowed = Array.isArray(motion.grammars) && motion.grammars.length ? motion.grammars : null;
  const grammar = typeof out.motion.grammar === 'string' ? out.motion.grammar : out.motion.grammar?.base;
  if (grammar && allowed && !allowed.includes(grammar) && motion.grammar) {
    out.motion.grammar = motion.grammar; applied.push(`motion.grammar (${grammar} is not one this editing style uses)`);
  } else fill(out.motion, 'grammar', motion.grammar, 'motion.grammar');
  motionFill(out.motion, 'feel', look.treatment?.feel ?? motion.feel, 'motion.feel');
  const camera = look.treatment?.camera ?? motion.camera;
  if (camera) {
    out.camera = isObject(out.camera) ? out.camera : {};
    motionFill(out.camera, 'mode', camera, 'camera.mode');
  }
  if (look.background && out.background === undefined && out.lane !== 'footage') { out.background = { kind: look.background }; applied.push('background'); }
  if (layout.footage_layout && out.layout === undefined && out.base) { out.layout = layout.footage_layout; applied.push('layout'); }

  const density = sound.sfx in SFX_DENSITY ? SFX_DENSITY[sound.sfx] : sound.sfx_density;
  if (density !== undefined || look.music || sound.palette) {
    out.audio = isObject(out.audio) ? out.audio : {};
    out.audio.sound = isObject(out.audio.sound) ? out.audio.sound : {};
    fill(out.audio.sound, 'sfx_density', density, 'audio.sound.sfx_density');
    fill(out.audio.sound, 'palette', sound.palette, 'audio.sound.palette');
    if (look.music && out.audio.sound.music === undefined) { out.audio.sound.music = { genre: look.music }; applied.push('audio.sound.music'); }
  }

  // What this video ended up with, so a batch can skip it next time.
  const genre = out.audio?.sound?.music?.genre;
  const names = { ...(out.background?.kind ? { background: out.background.kind } : {}), ...(look.treatment && out.motion.feel === look.treatment.feel ? { treatment: look.treatment.name } : {}), ...(typeof genre === 'string' ? { music: genre } : {}) };
  out.meta = { ...(isObject(out.meta) ? out.meta : {}), ...(Object.keys(names).length ? { look: names } : {}), edit: spec };
  return { story: out, applied };
}

/**
 * The edit gate's findings, from the plan: {rule, severity, detail}. The spec
 * is binding, so a story that drifts from it is told where.
 *   grammar     (error)   a grammar the editing style does not allow
 *   transition  (warning) a scene transition outside the style's set
 *   sound       (warning) no sound effects in a style that hits on every beat
 *   scene-module (error)  none of the scenes the style is built on (scene_modules)
 */
export function editFindings(resolved) {
  const spec = resolved?.meta?.edit;
  if (!isObject(spec)) return [];
  const findings = [];
  const allowed = spec.motion?.grammars;
  const grammar = typeof resolved.motion?.grammar === 'string' ? resolved.motion.grammar : resolved.motion?.grammar?.base;
  if (Array.isArray(allowed) && allowed.length && grammar && !allowed.includes(grammar)) findings.push({ rule: 'grammar', severity: 'error', detail: `motion.grammar ${grammar} is not one ${spec.id} uses (${allowed.join(', ')})` });
  const transitions = spec.motion?.transitions;
  if (Array.isArray(transitions) && transitions.length) {
    const off = [...new Set((resolved.scenes ?? []).map((scene) => scene?.in?.type).filter((type) => type && type !== 'cut' && !transitions.includes(type)))];
    if (off.length) findings.push({ rule: 'transition', severity: 'warning', detail: `${off.join(', ')} ${off.length === 1 ? 'is' : 'are'} outside ${spec.id}'s transitions (${transitions.join(', ')})` });
  }
  const needs = spec.scene_modules;
  if (Array.isArray(needs) && needs.length && !(resolved.scenes ?? []).some((scene) => needs.includes(scene?.module))) findings.push({ rule: 'scene-module', severity: 'error', detail: `${spec.id} is built on a ${needs.join(' or ')} scene; this story has none` });
  if (spec.sound?.sfx === 'every-hit' && resolved.audio?.sound?.sfx_density === 0) findings.push({ rule: 'sound', severity: 'warning', detail: `${spec.id} puts a sound on every hit; this story turns sound effects off` });
  return findings;
}
