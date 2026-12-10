// fal.ai adapter for presenter takes (docs/GENERATED_PRESENTER_RFC.md §3).
// Same wire as the footage adapter (src/generate/providers/fal.js
// createFalClient): queue submit, poll, fetch; the key from FAL_KEY only.
//
//   const fal = createFalPresenter({model, draftModel?, route, fetch?, env?});
//   await fal.quote(take, tier)              // {amount, unit: "usd"} or amount null
//   const job = await fal.submit(take, tier, {startFrame, audio, seed, signal});
//   while ((await fal.poll(job)).state !== "done") …
//   const {file, model, licence, seed} = await fal.fetch(job, outDir);
//
// route "native": an image-to-video model that speaks the script itself
// (e.g. alibaba/wan-3.0/image-to-video): start image + prompt (+ duration,
// generate_audio on). route "lipsync": an image + audio model
// (e.g. minimax/h3-max/lip-sync/image-to-video, fal-ai/kling-video/ai-avatar/v2/standard,
// veed/fabric-1.0): start image + the take's audio (+ prompt where taken).
// route "reference": a reference-to-video model (alibaba/wan-3.0-prime/reference-to-video):
// the rig clip as reference_video_urls, the character sheet and portrait as
// reference_image_urls, the take's audio as reference_audio_urls. Input seconds
// are billed too, so the quote counts the reference clip.
//
// Field names differ between models, so they are read from each model's
// OpenAPI schema (fal model metadata) and only fields the model takes are
// sent; the first matching name below wins. Without metadata, the common
// names are sent (image_url, audio_url, prompt). Models and prices move, so
// nothing about a model is hard-coded beyond these name lists.
import { createFalClient, dataUri, inputProperties, pickDuration } from "../generate/providers/fal.js";

export const IMAGE_FIELDS = Object.freeze(["image_url", "image", "start_image_url", "first_frame_url", "reference_image_url", "face_image_url", "avatar_image_url"]);
export const REFERENCE_FIELDS = Object.freeze({ video: ["reference_video_urls", "video_urls"], image: ["reference_image_urls", "image_urls"], audio: ["reference_audio_urls", "audio_urls"] });
export const AUDIO_FIELDS = Object.freeze(["audio_url", "audio", "audio_file_url", "driving_audio_url", "speech_url", "voice_url"]);
const RESOLUTION_ORDER = ["480p", "540p", "580p", "720p", "1080p", "1440p", "2k", "4k"];

export function createFalPresenter({ model, draftModel = null, route = "lipsync", fetch: doFetch = globalThis.fetch, env = process.env } = {}) {
  if (!model) throw new Error('fal presenter: name a model (a fal endpoint id, e.g. "minimax/h3-max/lip-sync/image-to-video")');
  if (!["lipsync", "native", "reference"].includes(route)) throw new Error('fal presenter: route is "lipsync", "native" or "reference"');
  const client = createFalClient({ fetch: doFetch, env });
  const modelFor = (tier) => (tier === "draft" && draftModel) || model;

  async function propsOf(name) {
    return inputProperties((await client.meta(name))?.openapi);
  }

  return {
    id: "fal",
    route,
    model,

    async quote(take, tier = "final") {
      const name = modelFor(tier);
      const price = await client.price(name);
      if (!price) return { amount: null, unit: "usd" };
      const seconds = Number(take.audio_seconds ?? take.seconds);
      // The reference route bills the reference clip's seconds as well as the output's (both whole seconds).
      if (route === "reference" && price.unit === "second") return { amount: Math.round(price.unit_price * 2 * Math.max(2, Math.ceil(seconds)) * 10000) / 10000, unit: "usd" };
      const quantity = { second: seconds, video: 1, generation: 1, request: 1 }[price.unit];
      return { amount: quantity ? Math.round(price.unit_price * quantity * 10000) / 10000 : null, unit: "usd" };
    },

    async submit(take, tier = "final", { startFrame, audio = null, reference = null, seed = null, signal } = {}) {
      signal?.throwIfAborted();
      if (route === "reference") {
        if (!reference?.video || !reference.images?.length || !audio) throw new Error(`fal presenter: take ${take.id} needs its reference clip, images and audio for the reference route`);
        const name = modelFor(tier);
        const input = await referenceTakeInput({ take, props: await propsOf(name), reference, audio, seed, tier, model: name });
        const job = { provider: "fal", model: name, step: "presenter", ...(await client.submit(name, input, signal)) };
        Object.defineProperty(job, "signal", { value: signal, enumerable: false });
        return job;
      }
      if (!startFrame) throw new Error(`fal presenter: take ${take.id} needs a start frame (the persona's keyframe or identity image)`);
      if (route === "lipsync" && !audio) throw new Error(`fal presenter: take ${take.id} needs its audio for the lipsync route`);
      const name = modelFor(tier);
      const props = await propsOf(name);
      const input = await takeInput({ take, props, startFrame, audio, seed, route, tier, model: name });
      const job = { provider: "fal", model: name, step: "presenter", ...(await client.submit(name, input, signal)) };
      Object.defineProperty(job, "signal", { value: signal, enumerable: false });
      Object.defineProperty(job, "input_fields", { value: Object.keys(input), enumerable: false });
      return job;
    },

    poll: (job) => client.poll(job),

    async fetch(job, outDir) {
      const out = await client.call(job.response_url, { signal: job.signal });
      const media = out.video ?? out.videos?.[0] ?? out.output?.video;
      if (!media?.url) throw new Error(`fal presenter: ${job.model} returned no video for request ${job.request_id}`);
      const file = await client.download(media.url, media.content_type, outDir, job.request_id, "mp4", job.signal);
      return { file, model: job.model, licence: await client.licence(job.model), ...(out.seed != null && { seed: out.seed }) };
    }
  };
}

/** The request body for one take, from the model's input schema (props; null when unknown). */
export async function takeInput({ take, props, startFrame, audio, seed, route, tier = "final", model = "the model" }) {
  const takes = (field) => !props || Object.hasOwn(props, field);
  // A URL input takes text: a boolean `audio` (alibaba/wan-3.0: the sound switch) is not where the audio goes.
  const urlField = (field) => Object.hasOwn(props, field) && props[field]?.type !== "boolean";
  const first = (fields, fallback) => (props ? fields.find(urlField) ?? null : fallback);
  const input = {};
  const imageField = first(IMAGE_FIELDS, "image_url");
  if (!imageField) throw new Error(`fal presenter: ${model} takes no start image (looked for ${IMAGE_FIELDS.join(", ")})`);
  input[imageField] = await dataUri(startFrame);
  if (route === "lipsync") {
    const audioField = first(AUDIO_FIELDS, "audio_url");
    if (!audioField) throw new Error(`fal presenter: ${model} takes no audio input (looked for ${AUDIO_FIELDS.join(", ")}); use --route native for a model that speaks the script itself, or pick a lip-sync model`);
    input[audioField] = await dataUri(audio, { audio: true });
  }
  if (takes("prompt")) input.prompt = take.prompt;
  if (props?.negative_prompt && take.negative) input.negative_prompt = take.negative;
  const seconds = Number(route === "lipsync" ? (take.audio_seconds ?? take.seconds) : take.seconds);
  if (props?.duration) {
    const allowed = props.duration.enum;
    const picked = pickDuration(seconds, allowed);
    // A model typed as a number gets a number, inside its range; an enum keeps its own spelling ("5", "10s").
    const { minimum = -Infinity, maximum = Infinity } = props.duration;
    input.duration = allowed?.length || props.duration.type === "string" ? picked : Math.min(maximum, Math.max(minimum, Number(picked)));
  } else if (!props && route === "native") input.duration = String(Math.ceil(seconds));
  const ratios = props?.aspect_ratio?.enum;
  if (ratios?.includes("9:16")) input.aspect_ratio = "9:16";
  else if (props?.aspect_ratio && !ratios) input.aspect_ratio = "9:16";
  const resolutions = props?.resolution?.enum;
  if (resolutions?.length) input.resolution = pickResolution(resolutions, tier);
  if (route === "native" && props?.generate_audio) input.generate_audio = true;
  if (route === "native" && props?.audio?.type === "boolean") input.audio = true;
  // The prompt is written to be followed as is: a model that rewrites prompts (alibaba/wan-3.0) is told not to.
  if (props?.enable_prompt_expansion) input.enable_prompt_expansion = false;
  if (seed != null && props?.seed) input.seed = Number(seed);
  return input;
}

/**
 * The request body for a reference-route take. reference: {video, images: [sheet?, portrait]}.
 * Prompt expansion is left at the model's default: phase 0 ran with it on.
 */
export async function referenceTakeInput({ take, props, reference, audio, seed = null, tier = "final", model = "the model" }) {
  const field = (kind) => (props ? REFERENCE_FIELDS[kind].find((name) => Object.hasOwn(props, name)) ?? null : REFERENCE_FIELDS[kind][0]);
  const [videoField, imageField, audioField] = ["video", "image", "audio"].map(field);
  if (!videoField || !imageField || !audioField) throw new Error(`fal presenter: ${model} is not a reference-to-video model with video, image and audio references (looked for ${Object.values(REFERENCE_FIELDS).flat().join(", ")})`);
  const input = {
    prompt: take.prompt,
    [videoField]: [await dataUri(reference.video, { video: true })],
    [imageField]: await Promise.all(reference.images.map((file) => dataUri(file))),
    [audioField]: [await dataUri(audio, { audio: true })]
  };
  // The length is the reference clip's: the voice rounded up to a whole second (at least 2).
  const seconds = Math.max(2, Math.ceil(Number(take.audio_seconds ?? take.seconds)));
  if (props?.duration) {
    const { minimum = -Infinity, maximum = Infinity, enum: allowed } = props.duration;
    input.duration = allowed?.length ? pickDuration(seconds, allowed) : Math.min(maximum, Math.max(minimum, seconds));
  } else if (!props) input.duration = seconds;
  if (props?.aspect_ratio?.enum?.includes("9:16") || (props?.aspect_ratio && !props.aspect_ratio.enum) || !props) input.aspect_ratio = "9:16";
  // 720p is enough for a phone video, and half the price of 1080p (the ai-reactions kit's rule); a draft takes the lowest.
  const resolutions = props?.resolution?.enum;
  if (resolutions?.length) input.resolution = tier === "draft" ? pickResolution(resolutions, "draft") : resolutions.includes("720p") ? "720p" : pickResolution(resolutions, "final");
  // The model's own sound is asked for so the join can find how late its lips run against the voice.
  if (props?.audio?.type === "boolean" || !props) input.audio = true;
  if (seed != null && props?.seed) input.seed = Number(seed);
  return input;
}

// Draft: the lowest the model offers; final: 1080p when offered, else the highest under it, else the lowest.
export function pickResolution(allowed, tier = "final") {
  const known = allowed.filter((value) => RESOLUTION_ORDER.includes(String(value).toLowerCase()));
  const order = (value) => RESOLUTION_ORDER.indexOf(String(value).toLowerCase());
  if (!known.length) return allowed[0];
  const sorted = [...known].sort((a, b) => order(a) - order(b));
  if (tier === "draft") return sorted[0];
  return sorted.filter((value) => order(value) <= order("1080p")).at(-1) ?? sorted[0];
}

/**
 * A take transcriber on fal (fal-ai/whisper, word chunks), for the words check when whisper is not
 * installed locally: the take's sound is cut to a small mono mp3 with ffmpeg and sent inline.
 * → async (videoFile) → [{word, start, end}]
 * Its spend is tiny (a few compute seconds a take) and is not counted in the presenter quote.
 */
export function createFalTranscriber({ model = "fal-ai/whisper", language = "en", fetch: doFetch = globalThis.fetch, env = process.env, pollMs = 1500 } = {}) {
  const client = createFalClient({ fetch: doFetch, env });
  return async (file) => {
    const { execFile } = await import("node:child_process");
    const { mkdtemp, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const dir = await mkdtemp(path.join(tmpdir(), "launchclip-transcribe-"));
    try {
      const sound = path.join(dir, "take.mp3");
      await new Promise((resolve, reject) => execFile("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", sound], (error) => (error ? reject(error) : resolve())));
      const job = await client.submit(model, { audio_url: await dataUri(sound, { audio: true }), task: "transcribe", chunk_level: "word", language }, undefined);
      for (;;) {
        const status = await client.poll(job);
        if (status.state === "done") break;
        if (status.state === "failed") throw new Error(`fal transcriber: ${status.error}`);
        await new Promise((resolve) => setTimeout(resolve, pollMs));
      }
      const out = await client.call(job.response_url);
      return wordsFromChunks(out.chunks ?? []);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };
}

/**
 * A vision judge on fal (openrouter/router/vision), for the look check without a separate LLM key:
 * a client with runStructured({instructions, input, images, schema}) → {value}, the shape
 * visionLookCheck takes. model: an OpenRouter vision model id. Its spend is about a hundredth of a
 * cent a take and is not counted in the presenter quote.
 */
export const DEFAULT_FAL_JUDGE_MODEL = "anthropic/claude-haiku-5.5";

export function createFalJudge({ model = DEFAULT_FAL_JUDGE_MODEL, fetch: doFetch = globalThis.fetch, env = process.env, pollMs = 1000 } = {}) {
  const client = createFalClient({ fetch: doFetch, env });
  return {
    model,
    async runStructured({ instructions, input, images = [], schema, maxOutputTokens = 1500 }) {
      const job = await client.submit("openrouter/router/vision", {
        model,
        system_prompt: `${instructions}\n\nReply with one JSON object and nothing else: your answer, not the schema. ${exampleOf(schema)}`,
        prompt: input,
        image_urls: images.map((entry) => (typeof entry === "string" ? entry : entry.url)),
        max_tokens: maxOutputTokens,
        temperature: 0
      });
      for (;;) {
        const status = await client.poll(job);
        if (status.state === "done") break;
        if (status.state === "failed") throw new Error(`fal judge: ${status.error}`);
        await new Promise((resolve) => setTimeout(resolve, pollMs));
      }
      const out = await client.call(job.response_url);
      return { value: parseJsonReply(out.output, schema?.required ?? []), usage: out.usage ?? null };
    }
  };
}

// The shape of the answer, as an example with the schema's keys and types.
function exampleOf(schema) {
  const props = schema?.properties ?? {};
  const sample = Object.fromEntries(Object.entries(props).map(([key, value]) => [key, value.type === "boolean" ? false : value.type === "array" ? [] : value.type === "number" ? 0 : ""]));
  return Object.keys(sample).length ? `Its keys and types: ${JSON.stringify(sample)}` : "";
}

/**
 * The answer in a model's reply: of the JSON objects in it (bare or fenced), the last that has every
 * required key. A model that echoes the schema before answering is read correctly.
 */
export function parseJsonReply(text, required = []) {
  const raw = String(text ?? "");
  const objects = [];
  for (let start = raw.indexOf("{"); start !== -1; start = raw.indexOf("{", start + 1)) {
    let depth = 0;
    let inString = false;
    for (let index = start; index < raw.length; index++) {
      const char = raw[index];
      if (inString) { if (char === "\\") index++; else if (char === '"') inString = false; continue; }
      if (char === '"') inString = true;
      else if (char === "{") depth++;
      else if (char === "}" && --depth === 0) {
        try { objects.push(JSON.parse(raw.slice(start, index + 1))); } catch { /* not an object */ }
        break;
      }
    }
  }
  const fits = objects.filter((value) => value && typeof value === "object" && !Array.isArray(value) && required.every((key) => Object.hasOwn(value, key)) && !(value.type === "object" && value.properties));
  if (!fits.length) throw new Error(`fal judge: the reply has no answer object: ${raw.slice(0, 200)}`);
  return fits.at(-1);
}

/** Whisper chunks [{text, timestamp: [start, end]}] → [{word, start, end}], one entry per spoken word. */
export function wordsFromChunks(chunks) {
  const words = [];
  for (const chunk of chunks) {
    const [start, end] = chunk.timestamp ?? [];
    const tokens = String(chunk.text ?? "").trim().split(/\s+/).filter(Boolean);
    if (!tokens.length || start == null) continue;
    const stop = end ?? start + 0.3 * tokens.length;
    const slot = (stop - start) / tokens.length;
    tokens.forEach((word, i) => words.push({ word, start: Math.round((start + i * slot) * 1000) / 1000, end: Math.round((start + (i + 1) * slot) * 1000) / 1000 }));
  }
  return words;
}
