// Checks on each generated take (docs/GENERATED_PRESENTER_RFC.md §7), before
// it is handed off as a recording. A failed check retries the take within the
// budget; a check that cannot run says "not-checked", never "pass".
//
//   shape    vertical, as asked
//   audio    the take has a sound track (the speech)
//   length   lipsync: the clip covers the supplied audio; native: the last
//            heard word ends inside the clip
//   words    the transcript against the script: any invented, skipped or
//            changed word fails a native take; a lipsync take inherits the
//            words from its audio, so only a large gap (a silent stretch) fails
//   look     a vision model on first, middle and last frames beside the
//            identity image: same person throughout, no text or captions,
//            no malformed hands or faces
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { normalizeWord } from "../voice/words.js";

const run = promisify(execFile);

/** ffprobe → {duration, width, height, audio} */
export async function probeMedia(file) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", file]);
  const out = JSON.parse(stdout);
  const video = (out.streams ?? []).find((stream) => stream.codec_type === "video");
  return {
    duration: Math.round(Number(out.format?.duration ?? 0) * 1000) / 1000,
    width: Number(video?.width ?? 0),
    height: Number(video?.height ?? 0),
    audio: (out.streams ?? []).some((stream) => stream.codec_type === "audio")
  };
}

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

// "15" and "fifteen" are the same spoken word: whole numbers under 1000 become words.
function spoken(token) {
  const word = normalizeWord(token);
  if (!/^\d{1,3}$/.test(word)) return word ? [word] : [];
  const n = Number(word);
  const under100 = (value) => (value < 20 ? [ONES[value]] : [TENS[Math.floor(value / 10)], ...(value % 10 ? [ONES[value % 10]] : [])]);
  if (n < 100) return under100(n);
  return [ONES[Math.floor(n / 100)], "hundred", ...(n % 100 ? under100(n % 100) : [])];
}

const tokens = (text) => String(text ?? "").split(/\s+/).flatMap(spoken);

/**
 * Word-level difference between what should be said and what was heard.
 * → {expected, heard, inserted: [...], skipped: [...], changed: [[said, heard]], accuracy}
 */
export function wordDiff(expected, heard) {
  // A compound heard as two words, or two words heard as one ("blacktype" / "black type"), is the same speech.
  const a = joinCompounds(tokens(expected), new Set(tokens(heard)));
  const b = joinCompounds(tokens(heard), new Set(a));
  const rows = a.length + 1;
  const cols = b.length + 1;
  const cost = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      cost[i][j] = Math.min(cost[i - 1][j] + 1, cost[i][j - 1] + 1, cost[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  const inserted = [];
  const skipped = [];
  const changed = [];
  for (let i = a.length, j = b.length; i > 0 || j > 0;) {
    if (i > 0 && j > 0 && cost[i][j] === cost[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) {
      if (a[i - 1] !== b[j - 1]) changed.unshift([a[i - 1], b[j - 1]]);
      i--; j--;
    } else if (i > 0 && cost[i][j] === cost[i - 1][j] + 1) { skipped.unshift(a[i - 1]); i--; }
    else { inserted.unshift(b[j - 1]); j--; }
  }
  const errors = inserted.length + skipped.length + changed.length;
  return { expected: a.length, heard: b.length, inserted, skipped, changed, accuracy: a.length ? Math.max(0, Math.round((1 - errors / a.length) * 1000) / 1000) : 1 };
}

function joinCompounds(list, other) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const both = i + 1 < list.length ? list[i] + list[i + 1] : null;
    if (both && other.has(both) && !other.has(list[i])) { out.push(both); i++; } else out.push(list[i]);
  }
  return out;
}

/**
 * Check one take. take: {text, role}; route; media: probeMedia result;
 * audioSeconds: the supplied audio's length (lipsync); transcript: [{word|text, start, end}]
 * or null when no transcriber ran; look: a vision verdict {ok, problems} or null.
 * → {ok, checks: [{id, status: "pass"|"fail"|"not-checked", detail}]}
 */
export function checkTake({ take, route, media, audioSeconds = null, transcript = null, look = null, aspect = "9:16", tolerance = 0.5 }) {
  const checks = [];
  const add = (id, status, detail) => checks.push({ id, status, detail });
  if (aspect === "9:16") add("shape", media.height > media.width ? "pass" : "fail", `${media.width}×${media.height}`);
  add("audio", media.audio ? "pass" : "fail", media.audio ? "has a sound track" : "no sound track: the take has no speech");
  if (route === "lipsync" || route === "reference") {
    if (audioSeconds == null) add("length", "not-checked", "no audio length given");
    else add("length", media.duration + tolerance >= audioSeconds ? "pass" : "fail", `clip ${media.duration} s for ${round(audioSeconds)} s of audio`);
  } else if (transcript?.length) {
    const lastEnd = Math.max(...transcript.map((word) => Number(word.end) || 0));
    add("length", lastEnd <= media.duration + 0.05 ? "pass" : "fail", `last word ends at ${round(lastEnd)} s of ${media.duration} s`);
  } else add("length", "not-checked", "no transcript: run with whisper installed or pass a transcriber");
  if (transcript) {
    const heard = transcript.map((word) => word.word ?? word.text ?? "").join(" ");
    const diff = wordDiff(take.text, heard);
    const detail = describeDiff(diff);
    // Native takes say the words themselves: any slip fails. Lipsync takes say the audio's words, so
    // only a big gap (a silent or garbled stretch) fails; transcription noise on a few words does not.
    const ok = route === "native" ? diff.inserted.length + diff.skipped.length + diff.changed.length === 0 : diff.accuracy >= 0.85;
    add("words", ok ? "pass" : "fail", detail);
  } else add("words", "not-checked", "no transcript: run with whisper installed or pass a transcriber");
  if (look?.error) add("look", "not-checked", `the look check could not run: ${look.error}`);
  else if (look) add("look", look.ok ? "pass" : "fail", look.ok ? "same person, no text, hands and face clean" : (look.problems ?? []).join("; ") || "the vision check failed it");
  else add("look", "not-checked", "no vision model: pass --judge fal (or <provider:model>) to check identity, text and hands");
  return { ok: checks.every((check) => check.status !== "fail"), checks };
}

export function describeDiff(diff) {
  const parts = [];
  if (diff.skipped.length) parts.push(`skipped: ${diff.skipped.join(" ")}`);
  if (diff.inserted.length) parts.push(`added: ${diff.inserted.join(" ")}`);
  if (diff.changed.length) parts.push(`changed: ${diff.changed.map(([said, heard]) => `${said}→${heard}`).join(", ")}`);
  return `${Math.round(diff.accuracy * 100)}% of ${diff.expected} words${parts.length ? `; ${parts.join("; ")}` : ""}`;
}

/** Grab frames at the given fractions of the clip → png paths in a temp folder (caller removes `dir`). */
export async function grabFrames(file, duration, fractions = [0.05, 0.5, 0.95], { sheet = false } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), "launchclip-presenter-frames-"));
  const files = [];
  for (const [index, fraction] of fractions.entries()) {
    const out = path.join(dir, `f${index}.png`);
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(Math.max(0, duration * fraction)), "-i", file, "-frames:v", "1", out]);
    files.push(out);
  }
  if (!sheet) return { dir, files };
  // A contact sheet through the whole take, about a tile a second (at most 16), so something on
  // screen for a few seconds between the three frames (a model's made-up subtitle) is seen too.
  const tiles = Math.min(SHEET_TILES, Math.max(4, Math.ceil(duration)));
  const out = path.join(dir, "sheet.jpg");
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-vf", `fps=${tiles}/${Math.max(0.1, duration)},scale=240:-2,tile=4x${Math.ceil(tiles / 4)}`, "-frames:v", "1", "-q:v", "4", out]);
  return { dir, files, sheet: out, tiles };
}

const SHEET_TILES = 16;

const LOOK_SCHEMA = Object.freeze({
  type: "object",
  additionalProperties: false,
  required: ["same_person", "has_text", "malformed", "problems"],
  properties: { same_person: { type: "boolean" }, has_text: { type: "boolean" }, malformed: { type: "boolean" }, problems: { type: "array", items: { type: "string" } } }
});

/**
 * The look check with a vision client (src/make/models.js createMakeClient(...).client):
 * the identity image first, then frames from the start, middle and end of the take.
 * → async ({file, duration, identityImage}) → {ok, problems}
 */
export function visionLookCheck(client) {
  return async ({ file, duration, identityImage }) => {
    const frames = await grabFrames(file, duration, undefined, { sheet: true });
    try {
      const image = async (entry) => ({ url: `data:image/${/\.jpe?g$/i.test(entry) ? "jpeg" : /\.webp$/i.test(entry) ? "webp" : "png"};base64,${(await readFile(entry)).toString("base64")}`, detail: "low" });
      const result = await client.runStructured({
        instructions: "You check a generated phone video of a person talking to camera. Image 1 is the identity reference; images 2-4 are frames from the start, middle and end of the video; image 5 is a contact sheet of frames taken through the whole video, left to right, top to bottom. Say whether every frame shows the same person as the reference (face, hair, skin tone); whether any frame or any tile of the sheet shows text, captions, subtitles, letters in any script or a logo (look closely at every tile: made-up subtitles are often small and low in the frame); and whether any frame has malformed hands, extra or missing fingers, or a distorted face (ignore ordinary motion blur on a moving hand). List each problem in a short phrase, naming the tile when it is on the sheet.",
        input: "Check the frames and the sheet against the reference.",
        images: await Promise.all([identityImage, ...frames.files, frames.sheet].map(image)),
        schema: LOOK_SCHEMA,
        schemaName: "launchclip_presenter_look",
        maxOutputTokens: 2000
      });
      const value = result?.value ?? {};
      const problems = [...(Array.isArray(value.problems) ? value.problems.map(String) : [])];
      if (!value.same_person && !problems.length) problems.push("not the same person as the reference");
      if (value.has_text && !problems.some((p) => /text|caption|subtitle|logo/i.test(p))) problems.push("text in the frame");
      if (value.malformed && !problems.some((p) => /hand|finger|face/i.test(p))) problems.push("malformed hands or face");
      return { ok: Boolean(value.same_person) && !value.has_text && !value.malformed, problems };
    } finally {
      await rm(frames.dir, { recursive: true, force: true });
    }
  };
}

function round(value) {
  return Math.round(Number(value) * 100) / 100;
}
