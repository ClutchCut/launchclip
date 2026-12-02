import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { PLAN_FILE } from "../src/shoot/plan.js";
import { lanAddresses, startStudio } from "../src/studio/server.js";
import { acceptChange, changedScenes, storyboardPreview, storyboardState, undoChange } from "../src/studio/storyboard.js";
import { samplePlan } from "./helpers/shoot.js";
import { formatTimings, markStage, readTimings, spoken } from "../src/timings.js";
import { captureFilter, lastExchange, mainStep, newestChange, readLayout } from "../src/studio/pages/storyboard-steps.js";

const STORY = ".launchclip/finish/story.resolved.json";
const story = (headline, extra = []) => ({ scenes: [{ id: "hook", start: 0, end: 2, params: { headline } }, { id: "list", start: 2, end: 5, params: { title: "Three things" } }, ...extra] });

// A planned project as `finish --plan-only` leaves it: the authored storyboard, the resolved story and the manifest that names it.
async function planned(dir, headline = "Feed by weight") {
  await mkdir(path.join(dir, path.dirname(STORY)), { recursive: true });
  await writeFile(path.join(dir, "PLAYER-MANIFEST.json"), JSON.stringify({ story: STORY, format: { width: 1080, height: 1920, duration: 5 }, files: [{ path: STORY }, { path: "NARRATION.json" }, { path: "assets/recording.mp4" }, { path: "../outside.json" }] }));
  await writeFile(path.join(dir, "NARRATION.json"), JSON.stringify({ words: [{ text: "Feed", start: 0.1, end: 0.4, extra: 1 }] }));
  await replan(dir, headline);
  return dir;
}
async function replan(dir, headline, extra) {
  await writeFile(path.join(dir, "storyboard.json"), JSON.stringify({ authored: headline }));
  await writeFile(path.join(dir, STORY), JSON.stringify(story(headline, extra)));
}
const temp = () => mkdtemp(path.join(os.tmpdir(), "launchclip-storyboard-"));

test("the scenes that differ between two plans are named: altered, added and removed", () => {
  assert.deepEqual(changedScenes(story("a"), story("b")), ["hook"]);
  assert.deepEqual(changedScenes(story("a"), story("a", [{ id: "end", start: 5, end: 6 }])), ["end"]);
  assert.deepEqual(changedScenes(story("a", [{ id: "end" }]), story("a")), ["end"]);
  assert.deepEqual(changedScenes(story("a"), story("a")), []);
  assert.deepEqual(changedScenes(null, story("a")), ["hook", "list"]);
});

test("a change to the plan is noticed, can be kept, and undo puts the plan back with nothing re-planned", async () => {
  const dir = await temp();
  assert.deepEqual(await storyboardState(dir), { planned: false });
  await planned(dir);
  const first = await storyboardState(dir);
  assert.deepEqual([first.planned, first.changes, first.duration, first.words], [true, [], 5, [{ text: "Feed", start: 0.1, end: 0.4 }]]);
  assert.equal((await storyboardState(dir)).sha, first.sha);
  // What lies under and over the scenes, for the draft's "what's on screen": none here, then a recording and its captions.
  assert.deepEqual(first.layers, { base: null, captions: [] });
  await writeFile(path.join(dir, STORY), JSON.stringify({ ...story("Feed by weight"), base: { src: "assets/recording.mp4" }, overlays: [{ type: "captions", style: "word-highlight", position: "lower-third", src: "x" }, { type: "logo" }] }));
  assert.deepEqual((await storyboardState(dir)).layers, { base: "assets/recording.mp4", captions: [{ style: "word-highlight", position: "lower-third" }] });
  await undoChange(dir, "c1");

  await replan(dir, "Weigh the feed");
  const second = await storyboardState(dir, { now: new Date("2026-11-29T00:00:00Z") });
  assert.notEqual(second.sha, first.sha);
  assert.deepEqual(second.changes.at(-1), { id: "c2", at: "2026-11-29T00:00:00.000Z", scenes: ["hook"], status: "new" });
  // Reading again records nothing new.
  assert.equal((await storyboardState(dir)).changes.length, 2);
  assert.equal((await acceptChange(dir, "c2")).status, "accepted");

  await replan(dir, "Weigh it", [{ id: "end", start: 5, end: 6 }]);
  assert.deepEqual((await storyboardState(dir)).changes.map((change) => [change.id, change.scenes, change.status]), [["c1", [], "undone"], ["c2", ["hook"], "accepted"], ["c3", ["hook", "end"], "new"]]);
  // Undoing the first change takes the one built on it too, and the authored storyboard goes back with the resolved one.
  assert.deepEqual(await undoChange(dir, "c2"), { undone: ["c2", "c3"], sha: first.sha });
  assert.deepEqual(JSON.parse(await readFile(path.join(dir, "storyboard.json"), "utf8")), { authored: "Feed by weight" });
  const back = await storyboardState(dir);
  assert.deepEqual([back.sha, back.changes.map((change) => change.status)], [first.sha, ["undone", "undone", "undone"]]);
  await assert.rejects(undoChange(dir, "c2"), /already undone/);
  await assert.rejects(undoChange(dir, "c9"), /no change c9/);
  // A file the manifest names outside the project is never copied or put back.
  const kept = await readdir(path.join(dir, ".launchclip/storyboard-history", first.sha));
  assert.deepEqual(kept.sort(), [".launchclip", "NARRATION.json", "PLAYER-MANIFEST.json", "storyboard.json"]);
});

test("the preview is built when the plan is not the one it was built from, and once for requests that arrive together", async () => {
  const dir = await planned(await temp());
  let builds = 0;
  const buildPreview = async (project) => { builds += 1; await mkdir(path.join(project, ".launchclip/preview"), { recursive: true }); await writeFile(path.join(project, ".launchclip/preview/preview.json"), JSON.stringify({ story_sha256: (await storyboardState(project)).sha })); await writeFile(path.join(project, ".launchclip/preview/index.html"), "player"); };
  const { sha } = await storyboardState(dir);
  await Promise.all([storyboardPreview(dir, sha, { buildPreview }), storyboardPreview(dir, sha, { buildPreview })]);
  await storyboardPreview(dir, sha, { buildPreview });
  assert.equal(builds, 1);
  await replan(dir, "Weigh the feed");
  await storyboardPreview(dir, (await storyboardState(dir)).sha, { buildPreview });
  assert.equal(builds, 2);
});

function request(host, port, target, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const call = http.request({ host, port, path: target, method, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => { const raw = Buffer.concat(chunks).toString("utf8"); let json = null; try { json = JSON.parse(raw); } catch { /* a file */ } resolve({ status: response.statusCode, raw, json }); });
    });
    call.on("error", reject);
    call.end(body);
  });
}

test("the storyboard's routes: state, the live preview, keep and undo, and plan and approve as jobs with the right flags", async (t) => {
  const root = await temp(), block = path.join(root, "week");
  await mkdir(block);
  await writeFile(path.join(block, PLAN_FILE), JSON.stringify(samplePlan()));
  const project = await planned(path.join(block, "videos", "feed"));
  const made = [];
  // No agent agreed to: never the developer's own yes from their home folder.
  const studio = await startStudio(root, { port: 0, open: false, lan: true }, {
    env: { ...process.env, LAUNCHCLIP_AGENT_FILE: path.join(root, "no-agent.json") },
    buildPreview: async (dir) => { await mkdir(path.join(dir, ".launchclip/preview"), { recursive: true }); await writeFile(path.join(dir, ".launchclip/preview/preview.json"), JSON.stringify({ story_sha256: (await storyboardState(dir)).sha })); await writeFile(path.join(dir, ".launchclip/preview/index.html"), `player of ${JSON.parse(await readFile(path.join(dir, STORY), "utf8")).scenes[0].params.headline}`); },
    make: async (dir, options) => { made.push(options); return { made: [], planned: options.only.map((id) => ({ id })), failed: [], waiting: [] }; }
  });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`, own = { host, origin: `http://${host}` };
  const call = (target, options = {}) => request("127.0.0.1", studio.port, target, { headers: { host }, ...options });

  const state = (await call("/api/shoot/storyboard?b=week&v=feed")).json;
  assert.deepEqual([state.planned, state.video, state.rendered, state.preview, state.changes], [true, { id: "feed", n: 1, title: "Three feeding mistakes", kind: "filmed", key: "week/videos/feed" }, false, "/shoot/sb/week/feed/index.html", []]);
  // The storyboard is there from the plan on: a video that is only a plan has its cards, and one that is planned has its scenes among them.
  const unplanned = (await call("/api/shoot/storyboard?b=week&v=gate")).json;
  assert.deepEqual([unplanned.planned, unplanned.stage, unplanned.cards.map((card) => [card.id, card.source, card.state]), unplanned.to_film, unplanned.notes, unplanned.latest], [false, "plan", [["s1", "film", "to film"], ["s2", "film", "to film"]], { total: 2, done: 0 }, [], null]);
  assert.deepEqual([state.stage, state.cards.filter((card) => card.scene).map((card) => card.scene)], ["planned", ["hook", "list"]]);
  assert.deepEqual((await call("/api/shoot/storyboard?b=week&v=numbers")).json.cards.map((card) => card.source), ["voice"]);
  // A note on a card of a video that has no folder yet makes the folder and keeps the note; the page reads it back with the cards.
  const note = (fields, headers = { ...own, "content-type": "application/json" }, v = "gate") => call(`/api/shoot/storyboard/note?b=week&v=${v}`, { method: "POST", headers, body: JSON.stringify(fields) });
  assert.equal((await note({ note: "Say it slower", card: "s2", start: 4, end: 8 })).status, 201);
  assert.equal((await note({ note: "Keep this one as it is.", card: "s1", mark: "approve" })).json.mark, "approve");
  assert.deepEqual((await call("/api/shoot/storyboard?b=week&v=gate")).json.notes.map((entry) => [entry.scene, entry.mark, entry.note]), [["s2", "change", "Say it slower"], ["s1", "approve", "Keep this one as it is."]]);
  assert.equal(JSON.parse(await readFile(path.join(block, "videos", "gate", "REVIEW-NOTES.json"), "utf8")).notes.length, 2);
  assert.equal((await note({ card: "s1" })).status, 400);
  assert.equal((await note({ note: "x" }, { ...own, "content-type": "application/json" }, "nope")).status, 404);
  assert.equal((await note({ note: "x" }, { host, "content-type": "application/json" })).status, 403);
  assert.equal((await note({ note: "x" }, { host, origin: "https://evil.example", "content-type": "application/json" })).status, 403);
  for (const target of ["/api/shoot/storyboard?b=week&v=nope", "/api/shoot/storyboard?b=week&v=..%2F..", "/api/shoot/storyboard?b=nope&v=feed", "/shoot/sb/week/gate/index.html", "/shoot/sb/week/nope/index.html"]) assert.equal((await call(target)).status, 404, target);
  assert.equal((await call(state.preview)).raw, "player of Feed by weight");
  assert.equal((await call("/shoot/sb/week/feed/..%2F..%2Fstoryboard.json")).status, 404);
  // The scene's note goes through the notes the review page already uses, under the video's own project.
  assert.equal((await call("/api/notes?p=week/videos/feed", { method: "POST", headers: { ...own, "content-type": "application/json" }, body: JSON.stringify({ note: "Shorter", scene: "hook", start: 0, end: 2 }) })).status, 201);
  assert.equal((await call("/api/project?p=week/videos/feed")).json.notes[0].scene, "hook");

  await replan(project, "Weigh the feed");
  assert.deepEqual((await call("/api/shoot/storyboard?b=week&v=feed")).json.changes.map((change) => [change.id, change.scenes]), [["c1", ["hook"]]]);
  assert.equal((await call(state.preview)).raw, "player of Weigh the feed");
  const settle = (what, id, headers = own) => call(`/api/shoot/storyboard/${what}?b=week&v=feed&c=${id}`, { method: "POST", headers });
  assert.equal((await settle("undo", "c1", { host })).status, 403);
  assert.equal((await settle("undo", "c1", { host, origin: "https://evil.example" })).status, 403);
  assert.equal((await settle("undo", "c7")).status, 404);
  assert.equal((await settle("accept", "c1")).json.status, "accepted");
  assert.deepEqual((await settle("undo", "c1")).json.undone, ["c1"]);
  assert.equal((await settle("undo", "c1")).status, 409);
  assert.equal((await call(state.preview)).raw, "player of Feed by weight");

  const job = async (what) => { const started = await call(`/api/shoot/storyboard/${what}?b=week&v=feed`, { method: "POST", headers: own }); for (let n = 0; n < 50 && (await call("/api/shoot/job?b=week")).json.job.running; n += 1) await new Promise((resolve) => setTimeout(resolve, 10)); return started; };
  assert.deepEqual([(await job("plan")).json.job.kind, (await job("approve")).json.job.kind], ["plan", "make"]);
  assert.deepEqual(made.map((options) => [options.only, options.makeFlags, options.again]), [[["feed"], ["--stop-after", "storyboard"], true], [["feed"], ["--stop-after", "storyboard", "--approve", "storyboard"], true]]);
  assert.equal((await call("/api/shoot/storyboard/approve?b=week&v=nope", { method: "POST", headers: own })).status, 404);

  const [address] = lanAddresses();
  if (address) for (const target of ["/api/shoot/storyboard?b=week&v=feed", "/shoot/sb/week/feed/index.html", "/static/shoot-storyboard.js"]) assert.equal((await request(address, studio.port, target)).status, 403, target);
});

test("planning or approving from the page is refused when launchclip make has no model set up", async (t) => {
  const root = await temp(), block = path.join(root, "week");
  await mkdir(block);
  await writeFile(path.join(block, PLAN_FILE), JSON.stringify(samplePlan()));
  const studio = await startStudio(root, { port: 0, open: false }, { env: { LAUNCHCLIP_AGENT_FILE: path.join(root, "no-agent.json") } });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`;
  for (const what of ["plan", "approve"]) assert.equal((await request("127.0.0.1", studio.port, `/api/shoot/storyboard/${what}?b=week&v=feed`, { method: "POST", headers: { host, origin: `http://${host}` } })).status, 409, what);
});

test("the storyboard's one main button follows the stage: capture, then make, then approve", () => {
  const card = (take, extra = {}) => ({ source: "film", take, ...extra });
  assert.deepEqual(mainStep({ cards: [card(null), card(null, { part: 2 }), card({ id: "t" }), { source: "collect", take: null }] }), { step: "capture", label: "Capture (1 to go)", disabled: false });
  // B-roll still to collect never holds the video back.
  assert.deepEqual(mainStep({ cards: [card({ id: "t" }), { source: "collect", take: null }] }), { step: "make", label: "Make my video", disabled: false });
  assert.equal(mainStep({ cards: [], job: { running: true } }).disabled, true);
  const approved = { mark: "approve", status: "open", note: "Storyboard approved: render this video." };
  assert.deepEqual(mainStep({ cards: [], latest: {}, notes: [approved] }), { step: "approve", label: "Approve", disabled: false });
  assert.deepEqual(mainStep({ cards: [], latest: {}, notes: [approved, { mark: "approve", status: "open", note: "Draft approved." }] }), { step: "approve", label: "Approved", disabled: true });
  // Approved but nothing rendered yet: still the make.
  assert.equal(mainStep({ cards: [], notes: [approved] }).step, "make");
});

test("an open card shows the last note and its reply, and the newest change to undo", () => {
  const notes = [{ scene: "a", mark: "change", note: "first", reply: "done", status: "done" }, { scene: "a", mark: "change", note: "second", status: "open" }, { scene: "a", mark: "approve", note: "keep" }, { scene: "b", mark: "change", note: "other" }];
  assert.deepEqual(lastExchange(notes, "a"), { note: "second", reply: null, open: true });
  assert.equal(lastExchange(notes, "c"), null);
  const changes = [{ id: "c1", scenes: ["a", "b"], status: "new" }, { id: "c2", scenes: ["a"], status: "new" }, { id: "c3", scenes: ["a"], status: "undone" }];
  assert.equal(newestChange(changes, "a").id, "c2");
  assert.equal(newestChange(changes, "b").id, "c1");
  assert.equal(newestChange(changes, "z"), null);
});

test("grid or list is remembered per browser, grid when nothing or something odd is stored", () => {
  assert.equal(readLayout({ getItem: () => "list" }), "list");
  assert.equal(readLayout({ getItem: () => "tiles" }), "grid");
  assert.equal(readLayout({ getItem: () => { throw new Error("private"); } }), "grid");
  assert.equal(readLayout(undefined), "grid");
});

test("To capture shows only the cards still to film, record or add, and counts them", () => {
  const film = { id: "a", capture: { scene: "a" }, take: null }, planned = { id: "b" }, taken = { id: "c", capture: { scene: "c" }, take: { id: "t" } }, optional = { id: "d", capture: { scene: "d", optional: true }, take: null };
  const on = captureFilter([film, planned, taken, optional], true);
  assert.equal(on.left, 1);
  assert.deepEqual([film, planned, taken, optional].map(on.shows), [true, false, false, false]);
  assert.equal(captureFilter([film, planned], false).shows(planned), true);
  assert.equal(captureFilter(undefined, true).left, 0);
  // One filmed line split into two sentence cards, plus a B-roll shot: two captures, three cards shown.
  const split = [{ id: "s2", capture: { scene: "s2" } }, { id: "s2-2", capture: { scene: "s2" } }, { id: "s2/b1", capture: { broll: "b1" } }];
  assert.equal(captureFilter(split, true).left, 2);
  assert.equal(split.filter(captureFilter(split, true).shows).length, 3);
});

test("the storyboard page plays cards in place and asks about the agent in a dialog, not on the page", async () => {
  const page = (name) => readFile(new URL(`../src/studio/pages/${name}`, import.meta.url), "utf8");
  const board = await page("shoot-storyboard.js");
  for (const gone of ["Play it", "Send to your agent", "consent(", "sb-verdict"]) assert.ok(!board.includes(gone), gone);
  assert.match(board, /askAgent\(/);
  assert.match(board, /launchclip:play/);
  // A 20-minute video has ~200 cards, each frame the whole player: only the ones near the screen load.
  assert.match(board, /h\("iframe", \{ loading: "lazy", src: `\$\{state\.preview\}\?bare/);
  // From long form only the open card is a live player; closed cards show their words.
  assert.match(board, /const light = \(state\.duration \?\? 0\) >= LIVE_CARDS_BELOW_SECONDS && scene\.id !== selected;/);
  assert.match(board, /state\.planned && !light/);
  assert.match(await page("shoot-agent.js"), /showModal\(\)/);
});

test("an agent's planned video opens on its storyboard: the live plan, the time it took, and an approval that is timed", async (t) => {
  const root = await temp();
  const project = await planned(path.join(root, ".launchclip", "agent-compound"));
  await markStage(project, "start", { now: new Date("2026-12-02T10:00:00Z") });
  await markStage(project, "storyboard", { now: new Date("2026-12-02T10:01:52Z") });
  const studio = await startStudio(root, { port: 0, open: false }, {
    env: { ...process.env, LAUNCHCLIP_AGENT_FILE: path.join(root, "no-agent.json") },
    buildPreview: async (dir) => { await mkdir(path.join(dir, ".launchclip/preview"), { recursive: true }); await writeFile(path.join(dir, ".launchclip/preview/preview.json"), JSON.stringify({ story_sha256: (await storyboardState(dir)).sha })); await writeFile(path.join(dir, ".launchclip/preview/index.html"), "the live plan"); }
  });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`;
  const call = (target, options = {}) => request("127.0.0.1", studio.port, target, { headers: { host }, ...options });
  const key = ".launchclip/agent-compound";
  assert.equal(studio.review, `${studio.url}review?p=${encodeURIComponent(key)}`);
  const listed = (await call("/api/projects")).json.projects.find((entry) => entry.key === key);
  assert.ok(listed.planned, "the list says when it was planned");
  const detail = (await call(`/api/project?p=${encodeURIComponent(key)}`)).json;
  assert.deepEqual([detail.latest, detail.storyboard, detail.timings.seconds], [null, { planned: true, preview: `/sb/${encodeURIComponent(key)}/index.html`, page: `/shoot?b=${encodeURIComponent(key)}&view=storyboard&v=video` }, { storyboard: 112 }]);
  assert.equal((await call(detail.storyboard.preview)).raw, "the live plan");
  assert.equal((await call(`/sb/${encodeURIComponent(key)}/..%2F..%2Fstoryboard.json`)).status, 404);
  assert.equal((await call(`/sb/${encodeURIComponent("../elsewhere")}/index.html`)).status, 404);
  // Approve → render: an approval note on the whole video, which is the "approve" stage of the timings; a scene's approval is not.
  const post = (fields) => call(`/api/notes?p=${encodeURIComponent(key)}`, { method: "POST", headers: { host, origin: `http://${host}`, "content-type": "application/json" }, body: JSON.stringify(fields) });
  assert.equal((await post({ note: "Keep the hook", mark: "approve", scene: "hook", start: 0, end: 2 })).status, 201);
  assert.equal((await readTimings(project)).approve, null);
  assert.equal((await post({ note: "Storyboard approved: render it.", mark: "approve" })).status, 201);
  assert.ok((await readTimings(project)).approve);
});

test("an agent's video is a block of one on the Storyboard page: its scenes as cards, a file added to a scene, and an approval its agent renders", async (t) => {
  const root = await temp();
  const project = await planned(path.join(root, ".launchclip", "agent-compound"));
  await markStage(project, "start", { now: new Date("2026-12-02T10:00:00Z") });
  await markStage(project, "storyboard", { now: new Date("2026-12-02T10:00:57Z") });
  const studio = await startStudio(root, { port: 0, open: false }, { env: { ...process.env, LAUNCHCLIP_AGENT_FILE: path.join(root, "no-agent.json") } });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`, key = ".launchclip/agent-compound", b = `b=${encodeURIComponent(key)}`;
  const call = (target, options = {}) => request("127.0.0.1", studio.port, target, { headers: { host }, ...options });
  const write = (target, type, body) => call(target, { method: "POST", headers: { host, origin: `http://${host}`, "content-type": type }, body });
  // The Shoot pages see one video, faceless, with a scene a line for the teleprompter.
  const sheet = (await call(`/api/shoot?${b}`)).json.block.sheet;
  assert.deepEqual([sheet.single, sheet.videos.map((video) => [video.id, video.kind]), sheet.setups[0].items.map((item) => [item.key, item.lines])], [true, [["video", "faceless"]], [["video/hook", "Feed"], ["video/list", "Three things"]]]);
  const board = (await call(`/api/shoot/storyboard?${b}&v=video`)).json;
  assert.deepEqual([board.single, board.planned, board.to_film, board.timings.seconds], [true, true, { total: 0, done: 0 }, { storyboard: 57 }]);
  assert.deepEqual(board.cards.map((card) => [card.id, card.state, card.capture]), [["hook", "made for you", { scene: "hook", optional: true }], ["list", "made for you", { scene: "list", optional: true }]]);
  assert.equal(mainStep(board).label, "Approve → render", "nothing is required of the person");
  assert.equal(board.preview, `/shoot/sb/${encodeURIComponent(key)}/video/index.html`);
  assert.equal((await call(`/api/shoot/storyboard?${b}&v=other`)).status, 404);
  // Add file: a screenshot is kept as it is, shown on its card, and named in a note on the scene for the agent.
  const added = await write(`/api/shoot/take?${b}&video=video&scene=list`, "image/png", Buffer.from("png"));
  assert.equal(added.status, 201);
  assert.equal(added.json.file, "takes/video-list-1.png");
  const after = (await call(`/api/shoot/storyboard?${b}&v=video`)).json;
  assert.deepEqual(after.cards[1].take, { id: added.json.id, file: "takes/video-list-1.png", start: 0, seconds: 0, source: "studio", still: true });
  assert.equal(after.cards[1].state, "yours");
  assert.match(after.notes.find((note) => note.scene === "list").note, /takes\/video-list-1\.png/);
  assert.equal((await call(`/shoot/take/${added.json.id}?${b}`)).raw, "png");
  assert.equal((await write(`/api/shoot/take?${b}&video=video&scene=nope`, "image/png", Buffer.from("png"))).status, 404);
  assert.equal((await write(`/api/shoot/take?${b}&video=video&scene=hook`, "text/html", Buffer.from("x"))).status, 415);
  // Approve with no agent agreed: the approval note is the hand-over; the server starts nothing.
  assert.equal((await write(`/api/shoot/storyboard/approve?${b}&v=video`, "application/json", "")).status, 409);
  // A block's video is never shown as a video of its own.
  await mkdir(path.join(root, "week"), { recursive: true });
  await writeFile(path.join(root, "week", PLAN_FILE), JSON.stringify(samplePlan()));
  await planned(path.join(root, "week", "videos", "inside"));
  assert.equal((await call(`/api/shoot/storyboard?b=${encodeURIComponent("week/videos/inside")}&v=video`)).status, 404);
  assert.equal((await call(`/api/project?p=${encodeURIComponent("week/videos/inside")}`)).json.storyboard.page, undefined);
});

test("timings keep each stage's first time, a new start begins again, and read as one line", async () => {
  const dir = await temp();
  assert.deepEqual((await readTimings(dir)).seconds, {});
  await markStage(dir, "start", { now: new Date("2026-12-02T10:00:00Z") });
  await markStage(dir, "storyboard", { now: new Date("2026-12-02T10:02:05Z") });
  await markStage(dir, "storyboard", { now: new Date("2026-12-02T10:09:00Z") });
  await markStage(dir, "video", { now: new Date("2026-12-02T10:08:00Z") });
  const timings = await readTimings(dir);
  assert.deepEqual(timings.seconds, { storyboard: 125, video: 480 });
  assert.equal(formatTimings(timings), "storyboard in 2m 5s · video in 8m 0s");
  assert.equal(spoken(59.6), "1m 0s");
  await markStage(dir, "start", { now: new Date("2026-12-02T11:00:00Z") });
  assert.deepEqual([(await readTimings(dir)).storyboard, (await readTimings(dir)).seconds], [null, {}]);
  await assert.rejects(markStage(dir, "render"), /unknown stage/);
});
