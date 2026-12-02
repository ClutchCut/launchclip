// Deleting from the studio moves a folder to the Trash, never removes it: the
// OS trash (macOS ~/.Trash, Linux the XDG trash, Windows the Recycle Bin), or
// <workspace>/.launchclip/trash/ when there is none or it is on another disk.
import { execFile } from "node:child_process";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");

// A free name in a trash folder: the folder's own name, then with the time.
const free = async (folder, name, taken) => { for (const candidate of [name, `${name}-${stamp()}`]) if (!(await taken(path.join(folder, candidate)))) return candidate; return `${name}-${stamp()}-${process.pid}`; };
const exists = (file) => stat(file).then(() => true, () => false);

async function osTrash(dir, { platform, home, env, run }) {
  const name = path.basename(dir);
  if (platform === "darwin") {
    const folder = path.join(home, ".Trash");
    const target = path.join(folder, await free(folder, name, exists));
    await rename(dir, target);
    return target;
  }
  if (platform === "win32") {
    // The Recycle Bin is reached through the shell; the path is a separate argument, never part of the script.
    await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($args[0], 'OnlyErrorDialogs', 'SendToRecycleBin')", dir]);
    return "Recycle Bin";
  }
  // The freedesktop.org trash: the folder under files/, and where it came from under info/.
  const trash = path.join(env.XDG_DATA_HOME || path.join(home, ".local", "share"), "Trash");
  await mkdir(path.join(trash, "files"), { recursive: true });
  await mkdir(path.join(trash, "info"), { recursive: true });
  const entry = await free(path.join(trash, "files"), name, async (file) => (await exists(file)) || exists(path.join(trash, "info", `${path.basename(file)}.trashinfo`)));
  const info = path.join(trash, "info", `${entry}.trashinfo`);
  await writeFile(info, `[Trash Info]\nPath=${encodeURI(dir)}\nDeletionDate=${new Date().toISOString().slice(0, 19)}\n`, { flag: "wx" });
  try { await rename(dir, path.join(trash, "files", entry)); } catch (error) { await rm(info, { force: true }); throw error; }
  return path.join(trash, "files", entry);
}

/**
 * Move dir to the Trash. options: workspace (for the fallback), platform, home, env, run (execFile) for tests.
 * → where it went (a path, or "Recycle Bin").
 */
export async function moveToTrash(dir, { workspace, platform = process.platform, home = os.homedir(), env = process.env, run = promisify(execFile) } = {}) {
  if (platform === "darwin" || platform === "win32" || platform === "linux") {
    try { return await osTrash(dir, { platform, home, env, run }); } catch { /* no OS trash here, or it is on another disk: the workspace's own */ }
  }
  const folder = path.join(workspace, ".launchclip", "trash");
  await mkdir(folder, { recursive: true });
  const target = path.join(folder, `${path.basename(dir)}-${stamp()}`);
  await rename(dir, target);
  return target;
}
