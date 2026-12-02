// launchclip studio [workspace]: one local web server with the gallery of the
// library (/) and the review page of each project under the workspace
// (/review). It listens on 127.0.0.1 only, serves its own pages, the samples
// it makes and a project's renders and screenshots, and nothing else. The
// review page writes notes (src/studio/notes.js); every request that writes
// must come from a page this server served. With --lan it also answers other
// devices on the local network, and gives them the shot list and nothing else.
// With --tailscale it is also reached over HTTPS at the machine's name on the
// person's tailnet (src/studio/tailscale.js), where a phone's browser gets
// the Shoot section and can record takes; it still listens on 127.0.0.1 only.
import { createWriteStream, existsSync, readFileSync } from "node:fs";
import { readFile, readdir, stat, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gsapFile, listen, openBrowser, playerPage, serveFile } from "../preview.js";
import { exampleVideo } from "./examples.js";
import { catalogue, createSamples, presenterStatus, sampleOptions, withPresenter } from "./catalogue.js";
import { CLIP, PHOTO, makePresenter, resetPresenter } from "./presenter.js";
import { isBlock, readPlan } from "../shoot/block.js";
import { PLAN_FILE } from "../shoot/plan.js";
import { moveToTrash } from "./trash.js";
import { shootSheet } from "../shoot/plan.js";
import { runTailscale, serveStudio } from "./tailscale.js";
import { blockOverview } from "../shoot/overview.js";
import { makeBlock } from "../shoot/make.js";
import { selectMakeModel } from "../make/models.js";
import { createShootJobs } from "./shoot_jobs.js";
import { agentAsk, agentState, agentTask, agreeAgent, forgetAgent, onPath, readAgent, runAgent } from "./agent.js";
import { FOOTAGE, assignTake, readTakes, removeStudioTake, saveStudioTake, saveStudioRun, saveTakeCamera, takeFile, takesReport, FOOTAGE_DIR, ingestFootage } from "../shoot/takes.js";
import { readFlags, setFlag } from "./flags.js";
import { isDraft } from "../shoot/draft.js";
import { acceptChange, plannedStory, storyboardPreview, storyboardState, undoChange } from "./storyboard.js";
import { readTimings } from "../timings.js";
import { videoCards } from "../shoot/cards.js";
import { ONE, STILL, fileNote, singleCards, singleSheet, singleTakesPlan, videoOfItsOwn } from "./single.js";
import { NOTES_FILE, NOTE_LIMITS, SHOTS_DIR, addNote, readNotes, removeNote, reopenNote, saveShot } from "./notes.js";

export const STUDIO_PORT = 4400;
const PAGES = fileURLToPath(new URL("./pages", import.meta.url));
const VIDEO = /\.(mp4|webm|mov)$/i;
const BODY_LIMIT = NOTE_LIMITS.shotBytes + 1024;

/**
 * The studio's version, as a page sees it: when this studio started and when its pages last changed on disk. A page that
 * polls compares it with the first it saw, and offers a reload when the studio was restarted or its code changed.
 */
export async function studioVersion(started, dir = PAGES) {
  const names = await readdir(dir).catch(() => []);
  const times = await Promise.all(names.map((name) => stat(path.join(dir, name)).then((entry) => entry.mtimeMs, () => 0)));
  return `${started}-${Math.round(Math.max(0, ...times))}`;
}

/**
 * root + a URL path → the file it names, or null when the path leaves root,
 * names a dot file or folder, or is not a plain relative path.
 */
/**
 * A project key → its folder, or null. Keys are workspace-relative paths with
 * no hidden part, except a video an agent made in .launchclip/<name>.
 */
export function projectDir(workspace, key) {
  if (key === ".") return workspace;
  const inside = /^\.launchclip\/(.+)$/.exec(String(key));
  return inside ? safeJoin(path.join(workspace, ".launchclip"), inside[1]) : safeJoin(workspace, key);
}

/** A video's name in the sidebar: its storyboard's title, else its folder (an agent's "agent-" prefix dropped). */
export function projectName(key, dir) {
  if (key === ".") return path.basename(dir);
  try {
    const title = JSON.parse(readFileSync(path.join(dir, "storyboard.json"), "utf8")).title;
    if (typeof title === "string" && title.trim()) return title.trim();
  } catch { /* no storyboard yet */ }
  return key.startsWith(".launchclip/") ? path.basename(dir).replace(/^agent-/, "").replace(/-/g, " ") : key;
}

export function safeJoin(root, relative) {
  let decoded;
  try { decoded = decodeURIComponent(String(relative)); } catch { return null; }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;
  const parts = decoded.split("/");
  if (parts.some((part) => part === "" || part.startsWith("."))) return null;
  const base = path.resolve(root), file = path.resolve(base, ...parts);
  return file.startsWith(`${base}${path.sep}`) ? file : null;
}

/** A request that changes something is allowed only from a page of this server. */
export function writeAllowed(request, port) {
  const origin = request.headers.origin;
  return origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`;
}

/** The Host a browser on this machine sends; anything else is another site's name pointed here. */
export function hostAllowed(request, port) {
  return [`127.0.0.1:${port}`, `localhost:${port}`].includes(request.headers.host);
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
/** This machine's addresses on the local network. */
export function lanAddresses(interfaces = os.networkInterfaces()) {
  return Object.values(interfaces).flat().filter((entry) => entry && entry.family === "IPv4" && !entry.internal).map((entry) => entry.address);
}
// What another device may ask for: the shot list page, what it loads, and its data. Reads only.
// A dropped file may be a long recording; anything larger is copied into the folder by hand.
const FOOTAGE_MAX_BYTES = 20e9;
const PRESENTER_MAX_BYTES = 500e6;
// Whether launchclip make has a model to plan with: the Make button says so before it is pressed.
const makeModelReady = (env) => { try { selectMakeModel(undefined, env); return true; } catch { return false; } };
/** The Shoot pages' old views, and the step each became. */
// Capture is on the storyboard's cards now: its address lands there.
export const LEGACY_VIEWS = { overview: "storyboard", film: "storyboard", takes: "storyboard", capture: "storyboard", drafts: "review" };
const LAN_ROUTES = /^\/(shoot|api\/shoot|static\/(shoot\.(js|css)|dom\.js|studio\.css))$/;

const isProject = async (dir) => existsSync(path.join(dir, "storyboard.json")) || existsSync(path.join(dir, NOTES_FILE)) || (await renders(dir)).length > 0;

export async function renders(project) {
  const dir = path.join(project, "renders");
  const out = [];
  for (const name of await readdir(dir).catch(() => [])) {
    if (name.startsWith(".") || !VIDEO.test(name)) continue;
    const info = await stat(path.join(dir, name)).catch(() => null);
    if (info?.isFile()) out.push({ name, path: `renders/${name}`, modified: info.mtime.toISOString(), bytes: info.size });
  }
  return out.sort((a, b) => b.modified.localeCompare(a.modified));
}

/** Project folders at or under the workspace (three levels down): [{key, dir}], key "." for the workspace itself. */
export const findProjects = (workspace) => findFolders(workspace, isProject);
/** Shoot blocks at or under the workspace: folders with a shoot-plan.json. */
export const findBlocks = (workspace) => findFolders(workspace, isBlock);

async function findFolders(workspace, wanted) {
  const found = [];
  let budget = 2000;
  const walk = async (dir, left) => {
    if (await wanted(dir)) found.push({ key: path.relative(workspace, dir).split(path.sep).join("/") || ".", dir });
    if (!left) return;
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      // Hidden folders are skipped, except .launchclip, where an agent makes a video (.launchclip/agent-<slug>).
      // A folder linked into .launchclip (another agent's video joining this studio, src/studio/running.js) is followed too.
      const linkedIn = entry.isSymbolicLink() && path.basename(dir) === ".launchclip" && (await stat(path.join(dir, entry.name)).catch(() => null))?.isDirectory();
      if (!(entry.isDirectory() || linkedIn) || (entry.name.startsWith(".") && entry.name !== ".launchclip") || ["node_modules", "renders", "assets", SHOTS_DIR].includes(entry.name) || (budget -= 1) < 0) continue;
      await walk(path.join(dir, entry.name), left - 1);
    }
  };
  await walk(workspace, 3);
  return found;
}

const sceneLabel = (scene) => {
  const params = scene.params ?? {};
  const value = [params.headline, params.title, params.text, params.action, params.quote, params.label, params.value].find((entry) => typeof entry === "string" && entry.trim());
  return value ? value.trim().slice(0, 80) : "";
};

async function projectDetail(key, dir) {
  let story = null, warning = null;
  if (existsSync(path.join(dir, "storyboard.json"))) {
    try {
      // The resolved story: scene times written as anchors become seconds.
      story = (await (await import("../story_loader.js")).readProjectStory(dir))?.resolved ?? null;
    } catch (error) {
      warning = `storyboard.json could not be resolved (${String(error.message).split("\n")[0].slice(0, 200)}); scene times are as written.`;
      try { story = JSON.parse(await readFile(path.join(dir, "storyboard.json"), "utf8")); } catch { story = null; }
    }
  }
  const scenes = (story?.scenes ?? []).filter((scene) => typeof scene.start === "number" && typeof scene.end === "number")
    .map((scene) => ({ id: scene.id, module: scene.module ?? "", start: scene.start, end: scene.end, track: Number.isInteger(scene.track) ? scene.track : 0, label: sceneLabel(scene) }));
  const files = await renders(dir);
  const notes = await readNotes(dir).catch((error) => { warning = error.message; return { notes: [] }; });
  // A planned video (finish --plan-only wrote its player manifest) plays live before any render: the storyboard.
  const planned = existsSync(path.join(dir, "PLAYER-MANIFEST.json"));
  return {
    storyboard: { planned, preview: planned ? `/sb/${encodeURIComponent(key)}/index.html` : null },
    timings: await readTimings(dir),
    key, name: key === "." ? path.basename(dir) : key, title: story?.title ?? path.basename(dir),
    format: story?.format ? { width: story.format.width, height: story.format.height, duration: Number(story.resolved?.duration ?? story.format.duration) || null } : null,
    scenes, renders: files, latest: files[0] ?? null, notes: notes.notes, notes_file: NOTES_FILE, warning
  };
}

async function body(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw Object.assign(new Error("the request is too large"), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const fail = (status, message) => Object.assign(new Error(message), { status });

/**
 * Start the studio. options: port (default 4400; the next free one is taken
 * when it is in use), open (open a browser; default true).
 * → {url, review, port, workspace, close}
 */
export async function startStudio(workspacePath = ".", options = {}, adapters = {}) {
  const workspace = path.resolve(String(workspacePath));
  // A videos folder that does not exist yet is made (a first run); a file in its place is still refused.
  const found = await stat(workspace).catch(() => null);
  if (found && !found.isDirectory()) throw new Error(`${workspace} is not a folder`);
  if (!found) await mkdir(workspace, { recursive: true });
  const env = adapters.env ?? process.env;
  const started = Date.now();
  const samples = await createSamples({ env });
  const lan = options.lan ? lanAddresses(adapters.interfaces) : [];
  let port = 0;
  // Set once the port is known: {host, origin, stop} when Tailscale serves the studio, {problem} when it was asked to and cannot.
  let tailnet = null;

  const json = (response, status, value) => {
    const text = JSON.stringify(value);
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Length": Buffer.byteLength(text) });
    response.end(text);
  };
  // Fonts, sample assets and the animation library never change while the server runs: a tile does not fetch them again.
  const kept = (response) => { const head = response.writeHead.bind(response); response.writeHead = (status, headers) => head(status, { ...headers, "Cache-Control": "private, max-age=86400" }); return response; };
  const file = (root, relative, request, response) => serveFile(root, { url: `/${relative.split(path.sep).map(encodeURIComponent).join("/")}`, method: request.method, headers: request.headers }, response);
  const project = async (url) => {
    const key = url.searchParams.get("p") ?? ".";
    const dir = projectDir(workspace, key);
    if (!dir || !(await stat(dir).catch(() => null))?.isDirectory() || !(await isProject(dir))) throw fail(404, "no such project");
    return { key, dir };
  };

  // A file of a planned video's live preview, built from the plan as it is now.
  const servePlan = async (dir, relative, request, response) => {
    const state = await storyboardState(dir);
    if (!state.planned) throw fail(404, "this video is not planned yet (launchclip finish <project> --plan-only)");
    const root = await storyboardPreview(dir, state.sha, adapters);
    // The player page is built anew from the plan's own files, so a fix to the player reaches a video planned before it.
    if (relative === "index.html" && existsSync(path.join(root, "preview.json")) && existsSync(path.join(root, "composition.html"))) {
      const page = playerPage(JSON.parse(await readFile(path.join(root, "preview.json"), "utf8")), await readFile(path.join(root, "composition.html"), "utf8"));
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      return response.end(request.method === "HEAD" ? undefined : page);
    }
    return file(root, relative, request, response);
  };

  let saving = Promise.resolve();
  const jobs = createShootJobs();
  // Notes sent while the agent is busy wait their turn: once the job ends, one run works every open note of the video.
  const queuedNotes = new Map();
  // One presenter is made at a time.
  let presenting = Promise.resolve();
  // Who can do the making: the agent the person agreed to, an agent they could agree to, and whether launchclip make has a key.
  // The pages ask every few seconds: which programs are installed is looked up once in a while, not on every poll.
  const seen = new Map();
  const installed = adapters.agentInstalled ?? ((bin) => {
    const kept = seen.get(bin);
    if (kept && Date.now() - kept.at < 30000) return kept.is;
    const is = onPath(bin);
    seen.set(bin, { at: Date.now(), is });
    return is;
  });
  const helpers = async () => ({ agent: await agentState({ env, installed }), make_model: makeModelReady(env) });
  const fields = async (request) => { try { const value = JSON.parse((await body(request)).toString("utf8") || "{}"); if (value && typeof value === "object" && !Array.isArray(value)) return value; } catch { /* said below */ } throw fail(400, "the request is not a JSON object"); };
  // A project made outside a block (an agent's video) is a block of one on the Shoot pages: the same storyboard, as a video of its own.
  const single = async (key, blocks) => {
    const dir = key ? projectDir(workspace, key) : null;
    if (!dir || !existsSync(path.join(dir, "storyboard.json")) || isBlock(dir)) return null;
    if (blocks.some((entry) => key.startsWith(entry.key === "." ? "videos/" : `${entry.key}/videos/`))) return null;
    return { key, dir, single: true };
  };
  const block = async (url) => {
    const key = url.searchParams.get("b"), blocks = await findBlocks(workspace);
    const found = blocks.find((entry) => entry.key === key) ?? (await single(key, blocks));
    if (!found) throw fail(404, "no such shoot block");
    return found;
  };

  // A video of a block, by its id in the plan: the id is looked up, never joined into a path as given.
  const blockVideo = async (found, id) => {
    if (found.single) {
      if (id !== ONE) throw fail(404, "no such video in this project");
      return { id: ONE, n: 1, title: (await videoOfItsOwn(found.dir)).title, kind: "faceless", single: true, dir: found.dir, key: found.key };
    }
    const plan = await readPlan(found.dir).catch(() => null);
    const index = plan?.videos.findIndex((video) => video.id === id) ?? -1;
    if (index < 0) throw fail(404, "no such video in this block");
    const video = plan.videos[index];
    return { id: video.id, n: index + 1, title: video.title, kind: video.kind, dir: path.join(found.dir, "videos", video.id), key: found.key === "." ? `videos/${video.id}` : `${found.key}/videos/${video.id}` };
  };

  async function handle(request, response) {
    const url = new URL(request.url, `http://127.0.0.1:${port}`);
    const route = url.pathname;
    const reading = request.method === "GET" || request.method === "HEAD";
    const remote = !LOOPBACK.has(request.socket.remoteAddress);
    if (remote) {
      if (!lan.some((address) => request.headers.host === `${address}:${port}`)) throw fail(403, "this server answers its own addresses only");
      if (!reading || !LAN_ROUTES.test(route)) throw fail(403, "another device gets the shot list only; everything else is on the computer running the studio");
    }
    // Tailscale hands its requests over from this machine, under the tailnet name: that exact Host, and nothing else that is not 127.0.0.1.
    const viaTailnet = !remote && Boolean(tailnet?.host) && request.headers.host === tailnet.host;
    // Your own devices on the tailnet get the whole studio, the same as this computer: one interface everywhere.
    if (!viaTailnet && !remote && !hostAllowed(request, port)) throw fail(403, "this server answers on 127.0.0.1 only");
    if (!reading && !(viaTailnet ? request.headers.origin === tailnet.origin : writeAllowed(request, port))) throw fail(403, "writes are accepted from the studio's own pages only");
    const phoneAddress = (key) => (tailnet?.origin ? `${tailnet.origin}/shoot?b=${encodeURIComponent(key)}` : lan.length ? `http://${lan[0]}:${port}/shoot?b=${encodeURIComponent(key)}` : null);

    if (reading) {
      if (route === "/" || route === "/review") return file(PAGES, route === "/" ? "gallery.html" : "review.html", request, response);
      if (route === "/shoot") {
        // The pages were Overview, Film, Takes and Drafts; an address saved from then lands on the step that took their place.
        const moved = LEGACY_VIEWS[url.searchParams.get("view")];
        if (moved) { url.searchParams.set("view", moved); response.writeHead(302, { location: `/shoot?${url.searchParams}` }); return response.end(); }
        return file(PAGES, "shoot.html", request, response);
      }
      if (route === "/api/shoot") {
        const blocks = await findBlocks(workspace);
        const key = url.searchParams.get("b") ?? blocks[0]?.key;
        const block = blocks.find((entry) => entry.key === key) ?? (await single(key, blocks));
        const list = blocks.map((entry) => ({ key: entry.key, name: entry.key === "." ? path.basename(entry.dir) : entry.key }));
        // What this caller may use: every page and action ("full"), or the cue cards and the shot list, read-only ("list"). The page shows what this says.
        // A device on the tailnet has the Shoot pages in full and is told it is one, so the page does not offer the gallery and review it would be refused.
        const access = remote ? "list" : "full";
        // phone: where the person's phone opens the studio, when Tailscale serves it.
        const phone = tailnet?.origin ?? null;
        if (!block) return json(response, 200, { local: !remote, access, tailnet: viaTailnet, phone, blocks: list, block: null });
        // A plan that cannot be filmed is shown as its problems, not as a broken page.
        const sheet = block.single ? singleSheet(await videoOfItsOwn(block.dir)) : await readPlan(block.dir).then(shootSheet, (error) => ({ error: error.message }));
        return json(response, 200, { local: !remote, access, tailnet: viaTailnet, phone, blocks: list, block: { key: block.key, name: path.basename(block.dir), ...(sheet.error ? { error: sheet.error } : { sheet }) } });
      }
      if (route === "/api/shoot/overview") {
        // The block home: where the block is, what to do next, and what a long job is saying.
        const found = await block(url);
        const overview = await blockOverview(found.dir, { key: found.key, freeBytes: adapters.freeBytes });
        return json(response, 200, { ...overview, name: path.basename(found.dir), folder: found.dir, phone: phoneAddress(found.key), phone_films: Boolean(tailnet?.origin), tailscale_problem: tailnet?.problem ?? null, lan: Boolean(options.lan), ...(await helpers()), asks: { make: agentAsk("make") }, job: jobs.get(found.dir) });
      }
      if (route === "/api/agent") return json(response, 200, (await helpers()).agent);
      if (route === "/api/shoot/job") return json(response, 200, { job: jobs.get((await block(url)).dir) });
      if (route === "/api/shoot/takes") {
        const found = await block(url), { dir } = found;
        if (found.single) return json(response, 200, { takes: (await readTakes(dir)).takes, report: null, videos: [] });
        const plan = await readPlan(dir).catch((error) => { throw fail(422, error.message); });
        const { takes } = await readTakes(dir);
        return json(response, 200, { takes, report: takesReport(plan, takes), videos: plan.videos.map((video, index) => ({ video, n: index + 1 })).filter(({ video }) => video.kind === "filmed").map(({ video, n }) => ({ id: video.id, n, title: video.title, scenes: video.scenes.map((scene) => ({ id: scene.id, lines: scene.lines })), broll: video.scenes.flatMap((scene) => scene.broll ?? []).map((request) => ({ id: request.id, what: request.what, source: request.source })) })) });
      }
      if (route === "/api/shoot/storyboard") {
        const found = await block(url);
        const video = await blockVideo(found, url.searchParams.get("v"));
        const state = await storyboardState(video.dir);
        const { dir, ...shown } = video;
        // The storyboard is there from the plan on: cards from the plan, the takes kept so far and, once planned, the planned scenes.
        const [taken, notes, files] = [await readTakes(found.dir), await readNotes(dir).catch(() => ({ notes: [] })), await renders(dir)];
        const board = found.single ? singleCards(await videoOfItsOwn(dir), taken.takes) : videoCards(await readPlan(found.dir), video.id, { takes: taken.takes, story: state.planned ? await plannedStory(dir) : null, words: state.words });
        // A take LaunchClip could not place is shown on the card it most likely belongs to, when that is a card of this video.
        const loose = taken.takes.filter((take) => (take.status === "ambiguous" || (take.status === "unmatched" && take.why !== "left out by hand")) && take.candidates?.[0]?.video === video.id)
          .map(({ id, file, start, end, heard, why, candidates }) => ({ id, file, start, end, heard, why, guess: candidates[0].scene ? { scene: candidates[0].scene } : { broll: candidates[0].broll } }));
        return json(response, 200, { video: shown, ...state, single: Boolean(found.single), timings: found.single ? await readTimings(dir) : undefined, draft: isDraft(dir), loose, phone: phoneAddress(found.key), phone_films: Boolean(tailnet?.origin), studio: await studioVersion(started), stage: board.stage, cards: board.cards, to_film: board.to_film, notes: notes.notes, latest: files[0] ?? null, rendered: (await renders(dir)).length > 0, preview: state.planned ? `/shoot/sb/${encodeURIComponent(found.key)}/${encodeURIComponent(video.id)}/index.html` : null, ...(await helpers()), asks: { draft: agentAsk("draft", { video }), plan: agentAsk("plan", { video }), approve: agentAsk("approve", { video }), note: agentAsk("note", { video }) }, job: jobs.get(found.dir) });
      }
      // The live preview of a planned video, built from the plan as it is now: the storyboard's frames are this page, paused.
      const frame = /^\/shoot\/sb\/([^/]+)\/([^/]+)\/(.+)$/.exec(route);
      if (frame) {
        url.searchParams.set("b", decodeURIComponent(frame[1]));
        const found = await block(url);
        const video = await blockVideo(found, decodeURIComponent(frame[2]));
        return servePlan(video.dir, decodeURIComponent(frame[3]), request, response);
      }
      // The live preview of a project's plan: its storyboard, played with its voice and music before anything renders.
      const board = /^\/sb\/([^/]+)\/(.+)$/.exec(route);
      if (board) {
        url.searchParams.set("p", decodeURIComponent(board[1]));
        return servePlan((await project(url)).dir, decodeURIComponent(board[2]), request, response);
      }
      if (route.startsWith("/shoot/take/")) {
        // A take is played from where it lies; only files the block's own takes.json names are served.
        const { dir } = await block(url);
        const take = (await readTakes(dir)).takes.find((entry) => entry.id === route.slice(12));
        // A video of its own may have a screenshot or photo for a scene.
        if (!take || !(FOOTAGE.test(take.file) || (STILL.test(take.file) && take.source === "studio"))) throw fail(404, "no such take");
        const target = takeFile(dir, take);
        return file(path.dirname(target), path.basename(target), request, response);
      }
      if (route.startsWith("/static/")) {
        const target = safeJoin(PAGES, route.slice(8));
        if (!target) throw fail(404, "not found");
        return file(PAGES, path.relative(PAGES, target), request, response);
      }
      if (route === "/vendor/gsap.min.js") {
        const library = gsapFile();
        if (!library) throw fail(404, "not found");
        return file(path.dirname(library), path.basename(library), request, kept(response));
      }
      if (route === "/api/presenter") return json(response, 200, presenterStatus(env));
      if (route === "/api/catalogue") { const all = await catalogue(), status = presenterStatus(env); return json(response, 200, { ...withPresenter(all, status), controls: { ...all.controls, presenter: status } }); }
      // A starter recipe's rendered example, with its sound.
      const example = /^\/recipe\/([a-z0-9][a-z0-9-]*)\/example\.mp4$/.exec(route);
      if (example) {
        // A local render, else the published file, fetched once and kept (src/studio/examples.js).
        const video = await exampleVideo(example[1]);
        if (!video) throw fail(404, "no example video");
        return file(path.dirname(video), path.basename(video), request, kept(response));
      }
      if (route.startsWith("/sample/")) {
        const target = safeJoin(samples.root, route.slice(8));
        const [kind, name, ...deeper] = route.slice(8).split("/");
        if (!target || !kind || !name) throw fail(404, "not found");
        // <kind>/<name>.<ext> is a sample, made on demand; anything deeper is a font or asset its page loads.
        if (!deeper.length) {
          const made = await samples.file(kind, decodeURIComponent(name), await sampleOptions(url.searchParams));
          // A sample is the same for the life of the server, so a card scrolled back to costs nothing; a footage page follows the presenter clip.
          return file(samples.root, path.relative(samples.root, made), request, kind === "footage" || kind === "recipe" ? response : kept(response));
        }
        return file(samples.root, path.relative(samples.root, target), request, kept(response));
      }
      if (route === "/api/sound") return json(response, 200, await samples.facts(String(url.searchParams.get("kind")), String(url.searchParams.get("id"))));
      if (route === "/api/flags") return json(response, 200, await readFlags(workspace));
      if (route === "/api/projects") {
        const all = await findProjects(workspace);
        return json(response, 200, { workspace: path.basename(workspace), projects: await Promise.all(all.map(async ({ key, dir }) => {
          const notes = await readNotes(dir).catch(() => ({ notes: [] }));
          const files = await renders(dir);
          // Approved: the person approved a draft on the Review step (its approval note).
          const approved = notes.notes.some((note) => note.mark === "approve" && !note.scene && String(note.note).startsWith("Draft approved"));
          // planned: when its storyboard became playable, so a video waiting for approval is found before older renders.
          const planned = await stat(path.join(dir, "PLAYER-MANIFEST.json")).then((info) => info.mtime.toISOString(), () => null);
          // Its size and length for the sidebar, as the storyboard says them; null when it does not.
          const format = await readFile(path.join(dir, "storyboard.json"), "utf8").then((text) => JSON.parse(text)?.format ?? {}, () => ({}));
          const given = (value) => (Number.isFinite(value) && value > 0 ? value : null);
          return { key, name: projectName(key, dir), latest: files[0] ?? null, planned, drafts: files.length, approved, width: given(format.width), height: given(format.height), seconds: given(format.duration), open: notes.notes.filter((note) => note.status === "open").length, notes: notes.notes.length };
        })) });
      }
      if (route === "/api/project") {
        const { key, dir } = await project(url);
        const detail = await projectDetail(key, dir);
        // A video of its own has its storyboard on the Storyboard page, like every other video: the review page sends it there before a render.
        if (await single(key, await findBlocks(workspace))) detail.storyboard.page = `/shoot?b=${encodeURIComponent(key)}&view=storyboard&v=${ONE}`;
        return json(response, 200, detail);
      }
      if (route.startsWith("/media/")) {
        const { dir } = await project(url);
        const relative = route.slice(7);
        const target = safeJoin(dir, relative);
        // Of a project, only its renders and the screenshots on its notes are served.
        const allowed = target && ((relative.startsWith("renders/") && VIDEO.test(target)) || (relative.startsWith(`${SHOTS_DIR}/`) && /\.(png|jpe?g)$/i.test(target)));
        if (!allowed) throw fail(404, "not found");
        return file(dir, path.relative(dir, target), request, response);
      }
      throw fail(404, "not found");
    }

    if (request.method === "POST" && route === "/api/shoot/take") {
      // The recording is streamed to the block as it arrives; one take is saved at a time so the list of takes is never written twice at once.
      const found = await block(url), { dir } = found;
      const mark = url.searchParams.get("mark") || null;
      const plan = found.single ? singleTakesPlan(await videoOfItsOwn(dir)) : null;
      const save = saving.then(() => saveStudioTake(dir, { video: url.searchParams.get("video"), scene: url.searchParams.get("scene"), broll: url.searchParams.get("broll"), mark, type: request.headers["content-type"], plan, pass: url.searchParams.get("pass") || null }, request, adapters.takes));
      saving = save.catch(() => {});
      const take = await save.catch((error) => { throw fail(error.status ?? 500, error.message); });
      // The agent that made the video reads its notes: the file is named on its scene, to be put in.
      if (found.single) {
        const scene = (await videoOfItsOwn(dir)).scenes.find((entry) => entry.id === take.scenes[0]);
        await addNote(dir, { note: fileNote(take), mark: "change", scene: scene.id, start: scene.start, end: scene.end, author: "page" });
      }
      return json(response, 201, take);
    }
    // One recording for the whole video (Record the video): a take for each scene the person marked, on the same file.
    if (request.method === "POST" && route === "/api/shoot/run") {
      const { dir } = await block(url);
      let marks;
      try { marks = JSON.parse(url.searchParams.get("marks") ?? "[]"); } catch { throw fail(400, "marks must be a JSON list of {scene, start, end}"); }
      const save = saving.then(() => saveStudioRun(dir, { video: url.searchParams.get("video"), marks, type: request.headers["content-type"] }, request, adapters.takes));
      saving = save.catch(() => {});
      return json(response, 201, { takes: await save.catch((error) => { throw fail(error.status ?? 500, error.message); }) });
    }
    // The camera recorded with a screen take (Record screen + camera), sent once the screen take is saved.
    const cameraOf = /^\/api\/shoot\/take\/(t\d+)\/camera$/.exec(route)?.[1];
    if (cameraOf && request.method === "POST") {
      const { dir } = await block(url);
      const save = saving.then(() => saveTakeCamera(dir, cameraOf, { type: request.headers["content-type"], offset: url.searchParams.get("offset") ?? 0 }, request, adapters.takes));
      saving = save.catch(() => {});
      return json(response, 201, await save.catch((error) => { throw fail(error.status ?? 500, error.message); }));
    }
    const takeId = /^\/api\/shoot\/take\/(t\d+)$/.exec(route)?.[1];
    if (takeId && request.method === "DELETE") {
      const { dir } = await block(url);
      return json(response, 200, await removeStudioTake(dir, takeId).catch((error) => { throw fail(error.status ?? 500, error.message); }));
    }
    if (route === "/api/presenter" && request.method === "POST") {
      // A photo or short clip of the person: framed 9:16 and cut out here, then the gallery plays it in place of the stand-in.
      const name = path.basename(String(url.searchParams.get("name") ?? ""));
      if (!PHOTO.test(name) && !CLIP.test(name)) throw fail(415, "a presenter is a photo (jpg, png, webp, heic) or a short clip (mp4, mov, webm)");
      const work = await mkdtemp(path.join(os.tmpdir(), "launchclip-upload-"));
      try {
        const input = path.join(work, `upload${path.extname(name).toLowerCase()}`);
        let size = 0;
        const out = createWriteStream(input);
        try {
          for await (const chunk of request) { size += chunk.length; if (size > PRESENTER_MAX_BYTES) throw fail(413, "the file is too large: a photo, or a clip of a few seconds, is enough"); if (!out.write(chunk)) await new Promise((resolve) => out.once("drain", resolve)); }
        } finally { await new Promise((resolve) => out.end(resolve)); }
        if (!size) throw fail(400, "the file is empty");
        const made = presenting.then(() => (adapters.makePresenter ?? makePresenter)(input, name, { env }));
        presenting = made.catch(() => {});
        const result = await made.catch((error) => { throw fail(error.status ?? 500, error.message); });
        return json(response, 201, { kind: result.kind, seconds: result.seconds, presenter: presenterStatus(env) });
      } finally { await rm(work, { recursive: true, force: true }); }
    }
    if (route === "/api/presenter" && request.method === "DELETE") { await resetPresenter({ env }); return json(response, 200, { presenter: presenterStatus(env) }); }
    if (request.method === "POST" && route === "/api/shoot/footage") {
      // A file dropped on the Film page goes into the block's footage folder, under its own name made safe.
      const { dir } = await block(url);
      const name = path.basename(String(url.searchParams.get("name") ?? "")).replace(/[^\w .()-]+/g, "_").replace(/^\.+/, "");
      if (!name || !FOOTAGE.test(name)) throw fail(415, "footage is a video or sound file (mp4, mov, m4v, webm, mkv, mp3, m4a, wav, aac)");
      const folder = path.join(dir, FOOTAGE_DIR);
      await mkdir(folder, { recursive: true });
      let target = path.join(folder, name);
      // A second file of the same name is kept beside the first, not over it.
      for (let n = 2; existsSync(target); n += 1) target = path.join(folder, `${path.parse(name).name}-${n}${path.extname(name)}`);
      const partial = `${target}.part`;
      try {
        let size = 0;
        const out = createWriteStream(partial);
        try {
          for await (const chunk of request) { size += chunk.length; if (size > FOOTAGE_MAX_BYTES) throw fail(413, "the file is too large to take through the page; copy it into the block's footage folder instead"); if (!out.write(chunk)) await new Promise((resolve) => out.once("drain", resolve)); }
        } finally { await new Promise((resolve) => out.end(resolve)); }
        if (!size) throw fail(400, "the file is empty");
        await rename(partial, target);
      } finally { await rm(partial, { force: true }); }
      return json(response, 201, { file: `${FOOTAGE_DIR}/${path.basename(target)}` });
    }
    // The person's yes to one installed agent command, kept for this user; and taking it back. No request carries a command.
    if (route === "/api/agent" && request.method === "POST") return json(response, 200, { configured: await agreeAgent(String((await fields(request)).id ?? ""), { env, installed }).catch((error) => { throw fail(error.status ?? 500, error.message); }), detected: [] });
    if (route === "/api/agent" && request.method === "DELETE") { await forgetAgent(env); return json(response, 200, (await helpers()).agent); }
    // Start the agreed agent on a block with one task. The one place an agent is started from.
    const startAgent = async (found, agent, task, options) => {
      if (jobs.busy(found.dir)) {
        if (task !== "note") throw fail(409, `this block is busy (${jobs.get(found.dir).kind}); one job runs on a block at a time. Stop it, or ask again when it ends`);
        // Notes sent while the agent is busy wait as one run that works every open note: queueing one note per run kept only the last.
        queuedNotes.set(found.dir, { found, agent, options: { ...options, note: undefined } });
        return { ...jobs.get(found.dir), queued: true };
      }
      const text = agentTask(task, options);
      const then = () => { const next = queuedNotes.get(found.dir); if (!next) return; queuedNotes.delete(found.dir); startAgent(next.found, next.agent, "note", next.options).catch(() => {}); };
      return jobs.start(found.dir, "agent", (log, control) => (adapters.runAgent ?? runAgent)(found.dir, text, { command: agent.command, log, control, env }), { then });
    };
    if (request.method === "POST" && route === "/api/shoot/agent") {
      // Hand a task to the agent the person agreed to: make the block, plan or render one video, or work its notes.
      const found = await block(url);
      const { task, video: id, only, note, sha } = await fields(request);
      const agent = await readAgent(env);
      if (!agent) throw fail(409, "no agent is set up yet: the page asks before it starts one");
      if (!["make", "draft", "plan", "approve", "note"].includes(task)) throw fail(400, "an agent task is make, draft, plan, approve or note");
      const video = task === "make" ? null : await blockVideo(found, id);
      if (task === "draft" && video.kind !== "filmed") throw fail(409, "only a filmed video is planned before filming; a faceless one is planned from its voiceover");
      // A plan on the stand-in is for looking at: what renders is the real take, re-timed.
      if (task === "approve" && isDraft(video.dir)) throw fail(409, "this storyboard is on a stand-in: film it first, then approve the real one");
      // An approval is of the storyboard the person was looking at: a plan changed since then is looked at again first.
      const planned = task === "approve" ? await storyboardState(video.dir) : null;
      if (planned && !planned.planned) throw fail(409, "this video has no storyboard to approve yet");
      if (planned && sha !== planned.sha) throw fail(409, "the storyboard changed since this page showed it; look at it again, then approve");
      return json(response, 202, { job: await startAgent(found, agent, task, { only: Array.isArray(only) ? only.filter((entry) => typeof entry === "string" && /^[\w-]+$/.test(entry)) : [], video, note: /^n\d+$/.test(String(note)) ? note : undefined, sha: planned?.sha }) });
    }
    if (request.method === "POST" && route === "/api/shoot/job/stop") {
      const found = await block(url);
      // Stop is everything: notes waiting their turn are not started either (they stay open on their scenes).
      queuedNotes.delete(found.dir);
      if (!jobs.stop(found.dir)) throw fail(409, "nothing that can be stopped is running on this block");
      return json(response, 202, { job: jobs.get(found.dir) });
    }
    if (request.method === "POST" && route === "/api/shoot/storyboard/note") {
      // A note on a card. A video that is only a plan has no folder yet: the note makes it, so it can be said before anything else exists.
      const video = await blockVideo(await block(url), url.searchParams.get("v"));
      let fields;
      try { fields = JSON.parse((await body(request)).toString("utf8")); } catch { throw fail(400, "the note is not JSON"); }
      if (!fields || typeof fields !== "object" || Array.isArray(fields)) throw fail(400, "the note is not an object");
      await mkdir(video.dir, { recursive: true });
      const { note, mark, card, start, end } = fields;
      return json(response, 201, await addNote(video.dir, { note, mark, scene: card, start, end, author: "page" }).catch((error) => { throw fail(400, error.message); }));
    }
    const change = /^\/api\/shoot\/storyboard\/(accept|undo)$/.exec(route)?.[1];
    if (request.method === "POST" && change) {
      const video = await blockVideo(await block(url), url.searchParams.get("v"));
      const id = String(url.searchParams.get("c") ?? "");
      return json(response, 200, await (change === "undo" ? undoChange : acceptChange)(video.dir, id).catch((error) => { throw fail(/^no change/.test(error.message) ? 404 : 409, error.message); }));
    }
    if (request.method === "POST" && (route === "/api/shoot/storyboard/plan" || route === "/api/shoot/storyboard/approve")) {
      // Planning stops with the video playable and nothing rendered; approving renders the plan that is in the project.
      const found = await block(url);
      const video = await blockVideo(found, url.searchParams.get("v"));
      // With an agent agreed to, the buttons that plan and render are its work: the page needs to know nothing more.
      const agent = await readAgent(env);
      // A video of its own is rendered by the agent that made it, from its plan: with no agent agreed to here, the approval note is the hand-over.
      if (found.single && (!agent || route.endsWith("/plan"))) throw fail(409, "this video is rendered by your agent: tell it \"render it\" (it sees your approval)");
      if (agent) {
        // Approved as planned scenes: render that plan. Approved as the plan's cards, before any scene is planned: build the video from the plan.
        const approving = route.endsWith("/approve"), state = approving ? await storyboardState(video.dir) : null, planned = state?.planned ? state : null;
        const seen = url.searchParams.get("sha");
        if (planned && seen && seen !== planned.sha) throw fail(409, "the storyboard changed since this page showed it; look at it again, then approve");
        // A plan made before filming is approved as a plan: the agent cuts the take, re-times the plan to it and renders.
        if (found.single && !planned) throw fail(409, "this video has no storyboard to approve yet");
        const task = !approving ? "plan" : planned && !isDraft(video.dir) ? "approve" : "build";
        return json(response, 202, { job: await startAgent(found, agent, task, { video, sha: task === "approve" ? planned.sha : undefined }) });
      }
      if (!adapters.make && !makeModelReady(env)) throw fail(409, "launchclip make has no model key on this computer; hand this to your agent instead (it needs no key)");
      const makeFlags = route.endsWith("/approve") ? ["--stop-after", "storyboard", "--approve", "storyboard"] : ["--stop-after", "storyboard"];
      return json(response, 202, { job: jobs.start(found.dir, route.endsWith("/approve") ? "make" : "plan", (log) => (adapters.make ?? makeBlock)(found.dir, { only: [video.id], makeFlags, again: true }, { log, ...adapters.makeAdapters })) });
    }
    if (request.method === "POST" && (route === "/api/shoot/sort" || route === "/api/shoot/make")) {
      const found = await block(url);
      if (route === "/api/shoot/sort") return json(response, 202, { job: jobs.start(found.dir, "sort", (log) => (adapters.ingest ?? ingestFootage)(found.dir, {}, { log, ...adapters.ingestAdapters })) });
      let asked = {};
      try { asked = JSON.parse((await body(request)).toString("utf8") || "{}"); } catch { throw fail(400, "the request is not JSON"); }
      const wanted = Array.isArray(asked.only) ? asked.only.filter((id) => typeof id === "string" && /^[\w-]+$/.test(id)) : [];
      // Make is the agent's work when the person agreed to one; launchclip make with a key is asked for by name.
      const agent = asked.with === "key" ? null : await readAgent(env);
      if (agent) return json(response, 202, { job: await startAgent(found, agent, "make", { only: wanted }) });
      // Making with an API key is billed to the person: it runs only when asked for by name, never because a key happens to be set.
      if (asked.with !== "key") throw fail(409, "no agent is set up for this page yet: say yes to one, or ask for launchclip make with your API key by name");
      // The page says so before the button; the server holds the line too.
      if (!adapters.make && !makeModelReady(env)) throw fail(409, "launchclip make has no model key on this computer; hand this to your agent instead (it needs no key)");
      const only = wanted;
      return json(response, 202, { job: jobs.start(found.dir, "make", (log) => (adapters.make ?? makeBlock)(found.dir, { only, makeFlags: [] }, { log, ...adapters.makeAdapters })) });
    }
    if (request.method === "POST" && route === "/api/shoot/assign") {
      const { dir } = await block(url);
      let fields;
      try { fields = JSON.parse((await body(request)).toString("utf8")); } catch { throw fail(400, "the assignment is not JSON"); }
      const { take, target, mark } = fields ?? {};
      if (typeof take !== "string" || (target !== undefined && typeof target !== "string")) throw fail(400, "an assignment names a take and where it goes");
      return json(response, 200, await assignTake(dir, take, target, mark === undefined ? {} : { mark }).catch((error) => { throw fail(400, error.message); }));
    }
    if (request.method === "POST" && route === "/api/flags") {
      let fields;
      try { fields = JSON.parse((await body(request)).toString("utf8")); } catch { throw fail(400, "the flag is not JSON"); }
      if (!fields || typeof fields !== "object" || Array.isArray(fields)) throw fail(400, "the flag is not an object");
      const { piece, verdict, note, measured } = fields;
      return json(response, 200, { flag: await setFlag(workspace, { piece, verdict: verdict ?? null, note, measured }).catch((error) => { throw fail(400, error.message); }) });
    }
    if (request.method === "DELETE" && route === "/api/video") {
      // A video, a block with no videos yet, or a project goes to the Trash (src/studio/trash.js), never rm.
      const toTrash = (dir) => moveToTrash(dir, { workspace, ...adapters.trash });
      // A job on a block works in its folder: nothing inside it, or holding it, is deleted while it runs.
      const within = (inner, outer) => inner === outer || inner.startsWith(`${outer}${path.sep}`);
      const refuseBusy = async (dir) => { if ((await findBlocks(workspace)).some((entry) => jobs.busy(entry.dir) && (within(dir, entry.dir) || within(entry.dir, dir)))) throw fail(409, "a job is running on this video's block; stop it or wait for it to end, then delete"); };
      if (url.searchParams.has("b")) {
        const found = await block(url);
        const id = url.searchParams.get("v");
        await refuseBusy(found.dir);
        const file = path.join(found.dir, PLAN_FILE);
        const plan = await readFile(file, "utf8").then(JSON.parse, () => null);
        const videos = Array.isArray(plan?.videos) ? plan.videos : [];
        const video = id ? await blockVideo(found, id) : null;
        // A block left with no video goes as a whole.
        if (!video || videos.every((entry) => entry.id === video.id)) {
          if (found.dir === workspace) throw fail(409, "this shoot block is the studio's folder itself; it is not deleted from here");
          return json(response, 200, { trashed: found.key, block: true, where: await toTrash(found.dir) });
        }
        const where = existsSync(video.dir) ? await toTrash(video.dir) : null;
        // A setup only the deleted video used goes with it: the plan says every setup is filmed.
        const left = videos.filter((entry) => entry.id !== video.id), used = (setup) => left.some((entry) => entry.scenes?.some((scene) => scene.setup === setup.id));
        await writeFile(file, `${JSON.stringify({ ...plan, videos: left, ...(Array.isArray(plan.setups) ? { setups: plan.setups.filter(used) } : {}) }, null, 2)}\n`);
        return json(response, 200, { trashed: video.key, block: false, where });
      }
      const { key, dir } = await project(url);
      if (dir === workspace) throw fail(409, "this project is the studio's folder itself; it is not deleted from here");
      await refuseBusy(dir);
      return json(response, 200, { trashed: key, block: false, where: await toTrash(dir) });
    }
    const { dir } = await project(url);
    if (request.method === "POST" && route === "/api/shots") return json(response, 201, { path: await saveShot(dir, await body(request)).catch((error) => { throw fail(error.status ?? 400, error.message); }) });
    if (request.method === "POST" && route === "/api/notes") {
      let fields;
      try { fields = JSON.parse((await body(request)).toString("utf8")); } catch { throw fail(400, "the note is not JSON"); }
      if (!fields || typeof fields !== "object" || Array.isArray(fields)) throw fail(400, "the note is not an object");
      const { note, mark, scene, start, end, shots, render } = fields;
      return json(response, 201, await addNote(dir, { note, mark, scene, start, end, shots, render, author: "page" }).catch((error) => { throw fail(400, error.message); }));
    }
    const id = /^\/api\/notes\/(n\d+)$/.exec(route)?.[1];
    if (id && request.method === "DELETE") return json(response, 200, await removeNote(dir, id).catch((error) => { throw fail(404, error.message); }));
    if (id && request.method === "POST" && url.searchParams.get("do") === "reopen") return json(response, 200, await reopenNote(dir, id).catch((error) => { throw fail(404, error.message); }));
    throw fail(404, "not found");
  }

  const server = http.createServer((request, response) => {
    handle(request, response).catch((error) => {
      if (response.headersSent) { response.end(); return; }
      json(response, error.status ?? 500, { error: error.status ? error.message : String(error.message ?? error).replace(/\s*\n\s*/g, " ").slice(0, 300) });
    });
  });
  const wanted = options.port == null ? STUDIO_PORT : Number(options.port);
  if (!Number.isInteger(wanted) || wanted < 0 || wanted > 65535) throw new Error("--port must be a port number");
  port = await listen(server, wanted, options.lan ? "0.0.0.0" : "127.0.0.1");
  const url = `http://127.0.0.1:${port}/`;
  // Asked for by its option only: one Serve mapping is turned on, and the same one is turned off when the studio closes.
  if (options.tailscale) {
    const served = await serveStudio(port, adapters.tailscale ?? runTailscale);
    tailnet = served.ok ? served : { problem: served.problem };
  }
  const projects = await findProjects(workspace);
  const review = projects.length ? `${url}review${projects.length === 1 ? `?p=${encodeURIComponent(projects[0].key)}` : ""}` : null;
  if (options.open !== false) await (adapters.open ?? openBrowser)(review && projects.length === 1 ? review : url);
  const blocks = await findBlocks(workspace);
  const shootPath = blocks.length ? `shoot${blocks.length === 1 ? `?b=${encodeURIComponent(blocks[0].key)}` : ""}` : null;
  return {
    shoot: shootPath && `${url}${shootPath}`, phone: shootPath && (tailnet?.origin ? `${tailnet.origin}/${shootPath}` : lan.length ? `http://${lan[0]}:${port}/${shootPath}` : null), lan: Boolean(options.lan),
    tailscale: options.tailscale ? (tailnet.origin ? { origin: tailnet.origin, started: tailnet.started, https_port: tailnet.port } : { problem: tailnet.problem }) : null,
    url, review, port, workspace, projects: projects.map((entry) => entry.key),
    close: async () => { await tailnet?.stop?.().catch(() => {}); await new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); }); await samples.close(); }
  };
}

export function formatStudioSummary(result) {
  return [
    `gallery: ${result.url}`,
    result.review ? `review:  ${result.review}${result.projects.length > 1 ? ` (${result.projects.length} projects)` : ""}` : `review:  no project under ${result.workspace} yet (a folder with storyboard.json or renders/)`,
    ...(result.shoot ? [`shoot:   ${result.shoot}`] : []),
    ...(result.tailscale?.origin
      ? [result.phone ? `phone:   ${result.phone} (the Shoot pages, filming included, for your own devices on Tailscale)` : `phone:   ${result.tailscale.origin}/shoot (no shoot block in this folder yet)`,
        result.tailscale.started ? `         Tailscale serves it on port ${result.tailscale.https_port} until the studio stops` : `         Tailscale was already serving it on port ${result.tailscale.https_port}; that is left as it is`]
      : result.tailscale?.problem ? result.tailscale.problem.split("\n").map((line, index) => `${index ? "        " : "phone:  "} ${line}`)
        : result.phone ? [`phone:   ${result.phone} (the shot list only, for devices on this network)`] : result.lan ? ["phone:   --lan is on, but this machine has no local network address or the folder has no shoot block"] : []),
    "notes left on the review page: launchclip notes list <project>",
    "Ctrl+C stops it"
  ].join("\n") + "\n";
}
