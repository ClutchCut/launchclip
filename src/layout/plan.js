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
        { id: "ground", shape: "plane", at: [0, 0, 0], size: [60, 60, 1], colour: "#8fbf5e" },
        // A path along the marks, where the cast stands and runs.
        { id: "path", shape: "plane", at: [0, 0, 0.01], size: [60, 2.2, 1], colour: "#c9b48a" },
        { id: "backdrop", shape: "box", at: [0, 18, 2], size: [60, 0.5, 4], colour: "#56634a" },
        // Trees, trunk and round crown, in two staggered rows behind the action, so a camera that travels (a follow, an arc)
        // has scenery to slide past, and a model that keeps the shapes draws trees, not poles (2026-12-10).
        ...Array.from({ length: 13 }, (_, i) => {
          const at = [-24 + i * 4, i % 2 ? 9 : 6.5];
          return [
            { id: `tree-${i + 1}`, shape: "cylinder", at: [...at, 0.8], size: [0.35, 0.35, 1.6], colour: "#6b4e32" },
            { id: `tree-${i + 1}-crown`, shape: "sphere", at: [...at, 2.3], size: [2, 2, 1.8], colour: i % 2 ? "#4f7a3a" : "#5f8b45" }
          ];
        }).flat()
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

// The bible description's "Colours: coat #7d4325, mane and tail #efe4cf, …" → {label: hex}, labels lower case.
function describedColours(entry) {
  const text = String(entry?.description ?? "").match(/colou?rs?:([^.]*)/i)?.[1] ?? "";
  return Object.fromEntries([...text.matchAll(/([a-z][a-z ()]*?)\s+(#[0-9a-f]{6}|#[0-9a-f]{3})\b/gi)].map(([, label, hex]) => [label.trim().toLowerCase(), hex]));
}
const EYE_COLOUR = "#1c1c1c";
const pick = (colours, pattern, fallback) => Object.entries(colours).find(([label]) => pattern.test(label))?.[1] ?? fallback;

/**
 * A stand-in drawn as a rough figure of the character, in its own colours, so
 * a model that keeps a layout's shapes (depth, a restyle) keeps the cast too:
 * a block came back as a post or a camera (2026-12-10). Rig-local metres, the
 * face toward -Y. Parts with swing are legs or arms that swing about their top
 * as the stand-in moves (layout.py), at a phase in half strides: a four-legged figure
 * gallops (front legs together, back legs together, a beat apart), as diagonal pairs read as a trot (2026-12-10).
 * → {figure: "four-legged" | "two-legged", parts: [{part, shape, at, size, colour, swing?}]}
 */
export function standinFigure(entry, height) {
  const h = height, colours = describedColours(entry);
  const coat = pick(colours, /coat|skin|body|fur/, Object.values(colours)[0] ?? "#9a8a7a");
  const hair = pick(colours, /mane|hair|tail/, coat);
  const legs = pick(colours, /leg|points|trouser|pants|shoe|boot/, coat);
  const top = pick(colours, /top|shirt|jacket|dress|hoodie|coat\b/, coat);
  const fourLegged = /\bfour legs\b|\bhorse\b|\bfoal\b|\bpony\b|\bdog\b|\bpuppy\b|\bcat\b|\bkitten\b|\bcow\b|\bcalf\b|\bon all fours\b/i.test(String(entry?.description ?? entry?.kind ?? ""));
  const p = (part, shape, at, size, colour, swing) => ({ part, shape, at: at.map((v) => round(v)), size: size.map((v) => round(v)), colour, ...(swing != null ? { swing } : {}) });
  if (fourLegged) {
    // Chibi: a head about 0.4 of the height on a short body and long legs.
    const leg = h * 0.38, back = leg + h * 0.12;
    return { figure: "four-legged", parts: [
      p("leg-front-left", "cylinder", [-h * 0.09, -h * 0.15, leg / 2], [h * 0.09, h * 0.09, leg], legs, 0),
      p("leg-front-right", "cylinder", [h * 0.09, -h * 0.15, leg / 2], [h * 0.09, h * 0.09, leg], legs, 0.2),
      p("leg-back-left", "cylinder", [-h * 0.09, h * 0.15, leg / 2], [h * 0.09, h * 0.09, leg], legs, 1),
      p("leg-back-right", "cylinder", [h * 0.09, h * 0.15, leg / 2], [h * 0.09, h * 0.09, leg], legs, 1.2),
      p("body", "sphere", [0, 0, back], [h * 0.34, h * 0.56, h * 0.3], coat),
      p("neck", "box", [0, -h * 0.2, back + h * 0.14], [h * 0.13, h * 0.13, h * 0.24], coat),
      p("head", "sphere", [0, -h * 0.25, h * 0.8], [h * 0.4, h * 0.4, h * 0.4], coat),
      p("muzzle", "sphere", [0, -h * 0.43, h * 0.71], [h * 0.2, h * 0.16, h * 0.15], hair),
      // Eyes, so a model (and a person) can tell the face from the back of the head.
      p("eye-left", "sphere", [-h * 0.09, -h * 0.43, h * 0.84], [h * 0.07, h * 0.04, h * 0.08], EYE_COLOUR),
      p("eye-right", "sphere", [h * 0.09, -h * 0.43, h * 0.84], [h * 0.07, h * 0.04, h * 0.08], EYE_COLOUR),
      p("ear-left", "box", [-h * 0.1, -h * 0.22, h * 1.0], [h * 0.06, h * 0.04, h * 0.12], coat),
      p("ear-right", "box", [h * 0.1, -h * 0.22, h * 1.0], [h * 0.06, h * 0.04, h * 0.12], coat),
      p("mane", "box", [0, -h * 0.14, h * 0.92], [h * 0.08, h * 0.24, h * 0.1], hair),
      // A fluffy round tail: an upright cylinder read as a post.
      p("tail", "sphere", [0, h * 0.33, back + h * 0.02], [h * 0.12, h * 0.16, h * 0.18], hair)
    ] };
  }
  // Two-legged chibi: a big round head on a small body.
  const leg = h * 0.3;
  return { figure: "two-legged", parts: [
    p("leg-left", "cylinder", [-h * 0.07, 0, leg / 2], [h * 0.1, h * 0.1, leg], legs, 0),
    p("leg-right", "cylinder", [h * 0.07, 0, leg / 2], [h * 0.1, h * 0.1, leg], legs, 1),
    p("body", "cylinder", [0, 0, leg + h * 0.15], [h * 0.28, h * 0.2, h * 0.3], top),
    p("arm-left", "cylinder", [-h * 0.18, 0, leg + h * 0.2], [h * 0.07, h * 0.07, h * 0.24], top, 1),
    p("arm-right", "cylinder", [h * 0.18, 0, leg + h * 0.2], [h * 0.07, h * 0.07, h * 0.24], top, 0),
    p("head", "sphere", [0, 0, h * 0.8], [h * 0.4, h * 0.38, h * 0.4], coat),
    p("hair", "sphere", [0, h * 0.03, h * 0.88], [h * 0.42, h * 0.38, h * 0.26], hair),
    p("nose", "sphere", [0, -h * 0.19, h * 0.78], [h * 0.06, h * 0.06, h * 0.06], coat),
    p("eye-left", "sphere", [-h * 0.08, -h * 0.18, h * 0.83], [h * 0.06, h * 0.03, h * 0.07], EYE_COLOUR),
    p("eye-right", "sphere", [h * 0.08, -h * 0.18, h * 0.83], [h * 0.06, h * 0.03, h * 0.07], EYE_COLOUR)
  ] };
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
// selfie: the subject holds the camera at arm's length, in front of its face, on a wide lens.
export const CAMERA_MOVES = ["push-in", "follow", "arc", "selfie"];
// How the camera is held (camera.feel): locked on a tripod, floating on a Steadicam, or in a hand.
// Each is slow sways at a few rates (metres for place and aim, degrees for roll) plus a step bob; seeded by the shot, so a re-render is the same.
export const CAMERA_FEELS = Object.freeze({
  locked: null,
  steadicam: { sway: 0.05, aim: 0.035, roll: 0.6, bob: 0.012, rates: [0.31, 0.47, 0.73] },
  handheld: { sway: 0.035, aim: 0.05, roll: 1.6, bob: 0.03, rates: [0.6, 1.1, 2.3] }
});
const DEFAULT_FEEL = { "push-in": "locked", follow: "steadicam", arc: "steadicam", selfie: "handheld" };
const SELFIE = { arm: 0.95, lens: 24, above: 0.15 };

// The held camera's offsets at time t: {at: [x, y, z], aim: [x, y, z], roll: radians}. Sums of sines, so smooth: a sway, never a jitter.
export function cameraFeel(feel, t, seed) {
  if (!feel) return { at: [0, 0, 0], aim: [0, 0, 0], roll: 0 };
  let n = 0;
  const wave = (amp) => {
    n += 1;
    return amp * feel.rates.reduce((sum, rate, i) => sum + Math.sin(2 * Math.PI * rate * t * (1 + 0.13 * n) + seed * (n + 1) * (i + 2)) / (i + 1), 0) / 1.83;
  };
  // A step bob near walking pace on top of the sway.
  const bob = feel.bob * Math.abs(Math.sin(Math.PI * 1.8 * t + seed));
  return { at: [wave(feel.sway), wave(feel.sway * 0.6), wave(feel.sway * 0.5) + bob], aim: [wave(feel.aim), 0, wave(feel.aim * 0.7)], roll: (wave(feel.roll) * Math.PI) / 180 };
}
const smoothstep = (u) => u * u * (3 - 2 * u);

/** A stand-in's facing at a frame: the last key's at or before it. */
export function facingAt(keys, frame) {
  return [...keys].reverse().find((key) => key.frame <= frame)?.facing ?? keys[0]?.facing ?? 0;
}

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
    const size = standinSize(entry);
    // colour: the id pass's flat colour; the figure's parts carry the character's own colours.
    return { id, name: entry?.name ?? id, colour: STANDIN_COLOURS[index % STANDIN_COLOURS.length], size, ...standinFigure(entry, size[2]), keys };
  });

  const view = FRAMING[shot.framing] ?? FRAMING.medium;
  const [cx, cy] = who.length ? centre() : [0, 0];
  // Aim at chest height of the tallest in frame, so a large character keeps its head in a medium shot.
  const tallest = Math.max(1, ...standins.map((item) => item.size[2]));
  const aim = [round(cx), round(cy), round(tallest * 0.62)];
  const eye = round(Math.max(EYE, tallest * 0.85));
  const move = CAMERA_MOVES.includes(shot.camera?.move) ? shot.camera.move : "push-in";
  const subject = standins.find((item) => item.id === shot.camera?.subject) ?? standins.find((item) => item.keys.length > 1) ?? standins[0];
  const feelName = Object.hasOwn(CAMERA_FEELS, shot.camera?.feel ?? "") ? shot.camera.feel : DEFAULT_FEEL[move];
  const feel = CAMERA_FEELS[feelName];
  const seed = (parseInt(hashOf(String(shot.id)).slice(7, 15), 16) % 6283) / 1000;
  const lens = move === "selfie" ? SELFIE.lens : view.lens;
  const lag = Math.round(fps * 0.15);
  // Holding a selfie camera, the subject already faces the way it will go; a turn on the first frames would whip the camera round.
  if (move === "selfie" && subject?.keys.length > 1) subject.keys[0] = { ...subject.keys[0], facing: subject.keys[1].facing };
  // The camera's path before the hand: where it is and what it looks at, by frame.
  const base = (frame) => {
    if (move === "push-in" || !subject) {
      // A slow push-in: the move a storyboard with no camera note gets.
      const distance = view.distance * (1 - 0.1 * smoothstep((frame - 1) / Math.max(1, frames - 1)));
      return { at: [cx, cy - distance, eye], look_at: aim };
    }
    // follow: a Steadicam alongside the subject, a few frames behind it, so it leads a little when it sets off.
    const [x, y] = positionAt(subject.keys, move === "follow" ? Math.max(1, frame - lag) : frame);
    if (move === "selfie") {
      // Held out in front of the face, a little above it, looking back at the head (where the figure has one).
      const height = subject.size[2], face = facingAt(subject.keys, frame);
      const ahead = [Math.sin(face), -Math.cos(face)];
      const head = subject.parts?.find((part) => part.part === "head");
      const forward = head ? -head.at[1] : 0, z = head ? head.at[2] : height * 0.87;
      const hx = x + ahead[0] * forward, hy = y + ahead[1] * forward;
      return { at: [hx + ahead[0] * SELFIE.arm, hy + ahead[1] * SELFIE.arm, z + height * SELFIE.above], look_at: [hx, hy, z] };
    }
    // arc: half a quarter-turn around the subject, keeping it centred.
    const angle = move === "arc" ? (-0.45 + 0.9 * smoothstep((frame - 1) / Math.max(1, frames - 1))) : 0;
    return { at: [x + Math.sin(angle) * view.distance, y - Math.cos(angle) * view.distance, eye], look_at: [x, y, aim[2]] };
  };
  // A locked push-in needs only its two ends; anything moving or held is keyed every other frame.
  const keyed = move === "push-in" && !feel ? [1, frames] : Array.from({ length: Math.ceil(frames / 2) + 1 }, (_, i) => Math.min(frames, 1 + i * 2)).filter((frame, i, all) => all.indexOf(frame) === i);
  const keys = keyed.map((frame) => {
    const path = base(frame), hand = cameraFeel(feel, (frame - 1) / fps, seed);
    return { frame, at: path.at.map((value, i) => round(value + hand.at[i])), look_at: path.look_at.map((value, i) => round(value + hand.aim[i])), lens_mm: lens, ...(hand.roll ? { roll: round(hand.roll) } : {}) };
  });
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
    camera: { source: "storyboard", move, feel: feelName, lens_mm: lens, keys }
  };
}

export const hashOf = (value) => `sha256:${createHash("sha256").update(typeof value === "string" || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest("hex")}`;
