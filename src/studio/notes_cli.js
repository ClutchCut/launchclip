// launchclip notes list | done | add: the review notes of a project, for the
// agent that acts on them and for anything that collects feedback elsewhere.
import path from "node:path";
import { NOTES_FILE, addNote, findNoteProjects, formatNotes, readNotes, replyNote } from "./notes.js";

/**
 * args: [action, ...]; → {text, json}.
 *   list [project]              open notes (--all: answered ones too); with no project, every project under this folder
 *   done <id> [project] --reply what changed
 *   add [project] --note "..." [--mark change|approve|reject] [--scene id] [--start s] [--end s] [--author name]
 */
export async function runNotesCommand(args = [], flags = {}) {
  const [action = "list", ...rest] = args;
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
  throw new Error(`Unknown notes action: ${action}; use list, done or add`);
}
