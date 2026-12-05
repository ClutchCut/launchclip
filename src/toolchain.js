import { createRequire } from "node:module";
import path from "node:path";
import { hyperframesEnv } from "./renderers/hyperframes_env.js";

const require = createRequire(import.meta.url);
const HYPERFRAMES_PACKAGE = require("hyperframes/package.json");
// 0.8 exports only ./api, so the CLI is found through the package's bin.
const HYPERFRAMES_CLI = path.join(path.dirname(require.resolve("hyperframes/package.json")), HYPERFRAMES_PACKAGE.bin.hyperframes);

export function hyperframesInvocation(args = []) {
  return {
    command: process.execPath,
    args: [HYPERFRAMES_CLI, ...args],
    display: ["hyperframes", ...args]
  };
}

export function runHyperframes(run, args = [], options = {}) {
  const invocation = hyperframesInvocation(args);
  return run(invocation.command, invocation.args, { env: hyperframesEnv(), ...options });
}

export function hyperframesToolInfo() {
  return {
    version: HYPERFRAMES_PACKAGE.version,
    cli: HYPERFRAMES_CLI
  };
}
