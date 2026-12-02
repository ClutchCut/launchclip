// launchclip measure <project>: the render's pace, without the render.
// A silent Remotion render at a third of the size (no voice, music, effects
// or grade), then the motion analysis and the render pace gate `finish` runs,
// against the editing style's render bands (meta.edit.render) or the
// profile's. It renders what finish renders (fitted scene timings, captions,
// motion blur, the draft encode). A third, not less: the analysis grids are
// up to 180 px on the short side, and a render barely larger than its grid
// (a fifth is 216 px) aliases into extra camera moves the full render, read
// from 2× or more, does not show. Use it to iterate; `finish` makes the video once.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { chunkWords } from "@launchclip/core/captions.mjs";
import { cinematicMotionExpectations } from "./cinematic_check.js";
import { gateProfile, readProjectDirection, renderPaceGate } from "./quality_gates.js";
import { writeMotionReport } from "./render_motion_analysis.js";
import { motionBlurOptions } from "./motion_blur.js";
import { getRenderer } from "./renderers/index.js";
import { readProjectStory } from "./story_loader.js";
import { fitSceneTimings } from "./timing_fit.js";
import { withSlot } from "./queue.js";

export const MEASURE_SCALE = 1 / 3;
const OUT_DIR = path.join("qa", "measure");

export async function measureProject(projectDir, { renderer = "remotion", adapters = {} } = {}) {
  const project = path.resolve(projectDir);
  const read = await readProjectStory(project);
  if (!read) throw new Error(`${project} has no storyboard.json`);
  // finish moves an event time the narration's scene window no longer allows
  // into it (fitSceneTimings); unfitted, the scene renders as a placeholder card.
  const resolved = fitSceneTimings(read.resolved, read.resolved).storyboard;
  const { width, height, duration } = read.format;
  const video = path.join(project, OUT_DIR, "measure.mp4");
  const started = performance.now();
  // The captions finish draws: its captions stage chunks the narration words
  // into a file the overlay reads; without one the overlay draws nothing.
  const captions = (resolved.overlays ?? []).find((overlay) => overlay?.type === "captions" && overlay.style !== "none" && overlay.preset !== "none");
  if (captions && !captions.src && read.words.length) {
    const file = path.join(OUT_DIR, "captions.json");
    await mkdir(path.join(project, OUT_DIR), { recursive: true });
    await writeFile(path.join(project, file), JSON.stringify({ schema_version: "launchclip.word-captions.v1", chunks: chunkWords(read.words) }));
    captions.src = file.split(path.sep).join("/");
  }
  // The story's motion blur, as finish renders it: blur smears whips and
  // kicks across frames, so without it the small render reads far more hard
  // changes and whole-frame shifts than the video finish gates.
  // shortcut: no caption-band guard (its rect is in full-size pixels), so a few caption word changes blend a little softer; scale the guard if captions skew the numbers.
  const motionBlur = motionBlurOptions(resolved, resolved?.format?.fps ?? 30);
  const render = adapters.render ?? ((out, opts) => withSlot("render", { project, label: `measure ${path.basename(project)}` }, () => getRenderer(renderer).render(project, out, { quality: "measure", story: resolved, ...opts })));
  await render(video, motionBlur ? { motionBlur } : {});
  const rendered = performance.now();
  const { profile } = gateProfile(resolved, { direction: (await readProjectDirection(project)).map, project });
  const expected = cinematicMotionExpectations({ duration, width: Math.round(width * MEASURE_SCALE), height: Math.round(height * MEASURE_SCALE), profile, render: resolved.meta?.edit?.render ?? null }).expected;
  const motion = await (adapters.motion ?? writeMotionReport)(video, path.join(project, OUT_DIR, "motion.json"), { expected });
  const pace = renderPaceGate({ resolved, motion, profile });
  const failed = !motion?.quality?.ok || pace.status === "failed";
  return {
    status: failed ? "failed" : "passed",
    ...(resolved.meta?.edit ? { editing_style: resolved.meta.edit.id } : {}),
    seconds: { render: Math.round((rendered - started) / 100) / 10, total: Math.round((performance.now() - started) / 100) / 10 },
    video: path.relative(project, video),
    stillness: motion?.motion ? { still_share: motion.motion.still_share, longest_still_seconds: motion.motion.longest_still_seconds, camera_moves: motion.motion.camera_moves, big_changes_per_second: motion.motion.big_changes_per_second ?? null } : null,
    motion: { status: motion?.quality?.ok ? "passed" : "failed", findings: (motion?.quality?.findings ?? []).slice(0, 12) },
    pace: { status: pace.status, findings: (pace.findings ?? []).slice(0, 12) }
  };
}

export function formatMeasureReport(report) {
  const s = report.stillness ?? {};
  const lines = [
    `measure: ${report.status}${report.editing_style ? ` (${report.editing_style})` : ""} in ${report.seconds.total} s (render ${report.seconds.render} s, silent, ${Math.round(MEASURE_SCALE * 100)}% size)`,
    `  still frames ${s.still_share ?? "?"}, longest still ${s.longest_still_seconds ?? "?"} s, camera moves ${s.camera_moves ?? "?"}${s.big_changes_per_second != null ? `, big changes ${s.big_changes_per_second}/s` : ""}`
  ];
  for (const [name, gate] of [["motion", report.motion], ["pace", report.pace]]) {
    lines.push(`  ${name}: ${gate.status}`);
    for (const finding of gate.findings) lines.push(`    ${typeof finding === "string" ? finding : `${finding.severity ?? ""} ${finding.rule ?? finding.measure ?? ""}${Number.isFinite(finding.at) ? ` at ${finding.at}s` : ""}: ${finding.detail ?? finding.message ?? JSON.stringify(finding)}`}`);
  }
  return `${lines.join("\n")}\n`;
}
