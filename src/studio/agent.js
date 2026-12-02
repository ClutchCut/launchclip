// The person's own coding agent, started by the studio (docs/guide/studio.md, "Your agent, started from the page").
//
// Make, Approve and a scene note on the Shoot pages are work for an agent:
// it reads LaunchClip's skill and builds the video, on the person's own
// subscription, with no model key. The studio starts the agent's headless
// command the way `launchclip unattended --agent` does (src/unattended.js:
// the task on standard input, a process group of its own so Stop stops
// everything it started, a lock on the folder).
//
// Nothing is started until the person has said yes to one exact command.
// That yes is kept per user in $LAUNCHCLIP_HOME/agent.json. A page can only
// agree to a command from the list below whose program is installed: no
// request carries a command of its own, so a request can never introduce one.
// A different command is the person's to set, in a terminal:
// `launchclip studio --agent "<command>"`.
import { execFile } from "node:child_process";
import { createWriteStream } from "node:fs";
import { chmod, mkdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { writeFileAtomic } from "../atomic_write.js";
import { holdLock } from "../run_lock.js";
import { PACKAGE_ROOT } from "../runtime_paths.js";
import { runCommand, stopCommand } from "../unattended.js";

// What each command lets the agent do: read and write files under the folder
// it is started in (the block), and run `launchclip`. No other program, no
// network tool. The same commands as docs/guide/unattended.md.
export const AGENT_PRESETS = Object.freeze([
  Object.freeze({ id: "claude", name: "Claude Code", bin: "claude", command: 'claude -p "Do the task given on standard input." --permission-mode acceptEdits --allowedTools "Bash(launchclip *),Read,Edit,Write,Glob,Grep" --output-format stream-json --verbose', allows: "It may read and change files in this block's folder and run launchclip. Nothing else: no other program, no web." }),
  Object.freeze({ id: "codex", name: "Codex", bin: "codex", command: "codex exec --sandbox workspace-write -", allows: "It runs in its workspace sandbox: it may read and change files in this block's folder and run commands there, with no network." })
]);
export const SKILL_FILE = path.join(PACKAGE_ROOT, "skills", "launchclip-shoot-block", "SKILL.md");
const NEVER = "Everything stays on this computer: do not publish, post, upload or send anything anywhere, do not delete or overwrite the footage in takes/ or footage/, and make no paid call (no --voice elevenlabs, --music elevenlabs or --generate). Render drafts only (--quality draft), never a final.";

// A video planned before filming keeps its plan: once the take is cut it is re-timed to the real words, not planned again.
const RETIME = "A video with shoot/draft.json was planned before filming: after its recording is cut, run `launchclip shoot retime . --only <id>` and keep its storyboard.json (the person's notes are on its scenes); swap each broll- card for the clip that was filmed. Do not write it anew.";

const home = (env) => env.LAUNCHCLIP_HOME || path.join(os.homedir(), ".launchclip");
// LAUNCHCLIP_AGENT_FILE moves the file (the test suite points it at a temporary folder, so a run never reads the developer's own yes).
const configFile = (env) => env.LAUNCHCLIP_AGENT_FILE || path.join(home(env), "agent.json");
/** Whether a program is on the PATH. */
export const onPath = (bin) => new Promise((resolve) => execFile(process.platform === "win32" ? "where" : "which", [bin], (error) => resolve(!error)));

/**
 * One line an agent printed, in plain words for the page. An agent that
 * streams its work as JSON events (one object a line: what it says, which
 * tool it uses) is read event by event; anything else is shown as printed.
 * → the lines to show (none for an event with nothing to say)
 */
export function plainLines(line) {
  if (!line.startsWith("{")) return [line];
  let event;
  try { event = JSON.parse(line); } catch { return [line]; }
  if (event.type === "assistant") return (event.message?.content ?? []).flatMap((part) => {
    if (part?.type === "text") return String(part.text ?? "").split("\n").filter((text) => text.trim());
    if (part?.type !== "tool_use") return [];
    return [stepPhrase(part.name, part.input ?? {})];
  });
  if (event.type === "result" && event.is_error) return [`the agent ended with an error: ${String(event.result ?? event.subtype ?? "").slice(0, 200)}`];
  return [];
}

// What a command does, in a few words: the first rule that matches the command line wins.
const COMMAND_PHRASES = [
  [/launchclip(\.js)?\s+finish\b.*--plan-only/, "Planning the video"],
  [/launchclip(\.js)?\s+finish\b.*--scene[ =]([\w-]+)/, (match) => `Rendering scene ${match[2]}`],
  [/launchclip(\.js)?\s+finish\b/, "Rendering the video"],
  [/launchclip(\.js)?\s+shoot\s+draft\b/, "Drafting the plan"],
  [/launchclip(\.js)?\s+shoot\s+retime\b/, "Timing the plan to your take"],
  [/launchclip(\.js)?\s+shoot\s+make\b/, "Preparing your footage"],
  [/launchclip(\.js)?\s+shoot\s+status\b/, "Checking the block"],
  [/launchclip(\.js)?\s+edit-recording\b/, "Cutting your take"],
  [/launchclip(\.js)?\s+subject\b/, "Finding you in the frame"],
  [/launchclip(\.js)?\s+layout-check\b/, "Checking the layout"],
  [/launchclip(\.js)?\s+notes\b/, "Reading your notes"],
  [/launchclip(\.js)?\s+(render|preview)\b/, "Rendering"],
  [/\bffmpeg\b|\bffprobe\b/, "Checking the media"]
];
/** One step an agent takes, in a few plain words: "Editing storyboard.json", "Rendering scene hook", never the command itself. */
export function stepPhrase(tool, input = {}) {
  const file = input.file_path ? path.basename(String(input.file_path)) : null;
  if (input.command) {
    const line = String(input.command);
    for (const [pattern, phrase] of COMMAND_PHRASES) { const match = pattern.exec(line); if (match) return typeof phrase === "function" ? phrase(match) : phrase; }
    return "Looking at the project";
  }
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) return file ? `Editing ${file}` : "Editing";
  if (tool === "Read") return file ? `Reading ${file}` : "Reading";
  if (/^(Grep|Glob|LS)$/.test(tool)) return "Searching the project";
  if (/^(TodoWrite|TaskCreate|TaskUpdate)$/.test(tool)) return "Planning the steps";
  if (/^(WebFetch|WebSearch)$/.test(tool)) return "Looking something up";
  return "Working";
}

/** The agent CLIs installed on this machine: [{id, name, command, allows}]. */
export async function detectAgents({ installed = onPath } = {}) {
  const found = [];
  for (const preset of AGENT_PRESETS) if (await installed(preset.bin)) found.push({ id: preset.id, name: preset.name, command: preset.command, allows: preset.allows });
  return found;
}

/** The command the person agreed to, or null: {command, name, allows, agreed}. */
export async function readAgent(env = process.env) {
  const saved = await readFile(configFile(env), "utf8").then(JSON.parse, () => null);
  return saved && typeof saved.command === "string" && saved.command.trim() ? { command: saved.command, name: saved.name ?? "Your agent", allows: saved.allows ?? null, agreed: saved.agreed ?? null } : null;
}

/** Keep the person's yes to one installed preset. → what readAgent gives */
export async function agreeAgent(id, { env = process.env, installed } = {}) {
  const preset = (await detectAgents({ installed })).find((entry) => entry.id === id);
  if (!preset) throw Object.assign(new Error("that agent is not one LaunchClip found installed on this computer"), { status: 400 });
  return saveAgent({ command: preset.command, name: preset.name, allows: preset.allows }, env);
}

/** Keep a command the person typed themselves (launchclip studio --agent). */
export async function saveAgent({ command, name = "Your agent", allows = null }, env = process.env) {
  if (typeof command !== "string" || !command.trim()) throw new Error("--agent needs the agent's headless command, in quotes");
  const saved = { command: command.trim(), name, allows, agreed: new Date().toISOString() };
  await mkdir(home(env), { recursive: true });
  await writeFileAtomic(configFile(env), `${JSON.stringify(saved, null, 2)}\n`);
  return saved;
}

export const forgetAgent = (env = process.env) => rm(configFile(env), { force: true });

/** What a page is told: the agreed command, and what could be agreed to. Commands only, never a key. */
export async function agentState({ env = process.env, installed } = {}) {
  const configured = await readAgent(env);
  return { configured, detected: configured ? [] : await detectAgents({ installed }), file: configFile(env) };
}

/** The sentence a person pastes into their own agent when the studio starts none. */
export function agentAsk(kind, { video } = {}) {
  if (kind === "approve") return `The storyboard of video ${video.n} (${video.id}) of this shoot block is approved: render its draft and answer the approval note`;
  if (kind === "note") return `Work the open notes on video ${video.n} (${video.id}) of this shoot block and answer each one`;
  if (kind === "draft") return `Plan video ${video.n} (${video.id}) of this shoot block before it is filmed (launchclip shoot draft) and stop at the storyboard`;
  if (kind === "plan") return `Plan video ${video.n} (${video.id}) of this shoot block and stop at the storyboard`;
  return "Plan the videos of this shoot block that are ready, following the launchclip-shoot-block skill, and stop at their storyboards";
}

/**
 * The task the agent is given on standard input. kind: make | draft | plan | build | approve | note.
 * options: {only: [video ids], video: {id, n}, note (one note's id), sha (the storyboard approved)}.
 */
export function agentTask(kind, { only = [], video, note, sha } = {}) {
  // A video of its own (made from a prompt, outside a block): the agent is in its project folder and follows the create-video skill.
  if (video?.single) return singleTask(kind, { note, sha });
  const skill = `Read ${SKILL_FILE} first (the launchclip-shoot-block skill) and follow it exactly; it names the create-video skill beside it for the storyboard. You are in the shoot block's folder. \`launchclip\` is on your PATH.`;
  const project = video ? `videos/${video.id}` : null;
  const steps = {
    make: [
      `Plan ${only.length ? `these videos of this shoot block: ${only.join(", ")}` : "every video of this shoot block that is ready"}, up to a storyboard each, and stop there: render nothing.`,
      `Run \`launchclip shoot status .\`, then \`launchclip shoot make . --prepare${only.length ? ` --only ${only.join(",")}` : ""}\`, then build each video as the skill's "Building a filmed video yourself" section says (a faceless one as "Building a faceless video yourself"): review the recording edit, write storyboard.json and DIRECTION.json from what is said, \`launchclip layout-check\`, then \`launchclip finish <project> --plan-only\`.`,
      RETIME,
      "A video is done when --plan-only reports it planned with its checks passed; fix what a check names and plan again, and if one still fails say which and why. Do not weaken or skip a check. The person looks at each storyboard in the studio and approves it; only that starts a render."
    ],
    draft: [
      `Plan video ${video?.n} (${video?.id}) of this shoot block before it is filmed, from its script alone, and stop at the storyboard: nothing is rendered, nothing is filmed yet.`,
      `Run \`launchclip shoot draft . --only ${video?.id}\`: it writes ${project}/NARRATION.json (the script's words at an estimated pace) and a stand-in presenter in ${project}/assets/recording.mp4. Then write ${project}/storyboard.json and DIRECTION.json on them as the skill's "Planning before filming" section says (B-roll still to film is a labelled card), \`launchclip layout-check ${project}\`, then \`launchclip finish ${project} --plan-only\`.`,
      "It is done when --plan-only reports it planned with its checks passed; fix what a check names and plan again, and if one still fails say which and why. Do not weaken or skip a check. The person plays the storyboard in the studio and leaves notes before filming."
    ],
    plan: [
      `Plan video ${video?.n} (${video?.id}) of this shoot block and stop at the storyboard: nothing is rendered.`,
      `Run \`launchclip shoot make . --prepare --only ${video?.id}\`, build ${project} as the skill's "Building a filmed video yourself" section says up to its storyboard, then \`launchclip finish ${project} --plan-only\`. The person checks the storyboard in the studio before anything renders.`,
      RETIME
    ],
    build: [
      `The person looked at the storyboard of video ${video?.n} (${video?.id}) as shoot-plan.json lays it out and pressed Make my video: build it and render its draft.`,
      `Run \`launchclip shoot status .\`, then \`launchclip shoot make . --prepare --only ${video?.id}\`, read \`launchclip notes list ${project}\` (a note on a card says what to keep or change), then build ${project} as the skill's "Building a filmed video yourself" section says (a faceless one as "Building a faceless video yourself"): every drawn request of the plan becomes its graphic on its phrase. \`launchclip layout-check ${project}\`, then \`launchclip finish ${project} --quality draft\`.`,
      RETIME,
      `Read the gates in ${project}/finish.json, fix what one names and render again; if one still fails, say which and why. Do not weaken or skip a gate. Then answer the approval note: \`launchclip notes done <id> ${project} --reply "what was made, and any gate that fails"\`.`
    ],
    approve: [
      `The person approved the storyboard of video ${video?.n} (${video?.id}) as it is now${sha ? ` (storyboard.json sha256 ${sha})` : ""}: render its draft from that plan, unchanged.`,
      `Run \`launchclip notes list ${project}\`, then \`launchclip finish ${project} --quality draft\` with the flags it was planned with. Read the gates in ${project}/finish.json. If a gate fails, do not change the approved plan to pass it: say which gate and why in your answer. Then answer the approval note: \`launchclip notes done <id> ${project} --reply "what was rendered, and any gate that fails"\`.`
    ],
    note: [
      note ? `The person left note ${note} on video ${video?.n} (${video?.id}). Apply that one note and nothing else.` : `The person left notes on video ${video?.n} (${video?.id}). Work every open one.`,
      `Run \`launchclip notes list ${project}\`. Change only the scene ${note ? "the note" : "a note"} names in ${project}/storyboard.json. When ${project}/renders/ holds no draft, plan again (\`launchclip finish ${project} --plan-only\`): nothing is rendered. When it holds one, render that scene alone and splice it in (\`launchclip finish ${project} --scene <id>\` with the draft's flags): never a full render for a one-scene note. Then answer ${note ? "it" : "each note"} with \`launchclip notes done <id> ${project} --reply "what changed"\`. The skill's sections "The storyboard, before a render" and "A note on a rendered draft" say the same in full.`
    ]
  }[kind];
  if (!steps) throw Object.assign(new Error("an agent task is make, draft, plan, build, approve or note"), { status: 400 });
  return [steps[0], "", skill, "", ...steps.slice(1), "", NEVER, ""].join("\n");
}

function singleTask(kind, { note, sha }) {
  const skill = "You are in the project folder of a video made with the launchclip-create-video skill (or its Remotion twin): follow that skill's storyboard-first reference. `launchclip` is on your PATH.";
  const steps = {
    approve: [
      `The person approved this video's storyboard as it is now${sha ? ` (story sha256 ${sha})` : ""}: render it from that plan.`,
      "Run `launchclip notes list .`. A note that names a file the person added (takes/...) puts that file in its scene first; then `launchclip finish . --quality draft` with the flags it was planned with. Read the gates in finish.json; if one fails, say which and why. Then answer the approval note: `launchclip notes done <id> . --reply \"what was rendered\"`."
    ],
    note: [
      note ? `The person left note ${note} on this video. Apply that one note and nothing else.` : "The person left notes on this video. Work every open one.",
      "Run `launchclip notes list .`. Change only the scene a note names in storyboard.json; a note that names a file the person added (takes/...) puts that file in the scene as its picture. When renders/ holds no draft, plan again (`launchclip finish . --plan-only`): nothing is rendered. When it holds one, render that scene alone and splice it in (`launchclip finish . --scene <id>` with the draft's flags). Then answer each note with `launchclip notes done <id> . --reply \"what changed\"`."
    ]
  }[kind];
  if (!steps) throw Object.assign(new Error("a video made outside a shoot block takes the approve and note tasks only"), { status: 400 });
  return [steps[0], "", skill, "", ...steps.slice(1), "", NEVER, ""].join("\n");
}

// `launchclip` for the agent's shell: this install, whatever is or is not on the person's PATH.
async function shimDir(env) {
  const dir = path.join(home(env), "bin");
  await mkdir(dir, { recursive: true });
  const cli = path.join(PACKAGE_ROOT, "bin", "launchclip.js");
  if (process.platform === "win32") await writeFileAtomic(path.join(dir, "launchclip.cmd"), `@"${process.execPath}" "${cli}" %*\r\n`);
  else { const file = path.join(dir, "launchclip"); await writeFileAtomic(file, `#!/bin/sh\nexec "${process.execPath}" "${cli}" "$@"\n`); await chmod(file, 0o755); }
  return dir;
}

/**
 * Run the agreed command on a block with a task. log(line) gets what it
 * prints; control.stop is set to a function that stops it and what it started.
 * → {agent: true, code, stopped}; throws when it could not start, another run
 * holds the block, or it exits with an error.
 */
export async function runAgent(block, task, { command, log = () => {}, control = {}, env = process.env, exec = runCommand } = {}) {
  const lock = await holdLock(path.join(block, ".launchclip", "agent.lock"));
  if (lock.heldBy) throw new Error(`an agent started ${lock.heldBy.started} (pid ${lock.heldBy.pid}) is still working on this block`);
  try {
    let child = null, stopped = false;
    control.stop = () => { stopped = true; if (child) stopCommand(child); };
    // Every run keeps what the agent was asked and all it printed, as printed: .launchclip/agent-runs/<when>.log in the block.
    const runs = path.join(block, ".launchclip", "agent-runs");
    await mkdir(runs, { recursive: true });
    const record = createWriteStream(path.join(runs, `${new Date().toISOString().replace(/[:.]/g, "-")}.log`));
    record.write(`$ ${command}\n\n${task}\n---\n`);
    log("Starting your agent");
    const onLine = (line) => { record.write(`${line}\n`); for (const shown of plainLines(line)) log(shown); };
    const code = await exec(command, [], { cwd: block, input: task, shell: true, onLine, started: (process) => { child = process; if (stopped) stopCommand(process); }, env: { ...env, PATH: `${await shimDir(env)}${path.delimiter}${env.PATH ?? ""}` } });
    await new Promise((resolve) => record.end(resolve));
    if (stopped) { log("stopped"); return { agent: true, code, stopped: true }; }
    if (code !== 0) throw new Error(`the agent exited with code ${code}. Its last lines are above; the command was: ${command}`);
    return { agent: true, code, stopped: false };
  } finally { await lock.release(); }
}
