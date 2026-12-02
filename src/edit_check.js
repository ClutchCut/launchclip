// launchclip edit-check <project>: does the plan keep to its editing style?
// The pace gate (at the editing style's own pace) and the edit gate, from the
// storyboard alone, before anything renders. The plugin's Stop hook runs it
// (hooks/edit-check.mjs), so an agent cannot finish on a plan that fails.
import { readProjectStory } from "./story_loader.js";
import { editGate, paceGate } from "./quality_gates.js";

export async function checkEditProject(project) {
  const read = await readProjectStory(project);
  if (!read) return { status: "skipped", reason: "no storyboard.json" };
  if (!read.resolved?.meta?.edit) return { status: "skipped", reason: "the storyboard names no editing_style", hint: "Set storyboard.json editing_style (launchclip layouts), so its pace, motion and sound apply." };
  const pace = paceGate({ resolved: read.resolved });
  const edit = editGate({ resolved: read.resolved });
  const failed = [pace, edit].some((gate) => gate.status === "failed");
  return { status: failed ? "failed" : "passed", editing_style: read.resolved.meta.edit.id, energy: read.resolved.meta.edit.energy, pace, edit };
}

export function formatEditReport(report) {
  if (report.status === "skipped") return `edit-check: skipped (${report.reason}).${report.hint ? ` ${report.hint}` : ""}\n`;
  const lines = [`edit-check: ${report.status} (${report.editing_style}, ${report.energy} energy)`];
  for (const [name, gate] of [["pace", report.pace], ["edit", report.edit]]) {
    if (gate.status === "skipped") continue;
    lines.push(`  ${name}: ${gate.status}`);
    for (const finding of gate.findings ?? []) lines.push(`    ${finding.severity} ${finding.rule}${Number.isFinite(finding.at) ? ` at ${finding.at}s` : ""}: ${finding.detail ?? ""}`);
  }
  return `${lines.join("\n")}\n`;
}
