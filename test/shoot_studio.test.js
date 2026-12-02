import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runCli } from "../src/cli.js";
import { SHEET_FILE, readPlan } from "../src/shoot/block.js";
import { PLAN_FILE } from "../src/shoot/plan.js";
import { TAKES_FILE, TAKES_SCHEMA, assignTake, readTakes } from "../src/shoot/takes.js";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";
import { lanAddresses, startStudio } from "../src/studio/server.js";
import { samplePlan } from "./helpers/shoot.js";

async function workspace(plan = samplePlan()) {
  const root = await mkdtemp(path.join(os.tmpdir(), "launchclip-shoot-test-"));
  const block = path.join(root, "week");
  await mkdir(block, { recursive: true });
  await writeFile(path.join(block, PLAN_FILE), JSON.stringify(plan));
  return { root, block };
}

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

async function cli(...argv) {
  let out = "";
  const before = process.exitCode;
  await runCli(argv, { stdout: { write: (text) => { out += text; } } });
  const code = process.exitCode ?? 0;
  process.exitCode = before;
  return { out, code };
}

test("shoot plan and shot list read the block, and a plan that cannot be filmed stops both", async () => {
  const { block } = await workspace();
  assert.match((await cli("shoot", "plan", block)).out, /Stable week: the plan can be filmed\.\n  video 1  filmed   short-form     Three feeding mistakes \(3 scenes\)/);
  const sheet = await cli("shoot", "list", block);
  assert.match(sheet.out, /## Setup 2: Yard gate/);
  assert.equal(await readFile(path.join(block, SHEET_FILE), "utf8"), sheet.out.split("\nwritten to ")[0]);
  assert.equal(JSON.parse((await cli("shoot", "list", block, "--json")).out).sheet.estimate.minutes, 12);
  // The old word still runs it, and a list written under the old name is replaced, not left beside the new one.
  await writeFile(path.join(block, "SHOOT-SHEET.md"), "old");
  assert.equal((await cli("shoot", "sheet", block)).out, sheet.out);
  assert.deepEqual((await readdir(block)).filter((name) => /SHEET|LIST/.test(name)), ["SHOT-LIST.md"]);

  const broken = samplePlan();
  broken.videos[0].scenes.pop();
  await writeFile(path.join(block, PLAN_FILE), JSON.stringify(broken));
  await assert.rejects(cli("shoot", "list", block), /shoot-plan\.json cannot be filmed yet \(1 problem\):\n  - video feed: the scenes do not say the script word for word: the script goes on after the last scene/);
  await assert.rejects(cli("shoot", "plan", path.dirname(block)), /is not a shoot block: it has no shoot-plan\.json/);
  await assert.rejects(cli("shoot", "film", block), /launchclip shoot ideas\|pick\|plan\|list/);
});

test("the studio serves the shot list of each block, and a broken plan as its problems", async (t) => {
  const { root, block } = await workspace();
  const studio = await startStudio(root, { port: 0, open: false });
  t.after(() => studio.close());
  assert.equal(studio.shoot, `${studio.url}shoot?b=week`);
  assert.equal(studio.phone, null);
  const get = (target, options) => request("127.0.0.1", studio.port, target, { headers: { host: `127.0.0.1:${studio.port}` }, ...options });
  assert.match((await get("/shoot")).raw, /<script type="module" src="\/static\/shoot\.js">/);
  // The teleprompter and the file its decisions live in are served to the computer itself.
  for (const target of ["/static/record.js", "/static/teleprompter-logic.js"]) assert.equal((await get(target)).status, 200, target);
  const data = (await get("/api/shoot")).json;
  assert.equal(data.access, "full");
  assert.deepEqual([data.local, data.blocks, data.block.sheet.setups.map((setup) => setup.items.length)], [true, [{ key: "week", name: "week" }], [2, 3]]);
  assert.equal((await get("/api/shoot?b=nope")).json.block, null);
  await writeFile(path.join(block, PLAN_FILE), "{");
  assert.match((await get("/api/shoot?b=week")).json.block.error, /shoot-plan\.json is not JSON/);
});

test("with --lan another device gets the shot list, read-only, and nothing else", async (t) => {
  const [address] = lanAddresses();
  if (!address) return t.skip("this machine has no local network address");
  const { root } = await workspace();
  await mkdir(path.join(root, "video", "renders"), { recursive: true });
  await writeFile(path.join(root, "video", "renders", "draft.mp4"), "a draft");
  const studio = await startStudio(root, { port: 0, open: false, lan: true });
  t.after(() => studio.close());
  assert.equal(studio.phone, `http://${address}:${studio.port}/shoot?b=week`);
  const far = (target, options = {}) => request(address, studio.port, target, options);
  for (const target of ["/shoot", "/static/shoot.js", "/static/shoot.css", "/static/dom.js", "/static/studio.css"]) assert.equal((await far(target)).status, 200, target);
  // Another device is told it has the list only, which is what the page then shows.
  assert.deepEqual([(await far("/api/shoot")).json.local, (await far("/api/shoot")).json.access], [false, "list"]);
  for (const target of ["/", "/review", "/api/projects", "/api/project?p=video", "/media/renders/draft.mp4?p=video", "/static/review.js", "/api/catalogue", "/shoot/../review", "/static/shoot.js/../review.js"]) assert.equal((await far(target)).status, 403, target);
  assert.equal((await far("/api/shoot", { method: "POST", headers: { origin: `http://${address}:${studio.port}` } })).status, 403);
  // Another site's name pointed at this address is refused.
  assert.equal((await far("/shoot", { headers: { host: `evil.example:${studio.port}` } })).status, 403);
  // On the computer itself everything still works.
  assert.equal((await request("127.0.0.1", studio.port, "/media/renders/draft.mp4?p=video", { headers: { host: `127.0.0.1:${studio.port}` } })).raw, "a draft");
});

test("capture on the storyboard reads the takes, plays one from where it lies, and settles one from the studio's own page only", async (t) => {
  const { root, block } = await workspace();
  await mkdir(path.join(block, "footage"));
  await writeFile(path.join(block, "footage", "a.mov"), "footage a");
  await writeFile(path.join(block, "secret.txt"), "not a take");
  const take = (id, more) => ({ id, file: "footage/a.mov", start: 0, end: 4, source: "footage", slate: null, heard: "what the scales", mark: null, status: "ambiguous", by: null, video: null, scenes: [], broll: null, score: 0, why: "unclear", candidates: [], ...more });
  await writeFile(path.join(block, TAKES_FILE), JSON.stringify({ schema: TAKES_SCHEMA, takes: [take("t1", { candidates: [{ video: "feed", scene: "s2", score: 0.6 }] }), take("t2", { file: "secret.txt" })] }));
  const studio = await startStudio(root, { port: 0, open: false, lan: true });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`, own = { host, origin: `http://${host}`, "content-type": "application/json" };
  const call = (target, options = {}) => request("127.0.0.1", studio.port, target, { headers: { host }, ...options });

  const info = (await call("/api/shoot/takes?b=week")).json;
  assert.deepEqual([info.takes.length, info.report.ambiguous.length, info.videos.map((video) => video.id)], [2, 2, ["feed", "gate"]]);
  // Each video carries its number, so the page can say whose "Scene 1" an option is.
  assert.deepEqual(info.videos.map((video) => [video.n, video.title]), [[1, "Three feeding mistakes"], [3, "The gate latch trick"]]);
  // Each B-roll shot says how it is got, so Capture lists only the ones the person films.
  assert.deepEqual(info.videos[0].broll.map((shot) => [shot.id, shot.source]), [["b1", "film"]]);
  assert.equal((await call("/shoot/take/t1?b=week")).raw, "footage a");
  // A take that was not placed is offered on the storyboard card it most likely belongs to.
  assert.deepEqual((await call("/api/shoot/storyboard?b=week&v=feed")).json.loose.map((entry) => [entry.id, entry.guess]), [["t1", { scene: "s2" }]]);
  assert.deepEqual((await call("/api/shoot/storyboard?b=week&v=gate")).json.loose, []);
  for (const target of ["/shoot/take/t2?b=week", "/shoot/take/t9?b=week", "/shoot/take/..%2Fsecret.txt?b=week", "/shoot/take/t1?b=nope"]) assert.equal((await call(target)).status, 404, target);

  const post = (fields, headers = own) => call("/api/shoot/assign?b=week", { method: "POST", headers, body: JSON.stringify(fields) });
  assert.equal((await post({ take: "t1", target: "feed/s2", mark: "good" })).status, 200);
  assert.deepEqual((await readTakes(block)).takes.map((entry) => [entry.status, entry.by, entry.scenes, entry.mark])[0], ["assigned", "hand", ["s2"], "good"]);
  assert.match((await post({ take: "t1", target: "../../etc/passwd" })).json.error, /no filmed video \.\./);
  assert.equal((await post({ take: "t1", target: "feed/s9" })).status, 400);
  assert.equal((await post({ take: 7 })).status, 400);
  // A page of another site cannot settle a take, and neither can another device.
  assert.equal((await post({ take: "t1", target: "none" }, { host, origin: "https://evil.example", "content-type": "application/json" })).status, 403);
  assert.equal((await post({ take: "t1", target: "none" }, { host, "content-type": "application/json" })).status, 403);
  const [address] = lanAddresses();
  if (address) for (const target of ["/api/shoot/takes?b=week", "/shoot/take/t1?b=week"]) assert.equal((await request(address, studio.port, target)).status, 403, target);
  assert.equal((await readTakes(block)).takes[0].status, "assigned");
});

test("a take recorded in the teleprompter is filed under its scene, from the studio's own page only, under a name the server makes", async (t) => {
  const { root, block } = await workspace();
  await writeFile(path.join(block, TAKES_FILE), JSON.stringify({ schema: TAKES_SCHEMA, takes: [{ id: "t1", file: "footage/a.mov", start: 0, end: 4, source: "footage", slate: null, heard: "", mark: null, status: "assigned", by: "slate", video: "feed", scenes: ["s1"], broll: null, score: 1, why: null, candidates: [] }] }));
  const converted = [];
  const studio = await startStudio(root, { port: 0, open: false, lan: true }, { takes: { convert: async (source, target) => { converted.push(path.extname(source)); await writeFile(target, await readFile(source)); }, duration: async () => 6.5 } });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`, own = { host, origin: `http://${host}`, "content-type": "video/webm;codecs=vp9,opus" };
  const post = (query, headers = own, body = "recorded bytes") => request("127.0.0.1", studio.port, `/api/shoot/take?${query}`, { method: "POST", headers, body });

  const saved = await post("b=week&video=feed&scene=s2&mark=good");
  assert.equal(saved.status, 201);
  assert.deepEqual([saved.json.id, saved.json.file, saved.json.source, saved.json.by, saved.json.video, saved.json.scenes, saved.json.mark, saved.json.end], ["t2", "takes/feed-s2-1.mp4", "studio", "studio", "feed", ["s2"], "good", 6.5]);
  assert.equal(await readFile(path.join(block, "takes", "feed-s2-1.mp4"), "utf8"), "recorded bytes");
  assert.equal((await post("b=week&video=feed&scene=s2", { ...own, "content-type": "video/mp4" })).json.file, "takes/feed-s2-2.mp4");
  assert.deepEqual(converted, [".webm", ".mp4"]);
  // The upload itself is gone once it is converted.
  assert.deepEqual((await readdir(path.join(block, "takes"))).sort(), ["feed-s2-1.mp4", "feed-s2-2.mp4"]);

  // Where a take goes is checked against the plan; nothing in the request names a file.
  for (const [query, status] of [["b=week&video=..%2F..&scene=s1", 404], ["b=week&video=feed&scene=..%2F..%2Fetc", 404], ["b=week&video=numbers&scene=s1", 404], ["b=week&video=feed", 404], ["b=nope&video=feed&scene=s1", 404], ["b=week&video=feed&scene=s1&mark=best", 400]]) assert.equal((await post(query)).status, status, query);
  assert.equal((await post("b=week&video=feed&scene=s1", { ...own, "content-type": "text/html" })).status, 415);
  assert.equal((await post("b=week&video=feed&scene=s1", own, "")).status, 400);
  // Another site's page, a request with no origin, and another device cannot save a take.
  assert.equal((await post("b=week&video=feed&scene=s1", { ...own, origin: "https://evil.example" })).status, 403);
  assert.equal((await post("b=week&video=feed&scene=s1", { host, "content-type": "video/webm" })).status, 403);
  const [address] = lanAddresses();
  if (address) assert.equal((await request(address, studio.port, "/api/shoot/take?b=week&video=feed&scene=s1", { method: "POST", headers: { origin: `http://${address}:${studio.port}`, "content-type": "video/webm" }, body: "x" })).status, 403);
  assert.equal((await readTakes(block)).takes.length, 3);

  // A file added to a B-roll request (a .mov screen recording) is filed under it, not under a scene.
  const shot = await post("b=week&video=feed&broll=b1", { ...own, "content-type": "video/quicktime" });
  assert.equal(shot.status, 201);
  assert.deepEqual([shot.json.file, shot.json.broll, shot.json.scenes, shot.json.heard], ["takes/feed-b1-1.mp4", "b1", [], null]);
  assert.equal((await post("b=week&video=feed&broll=b9")).status, 404);

  // A take recorded here can be removed with its file; footage from a camera cannot.
  const remove = (id, headers = own) => request("127.0.0.1", studio.port, `/api/shoot/take/${id}?b=week`, { method: "DELETE", headers });
  assert.equal((await remove("t2", { host })).status, 403);
  assert.equal((await remove("t2")).status, 200);
  assert.match((await remove("t1")).json.error, /t1 is footage from a camera; it is not deleted here/);
  assert.deepEqual([(await readdir(path.join(block, "takes"))), (await readTakes(block)).takes.map((take) => take.id)], [["feed-b1-1.mp4", "feed-s2-2.mp4"], ["t1", "t3", "t4"]]);
});

test("the camera recorded with a screen take is filed beside it, with where it starts, and goes with it", async (t) => {
  const { root, block } = await workspace();
  const studio = await startStudio(root, { port: 0, open: false }, { takes: { convert: async (source, target) => { await writeFile(target, await readFile(source)); }, duration: async () => 30 } });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`, own = { host, origin: `http://${host}`, "content-type": "video/webm" };
  const post = (route, headers = own, body = "bytes") => request("127.0.0.1", studio.port, route, { method: "POST", headers, body });
  const take = (await post("/api/shoot/take?b=week&video=feed&scene=s1", own, "screen and voice")).json;
  const saved = await post(`/api/shoot/take/${take.id}/camera?b=week&offset=0.042`, own, "camera");
  assert.equal(saved.status, 201);
  assert.deepEqual(saved.json.camera, { file: "takes/feed-s1-1.cam.mp4", offset: 0.042 });
  assert.equal(await readFile(path.join(block, "takes", "feed-s1-1.cam.mp4"), "utf8"), "camera");
  assert.deepEqual((await readTakes(block)).takes.find((entry) => entry.id === take.id).camera, saved.json.camera);
  // Only a take recorded here, a recording, an offset within a minute, and the studio's own page.
  assert.equal((await post(`/api/shoot/take/t99/camera?b=week`)).status, 404);
  assert.equal((await post(`/api/shoot/take/${take.id}/camera?b=week&offset=600`)).status, 400);
  assert.equal((await post(`/api/shoot/take/${take.id}/camera?b=week`, { ...own, "content-type": "text/plain" })).status, 415);
  assert.equal((await post(`/api/shoot/take/${take.id}/camera?b=week`, { ...own, origin: "https://evil.example" })).status, 403);
  // Removing the take removes its camera too.
  assert.equal((await request("127.0.0.1", studio.port, `/api/shoot/take/${take.id}?b=week`, { method: "DELETE", headers: own })).status, 200);
  assert.deepEqual(await readdir(path.join(block, "takes")), []);
});

test("one recording for the whole video becomes a take for each scene marked, the camera goes with all of them, and the file stays while one is left", async (t) => {
  const { root, block } = await workspace();
  const studio = await startStudio(root, { port: 0, open: false }, { takes: { convert: async (source, target) => { await writeFile(target, await readFile(source)); }, duration: async () => 40 } });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`, own = { host, origin: `http://${host}`, "content-type": "video/webm" };
  const post = (route, headers = own, body = "bytes") => request("127.0.0.1", studio.port, route, { method: "POST", headers, body });
  const marks = (list) => encodeURIComponent(JSON.stringify(list));
  // s1 was redone: its last mark wins. Each span is padded a little, within the recording.
  const run = await post(`/api/shoot/run?b=week&video=feed&marks=${marks([{ scene: "s1", start: 0.1, end: 4 }, { scene: "s1", start: 5, end: 12 }, { scene: "s3", start: 12, end: 39.9 }])}`, own, "the whole video");
  assert.equal(run.status, 201);
  assert.deepEqual(run.json.takes.map((take) => [take.file, take.scenes[0], take.start, take.end, take.source]), [["takes/feed-run-1.mp4", "s1", 4.6, 12, "studio"], ["takes/feed-run-1.mp4", "s3", 12, 40, "studio"]]);
  // Back to back, or nearly: padded toward a gap only, so no two spans overlap and a seam never plays twice.
  const tight = (await post(`/api/shoot/run?b=week&video=feed&marks=${marks([{ scene: "s1", start: 0, end: 3.16 }, { scene: "s2", start: 3.16, end: 7.07 }, { scene: "s3", start: 7.37, end: 9 }])}`, own, "again")).json.takes;
  assert.deepEqual(tight.map((take) => [take.start, take.end]), [[0, 3.16], [3.16, 7.22], [7.22, 9.4]]);
  for (let i = 1; i < tight.length; i += 1) assert.ok(tight[i].start >= tight[i - 1].end);
  for (const take of tight) assert.equal((await request("127.0.0.1", studio.port, `/api/shoot/take/${take.id}?b=week`, { method: "DELETE", headers: own })).status, 200);
  const camera = await post(`/api/shoot/take/${run.json.takes[0].id}/camera?b=week&offset=0.05`, own, "camera");
  assert.equal(camera.status, 201);
  assert.deepEqual((await readTakes(block)).takes.map((take) => take.camera), [{ file: "takes/feed-run-1.cam.mp4", offset: 0.05 }, { file: "takes/feed-run-1.cam.mp4", offset: 0.05 }]);
  // A scene not in the video, a mark that runs backwards, no marks.
  assert.equal((await post(`/api/shoot/run?b=week&video=feed&marks=${marks([{ scene: "nope", start: 0, end: 1 }])}`)).status, 400);
  assert.equal((await post(`/api/shoot/run?b=week&video=feed&marks=${marks([{ scene: "s1", start: 3, end: 1 }])}`)).status, 400);
  assert.equal((await post("/api/shoot/run?b=week&video=feed&marks=[]")).status, 400);
  const remove = (id) => request("127.0.0.1", studio.port, `/api/shoot/take/${id}?b=week`, { method: "DELETE", headers: own });
  assert.equal((await remove(run.json.takes[0].id)).status, 200);
  assert.deepEqual((await readdir(path.join(block, "takes"))).sort(), ["feed-run-1.cam.mp4", "feed-run-1.mp4"]);
  assert.equal((await remove(run.json.takes[1].id)).status, 200);
  assert.deepEqual(await readdir(path.join(block, "takes")), []);
});

test("a browser's WebM recording is saved as an MP4 the edit reads, and a file that is not video is refused", { skip: mediaSkip(ffmpegMissing()) }, async (t) => {
  const { root, block } = await workspace();
  const webm = path.join(root, "recorded.webm");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=321x241:r=25:d=2", "-f", "lavfi", "-i", "sine=f=440:d=2", "-c:v", "libvpx", "-b:v", "200k", "-c:a", "libopus", "-shortest", webm]);
  const studio = await startStudio(root, { port: 0, open: false });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`;
  const post = (body) => request("127.0.0.1", studio.port, "/api/shoot/take?b=week&video=gate&scene=s1", { method: "POST", headers: { host, origin: `http://${host}`, "content-type": "video/webm" }, body });
  const saved = await post(await readFile(webm));
  assert.equal(saved.status, 201);
  assert.ok(Math.abs(saved.json.end - 2) < 0.3, `2 s, got ${saved.json.end}`);
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-of", "json", path.join(block, saved.json.file)]).toString());
  const video = probe.streams.find((stream) => stream.codec_type === "video");
  assert.deepEqual([video.codec_name, video.width, video.height, video.r_frame_rate, probe.streams.find((stream) => stream.codec_type === "audio").codec_name], ["h264", 320, 240, "30/1", "aac"]);
  const bad = await post("this is not a recording");
  assert.equal(bad.status, 422);
  assert.match(bad.json.error, /the recording could not be read as video.*kept as gate-s1-2\.unreadable-\d+\.webm/);
  // The recording that could not be converted is kept as sent, never lost; no take is made from it.
  const files = (await readdir(path.join(block, "takes"))).sort();
  assert.equal(files.length, 2);
  assert.equal(files[0], "gate-s1-1.mp4");
  assert.match(files[1], /^gate-s1-2\.unreadable-\d+\.webm$/);
  assert.equal(await readFile(path.join(block, "takes", files[1]), "utf8"), "this is not a recording");
});

test("the block home's routes: the overview, footage dropped on the page, and sorting and making as jobs, from the studio's own page only", async (t) => {
  const { root, block } = await workspace();
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const studio = await startStudio(root, { port: 0, open: false, lan: true }, {
    freeBytes: async () => 50e9,
    ingest: async (dir, options, { log }) => { log("transcribing 1 of 1: a.mov"); await held; return { takes: 2, assigned: 1 }; },
    make: async (dir, { only }) => ({ made: only.map((id) => ({ id })), failed: [], waiting: [] })
  });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`, own = { host, origin: `http://${host}` };
  const call = (target, options = {}) => request("127.0.0.1", studio.port, target, { headers: { host }, ...options });

  const overview = (await call("/api/shoot/overview?b=week")).json;
  assert.deepEqual(overview.steps.map((step) => [step.id, step.done]), [["ideas", true], ["plan", true], ["film", false], ["sort", false], ["make", false]]);
  assert.deepEqual([overview.next, overview.name, overview.lan, overview.job, overview.footage], ["film", "week", true, null, "footage"]);
  assert.equal((await call("/api/shoot/overview?b=nope")).status, 404);

  const drop = (name, body = "footage", headers = own) => call(`/api/shoot/footage?b=week&name=${encodeURIComponent(name)}`, { method: "POST", headers, body });
  assert.deepEqual((await drop("CAM 001.mov")).json, { file: "footage/CAM 001.mov" });
  // The same name again is kept beside the first; a path in the name is only its last part.
  assert.deepEqual((await drop("CAM 001.mov", "again")).json, { file: "footage/CAM 001-2.mov" });
  assert.deepEqual((await drop("../../../outside.mp4")).json, { file: "footage/outside.mp4" });
  assert.deepEqual((await readdir(path.join(block, "footage"))).sort(), ["CAM 001-2.mov", "CAM 001.mov", "outside.mp4"]);
  assert.equal(await readFile(path.join(block, "footage", "CAM 001.mov"), "utf8"), "footage");
  assert.equal((await drop("notes.txt")).status, 415);
  assert.equal((await drop(".mp4")).status, 415);
  assert.equal((await drop("empty.mp4", "")).status, 400);
  assert.equal((await drop("b.mp4", "x", { host, origin: "https://evil.example" })).status, 403);
  assert.equal((await drop("b.mp4", "x", { host })).status, 403);

  // One job at a time for a block: a second press while one runs gets the running job, not another.
  const sort = (await call("/api/shoot/sort?b=week", { method: "POST", headers: own })).json.job;
  assert.deepEqual([sort.kind, sort.running], ["sort", true]);
  assert.equal((await call("/api/shoot/make?b=week", { method: "POST", headers: { ...own, "content-type": "application/json" }, body: JSON.stringify({ with: "key" }) })).json.job.kind, "sort");
  release();
  let job;
  for (let n = 0; n < 50 && (job = (await call("/api/shoot/job?b=week")).json.job).running; n += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual([job.running, job.lines, job.result, job.error], [false, ["transcribing 1 of 1: a.mov"], { takes: 2, assigned: 1 }, null]);
  assert.equal((await call("/api/shoot/overview?b=week")).json.job.kind, "sort");

  const make = await call("/api/shoot/make?b=week", { method: "POST", headers: { ...own, "content-type": "application/json" }, body: JSON.stringify({ only: ["gate", 7], with: "key" }) });
  assert.equal(make.status, 202);
  for (let n = 0; n < 50 && (job = (await call("/api/shoot/job?b=week")).json.job).running; n += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(job.result.made, [{ id: "gate" }]);
  assert.equal((await call("/api/shoot/sort?b=week", { method: "POST", headers: { host } })).status, 403);

  // Another device gets none of it, and none of the pages that drive it.
  const [address] = lanAddresses();
  if (address) for (const target of ["/api/shoot/overview?b=week", "/api/shoot/job?b=week", "/static/shoot-home.js", "/static/shoot-takes.js", "/static/record.js", "/static/teleprompter-logic.js"]) assert.equal((await request(address, studio.port, target)).status, 403, target);
  if (address) assert.equal((await request(address, studio.port, "/api/shoot/footage?b=week&name=a.mp4", { method: "POST", headers: { origin: `http://${address}:${studio.port}` }, body: "x" })).status, 403);
});

test("making from the page is refused when launchclip make has no model set up", async (t) => {
  const { root } = await workspace();
  const studio = await startStudio(root, { port: 0, open: false }, { env: {} });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`;
  const call = (target, options = {}) => request("127.0.0.1", studio.port, target, { headers: { host, origin: `http://${host}`, "content-type": "application/json" }, ...options });
  assert.equal((await call("/api/shoot/overview?b=week")).json.make_model, false);
  const refused = await call("/api/shoot/make?b=week", { method: "POST", body: JSON.stringify({ with: "key" }) });
  assert.deepEqual([refused.status, /no model key on this computer; hand this to your agent/.test(refused.json.error)], [409, true]);
});

test("the Shoot pages' old addresses land on the step that took their place", async (t) => {
  const { root } = await workspace();
  const studio = await startStudio(root, { port: 0, open: false });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`;
  const call = (target) => request("127.0.0.1", studio.port, target, { headers: { host } });
  const where = (target) => new Promise((resolve, reject) => http.get({ host: "127.0.0.1", port: studio.port, path: target, headers: { host } }, (response) => { response.resume(); resolve([response.statusCode, response.headers.location]); }).on("error", reject));
  for (const [old, step] of [["overview", "storyboard"], ["film", "storyboard"], ["takes", "storyboard"], ["capture", "storyboard"], ["drafts", "review"]]) assert.deepEqual(await where(`/shoot?b=week&view=${old}&v=feed`), [302, `/shoot?b=week&view=${step}&v=feed`], old);
  // The new steps and the views inside them are served as they are.
  for (const view of ["storyboard", "review", "teleprompter", "cards"]) assert.equal((await call(`/shoot?b=week&view=${view}`)).status, 200, view);
});

test("deleting a video moves its folder to the Trash, only inside the workspace, never while a job runs, and from the studio's own page only", async (t) => {
  const { root, block } = await workspace();
  const home = await mkdtemp(path.join(os.tmpdir(), "launchclip-trash-home-"));
  await mkdir(path.join(block, "videos", "feed", "renders"), { recursive: true });
  await writeFile(path.join(block, "videos", "feed", "renders", "draft.mp4"), "kept");
  await mkdir(path.join(root, "promo"));
  await writeFile(path.join(root, "promo", "storyboard.json"), "{}");
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const studio = await startStudio(root, { port: 0, open: false }, { trash: { platform: "linux", home, env: {} }, make: async () => { await held; return { made: [], failed: [], waiting: [] }; } });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`, own = { host, origin: `http://${host}`, "content-type": "application/json" };
  const remove = (query, headers = own) => request("127.0.0.1", studio.port, `/api/video?${query}`, { method: "DELETE", headers });
  const trashed = (name) => path.join(home, ".local", "share", "Trash", "files", name);
  const ids = async () => JSON.parse(await readFile(path.join(block, PLAN_FILE), "utf8")).videos.map((video) => video.id);

  // Busy: a job on the block holds every video of it.
  assert.equal((await request("127.0.0.1", studio.port, "/api/shoot/make?b=week", { method: "POST", headers: own, body: JSON.stringify({ with: "key" }) })).status, 202);
  const busy = await remove("b=week&v=feed");
  assert.deepEqual([busy.status, /a job is running/.test(busy.json.error)], [409, true]);
  release();
  while ((await request("127.0.0.1", studio.port, "/api/shoot/job?b=week", { headers: { host } })).json.job.running) await new Promise((resolve) => setTimeout(resolve, 10));

  // Another site's page, and paths that leave the workspace, delete nothing.
  assert.equal((await remove("b=week&v=feed", { ...own, origin: "https://evil.example" })).status, 403);
  assert.equal((await remove("p=../outside")).status, 404);
  assert.equal((await remove("p=week/../promo")).status, 404);
  assert.equal((await remove("b=week&v=../promo")).status, 404);

  // A video: its folder goes to the Trash with what is in it, and it leaves the plan.
  assert.deepEqual((await remove("b=week&v=feed")).json, { trashed: "week/videos/feed", block: false, where: trashed("feed") });
  assert.equal(await readFile(path.join(trashed("feed"), "renders", "draft.mp4"), "utf8"), "kept");
  assert.match(await readFile(path.join(home, ".local", "share", "Trash", "info", "feed.trashinfo"), "utf8"), /^\[Trash Info\]\nPath=.*\/week\/videos\/feed\n/);
  assert.deepEqual(await ids(), ["numbers", "gate"]);
  // The plan left can still be filmed: the setup only that video used went with it.
  assert.deepEqual((await readPlan(block)).setups.map((setup) => setup.id), ["yard"]);
  // A video with no folder yet only leaves the plan.
  assert.deepEqual((await remove("b=week&v=numbers")).json, { trashed: "week/videos/numbers", block: false, where: null });
  // The last video takes the block with it.
  assert.deepEqual((await remove("b=week&v=gate")).json, { trashed: "week", block: true, where: trashed("week") });
  assert.deepEqual((await readdir(root)).sort(), ["promo"]);
  assert.equal((await remove("b=week&v=gate")).status, 404);

  // A project made outside a block.
  assert.deepEqual((await remove("p=promo")).json, { trashed: "promo", block: false, where: trashed("promo") });
  assert.deepEqual(await readdir(root), []);
});

test("do, then say: a screen pass waits for its voice, which the card asks for, and the voice makes it the scene's take, as long as the voice runs", async (t) => {
  const { videoCards } = await import("../src/shoot/cards.js");
  const { chooseTakes } = await import("../src/shoot/match.js");
  const plan = samplePlan();
  plan.videos[0].style = "screen-camera";
  const { root, block } = await workspace(plan);
  let length = 20;
  const studio = await startStudio(root, { port: 0, open: false }, { takes: { convert: async (source, target) => { await writeFile(target, await readFile(source)); }, duration: async () => length } });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`, own = { host, origin: `http://${host}`, "content-type": "video/webm" };
  const post = (route, body = "bytes") => request("127.0.0.1", studio.port, route, { method: "POST", headers: own, body });
  const screen = await post("/api/shoot/take?b=week&video=feed&scene=s1&pass=screen", "the screen alone");
  assert.equal(screen.status, 201);
  assert.equal(screen.json.pass, "screen");
  // A screen pass is for a Screen + camera scene only.
  assert.equal((await post("/api/shoot/take?b=week&video=gate&scene=s1&pass=screen")).status, 400);
  let takes = (await readTakes(block)).takes;
  assert.deepEqual(chooseTakes(plan, takes).chosen["feed/s1"], undefined);
  const waiting = videoCards(plan, "feed", { takes }).cards.find((card) => card.capture?.scene === "s1");
  assert.deepEqual([waiting.take, waiting.capture.voice, waiting.state], [null, screen.json.id, "voice to add"]);
  // Its checklist: the screen marked off with its length, the voice still to add, and the aim from its words.
  assert.deepEqual(waiting.steps, { screen: { take: screen.json.id, start: 0, seconds: 20 }, voice: false });
  assert.ok(waiting.aim > 0);
  const page = await request("127.0.0.1", studio.port, "/api/shoot/storyboard?b=week&v=feed", { headers: { host } });
  assert.match(page.json.studio, /^\d+-\d+$/);
  // The voice ran 4 s past the screen: the take runs to its end (the screen is held on its last frame).
  length = 24;
  const voiced = await post(`/api/shoot/take/${screen.json.id}/camera?b=week&offset=-0.12`, "the voice and the face");
  assert.equal(voiced.status, 201);
  assert.deepEqual([voiced.json.camera, voiced.json.end], [{ file: "takes/feed-s1-1.cam.mp4", offset: -0.12 }, 23.88]);
  takes = (await readTakes(block)).takes;
  assert.deepEqual(chooseTakes(plan, takes).chosen["feed/s1"], [screen.json.id]);
  const done = videoCards(plan, "feed", { takes }).cards.find((card) => card.capture?.scene === "s1");
  assert.ok(done.take);
  // The voice ran past the screen: the card still says how long the screen ran.
  assert.deepEqual(done.steps, { screen: { take: screen.json.id, start: 0, seconds: 20 }, voice: true });
  // The voice again: a new file over the same screen, the one before it kept.
  const again = await post(`/api/shoot/take/${screen.json.id}/camera?b=week&offset=0`, "the voice again");
  assert.equal(again.json.camera.file, "takes/feed-s1-1.cam-2.mp4");
  assert.equal(await readFile(path.join(block, "takes/feed-s1-1.cam.mp4"), "utf8"), "the voice and the face");
  // The screen again: the pass is marked redo (kept), and the card asks for the screen, not a voice.
  const pass2 = await post("/api/shoot/take?b=week&video=feed&scene=s1&pass=screen", "a screen to redo");
  const marked = await request("127.0.0.1", studio.port, "/api/shoot/assign?b=week", { method: "POST", headers: { ...own, "content-type": "application/json" }, body: JSON.stringify({ take: screen.json.id, mark: "redo" }) });
  assert.equal(marked.status, 200);
  await assignTake(block, pass2.json.id, undefined, { mark: "redo" });
  const reset = videoCards(plan, "feed", { takes: (await readTakes(block)).takes }).cards.find((card) => card.capture?.scene === "s1");
  assert.deepEqual([reset.take, reset.capture.voice, reset.steps], [null, undefined, { screen: null, voice: false }]);
});
