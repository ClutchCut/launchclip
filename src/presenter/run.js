// The generated presenter, end to end (docs/GENERATED_PRESENTER_RFC.md §4):
//
//   planPresenter  script + persona → takes, prompts and checks; calls nothing
//   runPresenter   voice (lipsync) → start frame → quote and budget → takes on
//                  fal → checks, retries → join → the recording and its words
//   layoutTakes    the reference route's Video 1 per take: the start frame moved by the phone rig
//   recordTake     the skill path: a take the agent made with its own tool
//   joinTakes      accepted takes → presenter/recording.mp4 + words.json
//
// The recording is written where a filmed one goes for the talking-head path
// (launchclip align <workspace> --media presenter/recording.mp4 --words
// presenter/words.json), with PRESENTER.json saying it is generated, by whom
// and how, so finish and the uploader can label it.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import { MAX_ATTEMPTS, appendLedger, checkBudget, nextAttempt, readLedger, spendGate, spentTotal } from "../generate/ledger.js";
import { checkTake, describeDiff, probeMedia, wordDiff } from "./checks.js";
import { loadPersona, resolveSet } from "./persona.js";
import { keyframePrompt, takePrompt, voicedRoute } from "./prompt.js";
import { CAMERA_MODES, RIG_VERSION, renderRig, rigParams } from "./rig.js";
import { DEFAULT_MAX_TAKE_SECONDS, lintScript, splitTakes } from "./script.js";

const run = promisify(execFile);

export const PRESENTER_DIR = "presenter";
export const PLAN_FILE = path.join(PRESENTER_DIR, "PLAN.json");
export const MANIFEST_FILE = "PRESENTER.json";
export const PRESENTER_SCHEMA = "launchclip.presenter.v1";
export const DISCLOSURE = Object.freeze({
  ai_generated: true,
  label: "AI-generated presenter",
  // What to switch on at upload; platforms require it for realistic generated people.
  platforms: Object.freeze({
    tiktok: "turn on the AI-generated content label",
    instagram: "add the AI info label",
    youtube: "answer yes to altered or synthetic content",
    facebook: "add the AI info label"
  })
});
const POLL_MS = 5000;
const OUTPUT = Object.freeze({ width: 1080, height: 1920, fps: 30, sampleRate: 48000 });

const shotId = (take) => `presenter-${take.id}`;

/** Read the script from a file path or take it as text. */
export async function readScript(value) {
  if (typeof value !== "string" || !value.trim()) throw new Error("presenter needs --script <file or \"text\">");
  return existsSync(value) ? (await readFile(value, "utf8")).trim() : value.trim();
}

/**
 * Plan the takes. Writes presenter/PLAN.json and presenter/prompts.md.
 * options: {script, persona: file, set?, route, maxTakeSeconds, aspect, model?}
 * → the plan; throws when the script fails its checks (lint errors) or a take cannot fit.
 */
export async function planPresenter(workspace, { script, persona: personaFile, set: setChoice = null, route = "lipsync", maxTakeSeconds = DEFAULT_MAX_TAKE_SECONDS, aspect = "9:16", camera = null } = {}) {
  if (camera != null && !CAMERA_MODES[camera]) throw new Error(`--camera is one of ${Object.keys(CAMERA_MODES).join(", ")}`);
  if (!personaFile) throw new Error("presenter needs --persona <persona.json> (launchclip presenter persona init makes one)");
  const persona = await loadPersona(personaFile);
  const text = await readScript(script);
  // Scenes: one set per paragraph of the script (--set armchair-night,car-yap,kitchen-counter).
  // A take never crosses a scene; each scene starts from its own keyframe.
  const choices = sceneChoices(setChoice ?? persona.set);
  const paragraphs = choices.length > 1 ? text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean) : [text];
  if (paragraphs.length !== choices.length) throw new Error(`${choices.length} sets were given (${choices.join(", ")}) but the script has ${paragraphs.length} paragraph(s): write one paragraph per scene, separated by a blank line`);
  const sets = await Promise.all(choices.map((choice) => resolveSet(choice)));
  const lint = lintScript(text, { generated: true });
  const errors = [...lint.errors];
  const voiceKey = persona.voice ? `${persona.voice.provider}:${persona.voice.voice_id ?? ""}` : "none";
  const scenes = [];
  const all = [];
  paragraphs.forEach((paragraph, index) => {
    const { takes, problems } = splitTakes(paragraph, { maxSeconds: Number(maxTakeSeconds) || DEFAULT_MAX_TAKE_SECONDS });
    errors.push(...problems.map((problem) => (paragraphs.length > 1 ? `scene ${index + 1}: ${problem}` : problem)));
    const set = sets[index];
    const keyframe = persona.keyframes[set.id] ?? null;
    scenes.push({ id: `s${index + 1}`, set, start_frame: keyframe ?? persona.identity_image, start_frame_kind: keyframe ? "keyframe" : "identity-image" });
    for (const take of takes) all.push({ ...take, scene: `s${index + 1}` });
  });
  if (errors.length) throw new Error(`the script cannot be used for a generated presenter:\n- ${errors.join("\n- ")}`);
  // Ids and roles run across the whole video: one hook, one close.
  all.forEach((take, index) => { take.id = `t${index + 1}`; take.role = all.length === 1 ? "single" : index === 0 ? "hook" : index === all.length - 1 ? "close" : "body"; });
  const planned = all.map((take) => {
    const scene = scenes.find((entry) => entry.id === take.scene);
    // The reference route's camera: --camera, else the set's, else a phone held in the hand.
    if (route === "reference") take.camera = camera ?? scene.set.camera ?? "selfie-handheld";
    const { prompt, negative, hash } = takePrompt({ persona, set: scene.set, take, route, aspect });
    // What the take depends on: its prompt, its words, the voice, the start frame (and on the reference route, the camera and its rig).
    const parts = [hash, take.text, voicedRoute(route) ? voiceKey : null, scene.start_frame];
    if (route === "reference") parts.push(take.camera, RIG_VERSION, persona.sheet ?? null);
    const takeHash = `sha256:${createHash("sha256").update(JSON.stringify(parts)).digest("hex")}`;
    const { scene: _scene, ...rest } = take;
    return { ...rest, ...(scenes.length > 1 ? { scene: scene.id, set: scene.set.id } : {}), start_frame: scene.start_frame, prompt, negative, prompt_hash: hash, take_hash: takeHash };
  });
  const [first] = scenes;
  const plan = {
    schema: "launchclip.presenter-plan.v1",
    persona: { id: persona.id, file: path.resolve(personaFile), identity_rights: persona.identity_rights, identity_image: persona.identity_image, ...(persona.sheet ? { sheet: persona.sheet } : {}), voice: persona.voice ?? null },
    set: first.set,
    ...(scenes.length > 1 ? { scenes: scenes.map((scene) => ({ id: scene.id, set: scene.set.id, start_frame: scene.start_frame, start_frame_kind: scene.start_frame_kind, takes: planned.filter((take) => take.scene === scene.id).map((take) => take.id) })) } : {}),
    route,
    aspect,
    start_frame: first.start_frame,
    start_frame_kind: first.start_frame_kind,
    keyframe_prompt: keyframePrompt({ persona, set: first.set, aspect }),
    script: text,
    takes: planned,
    seconds: Math.round(planned.reduce((sum, take) => sum + take.seconds, 0) * 10) / 10,
    warnings: [...lint.warnings, ...scenes.filter((scene) => scene.start_frame_kind !== "keyframe").map((scene) => `no keyframe for set ${scene.set.id}: the identity image is the start frame, so the set comes only from the prompt. Make one with presenter keyframe --set ${scene.set.id} for a steadier first frame`)]
  };
  await mkdir(path.join(workspace, PRESENTER_DIR), { recursive: true });
  await writeFile(path.join(workspace, PLAN_FILE), `${JSON.stringify(plan, null, 2)}\n`);
  await writeFile(path.join(workspace, PRESENTER_DIR, "prompts.md"), promptsMarkdown(plan));
  return plan;
}

/** --set: a preset id, an inline {scene, framing, light}, or several preset ids (comma-separated or a list), one per scene. */
function sceneChoices(choice) {
  if (Array.isArray(choice)) return choice.length ? choice : [null];
  if (typeof choice === "string" && choice.includes(",")) return choice.split(",").map((id) => id.trim()).filter(Boolean);
  return [choice];
}

export function promptsMarkdown(plan) {
  const where = plan.scenes ? plan.scenes.map((scene) => scene.set).join(", ") : plan.set.id;
  const frames = plan.scenes ? plan.scenes.map((scene) => `Start frame (${scene.id}, ${scene.set}): ${scene.start_frame}`) : [`Start frame: ${plan.start_frame}`];
  const lines = [`# Presenter prompts: ${plan.persona.id} on ${where} (${plan.route})`, "", ...frames, `Identity rights: ${plan.persona.identity_rights}`, ""];
  if (plan.warnings.length) lines.push("Warnings:", ...plan.warnings.map((warning) => `- ${warning}`), "");
  lines.push("## Keyframe (still) prompt", "", "```text", plan.keyframe_prompt, "```", "");
  for (const take of plan.takes) {
    lines.push(`## ${take.id} (${take.role}${take.set ? `, ${take.set}` : ""}, about ${take.seconds} s, ${take.words} words)`, "", `> ${take.text}`, "", "```text", take.prompt, "```", "", `Negative: ${take.negative}`, "");
  }
  return `${lines.join("\n")}\n`;
}

async function readPlan(workspace) {
  const file = path.join(workspace, PLAN_FILE);
  if (!existsSync(file)) throw new Error(`no presenter plan in ${workspace}: run launchclip presenter plan first`);
  return JSON.parse(await readFile(file, "utf8"));
}

/** The accepted ledger line for a take's current hash whose file is still there, or null. */
// A lipsync take is only reused with the very audio its lips were made to (audio_sha).
// A take rejected on a later look (recheck) is not reused.
async function acceptedTake(workspace, take, audioSha = null) {
  for (const entry of (await readLedger(workspace)).reverse()) {
    if (entry.shot !== shotId(take) || entry.step !== "presenter" || entry.brief_hash !== take.take_hash) continue;
    if (entry.verdict === "rejected" && entry.recheck) return null;
    if (entry.verdict === "accepted" && (audioSha == null || entry.audio_sha === audioSha) && entry.file && existsSync(path.resolve(workspace, entry.file))) return entry;
  }
  return null;
}

/**
 * A take made before its look was checked (no judge then) is looked at now, before it is reused:
 * a pass is kept with the look on record, a fail is logged as rejected (costing nothing) and made again.
 */
async function recheckLook(workspace, { take, plan, entry, look, say }) {
  const status = entry.checks?.find((check) => check.id === "look")?.status;
  if (!look || status === "pass") return entry;
  const file = path.resolve(workspace, entry.file);
  const media = await probeMedia(file);
  const seen = await look({ file, duration: media.duration, identityImage: plan.persona.identity_image }).catch((error) => ({ error: String(error?.message ?? error).slice(0, 160) }));
  // A look that could not run changes nothing: the take is reused as it was.
  if (seen.error) { say(`${take.id}: the look check could not run (${seen.error}); reused, look not checked`); return entry; }
  const lookCheck = { id: "look", status: seen.ok ? "pass" : "fail", detail: seen.ok ? "same person, no text, hands and face clean" : (seen.problems ?? []).join("; ") || "the vision check failed it" };
  const checks = [...(entry.checks ?? []).filter((check) => check.id !== "look"), lookCheck];
  const { ts: _ts, seconds: _seconds, ...kept } = entry;
  const next = await appendLedger(workspace, { ...kept, cost: { amount: 0, unit: entry.cost?.unit ?? "usd" }, recheck: true, checks, verdict: seen.ok ? "accepted" : "rejected", ...(seen.ok ? {} : { reason: `look: ${lookCheck.detail}` }) });
  say(`${take.id}: made earlier without a look check; looked now: ${seen.ok ? "pass, reused" : `fail (${lookCheck.detail}), made again`}`);
  return seen.ok ? next : null;
}

const audioFiles = (workspace, take) => ({ wav: path.join(workspace, PRESENTER_DIR, "audio", `${take.id}.wav`), meta: path.join(workspace, PRESENTER_DIR, "audio", `${take.id}.json`) });

/** The kept voice for a take ({file, words, duration, sha}) when its text and voice still match, else null. */
export async function keptVoice(workspace, take, voiceKey) {
  const { wav, meta } = audioFiles(workspace, take);
  if (!existsSync(wav) || !existsSync(meta)) return null;
  const kept = JSON.parse(await readFile(meta, "utf8"));
  if (kept.text !== take.text || kept.voice !== voiceKey) return null;
  const sha = sha256(await readFile(wav));
  return sha === kept.sha ? { file: wav, words: kept.words, duration: kept.duration, sha } : null;
}

/**
 * The lipsync route's first step, also `presenter voice` on the skill path: each take read by the
 * persona's voice into presenter/audio/<take>.wav with its word timings (<take>.json). A take whose
 * text and voice have not changed keeps its file (a voice is paid for once, and a made take keeps
 * the audio its lips match). → Map(take id → {file, words, duration, sha})
 */
export async function voiceTakes(workspace, { plan = null, voice, notice = () => {} } = {}) {
  plan ??= await readPlan(workspace);
  if (!voice) throw new Error("the lipsync route needs a voice: set voice.provider in the persona (fal, elevenlabs, kokoro) or pass --voice");
  const voiceKey = plan.persona.voice ? `${plan.persona.voice.provider}:${plan.persona.voice.voice_id ?? ""}` : String(voice.name ?? "voice");
  const audio = new Map();
  let billed = false;
  for (const take of plan.takes) {
    let made = await keptVoice(workspace, take, voiceKey);
    if (made) notice(`presenter: ${take.id}: voice kept (${made.duration} s)`);
    else {
      if (voice.name === "elevenlabs" && !billed) { notice("presenter: the voice is billed by ElevenLabs on its own plan, outside the fal quote"); billed = true; }
      const { wav, meta } = audioFiles(workspace, take);
      await mkdir(path.dirname(wav), { recursive: true });
      const out = await voice.synthesize({ text: take.text, voice: plan.persona.voice?.voice_id, outFile: wav });
      const duration = Math.round(out.duration * 1000) / 1000;
      const words = (out.words ?? []).map((word) => ({ word: word.text ?? word.word, start: word.start, end: word.end }));
      made = { file: wav, words, duration, sha: sha256(await readFile(wav)) };
      await writeFile(meta, `${JSON.stringify({ text: take.text, voice: voiceKey, duration, words, sha: made.sha }, null, 2)}\n`);
      notice(`presenter: ${take.id}: voice ${duration} s`);
    }
    take.audio_seconds = made.duration;
    audio.set(take.id, made);
  }
  return audio;
}

async function keptVoiceAny(workspace, take) {
  const { meta } = audioFiles(workspace, take);
  if (!existsSync(meta)) return null;
  return keptVoice(workspace, take, JSON.parse(await readFile(meta, "utf8")).voice);
}

function sha256(buffer) {
  return `sha256:${createHash("sha256").update(buffer).digest("hex")}`;
}

/**
 * Generate the takes. options: {plan options…, provider (createFalPresenter result), voice (voice provider),
 * budget: {usd}, daily, maxCalls, approve(quote) → bool, tier, transcribe(file) → words|null,
 * look({file, duration, identityImage}) → {ok, problems} | null, pollMs, notice, align}
 * → the manifest (also written to PRESENTER.json)
 */
export async function runPresenter(workspace, options = {}) {
  const { provider, voice = null, budget = null, daily = null, maxCalls = null, approve = null, tier = "final", transcribe = null, look = null, pollMs = POLL_MS, notice = () => {} } = options;
  if (!provider) throw new Error("presenter make needs a provider (--model <fal endpoint>)");
  const say = (line) => notice(`presenter: ${line}`);
  const plan = await planPresenter(workspace, options);
  for (const warning of plan.warnings) say(`warning: ${warning}`);
  if (plan.route !== provider.route) throw new Error(`the plan's route is ${plan.route} but the provider was made for ${provider.route}`);

  // 1. Voice first (lipsync, reference): one audio file per take, with word timings; kept and reused.
  const audio = voicedRoute(plan.route) ? await voiceTakes(workspace, { plan, voice, notice }) : new Map();
  // The reference route's Video 1 per take (free, kept while the take and its voice are unchanged).
  const rigs = plan.route === "reference" ? await layoutTakes(workspace, { plan, audio, notice }) : new Map();

  // 2. Quote what is left to make, then the budget or a yes.
  const todo = [];
  const reused = new Map();
  for (const take of plan.takes) {
    const found = await acceptedTake(workspace, take, audio.get(take.id)?.sha ?? null);
    const done = found ? await recheckLook(workspace, { take, plan, entry: found, look, say }) : null;
    if (done) reused.set(take.id, done); else todo.push(take);
  }
  if (reused.size) say(`${reused.size} take(s) already made for this plan, reused`);
  let limit = budget && Object.keys(budget).length ? { ...budget } : null;
  if (todo.length) {
    const quotes = await Promise.all(todo.map((take) => provider.quote(take, tier)));
    const priced = quotes.every((quote) => quote.amount != null);
    const total = Math.round(quotes.reduce((sum, quote) => sum + (quote.amount ?? 0), 0) * 10000) / 10000;
    const cap = Math.round(total * MAX_ATTEMPTS * 10000) / 10000;
    const text = priced ? `${total} usd for ${todo.length} take(s) on ${provider.model}; at most ${cap} usd if every take needs all ${MAX_ATTEMPTS} attempts` : `${todo.length} take(s) on ${provider.model}, price unknown`;
    if (priced) {
      const fits = limit ? checkBudget({ quote: { usd: total }, budget: limit, spent: await spentTotal(workspace) }) : null;
      if (!fits?.ok) {
        // A yes agrees to the cap stated in the quote, retries included.
        if (approve && (await approve(text))) limit = { usd: Math.round((((await spentTotal(workspace)).usd ?? 0) + cap) * 10000) / 10000 };
        else throw new Error(`quote: ${text}; refused: ${fits ? fits.reasons.join("; ") : "pass --budget <n>usd (the most you agree to spend), or run in a terminal to be asked"}`);
      } else say(`quote: ${text}; within the budget`);
    } else if (!(maxCalls > 0)) throw new Error(`quote: ${text}; refused: the provider gives no price, so pass --max-generations <n> to cap paid calls`);
    else say(`quote: ${text}; capped at ${maxCalls} call(s)`);
  }

  // 3. The takes: generate, check, retry.
  const results = [];
  let halted = null;
  for (const take of plan.takes) {
    if (halted) { results.push({ take, entry: null, reason: halted }); continue; }
    if (reused.has(take.id)) { results.push({ take, entry: reused.get(take.id) }); continue; }
    let accepted = null;
    let lastReason = null;
    while (!accepted) {
      const attempt = await nextAttempt(workspace, shotId(take), "presenter", provider.model);
      if (!attempt) break;
      const quote = await provider.quote(take, tier);
      const gate = await spendGate({ project: workspace, provider: provider.id, quote, budget: limit ?? {}, daily, maxCalls });
      if (!gate.ok) { lastReason = gate.reasons.join("; "); say(`${take.id}: stopped, ${lastReason}`); break; }
      const base = { shot: shotId(take), step: "presenter", tier, provider: provider.id, model: provider.model, asked_model: provider.model, attempt, brief_hash: take.take_hash, ...(audio.get(take.id) ? { audio_sha: audio.get(take.id).sha } : {}), route: plan.route, cost: quote.amount != null ? { amount: quote.amount, unit: quote.unit } : { amount: 0, unit: quote.unit }, ...(quote.amount == null ? { cost_unknown: true } : {}) };
      const started = Date.now();
      let made;
      let submitted = false;
      try {
        const reference = rigs.get(take.id) ? { video: rigs.get(take.id).file, images: referenceImages(plan) } : null;
        const job = await provider.submit(take, tier, { startFrame: take.start_frame ?? plan.start_frame, audio: audio.get(take.id)?.file ?? null, reference });
        submitted = true;
        say(`${take.id}: attempt ${attempt} submitted`);
        for (;;) {
          const status = await provider.poll(job);
          if (status.state === "done") break;
          if (status.state === "failed") throw new Error(status.error ?? "the provider failed the job");
          await sleep(pollMs);
        }
        made = await provider.fetch(job, path.join(workspace, PRESENTER_DIR, "takes", take.id));
      } catch (error) {
        lastReason = String(error?.message ?? error).slice(0, 300);
        // A request the provider refused was never run, so it cost nothing; a job it took is counted at its quote.
        await appendLedger(workspace, { ...base, ...(submitted ? {} : { cost: { amount: 0, unit: base.cost.unit }, cost_unknown: undefined, not_submitted: true }), verdict: "failed", reason: lastReason, seconds: secondsSince(started) });
        say(`${take.id}: attempt ${attempt} failed (${lastReason.split("\n")[0]})`);
        // The account itself was refused (no balance, a bad or locked key): another attempt would be refused too.
        if (!submitted && ACCOUNT_REFUSED.test(lastReason)) { halted = lastReason; say(`${take.id}: stopped, the provider refused the account; fix it and run again (takes already made are kept)`); break; }
        continue;
      }
      const verdict = await judgeTake(workspace, { take, plan, file: made.file, audio: audio.get(take.id) ?? null, transcribe, look });
      const entry = await appendLedger(workspace, { ...base, model: made.model ?? provider.model, seed: made.seed ?? null, licence: made.licence ?? null, file: path.relative(workspace, made.file), seconds: secondsSince(started), verdict: verdict.ok ? "accepted" : "rejected", ...(verdict.ok ? {} : { reason: failures(verdict) }), checks: verdict.checks, ...(verdict.transcript ? { transcript: verdict.transcript } : {}) });
      say(`${take.id}: attempt ${attempt} ${verdict.ok ? "accepted" : `rejected (${failures(verdict)})`}`);
      if (verdict.ok) accepted = entry; else lastReason = failures(verdict);
    }
    results.push({ take, entry: accepted, reason: accepted ? null : lastReason ?? `${MAX_ATTEMPTS} attempts used` });
  }

  const missing = results.filter((result) => !result.entry);
  if (missing.length) {
    const manifest = await writeManifest(workspace, plan, results, { status: "failed", audio });
    say(`not every take passed (${missing.map((result) => `${result.take.id}: ${result.reason}`).join("; ")}); the video can fall back to a version without a presenter`);
    return manifest;
  }
  const joined = await joinTakes(workspace, { plan, results, audio });
  const manifest = await writeManifest(workspace, plan, results, { status: "ready", audio, joined });
  say(`recording: ${joined.recording} (${joined.duration} s), words: ${joined.words}`);
  if (options.align) {
    const { alignRecording } = await import("../talking_head.js");
    manifest.align = await alignRecording(workspace, { media: path.join(workspace, joined.recording), words: path.join(workspace, joined.words) });
    manifest.next = `launchclip presenter captions ${workspace}`;
    await writeFile(path.join(workspace, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
  }
  return manifest;
}

/** The reference images, in the order the reference prompt names them: the sheet (Image 1) when there is one, then the portrait. */
const referenceImages = (plan) => [plan.persona.sheet, plan.persona.identity_image].filter(Boolean);

/**
 * The reference route's Video 1 for each take: its start frame moved by the phone rig for its camera
 * mode, as long as its voice rounded up to a whole second (presenter/rig/<take>.mp4, with the rig's
 * numbers in <take>.json). Free; a clip whose take, voice length and rig are unchanged is kept.
 * Also `presenter layout` on the skill path. → Map(take id → {file, seconds, camera})
 */
export async function layoutTakes(workspace, { plan = null, audio = null, notice = () => {} } = {}) {
  plan ??= await readPlan(workspace);
  if (plan.route !== "reference") throw new Error("presenter layout is for the reference route (--route reference)");
  const rigs = new Map();
  for (const take of plan.takes) {
    const voiced = audio?.get(take.id) ?? (await keptVoiceAny(workspace, take));
    if (!voiced) throw new Error(`take ${take.id} has no voice yet: run launchclip presenter voice ${workspace} first (the reference clip is as long as the voice)`);
    const seconds = Math.max(2, Math.ceil(voiced.duration));
    const file = path.join(workspace, PRESENTER_DIR, "rig", `${take.id}.mp4`);
    const meta = file.replace(/\.mp4$/, ".json");
    const params = rigParams({ mode: take.camera, seed: take.take_hash, seconds });
    const key = JSON.stringify({ params, seconds, still: take.start_frame ?? plan.start_frame });
    const kept = existsSync(file) && existsSync(meta) ? JSON.parse(await readFile(meta, "utf8")) : null;
    if (kept?.key !== key) {
      await renderRig({ still: take.start_frame ?? plan.start_frame, out: file, seconds, params });
      await writeFile(meta, `${JSON.stringify({ key, camera: take.camera, seconds, params }, null, 2)}\n`);
      notice(`presenter: ${take.id}: reference clip ${seconds} s, ${take.camera}`);
    }
    rigs.set(take.id, { file, seconds, camera: take.camera });
  }
  return rigs;
}

// 401 unauthorised, 402 payment required, 403 forbidden (fal: "User is locked. Reason: Exhausted balance").
const ACCOUNT_REFUSED = /\((401|402|403)\)|exhausted balance|insufficient (balance|credit|funds)/i;

/** Probe, transcribe and look at one take → {ok, checks, transcript} */
export async function judgeTake(workspace, { take, plan, file, audio = null, transcribe = null, look = null }) {
  const media = await probeMedia(file);
  // A transcriber that fails leaves the words check "not-checked", never "pass".
  const transcript = transcribe ? await transcribe(file).catch(() => null) : null;
  // A look check that could not run is "not-checked": it neither passes nor fails (and so never pays for a retake).
  const seen = look ? await look({ file, duration: media.duration, identityImage: plan.persona.identity_image }).catch((error) => ({ error: String(error?.message ?? error).slice(0, 160) })) : null;
  const verdict = checkTake({ take, route: plan.route, media, audioSeconds: audio?.duration ?? take.audio_seconds ?? null, transcript, look: seen, aspect: plan.aspect });
  return { ...verdict, media, transcript: transcript?.map((word) => ({ word: word.word ?? word.text, start: word.start, end: word.end })) ?? null };
}

const failures = (verdict) => verdict.checks.filter((check) => check.status === "fail").map((check) => `${check.id}: ${check.detail}`).join("; ");

/**
 * The skill path: hand in a take the agent made with its own tool.
 * options: {take: "t1", file, madeWith, licence, cost: "1.05usd"|null, transcribe, look}
 */
export async function recordTake(workspace, { take: id, file, madeWith, licence, cost = null, transcribe = null, look = null } = {}) {
  const plan = await readPlan(workspace);
  const take = plan.takes.find((entry) => entry.id === id);
  if (!take) throw new Error(`no take ${id} in the plan; takes: ${plan.takes.map((entry) => entry.id).join(", ")}`);
  if (!file || !existsSync(file)) throw new Error(`presenter record needs --file <take.mp4> that exists`);
  if (!madeWith || !licence) throw new Error("presenter record needs --made-with <tool/model> and --licence <text>");
  const attempt = await nextAttempt(workspace, shotId(take), "presenter", madeWith);
  if (!attempt) throw new Error(`take ${id} has used its ${MAX_ATTEMPTS} attempts with ${madeWith}`);
  const dir = path.join(workspace, PRESENTER_DIR, "takes", take.id);
  await mkdir(dir, { recursive: true });
  const kept = path.join(dir, `agent-${attempt}${path.extname(file) || ".mp4"}`);
  await copyFile(file, kept);
  const audio = voicedRoute(plan.route) ? await keptVoiceAny(workspace, take) : null;
  if (voicedRoute(plan.route) && !audio) throw new Error(`take ${id} has no voice yet: run launchclip presenter voice ${workspace} first, and make the take from presenter/audio/${take.id}.wav`);
  const verdict = await judgeTake(workspace, { take, plan, file: kept, audio, transcribe, look });
  const parsed = parseCost(cost);
  const entry = await appendLedger(workspace, { shot: shotId(take), step: "presenter", tier: "final", provider: "agent", model: madeWith, asked_model: madeWith, attempt, brief_hash: take.take_hash, ...(audio ? { audio_sha: audio.sha } : {}), route: plan.route, cost: parsed ?? { amount: 0, unit: "usd" }, ...(parsed ? {} : { cost_unknown: true }), licence, file: path.relative(workspace, kept), verdict: verdict.ok ? "accepted" : "rejected", ...(verdict.ok ? {} : { reason: failures(verdict) }), checks: verdict.checks, ...(verdict.transcript ? { transcript: verdict.transcript } : {}) });
  return { entry, checks: verdict.checks, ok: verdict.ok };
}

function parseCost(value) {
  if (value == null || value === "") return null;
  const match = /^(\d+(?:\.\d+)?)\s*(usd|credits)?$/i.exec(String(value).trim());
  if (!match) throw new Error(`--cost is <n>usd or <n>credits, got ${value}`);
  return { amount: Number(match[1]), unit: (match[2] ?? "usd").toLowerCase() };
}

/**
 * Join accepted takes into presenter/recording.mp4 (1080×1920, 30 fps, 48 kHz)
 * and presenter/words.json. Called by runPresenter, or on its own after the
 * skill path (presenter join). Lipsync takes keep the clean voice file as their
 * sound; native takes are trimmed to their speech when a transcript is known.
 */
export async function joinTakes(workspace, { plan = null, results = null, audio = null } = {}) {
  plan ??= await readPlan(workspace);
  if (!results) {
    results = [];
    for (const take of plan.takes) {
      const kept = voicedRoute(plan.route) ? await keptVoiceAny(workspace, take) : null;
      if (kept) (audio ??= new Map()).set(take.id, kept);
      const entry = await acceptedTake(workspace, take, kept?.sha ?? null);
      if (!entry) throw new Error(`take ${take.id} has no accepted file for the current plan; make or record it first`);
      results.push({ take, entry });
    }
  }
  const segments = [];
  const words = [];
  let offset = 0;
  for (const { take, entry } of results) {
    const file = path.resolve(workspace, entry.file);
    const media = await probeMedia(file);
    const voiceFile = voicedRoute(plan.route) ? (audio?.get(take.id)?.file ?? path.join(workspace, PRESENTER_DIR, "audio", `${take.id}.wav`)) : null;
    let from = 0;
    let to = media.duration;
    let takeWords = [];
    let delay = 0;
    if (voiceFile && existsSync(voiceFile)) {
      const made = audio?.get(take.id) ?? (await keptVoiceAny(workspace, take));
      const voiceSeconds = made?.duration ?? (await probeMedia(voiceFile)).duration;
      // A reference take plays the line itself, a little late (70 ms in phase 0): the clean voice is laid on with the same delay, so it meets the lips.
      if (plan.route === "reference" && media.audio) delay = await voiceLag(file, voiceFile);
      to = Math.min(media.duration, voiceSeconds + delay);
      takeWords = (made?.words ?? []).map((word) => ({ word: word.text ?? word.word, start: word.start + delay, end: word.end + delay }));
    } else if (entry.transcript?.length) {
      from = Math.max(0, entry.transcript[0].start - 0.15);
      to = Math.min(media.duration, entry.transcript.at(-1).end + 0.35);
      takeWords = entry.transcript.map((word) => ({ word: word.word, start: word.start - from, end: word.end - from }));
    }
    if (!takeWords.length) takeWords = spreadWords(take.text, 0, to - from);
    for (const word of takeWords) words.push({ word: word.word, start: round3(word.start + offset), end: round3(word.end + offset) });
    segments.push({ file, from, to, delay, voiceFile: voiceFile && existsSync(voiceFile) ? voiceFile : null, audio: media.audio });
    offset += to - from;
  }
  const out = path.join(workspace, PRESENTER_DIR, "recording.mp4");
  await concatSegments(segments, out);
  const wordsFile = path.join(workspace, PRESENTER_DIR, "words.json");
  await writeFile(wordsFile, `${JSON.stringify(words, null, 2)}\n`);
  return { recording: path.relative(workspace, out), words: path.relative(workspace, wordsFile), duration: round3(offset), takes: segments.length };
}

/**
 * How late a take's own sound runs against the voice file (seconds, 0 to 0.3): the lag that best
 * lines up their loudness, 10 ms at a time. 0 when the two do not match well (the model made its own sound).
 */
export async function voiceLag(takeFile, voiceFile) {
  const envelope = async (file) => {
    const { stdout } = await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", file, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], { encoding: "buffer", maxBuffer: 64 << 20 });
    const out = [];
    for (let at = 0; at + 160 <= stdout.length; at += 160) {
      let sum = 0;
      for (let i = at; i < at + 160; i += 2) sum += stdout.readInt16LE(i) ** 2;
      out.push(Math.sqrt(sum / 80));
    }
    return out;
  };
  const [take, voice] = await Promise.all([envelope(takeFile), envelope(voiceFile)]);
  let best = { lag: 0, score: -1 };
  for (let lag = 0; lag <= 30; lag++) {
    const score = correlation(voice, take.slice(lag));
    if (score > best.score) best = { lag, score };
  }
  return best.score >= 0.6 ? best.lag / 100 : 0;
}

function correlation(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 20) return 0;
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < n; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2; }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

// Without timings, spread the words evenly (captions still line up roughly; align re-times them).
function spreadWords(text, start, end) {
  const tokens = String(text).split(/\s+/).filter(Boolean);
  const slot = (end - start) / Math.max(1, tokens.length);
  return tokens.map((word, i) => ({ word, start: start + i * slot, end: start + (i + 0.85) * slot }));
}

async function concatSegments(segments, out) {
  const args = ["-hide_banner", "-loglevel", "error", "-y"];
  const filters = [];
  let input = 0;
  const labels = [];
  for (const [i, segment] of segments.entries()) {
    args.push("-i", segment.file);
    const video = input++;
    let sound = null;
    if (segment.voiceFile) { args.push("-i", segment.voiceFile); sound = input++; }
    const length = round3(segment.to - segment.from);
    filters.push(`[${video}:v]trim=start=${segment.from}:end=${segment.to},setpts=PTS-STARTPTS,scale=${OUTPUT.width}:${OUTPUT.height}:force_original_aspect_ratio=increase,crop=${OUTPUT.width}:${OUTPUT.height},fps=${OUTPUT.fps},setsar=1,format=yuv420p[v${i}]`);
    const delay = segment.delay > 0 ? `adelay=${Math.round(segment.delay * 1000)},` : "";
    if (sound != null) filters.push(`[${sound}:a]aresample=${OUTPUT.sampleRate},aformat=channel_layouts=mono,${delay}atrim=end=${length},asetpts=PTS-STARTPTS,apad=whole_dur=${length}[a${i}]`);
    else if (segment.audio) filters.push(`[${video}:a]atrim=start=${segment.from}:end=${segment.to},asetpts=PTS-STARTPTS,aresample=${OUTPUT.sampleRate},aformat=channel_layouts=mono,apad=whole_dur=${length}[a${i}]`);
    else filters.push(`anullsrc=r=${OUTPUT.sampleRate}:cl=mono,atrim=end=${length}[a${i}]`);
    labels.push(`[v${i}][a${i}]`);
  }
  filters.push(`${labels.join("")}concat=n=${segments.length}:v=1:a=1[v][a]`);
  args.push("-filter_complex", filters.join(";"), "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out);
  await mkdir(path.dirname(out), { recursive: true });
  await run("ffmpeg", args, { maxBuffer: 1024 * 1024 * 16 });
}

async function writeManifest(workspace, plan, results, { status, joined = null }) {
  const entries = results.map((result) => result.entry).filter(Boolean);
  const spend = {};
  for (const entry of (await readLedger(workspace)).filter((line) => line.step === "presenter")) {
    if (entry.cost?.unit) spend[entry.cost.unit] = Math.round(((spend[entry.cost.unit] ?? 0) + entry.cost.amount) * 10000) / 10000;
  }
  const manifest = {
    schema: PRESENTER_SCHEMA,
    status,
    persona: { id: plan.persona.id, identity_rights: plan.persona.identity_rights },
    set: plan.scenes ? plan.scenes.map((scene) => scene.set) : plan.set.id,
    route: plan.route,
    takes: results.map(({ take, entry, reason }) => ({ id: take.id, text: take.text, role: take.role, file: entry?.file ?? null, model: entry?.model ?? null, attempt: entry?.attempt ?? null, checks: entry?.checks ?? [], ...(entry ? {} : { reason: reason ?? null }) })),
    ...(joined ? { recording: joined.recording, words: joined.words, duration: joined.duration } : {}),
    source: { made_with: [...new Set(entries.map((entry) => `${entry.provider}:${entry.model}`))].join(", ") || null, licence: [...new Set(entries.map((entry) => entry.licence).filter(Boolean))].join("; ") || null, generated: true, persona: plan.persona.id },
    disclosure: DISCLOSURE,
    spend,
    next: status === "ready" ? `launchclip presenter captions ${workspace} (creator captions), or launchclip align ${workspace} --media ${path.join(workspace, joined.recording)} --words ${path.join(workspace, joined.words)} for a motion edit` : "fix the failing takes (see takes[].reason), or make the video without a presenter",
    written_at: new Date().toISOString()
  };
  await writeFile(path.join(workspace, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

/** Make the persona's keyframe for a set with an image model that takes references (fal), and remember it. */
export async function makeKeyframe(workspace, { persona: personaFile, set: setChoice = null, imageProvider, aspect = "9:16", notice = () => {} }) {
  const persona = await loadPersona(personaFile);
  const set = await resolveSet(setChoice ?? persona.set);
  const [width, height] = aspect === "9:16" ? [1080, 1920] : aspect === "16:9" ? [1920, 1080] : [1080, 1080];
  const brief = { id: `keyframe-${persona.id}-${set.id}`, image: { prompt: keyframePrompt({ persona, set, aspect }), negative: "text, captions, logos, beauty filter, distorted hands", width, height, references: [persona.identity_image] } };
  const job = await imageProvider.submit(brief, "image", "final", {});
  for (;;) {
    const status = await imageProvider.poll(job);
    if (status.state === "done") break;
    if (status.state === "failed") throw new Error(status.error ?? "the keyframe job failed");
    await sleep(2000);
  }
  const made = await imageProvider.fetch(job, path.join(workspace, PRESENTER_DIR, "keyframes"));
  const kept = path.join(path.dirname(path.resolve(personaFile)), "keyframes", `${set.id}${path.extname(made.file)}`);
  await mkdir(path.dirname(kept), { recursive: true });
  await copyFile(made.file, kept);
  const raw = JSON.parse(await readFile(personaFile, "utf8"));
  raw.keyframes = { ...(raw.keyframes ?? {}), [set.id]: path.relative(path.dirname(path.resolve(personaFile)), kept) };
  await writeFile(personaFile, `${JSON.stringify(raw, null, 2)}\n`);
  notice(`presenter: keyframe for ${set.id} saved to ${kept} and added to the persona; look at it before making takes`);
  return { file: kept, model: made.model, licence: made.licence };
}

function secondsSince(started) {
  return Math.round((Date.now() - started) / 100) / 10;
}

function round3(value) {
  return Math.round(Number(value) * 1000) / 1000;
}

export { describeDiff, wordDiff };
