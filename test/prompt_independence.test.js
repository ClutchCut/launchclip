// The prompt-independence eval (qa/prompt-independence/eval.mjs) on frozen
// model answers: a one-line prompt is planned exactly like an expert brief,
// and a plan that is worse for the naive prompt fails it. No paid call.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { TOPICS_FILE, runPromptIndependence } from "../qa/prompt-independence/eval.mjs";
import { conceptAnswer, fakeJudgment } from "./helpers/concept_fakes.js";

const file = JSON.parse(await readFile(TOPICS_FILE, "utf8"));
const frozen = (answer = conceptAnswer) => ({ runStructured: async (request) => ({ value: answer(request), response_id: null, model: "frozen", usage: {}, status: "completed" }) });

test("every naive prompt gets the same planning calls, a three-part hook and the expert brief's scores", async () => {
  assert.ok(file.topics.length >= 5);
  for (const topic of file.topics) assert.ok(topic.naive.split(/\s+/).length <= 6 && topic.expert.length > topic.naive.length * 5, topic.id);
  const report = await runPromptIndependence({ topics: file.topics, margin: file.margin, client: frozen() });
  assert.equal(report.ok, true, JSON.stringify(report.topics.filter((topic) => !topic.ok)));
  for (const topic of report.topics) {
    assert.equal(topic.same_process, true);
    assert.equal(topic.naive.hook, 1);
    assert.ok(topic.naive.picked.text.words);
  }
});

test("a naive prompt that plans worse fails the eval", async () => {
  // A judge that scores the one-line prompt low: the regression the eval is for.
  const weaker = (request) => {
    if (request.schemaName !== "launchclip_cinematic_concept_judgment") return conceptAnswer(request);
    const judgment = fakeJudgment();
    if (JSON.parse(request.input).prompt.split(/\s+/).length > 6) return judgment;
    for (const evaluation of judgment.evaluations) for (const key of Object.keys(evaluation.scores)) evaluation.scores[key] = Math.max(0, evaluation.scores[key] - 3);
    return judgment;
  };
  const report = await runPromptIndependence({ topics: file.topics.slice(0, 1), margin: file.margin, client: frozen(weaker) });
  assert.equal(report.ok, false);
  assert.match(report.topics[0].problems.join(" "), /judge: naive 60 vs expert 90/);
});
