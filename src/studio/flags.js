// "Sounds right" and "sounds wrong": what a person said about a piece of the
// library after trying it in the gallery. One file in the workspace
// (GALLERY-FLAGS.json), one entry per piece, written by the studio server and
// read by `launchclip notes flags`. Built-ins only.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { writeFileAtomic } from "../atomic_write.js";

export const FLAGS_SCHEMA = "launchclip.gallery-flags.v1";
export const FLAGS_FILE = "GALLERY-FLAGS.json";
export const FLAG_VERDICTS = Object.freeze(["right", "wrong"]);
const PIECE = /^[a-z][a-z0-9-]{0,30}\/[a-z0-9][a-z0-9-]{0,60}$/;

const file = (workspace) => path.join(path.resolve(workspace), FLAGS_FILE);

/** → {schema, flags: [{piece, verdict, note, measured, updated}]}; none when the file is not there. */
export async function readFlags(workspace) {
  let raw;
  try { raw = await readFile(file(workspace), "utf8"); } catch (error) { if (error.code === "ENOENT") return { schema: FLAGS_SCHEMA, flags: [] }; throw error; }
  const data = JSON.parse(raw);
  if (data?.schema !== FLAGS_SCHEMA || !Array.isArray(data.flags)) throw new Error(`${file(workspace)} is not a ${FLAGS_SCHEMA} file`);
  return data;
}

/**
 * Flag a piece. piece: "<kind>/<id>" ("sfx/snap"); verdict: right | wrong |
 * null (take the flag off); note: a few words; measured: what the gallery
 * measured it as, kept beside the verdict so the reader has both.
 * → the flag, or null when it was taken off.
 */
export async function setFlag(workspace, { piece, verdict, note = "", measured = "" } = {}, { now = new Date() } = {}) {
  if (!PIECE.test(String(piece ?? ""))) throw new Error('a flag names a piece as "<kind>/<id>", for example sfx/snap');
  if (verdict !== null && !FLAG_VERDICTS.includes(verdict)) throw new Error(`verdict must be ${FLAG_VERDICTS.join(", ")} or null`);
  const said = String(note ?? "").trim();
  if (said.length > 300) throw new Error("a flag's note is at most 300 characters");
  const data = await readFlags(workspace);
  const flags = data.flags.filter((entry) => entry.piece !== piece);
  const flag = verdict === null ? null : { piece, verdict, note: said, measured: String(measured ?? "").slice(0, 200), updated: now.toISOString() };
  if (flag) flags.push(flag);
  flags.sort((a, b) => a.piece.localeCompare(b.piece));
  await writeFileAtomic(file(workspace), `${JSON.stringify({ schema: FLAGS_SCHEMA, flags }, null, 2)}\n`);
  return flag;
}

/** The flags as lines for an agent: the wrong ones, each with what was said and what was measured. */
export function formatFlags(flags) {
  const wrong = flags.filter((flag) => flag.verdict === "wrong"), right = flags.filter((flag) => flag.verdict === "right");
  if (!flags.length) return "Nothing in the gallery has been flagged.\n";
  const lines = wrong.map((flag) => `[wrong] ${flag.piece}${flag.note ? `: ${flag.note}` : ""}${flag.measured ? `\n    measured: ${flag.measured}` : ""}`);
  return `${[wrong.length ? `${wrong.length} flagged as wrong` : "Nothing flagged as wrong", ...lines, right.length ? `${right.length} confirmed right: ${right.map((flag) => flag.piece).join(", ")}` : null].filter(Boolean).join("\n")}\n`;
}
