// A checkout or install whose node_modules is older than package.json (a new
// font or library added since the last npm install) fails in the middle of a
// render with the bundler's "Can't resolve …". Both places a person looks say
// which package is missing and the one command that fixes it: `launchclip
// doctor`, and the render's own error.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PACKAGE_ROOT } from "./runtime_paths.js";

/** The dependencies of package.json that no node_modules above the package holds. options: {root, exists} */
export function missingPackages({ root = PACKAGE_ROOT, exists = existsSync } = {}) {
  let wanted;
  try { wanted = Object.keys(JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).dependencies ?? {}); } catch { return []; }
  const found = (name) => {
    // As Node resolves it: this package's node_modules, then each folder above (an npm install puts them beside launchclip).
    for (let dir = root; ; dir = path.dirname(dir)) {
      if (exists(path.join(dir, "node_modules", name, "package.json"))) return true;
      if (dir === path.dirname(dir)) return false;
    }
  };
  return wanted.filter((name) => !found(name));
}

/** How to put it right, for a checkout or for an install. */
export function installCommand(root = PACKAGE_ROOT) {
  return existsSync(path.join(root, ".git")) ? `npm install   (in ${root})` : "npm install -g launchclip@latest   (or npm install launchclip in the project that uses it)";
}

/**
 * A render error that is really a missing package, said plainly; any other
 * message is returned as it is.
 */
export function withInstallHint(message, { root = PACKAGE_ROOT } = {}) {
  const text = String(message ?? "");
  const name = /Can't resolve '((?:@[^/']+\/)?[^/'.][^/']*)/.exec(text)?.[1] ?? /Cannot find (?:module|package) '((?:@[^/']+\/)?[^/'.][^/']*)/.exec(text)?.[1];
  if (!name) return text;
  return `the package ${name} is not installed, so the video could not be built. It was added to LaunchClip after this copy's packages were last installed. Run: ${installCommand(root)}\n${text.split("\n")[0]}`;
}
