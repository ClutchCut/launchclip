// The environment every HyperFrames CLI call runs with (renders, snapshots,
// checks). Imports only node builtins, so src/scripts/build-evidence.mjs and the skills'
// copies of it can use it too.
//
// HyperFrames gives a snapshot's page load PRODUCER_PAGE_NAVIGATION_TIMEOUT_MS
// (10 s by default) to reach DOMContentLoaded. A long composition (an
// 8.5-minute explainer bundles to several MB of HTML) takes longer than that,
// so snapshots, and the evidence and gates built on them, failed with
// "Navigation timeout of 10000 ms exceeded" although the render worked.
// LaunchClip gives the page 3 minutes unless the caller set the variable.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const HYPERFRAMES_NAVIGATION_TIMEOUT_MS = 3 * 60 * 1000;

// HyperFrames kills an ffmpeg frame extraction after FFMPEG_PROCESS_TIMEOUT_MS
// (5 minutes by default) and then renders that video as black, with no error.
// A long 4K recording takes longer than that to decode, so renders give it
// 30 minutes unless the caller set the variable.
export const HYPERFRAMES_FFMPEG_TIMEOUT_MS = 30 * 60 * 1000;

const started = new Map();

/** Whether a browser binary starts: it exists and `--version` prints a version. Cached per process. */
export function browserWorks(file) {
  if (!started.has(file)) {
    const run = existsSync(file) ? spawnSync(file, ["--version"], { encoding: "utf8", timeout: 15000 }) : null;
    started.set(file, run?.status === 0 && /\d+\.\d+/.test(run.stdout ?? ""));
  }
  return started.get(file);
}

/** The chrome-headless-shell builds HyperFrames would pick from: its own cache, then Puppeteer's, newest first. */
export function cachedHeadlessShells(home = os.homedir()) {
  const found = [];
  for (const base of [path.join(home, ".cache", "hyperframes", "chrome", "chrome-headless-shell"), path.join(home, ".cache", "puppeteer", "chrome-headless-shell")]) {
    const list = (dir) => { try { return readdirSync(dir); } catch { return []; } };
    for (const version of list(base).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))) {
      for (const folder of list(path.join(base, version)).filter((name) => name.startsWith("chrome-headless-shell"))) {
        for (const name of ["chrome-headless-shell", "chrome-headless-shell.exe"]) if (existsSync(path.join(base, version, folder, name))) found.push(path.join(base, version, folder, name));
      }
    }
  }
  return found;
}

/**
 * The browser HyperFrames should use. HyperFrames' snapshot takes the first
 * cached build that exists (Puppeteer's cache before its own), even one that
 * cannot start, so LaunchClip names a build that does. A browser the caller
 * pinned must start too. → path | null (no cached build: HyperFrames finds or downloads its own)
 */
export function hyperframesBrowser(env = process.env, { home = os.homedir(), works = browserWorks } = {}) {
  const pinned = ["PRODUCER_HEADLESS_SHELL_PATH", "HYPERFRAMES_BROWSER_PATH"].find((name) => env[name]?.trim());
  if (pinned) {
    const file = env[pinned].trim();
    if (!works(file)) throw new Error(`${pinned}=${file} does not start (\`${file} --version\` fails); point it at a working Chrome or chrome-headless-shell, or unset it`);
    return file;
  }
  const builds = cachedHeadlessShells(home);
  const working = builds.find((file) => works(file));
  if (working || !builds.length) return working ?? null;
  throw new Error(`no cached chrome-headless-shell starts (\`<path> --version\` fails for ${builds.join(", ")}); delete the broken folder${builds.length === 1 ? "" : "s"} and run \`npx hyperframes browser ensure --force\`, or set HYPERFRAMES_BROWSER_PATH to a working Chrome`);
}

/** env with LaunchClip's HyperFrames timeouts and a browser that starts filled in where the caller left them unset. */
export function hyperframesEnv(env = process.env, options = {}) {
  const out = { ...env };
  const browser = hyperframesBrowser(env, options);
  if (browser && !out.PRODUCER_HEADLESS_SHELL_PATH) out.HYPERFRAMES_BROWSER_PATH = browser;
  if (!out.PRODUCER_PAGE_NAVIGATION_TIMEOUT_MS) out.PRODUCER_PAGE_NAVIGATION_TIMEOUT_MS = String(HYPERFRAMES_NAVIGATION_TIMEOUT_MS);
  if (!out.FFMPEG_PROCESS_TIMEOUT_MS) out.FFMPEG_PROCESS_TIMEOUT_MS = String(HYPERFRAMES_FFMPEG_TIMEOUT_MS);
  return out;
}
