// A stuck ffmpeg mix is killed and run once more (src/scripts/build-mix.mjs runMixFfmpeg).
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { mixTimeoutMs, runMixFfmpeg } from "../src/scripts/build-mix.mjs";

// A fake ffmpeg that hangs on its first `hangs` calls, then succeeds.
function fakeFfmpeg(t, hangs) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "mix-stall-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const count = path.join(dir, "calls");
  writeFileSync(path.join(dir, "ffmpeg"), `#!/bin/sh\necho x >> "${count}"\n[ "$(wc -l < "${count}")" -le ${hangs} ] && exec sleep 30\nexit 0\n`);
  chmodSync(path.join(dir, "ffmpeg"), 0o755);
  const before = process.env.PATH;
  process.env.PATH = `${dir}${path.delimiter}${before}`;
  t.after(() => { process.env.PATH = before; });
  return () => (existsSync(count) ? readFileSync(count, "utf8").trim().split("\n").length : 0);
}

test("a mix that stalls once is killed and run again", { skip: process.platform === "win32" }, (t) => {
  const calls = fakeFfmpeg(t, 1);
  runMixFfmpeg(["-y", "out.wav"], 500);
  assert.equal(calls(), 2);
});

test("a mix that stalls twice fails with a reason instead of hanging", { skip: process.platform === "win32" }, (t) => {
  const calls = fakeFfmpeg(t, 2);
  assert.throws(() => runMixFfmpeg(["-y", "out.wav"], 500), /stalled twice/);
  assert.equal(calls(), 2);
});

test("the mix limit is three times the video, at least a minute", () => {
  assert.equal(mixTimeoutMs(5), 60000);
  assert.equal(mixTimeoutMs(60), 180000);
  assert.equal(mixTimeoutMs(22.65), 67950);
  assert.ok(Number.isInteger(mixTimeoutMs(22.65)));
});
