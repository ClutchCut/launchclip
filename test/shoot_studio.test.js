import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runCli } from "../src/cli.js";
import { SHEET_FILE } from "../src/shoot/block.js";
import { PLAN_FILE } from "../src/shoot/plan.js";
import { TAKES_FILE, TAKES_SCHEMA, readTakes } from "../src/shoot/takes.js";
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

test("shoot plan and shoot sheet read the block, and a plan that cannot be filmed stops both", async () => {
  const { block } = await workspace();
  assert.match((await cli("shoot", "plan", block)).out, /Stable week: the plan can be filmed\.\n  video 1  filmed   short-form     Three feeding mistakes \(3 scenes\)/);
  const sheet = await cli("shoot", "sheet", block);
  assert.match(sheet.out, /## Setup 2: Yard gate/);
  assert.equal(await readFile(path.join(block, SHEET_FILE), "utf8"), sheet.out.split("\nwritten to ")[0]);
  assert.equal(JSON.parse((await cli("shoot", "sheet", block, "--json")).out).sheet.estimate.minutes, 12);

  const broken = samplePlan();
  broken.videos[0].scenes.pop();
  await writeFile(path.join(block, PLAN_FILE), JSON.stringify(broken));
  await assert.rejects(cli("shoot", "sheet", block), /shoot-plan\.json cannot be filmed yet \(1 problem\):\n  - video feed: the scenes do not say the script word for word: the script goes on after the last scene/);
  await assert.rejects(cli("shoot", "plan", path.dirname(block)), /is not a shoot block: it has no shoot-plan\.json/);
  await assert.rejects(cli("shoot", "film", block), /launchclip shoot plan\|sheet/);
});

test("the studio serves the shoot sheet of each block, and a broken plan as its problems", async (t) => {
  const { root, block } = await workspace();
  const studio = await startStudio(root, { port: 0, open: false });
  t.after(() => studio.close());
  assert.equal(studio.shoot, `${studio.url}shoot?b=week`);
  assert.equal(studio.phone, null);
  const get = (target, options) => request("127.0.0.1", studio.port, target, { headers: { host: `127.0.0.1:${studio.port}` }, ...options });
  assert.match((await get("/shoot")).raw, /<script type="module" src="\/static\/shoot\.js">/);
  const data = (await get("/api/shoot")).json;
  assert.deepEqual([data.local, data.blocks, data.block.sheet.setups.map((setup) => setup.items.length)], [true, [{ key: "week", name: "week" }], [2, 3]]);
  assert.equal((await get("/api/shoot?b=nope")).json.block, null);
  await writeFile(path.join(block, PLAN_FILE), "{");
  assert.match((await get("/api/shoot?b=week")).json.block.error, /shoot-plan\.json is not JSON/);
});

test("with --lan another device gets the shoot sheet, read-only, and nothing else", async (t) => {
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
  assert.equal((await far("/api/shoot")).json.local, false);
  for (const target of ["/", "/review", "/api/projects", "/api/project?p=video", "/media/renders/draft.mp4?p=video", "/static/review.js", "/api/catalogue", "/shoot/../review", "/static/shoot.js/../review.js"]) assert.equal((await far(target)).status, 403, target);
  assert.equal((await far("/api/shoot", { method: "POST", headers: { origin: `http://${address}:${studio.port}` } })).status, 403);
  // Another site's name pointed at this address is refused.
  assert.equal((await far("/shoot", { headers: { host: `evil.example:${studio.port}` } })).status, 403);
  // On the computer itself everything still works.
  assert.equal((await request("127.0.0.1", studio.port, "/media/renders/draft.mp4?p=video", { headers: { host: `127.0.0.1:${studio.port}` } })).raw, "a draft");
});

test("the Takes view reads the takes, plays one from where it lies, and settles one from the studio's own page only", async (t) => {
  const { root, block } = await workspace();
  await mkdir(path.join(block, "footage"));
  await writeFile(path.join(block, "footage", "a.mov"), "footage a");
  await writeFile(path.join(block, "secret.txt"), "not a take");
  const take = (id, more) => ({ id, file: "footage/a.mov", start: 0, end: 4, source: "footage", slate: null, heard: "what the scales", mark: null, status: "ambiguous", by: null, video: null, scenes: [], broll: null, score: 0, why: "unclear", candidates: [], ...more });
  await writeFile(path.join(block, TAKES_FILE), JSON.stringify({ schema: TAKES_SCHEMA, takes: [take("t1"), take("t2", { file: "secret.txt" })] }));
  const studio = await startStudio(root, { port: 0, open: false, lan: true });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`, own = { host, origin: `http://${host}`, "content-type": "application/json" };
  const call = (target, options = {}) => request("127.0.0.1", studio.port, target, { headers: { host }, ...options });

  const info = (await call("/api/shoot/takes?b=week")).json;
  assert.deepEqual([info.takes.length, info.report.ambiguous.length, info.videos.map((video) => video.id)], [2, 2, ["feed", "gate"]]);
  assert.equal((await call("/shoot/take/t1?b=week")).raw, "footage a");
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
