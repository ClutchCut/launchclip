import assert from "node:assert/strict";
import test from "node:test";
import { HTTPS_DOC, INSTALL_DOC, SERVE_DOC, chooseServePort, serveMappings, serveStudio, tailnetOrigin, tailnetStatus } from "../src/studio/tailscale.js";
import { qrCode, qrPath } from "../src/studio/pages/qr.js";

const NAME = "studio-mac.tail1a2b3.ts.net";
const status = (more = {}) => JSON.stringify({ BackendState: "Running", Self: { DNSName: `${NAME}.` }, CertDomains: [NAME], MagicDNSSuffix: "tail1a2b3.ts.net", ...more });
const WARNING = 'Warning: client version "1.96.4" != tailscaled server version "1.102.2"\n';
/** A stand-in for the tailscale command: answers by its arguments and keeps what it was asked. */
function fake({ statusText = status(), serve = {}, serveCode = 0, serveError = "", installed = true } = {}) {
  const calls = [];
  const run = async (args) => {
    calls.push(args.join(" "));
    if (!installed) return { code: null, stdout: "", stderr: "", timedOut: false };
    if (args[0] === "status") return { code: 0, stdout: statusText, stderr: WARNING, timedOut: false };
    if (args[0] === "serve" && args[1] === "status") return { code: 0, stdout: JSON.stringify(serve), stderr: "", timedOut: false };
    return { code: serveCode, stdout: "", stderr: serveError, timedOut: false };
  };
  return { run, calls };
}
const mapping = (port, to) => ({ TCP: { [port]: { HTTPS: true } }, Web: { [`${NAME}:${port}`]: { Handlers: { "/": { Proxy: to } } } } });

test("the studio reads where the machine stands with Tailscale, and says what to do when it cannot be used", async () => {
  assert.deepEqual(await tailnetStatus(fake().run), { state: "ready", name: NAME });
  // A warning printed before the JSON does not hide it.
  assert.deepEqual(await tailnetStatus(fake({ statusText: `${WARNING}${status()}\n` }).run), { state: "ready", name: NAME });

  const missing = await tailnetStatus(fake({ installed: false }).run);
  assert.equal(missing.state, "missing");
  assert.ok(missing.problem.includes(INSTALL_DOC) && missing.problem.split("\n").length <= 2);

  const stopped = await tailnetStatus(fake({ statusText: status({ BackendState: "NeedsLogin" }) }).run);
  assert.equal(stopped.state, "stopped");
  assert.match(stopped.problem, /not connected \(it says "NeedsLogin"\)\.\nOpen Tailscale and sign in, or run: tailscale up/);

  for (const CertDomains of [null, [], [7], ["not a name!"]]) {
    const plain = await tailnetStatus(fake({ statusText: status({ CertDomains }) }).run);
    assert.equal(plain.state, "no-https", JSON.stringify(CertDomains));
    assert.ok(plain.problem.includes(HTTPS_DOC) && plain.problem.split("\n").length <= 2);
  }
  assert.equal((await tailnetStatus(fake({ statusText: "tailscaled is not running" }).run)).state, "unknown");
});

test("a Serve mapping that is already there is never replaced: the studio's own is reused, another app's port is passed over", async () => {
  const none = await serveMappings(fake().run);
  assert.deepEqual(none, { ports: [], proxies: [] });
  assert.deepEqual(chooseServePort(none, NAME, 4400), { port: 443, ours: true });

  // Another app is on 443: the next HTTPS port is taken, and 443 is left as it is.
  const other = await serveMappings(fake({ serve: mapping(443, "http://127.0.0.1:3000") }).run);
  assert.deepEqual(other, { ports: [443], proxies: [{ name: NAME, port: 443, path: "/", to: "http://127.0.0.1:3000" }] });
  assert.deepEqual(chooseServePort(other, NAME, 4400), { port: 8443, ours: true });

  // The studio's port is already served (a mapping made by hand, or left by a studio that was killed): it is used, not made again.
  const both = { ports: [443, 8443], proxies: [...other.proxies, { name: NAME, port: 8443, path: "/", to: "http://127.0.0.1:4400" }] };
  assert.deepEqual(chooseServePort(both, NAME, 4400), { port: 8443, ours: false });
  assert.deepEqual(chooseServePort(both, NAME, 4401), { port: 10000, ours: true });
  assert.equal(chooseServePort({ ports: [443, 8443, 10000], proxies: [] }, NAME, 4400), null);

  assert.equal(tailnetOrigin(NAME, 443), `https://${NAME}`);
  assert.equal(tailnetOrigin(NAME, 8443), `https://${NAME}:8443`);
});

test("serving the studio runs one tailscale serve command, and stopping turns off that mapping and no other", async () => {
  const fresh = fake({ serve: mapping(443, "http://127.0.0.1:3000") });
  const served = await serveStudio(4400, fresh.run);
  assert.deepEqual([served.ok, served.name, served.port, served.origin, served.host, served.started], [true, NAME, 8443, `https://${NAME}:8443`, `${NAME}:8443`, true]);
  assert.deepEqual(fresh.calls, ["status --json", "serve status --json", "serve --bg --https=8443 http://127.0.0.1:4400"]);
  await served.stop();
  assert.equal(fresh.calls.at(-1), "serve --https=8443 off");
  // Nothing it runs can reach past the tailnet or wipe what else is served.
  assert.ok(fresh.calls.every((call) => !/funnel|reset/.test(call)));

  // A mapping that was there before the studio started is used and left on.
  const kept = fake({ serve: mapping(8443, "http://127.0.0.1:4400") });
  const reused = await serveStudio(4400, kept.run);
  assert.deepEqual([reused.ok, reused.port, reused.started], [true, 8443, false]);
  await reused.stop();
  assert.deepEqual(kept.calls, ["status --json", "serve status --json"]);

  // Tailscale refusing is reported with the command to run by hand, and nothing is left to undo.
  const refused = await serveStudio(4400, fake({ serveCode: 1, serveError: "Serve is not enabled on your tailnet." }).run);
  assert.equal(refused.ok, false);
  assert.ok(refused.problem.includes("Serve is not enabled on your tailnet.") && refused.problem.includes("tailscale serve --bg --https=443 http://127.0.0.1:4400") && refused.problem.includes(SERVE_DOC));
  const absent = await serveStudio(4400, fake({ installed: false }).run);
  assert.deepEqual([absent.ok, absent.problem.includes(INSTALL_DOC)], [false, true]);
});

test("an address becomes a QR code of the right size, with its corner squares, and too long a text is refused", () => {
  const short = qrCode("hi");
  assert.equal(short.size, 21);
  const address = qrCode(`https://${NAME}:8443/shoot?b=stable-week`);
  assert.equal(address.size, 17 + 4 * 4);
  for (const { size, modules } of [short, address]) {
    assert.equal(modules.length, size);
    // The three finder squares: a dark ring, a light ring, a dark centre; the fourth corner has none.
    for (const [x, y] of [[0, 0], [size - 7, 0], [0, size - 7]]) {
      assert.deepEqual(modules[y].slice(x, x + 7), new Array(7).fill(true));
      assert.deepEqual(modules[y + 1].slice(x, x + 7), [true, false, false, false, false, false, true]);
      assert.deepEqual(modules[y + 3].slice(x, x + 7), [true, false, true, true, true, false, true]);
    }
    assert.equal(modules[size - 8][8], true);
  }
  // The same text gives the same code; another text another.
  assert.deepEqual(qrCode("hi").modules, short.modules);
  assert.notDeepEqual(qrCode("ho").modules, short.modules);
  const drawn = qrPath("hi");
  assert.equal(drawn.side, 29);
  assert.equal(drawn.d.split("M").length - 1, short.modules.flat().filter(Boolean).length);
  assert.equal(qrCode("x".repeat(180)).size, 53);
  assert.throws(() => qrCode("x".repeat(181)), /too long for a QR code/);
});

// The studio itself, with a stand-in tailscale: what a device on the tailnet is given and refused.
import http from "node:http";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PLAN_FILE } from "../src/shoot/plan.js";
import { formatStudioSummary, lanAddresses, startStudio, tailnetAllowed } from "../src/studio/server.js";
import { samplePlan } from "./helpers/shoot.js";

function request(port, target, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const call = http.request({ host: "127.0.0.1", port, path: target, method, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => { const raw = Buffer.concat(chunks).toString("utf8"); let json = null; try { json = JSON.parse(raw); } catch { /* a file */ } resolve({ status: response.statusCode, raw, json }); });
    });
    call.on("error", reject);
    call.end(body);
  });
}

test("through Tailscale the studio answers its tailnet name over HTTPS with the Shoot section in full, and nothing else", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "launchclip-tailscale-test-")), block = path.join(root, "week");
  await mkdir(block, { recursive: true });
  await writeFile(path.join(block, PLAN_FILE), JSON.stringify(samplePlan()));
  const tailscale = fake({ serve: mapping(443, "http://127.0.0.1:3000") });
  const studio = await startStudio(root, { port: 0, open: false, tailscale: true }, { tailscale: tailscale.run, takes: { convert: async (source, target) => writeFile(target, await readFile(source)), duration: async () => 4 } });
  let closed = false;
  t.after(() => closed || studio.close());
  const host = `${NAME}:8443`, origin = `https://${host}`;
  assert.deepEqual(studio.tailscale, { origin, started: true, https_port: 8443 });
  assert.equal(studio.phone, `${origin}/shoot?b=week`);
  assert.match(formatStudioSummary(studio), new RegExp(`phone:   ${origin.replaceAll(".", "\\.")}/shoot\\?b=week \\(the Shoot pages, filming included, for your own devices on Tailscale\\)\\n         Tailscale serves it on port 8443 until the studio stops`));
  const phone = (target, options = {}) => request(studio.port, target, { ...options, headers: { host, ...options.headers } });

  // The Shoot pages, what they load, the block and its takes.
  // The page, every file it loads as its views open, and the data those views ask for.
  for (const target of ["/shoot", "/static/shoot.js", "/static/shoot.css", "/static/dom.js", "/static/studio.css", "/static/record.js", "/static/teleprompter-logic.js", "/static/qr.js", "/static/shoot-home.js", "/static/shoot-takes.js", "/static/shoot-storyboard.js",
    "/api/shoot/takes?b=week", "/api/shoot/overview?b=week", "/api/shoot/job?b=week", "/api/shoot/storyboard?b=week&v=feed"]) assert.equal((await phone(target)).status, 200, target);
  const data = (await phone("/api/shoot?b=week")).json;
  assert.deepEqual([data.access, data.local, data.tailnet, data.block.key], ["full", true, true, "week"]);
  // The project behind a video of the block is reached (it is not there until the video is made: 404, not 403); a preview and a take's file likewise.
  for (const target of ["/api/project?p=week/videos/feed", "/media/renders/draft.mp4?p=week/videos/feed", "/shoot/sb/week/feed/index.html", "/shoot/take/t99?b=week"]) assert.equal((await phone(target)).status, 404, target);
  assert.equal((await phone("/api/shoot/overview?b=week")).json.phone, `${origin}/shoot?b=week`);
  // Not the gallery, the review page, the projects, or a path that climbs out of the Shoot pages.
  for (const target of ["/", "/review", "/api/projects", "/api/catalogue", "/api/flags", "/static/review.js", "/static/gallery.js", "/api/project?p=video", "/api/project", "/media/renders/draft.mp4?p=video", "/media/renders/draft.mp4?p=week/videos/../../video", "/api/project?p=video/videos/..", "/api/project?p=week/videos/../videos/feed", "/static/shoot.js/../review.js"]) assert.equal((await phone(target)).status, 403, target);

  // A take recorded on the phone is saved under its scene, from the tailnet's own HTTPS origin only.
  const take = (headers) => phone("/api/shoot/take?b=week&video=feed&scene=s1&mark=good", { method: "POST", headers: { "content-type": "video/mp4", ...headers }, body: "recorded on a phone" });
  const saved = await take({ origin });
  assert.equal(saved.status, 201);
  assert.equal(await readFile(path.join(block, saved.json.file), "utf8"), "recorded on a phone");
  for (const wrong of [`http://${host}`, `https://${NAME}`, `https://elsewhere.ts.net:8443`, `http://127.0.0.1:${studio.port}`, undefined]) assert.equal((await take(wrong ? { origin: wrong } : {})).status, 403, String(wrong));
  // The Shoot section's own actions get past the checks from that origin (what each then answers is its own business: never 403), and from no other.
  const post = (target, from) => phone(target, { method: "POST", headers: { ...(from ? { origin: from } : {}), "content-type": "application/json" }, body: "{}" });
  for (const target of ["/api/shoot/assign?b=week", "/api/shoot/storyboard/note?b=week&v=feed", "/api/shoot/storyboard/approve?b=week&v=feed", "/api/notes?p=week/videos/feed", "/api/shots?p=week/videos/feed"]) {
    assert.notEqual((await post(target, origin)).status, 403, target);
    for (const wrong of [`http://${host}`, `http://127.0.0.1:${studio.port}`, undefined]) assert.equal((await post(target, wrong)).status, 403, `${target} from ${wrong}`);
  }
  assert.notEqual((await phone("/api/notes/n1?p=week/videos/feed", { method: "DELETE", headers: { origin } })).status, 403);
  // Notes and flags of anything that is not a video of a block are refused, whatever the origin.
  for (const target of ["/api/notes?p=video", "/api/notes", "/api/shots?p=video", "/api/flags"]) assert.equal((await post(target, origin)).status, 403, target);
  assert.equal((await phone("/api/notes/n1?p=video", { method: "DELETE", headers: { origin } })).status, 403);
  assert.equal((await phone(`/api/shoot/take/${saved.json.id}?b=week`, { method: "DELETE", headers: { origin } })).status, 200);

  // Another name pointed at this machine is refused, with or without the tailnet's port; the computer itself is as before.
  for (const other of [`${NAME}`, `${NAME}:${studio.port}`, "elsewhere.ts.net:8443", "evil.example"]) assert.equal((await request(studio.port, "/shoot", { headers: { host: other } })).status, 403, other);
  const own = `127.0.0.1:${studio.port}`;
  assert.equal((await request(studio.port, "/", { headers: { host: own } })).status, 200);
  assert.equal((await request(studio.port, "/api/shoot?b=week", { headers: { host: own } })).json.tailnet, false);
  // A page on the computer cannot write with the tailnet's origin, nor the phone's page with the computer's Host.
  assert.equal((await request(studio.port, "/api/shoot/take?b=week&video=feed&scene=s1", { method: "POST", headers: { host: own, origin, "content-type": "video/mp4" }, body: "x" })).status, 403);

  // Closing turns off the mapping the studio made, and only that one.
  await studio.close();
  closed = true;
  assert.deepEqual(tailscale.calls, ["status --json", "serve status --json", `serve --bg --https=8443 http://127.0.0.1:${studio.port}`, "serve --https=8443 off"]);
});

test("without the option Tailscale is never run and its name is refused; with it and no Tailscale the studio still starts and says what to do", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "launchclip-tailscale-test-"));
  await mkdir(path.join(root, "week"), { recursive: true });
  await writeFile(path.join(root, "week", PLAN_FILE), JSON.stringify(samplePlan()));
  const unused = fake();
  const plain = await startStudio(root, { port: 0, open: false }, { tailscale: unused.run });
  t.after(() => plain.close());
  assert.equal(plain.tailscale, null);
  assert.deepEqual(unused.calls, []);
  assert.equal((await request(plain.port, "/shoot", { headers: { host: `${NAME}:8443` } })).status, 403);

  const absent = fake({ installed: false });
  const studio = await startStudio(root, { port: 0, open: false, tailscale: true }, { tailscale: absent.run });
  t.after(() => studio.close());
  assert.match(studio.tailscale.problem, /Tailscale is not installed on this computer/);
  assert.equal(studio.phone, null);
  assert.match(formatStudioSummary(studio), /phone:   Tailscale is not installed on this computer \(no tailscale command was found\)\.\n         Install it here and on your phone/);
  const own = { host: `127.0.0.1:${studio.port}` };
  assert.equal((await request(studio.port, "/api/shoot/overview?b=week", { headers: own })).json.tailscale_problem, studio.tailscale.problem);
  assert.equal((await request(studio.port, "/shoot", { headers: { host: `${NAME}:8443` } })).status, 403);
});

test("a device on the local network stays on the shot list when Tailscale is on, and the tailnet rule alone lets nothing else in", async (t) => {
  // The rule by itself: the Shoot section, and the project of a block's video.
  assert.equal(tailnetAllowed("GET", "/api/shoot/storyboard", null), true);
  assert.equal(tailnetAllowed("POST", "/api/shoot/make", null), true);
  assert.equal(tailnetAllowed("DELETE", "/api/shoot/make", null), false);
  assert.equal(tailnetAllowed("POST", "/shoot", null), false);
  assert.equal(tailnetAllowed("DELETE", "/api/notes/n3", "week/videos/feed"), true);
  for (const project of [null, "", ".", "video", "videos", "week/videos/feed/renders", "week/videos/..", "../videos/feed"]) assert.equal(tailnetAllowed("GET", "/api/project", project), false, String(project));

  const [address] = lanAddresses();
  if (!address) return t.skip("this machine has no local network address");
  const root = await mkdtemp(path.join(os.tmpdir(), "launchclip-tailscale-test-"));
  await mkdir(path.join(root, "week"), { recursive: true });
  await writeFile(path.join(root, "week", PLAN_FILE), JSON.stringify(samplePlan()));
  const studio = await startStudio(root, { port: 0, open: false, lan: true, tailscale: true }, { tailscale: fake().run });
  t.after(() => studio.close());
  const far = (target, headers) => new Promise((resolve, reject) => { const call = http.request({ host: address, port: studio.port, path: target, headers }, (response) => { const chunks = []; response.on("data", (chunk) => chunks.push(chunk)); response.on("end", () => { let json = null; try { json = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { /* a file */ } resolve({ status: response.statusCode, json }); }); }); call.on("error", reject); call.end(); });
  // Under its own address it has the list; the views that film and make are not loaded for it.
  assert.equal((await far("/api/shoot?b=week")).json.access, "list");
  for (const target of ["/static/record.js", "/static/shoot-home.js", "/api/shoot/overview?b=week", "/api/shoot/takes?b=week"]) assert.equal((await far(target)).status, 403, target);
  // Calling itself by the tailnet's name does not make it the tailnet: that name is honoured only from this machine, where Tailscale hands requests over.
  assert.equal((await far("/api/shoot?b=week", { host: studio.tailscale.origin.slice(8) })).status, 403);
});
