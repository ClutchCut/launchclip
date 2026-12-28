// The stage: how LaunchClip talks to a browser game. A game (or a small file
// kept beside it and named in GAME.json's `adapter`) sets window.launchclipStage:
//
//   describe()            → {title?, places: [{id, about?}],
//                            actors: [{id, name?, about?, faces?: [..], talks?}],
//                            cues: [{do, about?, loud?}]}
//   scene({place, time?, seed, actors: {id: {at, facing, …}}, …})
//                         put the place and the actors ready, menus and score hidden
//   camera({position: [x,y,z], target: [x,y,z], fov})   fov is vertical, in degrees
//   cue({do, actor?, …})  start something: a walk, a turn, a fall, a face
//   where(actor)          → {feet: [x,y,z], head: [x,y,z]} right now, or null
//   ready?()              → true (or a promise) once models and textures are loaded
//   mouth?(actor, open)   0 to 1, sent every frame while that actor speaks
//   draw?(on)             false while a shot is run without filming it, to go faster
//
// This file is the contract's checks; docs/guide/game-films.md has the guide
// and a stage to copy.

export const STAGE_NAME = "launchclipStage";
export const STAGE_NEEDS = Object.freeze(["describe", "scene", "camera", "cue", "where"]);
export const STAGE_MAY_HAVE = Object.freeze(["ready", "mouth", "draw"]);
export const GAME_SCHEMA = "launchclip.game.v1";
export const GAME_FILE = "GAME.json";

const ID = /^[a-z][a-z0-9-]{0,31}$/;
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) => typeof value === "string" && value.trim() !== "";
const inside = (value) => text(value) && !/^([a-zA-Z]:|[\\/])/.test(value) && !value.split(/[\\/]/).includes("..");

/** Problems with a GAME.json: {schema, title, url | serve: {dir, mounts?}, adapter?, story?}. */
export function gameProblems(game) {
  if (!isObject(game)) return [`${GAME_FILE} must be a JSON object`];
  const problems = [];
  if (game.schema !== GAME_SCHEMA) problems.push(`schema must be "${GAME_SCHEMA}"`);
  if (!text(game.title)) problems.push("title must name the game");
  const ways = ["url", "serve"].filter((key) => game[key] !== undefined);
  if (ways.length !== 1) problems.push("give the game one way to open: url (it is already running) or serve: {dir} (a folder LaunchClip serves on this machine)");
  if (game.url !== undefined) {
    let url = null;
    try { url = new URL(game.url); } catch { /* reported below */ }
    if (!url || !["http:", "https:"].includes(url.protocol)) problems.push("url must be an http or https address");
    else if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) problems.push(`url must be on this machine (localhost), not ${url.hostname}: filming drives the page and loads your stage into it`);
  }
  if (game.serve !== undefined) {
    if (!isObject(game.serve) || !text(game.serve.dir)) problems.push('serve must be {dir: "path to the folder with index.html", page?, mounts?}');
    else {
      if (game.serve.page !== undefined && !inside(game.serve.page)) problems.push("serve.page must be a file inside serve.dir");
      if (game.serve.mounts !== undefined && !(isObject(game.serve.mounts) && Object.entries(game.serve.mounts).every(([at, dir]) => at.startsWith("/") && at.endsWith("/") && text(dir)))) problems.push('serve.mounts must map an address ending in "/" to a folder, like {"/vendor/three/": "node_modules/three/build"}');
    }
  }
  if (game.adapter !== undefined && !text(game.adapter)) problems.push("adapter must be the path of the stage file to load into the page");
  if (game.story !== undefined && !text(game.story)) problems.push("story must be the path of the game's GAME-STORY.json");
  return problems;
}

/**
 * Problems with what a stage says about itself.
 * found: {present, functions: [names], description}
 */
export function stageProblems(found) {
  if (!found?.present) return [`the page has no window.${STAGE_NAME}: add one to the game, or keep it in a file and name it as "adapter" in ${GAME_FILE}`];
  const problems = STAGE_NEEDS.filter((name) => !found.functions.includes(name)).map((name) => `window.${STAGE_NAME}.${name} is missing`);
  if (problems.length) return problems;
  const said = found.description;
  if (!isObject(said)) return ["describe() must return {places, actors, cues}"];
  for (const [key, field] of [["places", "id"], ["actors", "id"], ["cues", "do"]]) {
    if (!Array.isArray(said[key]) || (!said[key].length && key !== "cues")) { problems.push(`describe().${key} must be a list${key === "cues" ? "" : " with at least one entry"}`); continue; }
    const seen = new Set();
    said[key].forEach((entry, index) => {
      const id = entry?.[field];
      if (typeof id !== "string" || !ID.test(id)) problems.push(`describe().${key}[${index}].${field} must be a short name: lower-case letters, digits and hyphens`);
      else if (seen.has(id)) problems.push(`describe().${key} lists "${id}" twice`);
      else seen.add(id);
    });
  }
  return problems;
}
