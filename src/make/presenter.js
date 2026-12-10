// make --persona: a generated presenter says the script make wrote (docs/guide/presenter.md).
// The motion lane writes and sizes the script as usual; then the persona reads it on the
// presenter's reference route (a phone-camera rig clip per take, the sheet and portrait, the
// persona's voice), and the joined recording becomes a footage-led base: make dresses it as it
// dresses a filmed take. Takes are quoted and held to --budget; a rerun reuses every take.
import path from "node:path";

export const PRESENTER_MODEL = "alibaba/wan-3.0-prime/reference-to-video";

/** Why --persona cannot run on this route, or null. */
export function presenterRouteProblem(routing, { longForm = false, animation = false } = {}) {
  if (animation) return "--persona is for one person talking to camera, not a character story (--animation)";
  if (routing.lane !== "motion") return `--persona makes the presenter from a written script, and --assets already has ${routing.lane === "footage-led" ? "a recording with speech" : "a voiceover"} (${routing.base?.path ?? routing.voiceover?.path}); leave it out, or drop --persona`;
  if (longForm) return "--persona is for short videos (up to 3 minutes)";
  return null;
}

/** The persona's voice → {provider, voice_id}: make sizes the script in it. */
export async function presenterVoice(options) {
  const { loadPersona } = await import("../presenter/persona.js");
  const file = path.resolve(options.cwd ?? process.cwd(), String(options.persona));
  const persona = await loadPersona(file);
  if (!persona.voice?.provider) throw new Error(`${file} has no voice.provider; the presenter speaks in the persona's own voice`);
  return { provider: persona.voice.provider, voice_id: persona.voice.voice_id ?? null };
}

/**
 * The persona says the narration; the recording becomes the base. → {recording, words: [{text, start, end}], duration, manifest}
 * hooks: {provider, voice, transcribe, look} replace fal for tests.
 */
export async function makePresenterBase({ project, narration, options, env = process.env, budget, daily = null, notice = () => {}, hooks = {} }) {
  const [{ runPresenter }, { loadPersona }, { readFile }] = await Promise.all([import("../presenter/run.js"), import("../presenter/persona.js"), import("node:fs/promises")]);
  const personaFile = path.resolve(options.cwd ?? process.cwd(), String(options.persona));
  const persona = await loadPersona(personaFile);
  const fal = await import("../presenter/fal.js");
  const provider = hooks.provider ?? fal.createFalPresenter({ model: options.presenterModel ?? PRESENTER_MODEL, route: "reference", env });
  const voice = hooks.voice ?? (await (async () => {
    if (!persona.voice?.provider) throw new Error(`${personaFile} has no voice.provider; the presenter speaks in the persona's own voice`);
    const { getVoiceProvider } = await import("../voice/index.js");
    return getVoiceProvider(persona.voice.provider, { env, ...(persona.voice.voice_id ? { voice: persona.voice.voice_id } : {}) });
  })());
  // The words check and the look check run on fal too: the same key, a few cents a take.
  const transcribe = hooks.transcribe !== undefined ? hooks.transcribe : fal.createFalTranscriber({ env });
  const look = hooks.look !== undefined ? hooks.look : (await import("../presenter/checks.js")).visionLookCheck(fal.createFalJudge({ env }));
  const manifest = await runPresenter(project, {
    script: narration, persona: personaFile, route: "reference", camera: options.camera ?? null, aspect: "9:16",
    provider, voice, transcribe, look, budget, daily, notice, ...(hooks.pollMs != null ? { pollMs: hooks.pollMs } : {})
  });
  if (manifest.status !== "ready") {
    const failed = manifest.takes.filter((take) => !take.file).map((take) => `${take.id}: ${take.reason ?? "not made"}`);
    throw new Error(`the presenter is not ready (${failed.join("; ") || manifest.status}); see ${path.join(project, "PRESENTER.json")}. A rerun reuses the takes already made`);
  }
  const words = JSON.parse(await readFile(path.join(project, manifest.words), "utf8")).map((word) => ({ text: String(word.word ?? word.text), start: word.start, end: word.end }));
  return { recording: path.join(project, manifest.recording), words, duration: manifest.duration, manifest };
}
