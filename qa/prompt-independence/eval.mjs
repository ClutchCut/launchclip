#!/usr/bin/env node
// Prompt independence (docs/FORMATS_CATALOGUE_RFC.md §6): a one-line prompt
// gets the same craft as an expert brief. Each topic in topics.json is planned
// twice, once from its naive prompt and once from its expert brief, through
// the planning step only: make's own intake and evidence
// (src/make/concept_story.js), then the concept tournament
// (src/concept_tournament.js). No story, no script, no render.
//
// Per plan it scores the judge's total for the winner and the picked hook's
// plan-time checks (kit/core/hook.mjs hookScore). A topic passes when the
// naive plan scores within topics.json's margin of the expert one, and both
// plans were asked for with the same instructions and schemas: the prompt sets
// the topic, never the craft.
//
//   npm run eval:prompt-independence                 frozen model answers (free, the test suite's)
//   npm run eval:prompt-independence -- --live       a real model: PAID calls, ask first
//     [--model openai:gpt-5.6] [--topics bakery,coffee] [--out qa/prompt-independence/out]
//
// Writes <out>/report.json and exits 1 when a topic fails.
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { hookScore } from "@launchclip/core/hook.mjs";
import { planConceptTournament } from "../../src/concept_tournament.js";
import { conceptEvidence, conceptIntake } from "../../src/make/concept_story.js";
import { parseModelRoute } from "../../src/model_provider.js";
import { PRODUCTION_PATHS } from "../../src/production_contracts.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TOPICS_FILE = path.join(HERE, "topics.json");
const FORMAT = Object.freeze({ width: 1080, height: 1920 });
const DURATION = 30;
const WPM = 160;

/** One plan from a prompt → {judge, hook, picked, requests: [{schemaName, instructions, schema}]}. client: a structured client, or omitted for the intake's model route. */
export async function planPrompt(prompt, { client = null, model = null } = {}) {
  const workspace = await mkdtemp(path.join(os.tmpdir(), "launchclip-prompt-independence-"));
  try {
    await mkdir(path.join(workspace, "production"), { recursive: true });
    const intake = { workspace, ...conceptIntake({ prompt, format: FORMAT, duration: DURATION, wpm: WPM, model: model ?? {} }) };
    await writeFile(path.join(workspace, PRODUCTION_PATHS.intake), JSON.stringify(intake));
    await writeFile(path.join(workspace, PRODUCTION_PATHS.evidence), JSON.stringify(conceptEvidence({ prompt })));
    const requests = [];
    const recorded = client && { ...client, runStructured: (request) => { requests.push({ schemaName: request.schemaName, instructions: request.instructions, schema: request.schema }); return client.runStructured(request); } };
    await planConceptTournament(workspace, { background: false }, recorded ? { client: recorded } : {});
    const tournament = JSON.parse(await readFile(path.join(workspace, PRODUCTION_PATHS.concepts), "utf8"));
    return { judge: tournament.evaluations[0]?.total_score ?? 0, hook: hookScore(tournament.selection?.hook), picked: tournament.selection?.hook ?? null, requests };
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

/** Every topic, naive vs expert → {ok, margin, topics: [{id, ok, naive, expert, same_process, problems}]}. */
export async function runPromptIndependence({ topics, margin, client = null, model = null }) {
  const results = [];
  for (const topic of topics) {
    const [naive, expert] = [await planPrompt(topic.naive, { client, model }), await planPrompt(topic.expert, { client, model })];
    // The same calls with the same instructions and schemas, whatever the prompt (recorded only for an injected client).
    const shape = (plan) => JSON.stringify(plan.requests);
    const sameProcess = shape(naive) === shape(expert);
    const problems = [];
    if (naive.judge < expert.judge - margin.judge) problems.push(`judge: naive ${naive.judge} vs expert ${expert.judge} (margin ${margin.judge})`);
    if (naive.hook < expert.hook - margin.hook) problems.push(`hook: naive ${naive.hook} vs expert ${expert.hook} (margin ${margin.hook})`);
    if (!naive.picked) problems.push("the naive plan has no three-part hook");
    if (!sameProcess) problems.push("the naive and expert plans were asked for differently");
    const strip = ({ requests, ...rest }) => rest;
    results.push({ id: topic.id, ok: problems.length === 0, naive: strip(naive), expert: strip(expert), same_process: sameProcess, problems });
  }
  return { ok: results.every((entry) => entry.ok), margin, topics: results };
}

async function main() {
  const { values } = parseArgs({ options: { live: { type: "boolean", default: false }, model: { type: "string" }, topics: { type: "string" }, out: { type: "string", default: path.join("qa", "prompt-independence", "out") } } });
  const file = JSON.parse(await readFile(TOPICS_FILE, "utf8"));
  const wanted = values.topics ? new Set(values.topics.split(",")) : null;
  const topics = file.topics.filter((topic) => !wanted || wanted.has(topic.id));
  let client = null;
  let model = null;
  if (values.live) {
    const route = parseModelRoute(values.model, { provider: "openai", model: "gpt-5.6", reasoning: "medium", supportsImages: false });
    model = { provider: route.provider, model: route.model, reasoning: route.reasoning };
    console.log(`model: PAID calls to ${route.provider} ${route.model} (two per plan, ${topics.length * 2} plans)`);
  } else {
    const { conceptAnswer } = await import("../../test/helpers/concept_fakes.js");
    client = { runStructured: async (request) => ({ value: conceptAnswer(request), response_id: null, model: "frozen", usage: {}, status: "completed" }) };
  }
  const report = await runPromptIndependence({ topics, margin: file.margin, client, model });
  await mkdir(values.out, { recursive: true });
  await writeFile(path.join(values.out, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  for (const topic of report.topics) console.log(`${topic.ok ? "pass" : "FAIL"}  ${topic.id}  judge ${topic.naive.judge}/${topic.expert.judge}  hook ${topic.naive.hook}/${topic.expert.hook}${topic.problems.length ? `  ${topic.problems.join("; ")}` : ""}`);
  console.log(`${report.ok ? "passed" : "failed"}: ${path.join(values.out, "report.json")}`);
  process.exitCode = report.ok ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
