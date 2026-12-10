// fal.ai provider adapter (docs/GENERATED_FOOTAGE_RFC.md §5, §5.1): one
// adapter for many hosted models. Text to image ("image" step) and image to
// video ("video" step), through fal's queue API with plain fetch.
//
//   const fal = createFalProvider({imageModel, videoModel, draftVideoModel?, fetch?, env?});
//   const job = await fal.submit(brief, 'image', 'final', {signal});
//   while ((await fal.poll(job)).state !== 'done') …   // 'failed' carries error
//   const {file, seed, model, licence} = await fal.fetch(job, outDir);
//
// Models are the user's choice, as fal endpoint ids, and nothing is chosen
// for them: e.g. imageModel 'fal-ai/flux/dev', videoModel
// 'fal-ai/kling-video/o3/standard/image-to-video' or 'fal-ai/veo3.1/image-to-video'.
// draftVideoModel, when set, is used for the 'draft' tier of the video step.
// actionVideoModel, when set, makes the shots that follow a layout and speak no
// line, at both tiers (e.g. 'fal-ai/wan-vace-14b/depth', which keeps a layout's
// camera and staging but draws no talking mouth); a shot with a voice line stays
// on videoModel, which takes the voice (docs/BLENDER_RFC.md, 2026-12-10).
// The key comes from FAL_KEY in env only; it is sent in the Authorization
// header to fal and never logged, returned or written anywhere.
//
// How the brief maps to fal inputs. Each model has its own input schema, so
// the adapter reads it from fal's model metadata (OpenAPI) and only sends a
// field the model takes:
//   image: prompt, image_size {width, height} (or aspect_ratio when the model takes only that), negative_prompt (if taken),
//          references as image_urls (if taken; otherwise not sent).
//   video, with a reference half (docs/BLENDER_RFC.md §7) and a model that takes a video:
//          prompt = the reference prompt then the motion prompt, video_urls (or video_url) = the
//          layout clip, image_urls = the start frame then the character sheets (image_url = the
//          start frame when the model takes one image), audio_urls = the shot's voice slice (if
//          taken; generate_audio on, so mouths follow it; the clip plays muted in the edit).
//   video: prompt (motion and camera only), image_url = the start frame,
//          duration = seconds + pad_seconds at each end, rounded up to the
//          model's nearest allowed value (fal models take enum strings such
//          as "5" or "6s"), aspect_ratio from the image size (if taken),
//          negative_prompt from the image half (if taken).
// Local files (start frame, references) go inline as base64 data: URIs,
// which fal accepts for any URL input; fal's documented upload is SDK-only.
//
// quote() reads fal's pricing endpoint. When the unit is one it can't turn
// into a total for this brief (or the currency is not USD) it returns
// {amount: null, unit: 'usd'}: the money gate then needs a budget on
// recorded spend instead of a quote. Prices are never written in code.
//
// licence comes from fal's model metadata (license_type) when present, and
// always points at the model page; the adapter never guesses one.
//
// Docs (read 2026-11):
//   queue: https://fal.ai/docs/documentation/model-apis/inference/queue.md
//   submit: https://fal.ai/docs/api-reference/inference-api/queue/submit.md
//           https://fal.ai/docs/api-reference/inference-api/queue/submit-path.md
//   errors: https://fal.ai/docs/documentation/model-apis/request-errors.md
//   files (data URIs): https://fal.ai/docs/documentation/model-apis/fal-cdn.md
//   models: https://fal.ai/docs/platform-apis/v1/models.md
//   pricing: https://fal.ai/docs/platform-apis/v1/models/pricing.md
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const QUEUE = 'https://queue.fal.run';
const API = 'https://api.fal.ai/v1';
const PAGE = 'https://fal.ai/models/';
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const VIDEO_MIME = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };
// shortcut: references go inline as data: URIs; past this size upload them to fal storage instead.
const INLINE_LIMIT = 20 * 1024 * 1024;
const AUDIO_MIME = { '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg' };
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };

/**
 * The fal wire shared by this adapter and the presenter takes
 * (src/presenter/fal.js): authorised JSON calls, model metadata once per
 * model, and the licence line for a model.
 */
export function createFalClient({ fetch: doFetch = globalThis.fetch, env = process.env } = {}) {
  const metadata = new Map();
  const prices = new Map();

  function headers() {
    const key = env.FAL_KEY;
    if (!key) throw new Error('fal: FAL_KEY is not set. Create a key at https://fal.ai/dashboard/keys and export it as FAL_KEY.');
    return { Authorization: `Key ${key}`, 'Content-Type': 'application/json' };
  }

  async function call(url, { method = 'GET', body, signal } = {}) {
    const response = await doFetch(url, { method, headers: headers(), body: body && JSON.stringify(body), signal });
    if (!response.ok) throw new Error(`fal: ${method} ${url} failed (${response.status}): ${(await response.text()).slice(0, 300)}`);
    return response.json();
  }

  // Model metadata with its OpenAPI schema, once per model. Optional: without
  // it the adapter sends the basic fields and marks the licence "see terms".
  function meta(model) {
    if (!metadata.has(model)) {
      metadata.set(model, call(`${API}/models?endpoint_id=${encodeURIComponent(model)}&expand=openapi-3.0`)
        .then((out) => out.models?.find((m) => m.endpoint_id === model) ?? null)
        .catch((error) => { if (/FAL_KEY/.test(error.message)) throw error; return null; }));
    }
    return metadata.get(model);
  }

  async function licence(model) {
    const info = await meta(model);
    const page = `${PAGE}${model}`;
    return info?.metadata?.license_type ? `${info.metadata.license_type} (fal metadata); see provider terms: ${page}` : `see provider terms: ${page}`;
  }

  /** The model's USD price line, or null; asked once per model (a batch quote of ten shots hit fal's rate limit, 2026-12-10). */
  function price(model) {
    if (!prices.has(model)) {
      // No price line (404, seen 2026-12 on bytedance/seedance-2.5/reference-to-video) is an unpriced model, not an error.
      const asked = call(`${API}/models/pricing?endpoint_id=${encodeURIComponent(model)}`).catch((error) => { if (/failed \(404\)/.test(error.message)) return {}; throw error; }).then((out) => {
        const line = out.prices?.find((p) => p.endpoint_id === model);
        return line && String(line.currency).toUpperCase() === 'USD' ? { unit: String(line.unit).toLowerCase().replace(/s$/, ''), unit_price: line.unit_price } : null;
      });
      // A failed ask (a 429) is asked again next time, not remembered.
      asked.catch(() => prices.delete(model));
      prices.set(model, asked);
    }
    return prices.get(model);
  }

  async function submit(model, input, signal) {
    const out = await call(`${QUEUE}/${model}`, { method: 'POST', body: input, signal });
    return { request_id: out.request_id, status_url: out.status_url, response_url: out.response_url, cancel_url: out.cancel_url };
  }

  async function poll(job) {
    if (job.signal?.aborted) {
      await call(job.cancel_url, { method: 'PUT' }).catch(() => {});
      return { state: 'failed', error: 'aborted' };
    }
    const out = await call(job.status_url, { signal: job.signal });
    if (out.status === 'IN_QUEUE') return { state: 'queued' };
    if (out.status === 'IN_PROGRESS') return { state: 'running' };
    if (out.status === 'COMPLETED') return out.error ? { state: 'failed', error: `${out.error_type ?? 'error'}: ${out.error}` } : { state: 'done' };
    return { state: 'failed', error: `unknown fal status ${out.status}` };
  }

  /** Download a fal CDN file (public links; the key is not sent there) → the file path. */
  async function download(url, contentType, outDir, name, fallbackExt, signal) {
    const response = await doFetch(url, { signal });
    if (!response.ok) throw new Error(`fal: download of ${name} failed (${response.status})`);
    const ext = EXT[contentType] || path.extname(new URL(url).pathname).slice(1) || fallbackExt;
    await mkdir(outDir, { recursive: true });
    const file = path.join(outDir, `${name}.${ext}`);
    await writeFile(file, Buffer.from(await response.arrayBuffer()));
    return file;
  }

  return { call, meta, licence, price, submit, poll, download };
}

export function createFalProvider({ imageModel, videoModel, draftVideoModel, actionVideoModel, fetch: doFetch = globalThis.fetch, env = process.env } = {}) {
  if (!imageModel && !videoModel) throw new Error('fal: name a model, imageModel and/or videoModel (fal endpoint ids, e.g. "fal-ai/flux/dev")');
  const client = createFalClient({ fetch: doFetch, env });
  const { call, meta } = client;

  function modelFor(step, tier, brief) {
    const action = step === 'video' && actionVideoModel && brief?.reference && !brief.reference.audio;
    const model = step === 'image' ? imageModel : action ? actionVideoModel : (tier === 'draft' && draftVideoModel) || videoModel;
    if (!model) throw new Error(`fal: no model set for the ${step} step`);
    return model;
  }

  async function plan(brief, step, tier) {
    const model = modelFor(step, tier, brief);
    const info = await meta(model);
    const props = inputProperties(info?.openapi);
    const video = step === 'video' ? brief.video : null;
    if (step === 'video' && !video) throw new Error(`fal: brief ${brief.id} has no video half`);
    const picked = video ? pickDuration(video.seconds + 2 * (video.pad_seconds ?? 0), props?.duration?.enum) : null;
    // A model whose duration is a number (kling/v4) takes a number, not the enum spelling.
    const seconds = picked != null && ['integer', 'number'].includes(props?.duration?.type) && !props?.duration?.enum ? Number(picked) : picked;
    return { model, info, props, seconds };
  }

  return {
    id: 'fal',
    steps: [imageModel && 'image', videoModel && 'video'].filter(Boolean),
    modelFor: (brief, step, tier) => modelFor(step, tier, brief),

    async quote(brief, step, tier) {
      const { model, seconds } = await plan(brief, step, tier);
      const price = await client.price(model);
      if (!price) return { amount: null, unit: 'usd' };
      const unit = price.unit;
      const quantity = { image: step === 'image' ? 1 : null, video: step === 'video' ? 1 : null, second: seconds && Number.parseFloat(seconds),
        megapixel: step === 'image' ? (brief.image.width * brief.image.height) / 1e6 : null }[unit];
      return { amount: quantity ? price.unit_price * quantity : null, unit: 'usd' };
    },

    async submit(brief, step, tier, { startFrame, signal } = {}) {
      signal?.throwIfAborted();
      const { model, props, seconds } = await plan(brief, step, tier);
      const input = step === 'image' ? await imageInput(brief.image, props)
      : brief.reference && (props?.video_urls || props?.video_url) ? await referenceInput(brief, startFrame, seconds, props)
        : await videoInput(brief, startFrame, seconds, props);
    // A model with its own draft mode (seedance-2.5) makes the draft tier cheaply when no draft model is named.
    if (step === 'video' && tier === 'draft' && !draftVideoModel && props?.draft) input.draft = true;
      const job = { provider: 'fal', model, step, ...(await client.submit(model, input, signal)) };
      // Kept off the job's JSON so a ledger can store the job as is.
      Object.defineProperty(job, 'signal', { value: signal, enumerable: false });
      return job;
    },

    poll: (job) => client.poll(job),

    async fetch(job, outDir) {
      const out = await call(job.response_url, { signal: job.signal });
      const media = job.step === 'image' ? out.images?.[0] : out.video;
      if (!media?.url) throw new Error(`fal: ${job.model} returned no ${job.step} for request ${job.request_id}`);
      // Media URLs are public fal CDN links; the key is not sent there.
      const file = await client.download(media.url, media.content_type, outDir, job.request_id, job.step === 'image' ? 'png' : 'mp4', job.signal);
      return { file, ...(out.seed != null && { seed: out.seed }), model: job.model, licence: await client.licence(job.model) };
    }
  };
}

async function imageInput(image, props) {
  const input = { prompt: image.prompt };
  // Models take either a size or an aspect ratio (nano-banana: aspect_ratio only, square by default).
  const ratio = aspect(image.width, image.height);
  if (props?.aspect_ratio?.enum?.includes(ratio) && !props?.image_size) input.aspect_ratio = ratio;
  else input.image_size = { width: image.width, height: image.height };
  if (image.negative && props?.negative_prompt) input.negative_prompt = image.negative;
  if (image.references?.length && props?.image_urls) input.image_urls = await Promise.all(image.references.map(dataUri));
  return input;
}

async function videoInput(brief, startFrame, duration, props) {
  if (!startFrame) throw new Error(`fal: the video step for ${brief.id} needs a startFrame (the approved keyframe)`);
  const input = { prompt: brief.video.prompt, image_url: await dataUri(startFrame), duration };
  framing(input, brief, props);
  if (brief.video.audio && props?.generate_audio) input.generate_audio = brief.video.audio !== 'none';
  return input;
}

// Reference to video: the layout clip to follow, the start frame and sheets, and the voice slice.
async function referenceInput(brief, startFrame, duration, props) {
  const ref = brief.reference;
  const input = { prompt: `${ref.prompt} ${brief.video.prompt}` };
  // A model that sizes the clip from the layout clip (VACE: match_input_num_frames) has no duration.
  if (!props || props.duration) input.duration = duration;
  if (props?.match_input_num_frames) input.match_input_num_frames = true;
  if (props?.match_input_frames_per_second) input.match_input_frames_per_second = true;
  // A control model (VACE depth) turns the layout clip into its control signal itself.
  if (props?.preprocess) input.preprocess = true;
  const clip = await dataUri(ref.video, { video: true });
  if (props.video_urls) input.video_urls = [clip];
  else input.video_url = clip;
  const images = [startFrame, ...ref.images.map((image) => image.file)].filter(Boolean);
  if (props.image_urls) input.image_urls = await Promise.all(images.map((file) => dataUri(file)));
  else if (props.image_url && startFrame) input.image_url = await dataUri(startFrame);
  else if (props.first_frame_url || props.ref_image_urls) {
    // VACE: the start frame opens the clip, the sheets keep the cast.
    if (props.first_frame_url && startFrame) input.first_frame_url = await dataUri(startFrame);
    const sheets = ref.images.map((image) => image.file).filter(Boolean);
    if (props.ref_image_urls && sheets.length) input.ref_image_urls = await Promise.all(sheets.map((file) => dataUri(file)));
  }
  if (ref.audio && props.audio_urls) {
    input.audio_urls = [await dataUri(ref.audio.file, { audio: true })];
    // The voice is ours; the model speaks it only so the mouths follow it.
    if (props.generate_audio) input.generate_audio = true;
  } else if (brief.video.audio && props.generate_audio) input.generate_audio = brief.video.audio !== 'none';
  framing(input, brief, props);
  return input;
}

// Aspect ratio and negative prompt, shared by both video calls.
function framing(input, brief, props) {
  // The brief's ratio, else the nearest the model offers: "auto" from a 4:5 frame can resolve to a size a model refuses
  // (fal-ai/wan/v2.2-5b, 2026-11), and the card covers and crops the clip anyway.
  const ratio = aspect(brief.image.width, brief.image.height);
  const offered = (props?.aspect_ratio?.enum ?? []).filter((value) => /^\d+:\d+$/.test(value));
  const off = (value) => { const [w, h] = value.split(':').map(Number); return Math.abs(Math.log(w / h) - Math.log(brief.image.width / brief.image.height)); };
  if (offered.length) input.aspect_ratio = offered.includes(ratio) ? ratio : offered.reduce((best, value) => (off(value) < off(best) ? value : best));
  if (brief.image.negative && props?.negative_prompt) input.negative_prompt = brief.image.negative;
}

// The input fields a model takes, from its OpenAPI document.
// shortcut: merges every schema named *Input; read the POST requestBody $ref if a model ships several inputs.
export function inputProperties(openapi) {
  const schemas = openapi?.components?.schemas;
  if (!schemas) return null;
  const inputs = Object.entries(schemas).filter(([name, schema]) => /Input$/.test(name) && schema.properties);
  if (!inputs.length) return null;
  const props = Object.assign({}, ...inputs.map(([, schema]) => schema.properties));
  return Object.fromEntries(Object.entries(props).map(([name, prop]) => [name, flattenField(prop)]));
}

// A nullable field is written anyOf [{type, enum?, minimum?, maximum?}, {type: "null"}]
// (seen 2026-12 on alibaba/wan-3.0 duration, fal-ai/nano-banana/edit aspect_ratio): lift the
// first non-null variant's type, enum and range onto the field, so callers read prop.enum and prop.type.
function flattenField(prop) {
  if (!prop || prop.type || !Array.isArray(prop.anyOf)) return prop;
  const variants = prop.anyOf.filter((variant) => variant && variant.type !== 'null');
  const withEnum = variants.find((variant) => Array.isArray(variant.enum));
  const typed = withEnum ?? variants.find((variant) => variant.type) ?? {};
  return { ...prop, ...(typed.type ? { type: typed.type } : {}), ...(withEnum ? { enum: withEnum.enum } : {}), ...(typed.minimum != null ? { minimum: typed.minimum } : {}), ...(typed.maximum != null ? { maximum: typed.maximum } : {}) };
}

// The smallest allowed duration that covers the clip, keeping the model's own
// spelling ("5", "6s"); the longest when none does. Without a list, whole seconds.
export function pickDuration(seconds, allowed) {
  // Only the numeric spellings: "auto" (seedance-2.5) is not a length.
  const numeric = (allowed ?? []).filter((value) => Number.isFinite(Number.parseFloat(value)));
  if (!numeric.length) return String(Math.ceil(seconds));
  const sorted = [...numeric].sort((a, b) => Number.parseFloat(a) - Number.parseFloat(b));
  return sorted.find((value) => Number.parseFloat(value) >= seconds) ?? sorted.at(-1);
}

function aspect(width, height) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const d = gcd(width, height);
  return `${width / d}:${height / d}`;
}

/** A local image (or, with audio: true, a sound file; with video: true, a clip) as a data: URI, which fal accepts for any URL input. */
export async function dataUri(file, { audio = false, video = false } = {}) {
  const mime = (video ? VIDEO_MIME : audio ? AUDIO_MIME : MIME)[path.extname(file).toLowerCase()];
  if (!mime) throw new Error(video ? `fal: ${file} is not an mp4, webm or mov file` : audio ? `fal: ${file} is not a wav, mp3, m4a, aac or ogg file` : `fal: ${file} is not a png, jpeg or webp image`);
  const bytes = await readFile(file);
  if (bytes.length > INLINE_LIMIT) throw new Error(`fal: ${file} is ${Math.round(bytes.length / 1048576)} MB, over the ${INLINE_LIMIT / 1048576} MB sent inline`);
  return `data:${mime};base64,${bytes.toString('base64')}`;
}
