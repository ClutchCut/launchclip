// Timing for a shot written as a function of time: `act(t)` asks these where
// things are at t seconds and puts them there. Nothing is kept between calls,
// so the same second always looks the same. Pure: no browser, no three.js.

export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));

/** 0 before `from`, 1 after `to`, eased between: the one you will use most. */
export function ramp(t, from, to) {
  if (to <= from) return t >= to ? 1 : 0;
  const p = clamp((t - from) / (to - from));
  return p * p * (3 - 2 * p);
}

/** 1 between two moments, eased in and out over `soft` seconds each side. */
export const during = (t, from, to, soft = 0.15) => ramp(t, from, from + soft) * (1 - ramp(t, to - soft, to));

/** A number, or a list of numbers, part of the way from a to b. */
export const mix = (a, b, p) => (Array.isArray(a) ? a.map((value, i) => value + (b[i] - value) * p) : a + (b - a) * p);

/** Where something is along keys [[seconds, value], ...], eased from one to the next. */
export function along(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i += 1) if (t < keys[i][0]) return mix(keys[i - 1][1], keys[i][1], ramp(t, keys[i - 1][0], keys[i][0]));
  return keys.at(-1)[1];
}

/** One hop: up and down again, starting at `from`. */
export const hop = (t, from, seconds = 0.3, height = 1) => height * Math.max(0, Math.sin(clamp((t - from) / seconds) * Math.PI));

/**
 * What is left of a knock: a wobble that grows over two frames and dies away.
 * `rate` is wobbles a second. At 30 frames a second anything over 4 is a jump
 * from pose to pose, not a wobble, so it is never faster than that.
 */
export const ring = (t, from, { size = 1, rate = 3, dies = 6 } = {}) => (t < from ? 0 : size * clamp((t - from) / 0.07) * Math.sin((t - from) * Math.min(4, rate) * 2 * Math.PI) * Math.exp(-(t - from) * dies));

/** Eyelids: 1 shut, at each of the given moments. */
export const blink = (t, moments, seconds = 0.13) => Math.max(0, ...moments.map((at) => Math.sin(clamp((t - at) / seconds) * Math.PI)));

/** How far something has tipped (radians) `since` it began to go: slow at first, then not. */
export const tip = (since, { rate = 3, start = 0.03 } = {}) => (since <= 0 ? 0 : start * (Math.cosh(rate * since) - 1));

/** Falling: how far down after `since` seconds, and never past `most`. */
export const fall = (since, { pull = 9.8, most = Infinity } = {}) => (since <= 0 ? 0 : Math.min(most, 0.5 * pull * since * since));

/**
 * A camera held by hand: it breathes, and never quite stops. Waves that do not
 * line up, so it does not look like a machine. `shake` is a share of the
 * distance to the subject, for the moment something lands. It goes back and
 * forth about three times a second: ten times, as it once did, is a different
 * place in every frame, and looks broken.
 */
export function handheld(camera, t, { amount = 1, shake = 0 } = {}) {
  const reach = Math.hypot(...camera.position.map((value, i) => value - camera.target[i]));
  const drift = 0.0045 * reach * amount;
  const knock = 0.02 * reach * shake;
  const x = (Math.sin(t * 2.1) + 0.6 * Math.sin(t * 3.7 + 1)) * drift + Math.sin(t * 21) * knock;
  const y = (Math.sin(t * 1.7 + 2) + 0.5 * Math.sin(t * 4.3)) * drift + Math.sin(t * 17 + 2) * knock;
  return {
    ...camera,
    position: [camera.position[0] + x, camera.position[1] + y, camera.position[2]],
    target: [camera.target[0] + x * 0.4, camera.target[1] + y * 0.4, camera.target[2]]
  };
}
