// A shot written by hand: a small module in the film's folder where everything
// in the picture is a function of time. The JSON shots (shots.js) are quick for
// a talk; a joke that depends on what leans, when it is hit and how it falls
// needs this.
//
//   // shots/2-swat.js
//   import { ramp, handheld } from "/__launchclip/kit/motion.mjs";
//   export async function setup({ stage, run }) { ...put everything up; await run(0.5); }
//   export function act(t, { camera, hit, once, said }) {
//     arm.rotation.z = -2 * ramp(t, 1.8, 2);
//     once("bang", t > 2, () => { chaos.bang([0, 9, -40], 6); hit("impact"); });
//     camera(handheld({ position: [0, 1.6, 4], target: [0, 1.4, 0], fov: 45 }, t));
//   }
//
// Whoever is speaking moves their mouth by themselves (stage.mouth), as in any
// other shot. setup and act are given:
//   stage         window.launchclipStage
//   run(seconds)  let the game play, unfilmed (setup only)
//   seconds       how long the shot is
//   camera(c)     {position, target, fov}: call it once in every act
//   hit(name)     a sound that lands now: pop, tick, impact, thud, whoosh...
//   once(key, when, what)  do it one time, the first time `when` is true
//   said(line)    {t, on, done, open}: seconds since the line began, whether it is being said, how open the mouth is
//
// The page gets the kit (kit/game) at /__launchclip/kit/ and the film's own
// folder at /__launchclip/film/, whatever server the game runs on.
import { existsSync } from "node:fs";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(fileURLToPath(import.meta.url), "../../../kit/game");
const AT = "/__launchclip/";
const TYPES = { ".mjs": "text/javascript", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".woff2": "font/woff2" };

/** The file an address under /__launchclip/ means, or null when it is not one we give out. */
export async function handFile(pathname, project) {
  const roots = { kit: KIT, film: project };
  const [, which, rest] = /^\/__launchclip\/(kit|film)\/(.+)$/.exec(pathname) ?? [];
  if (!which || !TYPES[path.extname(rest).toLowerCase()]) return null;
  const file = path.join(roots[which], rest);
  if (!existsSync(file)) return null;
  // A link must not lead out of the folder.
  const [real, root] = await Promise.all([realpath(file), realpath(roots[which])]);
  return real.startsWith(root + path.sep) ? real : null;
}

/** Give a page the kit and the film's own files. */
export async function serveHand(page, project) {
  await page.route((url) => url.pathname.startsWith(AT), async (route) => {
    const file = await handFile(decodeURIComponent(new URL(route.request().url()).pathname), project).catch(() => null);
    if (!file) { await route.fulfill({ status: 404, body: "" }); return; }
    await route.fulfill({ status: 200, contentType: TYPES[path.extname(file).toLowerCase()], headers: { "cache-control": "no-store" }, body: await readFile(file) });
  });
}

/** Load a shot into the page and let it set itself up. */
const openInPage = async ({ name, address, seed, seconds, lines, widen }) => {
  const clock = window.__launchclipClock;
  const stage = window[name];
  const shot = await import(address);
  if (typeof shot.act !== "function") throw new Error(`${address.replace("/__launchclip/film/", "")} must export act(t, …)`);
  const state = { t: 0, hits: [], done: new Set(), seen: null, mouths: {} };
  clock.seed(seed);
  const run = async (length) => {
    // The game may load as it plays, so the real clock gets a turn too.
    for (let i = 0; i < Math.round(length * 60); i += 1) { stage.draw?.(false); clock.step(1000 / 60); if (i % 6 === 0) await clock.wait(0); }
  };
  const given = {
    stage, seconds, run,
    camera(wanted) {
      state.seen = wanted;
      const fov = (Math.atan(Math.tan((wanted.fov * Math.PI) / 360) * widen) * 360) / Math.PI;
      stage.camera({ ...wanted, fov });
    },
    hit(sound) { state.hits.push({ t: Math.round(state.t * 1000) / 1000, sound }); },
    once(key, when, what) { if (!when || state.done.has(key)) return; state.done.add(key); what(); },
    said(id) {
      const line = lines[id];
      if (!line) throw new Error(`this shot does not play line "${id}"`);
      const since = state.t - line.start;
      return { t: since, on: since >= 0 && state.t < line.end, done: state.t >= line.end, open: state.mouths[id] ?? 0 };
    }
  };
  if (shot.setup) await shot.setup(given);
  await run(0.1);
  clock.seed(seed + 1);
  state.hits = [];
  window.__launchclipShot = { state, act: (t) => shot.act(t, given) };
};

/** One frame of film: the shot says where everything is, then the game moves on. */
const actInPage = async ({ name, t, ms, steps, mouths, talking, draw, actors }) => {
  const clock = window.__launchclipClock;
  const stage = window[name];
  const { state, act } = window.__launchclipShot;
  state.mouths = mouths;
  for (let i = 0; i < steps; i += 1) {
    state.t = t + (i * ms) / steps / 1000;
    if (stage.draw) stage.draw(draw && i === steps - 1);
    if (stage.mouth) for (const [actor, open] of Object.entries(talking)) stage.mouth(actor, open);
    await act(state.t);
    clock.step(ms / steps);
  }
  if (!state.seen) throw new Error("the shot never called camera({position, target, fov})");
  return { camera: state.seen, where: Object.fromEntries(actors.map((actor) => { try { return [actor, stage.where(actor)]; } catch { return [actor, null]; } })) };
};

export const openHandShot = (page, { stageName, shot, widen }) => page.evaluate(openInPage, {
  name: stageName, address: `${AT}film/${shot.file.split(path.sep).join("/")}`, seed: shot.seed ?? 1, seconds: shot.seconds, widen,
  lines: Object.fromEntries(shot.lines.map(({ id, start, end }) => [id, { start, end }]))
});
export const actHandShot = (page, given) => page.evaluate(actInPage, given);
export const handHits = (page) => page.evaluate(() => window.__launchclipShot.state.hits);
