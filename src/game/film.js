// The camera: opens a browser game, puts its stage up and films the shots of a
// timeline one frame at a time on the film clock (clock.js). Playwright and the
// browser are the ones `launchclip demo record` uses, found the same way and
// never downloaded.
//
// Each picture is a screenshot of the page after the game has moved exactly one
// frame, so the film is smooth however slowly the machine draws it.
import { spawn, execFile } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { promisify } from "node:util";
import { recorderAvailability } from "../demo/record.js";
import { actHandShot, handHits, openHandShot, serveHand } from "./byhand.js";
import { installFilmClock } from "./clock.js";
import { moveFindings } from "./moves.js";
import { cameraAt, framing } from "./shots.js";
import { GAME_FILE, STAGE_NAME, gameProblems, stageProblems } from "./stage.js";

const execute = promisify(execFile);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
/** The clip module draws this far past every edge (kit/core/catalog-d-clip.mjs), so a shot is filmed that much wider and nothing is lost. */
export const BLEED = 64;
/** Game steps in one frame of film: most games move at 60 a second. */
const STEP_MS = 1000 / 60;
const READY_SECONDS = 90;
/** A speaker this small in the frame is a dot on a phone. */
export const SPEAKER_TALL = 0.22;
/** A speaker's face centre nearer the side than this has part of the face cut off. */
export const FACE_EDGE = 0.14;

export const bleedFor = ({ width, height }) => 2 * Math.round((BLEED * Math.min(width, height)) / 1080 / 2);

/** The film's own picture inside the bled one keeps its field of view. */
export const bledFov = (fov, height, bleed) => (Math.atan(Math.tan((fov * Math.PI) / 360) * ((height + 2 * bleed) / height)) * 360) / Math.PI;

export async function readGame(project) {
  const file = path.join(project, GAME_FILE);
  if (!existsSync(file)) throw new Error(`${file} is missing: say how to open the game, for example {"schema": "launchclip.game.v1", "title": "…", "serve": {"dir": "../my-game"}, "adapter": "stage.js"}`);
  const game = JSON.parse(await readFile(file, "utf8"));
  const problems = gameProblems(game);
  if (problems.length) throw new Error(`${GAME_FILE}: ${problems.join("; ")}`);
  return game;
}

/** Serve a folder (and its mounts) on this machine only. → {url, close} */
export async function serveGame({ dir, page = "index.html", mounts = {} }, project) {
  const roots = [...Object.entries(mounts).map(([at, folder]) => [at, path.resolve(project, folder)]), ["/", path.resolve(project, dir)]].sort((a, b) => b[0].length - a[0].length);
  for (const [, folder] of roots) if (!existsSync(folder)) throw new Error(`${GAME_FILE}: ${folder} does not exist`);
  const server = http.createServer((request, response) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname); } catch { response.writeHead(400).end(); return; }
    const [at, root] = roots.find(([prefix]) => pathname.startsWith(prefix));
    const file = path.join(root, pathname.slice(at.length) || page);
    if ((file !== root && !file.startsWith(root + path.sep)) || !existsSync(file) || !statSync(file).isFile()) { response.writeHead(404).end(); return; }
    response.writeHead(200, { "content-type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store" });
    createReadStream(file).pipe(response);
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); }) };
}

/** The game's address, for as many pages as are wanted. Each page gets a browser of its own: the pages of one browser are
 *  all drawn by one process, so without a graphics card more workers would not go faster. → {newPage(size), close} */
export async function openGame(project, { env = process.env, available = null } = {}) {
  const game = await readGame(project);
  const recorder = available ?? await recorderAvailability({ env });
  if (!recorder.ok) throw new Error(`cannot film: ${recorder.reasons.join("; ")}`);
  const served = game.serve ? await serveGame(game.serve, project) : null;
  const args = ["--hide-scrollbars", "--mute-audio", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader", "--force-color-profile=srgb", "--no-first-run", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])];
  const browsers = new Set();
  const close = async () => { await Promise.all([...browsers].map((browser) => browser.close())); await served?.close(); };
  const newPage = async ({ width, height }) => {
    const browser = await recorder.chromium.launch({ executablePath: recorder.executablePath, args });
    browsers.add(browser);
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    page.setDefaultTimeout(0);
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error.message ?? error).slice(0, 300)));
    // A browser asks every page for a favicon; a game without one is not broken.
    page.on("console", (message) => { if (message.type() === "error" && !message.location().url.endsWith("/favicon.ico")) errors.push(message.text().slice(0, 300)); });
    await serveHand(page, project);
    await page.addInitScript(installFilmClock, {});
    await page.goto(served?.url ?? game.url, { waitUntil: "load" });
    if (game.adapter) await page.addScriptTag({ path: path.resolve(project, game.adapter), type: "module" });
    // Loading is real work on the real clock; the game's own time ticks beside it.
    const ready = await page.evaluate(async ({ name, seconds }) => {
      const clock = window.__launchclipClock;
      for (let tick = 0; tick < seconds * 20; tick += 1) {
        clock.step(33);
        await clock.wait(50);
        const stage = window[name];
        if (stage && (!stage.ready || await Promise.race([stage.ready(), clock.wait(40).then(() => false)]))) return true;
      }
      return false;
    }, { name: STAGE_NAME, seconds: READY_SECONDS });
    const found = await page.evaluate((name) => { const stage = window[name]; if (!stage) return { present: false }; return { present: true, functions: Object.keys(stage).filter((key) => typeof stage[key] === "function"), description: stage.describe?.() ?? null }; }, STAGE_NAME);
    const problems = stageProblems(found);
    if (problems.length) throw new Error(`the stage is not ready to film: ${problems.join("; ")}${errors.length ? `. The page said: ${errors.slice(0, 3).join(" | ")}` : ""}`);
    if (!ready) throw new Error(`the stage's ready() never said yes in ${READY_SECONDS} seconds`);
    const cdp = await page.context().newCDPSession(page);
    const shoot = async () => Buffer.from((await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 95, optimizeForSpeed: true })).data, "base64");
    return { page, errors, stage: found, shoot, close: async () => { browsers.delete(browser); await browser.close(); } };
  };
  return { game, newPage, close };
}

/** Move the game one frame of film: cues first, then mouths, the camera, and time. → {actor: {feet, head}} */
const frameInPage = async ({ name, cues, mouths, camera, ms, steps, actors, draw }) => {
  const stage = window[name];
  const clock = window.__launchclipClock;
  for (const cue of cues) await stage.cue(cue);
  if (stage.mouth) for (const [actor, open] of Object.entries(mouths)) stage.mouth(actor, open);
  for (let i = 0; i < steps; i += 1) {
    if (stage.draw) stage.draw(draw && i === steps - 1);
    stage.camera(camera);
    clock.step(ms / steps);
  }
  return Object.fromEntries(actors.map((actor) => [actor, stage.where(actor)]));
};

/** Set a scene and let it settle for a moment, unfilmed. → where everybody stands */
async function setScene(page, scene, actors) {
  return page.evaluate(async ({ name, scene: wanted, actors: ids }) => {
    const stage = window[name];
    const clock = window.__launchclipClock;
    clock.seed(wanted.seed ?? 1);
    await stage.scene(wanted);
    for (let i = 0; i < 6; i += 1) { clock.step(1000 / 60); await clock.wait(0); }
    return Object.fromEntries(ids.map((id) => [id, stage.where(id)]));
  }, { name: STAGE_NAME, scene, actors });
}

function encoder(file, { fps }) {
  const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", "-g", String(fps / 2 | 0), "-movflags", "+faststart", file], { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-2000); });
  const done = new Promise((resolve, reject) => { child.on("error", reject); child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg could not write ${file}: ${stderr.trim()}`)))); });
  done.catch(() => {});
  return {
    write: (picture) => new Promise((resolve, reject) => { child.stdin.write(picture, (error) => (error ? done.then(resolve, reject) : resolve())); }),
    end: () => { child.stdin.end(); return done; }
  };
}

/**
 * Play one shot, filming it when `file` is given.
 * shot: a timeline shot; script lines' speakers and mouth curves come in `voices`: {lineId: {speaker, mouth: []}}
 * every: 2 draws every other frame and holds it (a draft).
 * → {frames, where, samples}
 */
export async function playShot(session, shot, { format, fps, file = null, every = 1, voices = {}, bodies = {}, log = () => {} }) {
  const { page, shoot } = session;
  const bleed = bleedFor(format);
  const ms = 1000 / fps;
  const steps = Math.max(1, Math.round(ms / STEP_MS));
  const actors = Object.keys(bodies);
  const shakes = shot.cues.filter((cue) => cue.shake).map(({ t, shake }) => ({ t, shake }));
  const video = file ? encoder(file, { fps }) : null;
  const samples = [];
  let where = bodies;
  let picture = null;
  const started = Date.now();
  for (let frame = 0; frame < shot.frames; frame += 1) {
    const t = frame / fps;
    const cues = shot.cues.filter((cue) => cue.do && cue.t >= t - 1e-6 && cue.t < t + 1 / fps - 1e-6).map(({ t: _t, sound: _sound, shake: _shake, ...cue }) => cue);
    const talking = shot.lines.filter((line) => t >= line.start && t < line.end);
    const mouths = Object.fromEntries(Object.values(voices).map((voice) => [voice.speaker, 0]));
    for (const line of talking) mouths[voices[line.id].speaker] = voices[line.id].mouth[Math.floor((t - line.start) * fps)] ?? 0;
    const camera = cameraAt(shot.camera, t, (id) => where[id] ?? null, shakes);
    where = await page.evaluate(frameInPage, { name: STAGE_NAME, cues, mouths, camera: { ...camera, fov: bledFov(camera.fov, format.height, bleed) }, ms, steps, actors, draw: Boolean(file) && frame % every === 0 });
    if (video) { if (frame % every === 0) picture = await shoot(); await video.write(picture); }
    if (frame % Math.round(fps / 5) === 0) for (const line of talking) {
      const speaker = voices[line.id].speaker;
      const body = where[speaker];
      if (body) samples.push({ t, line: line.id, speaker, seen: framing(camera, body, format) });
    }
    if (video && (frame === 4 || frame % 60 === 59)) log(`${shot.id}: ${frame + 1} of ${shot.frames} frames, ${Math.round((Date.now() - started) / (frame + 1))} ms each`);
  }
  if (video) await video.end();
  return { frames: shot.frames, where, samples };
}

/** Film a shot written by hand (byhand.js), on a page of its own. → {frames, samples, hits} */
export async function playHandShot(session, shot, { format, fps, file, every = 1, voices = {}, log = () => {} }) {
  const { page, shoot } = session;
  const bleed = bleedFor(format);
  const ms = 1000 / fps;
  const steps = Math.max(1, Math.round(ms / STEP_MS));
  await openHandShot(page, { stageName: STAGE_NAME, shot, widen: (format.height + 2 * bleed) / format.height });
  const video = encoder(file, { fps });
  const samples = [];
  const speakers = [...new Set(shot.lines.map((line) => voices[line.id].speaker))];
  let picture = null;
  const started = Date.now();
  for (let frame = 0; frame < shot.frames; frame += 1) {
    const t = frame / fps;
    const talking = shot.lines.filter((line) => t >= line.start && t < line.end);
    const mouths = Object.fromEntries(talking.map((line) => [line.id, voices[line.id].mouth[Math.floor((t - line.start) * fps)] ?? 0]));
    const open = Object.fromEntries(speakers.map((speaker) => [speaker, Math.max(0, ...talking.filter((line) => voices[line.id].speaker === speaker).map((line) => mouths[line.id]))]));
    const seen = await actHandShot(page, { name: STAGE_NAME, t, ms, steps, mouths, talking: open, draw: frame % every === 0, actors: speakers });
    if (frame % every === 0) picture = await shoot();
    await video.write(picture);
    if (frame % Math.round(fps / 5) === 0) for (const line of talking) {
      const { speaker } = voices[line.id];
      if (seen.where[speaker]) samples.push({ t, line: line.id, speaker, seen: framing(seen.camera, seen.where[speaker], format) });
    }
    if (frame === 4 || frame % 60 === 59) log(`${shot.id}: ${frame + 1} of ${shot.frames} frames, ${Math.round((Date.now() - started) / (frame + 1))} ms each`);
  }
  await video.end();
  return { frames: shot.frames, samples, hits: await handHits(page) };
}

/** What the camera got wrong about whoever is speaking. samples: playShot's. */
export function framingFindings(shot, samples, { portrait = true } = {}) {
  const findings = [];
  for (const line of shot.lines) {
    const seen = samples.filter((sample) => sample.line === line.id);
    if (!seen.length) continue;
    const speaker = seen[0].speaker;
    const inside = seen.filter(({ seen: at }) => at && at.x > 0 && at.x < 1 && at.y > 0 && at.y < 1);
    if (inside.length < seen.length / 2) { if (!shot.camera.some((key) => key.off_screen === true)) findings.push({ shot: shot.id, line: line.id, id: "speaker-off-screen", message: `${speaker} says ${line.id} out of the picture`, fix: 'Turn the camera to them, or write "off_screen": true on the camera key when that is the point.' }); continue; }
    if (inside.filter(({ seen: at }) => at.x < FACE_EDGE || at.x > 1 - FACE_EDGE).length > inside.length / 2) findings.push({ shot: shot.id, line: line.id, id: "speaker-cut-off", message: `${speaker}'s face is at the side of the picture during ${line.id}`, fix: "Turn the camera, step back, or stand people closer together: a tall picture holds two faces only when they are near each other." });
    const tall = Math.max(...inside.map(({ seen: at }) => at.tall));
    if (tall < SPEAKER_TALL) findings.push({ shot: shot.id, line: line.id, id: "speaker-small", message: `${speaker} is ${Math.round(tall * 100)}% of the picture's height while saying ${line.id}`, fix: "Come closer or use a longer lens (a smaller fov): faces carry the line on a phone." });
    if (portrait && inside.filter(({ seen: at }) => at.y > 0.62).length > inside.length / 2) findings.push({ shot: shot.id, line: line.id, id: "face-under-captions", message: `${speaker}'s face is where the captions go during ${line.id}`, fix: "Aim lower, so the face sits in the upper half." });
  }
  return findings;
}

/** True when no frame has anything in it. frames: 16 × 16 grey pictures, one after another. */
export function isBlank(frames, size = 256) {
  for (let at = 0; at + size <= frames.length; at += size) { const frame = frames.subarray(at, at + size); if (Math.max(...frame) - Math.min(...frame) > 6) return false; }
  return true;
}

/** Shots that must be filmed on one page, in order: a scene and every shot that continues it. */
export function chains(shots) {
  const out = [];
  for (const shot of shots) if (shot.continues && out.length) out.at(-1).push(shot); else out.push([shot]);
  return out;
}

/**
 * Film the shots of a timeline into <project>/assets/game/<id>.mp4.
 * options: {only: Set of ids, draft (half size, every other frame drawn), rough (a quarter size, every third), smooth (a rough with every frame drawn), workers, log}
 * → {shots: [{id, file, seconds, ms_per_frame, findings}], errors}
 */
export async function filmTimeline(project, solved, { format, voices, only = null, draft = false, rough = false, smooth = false, workers = 1, log = () => {}, env, available } = {}) {
  const even = (value) => 2 * Math.round((value * (rough ? 0.25 : draft ? 0.5 : 1)) / 2);
  const size = { width: even(format.width), height: even(format.height) };
  const bleed = bleedFor(size);
  const out = path.join(project, "assets", "game");
  await mkdir(out, { recursive: true });
  const opened = await openGame(project, { env, available });
  const results = [];
  const errors = [];
  const jobs = chains(solved.shots).filter((chain) => !only || chain.some((shot) => only.has(shot.id)));
  const every = smooth ? 1 : rough ? 3 : draft ? 2 : 1;
  const quality = rough ? "rough" : draft ? "draft" : "full";
  const sheetOf = async (shot, file) => {
    const sheet = path.join(project, "qa", "game", `${shot.id}.jpg`);
    await mkdir(path.dirname(sheet), { recursive: true });
    await execute("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-vf", `select='not(mod(n,${Math.max(1, Math.floor(shot.frames / 6))}))',scale=-2:480,tile=6x1:padding=6`, "-frames:v", "1", "-q:v", "4", sheet]);
    return path.relative(project, sheet);
  };
  // A game whose canvas is hidden, or that never drew, films as one flat colour, and nothing else would say so.
  const blank = async (shot, file) => {
    const { stdout } = await execute("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", file, "-vf", "fps=2,scale=16:16,format=gray", "-f", "rawvideo", "-"], { encoding: "buffer" });
    return isBlank(stdout) ? [{ shot: shot.id, id: "blank-picture", message: `${shot.id} is one flat colour from start to end`, fix: "Look at the page: the canvas may be hidden, or the stage may have turned drawing off." }] : [];
  };
  // Only when every frame was drawn: a rough repeats each picture, so everything in it moves in steps.
  const moves = (shot, file) => (every === 1 ? moveFindings(shot, file, { dir: path.join(project, "qa", "game", "moves"), project }) : []);
  // A shot is filmed beside its place and moved there when it is whole: a run that is stopped leaves the last good one.
  const half = (file) => file.replace(/\.mp4$/, `.${process.pid}.part.mp4`);
  const newSession = () => opened.newPage({ width: size.width + 2 * bleed, height: size.height + 2 * bleed });
  const work = async () => {
    let session = null;
    for (let chain = jobs.shift(); chain; chain = jobs.shift()) {
      if (chain[0].file) {
        // It changes the game as it likes, so nothing filmed after it may share its page.
        const [shot] = chain;
        const own = await newSession();
        const file = path.join(out, `${shot.id}.mp4`);
        const started = Date.now();
        try {
          const played = await playHandShot(own, shot, { format: size, fps: solved.fps, file: half(file), every, voices, log });
          await rename(half(file), file);
          results.push({ id: shot.id, file: `assets/game/${shot.id}.mp4`, quality, sheet: await sheetOf(shot, file), seconds: shot.seconds, ms_per_frame: Math.round((Date.now() - started) / shot.frames), hits: played.hits, findings: [...await blank(shot, file), ...await moves(shot, file), ...framingFindings(shot, played.samples, { portrait: format.height > format.width })] });
        } catch (error) { throw new Error(`${shot.file}: ${String(error.message ?? error).split("\n")[0]}`, { cause: error }); }
        errors.push(...own.errors);
        await own.close();
        continue;
      }
      session ??= await newSession();
      const cast = Object.keys(chain[0].scene.actors ?? {});
      let bodies = await setScene(session.page, chain[0].scene, cast);
      const last = only ? chain.findLastIndex((shot) => only.has(shot.id)) : chain.length - 1;
      for (const shot of chain.slice(0, last + 1)) {
        const wanted = !only || only.has(shot.id);
        const file = path.join(out, `${shot.id}.mp4`);
        const started = Date.now();
        // A shot that is only led up to is played, not filmed.
        const played = await playShot(session, shot, { format: size, fps: solved.fps, file: wanted ? half(file) : null, every, voices, bodies, log });
        bodies = played.where;
        if (!wanted) continue;
        await rename(half(file), file);
        results.push({ id: shot.id, file: `assets/game/${shot.id}.mp4`, quality, sheet: await sheetOf(shot, file), seconds: shot.seconds, ms_per_frame: Math.round((Date.now() - started) / shot.frames), findings: [...await blank(shot, file), ...await moves(shot, file), ...framingFindings(shot, played.samples, { portrait: format.height > format.width })] });
      }
    }
    if (session) errors.push(...session.errors);
  };
  try { await Promise.all(Array.from({ length: Math.max(1, Math.min(workers, jobs.length)) }, work)); } finally { await opened.close(); }
  const order = solved.shots.map((shot) => shot.id);
  results.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return { shots: results, errors: [...new Set(errors)] };
}

/** One picture of every place and every actor, so whoever writes the film has seen the game. */
export async function lookAtGame(project, { log = () => {}, env, available } = {}) {
  const opened = await openGame(project, { env, available });
  try {
    const session = await opened.newPage({ width: 720, height: 720 });
    const { description } = session.stage;
    const dir = path.join(project, "qa", "game", "look");
    await mkdir(dir, { recursive: true });
    const pictures = [];
    const picture = async (id, camera) => {
      await session.page.evaluate(frameInPage, { name: STAGE_NAME, cues: [], mouths: {}, camera, ms: 1000 / 30, steps: 2, actors: [], draw: true });
      const file = path.join(dir, `${id}.jpg`);
      await writeFile(file, await session.shoot());
      pictures.push(path.relative(project, file));
      log(`${id}: ${file}`);
    };
    const heights = {};
    for (const actor of description.actors) {
      const bodies = await setScene(session.page, { place: description.places[0].id, seed: 1, actors: { [actor.id]: { at: [0, 0, 0], facing: 0 } } }, [actor.id]);
      const body = bodies[actor.id];
      if (!body?.head || !body?.feet) throw new Error(`the stage's where("${actor.id}") gave no {feet, head} after it was put in a scene`);
    const tall = Math.max(0.1, body.head[1] - body.feet[1]);
      heights[actor.id] = Math.round(tall * 100) / 100;
      const middle = body.feet.map((n, i) => (n + body.head[i]) / 2);
      await picture(`actor-${actor.id}`, { position: [middle[0] + tall * 0.9, middle[1] + tall * 0.35, middle[2] + tall * 2.6], target: middle, fov: 36 });
    }
    const size = Math.max(...Object.values(heights));
    for (const place of description.places) {
      await setScene(session.page, { place: place.id, seed: 1, actors: {} }, []);
      await picture(`place-${place.id}`, { position: [size * 5, size * 3.5, size * 8], target: [0, size * 0.6, 0], fov: 50 });
    }
    return { title: opened.game.title, stage: description, may: session.stage.functions, heights, pictures, errors: [...new Set(session.errors)] };
  } finally { await opened.close(); }
}
