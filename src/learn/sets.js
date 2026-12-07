// The sets layer of a learned style: the places a set of videos is built in,
// measured as numbers and kept as sets.json in the kit.
//
// Two sources, joined per video:
//   - pixels, from full-resolution frames (every SETS_STEP seconds, the
//     caption band cut out): texture energy, material count, haze, accent
//     glows, where the key light falls, and the frame's value;
//   - place labels, written by the agent on the skill path (no model key):
//     <id>.sets.json beside the video, one entry a place the video stands in
//     (SETS_LABELS below). Places, types, indoor or out, one world or
//     separate sets, depth layers, dressing, time of day, shafts, how far a
//     pull-out reveals and how one place leads to the next come from them.
// With no labels the pixel ranges are kept and the place measures are
// unreliable. picks turns the ranges into toon-world `set` params
// (kit/core/toon-sets.mjs), so a kit storyboard picks its places from here.
//
// Only numbers and label words leave this file: no frame, pixel or word.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { SET_PLACES } from "@launchclip/core/toon-sets.mjs";
import { frameArgs, framesWithoutBand } from "../frame_read.js";
import { streamRawFrames } from "../render_look_analysis.js";
import { detectCaptions } from "../style_reference.js";
import { range } from "./look.js";
import { ruleOrHabit } from "./shares.js";

export const SETS_SCHEMA = "launchclip.sets.v1";
export const SETS_LABELS_SCHEMA = "launchclip.sets-labels.v1";
export const SETS_STEP = 2;
const MAX_FRAMES = 40;

// The place types a label may name, and the toon-world place each is built as (null: none is built yet).
export const PLACE_TYPES = Object.freeze({
  room: "room", workshop: "room", office: "room", classroom: "room", hall: "room", cell: "room", shop: "room", kitchen: "room",
  street: "street", town: "street", yard: "street", castle: "street",
  canyon: "canyon", desert: "canyon", mountain: "canyon", cave: "canyon",
  railway: "railway", station: "railway", field: null,
  sea: "sea", ship: "sea", shore: "sea",
  forest: null, sky: null, space: null, underground: null, closeup: null, other: null
});
export const SETS_LABELS = Object.freeze({
  world: ["one", "separate"],
  enters: ["start", "travel", "cut"],
  dressing: ["sparse", "some", "dense"],
  time: ["day", "golden", "dusk", "night", "interior"],
  key: ["left", "right", "top", "back", "front"],
  haze: ["none", "light", "heavy"]
});
const HAZE = { none: 0.05, light: 0.3, heavy: 0.65 };
const round = (value, places = 3) => (Number.isFinite(value) ? Math.round(value * 10 ** places) / 10 ** places : null);
const median = (values) => range(values)?.p50 ?? null;

// ---------------------------------------------------------------------------
// One frame

/**
 * Set measures of one rgb24 frame {width, height, data} at full resolution.
 * texture: mean |Laplacian| of Y' (fine surface detail, in levels); materials:
 * colours (16 levels a channel) holding ≥ 0.3% of pixels; haze: the dark
 * channel's mean (0–1: the darkest channel over 15-px blocks, which haze
 * lifts); glows: small bright blobs well above the frame's median; key: where
 * the brightest tenth of the frame sits (x, y from the centre, −1–1); value:
 * median Y' (0–1).
 */
export function setFeatures(frame) {
  const { width, height, data } = frame, n = width * height;
  const luma = new Float32Array(n), bins = new Map(), hist = new Uint32Array(256);
  for (let i = 0, o = 0; i < n; i += 1, o += 3) {
    const y = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
    luma[i] = y; hist[Math.min(255, Math.round(y))] += 1;
    const key = (data[o] >> 4) << 8 | (data[o + 1] >> 4) << 4 | data[o + 2] >> 4;
    bins.set(key, (bins.get(key) ?? 0) + 1);
  }
  let texture = 0, count = 0;
  for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
    const p = y * width + x;
    texture += Math.abs(4 * luma[p] - luma[p - 1] - luma[p + 1] - luma[p - width] - luma[p + width]) / 4; count += 1;
  }
  let materials = 0;
  for (const c of bins.values()) if (c >= 0.003 * n) materials += 1;
  const quant = (q) => { let seen = 0; for (let v = 0; v < 256; v += 1) { seen += hist[v]; if (seen >= q * n) return v; } return 255; };
  const mid = quant(0.5), top = quant(0.9);
  // 15-px blocks: the dark channel, and the bright blobs.
  const B = 15, bw = Math.floor(width / B), bh = Math.floor(height / B), bright = new Uint8Array(bw * bh);
  let dark = 0, kx = 0, ky = 0, kn = 0;
  for (let by = 0; by < bh; by += 1) for (let bx = 0; bx < bw; bx += 1) {
    let lo = 255, sum = 0;
    for (let y = by * B; y < by * B + B; y += 1) for (let x = bx * B; x < bx * B + B; x += 1) {
      const p = y * width + x, o = p * 3;
      lo = Math.min(lo, data[o], data[o + 1], data[o + 2]); sum += luma[p];
    }
    dark += lo;
    const mean = sum / (B * B);
    if (mean >= Math.max(top, mid + 70) && mean >= 200) bright[by * bw + bx] = 1;
    if (mean >= top) { kx += (bx + 0.5) / bw * 2 - 1; ky += (by + 0.5) / bh * 2 - 1; kn += 1; }
  }
  // A glow is a bright blob of at most 1.5% of the frame (a window wall or a sky is not one).
  let glows = 0;
  const seen = new Uint8Array(bw * bh), limit = Math.max(2, 0.015 * bw * bh);
  for (let i = 0; i < bright.length; i += 1) {
    if (!bright[i] || seen[i]) continue;
    let size = 0;
    const stack = [i]; seen[i] = 1;
    while (stack.length) {
      const j = stack.pop(), x = j % bw, y = (j - x) / bw;
      size += 1;
      for (const k of [x > 0 ? j - 1 : -1, x < bw - 1 ? j + 1 : -1, y > 0 ? j - bw : -1, y < bh - 1 ? j + bw : -1]) if (k >= 0 && bright[k] && !seen[k]) { seen[k] = 1; stack.push(k); }
    }
    if (size <= limit) glows += 1;
  }
  return { texture: round(texture / count, 2), materials, haze: round(dark / (bw * bh) / 255), glows, key: [round(kn ? kx / kn : 0, 2), round(kn ? ky / kn : 0, 2)], value: round(mid / 255) };
}

// Full-resolution rgb24 frames every SETS_STEP seconds, at most MAX_FRAMES spread over the video.
async function setFrames(file) {
  const out = await new Promise((resolve, reject) => execFile("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", file], (error, stdout) => (error ? reject(error) : resolve(stdout))));
  const probe = JSON.parse(out), size = { width: Number(probe.streams?.[0]?.width), height: Number(probe.streams?.[0]?.height), duration: Number(probe.format?.duration) };
  if (!size.width) throw new Error(`could not read the size of ${file}`);
  const fps = Math.min(1 / SETS_STEP, size.duration > 0 ? MAX_FRAMES / size.duration : 1 / SETS_STEP);
  const frames = [];
  await streamRawFrames("ffmpeg", frameArgs(file, { fps }), size.width * size.height * 3, (data) => { if (frames.length < MAX_FRAMES) frames.push({ width: size.width, height: size.height, data: Buffer.from(data) }); });
  return { frames, fps };
}

/** The set measures of one video's frames: per frame, and their medians. adapters.frames(file) → {frames, fps}. */
export async function measureSets(file, adapters = {}) {
  const { frames, fps } = await (adapters.frames ?? setFrames)(path.resolve(file));
  const kept = framesWithoutBand(frames, frames.length ? detectCaptions(frames) : null);
  const per = kept.map((frame, i) => ({ at: round(i / fps, 2), ...setFeatures(frame) }));
  const pick = (key) => median(per.map((f) => f[key]));
  return { frames: per.length, texture: pick("texture"), materials: pick("materials"), haze: pick("haze"), glows: pick("glows"), value: pick("value"), key_x: median(per.map((f) => f.key[0])), key_y: median(per.map((f) => f.key[1])), per_frame: per };
}

// ---------------------------------------------------------------------------
// Labels

/** Problems with one video's place labels (SETS_LABELS_SCHEMA); [] when it is fit to learn from. */
export function setsLabelProblems(doc, { duration = null } = {}) {
  const out = [];
  if (doc?.schema !== SETS_LABELS_SCHEMA) out.push(`schema must be ${SETS_LABELS_SCHEMA}`);
  if (!SETS_LABELS.world.includes(doc?.world)) out.push(`world must be ${SETS_LABELS.world.join(" or ")}`);
  if (!Array.isArray(doc?.places) || !doc.places.length) return [...out, "places must list at least one place"];
  doc.places.forEach((place, i) => {
    const at = `places[${i}]`;
    if (!Number.isFinite(place?.from) || !Number.isFinite(place?.to) || place.to <= place.from || place.from < 0 || (duration > 0 && place.to > duration + 0.5)) out.push(`${at}: from and to must be seconds inside the video, from before to`);
    if (!(place?.type in PLACE_TYPES)) out.push(`${at}.type must be one of ${Object.keys(PLACE_TYPES).join(", ")}`);
    if (typeof place?.indoor !== "boolean") out.push(`${at}.indoor must be true or false`);
    for (const key of ["enters", "dressing", "time", "key", "haze"]) if (!SETS_LABELS[key].includes(place?.[key])) out.push(`${at}.${key} must be one of ${SETS_LABELS[key].join(", ")}`);
    if (!Number.isInteger(place?.layers) || place.layers < 1 || place.layers > 8) out.push(`${at}.layers must be the depth layers seen, 1–8`);
    if (!Number.isInteger(place?.glows) || place.glows < 0 || place.glows > 20) out.push(`${at}.glows must be a count, 0–20`);
    if (typeof place?.shafts !== "boolean") out.push(`${at}.shafts must be true or false`);
    if (place?.figure !== null && !(Array.isArray(place?.figure) && place.figure.length === 2 && place.figure.every((v) => Number.isFinite(v) && v > 0 && v <= 1.5))) out.push(`${at}.figure must be [closest, widest] figure heights as shares of the frame height, or null with no figure`);
  });
  if (doc.places[0] && doc.places[0].enters !== "start") out.push("places[0].enters must be start");
  return out;
}

/** What the agent writes, for labels-needed.md. */
export function setsLabelInstructions() {
  return [
    `Also write \`<id>.sets.json\` beside each video: the places it stands in, from the frame strips (no words). Shape: {"schema": "${SETS_LABELS_SCHEMA}", "world": ${SETS_LABELS.world.map((v) => `"${v}"`).join(" | ")}, "places": [...]}, world "one" when the places are spots of one continuous world the camera moves through.`,
    "",
    "Each place, in order: `from`, `to` (seconds), `type` (" + Object.keys(PLACE_TYPES).join(", ") + "), `indoor` (true/false), `enters` (" + SETS_LABELS.enters.join(", ") + ": how the camera got here; the first is start), `layers` (depth layers seen, 1–8: floor, props, walls, beyond…), `dressing` (" + SETS_LABELS.dressing.join(", ") + "), `time` (" + SETS_LABELS.time.join(", ") + "), `key` (" + SETS_LABELS.key.join(", ") + ": where the main light comes from), `glows` (accent lights seen), `shafts` (light shafts seen), `haze` (" + SETS_LABELS.haze.join(", ") + "), `figure` ([closest, widest]: a figure's height as a share of the frame height in the closest and widest shot of the place, or null).",
    ""
  ].join("\n");
}

/** One video's labels as numbers. */
function labelSummary(doc) {
  const places = doc.places, moves = places.slice(1);
  const reveals = places.filter((p) => p.figure).map((p) => p.figure[0] / Math.max(1e-3, p.figure[1]));
  const widest = places.filter((p) => p.figure).map((p) => 1 / Math.max(1e-3, p.figure[1]));
  return {
    places: places.length, types: places.map((p) => p.type), world: doc.world,
    indoor_share: round(places.filter((p) => p.indoor).length / places.length),
    layers: median(places.map((p) => p.layers)), dense_share: round(places.filter((p) => p.dressing === "dense").length / places.length),
    glows: median(places.map((p) => p.glows)), shafts_share: round(places.filter((p) => p.shafts).length / places.length),
    haze: median(places.map((p) => HAZE[p.haze])), times: places.map((p) => p.time), keys: places.map((p) => p.key),
    reveal: median(reveals), reveal_heights: median(widest),
    travel_share: moves.length ? round(moves.filter((p) => p.enters === "travel").length / moves.length) : null
  };
}

// ---------------------------------------------------------------------------
// The set

const top = (values) => {
  const counts = {};
  for (const v of values) counts[v] = (counts[v] ?? 0) + 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

/**
 * Learn the sets layer of a set: {dir, videos: [{id, path}]}. A video's place
 * labels are <id>.sets.json beside it. context: the kit contract's (src/learn/index.js);
 * layers.motion.construction is kept beside the places. adapters: {measure(file) (measureSets)}.
 * → {data: {schema, construction, ranges, places, rules, picks, per_video}, unreliable, notes},
 *   with status "unreliable" (the pixel ranges only) when no video has place labels.
 */
export async function learnSets(set, { layers = {}, options = {} } = {}, adapters = {}) {
  const head = { schema: SETS_SCHEMA, id: options.id ?? null, construction: layers.motion?.construction ?? null };
  const per = [];
  for (const video of set.videos) {
    const file = path.resolve(set.dir ?? ".", video.path);
    const pixels = await (adapters.measure ?? measureSets)(file);
    const labelFile = path.join(path.dirname(file), `${video.id}.sets.json`);
    let labels = null, problems = [];
    if (existsSync(labelFile)) {
      const doc = JSON.parse(await readFile(labelFile, "utf8"));
      problems = setsLabelProblems(doc);
      if (!problems.length) labels = { ...labelSummary(doc), raw: doc.places };
    }
    const { per_frame, ...measured } = pixels;
    per.push({ id: video.id, pixels: measured, labels, ...(problems.length ? { problems } : {}) });
  }
  const notes = [], unreliable = [];
  const labelled = per.filter((v) => v.labels);
  const ranges = { pixels: Object.fromEntries(["texture", "materials", "haze", "glows", "value", "key_x"].map((key) => [key, range(per.map((v) => v.pixels[key]))])), places: {} };
  for (const v of per.filter((entry) => entry.problems)) notes.push(`${v.id}.sets.json not used: ${v.problems[0]}`);
  // Pixel proxies with no calibration clip: kept as ranges for checks, never made rules.
  unreliable.push("sets.pixels");
  if (!labelled.length) {
    unreliable.push("sets.places");
    notes.push("no place labels: places, lighting, reveal and connections are not learned (write <id>.sets.json beside each video, then style learn --only sets)");
    return { status: "unreliable", reason: "no place labels (<id>.sets.json)", data: { ...head, ranges, places: [], rules: [], picks: [], per_video: per }, unreliable, notes };
  }
  const raw = labelled.flatMap((v) => v.labels.raw);
  for (const v of labelled) delete v.labels.raw;
  const L = labelled.map((v) => v.labels), of = L.length;
  for (const key of ["places", "indoor_share", "layers", "dense_share", "glows", "shafts_share", "haze", "reveal", "reveal_heights", "travel_share"]) ranges.places[key] = range(L.map((l) => l[key]));
  const types = top(L.flatMap((l) => l.types));
  const total = types.reduce((sum, [, c]) => sum + c, 0);
  const places = types.map(([type, count]) => ({ type, build: PLACE_TYPES[type], share: round(count / total), videos: L.filter((l) => l.types.includes(type)).length }));
  const rules = [];
  const rule = (id, says, count) => { const kind = ruleOrHabit(count, of); if (kind) rules.push({ id, says, count, of, rule: kind }); };
  rule("world.one", "one continuous world a video, the camera travelling between its places", L.filter((l) => l.world === "one").length);
  rule("world.separate", "separate sets a video, cut between", L.filter((l) => l.world === "separate").length);
  rule("places.several", "two or more places a video", L.filter((l) => l.places >= 2).length);
  rule("connect.travel", "most places are reached by camera travel, not a cut", L.filter((l) => (l.travel_share ?? 0) >= 0.5).length);
  rule("indoor", "mostly indoor sets", L.filter((l) => l.indoor_share >= 0.5).length);
  rule("outdoor", "mostly outdoor sets", L.filter((l) => l.indoor_share < 0.5).length);
  rule("glows", "accent glows in most places", L.filter((l) => (l.glows ?? 0) >= 1).length);
  rule("shafts", "light shafts in some places", L.filter((l) => l.shafts_share > 0).length);
  rule("reveal", "a pull-out reveals the place (the figure shrinks 2× or more)", L.filter((l) => (l.reveal ?? 0) >= 2).length);
  const times = top(L.flatMap((l) => l.times));
  return { data: { ...head, ranges, places, rules, times: Object.fromEntries(times), picks: picksOf(places, raw, rules, ranges.places), per_video: per }, unreliable, notes };
}

/**
 * toon-world `set` params (kit/core/toon-sets.mjs), one a buildable place,
 * most used first, each from the labelled places built as it: their usual
 * time (day for an interior), haze, glows, shafts, dressing and how many
 * figure heights their widest shot shows. Spots: the set's places a video
 * when they are one world, else 1. → [{from: label types, set: {...}}]
 */
export function picksOf(places, raw, rules, ranges) {
  const spots = rules.some((r) => r.id === "world.one") ? Math.max(1, Math.min(4, Math.round(ranges.places?.p50 ?? 1))) : 1;
  const picks = [];
  for (const build of [...new Set(places.map((p) => p.build))]) {
    if (!build || !SET_PLACES.includes(build)) continue;
    const these = raw.filter((p) => PLACE_TYPES[p.type] === build), share = (test) => these.filter(test).length / these.length;
    const time = top(these.map((p) => p.time).filter((t) => t !== "interior"))[0]?.[0] ?? "day";
    const widest = median(these.filter((p) => p.figure).map((p) => 1 / Math.max(1e-3, p.figure[1])));
    picks.push({ from: [...new Set(these.map((p) => p.type))], set: {
      place: build, spots, time,
      dressing: share((p) => p.dressing === "dense") >= 0.5 ? "dense" : share((p) => p.dressing === "sparse") >= 0.5 ? "sparse" : "some",
      haze: round(median(these.map((p) => HAZE[p.haze])), 2),
      glows: Math.max(0, Math.min(8, Math.round(median(these.map((p) => p.glows))))),
      shafts: Math.round(4 * share((p) => p.shafts)),
      reveal: round(Math.max(4, Math.min(30, widest ?? 9)), 1)
    } });
  }
  return picks;
}
