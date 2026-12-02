// One studio per machine. `launchclip studio` records the studio it starts in
// $LAUNCHCLIP_HOME/studio.json; a later `launchclip studio <folder>` (another
// agent, another video) joins that studio instead of starting a second one on
// a new port. A folder outside the running studio's folder is linked into its
// .launchclip/ so it shows there too.
import { lstat, mkdir, readFile, readlink, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isBlock } from "../shoot/block.js";
import { findBlocks, findProjects } from "./server.js";

export const studioFile = (env = process.env) => path.join(env.LAUNCHCLIP_HOME ?? path.join(os.homedir(), ".launchclip"), "studio.json");

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === "EPERM"; } };

/** The studio already running on this machine, {pid, port, url, workspace}, or null. */
export async function runningStudio(env = process.env, { fetchImpl = fetch } = {}) {
  let info;
  try { info = JSON.parse(await readFile(studioFile(env), "utf8")); } catch { return null; }
  if (!info?.url || !info.workspace || !Number.isInteger(info.pid) || !alive(info.pid)) return null;
  try {
    const response = await fetchImpl(new URL("api/projects", info.url), { signal: AbortSignal.timeout(1500) });
    return response.ok ? info : null;
  } catch { return null; }
}

/** Record the studio this process started, unless another live one is already recorded (the first one stays the one). */
export async function recordStudio(info, env = process.env, options = {}) {
  if (await runningStudio(env, options)) return false;
  await mkdir(path.dirname(studioFile(env)), { recursive: true });
  await writeFile(studioFile(env), `${JSON.stringify(info)}\n`);
  return true;
}

/** Forget the record when this studio stops (only if it is still ours). */
export async function clearStudio(pid, env = process.env) {
  try {
    if (JSON.parse(await readFile(studioFile(env), "utf8")).pid === pid) await rm(studioFile(env), { force: true });
  } catch {}
}

/**
 * Show a folder in the running studio. → {url, links: [{key, href}], linked: path | null}
 * Inside the studio's folder it is found as it is; outside, it is linked as .launchclip/<name>.
 */
export async function joinStudio(running, folder) {
  const workspace = path.resolve(running.workspace), dir = path.resolve(folder);
  const relative = path.relative(workspace, dir);
  let key, linked = null;
  if (!relative.startsWith("..") && !path.isAbsolute(relative)) key = relative.split(path.sep).join("/") || ".";
  else {
    const home = path.join(workspace, ".launchclip");
    await mkdir(home, { recursive: true });
    const base = path.basename(dir).replace(/^\.+/, "") || "folder";
    for (let n = 1; ; n += 1) {
      const name = n === 1 ? base : `${base}-${n}`, link = path.join(home, name);
      const existing = await lstat(link).catch(() => null);
      if (existing?.isSymbolicLink() && path.resolve(home, await readlink(link)) === dir) { key = `.launchclip/${name}`; break; }
      if (existing) continue;
      await symlink(dir, link, "dir");
      key = `.launchclip/${name}`, linked = link;
      break;
    }
  }
  const prefix = key === "." ? "" : `${key}/`;
  const rekey = (entry) => (entry.key === "." ? key : `${prefix}${entry.key}`);
  const blocks = (await findBlocks(dir)).map(rekey);
  const projects = (await findProjects(dir)).map(rekey).filter((each) => !blocks.includes(each));
  const links = [
    ...blocks.map((each) => ({ key: each, href: `${running.url}shoot?b=${encodeURIComponent(each)}&view=storyboard` })),
    ...projects.map((each) => ({ key: each, href: `${running.url}review?p=${encodeURIComponent(each)}` }))
  ];
  if (!links.length && (await isBlock(dir))) links.push({ key, href: `${running.url}shoot?b=${encodeURIComponent(key)}&view=storyboard` });
  return { url: running.url, workspace, links, linked };
}

export function formatJoined(result) {
  return [
    `studio:  ${result.url} (already running for ${result.workspace}; this folder joins it, no second studio)`,
    ...(result.linked ? [`linked:  ${result.linked}`] : []),
    ...(result.links.length ? result.links.slice(0, 8).map((each) => `open:    ${each.href}`) : ["open:    the gallery (no storyboard or render in this folder yet; it shows once there is one)"])
  ].join("\n") + "\n";
}
