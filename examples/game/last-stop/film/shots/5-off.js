// Off they go. The sky finally lands on the bus stop, and nobody is there.
import { handheld, mix, ramp, ring } from "/__launchclip/kit/motion.mjs";
import { makeMeteor, open } from "./set.js";

const LANDS = 1.5;
let w, meteor;
export async function setup(given) {
  w = await open(given, { bus: [0, -1.4], tortoise: [0, 0, 0] });
  // The tortoise rides on the roof.
  w.bus.seat(w.tortoise.g);
  w.tortoise.g.position.set(0, 2.86, -0.5);
  w.tortoise.g.rotation.set(0, 0, 0);
  w.bus.card.rotation.x = Math.PI;
  meteor = makeMeteor(w, 1.7);
  w.cinema.blur = 1;
}
export function act(t, { camera, hit, once }) {
  const { bus, tortoise, chaos, ground, put, roll, stop } = w;
  const z = -1.4 + 3.2 * t * t / (1 + 0.18 * t);
  const under = ground(0, z);
  put(bus, 0, z);
  roll(z);
  bus.body.rotation.set(-0.04, 0, 0.05 * Math.sin(t * 7));
  bus.body.position.y = 0.07 * Math.abs(Math.sin(t * 9));
  bus.eyes.set({ x: 0.1, y: 0.2, shut: 0.12, big: 1.25 });
  bus.mouth.set({ open: 0.5 + 0.08 * Math.sin(t * 6), smile: 1 });
  tortoise.hold({ up: 1.25, out: 0.9, nod: 0.25, tilt: 0.1 * Math.sin(t * 5) });
  // The wind in its face: eyes shut, then it has to look.
  tortoise.eyes.set({ shut: 1 - 0.9 * ramp(t, 2.2, 2.5), big: 1.3, y: 0.1 });
  tortoise.mouth.set({ open: 0.25 + 0.45 * ramp(t, 2.2, 2.5), smile: 1 });
  meteor(LANDS - t, [3.8, 0, -1.5]);
  once("lands", t > LANDS, () => { chaos.bang([3.6, 1, -1.5], 9); hit("impact"); });
  stop.position.y = 9 * Math.sin(Math.min(1, Math.max(0, t - LANDS) / 1.5) * Math.PI) * (t > LANDS ? 1 : 0);
  stop.rotation.z = -6 * Math.max(0, t - LANDS);
  chaos.step(1 / 60);
  w.lightAt(0, z);
  w.cinema.focus = [0, under + 3, z + 1.5];
  const back = mix(9.5, 10.5, ramp(t, 0, 3));
  camera(handheld({ position: [-2.2, under + 2.1, z + back], target: [0.15, under + 2.6, z], fov: 35 }, t, { shake: Math.abs(ring(t, LANDS, { size: 0.9, rate: 2, dies: 3 })) }));
}
