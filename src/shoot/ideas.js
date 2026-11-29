// The front of a shoot block on the command line: propose ideas for a brand
// and a theme, score each hook with the scorer (src/scorer.js, the same one
// `launchclip score` uses), write a script for each picked idea with make's
// script pass (src/make/script.js) and its checks, and cut the filmed scripts
// into scenes. An agent can write ideas.json and shoot-plan.json itself
// instead; `launchclip shoot plan` checks either.
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileAtomic } from "../atomic_write.js";
import { createMakeClient, selectMakeModel } from "../make/models.js";
import { writeScript } from "../make/script.js";
import { parseRubric, scoreItems } from "../scorer.js";
import { rubricRequirements } from "../scoring/funnel.js";
import { checkScript, splitSentences } from "../script_check.js";
import { BROLL_PHRASE_WORDS, BROLL_SOURCES, PLAN_FILE, SHOOT_PLAN_SCHEMA, SHOT_SIZES, VIDEO_FORMATS, VIDEO_KINDS, spokenWords, validatePlan } from "./plan.js";

export const IDEAS_SCHEMA = "launchclip.shoot-ideas.v1";
export const IDEAS_FILE = "ideas.json";
export const IDEAS_DEFAULT = Object.freeze({ COUNT: 10, PICK: 5, SECONDS: 45 });
const STARTER_RUBRIC = fileURLToPath(new URL("../../docs/guide/scoring-rubric.json", import.meta.url));
const RANK = { passed: 0, review: 1, skipped: 2, failed: 3 };

const slug = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32).replace(/-$/, "") || "video";
const modelClient = (options, adapters) => adapters.client ?? createMakeClient(selectMakeModel(options.model, adapters.env ?? process.env).spec).client;

export async function readIdeas(block) {
  const file = path.join(block, IDEAS_FILE);
  let doc;
  try { doc = JSON.parse(await readFile(file, "utf8")); } catch { throw new Error(`${file} is missing or not JSON: start with launchclip shoot ideas <block> "<theme>"`); }
  if (doc.schema !== IDEAS_SCHEMA || !Array.isArray(doc.ideas)) throw new Error(`${file} is not a ${IDEAS_SCHEMA} file`);
  return doc;
}
const writeIdeas = (block, doc) => writeFileAtomic(path.join(block, IDEAS_FILE), `${JSON.stringify(doc, null, 2)}\n`);

/**
 * Propose and score a batch of ideas. options: {count, pick, brand (a line or
 * two on who the videos are from and for), rules (the collection's RULES.md
 * text), rubric (a rubric file), model, scorerModel}. adapters: {client,
 * fetch, apiKey, env}.
 * → the ideas document as written to <block>/ideas.json.
 */
export async function proposeIdeas(blockPath, theme, options = {}, adapters = {}) {
  const block = path.resolve(blockPath);
  if (!String(theme ?? "").trim()) throw new Error('launchclip shoot ideas <block> "<theme>": what the block is about');
  const count = Number(options.count ?? IDEAS_DEFAULT.COUNT), pick = Number(options.pick ?? IDEAS_DEFAULT.PICK);
  if (!Number.isInteger(count) || count < 2 || count > 30) throw new Error("--count is a whole number from 2 to 30");
  if (!Number.isInteger(pick) || pick < 1 || pick > count) throw new Error(`--pick is a whole number from 1 to --count (${count})`);
  const env = adapters.env ?? process.env;
  const rubricFile = options.rubric ? path.resolve(String(options.rubric)) : STARTER_RUBRIC;
  const rubric = parseRubric(JSON.parse(await readFile(rubricFile, "utf8")));
  const client = modelClient(options, adapters);
  const requirements = rubricRequirements(rubric);
  const reply = await client.runStructured({
    schemaName: "launchclip_shoot_ideas",
    instructions: [
      `You plan one filming session for a creator: ${count} short videos on one theme, filmed in a single sitting. Propose ${count} ideas a viewer would stop for, each on a different angle of the theme. No two may make the same point.`,
      "For each idea give: title (plain, under 60 characters), hook (the first sentence said in the video, written to be spoken), angle (one sentence: the specific claim or story), format, kind, and reason (one sentence: why this kind).",
      `format is one of ${VIDEO_FORMATS.join(", ")}. kind is filmed (the creator says it to camera: opinion, experience, a demonstration, anything where a face earns trust) or faceless (voiceover and graphics: numbers, comparisons, step lists, explanations that are clearer drawn than said). Use both kinds where the ideas call for them.`,
      "Only claim what the brand notes and theme support. Do not invent statistics, names or results.",
      ...(requirements.length ? ["Every hook must meet these rules, which it will be scored against:", ...requirements.map((rule) => `- ${rule}`)] : [])
    ].join("\n"),
    input: [`Theme: ${String(theme).trim()}`, options.brand ? `\nWho the videos are from and for:\n${String(options.brand).trim()}` : "", options.rules ? `\nThe brand's own rules (keep every one):\n${String(options.rules).trim().slice(0, 6000)}` : ""].join("\n"),
    schema: { type: "object", additionalProperties: false, required: ["ideas"], properties: { ideas: { type: "array", minItems: count, maxItems: count, items: { type: "object", additionalProperties: false, required: ["title", "hook", "angle", "format", "kind", "reason"], properties: { title: { type: "string" }, hook: { type: "string" }, angle: { type: "string" }, format: { type: "string", enum: [...VIDEO_FORMATS] }, kind: { type: "string", enum: [...VIDEO_KINDS] }, reason: { type: "string" } } } } } },
    maxOutputTokens: 6000
  });
  const ideas = [];
  for (const entry of reply.value?.ideas ?? []) {
    if (!String(entry?.title ?? "").trim() || !String(entry?.hook ?? "").trim() || !VIDEO_FORMATS.includes(entry.format) || !VIDEO_KINDS.includes(entry.kind)) continue;
    let id = slug(entry.title);
    for (let n = 2; ideas.some((idea) => idea.id === id); n += 1) id = `${slug(entry.title).slice(0, 29)}-${n}`;
    ideas.push({ id, title: entry.title.trim(), hook: entry.hook.trim(), angle: String(entry.angle ?? "").trim(), format: entry.format, kind: entry.kind, reason: String(entry.reason ?? "").trim(), score: null, picked: false });
  }
  if (ideas.length < 2) throw new Error("the model returned no usable ideas; run the command again or pass --model provider:model");

  // The scorer is the one behind `launchclip score`: each hook is asked the rubric's questions.
  const apiKey = adapters.apiKey ?? env.OPENROUTER_API_KEY;
  let scored = false, unscored = null;
  if (apiKey || adapters.fetch) {
    const report = await scoreItems(ideas.map((idea) => ({ id: idea.id, kind: "hook", text: idea.hook })), rubric, { model: options.scorerModel, context: { brief: String(theme).trim() }, ...(adapters.fetch ? { fetch: adapters.fetch } : {}), apiKey });
    for (const item of report.items) Object.assign(ideas.find((idea) => idea.id === item.id), { score: { status: item.status, failed: item.failed, unsure: item.unsure } });
    ideas.sort((a, b) => RANK[a.score.status] - RANK[b.score.status] || a.score.failed.length - b.score.failed.length || a.score.unsure.length - b.score.unsure.length);
    scored = true;
  } else unscored = "not scored: the scorer needs its key (docs/guide/scoring.md). The ideas are in the order the model gave them.";
  // Picked: the best that did not fail. Fewer than asked for is said, not padded with failures.
  const eligible = ideas.filter((idea) => !scored || idea.score.status !== "failed").slice(0, pick);
  for (const idea of eligible) idea.picked = true;
  const doc = { schema: IDEAS_SCHEMA, theme: String(theme).trim(), ...(options.brand ? { brand: String(options.brand).trim() } : {}), ...(options.rules ? { rules: String(options.rules).trim() } : {}), rubric: options.rubric ? rubricFile : "docs/guide/scoring-rubric.json", scored, ...(unscored ? { note: unscored } : eligible.length < pick ? { note: `only ${eligible.length} of ${ideas.length} hooks did not fail the rubric, so ${eligible.length} are picked, not ${pick}` } : {}), ideas };
  await mkdir(block, { recursive: true });
  await writeIdeas(block, doc);
  return doc;
}

/** Choose which ideas are in the block. ids: the ideas to film, in the order they will be numbered. */
export async function pickIdeas(blockPath, ids) {
  const block = path.resolve(blockPath);
  const doc = await readIdeas(block);
  const unknown = ids.filter((id) => !doc.ideas.some((idea) => idea.id === id));
  if (!ids.length || unknown.length) throw new Error(`${unknown.length ? `no idea ${unknown.join(", ")}` : "name the ideas to pick"}; the ideas are ${doc.ideas.map((idea) => idea.id).join(", ")}`);
  for (const idea of doc.ideas) idea.picked = ids.includes(idea.id);
  doc.ideas.sort((a, b) => (a.picked ? ids.indexOf(a.id) : ids.length) - (b.picked ? ids.indexOf(b.id) : ids.length));
  await writeIdeas(block, doc);
  return doc;
}

export function formatIdeas(doc) {
  const mark = (idea) => (!doc.scored ? "      " : idea.score.status === "passed" ? "passed" : idea.score.status === "failed" ? "failed" : "review");
  const lines = [`${doc.theme}: ${doc.ideas.length} ideas, ${doc.ideas.filter((idea) => idea.picked).length} picked${doc.scored ? "" : " (not scored)"}`, ""];
  for (const idea of doc.ideas) {
    lines.push(`${idea.picked ? "[x]" : "[ ]"} ${idea.id}  ${mark(idea)}  ${idea.kind}, ${idea.format}`, `    ${idea.title}`, `    "${idea.hook}"`);
    if (idea.score?.failed.length || idea.score?.unsure.length) lines.push(`    ${[idea.score.failed.length ? `fails ${idea.score.failed.join(", ")}` : null, idea.score.unsure.length ? `unsure on ${idea.score.unsure.join(", ")}` : null].filter(Boolean).join("; ")}`);
  }
  if (doc.note) lines.push("", doc.note);
  lines.push("", "change the pick: launchclip shoot pick <block> <id>,<id>,…", 'then: launchclip shoot plan <block> --write --setups "<where you can film, the light, the camera, the microphone>"');
  return `${lines.join("\n")}\n`;
}

async function scriptFor(idea, doc, { client, seconds }) {
  const prompt = [`A ${idea.format} video: ${idea.title}.`, `Open on this hook, word for word: ${idea.hook}`, `The angle: ${idea.angle}`, `Theme of the series it belongs to: ${doc.theme}.`, doc.brand ? `Who it is from and for: ${doc.brand}` : null,
    idea.kind === "filmed" ? "One person says it to camera, in the first person, in sentences that are easy to say aloud in one breath." : "A voiceover over graphics: no presenter is seen."].filter(Boolean).join("\n");
  const base = { client, prompt, rules: doc.rules ?? null, duration: seconds, plan: { format: idea.format } };
  let script = await writeScript(base);
  let check = checkScript({ narration: script.narration, points: script.points, duration: seconds, brief: { prompt, notes: [], assets: [] }, format: script.plan.format, goal: script.plan.goal, awareness: script.plan.awareness, pace: script.plan.pace });
  if (!check.ok) {
    // One repair pass, as make does.
    script = await writeScript({ ...base, angle: script.angle, repair: { previous: script.narration, errors: check.errors } });
    check = checkScript({ narration: script.narration, points: script.points, duration: seconds, brief: { prompt, notes: [], assets: [] }, format: script.plan.format, goal: script.plan.goal, awareness: script.plan.awareness, pace: script.plan.pace });
  }
  return { script: script.narration.trim(), check: { ok: check.ok, errors: check.errors.map((error) => error.message ?? String(error)) } };
}

// The model names where each scene starts and ends by sentence number; the lines are cut from the script here, so they cannot drift from it.
function scenesFrom(video, sentences, given, warnings) {
  const ordered = (Array.isArray(given) ? given : []).filter((scene) => Number.isInteger(scene?.first) && Number.isInteger(scene?.last)).sort((a, b) => a.first - b.first);
  const scenes = [];
  let next = 1;
  for (const [index, scene] of ordered.entries()) {
    const last = index === ordered.length - 1 ? sentences.length : Math.min(sentences.length, Math.max(scene.last, next));
    if (next > sentences.length || last < next) continue;
    const lines = sentences.slice(next - 1, last).map((sentence) => sentence.text).join(" ");
    const said = ` ${spokenWords(lines).join(" ")} `;
    const broll = [];
    for (const request of Array.isArray(scene.broll) ? scene.broll : []) {
      const phrase = spokenWords(request?.under);
      if (phrase.length && phrase.length <= BROLL_PHRASE_WORDS && said.includes(` ${phrase.join(" ")} `)) broll.push({ what: request.what, why: request.why, under: request.under, source: request.source });
      else warnings.push(`${video.id} scene ${scenes.length + 1}: a B-roll request was dropped because its phrase "${request?.under ?? ""}" is not a short phrase said in the scene (${request?.what ?? "?"})`);
    }
    scenes.push({ id: `s${scenes.length + 1}`, setup: scene.setup ?? "", lines, cue: scene.cue, framing: scene.framing, shot: scene.shot, ...(broll.length ? { broll } : {}) });
    next = last + 1;
  }
  return scenes;
}

/**
 * Write the scripts of the picked ideas and the block's shoot plan.
 * options: {setups (where the person can film, in their own words), seconds (per video), model, again}.
 * adapters: {client, env, log}. → {plan, file, warnings, scripts: [{id, ok, errors}]}
 */
export async function writePlan(blockPath, options = {}, adapters = {}) {
  const block = path.resolve(blockPath);
  const doc = await readIdeas(block);
  const picked = doc.ideas.filter((idea) => idea.picked);
  if (!picked.length) throw new Error("no idea is picked: launchclip shoot pick <block> <id>,<id>,…");
  const file = path.join(block, PLAN_FILE);
  if (!options.again && await readFile(file, "utf8").then(() => true, () => false)) throw new Error(`${file} is already written; --again cuts the scenes anew from the scripts in ${IDEAS_FILE} (to have a script written again, delete its "script" there)`);
  const filmed = picked.filter((idea) => idea.kind === "filmed");
  if (filmed.length && !String(options.setups ?? "").trim()) throw new Error('say where you can film: --setups "my desk by the window, phone on a tripod, clip-on microphone; the yard gate, handheld"');
  const seconds = Number(options.seconds ?? IDEAS_DEFAULT.SECONDS);
  if (!(seconds >= 10 && seconds <= 180)) throw new Error("--duration is the seconds each video runs, 10 to 180");
  const client = modelClient(options, adapters);
  const log = adapters.log ?? (() => {});

  // Scripts first, kept in ideas.json: a run that stops is picked up where it left off.
  for (const idea of picked) {
    if (idea.script) continue;
    log(`script: ${idea.id}`);
    Object.assign(idea, await scriptFor(idea, doc, { client, seconds }));
    await writeIdeas(block, doc);
  }

  const videos = picked.map((idea) => ({ id: idea.id, title: idea.title, kind: idea.kind, format: idea.format, hook: idea.hook, script: idea.script, ...(idea.score ? { score: idea.score } : {}) }));
  const warnings = [];
  let setups = [];
  if (filmed.length) {
    const numbered = Object.fromEntries(filmed.map((idea) => [idea.id, splitSentences(idea.script)]));
    const ask = (problems) => client.runStructured({
      schemaName: "launchclip_shoot_plan",
      instructions: [
        "You are the director of one filming session. Several short videos are filmed in a single sitting by one person with the equipment they describe. Plan it.",
        "setups: the places to film, from the person's own description and nothing else: id (lower-case, a word), where, lighting, camera (position and orientation), audio. Use as few setups as the videos need; most scenes belong in the main one. Move a scene to another setup only when the place itself shows what is being said.",
        "For each video, cut its numbered sentences into scenes: a scene is a run of consecutive sentences said in one take (first and last are sentence numbers, 1-based). Every sentence belongs to exactly one scene, in order. A scene is one to four sentences: short enough to say without a slip.",
        `For each scene give: setup (a setup id), cue (how to say it: pace, energy, a gesture; specific to these words), framing (where the person sits in the frame and where they look), shot (${SHOT_SIZES.join(", ")}), and broll: the pictures and graphics over the scene. At most one request to film or find, only where a picture would prove or show what is said; and one "draw" request for every list, number, step or comparison the scene says, so the storyboard shows the video's graphics before anything is filmed. Each request: what (what to capture), why, under (the three to eight words the picture plays under, copied exactly from the scene's sentences), source (${BROLL_SOURCES.join(", ")}: film only when the person can shoot it in the places described; draw for numbers, diagrams and comparisons; library otherwise).`,
        "Vary the shot size and framing across a video's scenes so the cut between them reads as intended, not as a jump."
      ].join("\n"),
      input: [`Where the person can film, in their words:\n${String(options.setups).trim()}`, ...filmed.map((idea) => `\nVideo ${idea.id}: ${idea.title} (${idea.format})\n${numbered[idea.id].map((sentence, index) => `${index + 1}. ${sentence.text}`).join("\n")}`), problems ? `\nYour last plan had these problems; fix every one:\n${problems.map((line) => `- ${line}`).join("\n")}` : ""].join("\n"),
      schema: { type: "object", additionalProperties: false, required: ["setups", "videos"], properties: {
        setups: { type: "array", minItems: 1, items: { type: "object", additionalProperties: false, required: ["id", "where", "lighting", "camera", "audio"], properties: { id: { type: "string" }, where: { type: "string" }, lighting: { type: "string" }, camera: { type: "string" }, audio: { type: "string" } } } },
        videos: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "scenes"], properties: { id: { type: "string" }, scenes: { type: "array", minItems: 1, items: { type: "object", additionalProperties: false, required: ["setup", "first", "last", "cue", "framing", "shot", "broll"], properties: { setup: { type: "string" }, first: { type: "integer" }, last: { type: "integer" }, cue: { type: "string" }, framing: { type: "string" }, shot: { type: "string", enum: [...SHOT_SIZES] }, broll: { type: "array", items: { type: "object", additionalProperties: false, required: ["what", "why", "under", "source"], properties: { what: { type: "string" }, why: { type: "string" }, under: { type: "string" }, source: { type: "string", enum: [...BROLL_SOURCES] } } } } } } } } } }
      } },
      maxOutputTokens: 8000
    });
    const build = (value) => {
      warnings.length = 0;
      // A setup is a label on a sheet, not a sentence.
      const label = (text) => String(text ?? "").trim().replace(/\.$/, "");
      setups = (value?.setups ?? []).map((setup) => ({ id: slug(setup.id), where: label(setup.where), lighting: label(setup.lighting), camera: label(setup.camera), audio: label(setup.audio) }));
      for (const video of videos.filter((entry) => entry.kind === "filmed")) video.scenes = scenesFrom(video, numbered[video.id], value?.videos?.find((entry) => entry.id === video.id)?.scenes?.map((scene) => ({ ...scene, setup: slug(scene.setup) })), warnings);
      setups = setups.filter((setup) => videos.some((video) => video.scenes?.some((scene) => scene.setup === setup.id)));
      return validatePlan({ schema: SHOOT_PLAN_SCHEMA, title: doc.theme, theme: doc.theme, ...(options.aspect ? { aspect: options.aspect } : {}), ...(doc.brand ? { brand: doc.brand } : {}), setups, videos });
    };
    log("plan: cutting the filmed scripts into scenes");
    let result = build((await ask(null)).value);
    if (result.errors.length) {
      log(`plan: ${result.errors.length} problem(s); one repair pass`);
      result = build((await ask(result.errors)).value);
    }
    if (result.errors.length) {
      const draft = path.join(block, "shoot-plan.draft.json");
      await writeFileAtomic(draft, `${JSON.stringify({ schema: SHOOT_PLAN_SCHEMA, title: doc.theme, setups, videos }, null, 2)}\n`);
      throw new Error(`the plan still has ${result.errors.length} problem(s) after a repair pass; the draft is in ${draft} to fix by hand and save as ${PLAN_FILE}:\n${result.errors.map((error) => `  - ${error}`).join("\n")}`);
    }
  }
  const { plan, errors } = validatePlan({ schema: SHOOT_PLAN_SCHEMA, title: doc.theme, theme: doc.theme, ...(options.aspect ? { aspect: options.aspect } : {}), ...(doc.brand ? { brand: doc.brand } : {}), setups, videos });
  if (errors.length) throw new Error(`the plan cannot be filmed:\n${errors.map((error) => `  - ${error}`).join("\n")}`);
  await writeFileAtomic(file, `${JSON.stringify(plan, null, 2)}\n`);
  return { plan, file, warnings, scripts: picked.map((idea) => ({ id: idea.id, ok: idea.check?.ok ?? true, errors: idea.check?.errors ?? [] })) };
}
