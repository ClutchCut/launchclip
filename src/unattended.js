// launchclip unattended <workspace>: one scheduled run on an always-on
// machine (docs/guide/unattended.md). It only strings existing commands
// together and adds the two things a scheduler does not give: a lock, so a
// run never overlaps the one before, and a look at the disk before a render.
//
//   <workspace>/inbox/<name>/     footage and brief.md (or brief.txt)
//   <workspace>/drafts/<name>/    the project made from it
//
// A run: read the replies waiting in the review chat; remake every draft
// that has open change notes; make a draft for every new inbox folder; send
// the new drafts for review. Nothing is published or posted anywhere: an
// approval is a note in the project and that is all.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, readdir, stat, statfs } from "node:fs/promises";
import path from "node:path";
import { writeFileAtomic } from "./atomic_write.js";
import { holdLock } from "./run_lock.js";
import { PACKAGE_ROOT } from "./runtime_paths.js";
import { formatNotes, noteWhere, readNotes, replyNote } from "./studio/notes.js";

export const MIN_FREE_GB = 5;
const REVIEW_NOTES_FILE = "review-notes.md";
const NEVER_PUBLISH = "Do not publish, post, upload or send the video anywhere, and do not render a final: this run only makes drafts for a person to review.";

// Started in a process group of its own, so stopping the run can stop everything it started.
// onLine: what the command prints is handed over a line at a time instead of going to this process's own output.
// env: the child's environment, when it is not this process's.
export const runCommand = (command, args, { cwd, input, shell = false, started, onLine, env } = {}) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { cwd, shell, env, detached: process.platform !== "win32", stdio: [input === undefined ? "ignore" : "pipe", onLine ? "pipe" : "inherit", onLine ? "pipe" : "inherit"] });
  started?.(child);
  child.on("error", reject);
  child.on("close", (code) => resolve(code ?? 1));
  if (onLine) for (const stream of [child.stdout, child.stderr]) {
    let rest = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk) => { const lines = (rest + chunk).split(/\r?\n/); rest = lines.pop(); for (const line of lines) if (line.trim()) onLine(line); });
    stream.on("end", () => { if (rest.trim()) onLine(rest); });
  }
  // An agent that never reads its input closes the pipe: that is its business, not an error of ours.
  if (input !== undefined) { child.stdin.on("error", () => {}); child.stdin.end(input); }
});

/** Stop a command runCommand started, and what it started. */
export function stopCommand(child) {
  try { process.platform === "win32" ? child.kill() : process.kill(-child.pid, "SIGTERM"); } catch { /* already gone */ }
}

async function brief(dir) {
  for (const name of ["brief.md", "brief.txt"]) {
    const text = await readFile(path.join(dir, name), "utf8").then((value) => value.trim(), () => "");
    if (text) return text;
  }
  return null;
}

const folders = async (dir) => (await readdir(dir, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).map((entry) => entry.name).sort();

/** Stop the run that is going on a workspace, and what it started. → the pid stopped, or null when none is going. */
export async function stopUnattended(workspacePath) {
  const owner = await readFile(path.join(path.resolve(String(workspacePath)), ".launchclip", "unattended.lock"), "utf8").then(JSON.parse, () => null);
  if (!Number.isInteger(owner?.pid)) return null;
  try {
    // Windows has no signal a process can act on: the whole tree is ended instead.
    if (process.platform === "win32") await new Promise((resolve) => spawn("taskkill", ["/PID", String(owner.pid), "/T", "/F"], { stdio: "ignore" }).on("close", resolve).on("error", resolve));
    else process.kill(owner.pid, "SIGTERM");
  } catch { return null; }
  return owner.pid;
}

/**
 * options: agent (a shell command that reads its task on standard input and
 * does the work, instead of launchclip make), minFreeGb, channel (a review
 * channel, or null). Extra launchclip make flags for every draft are read
 * from <workspace>/make-flags.txt ("--aspect 9:16 --duration 45").
 * → {status: "done" | "skipped" | "disk-full" | "stopped", made, revised, failed}
 */
export async function runUnattended(workspacePath, options = {}, adapters = {}) {
  const workspace = path.resolve(String(workspacePath));
  const log = adapters.log ?? ((line) => process.stdout.write(`${new Date().toISOString()} ${line}\n`));
  const exec = adapters.exec ?? runCommand;
  const freeBytes = adapters.freeBytes ?? (async (dir) => { const info = await statfs(dir); return info.bavail * info.bsize; });
  const sync = adapters.sync ?? (await import("./studio/remote.js")).syncReview;
  const minFreeGb = options.minFreeGb === undefined ? MIN_FREE_GB : Number(options.minFreeGb);
  if (!Number.isFinite(minFreeGb) || minFreeGb < 0) throw new Error("--min-free-gb must be a number of gigabytes, 0 or more");
  const inbox = path.join(workspace, "inbox"), drafts = path.join(workspace, "drafts");
  if (!existsSync(inbox)) throw new Error(`${inbox} does not exist. An unattended workspace has inbox/<name>/ folders, each with footage and a brief.md: docs/guide/unattended.md`);
  const makeFlags = (await readFile(path.join(workspace, "make-flags.txt"), "utf8").catch(() => "")).split(/\s+/).filter(Boolean);
  const report = { status: "done", made: [], revised: [], failed: [] };

  const lock = await holdLock(path.join(workspace, ".launchclip", "unattended.lock"));
  if (lock.heldBy) {
    log(`the run started ${lock.heldBy.started} (pid ${lock.heldBy.pid}) is still going; this one does nothing`);
    return { ...report, status: "skipped" };
  }
  const stateFile = path.join(workspace, ".launchclip", "unattended.json");
  const state = await readFile(stateFile, "utf8").then(JSON.parse, () => ({}));
  const review = async (when) => {
    if (!options.channel) return;
    try {
      const { formatSync } = await import("./studio/remote.js");
      for (const line of formatSync(await sync(workspace, options.channel)).trim().split("\n").filter(Boolean)) log(`review: ${line}`);
    } catch (error) {
      log(error.code === "LOCKED" ? `review: launchclip notes watch is running on this folder; it sends and collects (${when})` : `review: ${error.message}`);
    }
  };

  // Stopping the run (kill, Ctrl+C) stops the make or the agent it started, and ends the run after it.
  let child = null, stopped = false;
  const stop = () => {
    stopped = true;
    if (child) stopCommand(child);
  };
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, stop);
  const started = (process) => { child = process; };

  try {
    await review("before the run");

    // Work that failed is not started again every run (each try may be paid model calls): it waits for its
    // input to change, which is a newer note for a remake and an edited brief.md for a new draft.
    state.failed ??= {};
    const hasRender = async (project) => (await readdir(path.join(project, "renders")).catch(() => [])).some((file) => /\.(mp4|webm|mov)$/i.test(file));
    const work = [];
    for (const name of await folders(drafts)) {
      const project = path.join(drafts, name);
      const open = await readNotes(project).then((data) => data.notes.filter((note) => note.status === "open" && note.mark === "change"), () => []);
      if (!open.length) continue;
      const failedAt = state.failed[`revise:${name}`];
      if (failedAt && !open.some((note) => note.updated > failedAt)) { log(`${name}: the last remake failed and its ${open.length} open note(s) have not changed; not tried again until a note is added (or answer them by hand)`); continue; }
      work.push({ kind: "revise", name, project, notes: open });
    }
    for (const name of await folders(inbox)) {
      const project = path.join(drafts, name);
      if (work.some((item) => item.name === name) || existsSync(path.join(project, "REVIEW-NOTES.json"))) continue;
      const made = await readFile(path.join(project, "MAKE.json"), "utf8").then(JSON.parse, () => null);
      if ((made && made.status !== "failed") || await hasRender(project)) continue;
      const source = path.join(inbox, name);
      if (!(await brief(source))) { log(`${name}: no brief.md in inbox/${name} yet; skipped`); continue; }
      const failedAt = state.failed[`new:${name}`] ?? (made ? (await stat(path.join(project, "MAKE.json"))).mtime.toISOString() : null);
      const edited = Math.max(...await Promise.all(["brief.md", "brief.txt"].map((file) => stat(path.join(source, file)).then((info) => info.mtimeMs, () => 0))));
      // The failure time is kept to the millisecond and a file time is finer: compare whole milliseconds, or a brief written in the same millisecond counts as edited.
      if (failedAt && Math.floor(edited) <= Date.parse(failedAt)) { log(`${name}: the last attempt failed${made?.failed_stage ? ` at the ${made.failed_stage} stage` : ""} and is not tried again until inbox/${name}/brief.md is edited`); continue; }
      work.push({ kind: "new", name, project });
    }
    if (!work.length) log("nothing to make and no open notes");

    for (const item of work) {
      // Looked at before every render: the one before may have filled the disk.
      const free = await freeBytes(workspace);
      if (free < minFreeGb * 1e9) {
        const message = `The disk is nearly full: ${(free / 1e9).toFixed(1)} GB free under ${workspace}, and a render is not started below ${minFreeGb} GB. Nothing was rendered. Free some space (old renders/ folders are the usual place) and the next run carries on.`;
        log(message);
        // Said in the chat once, not on every run until someone clears space.
        if (options.channel && !state.disk_warned) for (const chat of options.channel.chats) await options.channel.sendText(chat, message).catch((error) => log(`review: ${error.message}`));
        state.disk_warned = true;
        report.status = "disk-full";
        break;
      }
      state.disk_warned = false;
      const source = path.join(inbox, item.name);
      const text = await brief(source);
      const shown = formatNotes(item.notes ?? [], path.relative(workspace, item.project));
      let code;
      if (options.agent) {
        const task = item.kind === "revise"
          ? `The draft video project ${path.relative(workspace, item.project)} has open review notes from its reviewer:\n\n${shown}\n\nApply each one to the project, render the draft again (launchclip finish ${path.relative(workspace, item.project)}), then answer each note with: launchclip notes done <id> ${path.relative(workspace, item.project)} --reply "what changed". ${NEVER_PUBLISH}`
          : `Make a draft video from the footage and files in ${path.relative(workspace, source)} into the project folder ${path.relative(workspace, item.project)}. The brief:\n\n${text}\n\nUse the LaunchClip create-video skill if you have it, otherwise launchclip make with --assets and --out. Render a draft (renders/draft.mp4) and stop. ${NEVER_PUBLISH}`;
        log(`${item.name}: ${item.kind === "revise" ? `${item.notes.length} open note(s) to the agent` : "new brief to the agent"}`);
        code = await exec(options.agent, [], { cwd: workspace, input: `${task}\n`, shell: true, started });
      } else {
        if (item.kind === "revise" && !text) { log(`${item.name}: inbox/${item.name}/brief.md is gone, so the draft cannot be remade; its notes stay open`); state.failed[`revise:${item.name}`] = new Date().toISOString(); report.failed.push(item.name); continue; }
        // make reads .md files in the assets folder as part of the brief, so the notes reach the script and the plan.
        if (item.kind === "revise") await writeFileAtomic(path.join(source, REVIEW_NOTES_FILE), `# Review notes on the last draft\n\nThe reviewer watched the last draft and asked for these changes. Apply each one.\n\n${item.notes.map((note) => `- ${noteWhere(note)}: ${note.note.replace(/\s*\n\s*/g, " ")}`).join("\n")}\n`);
        log(`${item.name}: ${item.kind === "revise" ? `remaking with ${item.notes.length} open note(s)` : "making a draft"}`);
        code = await exec(process.execPath, [path.join(PACKAGE_ROOT, "bin", "launchclip.js"), "make", text, "--assets", source, "--out", item.project, ...(item.kind === "revise" ? ["--replan"] : []), ...makeFlags], { cwd: workspace, started });
        // 0: finished. 2: rendered, with a gate still failing; a person reviewing it is the point.
        if (item.kind === "revise" && !stopped && (code === 0 || code === 2)) {
          for (const note of item.notes) await replyNote(item.project, note.id, `Remade the draft with this note in the brief${code === 2 ? " (a quality gate still fails: see MAKE.json)" : ""}. Watch the new draft to see whether it landed.`);
        }
      }
      child = null;
      if (stopped) { log(`${item.name}: stopped`); report.status = "stopped"; break; }
      // An agent that exits 0 has still failed if the draft is not there, or the notes it was given are all still open.
      const ok = (code === 0 || (code === 2 && !options.agent)) && (item.kind === "new" ? await hasRender(item.project)
        : await readNotes(item.project).then((data) => item.notes.some((note) => data.notes.find((entry) => entry.id === note.id)?.status === "done"), () => false));
      const key = `${item.kind}:${item.name}`;
      if (ok) { delete state.failed[key]; (item.kind === "revise" ? report.revised : report.made).push(item.name); }
      else {
        state.failed[key] = new Date().toISOString();
        report.failed.push(item.name);
        log(`${item.name}: ${options.agent ? "the agent" : "launchclip make"} ${code === 0 || code === 2 ? (item.kind === "new" ? "finished but left no render" : "finished but answered no note") : `exited ${code}`}`);
      }
    }

    await writeFileAtomic(stateFile, `${JSON.stringify(state)}\n`);
    if (!stopped) await review("after the run");
    log(`run over: ${report.made.length} made, ${report.revised.length} revised, ${report.failed.length} failed${report.status === "disk-full" ? ", stopped for disk space" : report.status === "stopped" ? ", stopped before the end" : ""}`);
    return report;
  } finally {
    for (const signal of ["SIGINT", "SIGTERM"]) process.off(signal, stop);
    await lock.release();
  }
}
