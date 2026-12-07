// lowkey-set: a low-key, flat-shaded set lit by one visible key light, in
// parallax depth layers (far skyline, a mid layer holding the light, the floor,
// a blurred near foreground) under a slow camera drift. Drawn in code.
import {lwHash, lwInOut, lwSpan, rsCamera, rsParallax, rsRgba} from '../../lib/rimlit.mjs';

export const part = 'set';
export const about = 'Low-key set: one visible key light (lamp or window), haze, a light pool, parallax layers and a blurred foreground.';
export const helpers = [lwHash, lwInOut, lwSpan, rsCamera, rsParallax, rsRgba];

export const schema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    place: {enum: ['street', 'room'], description: 'street: skyline and a lamp post; room: a back wall and a window'},
    key: {type: 'object', additionalProperties: false, properties: {x: {type: 'number', minimum: 0, maximum: 1}, y: {type: 'number', minimum: 0, maximum: 1}, color: {type: 'string', pattern: '^#[0-9a-fA-F]{6}$'}}},
    camera: {type: 'object', additionalProperties: false, properties: {drift: {type: 'number', minimum: 0, maximum: 80}, push: {type: 'number', minimum: 0, maximum: 0.3}}},
    seed: {type: 'integer', minimum: 0, maximum: 9999},
    pass: {enum: ['all', 'back', 'front']},
    tint: {type: 'string', pattern: '^#[0-9a-fA-F]{6}$'}
  }
};

export function paint(ctx, f) {
  const p = f.params || {}, W = f.width, H = f.height;
  const key = {x: 0.74, y: 0.3, color: '#ffc36e', ...(p.key || {})};
  const tint = p.tint || '#1c1828', seed = p.seed || 0, pass = p.pass || 'all';
  const cam = rsCamera(p, f.t, f.duration);
  const horizon = 0.66;
  const at = (x, y, d) => rsParallax(x, y, d, cam, W, H);
  if (pass !== 'front') {
    // Sky or back wall: near-black at the top into the set's tint at the horizon.
    const sky = ctx.createLinearGradient(0, 0, 0, H * horizon);
    sky.addColorStop(0, '#07060b');
    sky.addColorStop(1, tint);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    const k = at(key.x, key.y, 0.6);
    // Haze around the light, before anything stands in front of it.
    const haze = ctx.createRadialGradient(k.x, k.y, 0, k.x, k.y, W * 0.75);
    haze.addColorStop(0, rsRgba(key.color, 0.28));
    haze.addColorStop(0.35, rsRgba(key.color, 0.08));
    haze.addColorStop(1, rsRgba(key.color, 0));
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, W, H);
    // Far layer: a skyline (street) or wall panels (room), flat dark mid-tones.
    if ((p.place || 'street') === 'street') {
      for (let i = -3; i < 14; i++) {
        const w = 0.11 + lwHash(i, seed) * 0.1, h = 0.1 + lwHash(seed, i) * 0.22;
        const a = at(i * 0.125, horizon - h, 0.25), b = at(i * 0.125 + w, horizon + 0.01, 0.25);
        ctx.fillStyle = i % 2 ? '#15121d' : '#191523';
        ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
        // A few lit windows, warm and dim.
        for (let j = 0; j < 4; j++) {
          if (lwHash(i * 7 + j, seed + 3) < 0.72) continue;
          const wx = a.x + (b.x - a.x) * (0.2 + 0.2 * (j % 3)), wy = a.y + (b.y - a.y) * (0.15 + 0.18 * j);
          ctx.fillStyle = rsRgba(key.color, 0.22);
          ctx.fillRect(wx, wy, 10 * a.z, 14 * a.z);
        }
      }
    } else {
      for (let i = -2; i < 10; i++) {
        const a = at(i * 0.18, 0.08, 0.25), b = at(i * 0.18 + 0.172, horizon, 0.25);
        ctx.fillStyle = i % 2 ? '#1a1623' : '#1d1927';
        ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      }
    }
    // Floor: the set's tint into black toward the lens.
    const floorTop = at(0, horizon, 1).y;
    const floor = ctx.createLinearGradient(0, floorTop, 0, H);
    floor.addColorStop(0, '#1b1725');
    floor.addColorStop(1, '#09080d');
    ctx.fillStyle = floor;
    ctx.fillRect(0, floorTop, W, H - floorTop);
    // The light's pool on the floor, below the light at the mid layer's depth.
    const pool = at(key.x, 0.8, 0.6);
    ctx.save();
    ctx.translate(pool.x, pool.y);
    ctx.scale(1, 0.24);
    const pg = ctx.createRadialGradient(0, 0, 0, 0, 0, W * 0.42);
    pg.addColorStop(0, rsRgba(key.color, 0.42));
    pg.addColorStop(0.5, rsRgba(key.color, 0.12));
    pg.addColorStop(1, rsRgba(key.color, 0));
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(0, 0, W * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Mid layer: what holds the key light, drawn flat.
    ctx.fillStyle = '#0c0a11';
    ctx.strokeStyle = '#0c0a11';
    ctx.lineCap = 'round';
    if ((p.place || 'street') === 'street') {
      const top = at(key.x + 0.02, key.y - 0.012, 0.6), foot = at(key.x + 0.02, 0.8, 0.6);
      ctx.lineWidth = 16 * top.z;
      ctx.beginPath();
      ctx.moveTo(foot.x, foot.y);
      ctx.lineTo(top.x, top.y);
      ctx.quadraticCurveTo(top.x, top.y - 40 * top.z, k.x - 10 * top.z, k.y - 28 * top.z);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(k.x, k.y - 14 * top.z, 46 * top.z, 22 * top.z, 0, Math.PI, 0);
      ctx.fill();
    } else {
      // The window is the light: a bright pane with its bars.
      const a = at(key.x - 0.09, key.y - 0.1, 0.6), b = at(key.x + 0.09, key.y + 0.1, 0.6);
      ctx.fillStyle = rsRgba(key.color, 0.85);
      ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.fillStyle = '#0c0a11';
      ctx.fillRect((a.x + b.x) / 2 - 6 * a.z, a.y, 12 * a.z, b.y - a.y);
      ctx.fillRect(a.x, (a.y + b.y) / 2 - 6 * a.z, b.x - a.x, 12 * a.z);
    }
    // The cone of light from the source to the floor, added on.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const cone = ctx.createLinearGradient(0, k.y, 0, pool.y);
    cone.addColorStop(0, rsRgba(key.color, 0.2));
    cone.addColorStop(1, rsRgba(key.color, 0));
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(k.x - 30 * k.z, k.y);
    ctx.lineTo(k.x + 30 * k.z, k.y);
    ctx.lineTo(pool.x + W * 0.3, pool.y);
    ctx.lineTo(pool.x - W * 0.3, pool.y);
    ctx.closePath();
    ctx.fill();
    // Dust in the light, drifting up slowly: positions are functions of t alone.
    for (let i = 0; i < 26; i++) {
      const u = (lwHash(i, seed + 9) + f.t * (0.012 + 0.01 * lwHash(seed, i))) % 1;
      const y = pool.y - (pool.y - k.y) * u, spread = (y - k.y) / Math.max(1, pool.y - k.y);
      const x = k.x + (lwHash(i + 40, seed) - 0.5) * W * 0.5 * spread + Math.sin(f.t * 0.6 + i) * 6;
      ctx.fillStyle = rsRgba(key.color, 0.35 * Math.sin(Math.PI * u));
      ctx.beginPath();
      ctx.arc(x, y, 2.2 + 1.6 * lwHash(i, 2), 0, Math.PI * 2);
      ctx.fill();
    }
    // The source itself: a bright core and its bloom.
    const bloom = ctx.createRadialGradient(k.x, k.y, 0, k.x, k.y, W * 0.16);
    bloom.addColorStop(0, rsRgba('#fff6e6', 1));
    bloom.addColorStop(0.08, rsRgba(key.color, 0.9));
    bloom.addColorStop(0.3, rsRgba(key.color, 0.25));
    bloom.addColorStop(1, rsRgba(key.color, 0));
    ctx.fillStyle = bloom;
    ctx.fillRect(k.x - W * 0.16, k.y - W * 0.16, W * 0.32, W * 0.32);
    ctx.restore();
  }
  if (pass !== 'back') {
    // Near foreground, out of focus: dark leaves at the bottom corner and a post at the edge.
    ctx.save();
    ctx.filter = 'blur(' + Math.round(16 * W / 1080) + 'px)';
    ctx.fillStyle = '#040306';
    for (let i = 0; i < 7; i++) {
      const c = at(-0.06 + 0.07 * i, 1.0 - 0.035 * Math.sin(i * 1.7), 1.7);
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, (90 + 40 * lwHash(i, seed)) * c.z, (150 + 60 * lwHash(seed, i)) * c.z, 0.5 - i * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    const post = at(1.04, 0, 1.7);
    ctx.fillRect(post.x - 40 * post.z, 0, 80 * post.z, H);
    ctx.restore();
  }
}
