// `launchclip script variations`: several whole scripts for one topic, each a
// different kind of video, checked and read before anything is voiced or drawn.
//
//   script variations "<topic>" --out <project>        deal the set → scripts/PLAN.json, scripts/WRITE.md
//   script variations check <project>                  the rules, then the separate reader → scripts/REPORT.json
//   script variations pick <project> <letter>          the chosen one → SCRIPT.json, ANGLE.json
//   script variations "<topic>" --model provider:model writes, checks and reads them itself (PAID)
//
// Without a model nothing here calls one: the agent running the skill writes
// scripts/VARIATIONS.json, and a separate reader answers scripts/READER.md.
// What to write is dealt by kit/core/script-variations.mjs; what a rule can
// settle is in script_variation_check.js. This file keeps the state between
// the steps: which scripts failed and how often, which were dropped and why,
// and what recent sets used, so the next set is not the last one again.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { SCRIPT_SKELETONS, PACES } from "@launchclip/core/script-formats.mjs";
import { NARRATED_SCRIPT_VERSION } from "@launchclip/core/screenplay.mjs";
import { DEFAULT_VARIATIONS, VARIATIONS_VERSION, planVariations, variationSchema, variationWriterText } from "@launchclip/core/script-variations.mjs";
import { estimateModelUsageCost } from "./cost_tracker.js";
import { countWords } from "./script_check.js";
import { BEAT_GAP, SMALL_FAULTS, VARIATION_CHECK_VERSION, checkVariation, checkVariationSet, compareReader, heard, readerOrder, readerSchema, readerText } from "./script_variation_check.js";
import { pinnedHome } from "./state_dirs.js";

export const VARIATION_PATHS = Object.freeze({ folder: "scripts", plan: "scripts/PLAN.json", write: "scripts/WRITE.md", scripts: "scripts/VARIATIONS.json", reader: "scripts/READER.md", answer: "scripts/READER.json", report: "scripts/REPORT.json", sheet: "scripts/SCRIPTS.md" });
// A script is sent back this often for its story; the next failure drops it and deals a spare. A slip (too long, a
// misquoted line) counts a third as much, so nobody loses a good story to arithmetic.
export const MAX_REWRITES = 2;
const SLIP = 1 / 3;
const HISTORY_KEPT = 60;
const MAX_GAP = 3;

const readJson = async (file) => { try { return JSON.parse(await readFile(file, "utf8")); } catch (error) { if (error.code === "ENOENT") return null; throw new Error(`${file} is not valid JSON: ${error.message}`); } };
const writeJson = async (file, value) => { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, `${JSON.stringify(value, null, 2)}\n`); };
const writeText = async (file, value) => { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, value); };
const hash = (value) => createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(value)).digest("hex").slice(0, 16);
const at = (project, name) => path.join(project, VARIATION_PATHS[name]);

/** Where recent scripts are remembered: --history <file>, else <LAUNCHCLIP_HOME>/scripts/history.json. Each channel or brand can keep its own. */
export function historyFile({ history = null, env = process.env } = {}) {
  if (history) return path.resolve(String(history));
  return path.join(pinnedHome("scripts") ?? (env.LAUNCHCLIP_HOME ? path.join(env.LAUNCHCLIP_HOME, "scripts") : path.join(os.homedir(), ".launchclip", "scripts")), "history.json");
}

async function readHistory(file) {
  try {
    const doc = await readJson(file);
    return Array.isArray(doc?.scripts) ? doc.scripts : [];
  } catch { return []; } // a history that cannot be read costs some variety, never the script
}

async function remember(state, scripts) {
  const file = state.history_file;
  const past = (await readHistory(file)).filter((entry) => entry.set !== state.set);
  const now = scripts.map((script) => {
    const slot = state.slots.find((entry) => entry.id === script.id);
    return { set: state.set, topic: state.topic, idea: script.idea, shape: slot.shape, tone: slot.tone, device: slot.device, opening: slot.opening, ending: slot.ending, lead: slot.lead, place: slot.places[0] ?? null, names: script.names ?? [], gag: script.thread?.thing ?? "", first: script.beats.find((beat) => beat.say)?.say ?? "" };
  });
  await writeJson(file, { schema: "launchclip.script-history.v1", scripts: [...now, ...past].slice(0, HISTORY_KEPT) });
}

/** Deal the set and write the writer's brief. */
export async function planScriptVariations(topic, options = {}) {
  const project = path.resolve(options.out ?? ".");
  const historyPath = historyFile(options);
  const history = await readHistory(historyPath);
  const plan = planVariations({ topic, duration: options.duration, aspect: options.aspect, pace: options.pace, tone: options.tone, count: options.count ?? DEFAULT_VARIATIONS, seed: options.seed, kind: options.kind, product: options.product, history });
  const state = { ...plan, set: hash([plan.topic, plan.seed, project]), brief: String(options.brief ?? ""), rules: String(options.rules ?? ""), history_file: historyPath, failures: {}, dropped: [], reader: null };
  await writeJson(at(project, "plan"), state);
  await writeText(at(project, "write"), writerFile(state, { spares: state.spares }));
  return { project, status: "to-write", plan: state, files: { plan: at(project, "plan"), write: at(project, "write"), scripts: at(project, "scripts") } };
}

const extraLines = (state) => [
  ...(state.brief.trim() ? ["## Facts you may use", "", state.brief.trim().slice(0, 8000), ""] : []),
  ...(state.rules.trim() ? ["## Rules of the channel (they win over everything here)", "", state.rules.trim().slice(0, 8000), ""] : [])
];

function writerFile(state, { slots = state.slots, spares = [], sendBack = [] } = {}) {
  return [
    variationWriterText(state, { slots, spares, extra: extraLines(state) }),
    ...sendBack,
    "## Hand it in",
    "",
    `Save \`${VARIATION_PATHS.scripts}\` as JSON: \`{"schema": "${VARIATIONS_VERSION}", "crowded": …, "inventory": […], "scripts": […]}\`, with the scripts you wrote. Each entry of \`scripts\`:`,
    "",
    "```json",
    JSON.stringify(outline(variationSchema().properties.scripts.items), null, 2),
    "```",
    "",
    "Then run `launchclip script variations check <project>`.",
    ""
  ].join("\n");
}

// A schema as an example object whose values are its descriptions.
function outline(schema) {
  if (schema.type === "object") return Object.fromEntries(Object.entries(schema.properties).map(([key, value]) => [key, outline(value)]));
  if (schema.type === "array") return [outline(schema.items ?? {})];
  if (schema.enum) return schema.enum.join(" | ");
  return schema.description ?? schema.type ?? "…";
}

async function loadState(project) {
  const state = await readJson(at(project, "plan"));
  if (!state?.slots) throw new Error(`${project} has no script set; start with: launchclip script variations "<topic>" --out ${project}`);
  return state;
}

/** The writer pitches every kind dealt and writes the best: the ones they wrote are the set, and the rest wait as spares. */
function adopt(state, ids) {
  const dealt = [...state.slots, ...state.spares];
  const count = state.slots.length;
  const wrote = dealt.filter((slot) => ids.includes(slot.id)).slice(0, count);
  if (wrote.every((slot) => state.slots.includes(slot))) return;
  const chosen = [...wrote, ...state.slots.filter((slot) => !wrote.includes(slot))].slice(0, count);
  state.slots = dealt.filter((slot) => chosen.includes(slot));
  state.spares = dealt.filter((slot) => !chosen.includes(slot));
}

/** Give a script that failed again its place back to a script of another kind. */
function drop(state, id, reason) {
  const slot = state.slots.find((entry) => entry.id === id);
  state.slots = state.slots.filter((entry) => entry.id !== id);
  state.dropped.push({ id, shape: slot.shape, tone: slot.tone, reason });
  const spare = state.spares.shift();
  if (spare) state.slots.push(spare);
  return spare ?? null;
}

/**
 * Check the written set, and carry it to the next step.
 * → {status, project, scripts: [{id, status, errors, warnings, …}], dropped, next}
 *   status: "to-write" (scripts missing, or a spare was dealt), "rewrite",
 *   "to-read" (the rules pass; READER.md is waiting), "ready", or "none-left".
 */
export async function checkScriptVariations(projectPath) {
  const project = path.resolve(projectPath);
  const state = await loadState(project);
  const doc = await readJson(at(project, "scripts"));
  const written = new Map((doc?.scripts ?? []).map((script) => [String(script?.id ?? "").toLowerCase(), { ...script, id: String(script?.id ?? "").toLowerCase() }]));
  adopt(state, [...written.keys()]);
  const history = (await readHistory(state.history_file)).filter((entry) => entry.set !== state.set);
  const present = state.slots.filter((slot) => written.has(slot.id));
  const scripts = present.map((slot) => written.get(slot.id));
  const between = checkVariationSet({ scripts, plan: state, history });
  const results = present.map((slot, index) => {
    const report = checkVariation({ script: scripts[index], slot, plan: state, brief: state.brief });
    report.errors.push(...between.get(slot.id));
    return { ...report, ok: !report.errors.length, stage: "rules", slot, script: scripts[index] };
  });

  // The reader, once every script that is here passes the rules.
  const rulesPass = results.length === state.slots.length && results.every((entry) => entry.ok);
  let reader = null;
  if (rulesPass) {
    const order = readerOrder(state.slots.map((slot) => slot.id), state.seed);
    const packet = readerText({ scripts, plan: state, order });
    const packetHash = hash(packet);
    const answer = await readJson(at(project, "answer"));
    if (state.reader?.hash !== packetHash || !answer) {
      state.reader = { hash: packetHash, order };
      await writeText(at(project, "reader"), `${packet}\n## Your answer\n\nSave it as \`${VARIATION_PATHS.answer}\`, and add \`"read": "${packetHash}"\` beside \`scripts\`:\n\n\`\`\`json\n${JSON.stringify({ read: packetHash, ...outline(readerSchema()) }, null, 2)}\n\`\`\`\n`);
    }
    if (answer?.read === packetHash) {
      reader = answer;
      const byNumber = new Map((answer.scripts ?? []).map((entry) => [String(entry.script), entry]));
      for (const entry of results) {
        const number = order.find((item) => item.id === entry.id).number;
        const read = compareReader({ script: entry.script, slot: entry.slot, plan: state, answer: byNumber.get(number) });
        Object.assign(entry, { stage: "reader", ok: read.ok, would_send: read.would_send, rank: (answer.best_first ?? []).map(String).indexOf(number), line: byNumber.get(number)?.send?.line ?? "" });
        entry.errors.push(...read.errors);
        entry.warnings.push(...read.warnings);
      }
    }
  }

  // Count each new failed version once; the third is the last.
  const dealt = [];
  for (const entry of results.filter((item) => !item.ok)) {
    const version = hash([entry.script, entry.stage]);
    const failures = state.failures[entry.id] ?? [];
    const slip = entry.stage === "rules" && entry.errors.every((item) => SMALL_FAULTS.has(item.id));
    if (!failures.some((item) => item.version === version)) failures.push({ version, cost: slip ? SLIP : 1 });
    state.failures[entry.id] = failures;
    entry.rewrites_left = Math.max(0, Math.ceil(MAX_REWRITES + 1 - failures.reduce((sum, item) => sum + item.cost, 0) - 1e-6));
    if (!entry.rewrites_left) {
      const reason = (entry.errors.find((item) => !SMALL_FAULTS.has(item.id)) ?? entry.errors[0]).message;
      const spare = drop(state, entry.id, reason);
      entry.dropped = reason;
      if (spare) dealt.push(spare);
    }
  }
  const failing = results.filter((entry) => !entry.ok && !entry.dropped);
  const missing = state.slots.filter((slot) => !written.has(slot.id));
  const status = !state.slots.length ? "none-left" : failing.length ? "rewrite" : missing.length ? "to-write" : reader ? "ready" : "to-read";
  // Someone who would send it says more than someone who would watch it first.
  const ready = status === "ready" ? results.filter((entry) => entry.ok).sort((a, b) => (b.would_send === "yes") - (a.would_send === "yes") || rankOf(a) - rankOf(b)) : [];
  const report = {
    schema: VARIATION_CHECK_VERSION, status, project, topic: state.topic,
    scripts: results.map(({ slot, script, sums, ...entry }) => ({ ...entry, shape: slot.shape, tone: slot.tone, device: slot.device, idea: script.idea, heard: heard(script), sums: sums.steps })),
    missing: missing.map((slot) => slot.id), dealt: dealt.map((slot) => slot.id), dropped: state.dropped,
    best_first: ready.map((entry) => entry.id),
    judgement: "The reader is one opinion on the page, not audience data.",
    next: nextStep(status, project, { missing })
  };
  await writeJson(at(project, "plan"), state);
  await writeJson(at(project, "report"), report);
  if (failing.length || missing.length) await writeText(at(project, "write"), writerFile(state, { slots: state.slots.filter((slot) => missing.includes(slot) || failing.some((entry) => entry.id === slot.id)), sendBack: sendBackLines(failing) }));
  if (ready.length) {
    await writeText(at(project, "sheet"), scriptSheet({ state, entries: ready }));
    await remember(state, ready.map((entry) => entry.script));
  }
  return report;
}

const rankOf = (entry) => (entry.rank >= 0 ? entry.rank : 99);

function sendBackLines(failing) {
  if (!failing.length) return [];
  return ["## Sent back", "", "Rewrite these. Change what is wrong, not only the words the check named, and keep the scripts that passed exactly as they are.", "", ...failing.flatMap((entry) => [`### Script ${entry.id} (${entry.rewrites_left === 1 ? "the last try before it is dropped" : `${entry.rewrites_left} tries left`})`, "", ...entry.errors.map((item) => `- ${item.message} ${item.fix}`), ""])];
}

function nextStep(status, project, { missing }) {
  return {
    "to-write": `Write script${missing.length === 1 ? "" : "s"} ${missing.map((slot) => slot.id).join(", ")} (${VARIATION_PATHS.write}) into ${VARIATION_PATHS.scripts}, then check again.`,
    rewrite: `Rewrite what is listed (it is in ${VARIATION_PATHS.write} too), then check again.`,
    "to-read": `Read the spoken lines on their own first: if a stranger would ask "wait, who?" or "why?", fix that. Then give ${VARIATION_PATHS.reader}, and nothing else, to a reader who has not seen the scripts being written; save the answer as ${VARIATION_PATHS.answer}, then check again.`,
    ready: `Show ${VARIATION_PATHS.sheet} and ask which one. Then: launchclip script variations pick ${project} <letter>`,
    "none-left": "Every script was dropped. Deal another set with a different --seed, --tone or a more specific topic."
  }[status];
}

const cell = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

/** One script as a person reads it: the idea, the lines with their pictures, the sums, who it is for. */
export function scriptLines(script, { sums = null } = {}) {
  return [
    `**${cell(script.idea)}**`,
    "",
    ...(script.truth?.fact ? [`What it leaves you with: ${cell(script.truth.fact)}`, ""] : []),
    ...script.beats.flatMap((beat, index) => [`${index + 1}. ${beat.say ? `"${cell(beat.say)}"` : "(no words)"}`, `   *${cell(beat.see)}*${beat.small_print ? ` Small print: ${cell(beat.small_print)}` : ""}`]),
    "",
    `- Runs through it: ${cell(script.thread.thing)}. ${cell(script.thread.how)}`,
    `- With the sound off: ${cell(script.silent.reads_as)}`,
    `- You would send it to: ${cell(script.send.to)}. ${cell(script.send.because)}`,
    ...(sums?.length ? [`- Sums, worked out in code: ${sums.filter((step) => step.said).map((step) => `${cell(step.said)} (${Math.abs(step.value) >= 1000 ? Math.round(step.value).toLocaleString("en-US") : Math.round(step.value * 100) / 100})`).join("; ")}`] : [])
  ];
}

function scriptSheet({ state, entries }) {
  return `${[
    `# ${entries.length === 1 ? "A script" : `${entries.length} scripts`} for: ${state.topic}`,
    "",
    `The reader's favourite is first. That is one opinion on the page, not audience data.${state.dropped.length ? ` ${state.dropped.length} did not make it; the reasons are at the end.` : ""}`,
    "",
    ...entries.flatMap((entry) => [
      `## ${entry.id.toUpperCase()}. ${cell(entry.script.title)}`, "",
      `${SCRIPT_SKELETONS[entry.slot.shape].name}. ${entry.slot.tone}${entry.slot.device ? `, ${entry.slot.device}` : ""}. About ${Math.round(entry.timing.seconds)} s.`, "",
      ...scriptLines(entry.script, { sums: entry.sums.steps }),
      ...(entry.line ? [`- The line the reader would repeat: "${cell(entry.line)}"`] : []),
      ...entry.warnings.filter((item) => (item.kept || ["reader-weakest", "reader-confused", "check-a-fact"].includes(item.id))).map((item) => `- To know: ${item.message}`),
      ""
    ]),
    ...(state.dropped.length ? ["## Dropped", "", ...state.dropped.map((entry) => `- ${entry.shape} (${entry.tone}): ${entry.reason}`), ""] : [])
  ].join("\n").trimEnd()}\n`;
}

/** The spoken lines with the pauses the held pictures need: [{text, gap}], plus the hold before the first and after the last. */
export function variationNarration(script) {
  const lines = [];
  let lead = 0;
  for (const beat of script.beats) {
    const hold = Math.max(0, Number(beat.hold) || 0);
    if (String(beat.say ?? "").trim()) lines.push({ beat: beat.beat, text: String(beat.say).trim(), gap: BEAT_GAP + hold });
    else if (lines.length) lines.at(-1).gap += hold;
    else lead += hold;
  }
  const tail = lines.length ? round(lines.at(-1).gap - BEAT_GAP) : 0;
  return { lines: lines.map((line) => ({ ...line, gap: Math.min(MAX_GAP, round(line.gap)) })), lead_seconds: round(lead), tail_seconds: tail };
}
const round = (value) => Math.round(value * 100) / 100;

/** A picked variation as make's SCRIPT.json (version 1): the narration and beats, with the pictures kept beside them. */
export function variationScript({ script, slot, plan, crowded = "", inventory = [], others = [] }) {
  const { lines, lead_seconds, tail_seconds } = variationNarration(script);
  const narration = lines.map((line) => line.text).join(" ");
  const ideas = [script, ...others.filter((entry) => entry.id !== script.id)].slice(0, 3);
  return {
    schema_version: NARRATED_SCRIPT_VERSION,
    title: script.title,
    title_options: [script.title],
    angle: { crowded, inventory, angles: ideas.map((entry) => ({ angle: entry.idea, differs: `${entry.lead.name} wants ${entry.lead.wants}` })), chosen: 0, feeling: { who: `${script.lead.name}, who wants ${script.lead.wants}`, start: script.lead.loses, turn: script.payoff.line, end: script.beats.at(-1).change } },
    narration,
    narration_lines: lines.map(({ text, gap }) => ({ text, gap })),
    lead_seconds,
    tail_seconds,
    beats: script.beats.filter((beat) => String(beat.say ?? "").trim()).map((beat) => ({ beat: beat.beat, text: beat.say.trim() })),
    plan: { format: "story", goal: "reach", awareness: "unaware", skeleton: slot.shape, pace: plan.pace, voice_speed: PACES[plan.pace].speed, wpm: plan.words.wpm, word_target: plan.words.target, word_ceiling: plan.words.ceiling, reasons: [`picked from a set of script variations (${slot.shape}, ${slot.tone})`] },
    word_target: plan.words.target,
    word_count: countWords(narration),
    duration: plan.duration,
    variation: { ...script, shape: slot.shape, tone: slot.tone, device: slot.device, topic: plan.topic }
  };
}

/** Keep one: SCRIPT.json and ANGLE.json at the project's root. Refuses a script that has not passed, unless force. */
export async function pickScriptVariation(projectPath, id, { force = false } = {}) {
  const project = path.resolve(projectPath);
  const state = await loadState(project);
  const letter = String(id ?? "").trim().toLowerCase();
  const doc = await readJson(at(project, "scripts"));
  const report = await readJson(at(project, "report"));
  const script = (doc?.scripts ?? []).find((entry) => String(entry.id).toLowerCase() === letter);
  const slot = state.slots.find((entry) => entry.id === letter);
  if (!script || !slot) throw new Error(`no script "${id}" in this set; choose one of ${(doc?.scripts ?? []).filter((entry) => state.slots.some((item) => item.id === entry.id)).map((entry) => entry.id).join(", ") || "none (nothing is written yet)"}`);
  // Judged as it stands now, not as it stood when the report was written.
  const now = checkVariation({ script, slot, plan: state, brief: state.brief });
  if (!force && (!now.ok || !report?.best_first?.includes(letter))) throw new Error(`script ${letter} has not passed (${now.errors[0]?.message ?? report?.next ?? "run launchclip script variations check first"}); pass --force to use it anyway`);
  const value = variationScript({ script: { ...script, id: letter }, slot, plan: state, crowded: doc.crowded, inventory: doc.inventory ?? [], others: doc.scripts });
  await writeJson(path.join(project, "SCRIPT.json"), value);
  await writeJson(path.join(project, "ANGLE.json"), { schema_version: "launchclip.angle.v1", ...value.angle, source: "script variations" });
  return { status: "picked", project, id: letter, title: value.title, idea: script.idea, files: { script: path.join(project, "SCRIPT.json"), angle: path.join(project, "ANGLE.json") }, next: `Build the storyboard from its pictures, or: launchclip make --script ${path.join(project, "SCRIPT.json")}` };
}

const WRITER_ROLE = "You write short videos people send to each other. You are given a topic and, for each script, a shape, a tone, an opening, an ending and a kind of person. Write every script asked for, whole, each as if it were the only one. Return only the JSON object.";
const READER_ROLE = "You read video scripts the way a stranger watches a phone. You did not write these and you owe nobody a kind word. Say what is on the page, not what it may have meant to do. Return only the JSON object.";

/**
 * The whole thing with a model: write, check, send back, read, and finish with
 * the scripts that stand. client: {runStructured}; reader: a client of its own
 * when there is one, else the same model in a fresh call that sees only
 * READER.md. onCall gets each call's cost. → checkScriptVariations' report
 */
export async function writeScriptVariations(topic, options = {}) {
  const { client, reader = client, say = () => {}, onCall = () => {} } = options;
  if (!client) throw new Error("writeScriptVariations needs a model client");
  const { project, plan } = await planScriptVariations(topic, options);
  const call = async (who, stage, request) => {
    say(`scripts: PAID call to ${who.provider ?? "the model"} ${who.model ?? ""} (${stage})`.replace(/\s+/g, " "));
    const result = await who.runStructured({ maxOutputTokens: 16000, ...request });
    const cost = estimateModelUsageCost(who.provider ?? "openai", result?.model ?? who.model ?? null, result?.usage ?? {});
    onCall({ stage, usage: result?.usage ?? {}, cost_usd: cost.estimated_usd, model: result?.model ?? who.model ?? null });
    return typeof result?.value === "object" && result.value ? result.value : JSON.parse(String(result?.text ?? "{}"));
  };
  const write = async (stage) => {
    const input = await readFile(at(project, "write"), "utf8");
    const before = await readJson(at(project, "scripts"));
    const value = await call(client, stage, { instructions: WRITER_ROLE, input: before ? `${input}\n## The set as it stands\n\n${JSON.stringify(before.scripts, null, 1)}\n\nReturn only the scripts this brief asks for.\n` : input, schema: variationSchema(), schemaName: "launchclip_script_variations" });
    const fresh = value.scripts ?? [];
    const kept = (before?.scripts ?? []).filter((script) => !fresh.some((entry) => entry.id === script.id));
    await writeJson(at(project, "scripts"), { schema: VARIATIONS_VERSION, crowded: before?.crowded || value.crowded, inventory: before?.inventory?.length ? before.inventory : value.inventory, scripts: [...kept, ...fresh] });
  };
  await write("write");
  let report = await checkScriptVariations(project);
  // Every pass either moves on or uses up a rewrite or a spare, so this ends; the cap is for a model that hands back the same words.
  for (let pass = 0; pass < 3 * plan.slots.length + 4 && !["ready", "none-left"].includes(report.status); pass += 1) {
    if (report.status === "to-read") {
      const packet = await readFile(at(project, "reader"), "utf8");
      const answer = await call(reader, "read", { instructions: READER_ROLE, input: packet.slice(0, packet.indexOf("\n## Your answer")), schema: readerSchema(), schemaName: "launchclip_script_reader" });
      await writeJson(at(project, "answer"), { ...answer, read: (await loadState(project)).reader.hash });
    } else {
      // A script handed back word for word still used its turn.
      const state = await loadState(project);
      const before = hash(await readFile(at(project, "scripts"), "utf8"));
      await write("rewrite");
      if (hash(await readFile(at(project, "scripts"), "utf8")) === before) {
        for (const entry of report.scripts.filter((item) => !item.ok && !item.dropped)) state.failures[entry.id] = [...(state.failures[entry.id] ?? []), { version: `same-${pass}`, cost: 1 }];
        await writeJson(at(project, "plan"), state);
      }
    }
    report = await checkScriptVariations(project);
  }
  return report;
}

/** The report as text for a terminal. */
export function formatVariations(result) {
  if (result.status === "to-write" && result.plan) {
    const { plan } = result;
    return `${[`${plan.slots.length} script${plan.slots.length === 1 ? "" : "s"} to write for "${plan.topic}" (${plan.duration} s, about ${plan.words.target} words each; ${plan.kind}: ${plan.kind_why})`, "", ...[...plan.slots, ...plan.spares].map((slot) => `  ${slot.id}  ${slot.tone}${slot.device ? ` (${slot.device})` : ""}  ${SCRIPT_SKELETONS[slot.shape].name}`), "", `next: ${plan.spares.length ? `pitch all ${plan.slots.length + plan.spares.length}, write the best ${plan.slots.length}` : "write them"} from ${result.files.write} into ${result.files.scripts}, then launchclip script variations check ${result.project}`].join("\n")}\n`;
  }
  if (result.status === "picked") return `picked ${result.id}: ${result.title}\n  ${result.files.script}\nnext: ${result.next}\n`;
  const lines = [`${result.topic}: ${result.status}`, ""];
  for (const entry of result.scripts) {
    lines.push(`  ${entry.id}  ${entry.dropped ? "dropped" : entry.ok ? (result.status === "ready" ? "ready" : "passes") : `rewrite (${entry.rewrites_left === 1 ? "last try" : `${entry.rewrites_left} tries left`})`}  ${entry.tone}, ${entry.shape}, about ${entry.timing.seconds} s${entry.would_send ? `; the reader would ${entry.would_send === "yes" ? "send it" : entry.would_send === "maybe" ? "maybe send it" : "not send it"}` : ""}`, `     ${entry.idea}`);
    if (result.status === "to-read") lines.push(`     Heard, with no pictures: ${entry.heard}`);
    for (const item of entry.errors) lines.push(`     ✗ ${item.id}: ${item.message} ${item.fix}`);
    // What to look up matters once a script stands; until then it buries what is wrong.
    for (const item of entry.warnings.filter((warning) => warning.id !== "check-a-fact" || result.status === "ready")) lines.push(`     - ${item.message}`);
  }
  if (result.dealt.length) lines.push("", `  dealt instead: ${result.dealt.join(", ")}`);
  if (result.status === "ready") lines.push("", `  ${result.judgement}`);
  lines.push("", `next: ${result.next}`);
  return `${lines.join("\n")}\n`;
}

/** The CLI: args after `script variations`. */
export async function runScriptVariations({ action, target, id, flags = {}, env = process.env, notice = () => {}, adapters = {} }) {
  if (action === "check") return checkScriptVariations(target);
  if (action === "pick") return pickScriptVariation(target, id, { force: Boolean(flags.force) });
  const briefFiles = [flags.brief].flat().filter((file) => typeof file === "string");
  const brief = (await Promise.all(briefFiles.map((file) => readFile(path.resolve(file), "utf8")))).join("\n\n");
  const options = { out: flags.out, duration: flags.duration, aspect: flags.aspect, pace: flags.pace, tone: flags.tone, count: flags.count, seed: flags.seed, kind: flags["topic-kind"], history: flags.history, brief, env };
  if (!flags.model) return planScriptVariations(target, options);
  if (flags.model === true) throw new Error("--model takes provider:model (for example openai:gpt-5.6); leave it out to write the scripts yourself, with no key");
  const { createMakeClient } = await import("./make/models.js");
  const client = adapters.client ?? createMakeClient(String(flags.model), { env }).client;
  const reader = adapters.reader ?? (flags["reader-model"] ? createMakeClient(String(flags["reader-model"]), { env }).client : client);
  return writeScriptVariations(target, { ...options, client, reader, say: notice });
}
