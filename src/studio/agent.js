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
  Object.freeze({ id: "claude", name: "Claude Code", bin: "claude", command: 'claude -p "Do the task given on standard input." --permission-mode acceptEdits --allowedTools "Bash(launchclip *),Read,Edit,Write,Glob,Grep"', allows: "It may read and change files in this block's folder and run launchclip. Nothing else: no other program, no web." }),
  Object.freeze({ id: "codex", name: "Codex", bin: "codex", command: "codex exec --sandbox workspace-write -", allows: "It runs in its workspace sandbox: it may read and change files in this block's folder and run commands there, with no network." })
]);
export const SKILL_FILE = path.join(PACKAGE_ROOT, "skills", "launchclip-shoot-block", "SKILL.md");
const NEVER = "Everything stays on this computer: do not publish, post, upload or send anything anywhere, do not delete or overwrite the footage in takes/ or footage/, and make no paid call (no --voice elevenlabs, --music elevenlabs or --generate). Render drafts only (--quality draft), never a final.";

const home = (env) => env.LAUNCHCLIP_HOME || path.join(os.homedir(), ".launchclip");
const configFile = (env) => path.join(home(env), "agent.json");
/** Whether a program is on the PATH. */
export const onPath = (bin) => new Promise((resolve) => execFile(process.platform === "win32" ? "where" : "which", [bin], (error) => resolve(!error)));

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
  if (kind === "plan") return `Plan video ${video.n} (${video.id}) of this shoot block and stop at the storyboard`;
  return "Make the videos of this shoot block that are ready, following the launchclip-shoot-block skill, and stop at drafts";
}

/**
 * The task the agent is given on standard input. kind: make | plan | approve | note.
 * options: {only: [video ids], video: {id, n}}.
 */
export function agentTask(kind, { only = [], video } = {}) {
  const skill = `Read ${SKILL_FILE} first (the launchclip-shoot-block skill) and follow it exactly; it names the create-video skill beside it for the storyboard. You are in the shoot block's folder. \`launchclip\` is on your PATH.`;
  const project = video ? `videos/${video.id}` : null;
  const steps = {
    make: [
      `Make ${only.length ? `these videos of this shoot block: ${only.join(", ")}` : "every video of this shoot block that is ready"}.`,
      `Run \`launchclip shoot status .\`, then \`launchclip shoot make . --prepare${only.length ? ` --only ${only.join(",")}` : ""}\`, then build each video as the skill's "Building a filmed video yourself" section says: review the recording edit, write storyboard.json and DIRECTION.json from what is said, \`launchclip layout-check\`, \`launchclip finish <project> --quality draft\`.`,
      "A video is done when its renders/draft.mp4 exists and you have read its gates in finish.json. Fix what a gate names and render again; if one still fails, say which and why. Do not weaken or skip a gate."
    ],
    plan: [
      `Plan video ${video?.n} (${video?.id}) of this shoot block and stop at the storyboard: nothing is rendered.`,
      `Run \`launchclip shoot make . --prepare --only ${video?.id}\`, build ${project} as the skill's "Building a filmed video yourself" section says up to its storyboard, then \`launchclip finish ${project} --plan-only\`. The person checks the storyboard in the studio before anything renders.`
    ],
    approve: [
      `The person approved the storyboard of video ${video?.n} (${video?.id}): render its draft.`,
      `Run \`launchclip notes list ${project}\`, then \`launchclip finish ${project} --quality draft\` with the flags it was planned with. Read the gates in ${project}/finish.json, fix what one names and render again. Then answer the approval note: \`launchclip notes done <id> ${project} --reply "what was rendered, and any gate that still fails"\`.`
    ],
    note: [
      `The person left notes on video ${video?.n} (${video?.id}). Work every open one.`,
      `Run \`launchclip notes list ${project}\`. Follow the skill's "The storyboard, before a render" section when ${project}/renders/ holds no draft, and "A note on a rendered draft" when it does: change only the scene a note names, plan again or render that scene alone, and answer each note with \`launchclip notes done <id> ${project} --reply "what changed"\`.`
    ]
  }[kind];
  if (!steps) throw Object.assign(new Error("an agent task is make, plan, approve or note"), { status: 400 });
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
    log(`starting: ${command}`);
    const code = await exec(command, [], { cwd: block, input: task, shell: true, onLine: log, started: (process) => { child = process; if (stopped) stopCommand(process); }, env: { ...env, PATH: `${await shimDir(env)}${path.delimiter}${env.PATH ?? ""}` } });
    if (stopped) { log("stopped"); return { agent: true, code, stopped: true }; }
    if (code !== 0) throw new Error(`the agent exited with code ${code}. Its last lines are above; the command was: ${command}`);
    return { agent: true, code, stopped: false };
  } finally { await lock.release(); }
}
