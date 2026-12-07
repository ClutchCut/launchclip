// letterbox: black bars that close in for drama and open out again, each change
// eased slow-fast-slow. amount 1 bars the frame down to a 2.39:1 strip's share of a
// landscape frame (each bar 16% of the height); 0 is no bars.
import {lwInOut, lwSpan, rsKeyed} from '../../lib/rimlit.mjs';

export const part = 'letterbox';
export const about = 'Animated letterbox bars keyed by drama.';
export const helpers = [lwInOut, lwSpan, rsKeyed];
export const schema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    keys: {type: 'array', minItems: 1, items: {type: 'object', additionalProperties: false, required: ['at', 'value'], properties: {at: {type: 'number', minimum: 0}, value: {type: 'number', minimum: 0, maximum: 1}}}},
    ease: {type: 'number', minimum: 0.1, maximum: 3},
    backdrop: {type: 'string', pattern: '^#[0-9a-fA-F]{6}$'}
  }
};

export function paint(ctx, f) {
  const p = f.params || {}, W = f.width, H = f.height;
  if (p.backdrop) { ctx.fillStyle = p.backdrop; ctx.fillRect(0, 0, W, H); }
  const bar = rsKeyed(p.keys, f.t, p.ease ?? 0.8, 0) * H * 0.16;
  if (bar <= 0.01) return;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, bar);
  ctx.fillRect(0, H - bar, W, bar);
}
