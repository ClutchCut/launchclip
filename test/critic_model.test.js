// A reviewer of its own (make --critic-model) that sees movement (src/make/motion_strips.js).
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runHeadlessCritic } from "../src/make/critic.js";
import { criticModelSpec } from "../src/make/models.js";
import { MAX_TRANSITION_STRIPS, motionMoments, motionStrips } from "../src/make/motion_strips.js";
import { makeOptionsFromFlags, validateMakeOptions } from "../src/make/options.js";
import { recordedRun } from "./helpers/make_recorded_run.js";

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const scene = (id, start, end, type = null) => ({ id, start, end, ...(type ? { in: { type, dur: 0.4 } } : {}) });

test("--critic-model, else LAUNCHCLIP_CRITIC_MODEL, else the run's model", () => {
  assert.equal(criticModelSpec("anthropic:x", { LAUNCHCLIP_CRITIC_MODEL: "openai:y" }), "anthropic:x");
  assert.equal(criticModelSpec(undefined, { LAUNCHCLIP_CRITIC_MODEL: " openai:y " }), "openai:y");
  assert.equal(criticModelSpec(undefined, {}), null);
  assert.equal(makeOptionsFromFlags({ "critic-model": "anthropic:x" }).criticModel, "anthropic:x");
  assert.throws(() => validateMakeOptions({ criticModel: "claude" }), /--critic-model must be provider:model/);
});

test("the review goes to the critic's model, and so does its cost; the plan stays with the run's", async (t) => {
  const fixture = await recordedRun({ screenshots: [] });
  t.after(() => fixture.cleanup());
  const seen = [];
  const reviewer = { provider: "anthropic", model: "a-strict-reviewer", vision: true, client: { provider: "anthropic", runStructured: async () => ({}) } };
  const critic = async (args) => { seen.push(args); return { status: "written", verdict: "ship", findings: 0, reviewed: 1, unreviewed: 0, warnings: [], model: args.model, usage: {}, cost_usd: 0.02, critique: { verdict: "ship", findings: [] } }; };
  // The run's own model cannot see: a critic's model that can is enough.
  fixture.model.vision = false;
  const { report } = await fixture.run({ candidates: "off" }, { adapters: { criticClient: reviewer, critic } });
  assert.equal(report.critic.verdict, "ship", JSON.stringify(report.critic));
  assert.deepEqual([seen[0].model, seen[0].provider], ["a-strict-reviewer", "anthropic"]);
  assert.deepEqual([report.critic_model.model, report.critic_model.source], ["a-strict-reviewer", "adapter"]);
  assert.equal(report.costs.items.find((item) => item.stage === "critic").provider, "anthropic");
  assert.notEqual(report.costs.items.find((item) => item.stage.startsWith("storyboard")).provider, "anthropic");
});

test("a strip for the opening and for the busiest transitions, never for a cut", () => {
  const story = { scenes: [scene("a", 0, 5), scene("b", 5, 12, "whip"), scene("c", 12, 14, "zoom"), scene("d", 14, 20), scene("e", 20, 21, "fade"), scene("f", 21, 24, "push"), { ...scene("sticker", 6, 7, "pop"), track: 2 }] };
  const moments = motionMoments(story);
  assert.deepEqual(moments.map((moment) => moment.id), ["opening", "into-c", "into-e", "into-f"]);
  assert.equal(moments.length, MAX_TRANSITION_STRIPS + 1);
  assert.deepEqual(moments[1], { id: "into-c", scenes: ["b", "c"], from: 11.8, seconds: 0.8, what: "b to c (zoom)" });
  assert.deepEqual(motionMoments({ scenes: [scene("a", 0, 1.2)] }).map((moment) => moment.seconds), [1.2]);
  assert.deepEqual(motionMoments({}), []);
});

test("strips are cut from the render, and one that cannot be is left out", { skip: hasFfmpeg ? false : "ffmpeg is not installed" }, async (t) => {
  const project = await mkdtemp(path.join(os.tmpdir(), "launchclip-strips-"));
  t.after(() => rm(project, { recursive: true, force: true }));
  const video = path.join(project, "draft.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=size=270x480:rate=30:duration=4", "-pix_fmt", "yuv420p", video]);
  const story = { scenes: [scene("a", 0, 2.5), scene("b", 2.5, 4, "whip")] };
  const strips = await motionStrips({ project, video, story });
  assert.deepEqual(strips.map((strip) => [strip.id, strip.from, strip.to, strip.step]), [["opening", 0, 2, 0.25], ["into-b", 2.3, 3.1, 0.1]]);
  for (const strip of strips) {
    const size = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", path.join(project, strip.file)]).toString().trim();
    assert.equal(size, "2160,480", "eight frames in a row");
    assert.ok((await stat(path.join(project, strip.file))).size > 1000);
  }
  assert.deepEqual(await motionStrips({ project, video: path.join(project, "missing.mp4"), story }), []);
});

test("the critic is told what each strip shows, and cannot cite one", async (t) => {
  const project = await mkdtemp(path.join(os.tmpdir(), "launchclip-strip-critic-"));
  t.after(() => rm(project, { recursive: true, force: true }));
  for (const dir of ["qa/temporal-evidence", "qa/critic-sheets", "qa/motion-strips"]) await mkdir(path.join(project, dir), { recursive: true });
  await writeFile(path.join(project, "qa/temporal-evidence/manifest.json"), JSON.stringify({ entries: [{ evidence_id: "e1", sample_id: "s", source: "browser", at_seconds: 0.5 }] }));
  await writeFile(path.join(project, "qa/critic-sheets/index.json"), JSON.stringify({ sheets: [{ sheet: "1.jpg", samples: ["s"] }] }));
  await writeFile(path.join(project, "qa/critic-sheets/1.jpg"), "jpg");
  await writeFile(path.join(project, "qa/motion-strips/01.jpg"), "jpg");
  let request;
  const client = { provider: "openai", runStructured: async (value) => { request = value; return { model: "m", usage: {}, value: { verdict: "repair", summary: "", template: { swappable: false, why: "" }, findings: [{ id: "f1", severity: "major", category: "motion", message: "The title jumps in.", evidence_ids: ["opening"] }], keep: [] } }; } };
  const strips = [{ id: "opening", file: "qa/motion-strips/01.jpg", from: 0, to: 2, step: 0.25, scenes: ["a"], what: "the opening" }, { id: "into-b", file: "qa/motion-strips/gone.jpg", from: 3, to: 4, step: 0.1, scenes: ["a", "b"], what: "a to b (whip)" }];
  await runHeadlessCritic({ project, client, strips });
  assert.equal(request.images.length, 2);
  assert.match(request.input, /Image 2: the opening, 0–2 s, one frame every 0\.25 s/);
  assert.doesNotMatch(request.input, /whip/);
  const { findings } = JSON.parse(await readFile(path.join(project, "qa/critic.json"), "utf8"));
  assert.deepEqual(findings.map((finding) => finding.evidence_ids), [["e1"]]);
});
