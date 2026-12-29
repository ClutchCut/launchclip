// The story every film in a game shares (src/game/story.js, GAME-STORY.json).
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { DEFAULT_BRAND } from "@launchclip/core/default-brand.mjs";
import { runCli } from "../src/cli.js";
import { checkGameScript } from "../src/game/script.js";
import { shotProblems } from "../src/game/shots.js";
import { castFromStory, scriptAgainstStory, storyBrand, storyPage, storyProblems } from "../src/game/story.js";

const EXAMPLE = path.resolve(import.meta.dirname, "../examples/game/last-stop");
const read = async (name) => JSON.parse(await readFile(path.join(EXAMPLE, name), "utf8"));
const STAGE = { actors: [{ id: "bus" }, { id: "tortoise" }], places: [{ id: "road" }], cues: [] };

test("the example's story holds, and each gap is named", async () => {
  const story = await read("GAME-STORY.json");
  assert.deepEqual(storyProblems(story, { stage: STAGE }), []);
  const found = (change) => { const copy = structuredClone(story); change(copy); return storyProblems(copy, { stage: STAGE }).join("\n"); };
  assert.match(found((copy) => { copy.trouble = ""; }), /trouble is empty/);
  assert.match(found((copy) => { copy.cast[0].id = "ghost"; }), /ghost is not in the game/);
  assert.match(found((copy) => { copy.cast[1].flaw = " "; }), /tortoise\.flaw is empty/);
  assert.match(found((copy) => { copy.cast[1].sounds_like = ["No."]; }), /two or more lines/);
  assert.match(found((copy) => { copy.cast[1].sounds_like[0] = "Do help me."; }), /never says "help"/);
  assert.match(found((copy) => { copy.cast[1].voice = copy.cast[0].voice; }), /have the same voice/);
  assert.match(found((copy) => { copy.cast[1].speech = copy.cast[0].speech; }), /talks exactly like bus/);
  assert.match(found((copy) => { copy.returns = []; }), /returns is empty/);
  assert.match(found((copy) => { copy.films[0].leads = ["driver"]; }), /led by "driver"/);
  assert.match(found((copy) => { copy.films = copy.films.slice(0, 3); }), /does not give enough films: there are 3/);
  assert.match(found((copy) => { copy.look.palette.bg = "black"; }), /must be a colour/);
});

test("a script is held to the people the story describes", async () => {
  const story = await read("GAME-STORY.json");
  const script = await read("film/SCRIPT.json");
  assert.deepEqual(checkGameScript(script, { duration: 17 }).errors, []);
  assert.deepEqual(shotProblems(await read("film/GAME-SHOTS.json"), { script }), []);
  assert.deepEqual(scriptAgainstStory(script, story), { errors: [], warnings: [] });
  const ids = (change) => { const copy = structuredClone(script); change(copy); const found = scriptAgainstStory(copy, story); return [...found.errors, ...found.warnings].map((entry) => entry.id); };
  assert.deepEqual(ids((copy) => { copy.beats[0].lines.find((line) => line.id === "l1").text = "Hurry up!"; }), ["out-of-character"]);
  assert.deepEqual(ids((copy) => { copy.characters[0].voice = "bm_george"; }), ["voice-changed"]);
  assert.deepEqual(ids((copy) => { copy.film = "sequel"; }), ["film-unknown"]);
  assert.deepEqual(ids((copy) => { copy.characters.push({ id: "driver" }); }), ["not-in-story"]);
});

test("voices and colours come from the story", async () => {
  const story = await read("GAME-STORY.json");
  const cast = castFromStory({ characters: [{ id: "tortoise" }, { id: "bus", speed: 1.1 }, { id: "driver" }] }, story).characters;
  assert.equal(cast[0].voice, story.cast[1].voice);
  assert.equal(cast[0].speed, story.cast[1].speed);
  assert.equal(cast[1].speed, 1.1);
  assert.deepEqual(cast[2], { id: "driver" });
  assert.equal(storyBrand(story, DEFAULT_BRAND).colors.primary, story.look.palette.primary);
  assert.equal(storyBrand({ look: {} }, DEFAULT_BRAND), null);
  assert.deepEqual(castFromStory({ characters: [{ id: "bo" }] }, undefined).characters, [{ id: "bo" }]);
});

test("game story writes the page, and game script reads the story GAME.json names", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-game-story-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  t.after(() => { process.exitCode = 0; });
  await mkdir(path.join(dir, "film"));
  for (const name of ["GAME-STORY.json", "film/GAME.json", "film/SCRIPT.json"]) await cp(path.join(EXAMPLE, name), path.join(dir, name));
  let out = "";
  const io = { stdout: { write: (text) => { out += text; } }, stderr: { write() {} } };
  await runCli(["game", "story", path.join(dir, "film")], io);
  const report = JSON.parse(out);
  assert.equal(report.status, "passed");
  assert.match(report.note, /not been looked at/);
  const page = await readFile(report.page, "utf8");
  assert.equal(page, storyPage(await read("GAME-STORY.json")));
  assert.match(page, /please correct it/);
  const script = await read("film/SCRIPT.json");
  script.beats[0].lines.find((line) => line.id === "l1").text = "We're closed.";
  await writeFile(path.join(dir, "film/SCRIPT.json"), JSON.stringify(script));
  out = "";
  await runCli(["game", "script", path.join(dir, "film")], io);
  assert.equal(JSON.parse(out).status, "needs-repair");
  await rm(path.join(dir, "GAME-STORY.json"));
  await assert.rejects(runCli(["game", "script", path.join(dir, "film")], io), /GAME-STORY\.json is missing/);
});
