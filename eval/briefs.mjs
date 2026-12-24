#!/usr/bin/env node
// The fixed test set (npm run eval:briefs): the briefs in eval/briefs.json,
// each made several times per model, then scored from what every run left in
// its MAKE.json. One good video proves little: this asks how often a change,
// or a model, gives a good one.
//
//   npm run eval:briefs                                what a run would make (free, makes nothing)
//   npm run eval:briefs -- --run --max-cost 20         make them: PAID model and voice calls, ask first
//     [--model openai:gpt-5.6 --model anthropic:claude-opus-5]  one set each (default: make's own)
//     [--runs 3] [--only numbers,story] [--plan-only] [--out runs/briefs]
//     [-- --style bold-creator --quality final]         the rest goes to launchclip make
//   npm run eval:briefs -- --score [--out runs/briefs]  score what is there (free)
//     [--baseline runs/before/report.json]              and compare it with an earlier report
//
// Each run lands in <out>/<model>/<brief>/<n>; one that finished is
// kept, so an interrupted set carries on. --max-cost stops before the next run
// once the runs' own estimates reach it (USD; a run in flight finishes).
// Scores by eye go in <out>/scores.json: {"<model>/<brief>/<n>": 1-5}.
// Writes <out>/report.json. It reports; it does not pick a model.
import { spawn } from "node:child_process";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, "..", "bin", "launchclip.js");
export const BRIEFS_FILE = path.join(HERE, "briefs.json");
export const BRIEFS_REPORT = "launchclip.brief-eval.v1";
export const DEFAULT_RUNS = 3;
const DEFAULT_OUT = path.join("runs", "briefs");
// What make chose when no --model is given.
const OWN_MODEL = "default";

const finite = (value) => typeof value === "number" && Number.isFinite(value);
const round = (value, digits = 2) => (finite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : null);
const mean = (values) => { const list = values.filter(finite); return list.length ? round(list.reduce((sum, value) => sum + value, 0) / list.length) : null; };
const median = (values) => {
  const list = values.filter(finite).sort((a, b) => a - b);
  if (!list.length) return null;
  const middle = Math.floor(list.length / 2);
  return round(list.length % 2 ? list[middle] : (list[middle - 1] + list[middle]) / 2);
};
const share = (list, test) => (list.length ? round(list.filter(test).length / list.length) : null);

/** A model spec as a folder name. */
export const modelSlug = (spec) => (spec ?? OWN_MODEL).replace(/[^a-zA-Z0-9.]+/g, "-");

/** The runs of a set → [{key, model, brief, run, dir, args}]. */
export function briefRuns(briefs, { models = [null], runs = DEFAULT_RUNS, out = DEFAULT_OUT, planOnly = false, extra = [] } = {}) {
  // One run of every brief, then the next: a set that is stopped early has covered them all.
  return Array.from({ length: runs }, (_, index) => index + 1).flatMap((run) => briefs.flatMap((brief) => models.map((model) => {
    const key = `${modelSlug(model)}/${brief.id}/${run}`;
    const dir = path.join(out, key);
    return { key, model: model ?? OWN_MODEL, brief: brief.id, run, dir, args: ["make", brief.prompt, "--out", dir, "--duration", String(brief.duration), "--aspect", brief.aspect, ...(model ? ["--model", model] : []), ...(planOnly ? ["--stop-after", "storyboard"] : []), ...extra] };
  })));
}

/** One run's MAKE.json (null: it left none) and its storyboard → what the set counts. */
export function scoreRun(entry, report, story = null, human = null) {
  const base = { key: entry.key, model: entry.model, brief: entry.brief, run: entry.run };
  if (!report) return { ...base, status: "missing", usable: false, problems: ["no MAKE.json: the run did not start or was stopped"] };
  const planned = report.status === "awaiting-approval";
  const gates = report.gates ?? report.plan?.checks?.gates ?? {};
  // A plan-only report names its failed checks; a full one has them in its gates. The critic is counted on its own.
  const failed = planned ? report.plan?.checks?.failed ?? [] : Object.entries(gates).filter(([name, gate]) => name !== "critic" && gate?.status === "failed").map(([name]) => name);
  const fallbacks = report.repairs?.fallbacks ?? [];
  const verdict = report.critic?.verdict ?? null;
  const finished = planned || ["ready", "ready-for-review", "needs-repair"].includes(report.status);
  const scenes = (story?.scenes ?? []).filter((scene) => (scene.track ?? 0) === 0);
  const duration = Number(story?.format?.duration);
  const problems = [
    ...(finished ? [] : [`${report.status}: ${Object.values(report.stages ?? {}).find((stage) => stage?.error)?.error ?? "no reason given"}`.split("\n")[0]]),
    ...failed.map((name) => `check failed: ${name}`),
    ...fallbacks.map((line) => `fallback: ${line}`),
    ...(verdict && verdict !== "ship" ? [`critic: ${verdict}`] : [])
  ];
  return {
    ...base,
    ...(report.model?.model ? { made_with: `${report.model.provider}:${report.model.model}` } : {}),
    status: report.status,
    // Good to show as it came out: every check passed, no scene was replaced with a plain card or dropped, and the critic, if it ran, would ship it.
    usable: finished && problems.length === 0,
    first_attempt: report.repairs?.valid_first_attempt ?? null,
    repairs: report.repairs?.used ?? null,
    plan_repairs: report.plan_repairs?.length ?? 0,
    fallbacks: fallbacks.length,
    failed_checks: failed,
    critic: verdict,
    look: report.style?.name ?? null,
    changes_per_minute: scenes.length && duration > 0 ? round((scenes.length / duration) * 60, 1) : null,
    cost_usd: finite(report.costs?.estimated_usd) ? report.costs.estimated_usd : null,
    seconds: finite(report.timings?.total) ? report.timings.total : null,
    human: finite(human) ? human : null,
    problems
  };
}

/** Scored runs → one row a model. */
export function summarize(runs) {
  const models = [...new Set(runs.map((run) => run.model))];
  return models.map((model) => {
    const own = runs.filter((run) => run.model === model);
    const briefs = [...new Set(own.map((run) => run.brief))];
    const counts = {};
    for (const run of own) for (const name of run.failed_checks ?? []) counts[name] = (counts[name] ?? 0) + 1;
    const reviewed = own.filter((run) => run.critic);
    return {
      model,
      runs: own.length,
      usable: share(own, (run) => run.usable),
      // The question behind the set: which briefs come out right every time.
      every_time: share(briefs, (brief) => own.filter((run) => run.brief === brief).every((run) => run.usable)),
      first_attempt: share(own.filter((run) => typeof run.first_attempt === "boolean"), (run) => run.first_attempt),
      with_fallbacks: share(own, (run) => run.fallbacks > 0),
      failed_checks: Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))),
      critic_ship: share(reviewed, (run) => run.critic === "ship"),
      looks: new Set(own.map((run) => run.look).filter(Boolean)).size,
      changes_per_minute: median(own.map((run) => run.changes_per_minute)),
      cost_usd: median(own.map((run) => run.cost_usd)),
      seconds: median(own.map((run) => run.seconds)),
      human: mean(own.map((run) => run.human)),
      weakest: briefs.map((brief) => ({ brief, usable: share(own.filter((run) => run.brief === brief), (run) => run.usable) })).filter((entry) => entry.usable < 1).sort((a, b) => a.usable - b.usable || a.brief.localeCompare(b.brief)).slice(0, 3)
    };
  });
}

const COMPARED = Object.freeze({ usable: 1, every_time: 1, first_attempt: 1, with_fallbacks: -1, critic_ship: 1, human: 1, looks: 1, cost_usd: -1, seconds: -1 });

/** Two reports' models → what moved, and whether that is better; a model only one of them has is left out. */
export function compareReports(before, after) {
  return after.models.flatMap((row) => {
    const old = before.models.find((entry) => entry.model === row.model);
    if (!old) return [];
    const moved = Object.entries(COMPARED).filter(([name]) => finite(old[name]) && finite(row[name]) && old[name] !== row[name])
      .map(([name, sign]) => ({ measure: name, before: old[name], after: row[name], better: Math.sign(row[name] - old[name]) === sign }));
    return [{ model: row.model, runs: [old.runs, row.runs], moved }];
  });
}

const percent = (value) => (value === null ? "-" : `${Math.round(value * 100)}%`);

/** The table --score prints. */
export function formatReport(report) {
  const head = ["model", "runs", "usable", "every time", "first try", "replaced", "critic ships", "looks", "changes/min", "cost $", "seconds", "by eye"];
  const rows = report.models.map((row) => [row.model, row.runs, percent(row.usable), percent(row.every_time), percent(row.first_attempt), percent(row.with_fallbacks), percent(row.critic_ship), row.looks, row.changes_per_minute ?? "-", row.cost_usd ?? "-", row.seconds ?? "-", row.human ?? "-"].map(String));
  const widths = head.map((cell, index) => Math.max(cell.length, ...rows.map((row) => row[index].length)));
  const line = (cells) => cells.map((cell, index) => cell.padEnd(widths[index])).join("  ").trimEnd();
  return [
    line(head), ...rows.map(line),
    ...report.models.flatMap((row) => [
      ...(Object.keys(row.failed_checks).length ? [`${row.model}: failed checks: ${Object.entries(row.failed_checks).map(([name, count]) => `${name} ${count}`).join(", ")}`] : []),
      ...(row.weakest.length ? [`${row.model}: weakest briefs: ${row.weakest.map((entry) => `${entry.brief} ${percent(entry.usable)}`).join(", ")}`] : [])
    ]),
    ...(report.compared ?? []).flatMap((entry) => entry.moved.map((move) => `${entry.model}: ${move.measure} ${move.before} -> ${move.after} (${move.better ? "better" : "worse"})`))
  ].join("\n");
}

const readJson = async (file) => { try { return JSON.parse(await readFile(file, "utf8")); } catch (error) { if (error.code === "ENOENT") return null; throw new Error(`${file}: ${error.message}`); } };
const folders = async (dir) => { try { return (await readdir(dir, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort(); } catch (error) { if (error.code === "ENOENT") return []; throw error; } };

/** Every run under `out` → its report. */
export async function scoreFolder(out, { baseline = null } = {}) {
  const human = (await readJson(path.join(out, "scores.json"))) ?? {};
  const runs = [];
  for (const model of await folders(out)) for (const brief of await folders(path.join(out, model))) for (const run of await folders(path.join(out, model, brief))) {
    const dir = path.join(out, model, brief, run);
    const key = `${model}/${brief}/${run}`;
    runs.push(scoreRun({ key, model, brief, run: Number(run) }, await readJson(path.join(dir, "MAKE.json")), await readJson(path.join(dir, "storyboard.json")), human[key]));
  }
  if (!runs.length) throw new Error(`No runs in ${out}: make them with npm run eval:briefs -- --run`);
  const report = { schema_version: BRIEFS_REPORT, models: summarize(runs), runs };
  return baseline ? { ...report, compared: compareReports(baseline, report) } : report;
}

const launch = (args) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [CLI, ...args], { stdio: "inherit" });
  child.on("error", reject);
  child.on("close", resolve);
});

/** Make the runs that are not there yet, one at a time, until `maxCost` → {made, kept, cost, stopped}. */
export async function makeRuns(runs, { maxCost, make = launch, say = console.log } = {}) {
  let cost = 0, dearest = 0, made = 0, kept = 0;
  for (const run of runs) {
    const there = await readJson(path.join(run.dir, "MAKE.json"));
    if (there && there.status !== "running") { kept += 1; continue; }
    if (cost >= maxCost) { say(`stopped at $${round(cost)} of $${maxCost}: run the same command again to carry on`); return { made, kept, cost: round(cost), stopped: true }; }
    say(`${run.key}`);
    await mkdir(run.dir, { recursive: true });
    // A failed run is a result: it is scored, not retried.
    await make(run.args);
    made += 1;
    // A run that left no estimate counts as the dearest so far.
    const spent = (await readJson(path.join(run.dir, "MAKE.json")))?.costs?.estimated_usd;
    if (finite(spent)) dearest = Math.max(dearest, spent);
    cost += finite(spent) ? spent : dearest;
  }
  return { made, kept, cost: round(cost), stopped: false };
}

async function main() {
  const split = process.argv.indexOf("--", 2);
  const { values } = parseArgs({
    args: process.argv.slice(2, split < 0 ? undefined : split),
    options: { run: { type: "boolean", default: false }, score: { type: "boolean", default: false }, model: { type: "string", multiple: true }, runs: { type: "string", default: String(DEFAULT_RUNS) }, only: { type: "string" }, "plan-only": { type: "boolean", default: false }, "max-cost": { type: "string" }, out: { type: "string", default: DEFAULT_OUT }, baseline: { type: "string" } }
  });
  if (values.run) {
    if (!(Number(values["max-cost"]) > 0)) throw new Error("--run spends money: say how much with --max-cost <USD>");
  }
  if (values.run || !values.score) {
    const all = JSON.parse(await readFile(BRIEFS_FILE, "utf8")).briefs;
    const only = values.only ? values.only.split(",") : null;
    const unknown = (only ?? []).filter((id) => !all.some((brief) => brief.id === id));
    if (unknown.length) throw new Error(`No brief ${unknown.join(", ")}: choose from ${all.map((brief) => brief.id).join(", ")}`);
    const count = Number(values.runs);
    if (!Number.isInteger(count) || count < 1 || count > 20) throw new Error("--runs must be a whole number from 1 to 20");
    const runs = briefRuns(all.filter((brief) => !only || only.includes(brief.id)), { models: values.model ?? [null], runs: count, out: values.out, planOnly: values["plan-only"], extra: split < 0 ? [] : process.argv.slice(split + 1) });
    if (!values.run) {
      for (const run of runs) console.log(`launchclip ${run.args.map((arg) => (/^[\w./:-]+$/.test(arg) ? arg : JSON.stringify(arg))).join(" ")}`);
      console.log(`${runs.length} runs. Nothing was made: add --run --max-cost <USD> to make them (PAID calls).`);
      return;
    }
    const done = await makeRuns(runs, { maxCost: Number(values["max-cost"]) });
    console.log(`made ${done.made}, kept ${done.kept}, about $${done.cost} by make's own estimates`);
  }
  const baseline = values.baseline ? await readJson(values.baseline) : null;
  if (values.baseline && !baseline) throw new Error(`No report at ${values.baseline}`);
  const report = await scoreFolder(values.out, { baseline });
  await writeFile(path.join(values.out, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(formatReport(report));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main().catch((error) => { console.error(error.message); process.exitCode = 1; });
