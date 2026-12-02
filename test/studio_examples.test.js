import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { exampleVideo, examplesDir, hasExample, readExamples } from "../src/studio/examples.js";

const body = Buffer.from("not really a video");
const manifest = (extra = {}) => ({ release: "examples-test", base: "https://example.invalid/releases/download/examples-test/", videos: { "no-such-local": { file: "no-such-local.mp4", bytes: body.length, sha256: createHash("sha256").update(body).digest("hex"), ...extra } } });
const ok = (calls) => async (url) => { calls.push(String(url)); return new Response(body); };

test("an example video is fetched once, checked against examples.json and kept", async () => {
  const env = { LAUNCHCLIP_HOME: await mkdtemp(path.join(os.tmpdir(), "examples-")) };
  const calls = [];
  const [a, b] = await Promise.all([exampleVideo("no-such-local", { env, manifest: manifest(), fetchImpl: ok(calls) }), exampleVideo("no-such-local", { env, manifest: manifest(), fetchImpl: ok(calls) })]);
  assert.equal(a, path.join(examplesDir("examples-test", env), "no-such-local.mp4"));
  assert.equal(b, a);
  assert.deepEqual(calls, ["https://example.invalid/releases/download/examples-test/no-such-local.mp4"], "two cards at once fetch it once");
  assert.deepEqual(await readFile(a), body);
  assert.equal(await exampleVideo("no-such-local", { env, manifest: manifest(), fetchImpl: ok(calls) }), a);
  assert.equal(calls.length, 1, "kept: not fetched again");
});

test("a download that does not match, a failed one, or an unknown id gives no video", async () => {
  const env = { LAUNCHCLIP_HOME: await mkdtemp(path.join(os.tmpdir(), "examples-")) };
  assert.equal(await exampleVideo("no-such-local", { env, manifest: manifest({ sha256: "0".repeat(64) }), fetchImpl: ok([]) }), null);
  await assert.rejects(stat(path.join(examplesDir("examples-test", env), "no-such-local.mp4")), "nothing kept");
  assert.equal(await exampleVideo("no-such-local", { env, manifest: manifest(), fetchImpl: async () => new Response("", { status: 404 }) }), null);
  assert.equal(await exampleVideo("../etc", { env, manifest: manifest(), fetchImpl: ok([]) }), null);
  assert.equal(await exampleVideo("absent", { env, manifest: manifest(), fetchImpl: ok([]) }), null);
});

test("every starter recipe has a published example, and npm ships none of the videos", async () => {
  const { videos, base } = readExamples();
  assert.match(base, /^https:\/\/github\.com\/ClutchCut\/launchclip\/releases\/download\//);
  for (const [id, entry] of Object.entries(videos)) {
    assert.ok(hasExample(id), id);
    assert.match(entry.sha256, /^[0-9a-f]{64}$/, id);
    assert.ok(entry.bytes > 100_000 && entry.bytes < 6_000_000, `${id}: ${entry.bytes} bytes`);
  }
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(pkg.files.includes("!kit/recipes/*/example.mp4"));
});
