// These offline evaluators run from a LaunchClip checkout. A stale shared
// node_modules symlink may point @launchclip/core at a *different* checkout
// even with the same lockfile/version, causing rendered diagnostic cards.
import assert from "node:assert/strict";
import {realpath} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolveModule} from "@launchclip/core/modules.mjs";
import {sceneWindows} from "@launchclip/core/transitions.mjs";

export async function preflightBloodshotComposite(story){
  const actual=await realpath(fileURLToPath(import.meta.resolve("@launchclip/core/catalog-d-clip.mjs")));
  const expected=await realpath(fileURLToPath(new URL("../kit/core/catalog-d-clip.mjs",import.meta.url)));
  assert.equal(actual,expected,"Bloodshot eval must use this checkout's @launchclip/core. Install fresh isolated workspace dependencies (npm ci --ignore-scripts); do not reuse a node_modules symlink to another checkout.");
  // Remotion can catch resolution failures and return a diagnostic tile. Use
  // the same scene windows and strict resolver before spending render time.
  return sceneWindows(story).scenes.map(entry=>resolveModule(entry.scene,story,{end:entry.renderEnd}));
}
