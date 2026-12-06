// A reference's beats reach research: facts are looked for per beat, and a
// beat with no verified fact is reported with a substitute, on both paths.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { beatClaims } from "../src/research/claims.js";
import { researchNotes, runResearch } from "../src/research/index.js";
import { researchBrief } from "../src/research/make.js";
import { validateLedger } from "../src/research/schema.js";

const NOW = "2026-11-10T00:00:00.000Z";
const BEATS = [{ role: "hook", does: "Claims the sensation is important" }, { role: "widen", does: "Shows other animals share it" }, { role: "turn", does: "Shows the alarm failing for some people" }];
const URL = "https://pmc.ncbi.nlm.nih.gov/articles/PMC0000001/";
const PAGE = `<!doctype html><html><head><title>Why we itch</title></head><body><article><h1>Why we itch</h1><p>Mice, dogs and monkeys all scratch when their skin itches.</p></article></body></html>`;
const fetch = async (url) => url === URL ? new Response(PAGE, { status: 200, headers: { "content-type": "text/html" } }) : new Response("", { status: 404 });
const OFF = { news: "none", media: "none", people: "none", logos: "none", social: "none" };

test("beat pass: the model is told each beat and the hook kind, never asked for the reference's words, and its facts carry their beat", async () => {
  const requests = [];
  const client = { async runStructured(request) {
    requests.push(request);
    return { value: { beats: [
      { role: "widen", substitute: "", facts: [{ text: "Mice, dogs and monkeys all scratch when their skin itches.", source_url: URL, passage: "Mice, dogs and monkeys all scratch when their skin itches.", search: "animals itch scratch" }] },
      { role: "turn", substitute: "Say plainly that for some people the itch does not stop.", facts: [{ text: "No link.", source_url: "not a url", passage: "", search: "" }] },
      { role: "invented", substitute: "x", facts: [] }
    ] }, usage: { input_tokens: 10, output_tokens: 10 } };
  } };
  const result = await beatClaims({ client, text: "Why do we itch?", beats: BEATS, hook: "bold-claim" });
  assert.match(requests[0].input, /- hook: Claims the sensation is important\n- widen: Shows other animals share it\n- turn: Shows the alarm failing/);
  assert.match(requests[0].instructions, /hook kind is bold-claim/);
  assert.match(requests[0].instructions, /Never use the other video's claims or words/);
  assert.deepEqual(result.claims.map((claim) => [claim.beat, claim.source_url]), [["widen", URL]]);
  assert.deepEqual(result.beats.map((beat) => beat.role), ["widen", "turn"]);
});

test("skill path: claims.json beats → each beat verified with its facts, or none verified with a substitute, in the ledger, RESEARCH.md and the script notes", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "launchclip-beats-"));
  try {
    await writeFile(path.join(dir, "claims.json"), JSON.stringify({
      hook: "bold-claim",
      beats: [...BEATS.slice(0, 2), { ...BEATS[2], substitute: "Say plainly that for some people the itch does not stop." }],
      claims: [
        { text: "Mice, dogs and monkeys all scratch when their skin itches.", source_url: URL, passage: "Mice, dogs and monkeys all scratch when their skin itches.", beat: "widen" },
        { text: "One in five people has a chronic itch.", source_url: URL, beat: "turn" }
      ]
    }));
    await runResearch("Why do we itch?", { cwd: dir, out: "research", claims: "claims.json", now: NOW, ...OFF }, { fetch, env: {} });
    const ledger = JSON.parse(await readFile(path.join(dir, "research", "evidence.json"), "utf8"));
    assert.deepEqual(validateLedger(ledger), []);
    assert.equal(ledger.reference.hook, "bold-claim");
    const [hook, widen, turn] = ledger.reference.beats;
    assert.equal(widen.status, "verified");
    assert.equal(widen.facts[0].source, URL);
    assert.equal(turn.status, "none verified");
    assert.equal(turn.substitute, "Say plainly that for some people the itch does not stop.");
    assert.equal(hook.status, "none verified");
    assert.ok(hook.substitute, "a beat with no fact and no written substitute still gets one");
    const notes = researchNotes(ledger);
    assert.match(notes, /Reference beats \(hook kind: bold-claim\)/);
    assert.match(notes, /- widen: \[c\d+\] Mice, dogs and monkeys/);
    assert.match(notes, /- turn: none verified\. Substitute: Say plainly/);
    assert.match(await readFile(path.join(dir, "research", "RESEARCH.md"), "utf8"), /## Reference beats[\s\S]*- turn: none verified/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("a beat reported without a fact or a substitute fails the ledger contract", () => {
  const errors = validateLedger({ schema: "launchclip.evidence.v1", claims: [], reference: { beats: [{ role: "turn", status: "none verified", facts: [] }, { role: "widen", status: "verified", facts: [{ id: "c009" }] }] } });
  assert.ok(errors.some((error) => /beat turn: a beat with no verified fact carries a substitute/.test(error)));
  assert.ok(errors.some((error) => /beat widen: verified needs facts that are verified claims/.test(error)));
});

test("make path: with a reference, the beats and the model's facts and substitutes go to research, and a missing beat is a warning", async () => {
  const project = await mkdtemp(path.join(os.tmpdir(), "launchclip-beats-make-"));
  try {
    const seen = [];
    const research = async (briefFile, options) => {
      seen.push(options);
      await mkdir(options.out, { recursive: true });
      const ledger = { schema: "launchclip.evidence.v1", summary: { claims: 0, sources_checked: 1 }, claims: [], reference: { hook: options.hook, beats: options.beats.map((beat) => ({ role: beat.role, status: "none verified", facts: [], substitute: beat.substitute ?? "fallback" })) } };
      await writeFile(path.join(options.out, "evidence.json"), JSON.stringify(ledger));
      return { summary: ledger.summary };
    };
    const client = { async runStructured(request) {
      assert.equal(request.schemaName, "launchclip_research_beats");
      return { value: { beats: [{ role: "turn", substitute: "Say it can last for months.", facts: [{ text: "Chronic itch lasts six weeks or more.", source_url: URL, passage: "", search: "chronic itch" }] }] }, usage: {} };
    } };
    const costs = [];
    const ctx = { project, text: "Why do we itch?", options: { research: "on" }, routing: { lane: "motion" }, report: { warnings: [] }, state: {}, say: () => {}, env: {}, adapters: { research }, model: { client, provider: "test", model: "test" },
      reference: { analysis: { hook: { spoken: { kind: "bold-claim", line: "never sent" } }, script: { beats: BEATS } } } };
    const result = await researchBrief(ctx, [], { onCost: (value) => costs.push(value) });
    assert.equal(costs.length, 1);
    assert.equal(seen[0].hook, "bold-claim");
    assert.deepEqual(seen[0].beats.map((beat) => [beat.role, beat.substitute]), [["hook", null], ["widen", null], ["turn", "Say it can last for months."]]);
    assert.deepEqual(seen[0].claims.map((claim) => claim.beat), ["turn"]);
    assert.ok(!JSON.stringify(seen[0]).includes("never sent"), "the reference's own words never reach research");
    assert.match(result.notes, /- turn: none verified\. Substitute: Say it can last for months\./);
    assert.ok(ctx.report.warnings.some((line) => /reference's turn beat has no verified fact/.test(line)));
    assert.deepEqual(ctx.report.research.beats.map((beat) => beat.status), ["none verified", "none verified", "none verified"]);
  } finally { await rm(project, { recursive: true, force: true }); }
});

test("--research auto: a reference's beats turn research on for an evergreen brief, but not for a product video", async () => {
  const { autoResearch } = await import("../src/research/auto.js");
  assert.equal(autoResearch({ text: "A short on itching" }).run, false);
  assert.equal(autoResearch({ text: "A short on itching", reference: true }).run, true);
  assert.equal(autoResearch({ text: "A promo for our app", reference: true }).run, false);
});
