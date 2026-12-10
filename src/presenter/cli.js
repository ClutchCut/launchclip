// launchclip presenter: a generated person talking to camera, for yap and UGC
// videos (docs/GENERATED_PRESENTER_RFC.md, docs/guide/presenter.md).
//
//   presenter sets                                  the set presets
//   presenter persona init <file> | check <file>    write a starter persona, or check one
//   presenter persona make <dir> --brief "…"        a real-looking persona: portrait, sheet, persona.json (PAID)
//   presenter persona import-kit <dir> --rights …   ready characters (<name>-portrait, <name>-sheet) as personas
//   presenter plan <workspace> --script --persona   takes and prompts; no calls
//   presenter voice <workspace> [--voice …]         each take's audio (lipsync, skill path)
//   presenter layout <workspace>                    the reference route's Video 1 per take (free)
//   presenter keyframe <workspace> --persona --model <fal image model>
//   presenter make <workspace> --script --persona --model <fal endpoint> …
//   presenter record <workspace> --take t1 --file … the skill path
//   presenter join <workspace>                      accepted takes → recording
//   presenter captions <workspace> [--style clean|bold|plain]   burned-in captions → presenter/captioned.mp4
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { checkPersona, loadPersona, loadSets, personaTemplate } from "./persona.js";
import { voicedRoute } from "./prompt.js";
import { joinTakes, layoutTakes, makeKeyframe, planPresenter, recordTake, runPresenter, voiceTakes } from "./run.js";

export const PRESENTER_ACTIONS = Object.freeze(["sets", "persona", "plan", "voice", "layout", "keyframe", "make", "record", "join", "captions"]);

export async function runPresenterCommand(action, args, flags, { stdout = process.stdout, stderr = process.stderr, env = process.env, hooks = {} } = {}) {
  const json = (value) => stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  const need = (value, what) => { if (!value) throw new Error(`launchclip presenter ${action} needs ${what}`); return value; };
  const notice = (line) => stderr.write(`${line}\n`);
  const route = flags.route ?? "lipsync";
  if (!["lipsync", "native", "reference"].includes(route)) throw new Error("--route is lipsync (voice first, the default), native (the model speaks the script) or reference (voice first, the motion from a phone-camera reference clip)");

  if (action === "sets") {
    const sets = await loadSets();
    if (flags.json) return json(sets);
    stdout.write(`${sets.map((set) => `${set.id.padEnd(16)} ${set.title}: ${set.framing}`).join("\n")}\n`);
    return;
  }

  if (action === "persona") {
    const [sub, file] = args;
    if (sub === "init") {
      need(file, "a file path for the new persona, e.g. personas/maya/persona.json");
      if (existsSync(file) && !flags.force) throw new Error(`${file} exists; pass --force to overwrite`);
      await mkdir(path.dirname(path.resolve(file)), { recursive: true });
      const id = typeof flags.id === "string" ? flags.id : path.basename(path.dirname(path.resolve(file))).toLowerCase().replace(/[^a-z0-9-]+/g, "-") || "my-presenter";
      await writeFile(file, `${JSON.stringify(personaTemplate(id), null, 2)}\n`);
      stdout.write(`wrote ${file}: put the presenter's reference image beside it as identity.png, set identity_rights honestly, describe them, and set the voice id. Then: launchclip presenter persona check ${file}\n`);
      return;
    }
    if (sub === "check") {
      need(file, "the persona file");
      const { readFile } = await import("node:fs/promises");
      const { persona, problems } = checkPersona(JSON.parse(await readFile(file, "utf8")), { base: path.dirname(path.resolve(file)) });
      if (flags.json) json({ ok: !problems.length, id: persona.id ?? null, problems });
      else stdout.write(problems.length ? `persona ${file} cannot be used:\n- ${problems.join("\n- ")}\n` : `persona ${persona.id} is ready (identity_rights: ${persona.identity_rights})\n`);
      if (problems.length) process.exitCode = 1;
      return;
    }
    if (sub === "make") {
      need(file, "a folder for the new persona, e.g. personas/mia");
      if (existsSync(path.join(file, "persona.json")) && !flags.force) throw new Error(`${path.join(file, "persona.json")} exists; pass --force to make it again`);
      const { makePersona } = await import("./persona_make.js");
      const list = (value) => (typeof value === "string" ? value.split(";").map((part) => part.trim()).filter(Boolean) : null);
      const made = await makePersona(file, {
        id: typeof flags.id === "string" ? flags.id : undefined, brief: flags.brief, marks: list(flags.marks), accessory: str(flags.accessory), wardrobe: str(flags.wardrobe), room: str(flags.room),
        portrait: str(flags.portrait), rights: str(flags.rights), candidates: flags.candidates, voice: str(flags["voice-id"]), set: str(flags.set),
        ...(str(flags.model) ? { model: flags.model } : {}), ...(str(flags["sheet-model"]) ? { sheetModel: flags["sheet-model"] } : {}),
        judge: hooks.judge ?? (await judgeClient(flags, env)), client: hooks.falClient, notice, env
      });
      if (flags.json) return json(made);
      stdout.write(`persona ${made.persona.id}: ${made.file}\n  portrait ${path.join(file, "portrait.jpg")}, sheet ${path.join(file, "sheet.jpg")}\n  ${made.persona.description}; ${made.persona.marks.join("; ")}; ${made.persona.accessory}\n`);
      if (made.problems.length) stdout.write(`warning: the sheet check still found: ${made.problems.join("; ")}. Look at sheet.jpg before using it\n`);
      stdout.write(`Look at both images, then: launchclip presenter make <workspace> --persona ${made.file} --route reference --model alibaba/wan-3.0-prime/reference-to-video …\n`);
      return;
    }
    if (sub === "import-kit") {
      need(file, "the kit's characters folder (images named <name>-portrait and <name>-sheet)");
      const { importKit } = await import("./persona_make.js");
      const made = await importKit(file, { out: str(flags.out) ?? "personas", rights: str(flags.rights), judge: hooks.judge ?? (await judgeClient(flags, env)), notice });
      return flags.json ? json(made) : stdout.write(`${made.map((entry) => `${entry.id}: ${entry.file}${entry.sheet ? "" : " (no sheet)"}`).join("\n") || "nothing new"}\n`);
    }
    throw new Error("launchclip presenter persona init <file> | check <file> | make <dir> --brief \"…\" | import-kit <dir> --rights …");
  }

  const workspace = need(args[0], "a workspace folder");
  await mkdir(workspace, { recursive: true });

  if (action === "plan") {
    const plan = await planPresenter(workspace, { script: flags.script, persona: flags.persona, set: flags.set ?? null, route, maxTakeSeconds: flags["max-take-seconds"], aspect: flags.aspect ?? "9:16", camera: str(flags.camera) });
    if (flags.json) return json(plan);
    stdout.write(`${plan.takes.length} take(s), about ${plan.seconds} s, ${plan.route} route, ${plan.persona.id} on ${plan.scenes ? plan.scenes.map((scene) => scene.set).join(" → ") : plan.set.id}\n`);
    for (const take of plan.takes) stdout.write(`  ${take.id} ${take.role.padEnd(6)} ${take.set ? `${take.set.padEnd(16)} ` : ""}${take.camera ? `${take.camera.padEnd(15)} ` : ""}${String(take.seconds).padStart(4)} s  ${take.text}\n`);
    for (const warning of plan.warnings) stdout.write(`warning: ${warning}\n`);
    stdout.write(`prompts: ${path.join(workspace, "presenter", "prompts.md")}\n`);
    return;
  }

  if (action === "voice") {
    const { readFile } = await import("node:fs/promises");
    const plan = JSON.parse(await readFile(path.join(workspace, "presenter", "PLAN.json"), "utf8").catch(() => { throw new Error(`no presenter plan in ${workspace}: run launchclip presenter plan first`); }));
    if (!voicedRoute(plan.route)) throw new Error("presenter voice is for the lipsync and reference routes; a native take speaks the script itself");
    const voice = hooks.voice ?? (await voiceProvider(flags.voice ?? plan.persona.voice?.provider, plan.persona.voice?.voice_id, env));
    const audio = await voiceTakes(workspace, { plan, voice, notice });
    const out = [...audio.entries()].map(([id, made]) => ({ take: id, file: made.file, seconds: made.duration }));
    return flags.json ? json(out) : stdout.write(`${out.map((entry) => `${entry.take} ${entry.seconds} s  ${entry.file}`).join("\n")}\n`);
  }

  if (action === "layout") {
    const rigs = await layoutTakes(workspace, { notice });
    const out = [...rigs.entries()].map(([id, rig]) => ({ take: id, file: rig.file, seconds: rig.seconds, camera: rig.camera }));
    return flags.json ? json(out) : stdout.write(`${out.map((entry) => `${entry.take} ${entry.seconds} s ${entry.camera}  ${entry.file}`).join("\n")}\n`);
  }

  if (action === "keyframe") {
    const imageProvider = hooks.imageProvider ?? (await (async () => {
      const { createFalProvider } = await import("../generate/providers/fal.js");
      return createFalProvider({ imageModel: need(flags.model, "--model <fal image model that takes reference images, e.g. fal-ai/nano-banana/edit>"), env });
    })());
    const made = await makeKeyframe(workspace, { persona: need(flags.persona, "--persona <persona.json>"), set: flags.set ?? null, imageProvider, aspect: flags.aspect ?? "9:16", notice });
    return flags.json ? json(made) : stdout.write(`keyframe: ${made.file}\n`);
  }

  if (action === "make") {
    const { parseBudget } = await import("../generate/generator.js");
    const persona = await loadPersona(need(flags.persona, "--persona <persona.json>"));
    const provider = hooks.provider ?? (await (async () => {
      const { createFalPresenter } = await import("./fal.js");
      return createFalPresenter({ model: need(flags.model, "--model <fal endpoint id>, e.g. minimax/h3-max/lip-sync/image-to-video (lipsync), alibaba/wan-3.0/image-to-video (--route native) or alibaba/wan-3.0-prime/reference-to-video (--route reference)"), draftModel: flags["draft-model"] ?? null, route, env });
    })());
    const voice = voicedRoute(route) ? (hooks.voice ?? (await voiceProvider(flags.voice ?? persona.voice?.provider, persona.voice?.voice_id, env))) : null;
    const transcribe = hooks.transcribe !== undefined ? hooks.transcribe : await transcriberFor(flags, env, notice);
    let look = hooks.look ?? null;
    const judge = look ? null : await judgeClient(flags, env);
    if (judge) look = (await import("./checks.js")).visionLookCheck(judge);
    const attended = Boolean(hooks.ask) || Boolean(process.stdin.isTTY && process.stderr.isTTY);
    const approve = attended ? async (quote) => (hooks.ask ?? (await import("../demo/autopilot.js")).askYesNo)(`presenter quote: ${quote}. Go ahead?`) : null;
    const manifest = await runPresenter(workspace, {
      script: flags.script, persona: flags.persona, set: flags.set ?? null, route, maxTakeSeconds: flags["max-take-seconds"], aspect: flags.aspect ?? "9:16", camera: str(flags.camera),
      provider, voice, transcribe, look, approve,
      budget: parseBudget(flags.budget), daily: parseBudget(flags["budget-daily"], "--budget-daily"),
      maxCalls: flags["max-generations"] != null ? Number(flags["max-generations"]) : null,
      tier: flags.tier === "draft" ? "draft" : "final",
      align: Boolean(flags.align), notice, voiceIsolation: str(flags["voice-isolation"]) ?? null, ...(hooks.isolation ? { isolation: hooks.isolation } : {}), ...(hooks.pollMs != null ? { pollMs: hooks.pollMs } : {})
    });
    if (flags.json) json(manifest);
    else {
      stdout.write(`presenter ${manifest.status}: ${manifest.takes.length} take(s)${manifest.recording ? `, ${manifest.recording} (${manifest.duration} s)` : ""}\n`);
      for (const take of manifest.takes) stdout.write(`  ${take.id} ${take.file ? "ok" : "failed"}  ${take.checks.map((check) => `${check.id}:${check.status}`).join(" ")}${take.reason ? `  (${take.reason})` : ""}\n`);
      stdout.write(`label it at upload: ${manifest.disclosure.label}\nnext: ${manifest.next}\n`);
    }
    if (manifest.status !== "ready") process.exitCode = 1;
    return;
  }

  if (action === "record") {
    const transcribe = hooks.transcribe !== undefined ? hooks.transcribe : await transcriberFor(flags, env, notice);
    const recorded = await recordTake(workspace, { take: need(flags.take, "--take <t1>"), file: flags.file, madeWith: flags["made-with"], licence: flags.licence, cost: flags.cost ?? null, transcribe, look: hooks.look ?? (await judgeClient(flags, env).then(async (judge) => (judge ? (await import("./checks.js")).visionLookCheck(judge) : null))) });
    if (flags.json) json(recorded);
    else stdout.write(`${recorded.entry.shot} attempt ${recorded.entry.attempt} ${recorded.entry.verdict}: ${recorded.checks.map((check) => `${check.id}:${check.status}`).join(" ")}${recorded.ok ? "" : ` (${recorded.entry.reason})`}\n`);
    if (!recorded.ok) process.exitCode = 1;
    return;
  }

  if (action === "join") {
    const joined = await joinTakes(workspace, { isolate: flags["voice-isolation"] ?? null, notice, ...(hooks.isolation ? { isolation: hooks.isolation } : {}) });
    return flags.json ? json(joined) : stdout.write(`recording: ${path.join(workspace, joined.recording)} (${joined.duration} s), words: ${path.join(workspace, joined.words)}\n`);
  }

  if (action === "captions") {
    const { burnCaptions } = await import("./captions.js");
    const made = await burnCaptions(workspace, { style: flags.style ?? "clean", ...(typeof flags.font === "string" ? { font: flags.font } : {}) });
    return flags.json ? json(made) : stdout.write(`captioned: ${made.file} (${made.chunks} caption(s), ${made.style}). Label it as AI-generated when you upload.\n`);
  }

  throw new Error(`Unknown presenter action: ${action ?? "(none)"}. Actions: ${PRESENTER_ACTIONS.join(", ")}`);
}

const str = (value) => (typeof value === "string" && value.trim() ? value.trim() : null);

// --judge fal[:<model>] (a vision model through fal) or <provider:model> (a make route that takes images) → a runStructured client, or null.
async function judgeClient(flags, env) {
  if (typeof flags.judge !== "string") return null;
  if (flags.judge === "fal" || flags.judge.startsWith("fal:")) {
    const { createFalJudge } = await import("./fal.js");
    return createFalJudge({ env, ...(flags.judge.startsWith("fal:") ? { model: flags.judge.slice(4) } : {}) });
  }
  const { createMakeClient } = await import("../make/models.js");
  const made = createMakeClient(flags.judge);
  if (!made.vision) throw new Error(`--judge ${flags.judge} does not take images`);
  return made.client;
}

async function voiceProvider(name, voiceId, env) {
  if (!name) throw new Error("the lipsync route needs a voice: set voice.provider in the persona or pass --voice fal|elevenlabs|kokoro");
  const { getVoiceProvider } = await import("../voice/index.js");
  return getVoiceProvider(name, { env, ...(voiceId ? { voice: voiceId } : {}) });
}

// --transcriber fal (fal-ai/whisper), whisper (the local CLI, the default when installed) or none.
async function transcriberFor(flags, env, notice) {
  const choice = flags["no-transcribe"] ? "none" : (flags.transcriber ?? "auto");
  if (choice === "none") return null;
  if (choice === "fal" || String(choice).startsWith("fal:")) {
    const { createFalTranscriber } = await import("./fal.js");
    return createFalTranscriber({ env, ...(String(choice).startsWith("fal:") ? { model: String(choice).slice(4) } : {}) });
  }
  if (choice !== "auto" && choice !== "whisper") throw new Error("--transcriber is fal[:<model>], whisper or none");
  return whisperIfInstalled(notice);
}

// whisper word timings when the CLI is installed; otherwise the words check is not-checked.
async function whisperIfInstalled(notice) {
  const { execFile } = await import("node:child_process");
  const found = await new Promise((resolve) => execFile("whisper", ["--help"], (error) => resolve(!error || error.code !== "ENOENT")));
  if (!found) { notice("presenter: whisper is not installed, so takes are not checked word by word (pipx install openai-whisper, or --transcriber fal)"); return null; }
  const { transcribeWithWhisper } = await import("../talking_head.js");
  return transcribeWithWhisper;
}
