#!/usr/bin/env node
// Claude Code hook (SessionStart and UserPromptSubmit, hooks/hooks.json):
// prints the review notes this session has not been shown yet, so a note left
// on the studio's review page reaches the agent without being retyped. Prints
// nothing when there is nothing new. An agent without hooks runs
// `launchclip notes list` instead.
import path from "node:path";
import { findNoteProjects, formatNotes, unseenNotes } from "../src/studio/notes.js";

/** input: the hook's JSON ({session_id, cwd, source}). → the text to print ("" for nothing). */
export async function newNotesText(input = {}) {
  const cwd = input.cwd ?? process.cwd();
  // After a clear or a compaction the session no longer holds what it was shown.
  const fresh = input.source === "clear" || input.source === "compact";
  const blocks = [];
  for (const project of await findNoteProjects(cwd)) {
    const notes = await unseenNotes(project, input.session_id ?? "session", { fresh }).catch(() => []);
    const shown = path.relative(cwd, project) || ".";
    if (notes.length) blocks.push(`${shown}\n${formatNotes(notes, shown)}`);
  }
  if (!blocks.length) return "";
  return `New review notes from the LaunchClip review page:\n\n${blocks.join("\n\n")}\n\nAct on each one, then answer it: launchclip notes done <id> <project> --reply "what changed". An APPROVED note needs no change; reply to acknowledge it.\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  let input = {};
  try { input = JSON.parse(raw || "{}"); } catch { /* run by hand */ }
  // A hook never fails the prompt it runs on.
  process.stdout.write(await newNotesText(input).catch(() => ""));
}
