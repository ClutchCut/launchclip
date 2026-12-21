// The storyboard-first flow the create-video skills teach: the worked storyboard
// in references/storyboard-first.md goes through the commands it names, offline,
// to a playable plan, and the time to it is recorded.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runCli } from "../src/cli.js";
import { readTimings } from "../src/timings.js";
import { animaticAdapters } from "./helpers/finish_offline.js";

const REFERENCE = new URL("../skills-src/references/storyboard-first.md", import.meta.url);

test("the reference's worked storyboard plans with the commands it names, and records the time to the storyboard", async (t) => {
  const reference = await readFile(REFERENCE, "utf8");
  // The reference also has a JSON example for a sequence inside a shot map.
  const examples = Array.from(reference.matchAll(/```json\n([\s\S]*?)\n```/g), ([, json]) => JSON.parse(json));
  const stories = examples.filter((example) => example?.schema === "launchclip.story.v1");
  assert.equal(stories.length, 1, "the reference must contain one complete worked storyboard");
  const [story] = stories;
  const seed = /^seed-([0-9a-f]+)$/.exec(story.style);
  assert.ok(seed, "the worked storyboard must name its generated style seed");
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-storyboard-first-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const project = path.join(dir, ".launchclip", "agent-compound-interest");
  await mkdir(project, { recursive: true });
  const quiet = { write() {} };
  const cli = (...argv) => runCli(argv, { stdout: quiet, stderr: quiet, productionAdapters: { finish: animaticAdapters() } });

  await cli("timings", project, "--mark", "start");
  // The style the example names, made the way the reference says.
  await cli("style", "generate", "--project", project, "--seed", seed[1]);
  // The offline test voice speaks evenly with no pauses; at 0.8 it runs about as long as the Kokoro take the example was sized to.
  story.audio.narration.speed = 0.8;
  await writeFile(path.join(project, "storyboard.json"), JSON.stringify(story, null, 2));
  await cli("voice", project, "--voice", "test");
  await cli("finish", project, "--plan-only", "--music", "synth", "--voice", "test");

  const finish = JSON.parse(await readFile(path.join(project, "finish.json"), "utf8"));
  assert.equal(finish.status, "planned", JSON.stringify(finish.stages.filter((stage) => stage.error).map((stage) => stage.error)));
  assert.ok(existsSync(path.join(project, "PLAYER-MANIFEST.json")));
  const timings = await readTimings(project);
  assert.ok(timings.storyboard, "finish --plan-only records the storyboard stage");
  assert.equal(timings.video, null, "a plan is not the video");
  assert.ok(timings.seconds.storyboard >= 0);
});
