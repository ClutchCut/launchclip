// launchclip notes list | done | add: the review notes of a project, for the
// agent that acts on them and for anything that collects feedback elsewhere.
// notes send | watch | chats: review from a chat (remote.js).
import path from "node:path";
import { NOTES_FILE, addNote, findNoteProjects, formatNotes, readNotes, replyNote } from "./notes.js";

/**
 * args: [action, ...]; → {text, json}.
 *   list [project]              open notes (--all: answered ones too); with no project, every project under this folder
 *   done <id> [project] --reply what changed
 *   add [project] --note "..." [--mark change|approve|reject] [--scene id] [--start s] [--end s] [--author name]
 *   send [folder] [--wait seconds]   send each project's newest render to the review chat once, record the replies
 *   watch [folder]                   the same, until stopped
 *   chats                            the chats that have written to the bot, to allow-list one
 *   flags [folder]                   what was flagged in the gallery as sounding wrong (or right)
 * io: {stdout, signal, channel (tests)}.
 */
export async function runNotesCommand(args = [], flags = {}, io = {}) {
  const [action = "list", ...rest] = args;
  if (action === "send" || action === "watch" || action === "chats") {
    const via = flags.via ?? "telegram";
    if (via !== "telegram") throw new Error(`--via ${via}: telegram is the one review channel`);
    const folder = path.resolve(rest[0] ?? ".");
    // The token may live in the folder's own git-ignored .env; variables already set win.
    if (!io.channel) (await import("../env.js")).loadDotEnv(folder);
    const { createTelegramChannel, telegramConfig } = await import("./telegram.js");
    const channel = io.channel ?? createTelegramChannel(telegramConfig());
    if (action === "chats") {
      const chats = await channel.listChats();
      return { text: chats.length ? `${chats.map((chat) => `${chat.id}  ${chat.name}`).join("\n")}\n\nAllow one: TELEGRAM_REVIEW_CHATS=${chats[0].id} in your environment or .env\n` : "No chat has written to the bot lately. Open the bot in Telegram, send it any message, and run this again.\n", json: chats };
    }
    const { formatSync, reviewHome, syncReview, watchReview } = await import("./remote.js");
    if (action === "watch") {
      io.stdout?.write(`watching ${folder}: each new render goes to ${channel.chats.length} chat(s) on ${channel.name}; renders already here are not sent. Ctrl+C stops it\n`);
      await watchReview(folder, channel, { signal: io.signal, log: (text) => io.stdout?.write(text) });
      return { text: "", json: null };
    }
    const wait = flags.wait === undefined ? 0 : Number(flags.wait);
    if (!Number.isFinite(wait) || wait < 0) throw new Error("--wait takes a number of seconds");
    // Send first, then listen: one held request is at most 50 s, so a long wait is several passes.
    // A project inside a folder that is already reviewed uses that folder's record.
    const { workspace, only } = reviewHome(folder, channel.name);
    let report = await syncReview(workspace, channel, { only });
    for (let left = wait; left > 0; left -= 50) {
      const more = await syncReview(workspace, channel, { only, wait: Math.min(left, 50) });
      report = Object.fromEntries(Object.keys(report).map((key) => [key, [...report[key], ...more[key]]]));
    }
    return { text: formatSync(report) || "Nothing new to send and no replies waiting.\n", json: report };
  }
  if (action === "list") {
    const projects = rest[0] ? [path.resolve(rest[0])] : await findNoteProjects(process.cwd());
    const out = [], json = [];
    for (const project of projects) {
      const shown = path.relative(process.cwd(), project) || ".";
      const notes = (await readNotes(project)).notes.filter((note) => flags.all || note.status === "open");
      json.push({ project: shown, notes });
      if (notes.length) out.push(`${shown} (${notes.length} ${flags.all ? "notes" : "open"})\n${formatNotes(notes, shown)}`);
    }
    const hint = out.length && !flags.all ? `\n\nWhen one is dealt with: launchclip notes done <id> ${json.length === 1 ? json[0].project : "<project>"} --reply "what changed"` : "";
    return { text: `${out.join("\n\n") || (flags.all ? "No review notes." : "No open review notes.")}${hint}\n`, json: rest[0] ? json[0] : json };
  }
  if (action === "done") {
    if (!rest[0]) throw new Error('Missing note id, e.g. launchclip notes done n2 <project> --reply "Moved the headline up"');
    const note = await replyNote(rest[1] ?? ".", rest[0], flags.reply);
    return { text: `${note.id} done: ${note.reply}\n`, json: note };
  }
  if (action === "add") {
    const note = await addNote(rest[0] ?? ".", { note: flags.note, mark: flags.mark, scene: flags.scene, start: flags.start, end: flags.end, author: flags.author ?? "cli" });
    return { text: `${note.id} added to ${path.join(rest[0] ?? ".", NOTES_FILE)}\n`, json: note };
  }
  if (action === "flags") {
    const { formatFlags, readFlags } = await import("./flags.js");
    const { flags: all } = await readFlags(rest[0] ?? ".");
    return { text: formatFlags(all), json: all };
  }
  throw new Error(`Unknown notes action: ${action}; use list, done, add or flags`);
}
