#!/usr/bin/env node
// The short-form pace numbers for rendered videos, side by side: near-still
// frame pairs, the longest still, hard changes a second and whole-frame camera
// moves, measured the way finish's motion gate reads them
// (src/render_motion_analysis.js), next to the short-motion profile's bands.
//
//   node scripts/pace-measure.mjs a.mp4 [b.mp4 ...] [--json]
import { analyzeRenderMotion } from "../src/render_motion_analysis.js";
import { resolveProfile } from "../src/profile_store.js";

const args = process.argv.slice(2);
const json = args.includes("--json");
const videos = args.filter((arg) => !arg.startsWith("--"));
if (!videos.length) {
  console.error("usage: node scripts/pace-measure.mjs <video.mp4> [...] [--json]");
  process.exit(2);
}
const bands = resolveProfile("short-motion").profile.measures;
const rows = [];
for (const video of videos) {
  const report = await analyzeRenderMotion(video);
  const motion = report.motion ?? {};
  rows.push({
    video,
    seconds: report.duration_seconds,
    still_share: motion.still_share,
    longest_still_seconds: motion.longest_still_seconds,
    big_changes_per_second: motion.big_changes_per_second,
    camera_moves_per_min: motion.camera_moves_per_minute
  });
}
if (json) console.log(JSON.stringify({ targets: { still_share: bands.still_share, longest_still_seconds: bands.longest_still_seconds, big_changes_per_second: bands.big_changes_per_second, camera_moves_per_min: bands.camera_moves_per_min }, videos: rows }, null, 2));
else {
  const pct = (value) => (value == null ? "—" : `${(value * 100).toFixed(1)}%`);
  const num = (value, digits = 2) => (value == null ? "—" : Number(value).toFixed(digits));
  console.log(`| Video | Length | Near-still (≤ ${pct(bands.still_share.p90)}) | Longest still (≤ ${bands.longest_still_seconds.p90} s) | Hard changes/s (≥ ${bands.big_changes_per_second.p10}) | Camera moves/min (≥ ${bands.camera_moves_per_min.p10}) |`);
  console.log("| --- | --- | --- | --- | --- | --- |");
  for (const row of rows) console.log(`| ${row.video} | ${num(row.seconds, 1)} s | ${pct(row.still_share)} | ${num(row.longest_still_seconds)} s | ${num(row.big_changes_per_second)} | ${num(row.camera_moves_per_min, 1)} |`);
}
