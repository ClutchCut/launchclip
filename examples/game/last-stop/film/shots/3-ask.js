// From beside the bus: somebody very old, very polite, and not at all in a hurry.
import { blink, handheld, ramp } from "/__launchclip/kit/motion.mjs";
import { open } from "./set.js";

let w;
export async function setup(given) {
  w = await open(given, { bus: [-2.4, 0.6], tortoise: [0.3, 4.6, 188], war: { middle: [0, 26, 110], wide: 60, tall: 24, deep: 20, every: 0.14, size: [4, 10] } });
  w.cinema.focus = [0.25, 1.2, 3.6];
  w.cinema.blur = 1.3;
}
export function act(t, { camera, hit, once, said }) {
  const { tortoise, chaos } = w;
  const line = said("l2");
  // The head comes out and up, all the way, before it says anything.
  const rise = ramp(t, 0, 0.7);
  tortoise.hold({ out: 0.85 + 0.25 * rise, up: 0.85 + 0.45 * rise, nod: 0.3 * rise, tilt: 0.14 * ramp(line.t, 0.1, 0.5) });
  tortoise.eyes.set({ y: 0.45, x: -0.25, shut: Math.max(0.3 - 0.12 * ramp(line.t, 0, 0.5), blink(t, [0.55], 0.3)), big: 1.15 });
  tortoise.mouth.set({ open: line.open, smile: 0.35 + 0.3 * ramp(line.t, 1.7, 2.1) });
  once("behind", line.done, () => { chaos.bang([7, 7, 30], 6); hit("impact"); });
  chaos.step(1 / 60);
  w.lightAt(0, 3, true);
  camera(handheld({ position: [-0.5, 1.5, -0.6 + 0.5 * ramp(t, 0, 2.6)], target: [0.25, 1.2, 4], fov: 28 }, t));
}
