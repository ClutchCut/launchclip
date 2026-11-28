// Review from a chat. Telegram is a fake HTTP layer here: no test calls the
// real API.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, stat, truncate, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runCli } from "../src/cli.js";
import { holdLock } from "../src/run_lock.js";
import { readNotes } from "../src/studio/notes.js";
import { compressPreview, parseReply, syncReview, watchReview } from "../src/studio/remote.js";
import { TELEGRAM_LIMITS, createTelegramChannel, telegramConfig } from "../src/studio/telegram.js";

const TOKEN = "123456789:AAfake-token_for_tests_only_0123456789";
const ME = "4242", STRANGER = "666";

async function workspace(...names) {
  const root = await mkdtemp(path.join(os.tmpdir(), "launchclip-remote-test-"));
  for (const name of names.length ? names : ["demo"]) {
    const dir = path.join(root, name);
    await mkdir(path.join(dir, "renders"), { recursive: true });
    await writeFile(path.join(dir, "storyboard.json"), JSON.stringify({ title: name, scenes: [{ id: "hook", start: 0, end: 3 }, { id: "s2", start: 3, end: 6 }] }));
    await writeFile(path.join(dir, "renders", "draft.mp4"), "not really a video");
  }
  return root;
}

/** A stand-in for api.telegram.org: answers the methods the channel calls and keeps what it was sent. */
function fakeTelegram() {
  const api = { calls: [], updates: [], nextUpdate: 100, nextMessage: 1, fail: null };
  api.push = (update) => { api.updates.push({ update_id: api.nextUpdate, ...update }); return api.nextUpdate++; };
  api.say = (chat, text, replyTo) => api.push({ message: { message_id: 9000 + api.nextUpdate, chat: { id: Number(chat), first_name: "Sam" }, from: { first_name: "Sam" }, text, ...(replyTo ? { reply_to_message: { message_id: replyTo } } : {}) } });
  api.press = (chat, message, data) => api.push({ callback_query: { id: `cb${api.nextUpdate}`, from: { first_name: "Sam" }, data, message: { message_id: message, chat: { id: Number(chat) } } } });
  api.of = (method) => api.calls.filter((call) => call.method === method);
  api.fetch = async (url, init) => {
    assert.ok(String(url).startsWith(`https://api.telegram.org/bot${TOKEN}/`), "only the Bot API is called");
    const method = String(url).split("/").pop();
    const params = init.body instanceof FormData ? Object.fromEntries(init.body) : JSON.parse(init.body);
    if (params.video) params.video = { name: params.video.name, size: params.video.size };
    api.calls.push({ method, params });
    const reply = (body) => ({ json: async () => body });
    if (api.fail) return api.fail(method, url);
    if (method === "getUpdates") {
      // Confirmed updates are forgotten, as the real queue does.
      if (params.offset !== undefined) api.updates = api.updates.filter((update) => update.update_id >= params.offset);
      return reply({ ok: true, result: api.updates.slice() });
    }
    if (method === "sendVideo" || method === "sendMessage") return reply({ ok: true, result: { message_id: api.nextMessage++ } });
    if (method === "answerCallbackQuery") return reply({ ok: true, result: true });
    return reply({ ok: false, error_code: 404, description: "Not Found" });
  };
  api.channel = (chats = [ME]) => createTelegramChannel({ token: TOKEN, chats, fetch: api.fetch, sleep: async () => {} });
  return api;
}

test("parseReply reads a leading time, a range or a scene name", () => {
  assert.deepEqual(parseReply("0:12 too fast"), { note: "too fast", start: 12, end: null, scene: null });
  assert.deepEqual(parseReply("1:02.5: cut this"), { note: "cut this", start: 62.5, end: null, scene: null });
  assert.deepEqual(parseReply("0:12-0:15 hold the chart"), { note: "hold the chart", start: 12, end: 15, scene: null });
  assert.deepEqual(parseReply("1:00:05 late"), { note: "late", start: 3605, end: null, scene: null });
  assert.deepEqual(parseReply("Hook is too slow", ["hook", "s2"]), { note: "is too slow", start: null, end: null, scene: "hook" });
  assert.deepEqual(parseReply("scene s2: louder music", ["hook", "s2"]), { note: "louder music", start: null, end: null, scene: "s2" });
  assert.deepEqual(parseReply("Love it but shorter", ["hook"]), { note: "Love it but shorter", start: null, end: null, scene: null });
  // A time with nothing after it is still a note, on that moment.
  assert.deepEqual(parseReply("0:07"), { note: "0:07", start: 7, end: null, scene: null });
  // Not a time at the start: a plain note.
  assert.equal(parseReply("at 0:12 it drags").start, null);
});

test("a render is sent once, with buttons, and a restart does not send it again", async () => {
  const root = await workspace("demo"), api = fakeTelegram();
  const first = await syncReview(root, api.channel());
  assert.deepEqual(first.sent.map((entry) => [entry.project, entry.render, entry.chat]), [["demo", "renders/draft.mp4", ME]]);
  const [upload] = api.of("sendVideo");
  assert.equal(upload.params.chat_id, ME);
  assert.equal(upload.params.video.name, "draft.mp4");
  assert.match(upload.params.caption, /^demo · draft\.mp4\n/);
  assert.deepEqual(JSON.parse(upload.params.reply_markup).inline_keyboard[0].map((button) => button.callback_data), ["approve", "reject"]);

  // A new process: a new channel object over the same folder.
  const again = await syncReview(root, api.channel());
  assert.deepEqual(again.sent, []);
  assert.equal(api.of("sendVideo").length, 1);

  // A new render of the same name is a new draft.
  await writeFile(path.join(root, "demo", "renders", "draft.mp4"), "a second draft, longer");
  assert.equal((await syncReview(root, api.channel())).sent.length, 1);
  assert.equal(api.of("sendVideo").length, 2);
});

test("approve and reject buttons become notes; pressing twice records once", async () => {
  const root = await workspace("demo"), api = fakeTelegram();
  await syncReview(root, api.channel());
  api.press(ME, 1, "approve");
  api.press(ME, 1, "approve");
  const report = await syncReview(root, api.channel());
  assert.deepEqual(report.notes.map((note) => note.mark), ["approve"]);
  let { notes } = await readNotes(path.join(root, "demo"));
  assert.equal(notes.length, 1);
  assert.deepEqual([notes[0].mark, notes[0].author, notes[0].render, notes[0].status, notes[0].note], ["approve", "telegram", "renders/draft.mp4", "open", ""]);
  const answers = api.of("answerCallbackQuery").map((call) => call.params.text);
  assert.match(answers[0], /^Approved \(n1\)\. .*nothing is published/);
  assert.equal(answers[1], "Already marked approved.");

  api.press(ME, 1, "reject");
  await syncReview(root, api.channel());
  ({ notes } = await readNotes(path.join(root, "demo")));
  assert.deepEqual(notes.map((note) => note.mark), ["approve", "reject"]);
});

test("a text reply is a change note, pointed at a time or a scene when it starts with one", async () => {
  const root = await workspace("demo", "other"), api = fakeTelegram();
  await syncReview(root, api.channel());
  const message = Object.fromEntries(api.of("sendVideo").map((call, index) => [call.params.caption.split(" ")[0], index + 1]));
  api.say(ME, "0:04 the cut is too early", message.demo);
  api.say(ME, "hook make the headline bigger", message.demo);
  api.say(ME, "/start");
  // Not a reply to anything: about the draft sent last ("other").
  api.say(ME, "Too long overall");
  const report = await syncReview(root, api.channel());
  assert.equal(report.notes.length, 3);
  const demo = (await readNotes(path.join(root, "demo"))).notes;
  assert.deepEqual(demo.map((note) => [note.start, note.scene, note.note, note.mark, note.author]), [[4, null, "the cut is too early", "change", "telegram"], [null, "hook", "make the headline bigger", "change", "telegram"]]);
  const other = (await readNotes(path.join(root, "other"))).notes;
  assert.deepEqual(other.map((note) => note.note), ["Too long overall"]);
  assert.deepEqual(api.of("sendMessage").map((call) => call.params.text), ["Noted as n1 · 0:04.0", "Noted as n2 · scene hook", "Noted as n1 · whole video"]);
});

test("updates from a chat that is not allow-listed are ignored without a word", async () => {
  const root = await workspace("demo"), api = fakeTelegram();
  await syncReview(root, api.channel());
  const before = api.calls.length;
  api.say(STRANGER, "0:01 delete everything", 1);
  api.press(STRANGER, 1, "approve");
  const last = api.say(STRANGER, "hello?");
  const report = await syncReview(root, api.channel());
  assert.deepEqual(report.notes, []);
  assert.deepEqual((await readNotes(path.join(root, "demo"))).notes, []);
  assert.deepEqual([...new Set(api.calls.slice(before).map((call) => call.method))], ["getUpdates"], "nothing is said back");
  // Passed over, not left in the queue.
  await syncReview(root, api.channel());
  assert.equal(api.calls.at(-1).params.offset, last + 1);
  assert.equal(api.updates.length, 0);
  await assert.rejects(syncReview(root, api.channel([])), /no chat is allow-listed/);
});

test("a restart records nothing twice, even when it stopped mid-reply", async () => {
  const root = await workspace("demo"), api = fakeTelegram();
  const state = path.join(root, ".launchclip", "review-channel", "telegram.json");
  await syncReview(root, api.channel());
  const id = api.say(ME, "0:02 brighter", 1);
  await syncReview(root, api.channel());
  // Read up to here: the next request confirms it and it never comes back.
  await syncReview(root, api.channel());
  assert.equal((await readNotes(path.join(root, "demo"))).notes.length, 1);
  assert.equal(JSON.parse(await readFile(state, "utf8")).cursor, id);

  // The process died after the note was written and before the cursor was saved: the update is delivered again.
  const saved = JSON.parse(await readFile(state, "utf8"));
  await writeFile(state, JSON.stringify({ ...saved, cursor: id - 1, applying: id }));
  api.updates.push({ update_id: id, message: { message_id: 9500, chat: { id: Number(ME) }, text: "0:02 brighter", reply_to_message: { message_id: 1 } } });
  const report = await syncReview(root, api.channel());
  assert.deepEqual(report.notes, []);
  assert.equal((await readNotes(path.join(root, "demo"))).notes.length, 1);
  // The same words sent on purpose a second time are a second note.
  api.say(ME, "0:02 brighter", 1);
  await syncReview(root, api.channel());
  assert.equal((await readNotes(path.join(root, "demo"))).notes.length, 2);
});

test("a render over the limit goes as a compressed preview that says so, or as a message when none can be made", async () => {
  const root = await workspace("demo"), api = fakeTelegram();
  const render = path.join(root, "demo", "renders", "draft.mp4");
  await truncate(render, TELEGRAM_LIMITS.videoBytes + 1); // sparse: no disk used
  const asked = [];
  const compress = async (file, options) => {
    asked.push([file, options.maxBytes]);
    const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-preview-test-"));
    await writeFile(path.join(dir, "draft-preview.mp4"), "small");
    return path.join(dir, "draft-preview.mp4");
  };
  const report = await syncReview(root, api.channel(), {}, { compress });
  assert.deepEqual(asked, [[render, 50 * 1024 * 1024]]);
  assert.equal(report.sent[0].preview, true);
  const [upload] = api.of("sendVideo");
  assert.deepEqual(upload.params.video, { name: "draft-preview.mp4", size: 5 });
  assert.match(upload.params.caption, /PREVIEW ONLY: compressed from 50\.0 MB/);

  // No preview possible: a message stands in, and a reply to it is still a note.
  await utimes(render, new Date(), new Date(Date.now() - 60_000));
  const second = await syncReview(root, api.channel(), {}, { compress: async () => null });
  assert.equal(second.sent[0].video, false);
  assert.equal(api.of("sendVideo").length, 1);
  const stand = api.of("sendMessage").at(-1);
  assert.match(stand.params.text, /is 50\.0 MB, over the 50\.0 MB this chat takes/);
  api.say(ME, "0:01 fine", 2);
  await syncReview(root, api.channel());
  assert.equal((await readNotes(path.join(root, "demo"))).notes[0].start, 1);
});

test("compressPreview makes a real file under the size it is given", { skip: (() => { try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return false; } catch { return "ffmpeg is not installed"; } })() }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-compress-test-"));
  const source = path.join(dir, "big.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:v", "libx264", "-crf", "1", "-pix_fmt", "yuv420p", "-c:a", "aac", source]);
  const size = (await stat(source)).size;
  const preview = await compressPreview(source, { maxBytes: Math.floor(size / 3) });
  assert.ok(preview && (await stat(preview)).size <= size / 3, "smaller than the limit");
  // Too little room for any picture: no preview, and nothing left behind.
  assert.equal(await compressPreview(source, { maxBytes: 20_000 }), null);
  assert.equal(await compressPreview(path.join(dir, "missing.mp4"), { maxBytes: 1e6 }), null);
});

test("the token never appears in an error or in what the CLI prints", async () => {
  const root = await workspace("demo"), api = fakeTelegram();
  // The network layer names the URL, which holds the token.
  api.fail = (_method, url) => { throw Object.assign(new TypeError("fetch failed"), { cause: new Error(`connect ECONNREFUSED ${url}`) }); };
  await assert.rejects(syncReview(root, api.channel()), (error) => {
    assert.ok(!JSON.stringify([error.message, error.stack, String(error.cause ?? "")]).includes(TOKEN));
    assert.match(error.message, /Telegram getUpdates did not answer: connect ECONNREFUSED .*\[token\]/);
    return true;
  });
  // The service echoes it in a description.
  api.fail = () => ({ json: async () => ({ ok: false, error_code: 401, description: `Unauthorized: bot${TOKEN}` }) });
  await assert.rejects(syncReview(root, api.channel()), (error) => !error.message.includes(TOKEN) && /check TELEGRAM_BOT_TOKEN/.test(error.message));

  // A send that fails is a problem line, token cut out, and exit 1.
  api.fail = (method, url) => (method === "sendVideo" ? { json: async () => ({ ok: false, error_code: 400, description: `Bad Request: ${url}` }) } : null);
  const real = api.fetch;
  api.fetch = async (url, init) => (await real(url, init)) ?? { json: async () => ({ ok: true, result: [] }) };
  let out = "";
  const exit = process.exitCode;
  await runCli(["notes", "send", root], { stdout: { write: (text) => { out += text; } }, productionAdapters: { notes: { channel: api.channel() } } });
  assert.equal(process.exitCode, 1);
  process.exitCode = exit;
  assert.match(out, /problem: demo: Telegram sendVideo failed: Bad Request: .*\[token\]/);
  assert.ok(!out.includes(TOKEN));
  assert.ok(!(await readFile(path.join(root, ".launchclip", "review-channel", "telegram.json"), "utf8")).includes(TOKEN), "nor in the state file");

  // A token that is malformed is not echoed either.
  assert.throws(() => telegramConfig({ TELEGRAM_BOT_TOKEN: "hunter2-secret" }), (error) => !error.message.includes("hunter2") && /does not look like a bot token/.test(error.message));
  assert.throws(() => telegramConfig({}), /TELEGRAM_BOT_TOKEN is not set/);
  assert.throws(() => telegramConfig({ TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_REVIEW_CHATS: "@sam" }), /numeric chat ids/);
  assert.deepEqual(telegramConfig({ TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_REVIEW_CHATS: "4242, -100123" }).chats, ["4242", "-100123"]);
});

test("flood control is waited out once", async () => {
  const api = fakeTelegram();
  const waits = [];
  let refused = false;
  api.fail = (method) => (method === "sendMessage" && !refused ? (refused = true, { json: async () => ({ ok: false, error_code: 429, description: "Too Many Requests", parameters: { retry_after: 3 } }) }) : null);
  const real = api.fetch;
  const channel = createTelegramChannel({ token: TOKEN, chats: [ME], fetch: async (url, init) => (await real(url, init)) ?? { json: async () => ({ ok: true, result: { message_id: 7 } }) }, sleep: async (ms) => { waits.push(ms); } });
  assert.deepEqual(await channel.sendText(ME, "hello"), { message: 7 });
  assert.deepEqual(waits, [3000]);
});

test("end to end through the CLI: sent once, a reply is a note, notes list shows it, notes done goes back to the chat", async () => {
  const root = await workspace("demo"), api = fakeTelegram();
  const run = async (...argv) => { let out = ""; await runCli(argv, { stdout: { write: (text) => { out += text; } }, productionAdapters: { notes: { channel: api.channel() } } }); return out; };
  const project = path.join(root, "demo");

  assert.match(await run("notes", "chats"), /No chat has written to the bot lately/);
  assert.equal(await run("notes", "send", root), `sent demo renders/draft.mp4 to chat ${ME}\n`);
  assert.equal(await run("notes", "send", root), "Nothing new to send and no replies waiting.\n");

  api.say(ME, "0:12 the logo lands late", 1);
  assert.equal(await run("notes", "send", root), "note n1 on demo: change · 0:12.0\n");
  assert.match(await run("notes", "list", project), /\[n1\] change · 0:12\.0\n {4}the logo lands late/);

  assert.match(await run("notes", "done", "n1", project, "--reply", "Logo now lands on the beat at 0:11.6"), /n1 done/);
  assert.match(await run("notes", "list", project), /No open review notes/);
  assert.equal(await run("notes", "send", root), "answered n1 on demo in the chat\n");
  const back = api.of("sendMessage").at(-1).params;
  assert.equal(back.text, "n1 done: Logo now lands on the beat at 0:11.6");
  assert.equal(back.chat_id, ME);
  // Posted once.
  assert.equal(await run("notes", "send", root), "Nothing new to send and no replies waiting.\n");
  // One project of a folder that is already reviewed: the folder's record is used, and only that project is sent.
  await mkdir(path.join(root, "second", "renders"), { recursive: true });
  await writeFile(path.join(root, "second", "renders", "draft.mp4"), "two");
  await writeFile(path.join(project, "renders", "final.mp4"), "a newer render");
  await utimes(path.join(project, "renders", "final.mp4"), new Date(), new Date(Date.now() + 2000));
  assert.equal(await run("notes", "send", path.join(root, "second")), `sent second renders/draft.mp4 to chat ${ME}\n`);
  assert.ok(!existsSync(path.join(root, "second", ".launchclip")), "no second record of what was read");
  assert.equal(await run("notes", "send", root), `sent demo renders/final.mp4 to chat ${ME}\n`);
  // --json is the report.
  assert.deepEqual(JSON.parse(await run("notes", "send", root, "--json")), { sent: [], notes: [], answered: [], problems: [] });
});

test("the watcher leaves old renders alone, sends each new one once and survives a failing network", async () => {
  const root = await workspace("old"), api = fakeTelegram();
  const stop = new AbortController();
  const logs = [];
  let passes = 0;
  const real = api.fetch;
  // Each held request ends at once here; the script below plays out pass by pass.
  api.fetch = async (url, init) => {
    const method = String(url).split("/").pop();
    if (method === "getUpdates" && JSON.parse(init.body).timeout > 0) {
      passes += 1;
      if (passes === 1) { await mkdir(path.join(root, "fresh", "renders"), { recursive: true }); await writeFile(path.join(root, "fresh", "renders", "draft.mp4"), "new"); }
      if (passes === 2) api.say(ME, "0:03 nice", 1);
      if (passes === 3) throw new TypeError("fetch failed");
      if (passes === 6) stop.abort();
    }
    return real(url, init);
  };
  await watchReview(root, api.channel(), { signal: stop.signal, log: (text) => logs.push(text), settleMs: 0 }, { sleep: async () => {} });
  assert.deepEqual(api.of("sendVideo").map((call) => call.params.caption.split(" ")[0]), ["fresh"], "the render that was already there is not sent");
  assert.deepEqual((await readNotes(path.join(root, "fresh"))).notes.map((note) => [note.start, note.note]), [[3, "nice"]]);
  assert.deepEqual(logs, [`sent fresh renders/draft.mp4 to chat ${ME}\n`, "note n1 on fresh: change · 0:03.0\n", "problem: Telegram getUpdates did not answer: fetch failed\n"]);

  // Two processes on one folder: the second is refused.
  const lock = await holdLock(path.join(root, ".launchclip", "review-channel", "telegram.lock"));
  await writeFile(path.join(root, ".launchclip", "review-channel", "telegram.lock"), JSON.stringify({ pid: process.ppid, started: new Date().toISOString() }));
  await assert.rejects(syncReview(root, api.channel()), (error) => error.code === "LOCKED");
  await lock.release();
  // A lock left by a process that is gone is taken over.
  await writeFile(path.join(root, ".launchclip", "review-channel", "telegram.lock"), JSON.stringify({ pid: 2 ** 22 + 12345, started: new Date().toISOString() }));
  await syncReview(root, api.channel());
});
