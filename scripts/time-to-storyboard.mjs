#!/usr/bin/env node
// Time to storyboard on this machine, for a 30-second faceless video, with no
// model call: the worked storyboard in skills-src/references/storyboard-first.md
// stands in for what the agent writes, and the real commands run on it (the
// seeded style, the local Kokoro voice, finish --plan-only with the synth bed,
// and the studio's first build of the live player).
//
//   node scripts/time-to-storyboard.mjs [--budget 60] [--keep]
//
// The whole flow's target is a playable storyboard 2–3 minutes after the
// prompt. --budget is the machine's share of it (default 60 s), leaving the
// rest for the agent's writing. Exits 1 when the machine is over budget.
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { runCli } from "../src/cli.js";
import { buildPreview } from "../src/preview.js";
import { readTimings } from "../src/timings.js";

const { values } = parseArgs({ options: { budget: { type: "string", default: "60" }, keep: { type: "boolean", default: false } } });
const budget = Number(values.budget);
const reference = await readFile(new URL("../skills-src/references/storyboard-first.md", import.meta.url), "utf8");
// The reference has a sequence example before the storyboard.
const story = Array.from(reference.matchAll(/```json\n([\s\S]*?)\n```/g), ([, json]) => JSON.parse(json)).find((example) => example.schema === "launchclip.story.v1");
const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-time-to-storyboard-"));
const project = path.join(dir, ".launchclip", "agent-last-kernels");
await mkdir(project, { recursive: true });

const quiet = { write() {} };
const cli = (...argv) => runCli(argv, { stdout: quiet, stderr: quiet });
const steps = [];
const step = async (name, run) => { const t0 = performance.now(); await run(); steps.push([name, (performance.now() - t0) / 1000]); };

try {
  await cli("timings", project, "--mark", "start");
  await step("style", () => cli("style", "generate", "--project", project, "--seed", story.style.replace(/^seed-/, "")));
  await writeFile(path.join(project, "storyboard.json"), JSON.stringify(story, null, 2));
  // The voice cache is the project's own, so the take is made, not reused.
  await step("voice", () => cli("voice", project));
  await step("plan", () => cli("finish", project, "--plan-only", "--music", "synth"));
  await step("player", () => buildPreview(project, { poster: false }));
  const machine = steps.reduce((sum, [, seconds]) => sum + seconds, 0);
  const timings = await readTimings(project);
  for (const [name, seconds] of steps) process.stdout.write(`${name.padEnd(8)} ${seconds.toFixed(1).padStart(6)} s\n`);
  process.stdout.write(`machine  ${machine.toFixed(1).padStart(6)} s (budget ${budget} s); storyboard recorded ${timings.seconds.storyboard} s after start\n`);
  if (values.keep) process.stdout.write(`project: ${project}\n`);
  if (machine > budget) { process.stderr.write(`over budget: ${machine.toFixed(1)} s > ${budget} s\n`); process.exitCode = 1; }
} finally {
  if (!values.keep) await rm(dir, { recursive: true, force: true });
}
