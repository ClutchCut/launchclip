// launchclip subject setup | probe <media> | track <media> | matte <media> --range <in>-<out>
//   | speakers <media> --words <words.json> | follow <media> --turns <turns.json>

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseWords } from "../talking_head.js";
import { FOLLOW_SCHEMA, followPlan, parseSeats, renderFollow } from "./follow.js";
import { runSpeakerTurns } from "./speakers.js";
import { DEFAULT_PROBE_MODEL, DEFAULT_SUBJECT_MODEL, ensurePipeline, subjectModel, subjectPipeline } from "./models.js";
import { fileProjectMatte, fileProjectTrack } from "./project.js";
import { parseRange, runSubjectMatte, runSubjectProbe, runSubjectTrack } from "./stage.js";

export const SUBJECT_ACTIONS = Object.freeze(["setup", "probe", "track", "matte", "speakers", "follow"]);

export function parseSubjectInvocation(action, rest) {
  if (!action) throw new Error(`Missing subject action; use ${SUBJECT_ACTIONS.join(", ")}`);
  if (!SUBJECT_ACTIONS.includes(action)) throw new Error(`Unknown subject action: ${action}`);
  if (action === "setup") return { action, media: null, flagArgs: rest };
  const media = rest[0] && !rest[0].startsWith("--") ? rest[0] : null;
  if (!media) throw new Error(`subject ${action} needs a video, e.g. launchclip subject ${action} assets/recording.mp4${action === "matte" ? " --range 4-10" : ""}`);
  return { action, media, flagArgs: rest.slice(1) };
}

/** → a JSON-ready report; `log` gets progress lines (stderr). */
export async function runSubjectCommand(action, media, flags = {}, { log = () => {}, fetchImpl } = {}) {
  const model = String(flags.model ?? (action === "matte" || action === "setup" ? DEFAULT_SUBJECT_MODEL : DEFAULT_PROBE_MODEL));
  const pipeline = subjectPipeline(model);
  const common = {
    model,
    // With --project, the cache lives in the project (its .launchclip/subject).
    cacheDir: flags.cache ? path.resolve(String(flags.cache)) : flags.project ? path.resolve(String(flags.project), ".launchclip", "subject") : undefined,
    force: Boolean(flags.force),
    download: !flags["no-download"],
    smooth: flags.smooth === undefined ? 0 : boundedNumber(flags.smooth, 0, 0.9, "--smooth"),
    log,
    ...(fetchImpl ? { fetchImpl } : {})
  };
  if (action === "setup") {
    // The default pipeline covers the probe model too.
    const files = await ensurePipeline(model, common);
    return { stage: "subject", action, model, models: pipeline.models.map((id) => ({ id, path: files[id], licence: subjectModel(id).licence })), installed: true };
  }
  const src = path.resolve(media);
  if (action === "probe") {
    const { probe, path: file, cached } = await runSubjectProbe(src, common);
    const { samples, ...summary } = probe;
    return { stage: "subject", action, media: src, path: file, cached, samples: samples.length, ...summary };
  }
  if (action === "track") {
    let seen = 0;
    const { track, path: file, cached } = await runSubjectTrack(src, { ...common, onFrame: (count) => { if (count - seen >= 100) { seen = count; log(`tracked ${count} frames`); } } });
    const filed = flags.project ? await fileProjectTrack(String(flags.project), src, track) : null;
    const { frames, ...summary } = track;
    return { stage: "subject", action, media: src, path: file, cached, frames: frames.length, ...(filed ? { filed } : {}), ...summary };
  }
  if (action === "speakers") {
    if (!flags.words) throw new Error("subject speakers needs --words <words.json> (the recording's word-timed transcript: whisper JSON or [{word, start, end}])");
    const words = parseWords(await readFile(path.resolve(String(flags.words)), "utf8"));
    const speakers = flags.speakers === undefined ? 2 : boundedNumber(flags.speakers, 1, 8, "--speakers");
    const turns = await runSpeakerTurns(src, words, { speakers: Math.round(speakers) });
    const out = path.resolve(String(flags.out ?? `${src.replace(/\.[^.]+$/, "")}.turns.json`));
    await writeFile(out, `${JSON.stringify(turns, null, 2)}\n`);
    return { stage: "subject", action, media: src, path: out, speakers: turns.speakers, turns: turns.turns.length, words: turns.words.length };
  }
  if (action === "follow") {
    if (!flags.turns) throw new Error("subject follow needs --turns <turns.json> (from launchclip subject speakers)");
    const turns = JSON.parse(await readFile(path.resolve(String(flags.turns)), "utf8"));
    const { track } = await runSubjectTrack(src, common);
    const [width, height] = String(flags.size ?? "1080x1920").split("x").map(Number);
    if (!(width > 0 && height > 0)) throw new Error("--size must be <width>x<height>, e.g. 1080x1920");
    const plan = followPlan(track, turns.words ?? [], { seats: parseSeats(flags.seats), aspect: width / height });
    const out = path.resolve(String(flags.out ?? `${src.replace(/\.[^.]+$/, "")}.follow.mp4`));
    await renderFollow(src, plan, out, { source: track.source, size: { width, height } });
    const planPath = out.replace(/\.[^.]+$/, ".json");
    await writeFile(planPath, `${JSON.stringify({ schema: FOLLOW_SCHEMA, media: src, size: { width, height }, seats: parseSeats(flags.seats), segments: plan }, null, 2)}\n`);
    return { stage: "subject", action, media: src, path: out, plan: planPath, cuts: plan.length };
  }
  const range = parseRange(flags.range);
  let last = 0;
  const { info, dir, matte, plate, contours, subject, cached, seconds } = await runSubjectMatte(src, range, {
    ...common,
    onFrame: (count) => {
      if (count - last >= 30) {
        last = count;
        log(`matted ${count} frames`);
      }
    }
  });
  const filed = flags.project ? await fileProjectMatte(String(flags.project), src, { info, matte, plate, contours }) : null;
  const { frames, ...summary } = info;
  return { stage: "subject", action, media: src, dir, matte, subject, cached, seconds, frames: frames.length, ...(filed ? { filed } : {}), ...summary };
}

export function formatSubjectReport(report) {
  if (report.action === "speakers") return `Speaker turns for ${report.media}\n  ${report.speakers.join(", ")}: ${report.turns} turns over ${report.words} words\n  ${report.path}\n`;
  if (report.action === "follow") return `Speaker-follow crop for ${report.media}\n  ${report.cuts} crops → ${report.path}\n  plan: ${report.plan}\n`;
  if (report.action === "setup") return `${report.model} is installed:\n${report.models.map((model) => `  ${model.id} (${model.licence}) ${model.path}`).join("\n")}\n`;
  const lines = [];
  const where = report.action === "matte" ? report.subject : report.path;
  lines.push(`${{ probe: "Probe", track: "Track", matte: "Matte" }[report.action]} ${report.cached ? "(cached) " : ""}for ${report.media}`);
  lines.push(`  people: ${report.people}   framing: ${report.framing ?? "—"}   coverage: ${pct(report.coverage)}   stability: ${report.stability}`);
  if (report.head) lines.push(`  head: x ${report.head.x}, y ${report.head.y}, ${report.head.w}×${report.head.h}   headroom: ${pct(report.headroom)}`);
  lines.push(report.usable ? "  usable: yes" : `  usable: no — ${report.reasons.join("; ")}`);
  if (report.action === "matte") lines.push(`  ${report.frames} frames${report.cached ? "" : ` in ${report.seconds} s`} → ${report.matte}`);
  if (report.action === "track") lines.push(`  ${report.frames} frames at ${report.fps} fps`);
  if (report.filed) lines.push(`  filed for ${report.filed.base} as ${report.filed.src} (${report.action === "track" ? "placement and layout-check read it outside the mattes" : 'base.subject "auto" picks it up'})`);
  lines.push(`  ${where}`);
  return `${lines.join("\n")}\n`;
}

function boundedNumber(value, min, max, name) {
  const number = Number(value);
  if (!(number >= min && number <= max)) throw new Error(`${name} must be between ${min} and ${max}`);
  return number;
}

const pct = (value) => (value === null || value === undefined ? "—" : `${Math.round(value * 100)}%`);
