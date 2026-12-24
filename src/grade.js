import { execFile } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { GRADE_CUBE_SIZE, cubeText, gradeContrastLosses, mixCube, parseCube, presetCube, resolveGrade } from "@launchclip/core/grade.mjs";

const execFileAsync = promisify(execFile);

// The colour grade over a finished render (story.grade; kit/core/grade.mjs):
// the cube, strength mixed in, is written next to the finish state and the
// video goes once through ffmpeg lut3d. Both renderers' output takes the
// same pass, so the grade matches by construction.
//
// A track-0 scene's own grade (scene.grade, same shape: a kit's
// grade-<class>.cube for that scene's light class) replaces story.grade for
// the scene's window: each cube is one lut3d filter enabled for its window.

export const GRADE_CUBE_FILE = ".launchclip/finish/grade.cube";

/** The story's cube (preset or the user's .cube, strength mixed in; `value` overrides story.grade), or null. Throws on an unreadable .cube. */
export async function storyGradeCube(project, story, value = story?.grade) {
  const grade = resolveGrade(story, value);
  if (!grade) return null;
  const cube = grade.cube ? parseCube(await readFile(path.resolve(project, grade.cube), "utf8").catch(() => { throw new Error(`grade.cube not found: ${grade.cube}`); })) : presetCube(grade.preset, GRADE_CUBE_SIZE, grade.tint);
  return { grade, cube: mixCube(cube, grade.strength) };
}

/** The track-0 scenes with their own grade, each with its cube ("off": none). Throws on an unreadable .cube. → [{scene, start, end, grade, cube}] */
export async function sceneGradeCubes(project, story) {
  const out = [];
  for (const scene of story?.scenes ?? []) {
    if (scene?.grade === undefined || (scene.track ?? 0) !== 0) continue;
    const graded = await storyGradeCube(project, story, scene.grade);
    out.push({ scene: scene.id, start: Number(scene.start), end: Number(scene.end), grade: graded?.grade ?? "off", cube: graded?.cube ?? null });
  }
  return out;
}

/** Brand pairs the story's grade pushes under AA contrast, as warning lines. */
export function gradeWarnings(story, cube) {
  return gradeContrastLosses(cube, story?.brand?.colors ?? {}).map(({ fg, bg, before, after }) => `grade: brand ${fg} on ${bg} drops from ${before}:1 to ${after}:1 contrast after the grade; lower grade.strength or pick another preset`);
}

// Grain changes every pixel of every frame. The finish encode bounds the file
// (src/delivery_encode.js), so from this amount up the noise takes bits the
// picture needs: at 4% grain on a light picture the error left in the picture
// itself, with the grain averaged out, was about 30% higher than at 2%.
export const GRAIN_WARN_AMOUNT = 0.025;

/** A warning line when the finish chain's grain costs the picture. chain: kit/core/finish.mjs resolveFinish(). */
export function grainWarnings(chain) {
  const amount = chain?.find((entry) => entry.pass === "grain")?.params?.amount;
  return amount >= GRAIN_WARN_AMOUNT ? [`finish: grain ${amount} takes much of the file's bitrate, which softens the picture under it; 0.02 keeps the texture`] : [];
}

/** Seconds t inside [start, end) of any window, as an ffmpeg expression (output time, shifted by offset). */
const inWindows = (windows, offset) => windows.map(({ start, end }) => `gte(t,${round(start - offset)})*lt(t,${round(end - offset)})`).join("+");
const round = (value) => Math.round(value * 1000) / 1000;

/**
 * The ffmpeg arguments that grade `input` into `output`. luts: one cube file
 * name (in the working directory), or [{cube, windows?, except?}]: a lut
 * enabled inside its windows, or everywhere but the except windows.
 */
export function gradeArgs(input, output, luts = "grade.cube", { offset = 0 } = {}) {
  const list = typeof luts === "string" ? [{ cube: luts }] : luts;
  const lut = ({ cube, windows, except }) => {
    const enable = windows ? inWindows(windows, offset) : except?.length ? `not(${inWindows(except, offset)})` : null;
    return `lut3d=file=${cube}:interp=tetrahedral${enable ? `:enable='${enable}'` : ""}`;
  };
  // rgb24 in and bt709 back out, so the LUT sees the frame's own colours.
  const filter = `scale=in_color_matrix=bt709:in_range=tv,format=rgb24,${list.map(lut).join(",")},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`;
  return ["-hide_banner", "-loglevel", "error", "-y", "-i", input, "-map", "0", "-vf", filter, "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:a", "copy", "-movflags", "+faststart", output];
}

/**
 * Grade `file` in place when the story (or a scene) asks for a grade. value
 * overrides story.grade; offset: the story second `file` starts at (a
 * --preview-scene render). → {preset | cube, strength, scenes?} or null
 */
export async function applyGrade(project, story, file, { ffmpeg = (args, options) => execFileAsync("ffmpeg", args, { maxBuffer: 1 << 24, ...options }), value = story?.grade, offset = 0 } = {}) {
  const graded = await storyGradeCube(project, story, value);
  const scenes = await sceneGradeCubes(project, story);
  if (!graded && !scenes.some((entry) => entry.cube)) return null;
  const cubeFile = path.join(project, GRADE_CUBE_FILE);
  await mkdir(path.dirname(cubeFile), { recursive: true });
  const luts = [];
  if (graded) {
    await writeFile(cubeFile, cubeText(graded.cube));
    luts.push({ cube: path.basename(cubeFile), ...(scenes.length ? { except: scenes } : {}) });
  }
  for (const entry of scenes.filter((item) => item.cube)) {
    const name = `grade-scene-${entry.scene}.cube`;
    await writeFile(path.join(path.dirname(cubeFile), name), cubeText(entry.cube));
    luts.push({ cube: name, windows: [entry] });
  }
  const temporary = path.join(path.dirname(file), `.${path.basename(file, path.extname(file))}.grading${path.extname(file) || ".mp4"}`);
  // cwd is the cube's folder, so the filter names it without escaping a path.
  await ffmpeg(gradeArgs(path.resolve(file), path.resolve(temporary), luts, { offset }), { cwd: path.dirname(cubeFile) });
  await rename(temporary, file);
  const own = scenes.map(({ scene, grade }) => ({ scene, grade }));
  return graded && !own.length ? graded.grade : { ...(graded?.grade ?? {}), scenes: own };
}
