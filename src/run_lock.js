// One process at a time on a folder: a lock file holding the pid of its
// owner. A lock whose process is gone, or that was taken before the machine
// last started (the pid may belong to something else by now), is stale and is
// taken over.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === "EPERM"; }
};

/** → {release} when the lock is ours, {heldBy: {pid, started}} when a live process has it. */
export async function holdLock(file, { now = () => Date.now() } = {}) {
  await mkdir(path.dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await writeFile(file, `${JSON.stringify({ pid: process.pid, started: new Date(now()).toISOString() })}\n`, { flag: "wx" });
      return { release: () => rm(file, { force: true }) };
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    let owner = null;
    try { owner = JSON.parse(await readFile(file, "utf8")); } catch { /* half-written or gone: stale */ }
    const booted = now() - os.uptime() * 1000;
    if (owner && Number.isInteger(owner.pid) && owner.pid !== process.pid && alive(owner.pid) && Date.parse(owner.started) >= booted) return { heldBy: owner };
    await rm(file, { force: true });
  }
  throw new Error(`could not take the lock ${file}`);
}
