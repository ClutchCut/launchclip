// The layout stage's plans (docs/BLENDER_RFC.md §4, §5): pure functions from
// the bible and the shot list to the files Blender is given. Nothing here runs
// Blender; src/layout/run.js does, through the separate GPL launchclip-blender
// package.
//
//   starterSet(bible)                     → launchclip.set.v1 for the story's world
//   setErrors(set)                        → [] or the problems
//   shotRender(shot, {set, bible, format}) → launchclip.layout-render.v1: every
//                                           position resolved, for layout.py render
import { createHash } from "node:crypto";
import { WORLDS } from "@launchclip/core/worlds/index.mjs";
import { DEFAULT_FPS, EDGE_PAD_SECONDS } from "../generate/brief.js";

export const SET_SCHEMA = "launchclip.set.v1";
export const RENDER_SCHEMA = "launchclip.layout-render.v1";
const SHAPES = ["box", "cylinder", "sphere", "plane"];
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
// Stand-in colours: saturated, far from each other and from the set's greys, so the ids pass separates them.
export const STANDIN_COLOURS = ["#ff00ff", "#00c8ff", "#ffb000", "#00e05a", "#ff3030", "#8040ff"];
// Lens and distance per framing (metres from the subject).
const FRAMING = { wide: { lens: 28, distance: 7.5 }, medium: { lens: 35, distance: 4.2 }, close: { lens: 50, distance: 2.4 }, "close-up": { lens: 50, distance: 2.4 } };
const EYE = 1.5;
export const MIN_REFERENCE_SECONDS = 3;
// The reference does not need full size: the long edge at most this.
const MAX_EDGE = 1280;

const round = (value, places = 3) => Math.round(value * 10 ** places) / 10 ** places;
const castOf = (bible) => (Array.isArray(bible?.cast) ? bible.cast : Array.isArray(bible?.cast?.characters) ? bible.cast.characters : []);

/** A first set for the story's world: floor, and walls inside; ground and a far backdrop outside. Edit SET.json to add the props a story turns on. */
export function starterSet(bible) {
  const kind = bible?.world?.kind ?? "void";
  const inside = WORLDS[kind]?.group === "inside";
  const blocks = inside
    ? [
        { id: "floor", shape: "plane", at: [0, 0, 0], size: [10, 8, 1], colour: "#8a7f72" },
        { id: "back-wall", shape: "box", at: [0, 4, 1.4], size: [10, 0.15, 2.8], colour: "#c9c2b6" },
        { id: "left-wall", shape: "box", at: [-5, 0, 1.4], size: [0.15, 8, 2.8], colour: "#bdb6aa" },
        { id: "right-wall", shape: "box", at: [5, 0, 1.4], size: [0.15, 8, 2.8], colour: "#bdb6aa" }
      ]
    : [
        { id: "ground", shape: "plane", at: [0, 0, 0], size: [60, 60, 1], colour: "#6f7d5c" },
        { id: "backdrop", shape: "box", at: [0, 18, 2], size: [60, 0.5, 4], colour: "#56634a" },
        // Trees in two staggered rows behind the action, so a camera that travels (a follow, an arc) has scenery to slide past.
        ...Array.from({ length: 13 }, (_, i) => ({ id: `tree-${i + 1}`, shape: "cylinder", at: [-24 + i * 4, i % 2 ? 9 : 6.5, 1.3], size: [0.5, 0.5, 2.6], colour: i % 2 ? "#4f6b3f" : "#5d7a48" }))
      ];
  // The props the story turns on (bible freeze --props), as grey blocks in a row behind the cast.
  const props = (Array.isArray(bible?.world?.props) ? bible.world.props : []).map((entry) => (typeof entry === "string" ? entry : entry?.id)).filter(Boolean);
  props.forEach((id, i) => blocks.push({ id, shape: "box", at: [round((i - (props.length - 1) / 2) * 2.4), 3, 0.7], size: [1.6, 0.4, 1.4], colour: "#9a9a9a" }));
  return {
    schema: SET_SCHEMA,
    place: kind,
    bounds: inside ? [10, 8, 2.8] : [60, 60, 4],
    blocks,
    marks: { left: [-1.2, 0], center: [0, 0], right: [1.2, 0], back: [0, 2.5], front: [0, -1.5] },
    locked_blend: null
  };
}

export function setErrors(set) {
  const errors = [];
  if (set?.schema !== SET_SCHEMA) errors.push(`schema must be ${SET_SCHEMA}`);
  if (!Array.isArray(set?.blocks) || !set.blocks.length) errors.push("blocks must be a non-empty list");
  for (const [i, entry] of (set?.blocks ?? []).entries()) {
    const where = `blocks[${i}]${entry?.id ? ` (${entry.id})` : ""}`;
    if (typeof entry?.id !== "string" || !entry.id) errors.push(`${where}: id must be a name`);
    if (entry?.shape !== undefined && !SHAPES.includes(entry.shape)) errors.push(`${where}: shape must be one of ${SHAPES.join(", ")}`);
    for (const key of ["at", "size"]) if (!Array.isArray(entry?.[key]) || entry[key].length !== 3 || !entry[key].every(Number.isFinite)) errors.push(`${where}: ${key} must be [x, y, z] in metres`);
    if (entry?.colour !== undefined && !HEX.test(entry.colour)) errors.push(`${where}: colour must be #rgb or #rrggbb`);
  }
  for (const [name, mark] of Object.entries(set?.marks ?? {})) if (!Array.isArray(mark) || mark.length !== 2 || !mark.every(Number.isFinite)) errors.push(`marks.${name} must be [x, y]`);
  return errors;
}

// shortcut: height from the bible's size words only; read a measured height when the bible carries one.
function standinSize(entry) {
  const words = String(entry?.description ?? "").toLowerCase();
  const height = /\bsmall size\b|\btiny\b/.test(words) ? 1.1 : /\blarge size\b|\bbig\b/.test(words) ? 1.9 : 1.7;
  return [round(height * 0.32), round(height * 0.24), height];
}

/** The size of the reference render: the story's aspect, the long edge at most MAX_EDGE, both even. */
export function renderSize(format) {
  const width = Number(format?.width) || 1920, height = Number(format?.height) || 1080;
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  const even = (value) => Math.max(2, Math.round((value * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

// Rotation about Z that turns a stand-in's face (local -Y) toward (dx, dy).
const facing = (dx, dy) => (dx || dy ? round(Math.atan2(dx, -dy)) : 0);
// A run's pace in metres a second: a small cartoon character at a gallop.
export const RUN_SPEED = 3.2;
// Camera moves a shot's camera.move may name; push-in is the default.
export const CAMERA_MOVES = ["push-in", "follow", "arc"];
const smoothstep = (u) => u * u * (3 - 2 * u);

/** A stand-in's [x, y] at a frame, eased between its keys as Blender's two-key Bezier eases them. */
export function positionAt(keys, frame) {
  const next = keys.findIndex((key) => key.frame >= frame);
  if (next <= 0) return [...(next === 0 ? keys[0] : keys.at(-1)).at];
  const a = keys[next - 1], b = keys[next];
  const u = smoothstep((frame - a.frame) / (b.frame - a.frame));
  return [a.at[0] + (b.at[0] - a.at[0]) * u, a.at[1] + (b.at[1] - a.at[1]) * u];
}

/**
 * One shot (src/story_shots.js shotList) → the render spec for layout.py.
 * Positions come from the set's marks and the bible's cast positions; a walk
 * moves the walker toward the front; a gaze or turn faces its target when it
 * names someone in the shot, else the camera. Times are frames from 1, with
 * EDGE_PAD_SECONDS of padding before and after the shot, as the brief asks.
 */
export function shotRender(shot, { set, bible, format = {} } = {}) {
  const fps = Number(format.fps) || DEFAULT_FPS;
  const pad = EDGE_PAD_SECONDS;
  // Reference models refuse a clip under MIN_REFERENCE_SECONDS (kling/v4: 3 s); a short shot holds its last pose longer at the end.
  const frames = Math.max(1, Math.round(Math.max(Number(shot.seconds) + 2 * pad, MIN_REFERENCE_SECONDS) * fps));
  const frameAt = (storySeconds) => Math.min(frames, Math.max(1, 1 + Math.round((storySeconds - Number(shot.start) + pad) * fps)));
  const cast = castOf(bible);
  const marks = set?.marks ?? {};
  const who = shot.who ?? [];
  // Who stands where: the bible's position, else spread left to right.
  const spread = who.length === 1 ? ["center"] : who.length === 2 ? ["left", "right"] : ["left", "center", "right", "back"];
  const home = new Map(who.map((id, i) => {
    // The bible's position holds in every shot, alone or not, so screen geography stays the same across cuts.
    const named = cast.find((entry) => entry?.id === id)?.position;
    const taken = named && marks[named] ? named : spread[i % spread.length];
    return [id, [...(marks[taken] ?? [0, 0])]];
  }));
  const lineTime = (action) => {
    const line = (shot.lines ?? []).find((entry) => entry.line && entry.line === action.line);
    return line ? [Number(line.start), Number(line.end)] : [Number(shot.start), Number(shot.end)];
  };
  const centre = () => {
    const spots = [...home.values()];
    return [spots.reduce((sum, [x]) => sum + x, 0) / spots.length, spots.reduce((sum, [, y]) => sum + y, 0) / spots.length];
  };

  const standins = who.map((id) => {
    const entry = cast.find((member) => member?.id === id);
    // One colour per character for the whole story: its place in the bible's cast.
    const index = Math.max(0, cast.findIndex((member) => member?.id === id));
    const start = home.get(id);
    const keys = [{ frame: 1, at: start, facing: 0 }];
    for (const action of (shot.actions ?? []).filter((item) => item.who === id)) {
      const [from, to] = lineTime(action);
      const target = who.find((other) => other !== id && String(action.target ?? "").toLowerCase().includes(other));
      const last = keys.at(-1);
      if (action.verb === "run-to") {
        // A run crosses the set: toward the one named, else to screen right, as far as its time at RUN_SPEED.
        const toward = target ? home.get(target) : [last.at[0] + 1, last.at[1]];
        const dx = toward[0] - last.at[0], dy = toward[1] - last.at[1], length = Math.hypot(dx, dy) || 1;
        const reach = RUN_SPEED * Math.max(0.5, to - from);
        const end = [round(last.at[0] + (dx / length) * reach), round(last.at[1] + (dy / length) * reach)];
        const turn = facing(end[0] - last.at[0], end[1] - last.at[1]);
        keys.push({ frame: frameAt(from), at: last.at, facing: turn }, { frame: frameAt(to), at: end, facing: turn });
      } else if (action.verb === "walk-to") {
        const goal = target ? home.get(target) : [last.at[0] * 0.5, last.at[1] - 1.2];
        const end = [round(last.at[0] + (goal[0] - last.at[0]) * 0.7), round(last.at[1] + (goal[1] - last.at[1]) * 0.7)];
        const turn = facing(end[0] - last.at[0], end[1] - last.at[1]);
        keys.push({ frame: frameAt(from), at: last.at, facing: turn }, { frame: frameAt(to), at: end, facing: turn });
      } else if (target) {
        const there = home.get(target);
        keys.push({ frame: frameAt(from), at: last.at, facing: facing(there[0] - last.at[0], there[1] - last.at[1]) });
      }
    }
    keys.sort((a, b) => a.frame - b.frame);
    return { id, name: entry?.name ?? id, colour: STANDIN_COLOURS[index % STANDIN_COLOURS.length], size: standinSize(entry), keys };
  });

  const view = FRAMING[shot.framing] ?? FRAMING.medium;
  const [cx, cy] = who.length ? centre() : [0, 0];
  // Aim at chest height of the tallest in frame, so a large character keeps its head in a medium shot.
  const tallest = Math.max(1, ...standins.map((item) => item.size[2]));
  const aim = [round(cx), round(cy), round(tallest * 0.62)];
  const eye = round(Math.max(EYE, tallest * 0.85));
  const move = CAMERA_MOVES.includes(shot.camera?.move) ? shot.camera.move : "push-in";
  const subject = standins.find((item) => item.id === shot.camera?.subject) ?? standins.find((item) => item.keys.length > 1) ?? standins[0];
  let keys;
  if (move === "push-in" || !subject) {
    // A slow push-in: the move a storyboard with no camera note gets.
    const at = (distance) => [round(cx), round(cy - distance), eye];
    keys = [{ frame: 1, at: at(view.distance), look_at: aim, lens_mm: view.lens }, { frame: frames, at: at(view.distance * 0.9), look_at: aim, lens_mm: view.lens }];
  } else {
    // follow: a Steadicam alongside the subject, a few frames behind it, so it leads a little when it sets off.
    // arc: half a quarter-turn around the subject, keeping it centred.
    const lag = Math.round(fps * 0.15), step = 2;
    keys = [];
    for (let frame = 1; frame <= frames; frame = frame >= frames ? frames + 1 : Math.min(frames, frame + step)) {
      const [x, y] = positionAt(subject.keys, move === "follow" ? Math.max(1, frame - lag) : frame);
      const angle = move === "arc" ? (-0.45 + 0.9 * smoothstep((frame - 1) / Math.max(1, frames - 1))) : 0;
      keys.push({ frame, at: [round(x + Math.sin(angle) * view.distance), round(y - Math.cos(angle) * view.distance), eye], look_at: [round(x), round(y), aim[2]], lens_mm: view.lens });
    }
  }
  return {
    schema: RENDER_SCHEMA,
    shot: shot.id,
    place: set?.place ?? null,
    ...renderSize(format),
    fps,
    frames,
    pad_seconds: pad,
    seconds: Number(shot.seconds),
    standins,
    camera: { source: "storyboard", move, lens_mm: view.lens, keys }
  };
}

export const hashOf = (value) => `sha256:${createHash("sha256").update(typeof value === "string" || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest("hex")}`;
