import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { hasExample } from "../src/studio/examples.js";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";
import { RECIPES_DIR, catalogue, presenterFile, presenterMatte, presenterStatus, withPresenter } from "../src/studio/catalogue.js";
import { PHOTO_SECONDS, PRESENTER_SIZE, makePresenter, resetPresenter } from "../src/studio/presenter.js";
import { startStudio } from "../src/studio/server.js";

const home = async () => ({ LAUNCHCLIP_HOME: await mkdtemp(path.join(os.tmpdir(), "lc-presenter-")) });
// A stand-in for the local model: an oval in the middle of the frame is the person.
const segmenter = { segment: async (_rgb, width, height) => { const alpha = new Uint8Array(width * height); for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) alpha[y * width + x] = ((x / width - 0.5) / 0.3) ** 2 + ((y / height - 0.55) / 0.4) ** 2 < 1 ? 255 : 0; return alpha; }, release: async () => {} };
const probe = (file) => JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height:stream_tags=alpha_mode:format=duration", "-of", "json", file], { encoding: "utf8" }));

test("the presenter cards are the editing styles filmed on a person, and they play live once you have a presenter", async () => {
  const all = await catalogue();
  const formats = all.groups.find((group) => group.id === "formats").items;
  // A card gets you in it when its editing style needs a recording; faceless formats stay the rendered videos.
  const read = async (file) => JSON.parse(await readFile(file, "utf8"));
  const filmed = [];
  for (const item of formats.filter((entry) => !entry.planned)) {
    const recipe = await read(path.join(RECIPES_DIR, item.id, "recipe.json"));
    const needs = (await read(path.join(RECIPES_DIR, "..", "layouts", `${recipe.layout}.json`))).needs;
    assert.equal(Boolean(item.presenterSample), needs.includes("recording"), item.id);
    if (item.presenterSample) filmed.push(item.id);
  }
  assert.ok(filmed.length >= 5 && filmed.includes("myth-cutout"), filmed.join(", "));
  const cutout = formats.find((item) => item.id === "myth-cutout");
  assert.equal(cutout.sample.type, "video", "without a presenter: the rendered example");
  assert.deepEqual([cutout.presenterSample.type, cutout.presenterSample.url, cutout.presenterSample.presenter, cutout.presenterSample.sound], ["frame", "/sample/recipe/myth-cutout.html", true, true]);
  // A presenter card plays the example's sound under you exactly when it has an example video.
  for (const item of formats.filter((entry) => entry.presenterSample)) assert.equal(item.presenterSample.sound, hasExample(item.id), item.id);

  assert.equal(withPresenter(all, { portrait: false }), all);
  const mine = withPresenter(all, { portrait: true }).groups.find((group) => group.id === "formats").items;
  assert.equal(mine.find((item) => item.id === "myth-cutout").sample.url, "/sample/recipe/myth-cutout.html");
  assert.equal(mine.find((item) => item.id === "scale-motion").sample.type, "video");
  assert.equal(cutout.sample.type, "video", "the shared catalogue is not changed");
});

test("a photo becomes a gently moving 9:16 presenter and its cut-out, without the network", { skip: mediaSkip(ffmpegMissing()) }, async () => {
  const env = await home();
  const photo = path.join(env.LAUNCHCLIP_HOME, "me.jpg");
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=640x480", "-frames:v", "1", photo]);
  const made = await makePresenter(photo, "me.jpg", { env, segmenter });
  assert.equal(made.kind, "photo");
  const clip = probe(presenterFile("p", env)), matte = probe(presenterMatte("p", env));
  assert.deepEqual([clip.streams[0].width, clip.streams[0].height], [PRESENTER_SIZE.width, PRESENTER_SIZE.height]);
  assert.deepEqual([matte.streams[0].width, matte.streams[0].height], [PRESENTER_SIZE.width, PRESENTER_SIZE.height]);
  assert.equal(matte.streams[0].tags?.alpha_mode ?? matte.streams[0].tags?.ALPHA_MODE, "1", "the cut-out keeps its alpha");
  assert.ok(Math.abs(Number(clip.format.duration) - PHOTO_SECONDS) < 0.2);
  // The middle of the cut-out is the person; a corner is see-through.
  const pixel = (x, y) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-c:v", "libvpx-vp9", "-i", presenterMatte("p", env), "-frames:v", "1", "-vf", `format=rgba,crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1"]);
  assert.ok(pixel(360, 700)[3] > 200);
  assert.ok(pixel(8, 8)[3] < 40);
  assert.deepEqual(presenterStatus(env), { dir: path.join(env.LAUNCHCLIP_HOME, "studio"), portrait: true, landscape: false, cutout: true });
  await resetPresenter({ env });
  assert.equal(existsSync(presenterFile("p", env)) || existsSync(presenterMatte("p", env)), false);
});

test("a clip is framed 9:16 and cut out frame by frame", { skip: mediaSkip(ffmpegMissing()) }, async () => {
  const env = await home();
  const input = path.join(env.LAUNCHCLIP_HOME, "me.mov");
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=30:duration=1", "-pix_fmt", "yuv420p", "-f", "mov", input]);
  assert.equal((await makePresenter(input, "me.mov", { env, segmenter })).kind, "clip");
  assert.equal(probe(presenterFile("p", env)).streams[0].height, PRESENTER_SIZE.height);
  assert.equal(probe(presenterMatte("p", env)).streams[0].height, PRESENTER_SIZE.height);
  await assert.rejects(makePresenter(input, "notes.txt", { env, segmenter }), { status: 415 });
});

test("the studio takes a presenter upload from its own pages, and resets it", async (t) => {
  const env = await home();
  const workspace = await mkdtemp(path.join(os.tmpdir(), "lc-presenter-ws-"));
  const calls = [];
  // The making itself is tested above; here it only writes the slot.
  const fake = async (_input, name, { env: given }) => { calls.push(name); await mkdir(path.dirname(presenterFile("p", given)), { recursive: true }); await writeFile(presenterFile("p", given), "clip"); await writeFile(presenterMatte("p", given), "matte"); return { kind: "photo", seconds: 0.1 }; };
  const studio = await startStudio(workspace, { port: 0, open: false }, { env, makePresenter: fake });
  t.after(() => studio.close());
  const call = (target, { method = "GET", origin = `http://127.0.0.1:${studio.port}`, body } = {}) => new Promise((resolve, reject) => {
    const request = http.request({ host: "127.0.0.1", port: studio.port, path: target, method, headers: origin ? { Origin: origin } : {} }, (response) => { const chunks = []; response.on("data", (chunk) => chunks.push(chunk)); response.on("end", () => resolve({ status: response.statusCode, json: JSON.parse(Buffer.concat(chunks).toString("utf8") || "null") })); });
    request.on("error", reject);
    request.end(body);
  });
  assert.equal((await call("/api/presenter")).json.portrait, false);
  assert.equal((await call("/api/presenter?name=me.jpg", { method: "POST", origin: "http://evil.example", body: "x" })).status, 403);
  assert.equal((await call("/api/presenter?name=me.exe", { method: "POST", body: "x" })).status, 415);
  assert.equal((await call("/api/presenter?name=me.jpg", { method: "POST", body: "" })).status, 400);
  const saved = await call("/api/presenter?name=me.jpg", { method: "POST", body: Buffer.from("a photo") });
  assert.equal(saved.status, 201);
  assert.deepEqual([saved.json.kind, saved.json.presenter.portrait, saved.json.presenter.cutout], ["photo", true, true]);
  assert.deepEqual(calls, ["me.jpg"]);
  // The catalogue now hands the presenter cards the live page.
  const formats = (await call("/api/catalogue")).json.groups.find((group) => group.id === "formats").items;
  assert.equal(formats.find((item) => item.id === "hidden-cost-talking").sample.type, "frame");
  const reset = await call("/api/presenter", { method: "DELETE" });
  assert.equal(reset.json.presenter.portrait, false);
});
