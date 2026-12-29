// `launchclip game look | script | voice | film | rough | cut <project>`: a film made
// in somebody's own browser game (docs/guide/game-films.md). The project holds
//
//   GAME.json        how to open the game, and its stage file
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
import { cutGame, withHits } from "./cut.js";
import { meant } from "./moves.js";
import { SHOTS_FILE, shotProblems, timeline, quietStretches } from "./shots.js";
import { checkGameScript } from "./script.js";
import { TAKES_FILE, mouthCurve, voiceLines } from "./voice.js";

export const GAME_ACTIONS = Object.freeze(["look", "script", "voice", "film", "rough", "cut"]);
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
  if (action === "script") {
    const report = checkGameScript(await readJson(project, "SCRIPT.json"), { duration: flags.duration ?? null });
    return { stage: "game-script", status: report.ok ? "passed" : "needs-repair", ...report };
  }
  if (action === "voice") {
    const script = await readJson(project, "SCRIPT.json");
    const takes = await voiceLines(project, script, { provider: flags.voice ?? "kokoro", log, ...(adapters.voiceProvider ? { voiceProvider: adapters.voiceProvider } : {}) });
    await writeJson(project, TAKES_FILE, takes);
    return { stage: "game-voice", status: "ready", takes: Object.entries(takes).map(([id, { seconds, speaker, source, file }]) => ({ id, speaker, seconds, source, file })), seconds: Math.round(Object.values(takes).reduce((sum, take) => sum + take.seconds, 0) * 100) / 100 };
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
  const { file, story } = await cutGame(project, { doc, solved: heard, script, takes });
  const small = film.filter((shot) => shot.quality && shot.quality !== "full").map((shot) => shot.id);
  const findings = [...quietStretches(heard), ...(small.length ? [{ id: "not-full-size", shots: small, message: `${small.join(", ")} ${small.length === 1 ? "is" : "are"} filmed small`, fix: `launchclip game film ${target} --shot ${small.join(",")}` }] : [])];
  return { stage: "game-cut", status: findings.length ? "look" : "ready", findings, storyboard: file, duration: solved.duration, scenes: story.scenes.length, next: `launchclip finish ${target}` };
}
