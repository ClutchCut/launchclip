// A plan the planner kept with only a direction finding against it (a line of
// the map names a scene the storyboard does not have) must not then fail
// make's last check of the same plan. From a real run: both filmed videos of a
// shoot block stopped at "the storyboard failed its checks after make filled
// in audio" on findings the planner had already shipped as warnings.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { recordedRun } from "./helpers/make_recorded_run.js";

// The second line names a scene no storyboard of the run has.
const MAP = {
  schema: "launchclip.direction-map.v1",
  profile: "tight",
  sections: [{ id: "a", title: "Payouts", lines: [
    { words: [0, 4], intent: "hook", treatment: "insert", scenes: ["s1"] },
    { words: [5, 11], intent: "claim", treatment: "insert", scenes: ["the-card-that-was-never-made"] },
    { words: [12, 14], intent: "cta", treatment: "insert", scenes: ["s3"] }
  ] }]
};

test("make: a plan kept with only a direction finding passes the storyboard stage, and the finding is a warning", async () => {
  const fixture = await recordedRun({ screenshots: [], direction: MAP });
  try {
    const { report } = await fixture.run({ aspect: "9:16", critic: false, candidates: "off", maxRepairs: 1 });
    assert.equal(report.stages.storyboard.status, "done", `${report.stages.storyboard.reason ?? report.stages.storyboard.error ?? ""}\n${report.warnings.join("\n")}`);
    assert.notEqual(report.status, "failed");
    assert.ok(report.warnings.some((line) => /^direction: .*names scene "the-card-that-was-never-made", which is not in the storyboard/.test(line)), report.warnings.join("\n"));
    const story = JSON.parse(await readFile(path.join(fixture.project, "storyboard.json"), "utf8"));
    assert.ok(story.scenes.length > 0);
  } finally {
    await fixture.cleanup();
  }
});
