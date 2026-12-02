// The Podcast clip crop: a wide conversation recording reframed to a tall
// one that follows whoever is speaking. Who speaks comes from the speaker
// turns (speakers.js); where their face is comes from the face track (each
// person's head, left to right, when several are in view). A seat says which
// person a speaker is in a group shot: "left" (the leftmost head), "right"
// or "centre". A single person in view is followed whoever speaks (the
// recording's own camera has cut to them).
//
// The crop cuts, never pans: on each change of speaker, on a jump of the face
// (the recording cut to another camera) and, inside a shot, when the face has
// drifted past DRIFT for HOLD seconds. Where no face is found for LOST
// seconds (a wide shot whose people are too small for the track), the crop
// frames the speaker's seat: the left, middle or right of the recording. Fast, punchy short form; a pan between
// two people on a tall crop sweeps across empty table.

import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const FOLLOW_SCHEMA = "launchclip.speaker-follow.v1";
export const SEATS = Object.freeze(["left", "right", "centre"]);
const JUMP = 0.2; // a face moving this far (of the width) between track frames is a camera cut
const DRIFT = 0.05; // re-centre when the face is this far off centre…
const HOLD = 0.4; // …for this long (s)
const CONFIRM = 0.3; // a jump must hold this long (s) before the crop cuts to it
const LOST = 0.5; // no face for this long (s) frames the speaker's seat instead
const SEAT_X = Object.freeze({ left: 0.25, centre: 0.5, right: 0.75 });

/** "S1=left,S2=right" → {S1: "left", S2: "right"}. */
export function parseSeats(value) {
  if (!value) return {};
  const seats = {};
  for (const pair of String(value).split(",")) {
    const [speaker, seat] = pair.split("=").map((part) => part.trim());
    if (!speaker || !SEATS.includes(seat)) throw new Error(`--seats takes speaker=seat pairs with seat one of ${SEATS.join(", ")}, e.g. S1=left,S2=right; got ${JSON.stringify(pair)}`);
    seats[speaker] = seat;
  }
  return seats;
}

/** The speaker at source time t: the word under t, else the last one before it, else the first. */
export function speakerAt(words, t) {
  let last = null;
  for (const word of words) {
    if (word.start > t) break;
    last = word;
    if (t <= word.end) break;
  }
  return (last ?? words[0])?.speaker ?? null;
}

/** The head a seated speaker has in a track frame, or null. */
export function headFor(frame, seat) {
  if (!frame || frame.people === "none") return null;
  const heads = Array.isArray(frame.heads) && frame.heads.length ? frame.heads : frame.head ? [frame.head] : [];
  if (!heads.length) return null;
  if (heads.length === 1 || !seat) return heads.length === 1 ? heads[0] : frame.head;
  if (seat === "left") return heads[0];
  if (seat === "right") return heads.at(-1);
  return heads.reduce((best, head) => (Math.abs(head.x - 0.5) < Math.abs(best.x - 0.5) ? head : best));
}

/**
 * The crop plan: [{start, end, x, speaker}] with x the crop's centre as a
 * fraction of the recording's width, clamped so a crop `aspect` wide (width
 * over height, 9/16 for a tall clip) stays inside it.
 * track: a subject track ({frames: [{t, people, head, heads?}], source:
 * {width, height, duration}}); words: transcript words with `speaker`.
 */
export function followPlan(track, words, { seats = {}, aspect = 9 / 16 } = {}) {
  const { width, height, duration } = track.source;
  const half = Math.min(0.5, (height * aspect) / width / 2);
  const clamp = (x) => Math.min(1 - half, Math.max(half, x));
  const segments = [];
  let current = null, speaker = null, pending = null, lostSince = null;
  const cut = (t, x, who) => {
    if (segments.length) segments.at(-1).end = t;
    segments.push({ start: t, end: duration, x: round(x), speaker: who });
    current = x; speaker = who; pending = null;
  };
  for (const frame of track.frames) {
    const who = speakerAt(words, frame.t);
    const head = headFor(frame, seats[who]);
    lostSince = head ? null : lostSince ?? frame.t;
    // No face for a while (a wide shot whose people are too small to find): the speaker's side of the frame.
    const lost = lostSince !== null && frame.t - lostSince >= LOST;
    const target = head ? clamp(head.x) : lost || current === null ? clamp(SEAT_X[seats[who]] ?? 0.5) : current;
    if (current === null || who !== speaker) { cut(frame.t, target, who); continue; }
    if (Math.abs(target - current) <= DRIFT) { pending = null; continue; }
    // A new place for the face must hold before the crop moves there (a jump
    // CONFIRM s, a drift HOLD s), so a frame or two of a misread track never
    // flashes a crop; the cut goes back to where it began.
    if (!pending || Math.abs(target - pending.x) > DRIFT) pending = { since: frame.t, x: target };
    if (frame.t - pending.since >= (Math.abs(pending.x - current) > JUMP ? CONFIRM : HOLD)) cut(pending.since, target, who);
  }
  if (segments.length) segments[0].start = 0;
  // Merge neighbours that ended up on the same crop.
  const merged = [];
  for (const segment of segments) {
    const previous = merged.at(-1);
    if (previous && previous.x === segment.x && previous.speaker === segment.speaker) previous.end = segment.end;
    else merged.push(segment);
  }
  return merged.map((segment) => ({ ...segment, start: round(segment.start), end: round(segment.end) }));
}

/** Render the crop plan: a tall video at `size` ({width, height}), the recording's audio kept. */
export async function renderFollow(src, plan, out, { source, size = { width: 1080, height: 1920 }, ffmpeg = "ffmpeg" } = {}) {
  const cropW = Math.round((source.height * size.width) / size.height / 2) * 2;
  const xOf = (x) => Math.round(Math.min(source.width - cropW, Math.max(0, x * source.width - cropW / 2)));
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-follow-"));
  try {
    await writeFile(path.join(dir, "crop.cmd"), plan.map((segment) => `${segment.start.toFixed(3)} crop x ${xOf(segment.x)};`).join("\n") + "\n");
    const filter = `[0:v]sendcmd=f=crop.cmd,crop=w=${cropW}:h=${source.height}:x=${xOf(plan[0]?.x ?? 0.5)}:y=0,scale=${size.width}:${size.height}:flags=lanczos,setsar=1[v]`;
    await run(ffmpeg, ["-v", "error", "-y", "-i", path.resolve(src), "-filter_complex", filter, "-map", "[v]", "-map", "0:a?", "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", path.resolve(out)], dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return out;
}

function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (chunk) => { err += chunk; });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${command} failed: ${err.trim()}`))));
  });
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}
