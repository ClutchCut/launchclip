import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { AMBIENCE_BEDS, MUSIC_GENRES, SFX_FAMILY_NAMES, SOUND_PALETTES } from "@launchclip/core/sound/options.mjs";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";
import { runCli } from "../src/cli.js";
import { PALETTE_PHRASE, catalogue, soundCommand } from "../src/studio/catalogue.js";
import { FLAGS_FILE, FLAGS_SCHEMA, formatFlags, readFlags, setFlag } from "../src/studio/flags.js";
import { startStudio } from "../src/studio/server.js";
import { FAMILY_CLAIMS, checkSound, describeShape, soundShape, toMono } from "../src/studio/sound_facts.js";

const RATE = 48000;
const tone = (seconds, hz, gain = 0.5) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => gain * Math.sin((2 * Math.PI * (typeof hz === "function" ? hz(i / RATE) : hz * (i / RATE)))));
const silence = (seconds) => new Float32Array(Math.round(seconds * RATE));
const join = (...parts) => { const out = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0)); let at = 0; for (const part of parts) { out.set(part, at); at += part.length; } return out; };
const click = () => Float32Array.from({ length: 480 }, (_, i) => 0.8 * Math.sin(2 * Math.PI * 3000 * (i / RATE)) * Math.exp(-i / 60));
let seed = 7;
const noise = (seconds, gain = 0.3) => Float32Array.from({ length: Math.round(seconds * RATE) }, () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return gain * (seed / 0x3fffffff - 1); });

function request(port, target, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const call = http.request({ host: "127.0.0.1", port, path: target, method, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => { const raw = Buffer.concat(chunks); let json = null; try { json = JSON.parse(raw.toString("utf8")); } catch { /* a file */ } resolve({ status: response.statusCode, raw, json }); });
    });
    call.on("error", reject);
    call.end(body);
  });
}

test("every sound id has its own preview command, and the card's address names that id", async () => {
  const ids = { sfx: SFX_FAMILY_NAMES, palette: SOUND_PALETTES, ambience: AMBIENCE_BEDS, music: MUSIC_GENRES };
  const seen = new Map();
  for (const [kind, list] of Object.entries(ids)) for (const id of list) {
    const command = soundCommand(kind, id);
    // The id is in the arguments, so the kit is asked for this sound and no other.
    assert.ok(command.args.includes(id), `${kind}/${id}`);
    const key = JSON.stringify(command);
    assert.equal(seen.get(key), undefined, `${kind}/${id} is made the same way as ${seen.get(key)}`);
    seen.set(key, `${kind}/${id}`);
  }
  assert.deepEqual(soundCommand("sfx", "snap"), { args: ["--only", "snap"], files: ["sfx/snap.wav"] });
  assert.deepEqual(soundCommand("palette", "glassy").files, PALETTE_PHRASE.map((family) => `sfx/${family}.wav`));
  assert.throws(() => soundCommand("nope", "x"), /no such sound/);

  const sound = (await catalogue()).groups.find((group) => group.id === "sound").items;
  assert.equal(sound.length, Object.values(ids).flat().length);
  const order = Object.entries(ids).flatMap(([kind, list]) => list.map((id) => `/sample/${kind}/${id}.wav`));
  if (!ffmpegMissing()) assert.deepEqual(sound.map((item) => item.sample.url), order);
  assert.deepEqual(sound.map((item) => item.id), Object.values(ids).flat());
  // An effect family's text is when to use it, and says so.
  assert.match(sound[0].description, /^Use for: /);
});

test("soundShape measures what a sound does", () => {
  const two = soundShape(join(click(), silence(0.05), click(), silence(0.1)));
  assert.equal(Math.max(two.onsets, two.clicks), 2);
  assert.ok(two.attack_ms <= 15 && two.high >= 0.5, JSON.stringify(two));

  const rising = soundShape(tone(1.2, (t) => 200 * t + 250 * t * t));
  assert.ok(rising.pitch_change >= 1.5 && rising.pitched >= 0.5, JSON.stringify(rising));
  assert.match(describeShape(rising), /pitch rises/);
  const falling = soundShape(tone(1.2, (t) => 800 * t - 250 * t * t));
  assert.ok(falling.pitch_change <= 0.7, JSON.stringify(falling));

  const low = soundShape(join(tone(0.5, 70), silence(0.1)));
  assert.ok(low.low >= 0.9 && low.onsets === 1, JSON.stringify(low));
  assert.match(describeShape(low), /one hit · low/);
  const hiss = soundShape(noise(0.5));
  assert.ok(hiss.noisy >= 0.2 && hiss.pitched < 0.2, JSON.stringify(hiss));
  assert.match(describeShape(hiss), /noise/);

  const five = soundShape(join(...Array.from({ length: 5 }, () => join(tone(0.06, 900), silence(0.14)))));
  assert.equal(five.onsets, 5);
  assert.ok(five.onset_evenness <= 0.1, JSON.stringify(five));

  assert.deepEqual(soundShape(silence(0.3)), { duration: 0.3, active: 0, onsets: 0, silent: true });
  assert.equal(describeShape(soundShape(silence(0.3))), "silent");
  // Left and right in opposite phase cancel when mixed; the left is measured instead.
  const left = tone(0.2, 440), right = left.map((value) => -value);
  assert.equal(toMono([left, right]), left);
  assert.notEqual(toMono([left, left]), left);
  assert.equal(toMono([left]), left);
});

test("checkSound says where a sound contradicts its label", () => {
  assert.deepEqual(Object.keys(FAMILY_CLAIMS).sort(), [...SFX_FAMILY_NAMES].sort());
  const swell = (samples, from, to) => samples.map((value, i) => value * (from + (to - from) * (i / samples.length)));
  const rise = soundShape(swell(tone(1.2, (t) => 200 * t + 250 * t * t), 0.1, 1));
  assert.deepEqual(checkSound("sfx", "riser", rise).problems, []);
  const fall = checkSound("sfx", "riser", soundShape(swell(tone(1.2, (t) => 800 * t - 250 * t * t), 1, 0.1)));
  assert.ok(fall.problems.some((problem) => /^should rise, but/.test(problem)) && fall.problems.some((problem) => /^should end at its loudest, but/.test(problem)), fall.problems.join(" | "));
  assert.ok(checkSound("sfx", "thud", soundShape(join(click(), silence(0.05)))).problems.some((problem) => /^should be low and heavy/.test(problem)));
  assert.ok(checkSound("sfx", "tick", soundShape(join(tone(0.6, 80), silence(0.1)))).problems.length >= 2);
  assert.deepEqual(checkSound("sfx", "tally", soundShape(join(...Array.from({ length: 5 }, () => join(tone(0.06, 900), silence(0.14)))))).problems, []);
  assert.deepEqual(checkSound("ambience", "room-tone", soundShape(silence(1))).problems, ["is silent"]);
  assert.ok(checkSound("ambience", "rain", soundShape(join(noise(1), silence(1), noise(2.5)))).problems.some((problem) => /^should be continuous/.test(problem)));
});

test("flags: one per piece, kept in the workspace, read back by launchclip notes flags", async (t) => {
  const workspace = await mkdtemp(path.join(os.tmpdir(), "launchclip-flags-"));
  assert.deepEqual(await readFlags(workspace), { schema: FLAGS_SCHEMA, flags: [] });
  await setFlag(workspace, { piece: "sfx/snap", verdict: "wrong", note: " a click, not a snap ", measured: "520 ms · one hit" }, { now: new Date("2026-11-29T00:00:00Z") });
  await setFlag(workspace, { piece: "sfx/whoosh", verdict: "right" });
  await setFlag(workspace, { piece: "sfx/snap", verdict: "wrong", note: "a soft bloop" });
  const saved = JSON.parse(await readFile(path.join(workspace, FLAGS_FILE), "utf8"));
  assert.deepEqual(saved.flags.map((flag) => [flag.piece, flag.verdict, flag.note]), [["sfx/snap", "wrong", "a soft bloop"], ["sfx/whoosh", "right", ""]]);
  assert.equal(await setFlag(workspace, { piece: "sfx/whoosh", verdict: null }), null);
  for (const bad of [{ piece: "../x", verdict: "wrong" }, { piece: "sfx/snap", verdict: "maybe" }, { piece: "sfx/snap", verdict: "wrong", note: "x".repeat(301) }, { verdict: "wrong" }]) await assert.rejects(setFlag(workspace, bad), undefined, JSON.stringify(bad).slice(0, 50));
  assert.equal(formatFlags([]), "Nothing in the gallery has been flagged.\n");
  let out = "";
  await runCli(["notes", "flags", workspace], { stdout: { write: (text) => { out += text; } } });
  assert.equal(out, "1 flagged as wrong\n[wrong] sfx/snap: a soft bloop\n");

  // The page writes flags through the server, which takes them from its own pages only.
  const studio = await startStudio(workspace, { port: 0, open: false });
  t.after(() => studio.close());
  const post = (origin, body) => request(studio.port, "/api/flags", { method: "POST", headers: { ...(origin ? { Origin: origin } : {}), "Content-Type": "application/json" }, body: JSON.stringify(body) });
  assert.equal((await post(null, { piece: "sfx/tick", verdict: "wrong" })).status, 403);
  assert.equal((await post("http://evil.example", { piece: "sfx/tick", verdict: "wrong" })).status, 403);
  const ok = await post(`http://127.0.0.1:${studio.port}`, { piece: "sfx/tick", verdict: "wrong", note: "too long" });
  assert.deepEqual([ok.status, ok.json.flag.piece, ok.json.flag.note], [200, "sfx/tick", "too long"]);
  assert.equal((await post(`http://127.0.0.1:${studio.port}`, { piece: "sfx/../../etc", verdict: "wrong" })).status, 400);
  assert.deepEqual((await request(studio.port, "/api/flags")).json.flags.map((flag) => flag.piece), ["sfx/snap", "sfx/tick"]);
  assert.equal((await request(studio.port, "/api/sound?kind=nope&id=x")).status, 404);
  assert.equal((await request(studio.port, "/api/sound?kind=sfx&id=..%2Fx")).status, 404);
});

test("the audio a sound card plays is the audio the kit makes for that id", { skip: mediaSkip(ffmpegMissing()) }, async (t) => {
  const workspace = await mkdtemp(path.join(os.tmpdir(), "launchclip-sound-"));
  const studio = await startStudio(workspace, { port: 0, open: false });
  t.after(() => studio.close());
  const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
  // The reference: the kit script run once for every family, and once per bed, outside the studio.
  const reference = await mkdtemp(path.join(os.tmpdir(), "launchclip-sound-ref-"));
  const kit = path.resolve("src/scripts/synth-audio-kit.mjs");
  await promisify(execFile)(process.execPath, [kit, reference, "--only", SFX_FAMILY_NAMES.join(",")], { maxBuffer: 1 << 26 });
  const beds = ["rain", "office"];
  for (const bed of beds) await promisify(execFile)(process.execPath, [kit, path.join(reference, bed), "--only", "click", "--ambience", bed], { maxBuffer: 1 << 26 });

  const served = new Map();
  for (const family of SFX_FAMILY_NAMES) {
    const response = await request(studio.port, `/sample/sfx/${family}.wav`);
    assert.equal(response.status, 200, family);
    assert.equal(sha(response.raw), sha(await readFile(path.join(reference, "sfx", `${family}.wav`))), `sfx/${family} is not the kit's ${family}`);
    served.set(`sfx/${family}`, sha(response.raw));
  }
  for (const bed of beds) {
    const response = await request(studio.port, `/sample/ambience/${bed}.wav`);
    assert.equal(sha(response.raw), sha(await readFile(path.join(reference, bed, "ambience", `${bed}.wav`))), `ambience/${bed}`);
    served.set(`ambience/${bed}`, sha(response.raw));
  }
  // A palette's preview is its own (music is left out: its render is not the same bytes twice).
  for (const palette of ["glassy", "cinematic"]) served.set(`palette/${palette}`, sha((await request(studio.port, `/sample/palette/${palette}.wav`)).raw));
  assert.equal(new Set(served.values()).size, served.size, "two ids play the same audio");

  // And the measured facts are of that sound.
  const facts = (await request(studio.port, "/api/sound?kind=sfx&id=tick")).json;
  assert.deepEqual([facts.kind, facts.id], ["sfx", "tick"]);
  assert.ok(facts.shape.duration < 0.3 && /bright/.test(facts.says), facts.says);
  assert.deepEqual((await request(studio.port, "/api/sound?kind=sfx&id=riser")).json.problems, []);
});
