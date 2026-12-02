// Review notes: what a person asked for on a draft, and what the agent said
// back. One JSON file per project (REVIEW-NOTES.json), documented in
// docs/REVIEW_NOTES.md. It is a contract: the studio's review page and
// `launchclip notes` are the only writers, and anything else that collects
// feedback (a chat adapter, a hosted review page) goes through one of them.
//
// Node built-ins only: the Claude Code hook (hooks/review-notes.mjs) loads
// this file on every prompt, so it must start fast.
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { writeFileAtomic } from "../atomic_write.js";
import { markStage } from "../timings.js";

export const NOTES_SCHEMA = "launchclip.notes.v1";
export const NOTES_FILE = "REVIEW-NOTES.json";
export const SHOTS_DIR = "review-shots";
export const NOTE_MARKS = Object.freeze(["change", "approve", "reject"]);
export const NOTE_STATUSES = Object.freeze(["open", "done"]);
export const NOTE_LIMITS = Object.freeze({ note: 4000, reply: 4000, scene: 80, shots: 8, shotBytes: 8 * 1024 * 1024 });
// Which notes each agent session has been shown; beside the project's other state, never in the notes file.
const SEEN_DIR = path.join(".launchclip", "notes-seen");

const notesFile = (project) => path.join(path.resolve(project), NOTES_FILE);
const seconds = (value, name) => {
  if (value === undefined || value === null || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(`${name} must be seconds from the start of the video, 0 or more`);
  return Math.round(number * 1000) / 1000;
};
const text = (value, name, max) => {
  const out = String(value ?? "").trim();
  if (out.length > max) throw new Error(`${name} is longer than ${max} characters`);
  return out;
};

/** The project's notes: {schema, notes}. A project with no file has none. */
export async function readNotes(project) {
  let raw;
  try { raw = await readFile(notesFile(project), "utf8"); } catch (error) {
    if (error.code === "ENOENT") return { schema: NOTES_SCHEMA, notes: [] };
    throw error;
  }
  const data = JSON.parse(raw);
  if (data?.schema !== NOTES_SCHEMA || !Array.isArray(data.notes)) throw new Error(`${notesFile(project)} is not a ${NOTES_SCHEMA} file`);
  return data;
}

// shortcut: read, change, rename into place. Two writers in the same few
// milliseconds can lose one change; add a lock file if a surface ever writes in bulk.
async function change(project, fn) {
  const data = await readNotes(project);
  const result = fn(data.notes);
  await writeFileAtomic(notesFile(project), `${JSON.stringify({ schema: NOTES_SCHEMA, notes: data.notes }, null, 2)}\n`);
  return result;
}

const find = (notes, id) => {
  const note = notes.find((entry) => entry.id === id);
  if (!note) throw new Error(`no note ${id}; launchclip notes list shows the ids`);
  return note;
};

/**
 * Add a note. fields: note, mark (change | approve | reject), scene, start,
 * end, shots (paths under review-shots/), render, author. → the note.
 */
export async function addNote(project, fields = {}, { now = new Date() } = {}) {
  const mark = fields.mark ?? "change";
  if (!NOTE_MARKS.includes(mark)) throw new Error(`mark must be ${NOTE_MARKS.join(", ")}`);
  const note = text(fields.note, "note", NOTE_LIMITS.note);
  if (!note && mark === "change") throw new Error("a note needs some text");
  const start = seconds(fields.start, "start"), end = seconds(fields.end, "end");
  if (start !== null && end !== null && end < start) throw new Error("end is before start");
  const shots = (Array.isArray(fields.shots) ? fields.shots : []).map(String);
  if (shots.length > NOTE_LIMITS.shots) throw new Error(`a note takes at most ${NOTE_LIMITS.shots} screenshots`);
  for (const shot of shots) {
    if (!/^review-shots\/[A-Za-z0-9][A-Za-z0-9._-]*\.(png|jpe?g)$/.test(shot) || !existsSync(path.join(path.resolve(project), shot))) throw new Error(`screenshot ${shot} is not a file under ${SHOTS_DIR}/`);
  }
  const stamp = now.toISOString();
  // An approval of the whole video is the "approve" stage of its timings (src/timings.js).
  if (mark === "approve" && !fields.scene && start === null) await markStage(path.resolve(project), "approve", { now }).catch(() => {});
  return change(project, (notes) => {
    const next = Math.max(0, ...notes.map((entry) => Number(/^n(\d+)$/.exec(entry.id)?.[1] ?? 0))) + 1;
    const entry = {
      id: `n${next}`,
      scene: text(fields.scene, "scene", NOTE_LIMITS.scene) || null,
      start, end, note, mark,
      status: "open",
      reply: null,
      shots,
      render: fields.render ? String(fields.render).slice(0, 300) : null,
      author: text(fields.author, "author", 40) || "page",
      created: stamp,
      updated: stamp
    };
    notes.push(entry);
    return entry;
  });
}

/** Mark a note done with the agent's reply. → the note. */
export async function replyNote(project, id, reply, { now = new Date() } = {}) {
  const said = text(reply, "reply", NOTE_LIMITS.reply);
  if (!said) throw new Error('a reply says what changed, e.g. --reply "Moved the headline up"');
  return change(project, (notes) => Object.assign(find(notes, id), { status: "done", reply: said, updated: now.toISOString() }));
}

/** Reopen a note (the reply is kept, so the thread reads in order). → the note. */
export async function reopenNote(project, id, { now = new Date() } = {}) {
  return change(project, (notes) => Object.assign(find(notes, id), { status: "open", updated: now.toISOString() }));
}

/** Remove a note. → the removed note. */
export async function removeNote(project, id) {
  return change(project, (notes) => notes.splice(notes.indexOf(find(notes, id)), 1)[0]);
}

/** Save a screenshot (PNG or JPEG bytes) under review-shots/. → its path relative to the project. */
export async function saveShot(project, bytes, { now = new Date() } = {}) {
  const png = bytes.length > 8 && bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const jpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!png && !jpeg) throw new Error("a screenshot is a PNG or JPEG image");
  if (bytes.length > NOTE_LIMITS.shotBytes) throw new Error("the screenshot is larger than 8 MB");
  const dir = path.join(path.resolve(project), SHOTS_DIR);
  await mkdir(dir, { recursive: true });
  const base = now.toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  let name = `${base}.${png ? "png" : "jpg"}`;
  for (let n = 2; existsSync(path.join(dir, name)); n += 1) name = `${base}-${n}.${png ? "png" : "jpg"}`;
  await writeFileAtomic(path.join(dir, name), bytes);
  return `${SHOTS_DIR}/${name}`;
}

/**
 * The open notes a session has not been shown yet, marked as shown. A note
 * changed since (reopened) counts as new. fresh: forget what was shown first
 * (a session whose context was cleared or compacted).
 */
export async function unseenNotes(project, session, { fresh = false } = {}) {
  const { notes } = await readNotes(project);
  const open = notes.filter((note) => note.status === "open");
  const file = path.join(path.resolve(project), SEEN_DIR, `${String(session).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80) || "session"}.json`);
  let seen = [];
  if (!fresh) { try { seen = JSON.parse(await readFile(file, "utf8")); } catch { seen = []; } }
  const key = (note) => `${note.id}@${note.updated ?? note.created}`;
  const unseen = open.filter((note) => !seen.includes(key(note)));
  if (unseen.length || fresh) await writeFileAtomic(file, `${JSON.stringify(open.map(key))}\n`);
  return unseen;
}

/** Folders at or under dir (three levels down) that hold a notes file. Skips dot folders and node_modules. */
export async function findNoteProjects(dir, depth = 3) {
  const found = [];
  let budget = 2000; // folders looked at, so a huge tree never slows a prompt
  const walk = async (folder, left) => {
    if (existsSync(path.join(folder, NOTES_FILE))) found.push(folder);
    if (!left) return;
    for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
      if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules" || (budget -= 1) < 0) continue;
      await walk(path.join(folder, entry.name), left - 1);
    }
  };
  await walk(path.resolve(dir), depth);
  return found;
}

const clock = (value) => `${Math.floor(value / 60)}:${(value % 60).toFixed(1).padStart(4, "0")}`;

/** Where a note points: "scene hook, 0:02.0–0:04.5", "0:07.2", or "whole video". */
export function noteWhere(note) {
  const range = note.start === null || note.start === undefined ? "" : note.end !== null && note.end !== undefined && note.end > note.start ? `${clock(note.start)}–${clock(note.end)}` : clock(note.start);
  return [note.scene ? `scene ${note.scene}` : "", range].filter(Boolean).join(", ") || "whole video";
}

/** Notes as the lines an agent reads. project: the folder, as the agent should type it. */
export function formatNotes(notes, project) {
  const lines = [];
  for (const note of notes) {
    const mark = note.mark === "approve" ? "APPROVED" : note.mark === "reject" ? "REJECTED" : "change";
    lines.push(`[${note.id}] ${mark} · ${noteWhere(note)}${note.status === "done" ? " · done" : ""}${note.note ? `\n    ${note.note.replace(/\n/g, "\n    ")}` : ""}`);
    for (const shot of note.shots ?? []) lines.push(`    screenshot: ${path.join(project, shot)}`);
    if (note.reply) lines.push(`    reply: ${note.reply.replace(/\n/g, "\n    ")}`);
  }
  return lines.join("\n");
}
