// The tortoise takes one step. In that time the bus comes over the whole horizon.
import { along, handheld, hop, ramp, ring } from "/__launchclip/kit/motion.mjs";
import { makeMeteor, open } from "./set.js";

let w, meteors;
export async function setup(given) {
  w = await open(given, { bus: [-0.7, -46], tortoise: [0.75, 4.4, 262] });
  meteors = [[-7, -2, -14], [6, -1, -5], [-5.5, 0, 0.5]].map((lands, i) => ({ lands, at: 1.2 + i * 0.42, fly: makeMeteor(w, 1) }));
  w.cinema.blur = 1.1;
}
export function act(t, { camera, hit, once }) {
  const { bus, tortoise, chaos, put, roll } = w;
  const z = along(t, [[0.75, -46], [2.45, 0.2]]);
  put(bus, -0.7, z);
  roll(z);
  // It leans back to go and forward to stop.
  const stopped = t - 2.4;
  bus.body.rotation.x = -0.1 * ramp(t, 0.7, 0.9) * (1 - ramp(t, 1.8, 2.2)) + 0.16 * ramp(t, 2.1, 2.35) * (1 - ramp(t, 2.4, 2.6)) + ring(t, 2.45, { size: 0.07, rate: 3, dies: 4 });
  bus.body.position.y = hop(t, 0.3, 0.35, 0.8) + 0.12 * Math.abs(Math.sin(z * 0.9)) * (stopped < 0 ? 1 : 0);
  bus.eyes.set({ y: -0.35, x: 0.15, big: 1.25 });
  bus.mouth.set({ open: 0.55 * ramp(t, 0.8, 1) * (1 - ramp(t, 2.5, 2.8)), smile: 0.9 });
  // One leg, up, along, down.
  const step = ramp(t, 0.2, 2.9);
  tortoise.legs[1].position.set(0.48, 0.22 + 0.14 * Math.sin(step * Math.PI), 0.4 + 0.22 * step);
  tortoise.shell.rotation.z = 0.03 * Math.sin(step * Math.PI * 2);
  tortoise.hold({ out: 1.05 + 0.08 * step, up: 0.95 + 0.25 * ramp(t, 2.6, 3.1), nod: 0.35 * ramp(t, 2.6, 3.1), turn: 0.5 - 1 * ramp(t, 2.6, 3.1) });
  tortoise.eyes.set({ shut: 0.42 - 0.2 * ramp(t, 2.6, 3), x: 0.2, y: 0.5 * ramp(t, 2.6, 3) });
  tortoise.mouth.set({ smile: 0.4 });
  for (const { lands, at, fly } of meteors) { fly(at - t, lands); once(`land ${at}`, t > at, () => { chaos.bang([lands[0], lands[1] + 0.5, lands[2]], 5); hit("impact"); }); }
  once("horn", t > 0.3, () => hit("pop"));
  once("brakes", t > 2.2, () => { hit("whoosh"); for (let i = 0; i < 14; i += 1) chaos.smoke([Math.sin(i) * 1.3, 0.2, 1.5 + Math.cos(i)], 0.35, "#e9b8d8"); });
  chaos.step(1 / 60);
  w.lightAt(0, 2);
  // Sharp on the tortoise, then on the face that has just arrived.
  const to = ramp(t, 1.9, 2.4);
  w.cinema.focus = [0.3 * (1 - to), 1 + to, 4.2 - 2.2 * to];
  camera(handheld({ position: [2.1 - 0.5 * to, 0.75, 11.6], target: [0.1, 1.35 + 0.5 * to, 2], fov: 33 }, t, { shake: 0.4 * meteors.reduce((most, { at }) => Math.max(most, ramp(t, at, at + 0.04) * (1 - ramp(t, at + 0.04, at + 0.5))), 0) }));
}
