import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { diagnoseInstallation } from "../src/doctor.js";
import { missingPackages, withInstallHint } from "../src/install_check.js";

test("a package.json dependency that is not installed is found, wherever Node would look for it", async () => {
  const root = path.join(await mkdtemp(path.join(os.tmpdir(), "launchclip-install-test-")), "outer", "node_modules", "launchclip");
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, "package.json"), JSON.stringify({ dependencies: { "@fontsource-variable/inter-tight": "5.3.0", gsap: "3.0.0", "left-out": "1.0.0" } }));
  // One beside the package (an npm install), one inside it (a checkout), one nowhere.
  for (const dir of [path.join(root, "..", "@fontsource-variable", "inter-tight"), path.join(root, "node_modules", "gsap")]) { await mkdir(dir, { recursive: true }); await writeFile(path.join(dir, "package.json"), "{}"); }
  assert.deepEqual(missingPackages({ root }), ["left-out"]);
  assert.deepEqual(missingPackages({ root: path.join(root, "nowhere") }), []);
  // This checkout itself has everything package.json lists.
  assert.deepEqual(missingPackages(), []);
});

test("doctor names the packages that are not installed and the command that installs them", async () => {
  const base = { commandAvailable: async () => true, fileAvailable: async () => true, subjectStatus: async () => ({ available: false }), captureStatus: async () => ({ available: true }), comfyuiStatus: async () => ({ available: false }), blenderStatus: async () => ({ available: false }) };
  const report = await diagnoseInstallation({ ...base, missingPackages: () => ["@fontsource-variable/inter-tight", "@fontsource/young-serif"] });
  assert.equal(report.status, "limited");
  assert.deepEqual(report.package.not_installed, ["@fontsource-variable/inter-tight", "@fontsource/young-serif"]);
  assert.match(report.package.fix, /^npm install/);
  assert.ok(report.issues.some((line) => /^2 packages a render needs are not installed \(@fontsource-variable\/inter-tight, @fontsource\/young-serif\)\. Run: npm install/.test(line)), report.issues.join("\n"));
  const fine = await diagnoseInstallation({ ...base, missingPackages: () => [] });
  assert.deepEqual([fine.status, fine.package.not_installed, fine.package.fix], ["ready", [], undefined]);
});

test("a render that stops on a missing package says which, and how to install it", () => {
  const bundler = "Module not found: Error: Can't resolve '@fontsource-variable/inter-tight/files/inter-tight-latin-wght-normal.woff2' in '/repo/kit/remotion'\nresolve '@fontsource-variable/…";
  const said = withInstallHint(bundler);
  assert.match(said, /^the package @fontsource-variable\/inter-tight is not installed, so the video could not be built\. .* Run: npm install/);
  assert.match(said, /\nModule not found: Error: Can't resolve '@fontsource-variable\/inter-tight\/files/);
  assert.match(withInstallHint("Error: Cannot find module 'gsap/dist/gsap.min.js'"), /^the package gsap is not installed/);
  // A file of the project itself, or any other failure, is left as it is.
  for (const other of ["Module not found: Error: Can't resolve './scenes/missing.jsx' in '/repo'", "the encoder exited with code 1", ""]) assert.equal(withInstallHint(other), other);
});
