// stick-figure: rim-lit black stick figures. A round head and round-capped
// limbs, each limb one smooth curve (no visible hinge); a rim of the key
// light's colour on the side facing the light; the far limbs a dark
// purple-grey; a minimal white face; one signature colour item each. Poses
// blend and walks move slow-fast-slow, the legs stepping by the distance
// covered, so nothing slides, squashes or jitters.
import {lwHash, lwInOut, lwSpan, rsCamera, rsParallax, rsRgba} from '../../lib/rimlit.mjs';

export const part = 'figure';
export const about = 'Rim-lit stick figures with poses (stand, wave, point, think, shrug, cheer, look-up), walks and blinks.';

const POSE_NAMES = ['stand', 'wave', 'point', 'think', 'shrug', 'cheer', 'look-up'];
const hex = {type: 'string', pattern: '^#[0-9a-fA-F]{6}$'};
export const schema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    figures: {
      type: 'array', minItems: 1, maxItems: 4,
      items: {
        type: 'object', additionalProperties: false, required: ['x'],
        properties: {
          id: {type: 'string'},
          x: {type: 'number', minimum: -0.5, maximum: 1.5, description: 'where it stands, as a fraction of the frame width'},
          floor: {type: 'number', minimum: 0.5, maximum: 1},
          scale: {type: 'number', minimum: 0.3, maximum: 2},
          facing: {enum: [-1, 1]},
          item: {type: 'object', additionalProperties: false, properties: {kind: {enum: ['scarf', 'cap', 'none']}, color: hex}},
          poses: {type: 'array', items: {type: 'object', additionalProperties: false, required: ['at', 'pose'], properties: {at: {type: 'number', minimum: 0}, pose: {enum: POSE_NAMES}}}},
          walks: {type: 'array', items: {type: 'object', additionalProperties: false, required: ['from', 'to', 'x'], properties: {from: {type: 'number', minimum: 0}, to: {type: 'number', minimum: 0}, x: {type: 'number', minimum: -0.5, maximum: 1.5}}}},
          lines: {type: 'array', items: {type: 'object', additionalProperties: false, required: ['from', 'to', 'text'], properties: {from: {type: 'number', minimum: 0}, to: {type: 'number', minimum: 0}, text: {type: 'string', maxLength: 200}}}},
          turns: {type: 'array', items: {type: 'object', additionalProperties: false, required: ['at', 'facing'], properties: {at: {type: 'number', minimum: 0}, facing: {enum: [-1, 1]}}}}
        }
      }
    },
    key: {type: 'object', additionalProperties: false, properties: {x: {type: 'number'}, y: {type: 'number'}, color: hex}},
    camera: {type: 'object', additionalProperties: false, properties: {drift: {type: 'number', minimum: 0, maximum: 80}, push: {type: 'number', minimum: 0, maximum: 0.3}}},
    backdrop: hex
  }
};

/** A pose's limb angles (radians from hanging straight down, positive toward the way it faces): [upper, lower] per limb, plus the head's tilt and the shoulders' lift. */
function sfPose(name) {
  const P = {
    stand: {an: [0.16, 0.12], af: [-0.14, 0.1], ln: [0.07, -0.02], lf: [-0.07, -0.02], tilt: 0, lift: 0},
    wave: {an: [2.55, 0.55], af: [-0.16, 0.12], ln: [0.07, -0.02], lf: [-0.07, -0.02], tilt: -0.08, lift: 0},
    point: {an: [1.5, 0.06], af: [-0.2, 0.15], ln: [0.12, -0.02], lf: [-0.1, -0.02], tilt: 0.04, lift: 0},
    think: {an: [0.45, 2.0], af: [0.2, 0.9], ln: [0.07, -0.02], lf: [-0.07, -0.02], tilt: 0.14, lift: 0},
    shrug: {an: [0.3, 1.25], af: [-0.3, -1.25], ln: [0.07, -0.02], lf: [-0.07, -0.02], tilt: 0.1, lift: 0.025},
    cheer: {an: [2.35, 0.35], af: [-2.35, -0.35], ln: [0.14, -0.04], lf: [-0.14, -0.04], tilt: -0.1, lift: 0.01},
    'look-up': {an: [0.2, 0.1], af: [-0.18, 0.1], ln: [0.07, -0.02], lf: [-0.07, -0.02], tilt: -0.32, lift: 0}
  };
  return P[name] || P.stand;
}

/** The pose at t: each change eased slow-fast-slow over 0.5 s from where the last one left it. */
function sfPoseAt(poses, t) {
  let cur = sfPose('stand');
  for (const k of poses || []) {
    if (t < k.at) break;
    const to = sfPose(k.pose), e = lwInOut(lwSpan(t, k.at, 0.5)), mix = (a, b) => a + (b - a) * e, out = {};
    for (const key of Object.keys(to)) out[key] = Array.isArray(to[key]) ? [mix(cur[key][0], to[key][0]), mix(cur[key][1], to[key][1])] : mix(cur[key], to[key]);
    cur = out;
  }
  return cur;
}

/** A walk's share of its way at u: speeding up over the first `ramp`, at pace, slowing over the last (the velocity eases, never jumps). */
function sfWalkEase(u, ramp) {
  u = Math.min(1, Math.max(0, u));
  const up = v => v / 2 - ramp / (2 * Math.PI) * Math.sin(Math.PI * v / ramp);
  return (u < ramp ? up(u) : u > 1 - ramp ? 1 - ramp - up(1 - u) : ramp / 2 + u - ramp) / (1 - ramp);
}

/** Where a figure stands at t, how far it has walked (for the step phase), how much it is walking (0–1) and which way it faces (-1–1, eased through front-on). */
function sfPlace(fig, t) {
  let x = fig.x, dist = 0, walking = 0, face = fig.facing || 1, faceAt = -1, faceFrom = face;
  for (const w of fig.walks || []) {
    const dir = Math.sign(w.x - x) || face;
    if (t >= w.from) { faceFrom = face; face = dir; faceAt = w.from; }
    if (t < w.from) break;
    const u = (t - w.from) / Math.max(0.01, w.to - w.from), k = sfWalkEase(u, 0.3), span = w.x - x;
    if (t < w.to) {
      dist += Math.abs(span) * k;
      // How much the legs walk: the speed's share of full pace, so steps settle as the walk slows.
      const h = 0.002, v = (sfWalkEase(u + h, 0.3) - sfWalkEase(u - h, 0.3)) / (2 * h);
      walking = Math.min(1, v * 0.7);
      x += span * k;
      break;
    }
    dist += Math.abs(span);
    x = w.x;
  }
  for (const turn of fig.turns || []) {
    if (t < turn.at) break;
    if (turn.at > faceAt) { faceFrom = face; face = turn.facing; faceAt = turn.at; }
  }
  const e = faceAt < 0 ? 1 : lwInOut(lwSpan(t, faceAt, 0.35));
  return {x, dist, walking, face: faceFrom + (face - faceFrom) * e};
}

/** A limb as one smooth curve from its root through its bend to its end: [root, bend, end] in px. */
function sfLimb(rx, ry, angles, len, face) {
  const a1 = angles[0] * face, a2 = (angles[0] + angles[1]) * face;
  const bx = rx + Math.sin(a1) * len * 0.5, by = ry + Math.cos(a1) * len * 0.5;
  return [rx, ry, bx, by, bx + Math.sin(a2) * len * 0.5, by + Math.cos(a2) * len * 0.5];
}

/** Stroke a limb as one rounded curve offset by (ox, oy): the bend is the curve's control point, so the limb arcs through it with no corner and never closes on itself. */
function sfStroke(ctx, l, ox, oy) {
  ctx.beginPath();
  ctx.moveTo(l[0] + ox, l[1] + oy);
  ctx.quadraticCurveTo(l[2] + ox, l[3] + oy, l[4] + ox, l[5] + oy);
  ctx.stroke();
}

/**
 * The mouth while a line is spoken, as the open mouth's [width, height] scale, or null when closed.
 * Words share the line's time evenly and letters their word's; the shapes and sizes are the cast rig's
 * (kit/core/characters/acting.mjs VISEMES: pressed on m b p, round on o u w, spread on e i y, dropped on a).
 */
function sfMouth(lines, t) {
  for (const line of lines || []) {
    if (t < line.from || t >= line.to) continue;
    const words = String(line.text || '').toLowerCase().split(/\s+/).map(w => w.replace(/[^a-z]/g, '')).filter(Boolean);
    if (!words.length) return null;
    const per = (line.to - line.from) / words.length, w = Math.min(words.length - 1, Math.floor((t - line.from) / per));
    const word = words[w], u = (t - line.from - w * per) / per;
    // The last tenth of each word closes, so words read apart.
    if (u > 0.9) return null;
    const c = word[Math.min(word.length - 1, Math.floor(u / 0.9 * word.length))];
    return 'mbp'.includes(c) ? null : 'ouw'.includes(c) ? [0.62, 0.95] : 'eiy'.includes(c) ? [1.22, 0.7] : c === 'a' ? [1, 1] : [0.72, 0.6];
  }
  return null;
}

/** One figure at t on screen: shadow, far limbs, the rim, the body in black, the face and its item. */
function sfFigure(ctx, fig, t, i, cam, key, W, H) {
  const place = sfPlace(fig, t);
  const base = rsParallax(place.x, fig.floor || 0.8, 1, cam, W, H);
  const h = 560 * (fig.scale || 1) * (H / 1920) * base.z, face = place.face, dir = face >= 0 ? 1 : -1;
  const pose = sfPoseAt(fig.poses, t);
  const phase = place.dist * W / (h * 0.62) * Math.PI;
  const walk = place.walking;
  // Breath and the walk's lift: smooth, small, never a squash.
  const breath = Math.sin(t * 2 * Math.PI / 3.4 + i * 1.3) * h * 0.005;
  const lift = walk * h * 0.018 * (1 - Math.cos(2 * phase)) / 2;
  const hipY = base.y - h * 0.42 - lift, hipX = base.x;
  const shY = base.y - h * (0.72 + pose.lift) - lift + breath, shX = hipX + h * 0.012 * walk * dir;
  const headR = h * 0.13, headX = shX + Math.sin(pose.tilt * face) * headR * 0.5, headY = shY - headR * 1.08;
  const swing = Math.sin(phase) * walk;
  const legAngles = (a, s) => [a[0] * (1 - walk) + 0.46 * s, a[1] * (1 - walk) - 0.55 * walk * Math.max(0, -s)];
  const armAngles = (a, s) => [a[0] - 0.36 * s * walk, a[1] + 0.25 * walk];
  const len = {arm: h * 0.38, leg: h * 0.44};
  const limbs = {
    lf: sfLimb(hipX, hipY, legAngles(pose.lf, -swing), len.leg, face || 0.001),
    af: sfLimb(shX, shY, armAngles(pose.af, -swing), len.arm, face || 0.001),
    ln: sfLimb(hipX, hipY, legAngles(pose.ln, swing), len.leg, face || 0.001),
    an: sfLimb(shX, shY, armAngles(pose.an, swing), len.arm, face || 0.001)
  };
  // A friendly wave: the forearm sways slow-fast-slow, no snap.
  if (pose.an[0] > 2 && pose.af[0] > -1) {
    const sway = Math.sin(t * 2 * Math.PI * 1.1) * 0.3 * Math.min(1, (pose.an[0] - 2) * 2);
    limbs.an = sfLimb(shX, shY, [pose.an[0], pose.an[1] + sway], len.arm, face || 0.001);
  }
  // The rim: offset toward the light, stronger near it.
  const lx = key.x - shX, ly = key.y - shY, ld = Math.hypot(lx, ly) || 1;
  const rimW = h * 0.016, ox = lx / ld * rimW, oy = ly / ld * rimW;
  const rimA = Math.max(0.45, Math.min(1, 1.35 - ld / (W * 1.1)));
  const thick = h * 0.058;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Shadow on the floor, cast away from the light.
  ctx.save();
  ctx.translate(base.x - lx / ld * h * 0.18, base.y + h * 0.01);
  ctx.scale(1, 0.12);
  const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, h * 0.42);
  sg.addColorStop(0, 'rgba(0,0,0,0.55)');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(0, 0, h * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Far limbs: dark purple-grey, a faint rim.
  ctx.lineWidth = thick;
  ctx.strokeStyle = rsRgba(key.color, 0.25 * rimA);
  sfStroke(ctx, limbs.lf, ox, oy);
  sfStroke(ctx, limbs.af, ox, oy);
  ctx.strokeStyle = '#3b3447';
  sfStroke(ctx, limbs.lf, 0, 0);
  sfStroke(ctx, limbs.af, 0, 0);
  const torso = [hipX, hipY, (hipX + shX) / 2, (hipY + shY) / 2, shX, shY];
  // The rim pass, then the body in black over it: the rim shows only on the lit edge.
  ctx.strokeStyle = rsRgba(key.color, rimA);
  ctx.fillStyle = rsRgba(key.color, rimA);
  for (const l of [torso, limbs.ln, limbs.an]) sfStroke(ctx, l, ox, oy);
  ctx.beginPath();
  ctx.arc(headX + ox * 1.3, headY + oy * 1.3, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#07060a';
  ctx.fillStyle = '#07060a';
  for (const l of [torso, limbs.ln, limbs.an]) sfStroke(ctx, l, 0, 0);
  ctx.beginPath();
  ctx.arc(headX, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  // The signature item, in its own colour.
  const item = fig.item || {kind: 'none'};
  if (item.kind === 'scarf') {
    ctx.strokeStyle = item.color || '#ff7a3d';
    ctx.lineWidth = thick * 0.9;
    ctx.beginPath();
    ctx.moveTo(shX - headR * 0.55, shY - headR * 0.05);
    ctx.lineTo(shX + headR * 0.55, shY - headR * 0.05);
    ctx.stroke();
    const flow = Math.sin(t * 2 * Math.PI / 2.2 + i) * 0.18 + walk * 0.5;
    ctx.lineWidth = thick * 0.7;
    ctx.beginPath();
    ctx.moveTo(shX - dir * headR * 0.3, shY);
    ctx.quadraticCurveTo(shX - dir * headR * (0.9 + flow), shY + headR * 0.6, shX - dir * headR * (1.2 + flow * 1.6), shY + headR * (1.1 - flow));
    ctx.stroke();
  } else if (item.kind === 'cap') {
    ctx.fillStyle = item.color || '#3fd0c9';
    ctx.beginPath();
    ctx.arc(headX, headY - headR * 0.05, headR * 1.02, Math.PI * 1.05, Math.PI * 1.95);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(headX + face * headR * 0.75, headY - headR * 0.3, headR * 0.6 * Math.abs(face) + 1, headR * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // A minimal white face: two eyes toward the way it faces (front-on mid-turn), blinking now and then.
  const cycle = 2.8 + lwHash(i, 5) * 1.6, ph = (t + lwHash(i, 9) * cycle) % cycle;
  const blink = ph < 0.14 ? 1 - Math.sin(Math.PI * ph / 0.14) : 1;
  const eyeY = headY - headR * 0.08 + pose.tilt * headR * -0.4;
  // A minimal mouth: a small smile at rest, a shape per letter while it speaks a line, open when it cheers.
  const m = sfMouth(fig.lines, t), cheer = pose.an[0] > 2.2 && pose.af[0] < -2 ? Math.min(1, (pose.an[0] - 2.2) * 7) : 0;
  const mx = headX + face * headR * 0.42, my = headY + headR * 0.38 + pose.tilt * headR * -0.3;
  ctx.fillStyle = '#f4f1ea';
  ctx.strokeStyle = '#f4f1ea';
  if (m || cheer) {
    const sx = m ? m[0] : 1, sy = m ? m[1] : 0.9 * cheer;
    ctx.beginPath();
    ctx.ellipse(mx, my, headR * 0.17 * sx, Math.max(1, headR * 0.13 * sy), 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.lineWidth = Math.max(2, headR * 0.07);
    ctx.beginPath();
    ctx.arc(mx, my - headR * 0.1, headR * 0.13, 0.25 * Math.PI, 0.75 * Math.PI);
    ctx.stroke();
  }
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(headX + face * headR * 0.38 + s * headR * 0.3 * (1 - Math.abs(face) * 0.35), eyeY, headR * 0.12, headR * 0.17 * Math.max(0.12, blink), 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

export const helpers = [lwHash, lwInOut, lwSpan, rsCamera, rsParallax, rsRgba, sfPose, sfPoseAt, sfWalkEase, sfPlace, sfLimb, sfStroke, sfMouth, sfFigure];

export function paint(ctx, f) {
  const p = f.params || {}, W = f.width, H = f.height;
  if (p.backdrop) { ctx.fillStyle = p.backdrop; ctx.fillRect(0, 0, W, H); }
  const cam = rsCamera(p, f.t, f.duration);
  const k = p.key || {x: 0.74, y: 0.3, color: '#ffc36e'};
  // The light sits on the set's mid layer, so it moves with that layer's parallax.
  const key = {...rsParallax(k.x ?? 0.74, k.y ?? 0.3, 0.6, cam, W, H), color: k.color || '#ffc36e'};
  (p.figures || []).forEach((fig, i) => sfFigure(ctx, fig, f.t, i, cam, key, W, H));
}
