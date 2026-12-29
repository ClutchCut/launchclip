// `launchclip game look | story | script | voice | film | rough | cut | pack | join <project>`: a film made
// in somebody's own browser game (docs/guide/game-films.md). The project holds
//
//   GAME.json        how to open the game, and its stage file
//   GAME-STORY.json  the world and the people, shared by every film (GAME.json "story" says where it is)
//   SCRIPT.json      the script: speakers, silent lines, what it builds
//   voice/           lines the person recorded themselves (optional)
//   GAME-SHOTS.json  the shots: places, marks, cameras, cues
//   shots/           shots written by hand (byhand.js)
//   assets/          the takes, the filmed shots
//   qa/game/         what was found: LOOK.json, TAKES.json, TIMELINE.json, FILM.json, a sheet per shot
//
// Nothing here calls a model or a paid service unless --voice names one.
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_BRAND } from "@launchclip/core/default-brand.mjs";
import { cutGame, withHits } from "./cut.js";
import { meant } from "./moves.js";
import { joinFilms, packGame } from "./pack.js";
import { SHOTS_FILE, shotProblems, timeline, quietStretches } from "./shots.js";
import { GAME_FILE } from "./stage.js";
import { STORY_FILE, castFromStory, scriptAgainstStory, storyBrand, storyPage, storyProblems } from "./story.js";
import { checkGameScript } from "./script.js";
import { TAKES_FILE, mouthCurve, voiceLines } from "./voice.js";

export const GAME_ACTIONS = Object.freeze(["look", "story", "script", "voice", "film", "rough", "cut", "pack", "join"]);
const LOOK_FILE = "qa/game/LOOK.json";
export const TIMELINE_FILE = "qa/game/TIMELINE.json";
const FILM_FILE = "qa/game/FILM.json";

async function readJson(project, name, hint) {
  const file = path.join(project, name);
  if (!existsSync(file)) throw new Error(`${file} is missing${hint ? `: ${hint}` : ""}`);
  try { return JSON.parse(await readFile(file, "utf8")); } catch (error) { throw new Error(`${file} is not readable JSON: ${error.message}`); }
}
async function writeJson(project, name, value) {
  const file = path.join(project, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
}
const optional = async (project, name) => (existsSync(path.join(project, name)) ? readJson(project, name) : null);

/** The game's story, from where GAME.json says it is or from the project itself. → {story, file} or null */
async function readStory(project, { required = false } = {}) {
  const game = await optional(project, GAME_FILE);
  const file = path.resolve(project, game?.story ?? STORY_FILE);
  if (!existsSync(file)) {
    if (game?.story || required) throw new Error(`${file} is missing: write down the world, the people and the films worth making (references/game-stories.md)`);
    return null;
  }
  try { return { story: JSON.parse(await readFile(file, "utf8")), file }; } catch (error) { throw new Error(`${file} is not readable JSON: ${error.message}`); }
}

async function planned(project) {
  const script = await readJson(project, "SCRIPT.json");
  const doc = await readJson(project, SHOTS_FILE, "write the shot list first");
  const look = await optional(project, LOOK_FILE);
  const problems = shotProblems(doc, { script, stage: look?.stage ?? null });
  if (problems.length) throw new Error(`${SHOTS_FILE} has ${problems.length} problem${problems.length === 1 ? "" : "s"}:\n- ${problems.join("\n- ")}`);
  const takes = script.beats.some((beat) => beat.lines.some((line) => line.speaker)) ? await readJson(project, TAKES_FILE, `voice the lines first: launchclip game voice ${project}`) : {};
  const solved = timeline(doc, takes);
  // Solved numbers, so anything else that can draw a scene can read the same film.
  await writeJson(project, TIMELINE_FILE, solved);
  return { script, doc, takes, solved };
}

export async function runGameCommand(action, target, flags = {}, { log = () => {}, ...adapters } = {}) {
  if (!GAME_ACTIONS.includes(action)) throw new Error(`${action ? `Unknown game action: ${action}` : "Missing game action"}; use ${GAME_ACTIONS.join(", ")}`);
  if (!target) throw new Error(`launchclip game ${action} needs the project folder`);
  const project = path.resolve(target);

  if (action === "look") {
    const { lookAtGame } = await import("./film.js");
    const look = await lookAtGame(project, { log, ...adapters });
    await writeJson(project, LOOK_FILE, look);
    return { stage: "game-look", status: "ready", ...look, next: `look at the pictures in ${path.join(target, "qa", "game", "look")}, then write SCRIPT.json with these characters` };
  }
  if (action === "story") {
    const { story, file } = await readStory(project, { required: true });
    const look = await optional(project, LOOK_FILE);
    const problems = storyProblems(story, { stage: look?.stage ?? null });
    const page = path.join(project, "qa", "game", "STORY.md");
    if (!problems.length) { await mkdir(path.dirname(page), { recursive: true }); await writeFile(page, storyPage(story)); }
    return { stage: "game-story", status: problems.length ? "needs-repair" : "passed", file, problems, ...(look ? {} : { note: "the game has not been looked at yet, so nobody checked that the leads are in it: launchclip game look" }), ...(problems.length ? {} : { page, films: story.films.map(({ id, kind, tone, idea }) => ({ id, kind, tone, idea })), next: "show the person this page and take their corrections, then write SCRIPT.json for one of the films" }) };
  }
  if (action === "script") {
    const script = await readJson(project, "SCRIPT.json");
    const report = checkGameScript(script, { duration: flags.duration ?? null });
    const known = await readStory(project);
    if (known) {
      const { errors, warnings } = scriptAgainstStory(script, known.story);
      report.errors.push(...errors);
      report.warnings.push(...warnings);
      report.ok = report.errors.length === 0;
    }
    return { stage: "game-script", status: report.ok ? "passed" : "needs-repair", ...report };
  }
  if (action === "voice") {
    const script = castFromStory(await readJson(project, "SCRIPT.json"), (await readStory(project))?.story);
    const takes = await voiceLines(project, script, { provider: flags.voice ?? "kokoro", log, ...(adapters.voiceProvider ? { voiceProvider: adapters.voiceProvider } : {}) });
    await writeJson(project, TAKES_FILE, takes);
    return { stage: "game-voice", status: "ready", takes: Object.entries(takes).map(([id, { seconds, speaker, source, file }]) => ({ id, speaker, seconds, source, file })), seconds: Math.round(Object.values(takes).reduce((sum, take) => sum + take.seconds, 0) * 100) / 100 };
  }

  if (action === "pack") {
    const script = castFromStory(await readJson(project, "SCRIPT.json"), (await readStory(project))?.story);
    const out = path.resolve(typeof flags.to === "string" ? flags.to : path.join(project, "pack"));
    const { file, pack } = await packGame(project, { script, takes: await readJson(project, TAKES_FILE, `voice the lines first: launchclip game voice ${project}`), narration: await optional(project, "NARRATION.json"), out });
    return { stage: "game-pack", status: "ready", file, kind: pack.kind, lines: pack.lines.filter((line) => line.sound).length, video: pack.video ?? null, captions: pack.captions ?? null };
  }
  if (action === "join") {
    const dirs = typeof flags.films === "string" ? flags.films.split(",").map((dir) => dir.trim()).filter(Boolean) : [];
    const films = [];
    for (const dir of dirs) { const at = path.resolve(project, dir); films.push({ dir: at, title: (await readJson(at, "SCRIPT.json")).title }); }
    return { stage: "game-join", status: "ready", ...await joinFilms(project, films) };
  }

  const { script, doc, takes, solved } = await planned(project);
  if (action === "film") {
    const { filmTimeline } = await import("./film.js");
    const only = typeof flags.shot === "string" ? new Set(flags.shot.split(",").map((id) => id.trim()).filter(Boolean)) : null;
    for (const id of only ?? []) if (!solved.shots.some((shot) => shot.id === id)) throw new Error(`there is no shot "${id}" (${solved.shots.map((shot) => shot.id).join(", ")})`);
    const workers = flags.workers === undefined ? 1 : Number(flags.workers);
    if (!(Number.isInteger(workers) && workers >= 1 && workers <= 8)) throw new Error(`--workers must be a whole number from 1 to 8; got ${flags.workers}`);
    const voices = {};
    for (const [id, take] of Object.entries(takes)) voices[id] = { speaker: take.speaker, mouth: await mouthCurve(path.join(project, take.file), solved.fps) };
    const filmed = await filmTimeline(project, solved, { format: doc.format, voices, only, draft: Boolean(flags.draft), rough: Boolean(flags.rough), smooth: Boolean(flags.smooth), workers, log, ...adapters });
    const before = await optional(project, FILM_FILE);
    const shots = solved.shots.map((shot) => filmed.shots.find((entry) => entry.id === shot.id) ?? before?.shots?.find((entry) => entry.id === shot.id)).filter(Boolean);
    const findings = shots.flatMap((shot) => shot.findings ?? []);
    await writeJson(project, FILM_FILE, { duration: solved.duration, shots, errors: filmed.errors });
    return { stage: "game-film", status: findings.length ? "look" : "ready", duration: solved.duration, filmed: filmed.shots.map(({ id, seconds, sheet, ms_per_frame }) => ({ id, seconds, sheet, ms_per_frame })), findings, page_errors: filmed.errors, next: `look at each sheet in ${path.join(target, "qa", "game")}, refilm what is wrong with --shot <id>, then: launchclip game ${flags.rough ? "rough" : "cut"} ${target}` };
  }
  const film = (await optional(project, FILM_FILE))?.shots ?? [];
  const heard = withHits(solved, film);
  if (action === "rough") {
    const { roughCut } = await import("./rough.js");
    return { stage: "game-rough", status: "ready", duration: solved.duration, ...await roughCut(project, { solved: heard, takes }), next: "show rough.mp4 to the person it is for and change what they say; WATCH.md and the sheets find what is unclear, not whether it is good. Then look at the movement with game film --rough --smooth, before full size" };
  }
  const broken = film.flatMap((shot) => (shot.findings ?? []).filter((entry) => entry.serious && !meant(solved.shots.find(({ id }) => id === shot.id) ?? {}, entry.at)));
  if (broken.length) throw new Error(`the movement is broken in ${broken.length} place${broken.length === 1 ? "" : "s"}:\n${broken.map((entry) => `- ${entry.shot}: ${entry.message} (${entry.strip}). ${entry.fix}`).join("\n")}`);
  const { file, story } = await cutGame(project, { doc, solved: heard, script, takes, brand: storyBrand((await readStory(project))?.story, DEFAULT_BRAND) });
  const small = film.filter((shot) => shot.quality && shot.quality !== "full").map((shot) => shot.id);
  const findings = [...quietStretches(heard), ...(small.length ? [{ id: "not-full-size", shots: small, message: `${small.join(", ")} ${small.length === 1 ? "is" : "are"} filmed small`, fix: `launchclip game film ${target} --shot ${small.join(",")}` }] : [])];
  return { stage: "game-cut", status: findings.length ? "look" : "ready", findings, storyboard: file, duration: solved.duration, scenes: story.scenes.length, next: `launchclip finish ${target}` };
}
