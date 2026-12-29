// Two enormous eyes that would like a passenger. Behind them, the end of the world.
import { along, blink, handheld, hop, ramp } from "/__launchclip/kit/motion.mjs";
import { open } from "./set.js";

let w;
export async function setup(given) {
  w = await open(given, { bus: [0, 0] });
  w.cinema.focus = [0, 2, 2.2];
  w.cinema.blur = 1.1;
}
export function act(t, { camera, hit, once, said, stage }) {
  const heard = said("l1");
  // It looks one way, then the other, then at us.
  const x = along(t, [[0.35, -0.9], [0.55, 0.9], [1.15, 0.9], [1.4, 0]]);
  w.bus.eyes.set({ x, y: 0.1, shut: blink(t, [0.42, 1.28, 2.6]), big: 1 + 0.15 * ramp(t, 1.3, 1.6), sad: 0.5 + 0.5 * ramp(t, heard.done ? t - 0.3 : 9, 9.3) });
  stage.world.bus.smile = 0.45;
  w.bus.mouth.set({ open: heard.open, smile: 0.5 - 0.6 * ramp(heard.t, 0.8, 1.2) });
  // The engine runs: it hops a little on its wheels, and up on tiptoe to see further.
  w.bus.body.position.y = 0.02 * Math.sin(t * 38) + hop(t, 0.5, 0.3, 0.12) + 0.1 * ramp(t, 1.3, 1.5);
  w.bus.body.rotation.set(0, x * 0.06, x * -0.035);
  once("near", t > 0.8, () => { w.chaos.bang([-9, 7, -26], 5); hit("impact"); });
  once("nearer", t > 2.3, () => { w.chaos.bang([8, 9, -24], 6); hit("impact"); });
  w.chaos.step(1 / 60);
  camera(handheld({ position: [0.5, 1.5, 9.2 - 0.9 * ramp(t, 0, 3)], target: [0, 2.35, 1.5], fov: 34 }, t, { shake: 0.25 * ramp(t, 0.8, 0.85) * (1 - ramp(t, 0.85, 1.4)) }));
}
