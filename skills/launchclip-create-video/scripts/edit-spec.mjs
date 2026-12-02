// Editing styles (docs/FORMATS_CATALOGUE_RFC.md §4.2): the binding edit spec of
// an editing style (kit/layouts/<id>.json `edit`), and how it reaches a story.
// Plain ESM, no imports: the loader (src/editing_style.js) reads the file.
//
//   story.editing_style = "motion-graphics"     the editing style, by id
//   story.energy        = "high" | "balanced" | "calm"   (default: the spec's own)
//
// applyEditingStyle(story, layout) fills what the story leaves open, the way a
// style pack fills colours: motion grammar, feel, camera, background, sound
// and the footage layout. A grammar outside the style's allowed range is
// replaced. It stamps story.meta.edit (the spec at the story's energy), which
// the pace and edit gates read, so an agent cannot leave the cadence out.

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

/** The spec's numbers at an energy: {id, energy, pace, busyness, motion, sound}, or null without an edit block. */
export function editSpec(layout, energy) {
  const edit = layout?.edit;
  if (!isObject(edit)) return null;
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
  return { id: layout.id, energy: level, pace, busyness: { ...(edit.busyness ?? {}) }, motion: { ...(edit.motion ?? {}) }, sound: { ...(edit.sound ?? {}) }, render: { ...(edit.render ?? {}) }, ...(typeof edit.profile === 'string' ? { profile: edit.profile } : {}), ...modules };
}

/**
 * The story with its editing style applied: {story, applied: [what was filled
 * or replaced]}. Never overrides what the story sets, except a grammar the
 * style does not allow.
 */
export function applyEditingStyle(story, layout) {
  const spec = editSpec(layout, story?.energy);
  if (!spec) return { story, applied: [] };
  const out = structuredClone(story);
  const applied = [];
  const fill = (owner, key, value, label) => {
    if (value === undefined || value === null || owner[key] !== undefined) return;
    owner[key] = value; applied.push(label);
  };
  const { motion, busyness, sound } = spec;

  out.motion = isObject(out.motion) ? out.motion : {};
  const allowed = Array.isArray(motion.grammars) && motion.grammars.length ? motion.grammars : null;
  const grammar = typeof out.motion.grammar === 'string' ? out.motion.grammar : out.motion.grammar?.base;
  if (grammar && allowed && !allowed.includes(grammar) && motion.grammar) {
    out.motion.grammar = motion.grammar; applied.push(`motion.grammar (${grammar} is not one this editing style uses)`);
  } else fill(out.motion, 'grammar', motion.grammar, 'motion.grammar');
  fill(out.motion, 'feel', motion.feel, 'motion.feel');
  if (motion.camera) {
    out.camera = isObject(out.camera) ? out.camera : {};
    fill(out.camera, 'mode', motion.camera, 'camera.mode');
  }
  if (busyness.background && out.background === undefined && out.lane !== 'footage') { out.background = { kind: busyness.background }; applied.push('background'); }
  if (layout.footage_layout && out.layout === undefined && out.base) { out.layout = layout.footage_layout; applied.push('layout'); }

  const density = sound.sfx in SFX_DENSITY ? SFX_DENSITY[sound.sfx] : sound.sfx_density;
  if (density !== undefined || sound.music || sound.palette) {
    out.audio = isObject(out.audio) ? out.audio : {};
    out.audio.sound = isObject(out.audio.sound) ? out.audio.sound : {};
    fill(out.audio.sound, 'sfx_density', density, 'audio.sound.sfx_density');
    fill(out.audio.sound, 'palette', sound.palette, 'audio.sound.palette');
    if (sound.music && out.audio.sound.music === undefined) { out.audio.sound.music = { genre: sound.music }; applied.push('audio.sound.music'); }
  }

  out.meta = { ...(isObject(out.meta) ? out.meta : {}), edit: spec };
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
