// Review from a chat: send a project's newest render to a chat, and turn what
// comes back (an approve or reject button, a text reply) into review notes.
// Notes are written with addNote (notes.js), so the hook, the CLI and the
// review page see them exactly as they see notes from the page.
//
// This file knows nothing about any chat service. A channel is an object:
//
//   name                 the note author, and the name of the state file
//   limits.videoBytes    the largest video it takes
//   chats                the chat ids the user allow-listed
//   sendDraft(chat, {file, caption}) → {message}     a video with approve and reject buttons
//   sendText(chat, text, {replyTo}) → {message}
//   poll({cursor, wait}) → {events}                   oldest first, each
//       {cursor, kind: "verdict" | "text" | "other", chat, replyTo, mark, text, message, ack(text)}
//
// telegram.js is the one channel today.
//
// What was sent and how far the replies were read is kept in
// <workspace>/.launchclip/review-channel/<name>.json, saved after every send
// and every reply, so a restart sends nothing twice and records nothing twice.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { writeFileAtomic } from "../atomic_write.js";
import { holdLock } from "../run_lock.js";
import { addNote, noteWhere, readNotes } from "./notes.js";
import { findProjects, renders } from "./server.js";

export const CHANNEL_STATE_SCHEMA = "launchclip.review-channel.v1";
const stateDir = (workspace) => path.join(workspace, ".launchclip", "review-channel");
const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const run = promisify(execFile);

const TIME = String.raw`(?:(\d{1,2}):)?(\d{1,3}):(\d{2}(?:\.\d+)?)`;
const LEADING_TIME = new RegExp(String.raw`^\s*${TIME}(?:\s*[-–]\s*${TIME})?[\s,:.–-]*`);
const toSeconds = (hours, minutes, seconds) => Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds);

/**
 * A reply as note fields. "0:12 too fast" → {start: 12, note: "too fast"};
 * "0:12-0:15 ..." is a range; "s3 hold longer" or "scene s3: ..." names a
 * scene when s3 is one of sceneIds; anything else is a note on the whole video.
 */
export function parseReply(text, sceneIds = []) {
  const whole = String(text).trim();
  const time = LEADING_TIME.exec(whole);
  if (time) {
    const start = toSeconds(time[1], time[2], time[3]);
    const end = time[5] === undefined ? null : toSeconds(time[4], time[5], time[6]);
    return { note: whole.slice(time[0].length).trim() || whole, start, end: end !== null && end > start ? end : null, scene: null };
  }
  const named = /^(?:scene\s+)?([^\s:,]+)[:,]?\s+(\S[\s\S]*)$/i.exec(whole);
  const scene = named && sceneIds.find((id) => String(id).toLowerCase() === named[1].toLowerCase());
  return scene ? { note: named[2].trim(), start: null, end: null, scene: String(scene) } : { note: whole, start: null, end: null, scene: null };
}

/**
 * A copy of file small enough to send, or null when one cannot be made
 * (no ffmpeg, or the video is too long for the size). The caller removes
 * the folder it is in.
 */
export async function compressPreview(file, { maxBytes }) {
  let dir = null;
  try {
    const duration = Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file])).stdout.trim());
    // 10% under the limit for the container; 64 kb/s of it is sound.
    const video = Math.min(2500, Math.floor((maxBytes * 8 * 0.9) / duration / 1000) - 64);
    if (!(duration > 0) || video < 120) return null;
    dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-preview-"));
    const out = path.join(dir, `${path.basename(file, path.extname(file))}-preview.mp4`);
    // Rate control overshoots on a short video: a second, tighter try before giving up.
    for (const rate of [video, Math.floor(video * 0.6)]) {
      if (rate < 120) break;
      await run("ffmpeg", ["-y", "-v", "error", "-i", file, "-vf", "scale=w='if(gt(iw,ih),min(1280,iw),-2)':h='if(gt(iw,ih),-2,min(1280,ih))'",
        "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-b:v", `${rate}k`, "-maxrate", `${rate}k`, "-bufsize", `${rate * 2}k`,
        "-c:a", "aac", "-b:a", "64k", "-ac", "2", "-movflags", "+faststart", out], { maxBuffer: 1 << 24 });
      if ((await stat(out)).size <= maxBytes) return out;
    }
  } catch { /* no preview */ }
  if (dir) await rm(dir, { recursive: true, force: true });
  return null;
}

async function sceneIds(dir) {
  try { return (JSON.parse(await readFile(path.join(dir, "storyboard.json"), "utf8")).scenes ?? []).map((scene) => scene.id).filter(Boolean); } catch { return []; }
}

/**
 * One pass over a workspace: read the replies that are waiting, send every
 * project's newest render that has not been sent, and post the agent's
 * answers to notes that came from the chat.
 *
 * options: wait (seconds to hold for a reply when none is waiting), settleMs (leave
 * a render that changed more recently than this for the next pass),
 * baseline (on a workspace never seen before, record the renders already
 * there as sent instead of sending them), only (send for this project key
 * and the ones under it, nothing else).
 * → {sent, notes, answered, problems}
 */
export async function syncReview(workspacePath, channel, { wait = 0, settleMs = 0, baseline = false, only = null } = {}, adapters = {}) {
  const workspace = path.resolve(String(workspacePath));
  if (!channel.chats.length) throw new Error(`no chat is allow-listed for ${channel.name}; launchclip notes chats lists the chats that have written to the bot`);
  const compress = adapters.compress ?? compressPreview;
  const now = adapters.now ?? (() => Date.now());
  const file = path.join(stateDir(workspace), `${channel.name}.json`);
  const lock = await holdLock(path.join(stateDir(workspace), `${channel.name}.lock`));
  if (lock.heldBy) throw Object.assign(new Error(`another launchclip process (pid ${lock.heldBy.pid}) is already reviewing ${workspace} over ${channel.name}`), { code: "LOCKED" });
  const report = { sent: [], notes: [], answered: [], problems: [] };
  try {
    const fresh = !existsSync(file);
    const state = { schema: CHANNEL_STATE_SCHEMA, cursor: null, applying: null, sent: {}, messages: {}, last: {}, notes: {}, posted: [], ...(fresh ? {} : JSON.parse(await readFile(file, "utf8"))) };
    if (state.schema !== CHANNEL_STATE_SCHEMA) throw new Error(`${file} is not a ${CHANNEL_STATE_SCHEMA} file`);
    const save = () => {
      for (const key of Object.keys(state.messages).slice(0, -500)) delete state.messages[key];
      state.posted = state.posted.slice(-1000);
      return writeFileAtomic(file, `${JSON.stringify(state, null, 2)}\n`);
    };
    const projectDir = (key) => (key === "." ? workspace : path.join(workspace, ...key.split("/")));
    const quiet = (promise) => Promise.resolve(promise).catch((error) => { report.problems.push(error.message); });

    async function record(event, replay) {
      const draft = state.messages[`${event.chat}:${event.replyTo}`] ?? (event.kind === "text" && !event.replyTo ? state.messages[state.last[event.chat]] : null);
      if (event.kind === "text" && event.text.trim().startsWith("/")) return; // /start and other bot commands
      if (!draft) {
        // A chat that was never sent a draft has nothing to answer: stay silent.
        if (state.last[event.chat]) await quiet(event.ack("That is not a draft sent from this folder, so nothing was recorded. Reply to a draft's video, or write without replying to note the newest one."));
        return;
      }
      const dir = projectDir(draft.project);
      if (!existsSync(dir)) { await quiet(event.ack(`The project ${draft.project} is no longer on the machine; nothing was recorded.`)); return; }
      const fields = event.kind === "verdict" ? { note: "", start: null, end: null, scene: null, mark: event.mark } : { ...parseReply(event.text, await sceneIds(dir)), mark: "change" };
      const same = (note) => note.author === channel.name && note.render === draft.render && note.mark === fields.mark && note.note === fields.note && note.start === fields.start && note.scene === fields.scene;
      const existing = (await readNotes(dir)).notes;
      // A second press of the same button, or the reply that was being recorded when the process stopped.
      if (existing.some((note) => same(note) && (replay || (event.kind === "verdict" && note.status === "open")))) {
        if (event.kind === "verdict") await quiet(event.ack(`Already marked ${fields.mark === "approve" ? "approved" : "rejected"}.`));
        return;
      }
      let note;
      try { note = await addNote(dir, { ...fields, render: draft.render, author: channel.name }, { now: new Date(now()) }); } catch (error) {
        await quiet(event.ack(`Not recorded: ${error.message}.`));
        return;
      }
      state.notes[`${draft.project}#${note.id}`] = { chat: event.chat, message: event.message ?? event.replyTo };
      report.notes.push({ project: draft.project, id: note.id, mark: note.mark, where: noteWhere(note) });
      await quiet(event.ack(event.kind === "verdict"
        ? `${note.mark === "approve" ? "Approved" : "Rejected"} (${note.id}). This only marks the draft; nothing is published.`
        : `Noted as ${note.id} · ${noteWhere(note)}`));
    }

    async function collect(seconds) {
      const { events } = await channel.poll({ cursor: state.cursor, wait: seconds });
      for (const event of events) {
        // Anything from a chat that is not allow-listed is passed over without a word.
        if (event.kind !== "other" && channel.chats.includes(event.chat)) {
          const replay = state.applying === event.cursor;
          state.applying = event.cursor;
          await save();
          await record(event, replay);
        }
        state.cursor = event.cursor;
        state.applying = null;
        await save();
      }
    }

    async function sendNew() {
      for (const { key, dir } of await findProjects(workspace)) {
        const latest = (await renders(dir))[0];
        if (!latest || (settleMs && now() - Date.parse(latest.modified) < settleMs) || (only && key !== only && !key.startsWith(`${only}/`))) continue;
        const was = state.sent[key];
        const current = was && was.render === latest.path && was.modified === latest.modified && was.bytes === latest.bytes;
        if (fresh && baseline) { state.sent[key] = { render: latest.path, modified: latest.modified, bytes: latest.bytes, chats: [...channel.chats] }; continue; }
        const done = current ? was.chats ?? [] : [];
        const owed = channel.chats.filter((chat) => !done.includes(chat));
        if (!owed.length) continue;
        const name = key === "." ? path.basename(workspace) : key;
        const source = path.join(dir, ...latest.path.split("/"));
        const over = latest.bytes > channel.limits.videoBytes;
        const preview = over ? await compress(source, { maxBytes: channel.limits.videoBytes }) : null;
        const how = "Reply with a note; start it with a time (0:12) or a scene name to point at a moment. The buttons approve or reject the draft.";
        try {
          for (const chat of owed) {
            // Over the limit with no preview: a message stands in for the video, and replies to it are notes all the same.
            const sent = over && !preview
              ? await channel.sendText(chat, `${name} · ${latest.name} is ${megabytes(latest.bytes)}, over the ${megabytes(channel.limits.videoBytes)} this chat takes, and no smaller preview could be made (it needs ffmpeg, and a video short enough to fit). Watch it on the machine with launchclip studio. You can still reply here with notes.`)
              : await channel.sendDraft(chat, { file: preview ?? source, caption: `${name} · ${latest.name}${preview ? `\nPREVIEW ONLY: compressed from ${megabytes(latest.bytes)} to fit this chat. The full-quality render is on the machine.` : ""}\n${how}` });
            const id = `${chat}:${sent.message}`;
            state.messages[id] = { project: key, render: latest.path };
            state.last[chat] = id;
            done.push(chat);
            state.sent[key] = { render: latest.path, modified: latest.modified, bytes: latest.bytes, chats: [...done] };
            // shortcut: a stop between the upload and this save sends that one draft again on the next start; the chat service has no way to ask "did my last upload land".
            await save();
            report.sent.push({ project: key, render: latest.path, chat, preview: Boolean(preview), video: !over || Boolean(preview) });
          }
        } catch (error) {
          report.problems.push(`${name}: ${error.message}`);
        } finally {
          if (preview) await rm(path.dirname(preview), { recursive: true, force: true });
        }
      }
      if (fresh && baseline) await save();
    }

    // The agent's answer to a note that came from the chat goes back under the message that asked, once.
    async function postAnswers() {
      const cache = new Map();
      for (const [id, origin] of Object.entries(state.notes)) {
        const [project, noteId] = [id.slice(0, id.lastIndexOf("#")), id.slice(id.lastIndexOf("#") + 1)];
        if (!cache.has(project)) cache.set(project, await readNotes(projectDir(project)).then((data) => data.notes, () => null));
        const notes = cache.get(project);
        if (!notes) continue;
        const note = notes.find((entry) => entry.id === noteId);
        if (!note) { delete state.notes[id]; continue; }
        const key = `${id}@${note.updated}`;
        if (note.status !== "done" || !note.reply || state.posted.includes(key)) continue;
        try {
          await channel.sendText(origin.chat, `${note.id} done: ${note.reply}`, { replyTo: origin.message });
          state.posted.push(key);
          await save();
          report.answered.push({ project, id: note.id });
        } catch (error) { report.problems.push(error.message); }
      }
    }

    await collect(wait);
    await sendNew();
    await postAnswers();
    await save();
    return report;
  } finally {
    await lock.release();
  }
}

/**
 * Where a folder's review state lives: the nearest folder at or above it
 * (six levels up at most) that has already been reviewed over this channel,
 * else the folder itself. One bot has one queue of replies, so a project
 * inside a watched folder must share that folder's record of what was read.
 * → {workspace, only} (only: the folder's key inside the workspace, or null)
 */
export function reviewHome(folderPath, name) {
  const folder = path.resolve(String(folderPath));
  for (let dir = folder, level = 0; level <= 6 && path.dirname(dir) !== dir; dir = path.dirname(dir), level += 1) {
    if (existsSync(path.join(stateDir(dir), `${name}.json`))) return { workspace: dir, only: path.relative(dir, folder).split(path.sep).join("/") || null };
  }
  return { workspace: folder, only: null };
}

/** A pass report as lines; "" when nothing happened. */
export function formatSync(report) {
  return [
    ...report.sent.map((entry) => `sent ${entry.project} ${entry.render} to chat ${entry.chat}${entry.preview ? " (compressed preview)" : entry.video ? "" : " (too large: a message instead of the video)"}`),
    ...report.notes.map((entry) => `note ${entry.id} on ${entry.project}: ${entry.mark} · ${entry.where}`),
    ...report.answered.map((entry) => `answered ${entry.id} on ${entry.project} in the chat`),
    ...report.problems.map((entry) => `problem: ${entry}`)
  ].map((line) => `${line}\n`).join("");
}

/**
 * Keep reviewing a workspace until signal aborts: each new finished render
 * is sent once and replies are recorded as they come. A failure (the network
 * is down, the service refuses) is logged once and retried with a growing
 * pause; it never ends the watch.
 */
export async function watchReview(workspace, channel, { signal, log = () => {}, wait = 25, settleMs = 5000 } = {}, adapters = {}) {
  const sleep = adapters.sleep ?? ((ms) => new Promise((resolve) => { const timer = setTimeout(resolve, ms); signal?.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true }); }));
  let pause = 0, last = "", started = false;
  while (!signal?.aborted) {
    try {
      // The first pass does not hold for replies: what is new goes out straight away.
      const report = await syncReview(workspace, channel, { wait: started ? wait : 0, settleMs, baseline: true }, adapters);
      const text = formatSync(report);
      // A problem that repeats every pass is said once.
      if (text && text !== last) log(text);
      last = report.problems.length ? text : "";
      pause = 0;
      started = true;
    } catch (error) {
      // Held at the start: another watch owns this folder. Later: a scheduled run took it between two passes, and gives it back.
      if (error.code === "LOCKED" && !started) throw error;
      if (error.message !== last) log(`problem: ${error.message}\n`);
      last = error.message;
      pause = Math.min(60_000, pause ? pause * 2 : 5000);
      await sleep(pause);
    }
  }
}
