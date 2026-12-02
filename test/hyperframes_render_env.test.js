import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { HYPERFRAMES_FFMPEG_TIMEOUT_MS, createHyperframesRenderer, hyperframesRenderEnv } from "../src/renderers/hyperframes.js";
import { HYPERFRAMES_NAVIGATION_TIMEOUT_MS, browserWorks, hyperframesBrowser, hyperframesEnv } from "../src/renderers/hyperframes_env.js";
import { runHyperframes } from "../src/toolchain.js";

test("HyperFrames renders give ffmpeg extraction 30 minutes unless the caller set a timeout", async (t) => {
  assert.equal(hyperframesRenderEnv({ PATH: "/bin" }).FFMPEG_PROCESS_TIMEOUT_MS, String(HYPERFRAMES_FFMPEG_TIMEOUT_MS));
  assert.equal(hyperframesRenderEnv({ FFMPEG_PROCESS_TIMEOUT_MS: "1000" }).FFMPEG_PROCESS_TIMEOUT_MS, "1000");
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-hf-env-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const calls = [];
  const renderer = createHyperframesRenderer({ run: async (command, args, options) => { calls.push(options); return { stdout: "", stderr: "" }; } });
  await renderer.render(dir, path.join(dir, "out.mp4"));
  assert.ok(Number(calls[0].env.FFMPEG_PROCESS_TIMEOUT_MS) >= HYPERFRAMES_FFMPEG_TIMEOUT_MS);
  assert.equal(calls[0].env.PATH, process.env.PATH, "the rest of the environment passes through");
});

test("HyperFrames snapshots and checks give a long composition's page 3 minutes to load unless the caller set a timeout", async (t) => {
  assert.equal(hyperframesEnv({ PATH: "/bin" }).PRODUCER_PAGE_NAVIGATION_TIMEOUT_MS, String(HYPERFRAMES_NAVIGATION_TIMEOUT_MS));
  assert.equal(hyperframesEnv({ PRODUCER_PAGE_NAVIGATION_TIMEOUT_MS: "5000" }).PRODUCER_PAGE_NAVIGATION_TIMEOUT_MS, "5000");
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-hf-env-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const calls = [];
  const run = async (command, args, options) => {
    calls.push({ args, options });
    if (args.includes("--output")) await writeFile(path.join(args[args.indexOf("--output") + 1], "frame-00-at-1.0s.png"), "");
    return { stdout: "{\"ok\":true}", stderr: "" };
  };
  const renderer = createHyperframesRenderer({ run });
  await renderer.still(dir, 1, path.join(dir, "still.png"));
  await renderer.check(dir);
  await runHyperframes(run, ["snapshot", "--at", "1", dir], { cwd: dir });
  assert.equal(calls.length, 4);
  for (const call of calls) assert.equal(call.options.env.PRODUCER_PAGE_NAVIGATION_TIMEOUT_MS, String(HYPERFRAMES_NAVIGATION_TIMEOUT_MS), call.args.join(" "));
});

test("HyperFrames gets a cached headless shell that starts, never a broken one HyperFrames would pick first", { skip: process.platform === "win32" && "shell-script fake browsers" }, async (t) => {
  const home = await mkdtemp(path.join(os.tmpdir(), "launchclip-hf-browser-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const shell = async (cache, version, body) => {
    const folder = path.join(home, ".cache", cache, "chrome-headless-shell", version, "chrome-headless-shell-mac-arm64");
    await mkdir(folder, { recursive: true });
    const file = path.join(folder, "chrome-headless-shell");
    await writeFile(file, `#!/bin/sh\n${body}\n`);
    await chmod(file, 0o755);
    return file;
  };
  assert.equal(hyperframesBrowser({}, { home }), null, "nothing cached: HyperFrames finds or downloads its own");
  // HyperFrames' snapshot reads Puppeteer's cache first, where a broken 121 build sat.
  const broken = await shell("puppeteer", "mac_arm-121.0.6167.85", "exit 137");
  assert.equal(browserWorks(broken), false);
  assert.throws(() => hyperframesBrowser({}, { home }), (error) => error.message.includes(broken) && /npx hyperframes browser ensure --force/.test(error.message));
  const good = await shell(path.join("hyperframes", "chrome"), "mac_arm-152.0.7928.2", "echo 'Google Chrome for Testing 152.0.7928.2'");
  assert.equal(hyperframesEnv({ PATH: "/bin" }, { home }).HYPERFRAMES_BROWSER_PATH, good);
  // A browser the caller pins must start too; the error names the variable and the path.
  assert.throws(() => hyperframesEnv({ HYPERFRAMES_BROWSER_PATH: broken }, { home }), new RegExp(`HYPERFRAMES_BROWSER_PATH=${broken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} does not start`));
  assert.equal(hyperframesEnv({ HYPERFRAMES_BROWSER_PATH: good }, { home }).HYPERFRAMES_BROWSER_PATH, good);
});
