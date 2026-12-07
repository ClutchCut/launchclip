// Kit modules (docs/LEARNED_STYLES_RFC.md §10.0; contract: docs/KIT_CONTRACTS.md,
// "Kit modules"): parts a learned or built style draws itself, kept in the kit
// at template/modules/<name>/. Plain ESM, used by both renderers.
//
// A kit module is one canvas painter, paint(ctx, f), a function of the frame
// alone: f = {t (seconds into the scene), duration, width, height, params,
// brand, modules (the kit's painters by name, so one module can draw another)}.
// The loader (src/kit_modules.js) checks its contracts and puts the kit's
// painters on the story as `kit_modules` ({kit, runtime, modules}), where
// `runtime` is one script that evaluates to {name: paint}. HyperFrames inlines
// that script in the page and Remotion evaluates the same text, so the two
// renderers run the same code on the same canvas.

import { moduleDomId } from './modules.mjs';

export const KIT_MODULES_FIELD = 'kit_modules';

/** The kit module entry a scene names, or null: {hash, part?, about?}. */
export function kitModuleOf(story, scene) {
  const modules = story?.[KIT_MODULES_FIELD]?.modules;
  return modules && typeof scene?.module === 'string' && Object.hasOwn(modules, scene.module) ? modules[scene.module] : null;
}

/**
 * The runtime script for painters [{name, source}], where `source` is the
 * module's code (its helper functions, then `function paint(ctx, f)`). Each
 * module gets its own scope, so helpers of the same name in two modules do not clash.
 */
export function kitRuntime(painters) {
  const body = painters.map(({ name, source }) => `M[${JSON.stringify(name)}] = (function () {\n${source}\nreturn paint;\n})();`).join('\n');
  return `(function () {\nvar M = {};\n${body}\nreturn M;\n})()`;
}

/** Evaluate a runtime script to {name: paint}. The same text both renderers run. */
export function kitPainters(runtime) {
  // eslint-disable-next-line no-new-func
  return new Function(`return ${runtime};`)();
}

/** The frame a painter gets at scene time t. */
export function kitFrame(model, painters, t) {
  return { t, duration: model.duration, width: model.canvas.width, height: model.canvas.height, params: model.content.params, brand: model.content.brand, modules: painters };
}

/** The model of a kit scene: a full-canvas layer its painter draws in, shaped like a custom scene's. */
export function kitModel(scene, story, { end, track } = {}) {
  const width = Number(story?.format?.width ?? 1080), height = Number(story?.format?.height ?? 1920);
  const start = Number(scene.start ?? 0), finish = Number(end ?? scene.end ?? start + 1);
  const duration = Math.round((finish - start) * 1e6) / 1e6;
  const rect = { x: 0, y: 0, width, height };
  const still = { opacity: 1, x: 0, y: 0, scale: 1 };
  return {
    id: moduleDomId(scene.id), module: scene.module, sceneId: scene.id, kit: story?.[KIT_MODULES_FIELD]?.kit ?? null, canvas: { width, height }, start, duration, end: finish, rect, track,
    motion: { enterStart: start, enterEnd: start, exitStart: finish, end: finish, enterFrom: still, exitTo: still, enterEase: 'none', exitEase: 'none' },
    content: { params: scene.params ?? {}, brand: { colors: story?.brand?.colors ?? {} } }, events: [],
    // The painter owns its motion: no hold drift on top of it.
    layout: { canvas: { width, height }, rect, role: 'kit', drift: false, motion: { enterEnd: start, exitStart: finish, end: finish } },
    hidesCaptions: Boolean(scene.params?.hidesCaptions)
  };
}
