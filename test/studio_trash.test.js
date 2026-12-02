import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { moveToTrash } from "../src/studio/trash.js";

const folder = async (root, name) => { const dir = path.join(root, name); await mkdir(dir, { recursive: true }); await writeFile(path.join(dir, "a.txt"), name); return dir; };

test("macOS: a folder moves into ~/.Trash, and a second of the same name is kept beside the first", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "launchclip-trash-")), home = path.join(root, "home");
  await mkdir(path.join(home, ".Trash"), { recursive: true });
  assert.equal(await moveToTrash(await folder(root, "clip"), { workspace: root, platform: "darwin", home }), path.join(home, ".Trash", "clip"));
  const second = await moveToTrash(await folder(root, "clip"), { workspace: root, platform: "darwin", home });
  assert.match(path.basename(second), /^clip-\d{4}-/);
  assert.equal((await readdir(path.join(home, ".Trash"))).length, 2);
});

test("Windows: the Recycle Bin is asked through PowerShell, with the path as its own argument", async () => {
  const calls = [];
  assert.equal(await moveToTrash("C:\\work\\it's", { workspace: "C:\\work", platform: "win32", run: async (...args) => { calls.push(args); } }), "Recycle Bin");
  assert.equal(calls[0][1].at(-1), "C:\\work\\it's");
  assert.doesNotMatch(calls[0][1].at(-2), /it's/);
});

test("with no OS trash it goes to the workspace's own .launchclip/trash", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "launchclip-trash-"));
  const where = await moveToTrash(await folder(root, "clip"), { workspace: root, platform: "freebsd" });
  assert.equal(path.dirname(where), path.join(root, ".launchclip", "trash"));
  assert.equal(await readFile(path.join(where, "a.txt"), "utf8"), "clip");
  assert.deepEqual((await readdir(root)).sort(), [".launchclip"]);
});
