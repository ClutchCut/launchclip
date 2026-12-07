// The studio handing work to the person's own agent (src/studio/agent.js):
// nothing starts without a yes, a request cannot bring a command, one job a
// block, progress and Stop, and only the studio's own page may ask.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { readdir } from "node:fs/promises";
import { AGENT_PRESETS, SKILL_FILE, agentState, agentTask, agreeAgent, plainLines, readAgent, runAgent, saveAgent } from "../src/studio/agent.js";
import { envFiles, loadCliEnv, userEnvFile } from "../src/env.js";
import { diagnoseInstallation, diagnoseModels } from "../src/doctor.js";
import { formatModelAccess } from "../src/make/models.js";
import { PLAN_FILE } from "../src/shoot/plan.js";
import { lanAddresses, startStudio } from "../src/studio/server.js";
import { samplePlan } from "./helpers/shoot.js";

const temp = (name) => mkdtemp(path.join(os.tmpdir(), `launchclip-${name}-`));
async function workspace() {
  const root = await temp("agent-test"), block = path.join(root, "week"), home = path.join(root, "home");
  await mkdir(block, { recursive: true });
  await writeFile(path.join(block, PLAN_FILE), JSON.stringify(samplePlan()));
  return { root, block, env: { LAUNCHCLIP_HOME: home, PATH: process.env.PATH } };
}
function request(port, target, { method = "GET", headers = {}, body, host = "127.0.0.1" } = {}) {
  return new Promise((resolve, reject) => {
    const call = http.request({ host, port, path: target, method, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => { const raw = Buffer.concat(chunks).toString("utf8"); let json = null; try { json = JSON.parse(raw); } catch { /* a file */ } resolve({ status: response.statusCode, json }); });
    });
    call.on("error", reject);
    call.end(body);
  });
}
const until = async (read, done) => { let value; for (let n = 0; n < 300 && !done(value = await read()); n += 1) await new Promise((resolve) => setTimeout(resolve, 20)); return value; };

test("an agent is offered only when its program is installed, and a yes is kept per user with its exact command", async () => {
  const { env } = await workspace();
  const installed = async (bin) => bin === "claude";
  assert.deepEqual(await agentState({ env, installed: async () => false }), { configured: null, detected: [], file: path.join(env.LAUNCHCLIP_HOME, "agent.json") });
  const state = await agentState({ env, installed });
  assert.deepEqual(state.detected.map((entry) => [entry.id, entry.command]), [["claude", AGENT_PRESETS[0].command]]);
  // What the offered commands may do is narrow: files and launchclip, never a bypass of the agent's own permission checks.
  for (const preset of AGENT_PRESETS) assert.doesNotMatch(preset.command, /dangerously|bypass|--yolo|danger-full-access/);
  assert.match(AGENT_PRESETS[0].command, /--allowedTools "Bash\(launchclip \*\),Read,Edit,Write,Glob,Grep" --output-format stream-json --verbose$/);
  await assert.rejects(agreeAgent("codex", { env, installed }), /not one LaunchClip found installed/);
  await assert.rejects(agreeAgent("rm -rf ~", { env, installed }), /not one LaunchClip found installed/);
  assert.equal(await readAgent(env), null);
  const agreed = await agreeAgent("claude", { env, installed });
  assert.equal(agreed.command, AGENT_PRESETS[0].command);
  assert.equal((await readAgent(env)).command, AGENT_PRESETS[0].command);
  assert.deepEqual((await agentState({ env, installed })).detected, []);
  await assert.rejects(saveAgent({ command: "  " }, env), /needs the agent's headless command/);
});

test("the task names the block's skill, the video and the commands, and forbids publishing, paid calls and touching the footage", () => {
  const make = agentTask("make", { only: ["feed", "gate"] });
  assert.ok(make.includes(SKILL_FILE) && existsSync(SKILL_FILE));
  assert.match(make, /launchclip shoot make \. --prepare --only feed,gate/);
  // Storyboard first: Make plans and stops; only an approval renders, and it renders the plan that was approved.
  assert.match(make, /up to a storyboard each, and stop there: render nothing/);
  assert.match(make, /launchclip finish <project> --plan-only/);
  assert.doesNotMatch(make, /--quality draft`/);
  assert.match(agentTask("approve", { video: { id: "feed", n: 1 }, sha: "abc123" }), /storyboard\.json sha256 abc123\): render its draft from that plan, unchanged/);
  // One note, one scene: the note is named, and a rendered draft gets that scene alone.
  const one = agentTask("note", { video: { id: "feed", n: 1 }, note: "n4" });
  assert.match(one, /left note n4 on video 1 \(feed\)\. Apply that one note and nothing else/);
  assert.match(one, /launchclip finish videos\/feed --scene <id>.*never a full render for a one-scene note/);
  assert.match(make, /do not publish, post, upload or send anything anywhere, do not delete or overwrite the footage in takes\/ or footage\/, and make no paid call/);
  assert.match(agentTask("note", { video: { id: "feed", n: 1 } }), /launchclip notes list videos\/feed/);
  assert.match(agentTask("approve", { video: { id: "feed", n: 1 } }), /launchclip finish videos\/feed --quality draft/);
  assert.match(agentTask("plan", { video: { id: "feed", n: 1 } }), /--plan-only/);
  assert.throws(() => agentTask("publish"), /make, draft, plan, build, approve or note/);
  // A video made outside a block: the agent is in its own folder and follows the create-video skill; a file the person added goes in its scene.
  const single = agentTask("approve", { video: { id: "video", n: 1, single: true }, sha: "abc" });
  assert.match(single, /launchclip-create-video skill/);
  assert.match(single, /names a file the person added \(takes\/\.\.\.\) puts that file in its scene first; then `launchclip finish \. --quality draft`/);
  assert.doesNotMatch(single, /videos\//);
  assert.match(agentTask("note", { video: { id: "video", n: 1, single: true }, note: "n2" }), /launchclip finish \. --scene <id>/);
  assert.throws(() => agentTask("build", { video: { id: "video", single: true } }), /approve and note tasks only/);
  // Before filming: the plan is drafted on a stand-in, checked, and nothing renders.
  const draft = agentTask("draft", { video: { id: "feed", n: 1 } });
  assert.match(draft, /before it is filmed, from its script alone/);
  assert.match(draft, /launchclip shoot draft \. --only feed/);
  assert.match(draft, /launchclip finish videos\/feed --plan-only/);
  assert.doesNotMatch(draft, /--quality draft`/);
  // After filming, a plan made before it is re-timed, never written anew.
  for (const kind of ["make", "plan", "build"]) assert.match(agentTask(kind, { only: ["feed"], video: { id: "feed", n: 1 } }), /launchclip shoot retime \. --only <id>.*Do not write it anew/, kind);
});

test("an agent's stream of events is shown in plain words: what it says, the command it runs, the file it writes", () => {
  const event = (content) => JSON.stringify({ type: "assistant", message: { content } });
  assert.deepEqual(plainLines("plain output"), ["plain output"]);
  assert.deepEqual(plainLines("{not json"), ["{not json"]);
  assert.deepEqual(plainLines(event([{ type: "text", text: "Reading the skill.\n\nThen the plan." }])), ["Reading the skill.", "Then the plan."]);
  assert.deepEqual(plainLines(event([{ type: "tool_use", name: "Bash", input: { command: "launchclip shoot status .\nsecond line" } }])), ["Checking the block"]);
  // Each step reads as a few plain words, never the command it ran.
  const phrase = (command) => plainLines(event([{ type: "tool_use", name: "Bash", input: { command } }]))[0];
  assert.deepEqual(["launchclip finish . --plan-only", "node bin/launchclip.js finish videos/feed --scene hook --quality draft", "launchclip finish .", "ffprobe -v error x.mp4", "python3 -c \"import json\""].map(phrase), ["Planning the video", "Rendering scene hook", "Rendering the video", "Checking the media", "Looking at the project"]);
  assert.deepEqual(plainLines(event([{ type: "tool_use", name: "Edit", input: { file_path: "/block/videos/feed/storyboard.json" } }, { type: "tool_use", name: "Read", input: { file_path: "/x/SKILL.md" } }, { type: "tool_use", name: "Glob", input: {} }])), ["Editing storyboard.json", "Reading SKILL.md", "Searching the project"]);
  assert.deepEqual(plainLines(JSON.stringify({ type: "system", subtype: "init" })), []);
  assert.deepEqual(plainLines(JSON.stringify({ type: "result", subtype: "success", result: "done" })), []);
  assert.deepEqual(plainLines(JSON.stringify({ type: "result", is_error: true, result: "limit reached" })), ["the agent ended with an error: limit reached"]);
});

test("runAgent gives the task on standard input in the block, streams lines, puts launchclip on PATH, and holds a lock", { skip: process.platform === "win32" }, async () => {
  const { block, env } = await workspace();
  const lines = [];
  const result = await runAgent(block, "the task\n", { command: "cat; pwd; command -v launchclip", log: (line) => lines.push(line), env });
  assert.deepEqual(result, { agent: true, code: 0, stopped: false });
  assert.equal(lines[0], "Starting your agent");
  assert.equal(lines[1], "the task");
  assert.equal(path.basename(lines[2]), "week");
  assert.equal(lines[3], path.join(env.LAUNCHCLIP_HOME, "bin", "launchclip"));
  assert.equal(existsSync(path.join(block, ".launchclip", "agent.lock")), false);
  // Each run keeps a log: the command, the task, and every line as printed.
  const [record] = await readdir(path.join(block, ".launchclip", "agent-runs"));
  assert.match(await readFile(path.join(block, ".launchclip", "agent-runs", record), "utf8"), /^\$ cat; pwd; command -v launchclip\n\nthe task\n\n---\nthe task\n/);
  await assert.rejects(runAgent(block, "x", { command: "exit 3", env }), /exited with code 3/);
  // A second run on the block while one is going is refused, not started.
  const control = {};
  const first = runAgent(block, "x", { command: "sleep 30", control, env });
  await until(async () => existsSync(path.join(block, ".launchclip", "agent.lock")), Boolean);
  // The lock names this process, which is alive: another process would be refused (holdLock); here the stop is what is checked.
  control.stop();
  assert.deepEqual(await first, { agent: true, code: 1, stopped: true });
});

test("the studio starts an agent only after a yes from its own page, one job a block, with progress and Stop", { skip: process.platform === "win32" }, async (t) => {
  const { root, block, env } = await workspace();
  // A stand-in agent: it says what it was given, leaves a mark in the block, then works until stopped.
  const stub = path.join(root, "stub-agent.sh");
  await writeFile(stub, "#!/bin/sh\nhead -n 1\necho working > agent-was-here.txt\necho step one\nsleep 30\n", { mode: 0o755 });
  const studio = await startStudio(root, { port: 0, open: false, lan: true }, { env, agentInstalled: async (bin) => bin === "claude", freeBytes: async () => 50e9 });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`, own = { host, origin: `http://${host}`, "content-type": "application/json" };
  const call = (target, options = {}) => request(studio.port, target, { headers: own, ...options });
  const post = (target, body, headers = own) => call(target, { method: "POST", headers, body: JSON.stringify(body) });

  // Before a yes: the page is told what could be used, and nothing can be started.
  const before = (await call("/api/shoot/overview?b=week")).json;
  assert.deepEqual([before.agent.configured, before.agent.detected.map((entry) => entry.id), before.make_model], [null, ["claude"], false]);
  assert.match(before.asks.make, /launchclip-shoot-block skill, and stop at their storyboards/);
  // An approval needs a storyboard, and the one the page showed.
  const unplanned = await post("/api/shoot/agent?b=week", { task: "approve", video: "feed", sha: "x" });
  assert.equal(unplanned.status, 409);
  const early = await post("/api/shoot/agent?b=week", { task: "make" });
  assert.deepEqual([early.status, /no agent is set up yet/.test(early.json.error)], [409, true]);
  assert.equal(existsSync(path.join(block, "agent-was-here.txt")), false);

  // A yes cannot come from another site, from a request with no origin, or from another device; and it cannot carry a command.
  for (const headers of [{ ...own, origin: "https://evil.example" }, { host, "content-type": "application/json" }, { ...own, host: "evil.example" }]) assert.equal((await post("/api/agent", { id: "claude" }, headers)).status, 403);
  assert.equal((await post("/api/agent", { id: "codex" })).status, 400);
  assert.equal((await post("/api/agent", { command: `sh ${stub}` })).status, 400);
  assert.equal(await readAgent(env), null);
  assert.equal((await post("/api/agent", { id: "claude" })).json.configured.command, AGENT_PRESETS[0].command);

  // The person's own command (launchclip studio --agent "<command>") is what runs from here on.
  await saveAgent({ command: `sh ${stub}` }, env);
  for (const headers of [{ ...own, origin: "https://evil.example" }, { host, "content-type": "application/json" }]) assert.equal((await post("/api/shoot/agent?b=week", { task: "make" }, headers)).status, 403);
  assert.equal(existsSync(path.join(block, "agent-was-here.txt")), false);
  assert.equal((await post("/api/shoot/agent?b=week", { task: "delete everything" })).status, 400);
  assert.equal((await post("/api/shoot/agent?b=week", { task: "note", video: "../../etc" })).status, 404);

  const started = await post("/api/shoot/agent?b=week", { task: "make", only: ["feed", "x; rm -rf ."] });
  assert.deepEqual([started.status, started.json.job.kind, started.json.job.running], [202, "agent", true]);
  const running = await until(async () => (await call("/api/shoot/job?b=week")).json.job, (job) => job.lines.includes("step one"));
  assert.deepEqual(running.lines, ["Starting your agent", "Plan these videos of this shoot block: feed, up to a storyboard each, and stop there: render nothing.", "step one"]);
  assert.equal(running.stoppable, true);
  assert.equal(await readFile(path.join(block, "agent-was-here.txt"), "utf8"), "working\n");

  // One job a block: a second request is refused and says why; a note while the agent works waits its turn instead.
  const second = await post("/api/shoot/agent?b=week", { task: "make" });
  assert.deepEqual([second.status, /this block is busy \(agent\); one job runs on a block at a time/.test(second.json.error)], [409, true]);
  assert.equal((await post("/api/shoot/agent?b=week", { task: "note", video: "feed" })).json.job.queued, true);

  // Stop: only from the studio's own page; it ends the agent and what it started.
  assert.equal((await post("/api/shoot/job/stop?b=week", {}, { ...own, origin: "https://evil.example" })).status, 403);
  assert.equal((await post("/api/shoot/job/stop?b=week", {})).status, 202);
  const ended = await until(async () => (await call("/api/shoot/job?b=week")).json.job, (job) => !job.running);
  assert.deepEqual([ended.result, ended.error, ended.lines.slice(-2)], [{ agent: true, code: 1, stopped: true }, null, ["stopping…", "stopped"]]);
  assert.equal((await post("/api/shoot/job/stop?b=week", {})).status, 409);

  // Taking the yes back: the next request starts nothing.
  assert.equal((await call("/api/agent", { method: "DELETE" })).json.configured, null);
  assert.equal((await post("/api/shoot/agent?b=week", { task: "make" })).status, 409);

  // Another device on the network reaches none of it.
  const [address] = lanAddresses();
  if (address) {
    assert.equal((await request(studio.port, "/api/agent", { host: address })).status, 403);
    assert.equal((await request(studio.port, "/static/shoot-agent.js", { host: address })).status, 403);
    assert.equal((await request(studio.port, "/api/shoot/agent?b=week", { host: address, method: "POST", headers: { origin: `http://${address}:${studio.port}`, "content-type": "application/json" }, body: "{\"task\":\"make\"}" })).status, 403);
  }
});

test("without --lan the studio listens on 127.0.0.1 only", async (t) => {
  const { root, env } = await workspace();
  const studio = await startStudio(root, { port: 0, open: false }, { env, agentInstalled: async () => false });
  t.after(() => studio.close());
  const [address] = lanAddresses();
  if (address) await assert.rejects(request(studio.port, "/api/agent", { host: address }), /ECONNREFUSED|EHOSTUNREACH|ETIMEDOUT/);
  // With a key and no agent the page is told so: it offers launchclip make, labelled as the key's.
  assert.equal((await request(studio.port, "/api/shoot/overview?b=week", { headers: { host: `127.0.0.1:${studio.port}` } })).json.make_model, false);
});

test("keys in the per-user .env reach a command started anywhere, after the shell and the project's own files", async () => {
  const root = await temp("env-user"), home = path.join(root, "home"), cwd = path.join(root, "elsewhere");
  await mkdir(home); await mkdir(cwd);
  await writeFile(path.join(home, ".env"), "OPENAI_API_KEY=user-file\nSHARED=user\nIN_SHELL=user\n");
  await writeFile(path.join(cwd, ".env"), "SHARED=project\n");
  const env = { LAUNCHCLIP_HOME: home, IN_SHELL: "shell" };
  assert.equal(userEnvFile(env), path.join(home, ".env"));
  assert.deepEqual(envFiles(["doctor"], { cwd, env }), [path.join(cwd, ".env"), path.join(home, ".env")]);
  assert.deepEqual(loadCliEnv(["studio", "."], { cwd, env }), [path.join(cwd, ".env"), path.join(home, ".env")]);
  assert.deepEqual([env.OPENAI_API_KEY, env.SHARED, env.IN_SHELL], ["user-file", "project", "shell"]);

  // doctor says where it looked and which roles the keys satisfy, and never a value.
  const report = await diagnoseModels({ env, cwd, probeLocal: false });
  assert.deepEqual(report.env_files, [{ file: path.join(cwd, ".env"), found: true }, { file: path.join(home, ".env"), found: true }]);
  const text = formatModelAccess(report);
  assert.match(text, new RegExp(`keys are read from the shell, then:\\n  ${path.join(cwd, ".env").replace(/[.\\\\]/g, "\\$&")}  found`));
  assert.match(text, /keys set: OPENAI_API_KEY/);
  assert.equal(report.text.available, true);
  const full = await diagnoseInstallation({ env: { LAUNCHCLIP_HOME: path.join(root, "none") }, cwd, commandAvailable: async () => true, fileAvailable: async () => true, subjectStatus: async () => ({ available: false }), captureStatus: async () => ({ available: true }), comfyuiStatus: async () => ({ available: false }), blenderStatus: async () => ({ available: false }) });
  assert.deepEqual(full.env_files.map((entry) => entry.found), [true, false]);
  for (const output of [text, JSON.stringify(report), JSON.stringify(full)]) assert.doesNotMatch(output, /user-file/);
});

test("with an agent agreed to, the pages' own make, plan and approve routes start it; with none they keep to launchclip make", { skip: process.platform === "win32" }, async (t) => {
  const { root, block, env } = await workspace();
  const tasks = [];
  const studio = await startStudio(root, { port: 0, open: false }, { env, agentInstalled: async () => false, freeBytes: async () => 50e9, runAgent: async (dir, task) => { tasks.push(task.split("\n")[0]); return { agent: true, code: 0, stopped: false }; }, make: async () => ({ made: [{ id: "by-key" }], failed: [], waiting: [] }) });
  t.after(() => studio.close());
  const host = `127.0.0.1:${studio.port}`, own = { host, origin: `http://${host}`, "content-type": "application/json" };
  const post = (target, body = {}) => request(studio.port, target, { method: "POST", headers: own, body: JSON.stringify(body) });
  const done = () => until(async () => (await request(studio.port, "/api/shoot/job?b=week", { headers: own })).json.job, (job) => job && !job.running);

  // A key on the computer is not a yes to spend it: with no agent agreed, Make is refused until the key is asked for by name.
  const unasked = await post("/api/shoot/make?b=week", { only: ["feed"] });
  assert.deepEqual([unasked.status, /say yes to one, or ask for launchclip make with your API key by name/.test(unasked.json.error)], [409, true]);
  assert.equal((await post("/api/shoot/make?b=week", { only: ["feed"], with: "key" })).json.job.kind, "make");
  assert.deepEqual((await done()).result.made, [{ id: "by-key" }]);

  await saveAgent({ command: "true" }, env);
  assert.equal((await post("/api/shoot/make?b=week", { only: ["feed"] })).json.job.kind, "agent");
  await done();
  assert.equal((await post("/api/shoot/storyboard/plan?b=week&v=feed")).json.job.kind, "agent");
  await done();
  // Asked for by name, launchclip make still runs on the key.
  assert.equal((await post("/api/shoot/make?b=week", { only: ["feed"], with: "key" })).json.job.kind, "make");
  await done();
  assert.deepEqual(tasks, ["Plan these videos of this shoot block: feed, up to a storyboard each, and stop there: render nothing.", "Plan video 1 (feed) of this shoot block and stop at the storyboard: nothing is rendered."]);
  // Make my video on the plan's own cards, before any scene is planned: the agent builds the video from the plan.
  assert.equal((await post("/api/shoot/storyboard/approve?b=week&v=feed")).status, 202);
  await done();
  assert.match(tasks.at(-1), /pressed Make my video: build it and render its draft/);
  assert.equal(existsSync(path.join(block, "videos", "feed", "renders")), false);
  // Plan it first: the agent drafts a filmed video; a faceless one has nothing to stand in for.
  assert.equal((await post("/api/shoot/agent?b=week", { task: "draft", video: "feed" })).status, 202);
  await done();
  assert.match(tasks.at(-1), /^Plan video 1 \(feed\) of this shoot block before it is filmed/);
  assert.equal((await post("/api/shoot/agent?b=week", { task: "draft", video: "numbers" })).status, 409);
  // A plan on the stand-in is never rendered as it is: approving it after filming builds the video, re-timed to the take.
  await mkdir(path.join(block, "videos", "feed", "shoot"), { recursive: true });
  await writeFile(path.join(block, "videos", "feed", "shoot", "draft.json"), "{}");
  const early = await post("/api/shoot/agent?b=week", { task: "approve", video: "feed", sha: "x" });
  assert.deepEqual([early.status, /on a stand-in: film it first/.test(early.json.error)], [409, true]);
  assert.equal((await request(studio.port, "/api/shoot/storyboard?b=week&v=feed", { headers: own })).json.draft, true);
  assert.equal((await post("/api/shoot/storyboard/approve?b=week&v=feed")).status, 202);
  await done();
  assert.match(tasks.at(-1), /pressed Make my video: build it and render its draft/);
});


test("a note sent while the agent is busy is queued, and one run works it as soon as the job ends", { skip: process.platform === "win32" }, async (t) => {
  const { root, env } = await workspace();
  const tasks = [];
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const studio = await startStudio(root, { port: 0, open: false }, { env, agentInstalled: async () => false, runAgent: async (dir, task) => { tasks.push(task.split("\n")[0]); if (tasks.length === 1) await gate; return { agent: true, code: 0, stopped: false }; } });
  t.after(() => studio.close());
  await saveAgent({ command: "true" }, env);
  const host = `127.0.0.1:${studio.port}`, own = { host, origin: `http://${host}`, "content-type": "application/json" };
  const post = (body) => request(studio.port, "/api/shoot/agent?b=week", { method: "POST", headers: own, body: JSON.stringify(body) });
  assert.equal((await post({ task: "make", only: ["feed"] })).json.job.kind, "agent");
  // Busy: a note waits its turn instead of being refused; another make is still refused.
  const queued = await post({ task: "note", video: "feed" });
  assert.deepEqual([queued.status, queued.json.job.queued], [202, true]);
  assert.equal((await post({ task: "make", only: ["feed"] })).status, 409);
  // Several notes sent while it is busy: none is lost. One run works every open note, not only the last one sent.
  await post({ task: "note", video: "feed", note: "n2" });
  await post({ task: "note", video: "feed", note: "n3" });
  release();
  await until(async () => tasks.length, (count) => count === 2);
  assert.match(tasks[1], /Work every open one/);
  assert.doesNotMatch(tasks[1], /Apply that one note/);
});
