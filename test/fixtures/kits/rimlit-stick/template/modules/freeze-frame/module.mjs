// freeze-frame: a time-stop moment. At `at` the picture holds still for `hold`
// seconds: a soft flash, the colour drains to a cool grey, a ring opens from
// the subject and a small tag names the moment; then the colour returns and
// time runs on. Another module hands it the picture as f.draw(ctx, t); alone,
// it draws its treatment over a plain backdrop.
import {lwInOut, lwSpan, rsRgba} from '../../lib/rimlit.mjs';

export const part = 'freeze';
export const about = 'Freeze-frame time-stop: flash, drained colour, a ring from the subject and a tag.';

/** Content time under a freeze: running, held at `at` for `hold` seconds, then running on from where it stopped. */
function ffTime(t, fr) {
  const at = fr.at ?? 1, hold = fr.hold ?? 1;
  return t < at ? t : t < at + hold ? at : t - hold;
}

export const helpers = [lwInOut, lwSpan, rsRgba, ffTime];
export const schema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    at: {type: 'number', minimum: 0},
    hold: {type: 'number', minimum: 0.2, maximum: 4},
    label: {type: 'string', maxLength: 24},
    focus: {type: 'object', additionalProperties: false, properties: {x: {type: 'number', minimum: 0, maximum: 1}, y: {type: 'number', minimum: 0, maximum: 1}}},
    backdrop: {type: 'string', pattern: '^#[0-9a-fA-F]{6}$'}
  }
};

export function paint(ctx, f) {
  const p = f.params || {}, W = f.width, H = f.height, at = p.at ?? 1, hold = p.hold ?? 1, t = f.t;
  if (typeof f.draw === 'function') f.draw(ctx, ffTime(t, p));
  else { ctx.fillStyle = p.backdrop || '#2a2433'; ctx.fillRect(0, 0, W, H); }
  if (t < at || t > at + hold + 0.3) return;
  // How frozen the picture is: in fast, out over the last 0.3 s.
  const amount = t < at + hold ? lwInOut(lwSpan(t, at, 0.12)) : 1 - lwInOut(lwSpan(t, at + hold, 0.3));
  ctx.save();
  ctx.globalAlpha = 0.9 * amount;
  ctx.globalCompositeOperation = 'saturation';
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.16 * amount;
  ctx.globalCompositeOperation = 'color';
  ctx.fillStyle = '#7d9bd6';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  // The flash as it stops, eased out.
  const flash = 1 - lwInOut(lwSpan(t, at, 0.35));
  if (flash > 0) { ctx.fillStyle = 'rgba(255,250,240,' + 0.32 * flash + ')'; ctx.fillRect(0, 0, W, H); }
  // A ring opening from the subject.
  const focus = p.focus || {x: 0.5, y: 0.55}, ring = lwInOut(lwSpan(t, at, 0.7));
  ctx.strokeStyle = 'rgba(244,241,234,' + 0.7 * (1 - ring) * amount + ')';
  ctx.lineWidth = 6 * W / 1080;
  ctx.beginPath();
  ctx.arc(focus.x * W, focus.y * H, W * (0.08 + 0.55 * ring), 0, Math.PI * 2);
  ctx.stroke();
  // A thin inset frame and the tag, while it holds.
  ctx.strokeStyle = 'rgba(244,241,234,' + 0.55 * amount + ')';
  ctx.lineWidth = 4 * W / 1080;
  ctx.strokeRect(W * 0.04, H * 0.2, W * 0.92, H * 0.6);
  if (p.label) {
    ctx.fillStyle = 'rgba(244,241,234,' + amount + ')';
    ctx.fillRect(W * 0.04, H * 0.2 - 64 * W / 1080, Math.min(W * 0.92, (p.label.length * 30 + 48) * W / 1080), 64 * W / 1080);
    ctx.fillStyle = 'rgba(12,10,17,' + amount + ')';
    // shortcut: the browser's own sans-serif (same Chromium for both renderers); a bundled face when kit modules get the fonts.
    ctx.font = 'bold ' + Math.round(40 * W / 1080) + 'px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.label.toUpperCase(), W * 0.04 + 24 * W / 1080, H * 0.2 - 32 * W / 1080);
  }
}
