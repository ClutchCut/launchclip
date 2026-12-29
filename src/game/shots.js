// GAME-SHOTS.json (launchclip.game-shots.v1): how a script is filmed in a
// game. The shots set the time, not the voice: a shot is `lead` seconds, its
// spoken lines (each as long as its take, `gap` apart), then `tail` seconds,
// and never shorter than `seconds`. So a look or a collapse can last as long
// as it is worth, before the first word and after the last one too.
//
//   {schema, format: {width, height, fps}, music?, ambience?, shots: [{
//      id, lines?: ["l1", {id: "l2", gap: 0.8}], lead?, tail?, seconds?,
//      scene?: {place, time?, seed?, actors: {id: {at: [x,y,z], facing?}}},
//      continues?: true,            carry on from the shot before, nothing reset
//      camera: [{at, position, target, fov?, ease?}],
//      cues?: [{at, do, actor?, sound?, shake?, …}],
//      energy?, mix?: {music: "out"},   as in storyboard.json scenes[].energy and .sound
//      sudden?: [{at, why}]             a change in one frame that is meant (moves.js)
//      title?: "Every toll costs a year",  words over the picture, up to 36 letters
//      why? }]}
//
// A shot may be written by hand instead (byhand.js): {id, file: "shots/2-swat.js",
// seconds?, lines?, lead?, tail?, seed?, …} with no scene or camera. Its file
// says where everything is at each moment, the camera too.
//
// `at` is seconds from the shot's start, or a moment in it: "start", "end",
// "l2", "l2.end", "l2:bakery" (that word), each with "+0.4" or "-0.2".
// A camera's position and target are [x,y,z], or {of: actor, offset: [x,y,z]}
// to stay with somebody ("head": true measures from the head).
//
//   shotProblems(doc, {script, stage}) → [problem]
//   timeline(doc, takes)               → {duration, fps, shots: [...]} in seconds, on whole frames
//   cameraAt(keys, t, where)           → {position, target, fov} at a moment
//   framing(camera, body, frame)       → where a body lands in the picture
//
// Pure: no files, no browser.

export const SHOTS_SCHEMA = "launchclip.game-shots.v1";
export const SHOTS_FILE = "GAME-SHOTS.json";
export const LINE_GAP = 0.25;
export const SHOT_LEAD = 0.15;
export const SHOT_TAIL = 0.25;
// The clip module's shortest scene (kit/core/catalog-d-clip.mjs).
export const SHOT_MIN = 1;
export const DEFAULT_FOV = 40;
export const EASES = Object.freeze(["in-out", "linear", "in", "out", "cut"]);

const ID = /^[a-z][a-z0-9-]{0,31}$/;
const MOMENT = /^([a-z][a-z0-9-]*?)(?:(\.end)|:([^+]+?))?([+-]\d+(?:\.\d+)?)?$/i;
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const finite = (value) => typeof value === "number" && Number.isFinite(value);
const vector = (value) => Array.isArray(value) && value.length === 3 && value.every(finite);
const round3 = (value) => Math.round(value * 1000) / 1000;
const plain = (word) => String(word).toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

/** A shot's lines as [{id, gap}]: the gap is the pause before the line (none before the first). */
export const shotLines = (shot) => (Array.isArray(shot?.lines) ? shot.lines : []).map((line, index) => {
  const entry = typeof line === "string" ? { id: line } : line ?? {};
  return { id: entry.id, gap: index === 0 ? 0 : entry.gap ?? LINE_GAP };
});

function pointProblem(value, where, actors) {
  if (vector(value)) return null;
  if (!isObject(value) || typeof value.of !== "string") return `${where} must be [x, y, z], or {"of": "<actor>", "offset": [x, y, z]}`;
  if (actors && !actors.has(value.of)) return `${where} follows "${value.of}", who is not in the game (${[...actors].join(", ")})`;
  if (value.offset !== undefined && !vector(value.offset)) return `${where}.offset must be [x, y, z]`;
  return null;
}

const TITLE_MAX = 36;
const HAND_FILE = /^(?![\\/])(?!.*(^|[\\/])\.\.([\\/]|$)).+\.m?js$/;
/** Longer than this with no voice, no music and no sound reads as a film that broke. */
const QUIET_MAX = 4;

/** Everything wrong with a shot list, as sentences. script: SCRIPT.json; stage: the stage's description. */
export function shotProblems(doc, { script = null, stage = null } = {}) {
  if (!isObject(doc)) return [`${SHOTS_FILE} must be a JSON object`];
  const problems = [];
  const say = (message) => problems.push(message);
  if (doc.schema !== SHOTS_SCHEMA) say(`schema must be "${SHOTS_SCHEMA}"`);
  const format = doc.format;
  if (!isObject(format) || ![format.width, format.height].every((value) => Number.isInteger(value) && value >= 240 && value <= 3840 && value % 2 === 0)) say("format must be {width, height, fps} with even sizes from 240 to 3840");
  if (isObject(format) && format.fps !== undefined && ![24, 25, 30, 60].includes(format.fps)) say("format.fps must be 24, 25, 30 or 60");
  if (!Array.isArray(doc.shots) || !doc.shots.length) { say("shots must list at least one shot"); return problems; }

  const actors = stage ? new Set(stage.actors.map((entry) => entry.id)) : null;
  const places = stage ? new Set(stage.places.map((entry) => entry.id)) : null;
  const cues = stage ? new Set(stage.cues.map((entry) => entry.do)) : null;
  const spoken = script ? (script.beats ?? []).flatMap((beat) => beat.lines ?? []).filter((line) => line?.speaker) : null;
  const order = spoken ? spoken.map((line) => line.id) : null;
  const seen = new Set();
  const used = [];

  doc.shots.forEach((shot, index) => {
    const where = isObject(shot) && typeof shot.id === "string" ? `shot ${shot.id}` : `shots[${index}]`;
    if (!isObject(shot)) { say(`${where} must be an object`); return; }
    if (typeof shot.id !== "string" || !ID.test(shot.id)) say(`${where} needs an id: lower-case letters, digits and hyphens`);
    else if (seen.has(shot.id)) say(`the shot id "${shot.id}" is used twice`);
    else seen.add(shot.id);
    for (const key of ["lead", "tail", "seconds"]) if (shot[key] !== undefined && !(finite(shot[key]) && shot[key] >= 0 && shot[key] <= 60)) say(`${where}.${key} must be seconds from 0 to 60`);
    if (shot.title !== undefined && !(typeof shot.title === "string" && shot.title.trim() && shot.title.length <= TITLE_MAX)) say(`${where}.title must be words to show over the picture, at most ${TITLE_MAX} letters`);
    if (shot.sudden !== undefined && !(Array.isArray(shot.sudden) && shot.sudden.every((entry) => finite(entry?.at) && typeof entry.why === "string" && entry.why.trim()))) say(`${where}.sudden must list {at: seconds, why: what is meant to change in one frame}`);
    const lines = shotLines(shot);
    const ids = new Set(lines.map((line) => line.id));
    for (const line of lines) {
      if (order && !order.includes(line.id)) say(`${where} plays line "${line.id}", which is not a spoken line of the script`);
      if (!(finite(line.gap) && line.gap >= -1 && line.gap <= 10)) say(`${where}: the gap before "${line.id}" must be seconds from -1 (talking over the end of the last line) to 10`);
      used.push(line.id);
    }
    const byHand = shot.file !== undefined;
    if (byHand) {
      if (typeof shot.file !== "string" || !HAND_FILE.test(shot.file)) say(`${where}.file must be a .js or .mjs file inside the film's folder`);
      for (const key of ["scene", "camera", "continues"]) if (shot[key] !== undefined) say(`${where} has a file, so ${key} belongs in that file`);
      if (shot.seed !== undefined && !Number.isInteger(shot.seed)) say(`${where}.seed must be a whole number`);
      if (!(finite(shot.seconds) || lines.length)) say(`${where} needs seconds, because nothing is said in it`);
      for (const cue of Array.isArray(shot.cues) ? shot.cues : []) if (cue?.do !== undefined || cue?.shake !== undefined) say(`${where}: a cue beside a file can only be a sound; the file does the rest`);
    } else if (shot.continues === true) {
      if (doc.shots[index - 1]?.file !== undefined) say(`${where} continues a shot that is written in a file; give it a scene`);
      if (index === 0) say(`${where} continues, but it is the first shot`);
      if (shot.scene !== undefined) say(`${where} has both a scene and continues: a shot either starts a scene or carries on from the one before`);
    } else if (!isObject(shot.scene) || typeof shot.scene.place !== "string") say(`${where} needs a scene ({place, actors}) or "continues": true`);
    else {
      if (places && !places.has(shot.scene.place)) say(`${where}: the game has no place "${shot.scene.place}" (${[...places].join(", ")})`);
      for (const [id, mark] of Object.entries(shot.scene.actors ?? {})) {
        if (actors && !actors.has(id)) say(`${where}: the game has no actor "${id}" (${[...actors].join(", ")})`);
        if (!isObject(mark) || !vector(mark.at)) say(`${where}: ${id} needs a mark to stand on: {"at": [x, y, z]}`);
      }
    }
    const moment = (value, label) => {
      if (finite(value)) { if (value < 0) say(`${label} must not be before the shot starts`); return; }
      const match = typeof value === "string" ? MOMENT.exec(value) : null;
      if (!match) { say(`${label} must be seconds, or a moment such as "start", "l2", "l2.end+0.3" or "l2:word"`); return; }
      if (!["start", "end"].includes(match[1]) && !ids.has(match[1])) say(`${label} names line "${match[1]}", which this shot does not play`);
    };
    if (byHand) { /* its file moves the camera */ }
    else if (!Array.isArray(shot.camera) || !shot.camera.length) say(`${where} needs a camera: [{at: 0, position, target}]`);
    else shot.camera.forEach((key, k) => {
      const label = `${where}.camera[${k}]`;
      if (!isObject(key)) { say(`${label} must be an object`); return; }
      moment(key.at ?? 0, `${label}.at`);
      for (const field of ["position", "target"]) { const problem = pointProblem(key[field], `${label}.${field}`, actors); if (problem) say(problem); }
      if (key.fov !== undefined && !(finite(key.fov) && key.fov >= 8 && key.fov <= 100)) say(`${label}.fov must be 8 to 100 degrees`);
      if (key.ease !== undefined && !EASES.includes(key.ease)) say(`${label}.ease must be one of ${EASES.join(", ")}`);
    });
    (Array.isArray(shot.cues) ? shot.cues : []).forEach((cue, k) => {
      const label = `${where}.cues[${k}]`;
      if (!isObject(cue)) { say(`${label} must be an object`); return; }
      moment(cue.at ?? 0, `${label}.at`);
      if (cue.do === undefined && cue.sound === undefined && cue.shake === undefined) say(`${label} does nothing: give it do, sound or shake`);
      if (cue.do !== undefined && cues && !cues.has(cue.do)) say(`${label}: the game cannot do "${cue.do}" (${[...cues].join(", ")})`);
      if (cue.actor !== undefined && actors && !actors.has(cue.actor)) say(`${label}: the game has no actor "${cue.actor}"`);
      if (cue.shake !== undefined && !(finite(cue.shake) && cue.shake > 0 && cue.shake <= 2)) say(`${label}.shake must be above 0 and at most 2`);
    });
  });
  if (order) {
    const missing = order.filter((id) => !used.includes(id));
    if (missing.length) say(`no shot plays ${missing.map((id) => `"${id}"`).join(", ")}`);
    const played = used.filter((id) => order.includes(id));
    if (new Set(played).size !== played.length) say("a line is played by more than one shot; let one shot hold it, or split the line in the script");
    else if (played.some((id, i) => i > 0 && order.indexOf(id) < order.indexOf(played[i - 1]))) say("the shots play the lines in another order than the script");
  }
  return problems;
}

/** A moment of a shot in seconds from its start. lines: Map id → {start, end, words: [{text, start}]}. */
export function momentAt(value, { seconds, lines }) {
  if (finite(value)) return value;
  const [, name, end, word, offset] = MOMENT.exec(String(value)) ?? [];
  const shift = offset ? Number(offset) : 0;
  if (name === "start") return shift;
  if (name === "end") return seconds + shift;
  const line = lines.get(name);
  if (!line) throw new Error(`"${value}" names a line this shot does not play`);
  if (!word) return (end ? line.end : line.start) + shift;
  const hit = line.words.find((entry) => plain(entry.text) === plain(word));
  if (!hit) throw new Error(`"${value}": line ${name} has no word "${word}"`);
  return hit.start + shift;
}

/**
 * The film's clock. takes: {lineId: {seconds, words?: [{text, start, end}]}}
 * (words from the take's own start). Every shot starts and ends on a frame.
 */
export function timeline(doc, takes = {}) {
  const fps = doc.format?.fps ?? 30;
  const onFrame = (value) => Math.round(value * fps) / fps;
  let clock = 0;
  const shots = doc.shots.map((shot, index) => {
    const lines = new Map();
    let t = shot.lead ?? SHOT_LEAD;
    for (const { id, gap } of shotLines(shot)) {
      const take = takes[id];
      if (!take) throw new Error(`line "${id}" has no take; run launchclip game voice first`);
      const from = Math.max(0, t + gap);
      lines.set(id, { start: from, end: from + take.seconds, words: (take.words ?? []).map((word) => ({ ...word, start: from + word.start, end: from + word.end })) });
      t = from + take.seconds;
    }
    const spokenEnd = Math.max(0, ...[...lines.values()].map((line) => line.end));
    const wanted = Math.max(SHOT_MIN, shot.seconds ?? 0, lines.size ? spokenEnd + (shot.tail ?? SHOT_TAIL) : (shot.lead ?? 0) + (shot.tail ?? 0));
    const frames = Math.ceil(wanted * fps - 1e-6);
    const seconds = frames / fps;
    const at = (value) => Math.min(seconds, Math.max(0, momentAt(value ?? 0, { seconds, lines })));
    const solved = {
      id: shot.id, start: onFrame(clock), end: onFrame(clock + seconds), seconds, frames,
      continues: shot.continues === true, scene: shot.scene ?? null, energy: shot.energy ?? null, mix: shot.mix ?? null, ...(shot.sudden ? { sudden: shot.sudden } : {}), ...(shot.title ? { title: shot.title } : {}),
      lines: [...lines].map(([id, line]) => ({ id, start: round3(line.start), end: round3(line.end), words: line.words.map((word) => ({ ...word, start: round3(word.start), end: round3(word.end) })) })),
      ...(shot.file ? { file: shot.file, seed: shot.seed ?? index + 1 } : {}),
      camera: (shot.camera ?? []).map(({ at: when, ...key }) => ({ t: round3(at(when)), ...key })).sort((a, b) => a.t - b.t),
      cues: (shot.cues ?? []).map(({ at: when, ...cue }) => ({ t: round3(at(when)), ...cue })).sort((a, b) => a.t - b.t)
    };
    clock = solved.end;
    return solved;
  });
  return { schema: "launchclip.game-timeline.v1", fps, duration: clock, shots };
}

/** Stretches where the music is out and nobody speaks and nothing makes a sound for too long. solved: timeline(). */
export function quietStretches(solved, most = QUIET_MAX) {
  const found = [];
  let from = null, shots = [];
  const close = (until) => {
    if (from !== null && until - from > most) found.push({ id: "long-silence", start: round3(from), end: round3(until), shots: [...new Set(shots)], message: `nothing can be heard for ${(until - from).toFixed(1)} s (${[...new Set(shots)].join(", ")})`, fix: 'Take "mix": {"music": "out"} off all but the shot the silence is for, or give the picture a sound.' });
  };
  for (const shot of solved.shots) {
    if (shot.mix?.music !== "out") { close(shot.start); from = null; shots = []; continue; }
    if (from === null) from = shot.start;
    shots.push(shot.id);
    const sounds = [...shot.lines, ...shot.cues.filter((cue) => cue.sound && cue.sound !== "none").map((cue) => ({ start: cue.t, end: cue.t + 0.5 }))].sort((a, b) => a.start - b.start);
    for (const sound of sounds) { close(shot.start + sound.start); from = Math.max(from, shot.start + sound.end); shots = [shot.id]; }
  }
  close(solved.duration);
  return found;
}

const EASE = {
  "in-out": (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2),
  linear: (p) => p,
  in: (p) => p ** 3,
  out: (p) => 1 - (1 - p) ** 3,
  cut: (p) => (p < 1 ? 0 : 1)
};
const mix = (a, b, p) => a.map((value, i) => value + (b[i] - value) * p);

function point(value, where) {
  if (Array.isArray(value)) return value;
  const body = where(value.of);
  if (!body) throw new Error(`the camera follows "${value.of}", who is not in the scene`);
  const from = value.head ? body.head : body.feet;
  return from.map((n, i) => n + (value.offset?.[i] ?? 0));
}

/** The camera at t seconds: eased from one key to the next, a key's `ease` being how it is reached. shakes: [{t, shake}]. */
export function cameraAt(keys, t, where = () => null, shakes = []) {
  const next = keys.findIndex((key) => key.t > t);
  const b = next === -1 ? keys.at(-1) : keys[next];
  const a = next <= 0 ? b : keys[next - 1];
  const solve = (key) => ({ position: point(key.position, where), target: point(key.target, where), fov: key.fov ?? DEFAULT_FOV });
  const from = solve(a);
  const to = a === b ? from : solve(b);
  const p = a === b ? 1 : EASE[b.ease ?? "in-out"](Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))));
  const camera = { position: mix(from.position, to.position, p), target: mix(from.target, to.target, p), fov: from.fov + (to.fov - from.fov) * p };
  for (const { t: hit, shake } of shakes) {
    const since = t - hit;
    if (since < 0 || since > 0.7) continue;
    // Two waves that never line up read as a knock, not a wobble; it swells over two frames, because one frame out of place reads as a fault. Strength is a share of the distance to the subject.
    const reach = Math.hypot(...camera.position.map((n, i) => n - camera.target[i])) * 0.02 * shake * (1 - since / 0.7) ** 2 * Math.min(1, since / 0.08);
    camera.position = [camera.position[0] + reach * Math.sin(since * 21), camera.position[1] + reach * Math.sin(since * 17), camera.position[2]];
  }
  return camera;
}

/** Where a body lands in the picture: {x, y} of the head and the body's height, as shares of the frame (0,0 top left), or null behind the camera. */
export function framing(camera, body, { width, height }) {
  const sub = (a, b) => a.map((n, i) => n - b[i]);
  const dot = (a, b) => a.reduce((sum, n, i) => sum + n * b[i], 0);
  const unit = (a) => { const size = Math.hypot(...a) || 1; return a.map((n) => n / size); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const ahead = unit(sub(camera.target, camera.position));
  const right = unit(cross(ahead, [0, 1, 0]));
  const up = cross(right, ahead);
  const scale = 1 / Math.tan((camera.fov * Math.PI) / 360);
  const see = (spot) => {
    const d = sub(spot, camera.position);
    const depth = dot(d, ahead);
    if (depth <= 0.01) return null;
    return { x: 0.5 + (dot(d, right) / depth) * scale * (height / width) / 2, y: 0.5 - (dot(d, up) / depth) * scale / 2 };
  };
  const head = see(body.head);
  const feet = see(body.feet);
  if (!head || !feet) return null;
  return { x: head.x, y: head.y, tall: Math.hypot((head.x - feet.x) * width / height, head.y - feet.y) };
}
