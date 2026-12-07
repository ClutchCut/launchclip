// HyperFrames form of a kit module (kit/core/kit-modules.mjs; docs/KIT_CONTRACTS.md,
// "Kit modules"): a full-canvas <canvas> and, as for the catalogue's paint plans
// (catalog-h.mjs paintMotion), a proxy tween over the scene whose onUpdate calls
// the kit's painter at the timeline's time. The kit's runtime is inlined once a page.
import { kitFrame } from '../core/kit-modules.mjs';

const num = (value) => String(Math.round(Number(value) * 1e4) / 1e4);
const js = (value) => JSON.stringify(value ?? null).replace(/</g, '\\u003c');

/** Model + the story's kit_modules → {html, css, motion, events, layout}, the shape every emitter returns. */
export function emitKitModule(model, kit) {
  const canvasId = `lc-kit-${model.id}`;
  const html = `<section id="${model.id}" class="clip lc-kit" data-start="${num(model.start)}" data-duration="${num(model.duration)}" data-track-index="${model.track ?? 2}" data-launchclip-kit="${model.module}" style="position:absolute;left:0;top:0;width:${model.canvas.width}px;height:${model.canvas.height}px;overflow:hidden"><canvas id="${canvasId}" width="${model.canvas.width}" height="${model.canvas.height}" style="position:absolute;left:0;top:0;width:100%;height:100%"></canvas></section>`;
  // The same frame object Remotion builds (kitFrame), with t from the timeline.
  const frame = kitFrame(model, null, 0);
  const motion = `window.lcKitModules = window.lcKitModules || ${kit.runtime};
(function () {
  var c2 = document.getElementById(${js(canvasId)}).getContext('2d'), M = window.lcKitModules, base = ${js(frame)}, clock = {t: ${num(model.start)}};
  base.modules = M;
  function paint() { var f = Object.assign({}, base, {t: clock.t - ${num(model.start)}}); c2.reset(); M[${js(model.module)}](c2, f); }
  paint();
  tl.fromTo(clock, {t: ${num(model.start)}}, {t: ${num(model.end)}, duration: ${num(model.duration)}, ease: 'none', immediateRender: false, onUpdate: paint}, ${num(model.start)});
})();`;
  return { html, css: '', motion, events: [], layout: model.layout };
}
