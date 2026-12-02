#!/usr/bin/env node
// Claude Code hook (Stop, hooks/hooks.json): before the agent ends its turn,
// every storyboard it changed in this folder in the last few hours that names
// an editing style is checked against it (launchclip edit-check). A failing
// plan blocks the stop once, with the findings, so the agent fixes the plan
// instead of handing over a video that breaks its editing style. Only once:
// when Claude Code says a Stop hook already blocked (stop_hook_active), it
// lets the turn end, so nobody is ever trapped. An agent without hooks runs
// `launchclip edit-check <project>` itself (the skills say so).
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { checkEditProject } from "../src/edit_check.js";

const RECENT_MS = 3 * 60 * 60 * 1000;

/** Projects at or one level under cwd whose storyboard.json changed recently. */
export async function recentProjects(cwd, now = Date.now()) {
  const dirs = [cwd, ...(await readdir(cwd, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules").map((entry) => path.join(cwd, entry.name))];
  const out = [];
  for (const dir of dirs) {
    const info = await stat(path.join(dir, "storyboard.json")).catch(() => null);
    if (info && now - info.mtimeMs < RECENT_MS) out.push(dir);
  }
  return out;
}

/** input: the hook's JSON ({cwd, stop_hook_active}). → the decision to print, or null to let the turn end. */
export async function stopDecision(input = {}, { check = checkEditProject, now } = {}) {
  if (input.stop_hook_active) return null;
  const cwd = input.cwd ?? process.cwd();
  const failing = [];
  for (const project of await recentProjects(cwd, now)) {
    const report = await check(project).catch(() => null);
    if (report?.status !== "failed") continue;
    const findings = [report.pace, report.edit].flatMap((gate) => (gate?.findings ?? []).filter((entry) => entry.severity === "error"));
    failing.push(`${path.relative(cwd, project) || "."} (${report.editing_style}): ${findings.map((entry) => `${entry.rule}${Number.isFinite(entry.at) ? ` at ${entry.at}s` : ""}: ${entry.detail}`).join("; ")}`);
  }
  if (!failing.length) return null;
  return { decision: "block", reason: `The plan breaks its editing style:\n${failing.join("\n")}\nFix the storyboard so it keeps to the editing style's pace, grammar and sound (launchclip edit-check <project> shows all of it), then finish.` };
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  let input = {};
  try { input = JSON.parse(raw || "{}"); } catch { /* run by hand */ }
  // A hook that cannot run never blocks.
  const decision = await stopDecision(input).catch(() => null);
  if (decision) process.stdout.write(JSON.stringify(decision));
}
