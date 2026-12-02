import assert from "node:assert/strict";
import { mkdir, mkdtemp, readlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { findProjects } from "../src/studio/server.js";
import { clearStudio, joinStudio, recordStudio, runningStudio, studioFile } from "../src/studio/running.js";

const ok = async () => ({ ok: true });

test("one studio per machine: the first one is recorded, a later folder joins it, outside folders are linked in", async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "lc-studio-home-")), env = { LAUNCHCLIP_HOME: home };
  const workspace = await mkdtemp(path.join(os.tmpdir(), "lc-studio-ws-"));
  const running = { pid: process.pid, port: 4401, url: "http://127.0.0.1:4401/", workspace };

  assert.equal(await runningStudio(env, { fetchImpl: ok }), null);
  assert.equal(await recordStudio(running, env, { fetchImpl: ok }), true);
  assert.deepEqual(await runningStudio(env, { fetchImpl: ok }), running);
  // A second studio does not replace the live one; one that does not answer is not running.
  assert.equal(await recordStudio({ ...running, port: 4471 }, env, { fetchImpl: ok }), false);
  assert.equal(await runningStudio(env, { fetchImpl: async () => { throw new Error("refused"); } }), null);

  // Inside the studio's folder: found where it is.
  const inside = path.join(workspace, ".launchclip", "agent-tour");
  await mkdir(inside, { recursive: true });
  await writeFile(path.join(inside, "storyboard.json"), "{}");
  const near = await joinStudio(running, inside);
  assert.equal(near.linked, null);
  assert.deepEqual(near.links.map((each) => each.href), ["http://127.0.0.1:4401/review?p=.launchclip%2Fagent-tour"]);

  // Outside it (an agent's scratch folder holding a project): linked in, and the studio finds it there.
  const scratch = await mkdtemp(path.join(os.tmpdir(), "lc-studio-scratch-"));
  await mkdir(path.join(scratch, "lf20"));
  await writeFile(path.join(scratch, "lf20", "storyboard.json"), "{}");
  const far = await joinStudio(running, scratch);
  assert.equal(path.resolve(path.dirname(far.linked), await readlink(far.linked)), scratch);
  const key = `.launchclip/${path.basename(scratch)}/lf20`;
  assert.deepEqual(far.links.map((each) => each.key), [key]);
  assert.ok((await findProjects(workspace)).some((each) => each.key === key));
  // Joining again reuses the link.
  assert.equal((await joinStudio(running, scratch)).linked, null);

  await clearStudio(process.pid, env);
  await assert.rejects(import("node:fs/promises").then((fs) => fs.readFile(studioFile(env))));
});
