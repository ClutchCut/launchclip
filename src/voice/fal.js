// fal.ai voice provider (opt-in, paid): ElevenLabs speech hosted on fal, so one FAL_KEY
// covers the presenter's face, voice and checks. Requires FAL_KEY.
//
// Default model fal-ai/elevenlabs/tts/eleven-v3; any fal speech endpoint that takes
// {text, voice, timestamps, output_format} works with --voice-model / options.model
// (e.g. fal-ai/elevenlabs/tts/multilingual-v2). The voice is an ElevenLabs voice name
// or id ("Jessica", "Aria", …). Audio is asked for as raw 24 kHz PCM and wrapped in a
// mono WAV; word timings come from the provider's character alignment, as with the
// direct ElevenLabs provider. Billed by fal per 1,000 characters.
import { createFalClient, inputProperties } from "../generate/providers/fal.js";
import { wordsFromCharacterAlignment } from "./elevenlabs.js";
import { finalizeWords, writeWav } from "./words.js";

export const DEFAULT_FAL_VOICE_MODEL = "fal-ai/elevenlabs/tts/eleven-v3";
export const DEFAULT_FAL_VOICE = "Jessica";
const SAMPLE_RATE = 24000;

export function create(options = {}) {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const model = options.model ?? env.LAUNCHCLIP_FAL_VOICE_MODEL ?? DEFAULT_FAL_VOICE_MODEL;
  const pollMs = options.pollMs ?? 1000;
  let client = null;
  let props;
  return {
    name: "fal",
    async synthesize({ text, voice, speed, settings, outFile, signal } = {}) {
      if (typeof text !== "string" || !text.trim()) throw new Error("fal voice needs non-empty text");
      if (!outFile) throw new Error("fal voice needs outFile");
      client ??= createFalClient({ fetch: fetchImpl, env });
      if (props === undefined) props = inputProperties((await client.meta(model).catch(() => null))?.openapi) ?? null;
      const takes = (field) => !props || Object.hasOwn(props, field);
      const input = { text, voice: voice ?? options.voice ?? DEFAULT_FAL_VOICE, timestamps: true, output_format: `pcm_${SAMPLE_RATE}` };
      for (const [ours, theirs] of [["stability", "stability"], ["similarity", "similarity_boost"], ["style", "style"]]) {
        if (settings?.[ours] != null && takes(theirs) && props) input[theirs] = Number(settings[ours]);
      }
      const rate = speed ?? options.speed;
      if (rate != null && props?.speed) input.speed = Math.max(props.speed.minimum ?? 0.7, Math.min(props.speed.maximum ?? 1.2, Number(rate)));
      const job = await client.submit(model, input, signal);
      for (;;) {
        const status = await client.poll({ ...job, signal });
        if (status.state === "done") break;
        if (status.state === "failed") throw new Error(`fal voice: ${model} failed: ${status.error}`);
        signal?.throwIfAborted();
        await new Promise((resolve) => setTimeout(resolve, pollMs));
      }
      const out = await client.call(job.response_url, { signal });
      if (!out?.audio?.url) throw new Error(`fal voice: ${model} returned no audio for request ${job.request_id}`);
      const response = await fetchImpl(out.audio.url, { signal });
      if (!response.ok) throw new Error(`fal voice: download failed (${response.status})`);
      const pcm = Buffer.from(await response.arrayBuffer());
      const samples = new Float32Array(Math.floor(pcm.length / 2));
      for (let index = 0; index < samples.length; index++) samples[index] = pcm.readInt16LE(index * 2) / 32768;
      const duration = samples.length / SAMPLE_RATE;
      if (!(duration > 0)) throw new Error(`fal voice: ${model} returned empty audio`);
      const alignment = mergeAlignment(out.timestamps);
      if (!alignment) throw new Error(`fal voice: ${model} returned no word timestamps`);
      const words = finalizeWords(wordsFromCharacterAlignment(alignment, text), duration);
      await writeWav(outFile, samples, SAMPLE_RATE);
      return { file: outFile, words, sampleRate: SAMPLE_RATE, duration, provider: "fal", voice: input.voice, speed: input.speed ?? null, model, timing: { method: "provider-character-alignment" } };
    }
  };
}

/** fal returns the alignment in chunks ([{characters, character_start_times_seconds, …}, …]); join them into one. */
export function mergeAlignment(chunks) {
  const list = Array.isArray(chunks) ? chunks : chunks ? [chunks] : [];
  const merged = { characters: [], character_start_times_seconds: [], character_end_times_seconds: [] };
  for (const chunk of list) for (const key of Object.keys(merged)) merged[key].push(...(chunk?.[key] ?? []));
  return merged.characters.length ? merged : null;
}
