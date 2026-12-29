// What it all rests on: the seven, and what the bus does about it.
import { blink, handheld, ramp, ring } from "/__launchclip/kit/motion.mjs";
import { open } from "./set.js";

let w;
export async function setup(given) {
  w = await open(given, { bus: [-0.3, 0], tortoise: [1.25, 3.9, 215] });
  w.cinema.blur = 1.2;
}
export function act(t, { camera, hit, once, said }) {
  const { bus, tortoise, chaos } = w;
  const answer = said("l3");
  const flip = ramp(answer.t, -0.85, -0.42);
  tortoise.hold({ up: 1.2, out: 1, turn: -0.2, nod: 0.45 });
  // Eyes to the sign first, then the face falls, then an idea.
  const looks = ramp(t, 0.25, 0.45) * (1 - ramp(answer.t, -0.25, -0.05));
  const sinks = ramp(t, 0.7, 1) * (1 - ramp(answer.t, -1.05, -0.85));
  bus.eyes.set({ x: 0.3 * (1 - looks), y: -0.4 + 1.5 * looks, shut: Math.max(blink(t, [0.2]), 0.25 * sinks), sad: sinks, big: 1.2 - 0.2 * sinks + 0.25 * ramp(answer.t, -0.2, 0.1) });
  bus.mouth.set({ open: answer.open, smile: 0.7 - 1.3 * sinks });
  bus.body.position.y = 0.012 * Math.sin(t * 38) - 0.16 * sinks;
  bus.body.rotation.set(0.06 * ramp(answer.t, 0, 0.4), 0.1, -0.05 * sinks);
  // The seven goes over and stops on nine, with a wobble.
  bus.card.rotation.x = Math.PI * flip + ring(answer.t, -0.42, { size: 0.22, rate: 4, dies: 7 });
  once("clack", flip >= 1, () => hit("tick"));
  once("far", t > 0.75, () => { chaos.bang([-7, 9, -26], 5); hit("thud"); });
  chaos.step(1 / 60);
  // In to the sign for the seven and the nine, then down to the face for the answer.
  const near = ramp(t, 0.1, 0.6);
  const down = ramp(answer.t, -0.2, 0.2);
  w.cinema.focus = [-0.3, 2.4, 1.9];
  camera(handheld({ position: [0.9 - 0.4 * near, 1.7, 9.4 - 1.4 * near], target: [-0.25, 2.2 + 0.35 * near - 0.2 * down, 1.8], fov: 32 }, t));
}
