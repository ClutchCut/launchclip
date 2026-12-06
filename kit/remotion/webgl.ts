// Modules that need WebGL (@remotion/three, three.js) to draw, so an app can
// gate them where WebGL is missing (some headless renderers, low-end players).
// The portable-module rule (docs/DUAL_RENDERER_PLAN.md) keeps kit modules on
// DOM, SVG and CSS 3D transforms; hardware-world and toon-world are the
// exceptions: a plain three.js painter (kit/core/world3d.mjs) that both renderers call, drawn in
// Remotion by catalog/WorldCanvas.tsx. test/remotion_package.test.js fails
// when a kit file imports three.js without listing its modules here.
export const WEBGL_MODULES: readonly string[] = Object.freeze(['hardware-world', 'toon-world']);

export function moduleNeedsWebGL(id: string): boolean {
  return WEBGL_MODULES.includes(id);
}

/** Module ids of a story's scenes that need WebGL (empty when none do). */
export function storyWebGLModules(story: { scenes?: Array<{ module?: string }> }): string[] {
  return [...new Set((story.scenes ?? []).map((scene) => String(scene.module ?? "")).filter(moduleNeedsWebGL))];
}
