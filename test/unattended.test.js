// launchclip unattended: the scheduled run. Nothing is rendered and no agent
// or chat is called: the commands it would start are stand-ins.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { addNote, readNotes, replyNote } from "../src/studio/notes.js";
import { runUnattended } from "../src/unattended.js";

const ME = "4242";

async function unattendedWorkspace() {
  const root = await mkdtemp(path.join(os.tmpdir(), "launchclip-unattended-test-"));
  await mkdir(path.join(root, "inbox", "launch"), { recursive: true });
  await writeFile(path.join(root, "inbox", "launch", "brief.md"), "A 30-second launch video for the new dashboard.\n");
  await mkdir(path.join(root, "inbox", "empty"), { recursive: true });
  return root;
}

test("unattended: makes a draft for a new brief, then remakes it when a change note is open", async () => {
  const root = await unattendedWorkspace();
  await writeFile(path.join(root, "make-flags.txt"), "--aspect 9:16\n");
  const runs = [], lines = [];
  const exec = async (command, args, options) => {
    runs.push({ command, args, options });
    const out = args[args.indexOf("--out") + 1];
    await mkdir(path.join(out, "renders"), { recursive: true });
    await writeFile(path.join(out, "renders", "draft.mp4"), `draft ${runs.length}`);
    await writeFile(path.join(out, "MAKE.json"), JSON.stringify({ status: "ready-for-review" }));
    return 0;
  };
  const adapters = { exec, log: (line) => lines.push(line), freeBytes: async () => 100e9 };
  const first = await runUnattended(root, {}, adapters);
  assert.deepEqual([first.status, first.made, first.revised, first.failed], ["done", ["launch"], [], []]);
  assert.equal(runs[0].command, process.execPath);
  assert.deepEqual(runs[0].args.slice(1), ["make", "A 30-second launch video for the new dashboard.", "--assets", path.join(root, "inbox", "launch"), "--out", path.join(root, "drafts", "launch"), "--aspect", "9:16"]);
  assert.ok(lines.includes("empty: no brief.md in inbox/empty yet; skipped"));

  // Nothing new: nothing runs.
  assert.deepEqual((await runUnattended(root, {}, adapters)).made, []);
  assert.equal(runs.length, 1);

  // An approval is only a note: it starts no work.
  const project = path.join(root, "drafts", "launch");
  await addNote(project, { mark: "approve", author: "telegram" });
  await runUnattended(root, {}, adapters);
  assert.equal(runs.length, 1);

  await addNote(project, { note: "Open on the chart, not the logo", start: 2, author: "telegram" });
  const third = await runUnattended(root, {}, adapters);
  assert.deepEqual(third.revised, ["launch"]);
  assert.ok(runs[1].args.includes("--replan"));
  assert.match(await readFile(path.join(root, "inbox", "launch", "review-notes.md"), "utf8"), /- 0:02\.0: Open on the chart, not the logo\n/);
  const { notes } = await readNotes(project);
  assert.deepEqual(notes.map((note) => [note.mark, note.status]), [["approve", "open"], ["change", "done"]]);
  assert.match(notes[1].reply, /^Remade the draft with this note in the brief\./);

  // A failed make is reported and its notes stay open.
  await addNote(project, { note: "Shorter", author: "page" });
  const failed = await runUnattended(root, {}, { ...adapters, exec: async () => 1 });
  assert.deepEqual(failed.failed, ["launch"]);
  assert.equal((await readNotes(project)).notes.at(-1).status, "open");
});

test("unattended: refuses to render on a nearly full disk, says so once in the chat, and never overlaps a run", async () => {
  const root = await unattendedWorkspace();
  const lines = [], said = [], runs = [];
  const channel = { name: "telegram", chats: [ME], sendText: async (chat, text) => { said.push([chat, text]); return { message: 1 }; } };
  const adapters = { exec: async () => { runs.push(1); return 0; }, log: (line) => lines.push(line), freeBytes: async () => 1.5e9, sync: async () => ({ sent: [], notes: [], answered: [], problems: [] }) };
  const report = await runUnattended(root, { channel }, adapters);
  assert.equal(report.status, "disk-full");
  assert.equal(runs.length, 0, "no render was started");
  assert.ok(lines.some((line) => /^The disk is nearly full: 1\.5 GB free under .* below 5 GB\. Nothing was rendered\./.test(line)));
  await runUnattended(root, { channel }, adapters);
  assert.equal(said.length, 1, "the chat is told once, not every run");
  assert.match(said[0][1], /disk is nearly full/);
  // Space is back: it carries on, and --min-free-gb 0 turns the check off.
  assert.deepEqual((await runUnattended(root, { minFreeGb: 1 }, adapters)).made, ["launch"]);
  await assert.rejects(runUnattended(root, { minFreeGb: "lots" }, adapters), /--min-free-gb/);

  // A run that starts while another holds the lock does nothing.
  const file = path.join(root, ".launchclip", "unattended.lock");
  await writeFile(file, JSON.stringify({ pid: process.ppid, started: new Date().toISOString() }));
  const skipped = await runUnattended(root, {}, adapters);
  assert.equal(skipped.status, "skipped");
  assert.match(lines.at(-1), /is still going; this one does nothing/);
  assert.ok(existsSync(file), "the other run's lock is left alone");
});

test("unattended --agent hands the task to the agent on standard input and publishes nothing", async () => {
  const root = await unattendedWorkspace();
  const runs = [];
  const exec = async (command, args, options) => { runs.push({ command, args, options }); return 0; };
  const adapters = { exec, log: () => {}, freeBytes: async () => 100e9 };
  await runUnattended(root, { agent: "my-agent --headless" }, adapters);
  assert.deepEqual([runs[0].command, runs[0].args, runs[0].options.shell, runs[0].options.cwd], ["my-agent --headless", [], true, root]);
  assert.match(runs[0].options.input, /^Make a draft video from the footage and files in inbox\/launch into the project folder drafts\/launch\./);
  assert.match(runs[0].options.input, /Do not publish, post, upload or send the video anywhere/);

  const project = path.join(root, "drafts", "launch");
  await mkdir(path.join(project, "renders"), { recursive: true });
  await writeFile(path.join(project, "renders", "draft.mp4"), "draft");
  await addNote(project, { note: "Slower zoom", scene: "s2", author: "telegram" });
  await runUnattended(root, { agent: "my-agent --headless" }, adapters);
  assert.match(runs[1].options.input, /\[n1\] change · scene s2\n {4}Slower zoom/);
  assert.match(runs[1].options.input, /launchclip notes done <id> drafts\/launch --reply/);
  // The agent answers the notes; the run does not answer for it.
  assert.equal((await readNotes(project)).notes[0].status, "open");
  await replyNote(project, "n1", "done");
});
