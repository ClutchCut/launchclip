import assert from "node:assert/strict";
import test from "node:test";
import { evaluateSum, workSums } from "../src/script_sums.js";

test("sums are arithmetic over named inputs, in the usual order, and nothing else", () => {
  assert.equal(evaluateSum("2 + 3 * 4 ^ 2"), 50);
  assert.equal(evaluateSum("-2 ^ 2"), -4);
  assert.equal(evaluateSum("2 ^ 3 ^ 2"), 512);
  assert.equal(evaluateSum("(monthly × 12) ÷ 2", { monthly: 100 }), 600);
  assert.equal(evaluateSum("round(max(1.2, 3.6))"), 4);
  assert.ok(Math.abs(evaluateSum("ln(2) / ln(1 + 0.2 / 12) / 12") - 3.495) < 0.001);
  for (const bad of ["", "1 +", "process.exit()", "a", "1 2", "(1", "round", "x".repeat(400), "constructor"]) assert.throws(() => evaluateSum(bad), Error, bad);
});

test("steps build on inputs and earlier steps, and a problem names its step", () => {
  const { steps, problems } = workSums({
    inputs: [{ name: "start", value: 100 }, { name: "rate", value: 0.07 }],
    steps: [{ name: "end", sum: "start * (1 + rate) ^ 60", said: "about $5,800" }, { name: "gain", sum: "end - start", said: "" }, { name: "odd", sum: "end / nothing", said: "" }]
  });
  assert.equal(Math.round(steps[0].value), 5795);
  assert.deepEqual([...steps[1].uses].sort(), ["rate", "start"]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /odd/);
});
