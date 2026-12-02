import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { knownModules } from "@launchclip/core/modules.mjs";
import { newNotesText } from "../hooks/review-notes.mjs";
import { runCli } from "../src/cli.js";
import { NOTES_FILE, NOTES_SCHEMA, addNote, findNoteProjects, readNotes, removeNote, reopenNote, replyNote, saveShot, unseenNotes } from "../src/studio/notes.js";
import { findProjects, projectDir, projectName, safeJoin, startStudio } from "../src/studio/server.js";

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

async function project(name = "demo") {
  const workspace = await mkdtemp(path.join(os.tmpdir(), "launchclip-studio-test-"));
  const dir = path.join(workspace, name);
  await mkdir(path.join(dir, "renders"), { recursive: true });
  await mkdir(path.join(dir, ".launchclip"), { recursive: true });
  await writeFile(path.join(dir, "storyboard.json"), JSON.stringify({ title: "Demo", format: { width: 1080, height: 1920, duration: 6 }, scenes: [{ id: "s1", module: "hook-title", start: 0, end: 3, params: { headline: "Hello" } }, { id: "s2", module: "cta", start: 3, end: 6 }] }));
  await writeFile(path.join(dir, "renders", "draft.mp4"), "not really a video");
  await writeFile(path.join(dir, ".launchclip", "secret.json"), "{}");
  await writeFile(path.join(dir, ".env"), "KEY=1");
  await writeFile(path.join(workspace, "outside.txt"), "outside");
  return { workspace, dir };
}

// Raw requests: the path is sent as written (no client-side ".." folding) and Host and Origin are ours to set.
function request(port, target, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const call = http.request({ host: "127.0.0.1", port, path: target, method, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => { const raw = Buffer.concat(chunks); let json = null; try { json = JSON.parse(raw.toString("utf8")); } catch { /* a file */ } resolve({ status: response.statusCode, raw, json }); });
    });
    call.on("error", reject);
    call.end(body);
  });
}

test("safeJoin keeps a path inside its root and away from dot files", () => {
  const root = path.resolve("/srv/project");
  assert.equal(safeJoin(root, "renders/final.mp4"), path.join(root, "renders", "final.mp4"));
  assert.equal(safeJoin(root, "renders/my%20cut.mp4"), path.join(root, "renders", "my cut.mp4"));
  for (const bad of ["../outside.txt", "renders/../../outside.txt", "%2e%2e/outside.txt", "renders/%2e%2e%2f%2e%2e/x", "..%2foutside.txt", ".env", ".launchclip/secret.json", "renders/.hidden.mp4", "/etc/passwd", "renders//x", "renders\\..\\x", "a%00b", "%E0%A4%A", ""]) {
    assert.equal(safeJoin(root, bad), null, bad);
  }
});

test("the studio serves a project's renders and nothing else of it", async (t) => {
  const { workspace, dir } = await project();
  const studio = await startStudio(workspace, { port: 0, open: false });
  t.after(() => studio.close());
  assert.match(studio.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.equal(studio.review, `${studio.url}review?p=demo`);
  const get = (target, options) => request(studio.port, target, options);

  assert.equal((await get("/media/renders/draft.mp4?p=demo")).raw.toString(), "not really a video");
  for (const target of [
    "/media/storyboard.json?p=demo", "/media/.env?p=demo", "/media/.launchclip/secret.json?p=demo", "/media/renders/../storyboard.json?p=demo",
    "/media/renders/%2e%2e/%2e%2e/outside.txt?p=demo", "/media/renders/draft.mp4?p=../demo", "/media/renders/draft.mp4?p=demo/..", "/media/renders/draft.mp4?p=nope",
    "/static/../server.js", "/static/%2e%2e/server.js", "/static/..%2fserver.js", "/sample/../../etc/passwd", "/sample/vfx/..%2f..%2fx.png", "/../outside.txt", "/outside.txt"
  ]) assert.equal((await get(target)).status, 404, target);

  const page = await get("/");
  assert.equal(page.status, 200);
  assert.match(page.raw.toString(), /LaunchClip Studio/);
  assert.equal((await get("/static/studio.css")).status, 200);

  const detail = (await get("/api/project?p=demo")).json;
  assert.equal(detail.latest.path, "renders/draft.mp4");
  assert.deepEqual(detail.scenes.map((scene) => [scene.id, scene.start, scene.end, scene.label]), [["s1", 0, 3, "Hello"], ["s2", 3, 6, ""]]);
  assert.deepEqual((await get("/api/projects")).json.projects.map((entry) => [entry.key, entry.open, entry.drafts, entry.approved]), [["demo", 0, 1, false]]);
  // Its size and length come from the storyboard's format, for the sidebar; a value it does not give is null.
  assert.deepEqual((await get("/api/projects")).json.projects.map((entry) => [entry.width, entry.height, entry.seconds]), [[1080, 1920, 6]]);
  const story = JSON.parse(await readFile(path.join(dir, "storyboard.json"), "utf8"));
  await writeFile(path.join(dir, "storyboard.json"), JSON.stringify({ ...story, format: { width: 1920, duration: "soon" } }));
  assert.deepEqual((await get("/api/projects")).json.projects.map((entry) => [entry.width, entry.height, entry.seconds]), [[1920, null, null]]);
  // A draft approved on its Review step is Approved in the sidebar.
  await addNote(dir, { note: "Draft approved.", mark: "approve" });
  assert.equal((await get("/api/projects")).json.projects[0].approved, true);

  // Another site's name pointed at this port is refused, reads included.
  assert.equal((await get("/api/projects", { headers: { Host: "evil.example" } })).status, 403);
});

test("the studio accepts writes only from its own pages", async (t) => {
  const { workspace, dir } = await project();
  const studio = await startStudio(workspace, { port: 0, open: false });
  t.after(() => studio.close());
  const own = `http://127.0.0.1:${studio.port}`;
  const post = (target, origin, body, type = "application/json", method = "POST") => request(studio.port, target, { method, headers: { ...(origin ? { Origin: origin } : {}), "Content-Type": type }, body });
  const note = JSON.stringify({ scene: "s1", start: 0, end: 3, note: "Make the headline bigger", mark: "change" });

  for (const origin of [null, "http://evil.example", "null", `http://127.0.0.1:${studio.port + 1}`, `https://127.0.0.1:${studio.port}`]) {
    assert.equal((await post("/api/notes?p=demo", origin, note)).status, 403, String(origin));
    assert.equal((await post("/api/notes/n1?p=demo", origin, undefined, "application/json", "DELETE")).status, 403, String(origin));
    assert.equal((await post("/api/shots?p=demo", origin, PNG, "image/png")).status, 403, String(origin));
  }
  assert.deepEqual((await readNotes(dir)).notes, []);

  const shot = await post("/api/shots?p=demo", own, PNG, "image/png");
  assert.equal(shot.status, 201);
  assert.match(shot.json.path, /^review-shots\/[\w-]+\.png$/);
  assert.equal((await post("/api/shots?p=demo", own, Buffer.from("<script>"), "image/png")).status, 400);

  const added = await post("/api/notes?p=demo", `http://localhost:${studio.port}`, JSON.stringify({ ...JSON.parse(note), shots: [shot.json.path], author: "someone else" }));
  assert.equal(added.status, 201);
  assert.equal(added.json.id, "n1");
  assert.equal(added.json.author, "page");
  assert.equal((await request(studio.port, `/media/${shot.json.path}?p=demo`)).status, 200);
  for (const bad of [{ note: "" }, { note: "x", mark: "maybe" }, { note: "x", start: -1 }, { note: "x", start: 4, end: 2 }, { note: "x", shots: ["../storyboard.json"] }, { note: "x".repeat(5000) }]) {
    assert.equal((await post("/api/notes?p=demo", own, JSON.stringify(bad))).status, 400, JSON.stringify(bad).slice(0, 60));
  }
  assert.equal((await post("/api/notes?p=demo", own, "not json")).status, 400);
  assert.equal((await post("/api/notes?p=../demo", own, note)).status, 404);

  await replyNote(dir, "n1", "Done");
  assert.equal((await post("/api/notes/n1?p=demo&do=reopen", own)).json.status, "open");
  assert.equal((await post("/api/notes/n1?p=demo", own, undefined, "application/json", "DELETE")).status, 200);
  assert.deepEqual((await readNotes(dir)).notes, []);
});

test("the gallery lists every module and makes a sample on demand", async (t) => {
  const { workspace } = await project();
  const studio = await startStudio(workspace, { port: 0, open: false });
  t.after(() => studio.close());
  const { groups } = (await request(studio.port, "/api/catalogue")).json;
  assert.deepEqual(groups.map((group) => group.id), ["formats", "modules", "styles", "text", "transitions", "captions", "backgrounds", "endcards", "looks", "effects", "characters", "fonts", "finish", "sound"]);
  const modules = groups.find((group) => group.id === "modules").items;
  assert.deepEqual(modules.map((item) => item.id).sort(), [...knownModules()].sort());
  for (const group of groups) for (const item of group.items) {
    assert.ok(item.id && typeof item.description === "string", `${group.id}/${item.id}`);
    // A piece with no preview says why.
    if (item.sample.type === "none") assert.ok(item.sample.why.length > 10 || group.note?.length > 10, `${group.id}/${item.id}`);
  }
  const stat = modules.find((item) => item.id === "stat-card");
  assert.ok(stat.params.some((param) => param.name === "value"));
  assert.equal(stat.sample.type, "frame");
  assert.ok(stat.variants.length > 1 && stat.variantSamples[stat.variants[0]]);

  const strip = await request(studio.port, groups.find((group) => group.id === "effects").items[0].sample.url);
  assert.equal(strip.status, 200);
  assert.deepEqual([...strip.raw.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(strip.raw.readUInt32BE(16), 304 * 6);
  assert.equal((await request(studio.port, "/sample/vfx/no-such-effect.png")).status, 404);
  assert.equal((await request(studio.port, "/sample/nope/x.html")).status, 404);

  const page = await request(studio.port, stat.sample.url);
  assert.equal(page.status, 200);
  assert.match(page.raw.toString(), /lc-preview-canvas/);
});

test("notes: ids, replies, reopening and what a note may hold", async () => {
  const { dir } = await project();
  assert.deepEqual(await readNotes(dir), { schema: NOTES_SCHEMA, notes: [] });
  const first = await addNote(dir, { note: " Tighten the hook ", scene: "s1", start: 0, end: 3 }, { now: new Date("2026-11-29T00:00:00Z") });
  assert.deepEqual(first, { id: "n1", scene: "s1", start: 0, end: 3, note: "Tighten the hook", mark: "change", status: "open", reply: null, shots: [], render: null, author: "page", created: "2026-11-29T00:00:00.000Z", updated: "2026-11-29T00:00:00.000Z" });
  const second = await addNote(dir, { mark: "approve", author: "chat" });
  assert.deepEqual([second.id, second.scene, second.start, second.note, second.author], ["n2", null, null, "", "chat"]);
  await removeNote(dir, "n1");
  assert.equal((await addNote(dir, { note: "Third" })).id, "n3");

  const done = await replyNote(dir, "n3", "Cut 0.4 s", { now: new Date("2026-11-29T01:00:00Z") });
  assert.deepEqual([done.status, done.reply, done.updated], ["done", "Cut 0.4 s", "2026-11-29T01:00:00.000Z"]);
  assert.equal((await reopenNote(dir, "n3")).reply, "Cut 0.4 s");
  await assert.rejects(replyNote(dir, "n3", " "), /what changed/);
  await assert.rejects(replyNote(dir, "n9", "x"), /no note n9/);
  await assert.rejects(addNote(dir, { note: "" }), /needs some text/);
  await assert.rejects(addNote(dir, { note: "x", shots: ["review-shots/missing.png"] }), /not a file/);
  await assert.rejects(saveShot(dir, Buffer.from("GIF89a")), /PNG or JPEG/);
  const shot = await saveShot(dir, PNG);
  assert.deepEqual((await addNote(dir, { note: "With a frame", shots: [shot] })).shots, [shot]);

  const saved = JSON.parse(await readFile(path.join(dir, NOTES_FILE), "utf8"));
  assert.equal(saved.schema, NOTES_SCHEMA);
  assert.deepEqual(saved.notes.map((note) => note.id), ["n2", "n3", "n4"]);
  await writeFile(path.join(dir, NOTES_FILE), JSON.stringify({ schema: "something.else", notes: [] }));
  await assert.rejects(readNotes(dir), /is not a launchclip\.notes\.v1 file/);
});

test("the hook tells a session only the notes it has not been shown", async () => {
  const { workspace, dir } = await project();
  const hook = (session, source) => newNotesText({ session_id: session, cwd: workspace, source });
  assert.equal(await hook("a"), "");
  await addNote(dir, { note: "Make the logo bigger", scene: "s2", start: 3, end: 6 });
  await addNote(dir, { mark: "approve", note: "Opening is right", scene: "s1" });

  const first = await hook("a");
  assert.match(first, /New review notes/);
  assert.match(first, /demo\n\[n1\] change · scene s2, 0:03\.0–0:06\.0\n {4}Make the logo bigger/);
  assert.match(first, /\[n2\] APPROVED · scene s1/);
  assert.match(first, /launchclip notes done <id> <project> --reply/);
  assert.equal(await hook("a"), "");

  await addNote(dir, { note: "One more" });
  const next = await hook("a");
  assert.match(next, /\[n3\] change · whole video/);
  assert.doesNotMatch(next, /\[n1\]|\[n2\]/);

  // Another session starts from nothing; a done note is not news; a reopened one is.
  await replyNote(dir, "n1", "Scaled it to 140%");
  const other = await hook("b");
  assert.match(other, /\[n2\]/); assert.match(other, /\[n3\]/); assert.doesNotMatch(other, /\[n1\]/);
  assert.equal(await hook("a"), "");
  await reopenNote(dir, "n1", { now: new Date(Date.now() + 1000) });
  assert.match(await hook("a"), /\[n1\] change[^\n]*\n {4}Make the logo bigger\n {4}reply: Scaled it to 140%/);

  // After a compaction the session is told every open note again.
  assert.equal(await hook("a"), "");
  const again = await hook("a", "compact");
  for (const id of ["n1", "n2", "n3"]) assert.match(again, new RegExp(`\\[${id}\\]`));
  assert.equal(await hook("a"), "");

  assert.deepEqual(await findNoteProjects(workspace), [dir]);
  assert.deepEqual((await unseenNotes(dir, "c")).map((note) => note.id), ["n1", "n2", "n3"]);
  assert.deepEqual((await findProjects(workspace)).map((entry) => entry.key), ["demo"]);
});

test("launchclip notes lists open notes and marks one done", async () => {
  const { dir } = await project();
  const run = async (...argv) => { let out = ""; await runCli(argv, { stdout: { write: (text) => { out += text; } } }); return out; };
  assert.equal(await run("notes", "list", dir), "No open review notes.\n");
  assert.match(await run("notes", "add", dir, "--note", "From a chat thread", "--scene", "s2", "--author", "chat"), /^n1 added to /);
  const listed = await run("notes", "list", dir);
  assert.match(listed, /\(1 open\)\n\[n1\] change · scene s2\n {4}From a chat thread/);
  assert.match(listed, /launchclip notes done <id> /);
  assert.equal(await run("notes", "done", "n1", dir, "--reply", "Moved it up"), "n1 done: Moved it up\n");
  assert.equal(await run("notes", "list", dir), "No open review notes.\n");
  assert.match(await run("notes", "list", dir, "--all"), /\[n1\] change · scene s2 · done\n {4}From a chat thread\n {4}reply: Moved it up/);
  assert.equal(JSON.parse(await run("notes", "list", dir, "--json")).notes.length, 0);
  await assert.rejects(run("notes", "done", "n1", dir), /what changed/);
  await assert.rejects(run("notes", "wat"), /Unknown notes action/);
  assert.match(await run("studio", "--help"), /launchclip studio \[workspace\]/);
});

test("the studio makes its videos folder on a first run, and refuses a file in its place", async (t) => {
  const { mkdtemp, writeFile, stat } = await import("node:fs/promises");
  const os = await import("node:os");
  const base = await mkdtemp(path.join(os.tmpdir(), "studio-first-run-"));
  const fresh = path.join(base, "launchclip-videos");
  const studio = await startStudio(fresh, { port: 0, open: false });
  t.after(() => studio.close());
  assert.ok((await stat(fresh)).isDirectory());
  await writeFile(path.join(base, "a-file"), "x");
  await assert.rejects(startStudio(path.join(base, "a-file"), { port: 0, open: false }), /is not a folder/);
});

test("a video an agent made in .launchclip/agent-<slug> shows in the studio; other hidden folders do not", async () => {
  const { mkdtemp, mkdir, writeFile } = await import("node:fs/promises");
  const os = await import("node:os");
  const ws = await mkdtemp(path.join(os.tmpdir(), "studio-agent-"));
  for (const dir of [".launchclip/agent-compound-interest", ".cache/thing", "visible"]) {
    await mkdir(path.join(ws, dir), { recursive: true });
    await writeFile(path.join(ws, dir, "storyboard.json"), "{}");
  }
  const keys = (await findProjects(ws)).map((entry) => entry.key).sort();
  assert.deepEqual(keys, [".launchclip/agent-compound-interest", "visible"]);
});

test("an agent's video opens in the studio by its .launchclip key and shows its storyboard's title", async (t) => {
  const ws = await mkdtemp(path.join(os.tmpdir(), "studio-open-agent-"));
  const dir = path.join(ws, ".launchclip", "agent-compound-interest");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "storyboard.json"), JSON.stringify({ title: "Compound interest in 30 seconds" }));
  assert.equal(projectDir(ws, ".launchclip/agent-compound-interest"), dir);
  assert.equal(projectDir(ws, ".launchclip/../etc"), null);
  assert.equal(projectDir(ws, ".git/config"), null, "other hidden folders stay closed");
  assert.equal(projectName(".launchclip/agent-compound-interest", dir), "Compound interest in 30 seconds");
  assert.equal(projectName(".launchclip/agent-solar-power", path.join(ws, ".launchclip", "agent-solar-power")), "solar power");
  const studio = await startStudio(ws, { port: 0, open: false });
  t.after(() => studio.close());
  const opened = await request(studio.port, "/api/project?p=.launchclip%2Fagent-compound-interest");
  assert.equal(opened.status, 200);
  const listed = await request(studio.port, "/api/projects");
  assert.deepEqual(listed.json.projects.map((entry) => entry.name), ["Compound interest in 30 seconds"]);
});
