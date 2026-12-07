// rimlit-shot: one shot of the style, composed from the kit's own modules: the
// low-key set behind, the rim-lit figures on its floor, the blurred foreground
// in front, then the grade (vignette and grain), the letterbox bars and, when
// the shot has one, its freeze-frame moment. The camera drifts slowly and
// never stops, except while time is frozen.
import {lwHash, rsRgba} from '../../lib/rimlit.mjs';

export const part = 'shot';
export const about = 'A shot of the style: set, figures, foreground, grade, letterbox and an optional freeze.';

/** The grade drawn on the frame: a vignette and a fine grain that changes every frame. */
function rsGrade(ctx, W, H, t, amount) {
  const v = ctx.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.35, W / 2, H * 0.48, Math.hypot(W, H) * 0.6);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,' + 0.62 * amount + ')');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  const frame = Math.floor(t * 30);
  for (let i = 0; i < 1600; i++) {
    const x = lwHash(i, frame) * W, y = lwHash(frame, i) * H, light = lwHash(i + frame, 7) > 0.5;
    ctx.fillStyle = light ? 'rgba(255,240,220,' + 0.09 * amount + ')' : 'rgba(0,0,0,' + 0.16 * amount + ')';
    ctx.fillRect(x, y, 3, 3);
  }
}

export const helpers = [lwHash, rsRgba, rsGrade];
const hex = {type: 'string', pattern: '^#[0-9a-fA-F]{6}$'};
export const schema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    set: {type: 'object', description: 'lowkey-set params (place, key, seed, tint)'},
    figures: {type: 'array', description: 'stick-figure figures'},
    camera: {type: 'object', additionalProperties: false, properties: {drift: {type: 'number', minimum: 0, maximum: 80}, push: {type: 'number', minimum: 0, maximum: 0.3}}},
    letterbox: {type: 'object', description: 'letterbox params (keys, ease)'},
    freeze: {type: 'object', description: 'freeze-frame params (at, hold, label, focus)'},
    grade: {type: 'number', minimum: 0, maximum: 1},
    key: {type: 'object', additionalProperties: false, properties: {x: {type: 'number'}, y: {type: 'number'}, color: hex}}
  }
};

export function paint(ctx, f) {
  const p = f.params || {}, M = f.modules, W = f.width, H = f.height;
  const set = p.set || {}, key = p.key || set.key || {x: 0.74, y: 0.3, color: '#ffc36e'}, camera = p.camera || {drift: 24, push: 0.04};
  const draw = (c, t) => {
    M['lowkey-set'](c, {...f, t, params: {...set, key, camera, pass: 'back'}});
    if (p.figures && p.figures.length) M['stick-figure'](c, {...f, t, params: {figures: p.figures, key, camera}});
    M['lowkey-set'](c, {...f, t, params: {...set, key, camera, pass: 'front'}});
  };
  if (p.freeze) M['freeze-frame'](ctx, {...f, params: p.freeze, draw});
  else draw(ctx, f.t);
  rsGrade(ctx, W, H, f.t, p.grade ?? 1);
  if (p.letterbox) M.letterbox(ctx, {...f, params: p.letterbox});
}
