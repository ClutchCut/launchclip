// Cutscenes, dialogue, ads and longer stories (src/game/kinds.js, src/game/pack.js).
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { runCli } from "../src/cli.js";
import { gameStory } from "../src/game/cut.js";
import { chapterText, joinFilms, subtitles } from "../src/game/pack.js";
import { checkGameScript } from "../src/game/script.js";
import { scriptAgainstStory } from "../src/game/story.js";
import { ffmpegMissing, mediaSkip } from "./helpers/media.js";

const EXAMPLE = path.resolve(import.meta.dirname, "../examples/game/long-bell");
const read = async (name) => JSON.parse(await readFile(path.join(EXAMPLE, name), "utf8"));
const line = (id, extra = {}) => ({ id, speaker: "bo", text: "Mind the step.", ...extra });
const action = (id, extra = {}) => ({ id, speaker: null, action: "Bo falls down the well.", seconds: 3, ...extra });
const script = (kind, lines, extra = {}) => ({ schema_version: "launchclip.make-script.v2", medium: "game", kind, tone: "tense", title: "The Well", characters: [{ id: "bo", name: "Bo" }], beats: [{ beat: "setup", lines }], ...extra });
const ids = (doc) => { const { errors, warnings } = checkGameScript(doc); return { errors: errors.map((entry) => entry.id), warnings: warnings.map((entry) => entry.id) }; };

test("a cutscene hands the game back to the player, and need not build", () => {
  const lines = [action("a1"), line("l1"), action("a2"), line("l2", { text: "The key is down there." })];
  assert.deepEqual(ids(script("cutscene", lines, { leads_to: { line: "l2", do: "find the key" } })), { errors: [], warnings: [] });
  assert.deepEqual(ids(script("cutscene", lines)).errors, ["leads-to"]);
  assert.deepEqual(ids(script("cutscene", lines, { leads_to: { line: "l1", do: "find the key" } })).warnings, ["leads-to"]);
  assert.ok(ids(script("cutscene", [line("l1"), line("l2"), line("l3"), line("l4"), line("l5"), action("a1")], { leads_to: { line: "a1", do: "run" } })).errors.includes("visual-hook"));
  assert.ok(ids(script("short", lines)).errors.includes("build"));
  assert.ok(ids(script("opera", lines)).errors.includes("kind"));
});

test("an ad shows somebody playing, and ends on the name", () => {
  const lines = [action("a1"), line("l1"), action("a2")];
  assert.deepEqual(ids(script("ad", lines, { play: ["a1"], name: "a2" })).errors, []);
  assert.deepEqual(ids(script("ad", lines)).errors, ["ad-play", "ad-name"]);
  assert.deepEqual(ids(script("ad", lines, { play: ["l1"], name: "a2" })).errors, ["ad-play"]);
  assert.ok(ids(script("ad", [action("a1", { seconds: 8 }), line("l1"), action("a2")], { play: ["a2"], name: "a2" })).warnings.includes("ad-play"));
});

test("every answer in a talk goes somewhere", async () => {
  const talk = await read("cold-coals/SCRIPT.json");
  assert.deepEqual(ids(talk), { errors: [], warnings: [] });
  assert.deepEqual(scriptAgainstStory(talk, await read("GAME-STORY.json")), { errors: [], warnings: [] });
  const broken = (change) => { const copy = structuredClone(talk); change(copy.beats[0].lines.find((entry) => entry.id === "l2"), copy); return ids(copy).errors; };
  assert.deepEqual(broken((asks) => { asks.choices[0].to = "l99"; }), ["choices"]);
  assert.deepEqual(broken((asks) => { asks.choices.pop(); }), ["choices"]);
  assert.deepEqual(broken((asks) => { asks.choices[0].to = "l2"; }), ["choices"]);
  assert.ok(broken((_asks, copy) => { copy.kind = "cutscene"; }).includes("choices"));
  const story = await read("GAME-STORY.json");
  assert.deepEqual(scriptAgainstStory({ ...talk, kind: "ad" }, story).errors.map((entry) => entry.id), ["film-kind"]);
});

test("a cutscene leaves its words to the game", () => {
  const solved = { fps: 30, duration: 2, shots: [{ id: "s", start: 0, end: 2, seconds: 2, lines: [{ id: "l1" }], cues: [] }] };
  const doc = { format: { width: 1920, height: 1080 } };
  const style = (kind, more = {}) => gameStory({ ...doc, ...more }, solved, script(kind, [])).overlays[0].style;
  assert.equal(style("cutscene"), "none");
  assert.notEqual(style("short"), "none");
  assert.notEqual(style("cutscene", { captions: { position: "low" } }), "none");
  assert.equal(subtitles([{ start: 61.5, end: 63, speaker: "bo", text: "Up." }], { bo: "Bo" }), "WEBVTT\n\n00:01:01.500 --> 00:01:03.000\n<v Bo>Up.\n");
  assert.equal(chapterText([{ title: "One", start: 0 }, { title: "Two", start: 75.4 }]), "0:00 One\n1:15 Two\n");
});

test("a talk is packed for the game", { skip: mediaSkip(ffmpegMissing()) }, async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-game-pack-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, "talk"));
  await cp(path.join(EXAMPLE, "GAME-STORY.json"), path.join(dir, "GAME-STORY.json"));
  for (const name of ["SCRIPT.json", "GAME.json"]) await cp(path.join(EXAMPLE, "cold-coals", name), path.join(dir, "talk", name));
  let out = "";
  const io = { stdout: { write: (text) => { out += text; } }, stderr: { write() {} } };
  await assert.rejects(runCli(["game", "pack", path.join(dir, "talk")], io), /voice the lines first/);
  await runCli(["game", "voice", path.join(dir, "talk"), "--voice", "test"], io);
  out = "";
  await runCli(["game", "pack", path.join(dir, "talk"), "--to", path.join(dir, "game/scenes")], io);
  const pack = JSON.parse(await readFile(JSON.parse(out).file, "utf8"));
  assert.equal(pack.id, "cold-coals");
  assert.equal(pack.leads_to.line, "l6");
  const spoken = pack.lines.filter((entry) => entry.sound);
  assert.equal(spoken.length, 6);
  for (const entry of spoken) {
    assert.ok((await stat(path.join(dir, "game/scenes", entry.sound))).size > 500);
    assert.ok(entry.mouth.length >= Math.floor(entry.seconds * 30) && Math.max(...entry.mouth) > 0.5);
  }
  assert.equal(pack.lines.find((entry) => entry.id === "l2").choices.length, 2);
  assert.equal(pack.video, undefined);
});

test("finished scenes join into one story", { skip: mediaSkip(ffmpegMissing()) }, async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-game-join-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const scene = async (name, seconds, size = "240x426") => {
    await mkdir(path.join(dir, name, "renders"), { recursive: true });
    await promisify(execFile)("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", `color=red:s=${size}:r=30:d=${seconds}`, "-f", "lavfi", "-i", `sine=d=${seconds}`, "-shortest", "-pix_fmt", "yuv420p", path.join(dir, name, "renders/draft.mp4")]);
    return { dir: path.join(dir, name), title: name };
  };
  const films = [await scene("one", 1), await scene("two", 2)];
  const joined = await joinFilms(path.join(dir, "all"), films);
  assert.ok(existsSync(joined.file));
  assert.ok(Math.abs(joined.chapters[1].start - 1) < 0.1 && Math.abs(joined.seconds - 3) < 0.2);
  await assert.rejects(joinFilms(path.join(dir, "all"), [films[0], await scene("wide", 1, "426x240")]), /same format/);
  await assert.rejects(joinFilms(path.join(dir, "all"), [films[0]]), /two or more/);
});
