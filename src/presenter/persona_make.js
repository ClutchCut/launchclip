// Make a persona that looks like a real person (docs/AUTHENTIC_UGC_RFC.md §9),
// after the ai-reactions kit's character method:
//
//   makePersona(dir, {brief, …})   a selfie portrait (two candidates, the least AI-looking kept),
//                                   then a six-view character sheet from it, then persona.json
//   importKit(dir, {out, rights})  ready characters (<name>-portrait + <name>-sheet) as personas
//
// What makes a face someone in particular is written down and reused in every
// prompt: one or two marks (freckles, a mole, a gap in the teeth), one
// signature accessory, plain clothes and a lived-in room. Those not given are
// drawn from the lists below, seeded by the persona's id, so every persona gets
// its own and the same id always gets the same.
import { copyFile, mkdir, readdir, rename, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createFalClient, dataUri, inputProperties } from "../generate/providers/fal.js";
import { PERSONA_SCHEMA, checkPersona } from "./persona.js";

// In the first live run, openai/gpt-image-2 gave a phone selfie with no makeup, real frizz and the
// planned marks; Flux 1.1 Ultra raw added lip gloss and eyeliner. Its edit model keeps the face on the sheet.
export const PORTRAIT_MODEL = "openai/gpt-image-2";
export const SHEET_MODEL = "openai/gpt-image-2/edit";

export const MARKS = Object.freeze([
  "light freckles across the nose and cheeks", "a small mole on one cheek", "a small gap between the front teeth",
  "faint acne marks on the chin", "a slightly crooked nose", "a small scar through one eyebrow",
  "faint shadows under the eyes", "a small beauty mark above the lip", "slightly uneven eyebrows"
]);
export const ACCESSORIES = Object.freeze([
  "small gold hoop earrings", "thin wire-framed glasses", "a thin silver nose ring", "a thin cross necklace",
  "small silver stud earrings", "a thin gold chain necklace", "a black hair tie on the wrist", "a small septum ring"
]);
export const ROOMS = Object.freeze([
  { room: "a messy bedroom", light: "soft daylight from a window on one side", behind: "an unmade bed and a white wall with a small string of fairy lights" },
  { room: "a small kitchen at night", light: "warm lamp light", behind: "a kettle, a few mugs and a cluttered counter" },
  { room: "a dorm room", light: "a cool overhead light and a desk lamp", behind: "a corkboard with photos and a stack of books" },
  { room: "a lived-in living room", light: "late-afternoon window light", behind: "a sofa with a throw blanket and a plant" },
  { room: "a small bathroom", light: "a bright light over the mirror", behind: "a towel on a hook and a shelf of bottles" }
]);
export const TOPS = Object.freeze(["a plain grey t-shirt", "a plain cream oversized hoodie", "a plain black crewneck sweatshirt", "a plain white t-shirt", "a faded navy hoodie", "a plain olive t-shirt"]);

const pickFrom = (list, seed, salt) => list[createHash("sha256").update(`${seed}:${salt}`).digest().readUInt32LE(0) % list.length];

/**
 * The persona's look: what is given, plus what is drawn for it. → {description, marks, accessory, wardrobe, room}
 * marks: given, or two drawn (never the same twice).
 */
export function characterSpec({ id, brief, marks = null, accessory = null, wardrobe = null, room = null }) {
  if (typeof brief !== "string" || brief.trim().split(/\s+/).length < 4) throw new Error('--brief: who they are, at least four words, e.g. "22-year-old woman, deep brown skin, shoulder-length box braids, slim"');
  const first = pickFrom(MARKS, id, "mark-1");
  const second = pickFrom(MARKS.filter((mark) => mark !== first), id, "mark-2");
  const place = room ? { room, light: "", behind: "" } : pickFrom(ROOMS, id, "room");
  return {
    description: brief.trim().replace(/[.\s]+$/, ""),
    marks: marks?.length ? marks : [first, second],
    accessory: accessory ?? pickFrom(ACCESSORIES, id, "accessory"),
    wardrobe: wardrobe ?? pickFrom(TOPS, id, "top"),
    room: [place.room, place.light && `in ${place.light}`, place.behind && `with ${place.behind} behind`].filter(Boolean).join(", ")
  };
}

/** The kit's selfie portrait prompt, filled from the spec (3:4). */
export function portraitPrompt(spec) {
  return [
    "Self-portrait selfie shot on an iPhone front-facing camera, vertical 3:4, at arm's length, the arm holding the phone partly in frame, the camera slightly below eye level.",
    `A fictional ${spec.description}, with ${spec.marks.join(" and ")}.`,
    `Wearing ${spec.wardrobe} and one signature accessory: ${spec.accessory}.`,
    `${capital(spec.room)}.`,
    "Neutral relaxed expression, looking into the lens. Phone-sensor grain, realistic skin pores and texture, natural imperfections, slight shine on the forehead, a few loose hair strands.",
    "No makeup: no lip gloss, no lipstick, no eyeliner, no mascara, no contour. No retouch, no smooth-skin filter, no beauty filter, no AI look, no text."
  ].join(" ");
}

/** The kit's six-view character sheet prompt, with the portrait as the reference (16:9). */
export function sheetPrompt(spec) {
  return [
    "Character turnaround sheet of the person from the reference photo, six views: full body front, side and back, and super close-up front, side and back.",
    `Strictly keep 100% of the face, hair, body, clothing and every detail from the reference: ${[spec.description, ...spec.marks, spec.accessory, spec.wardrobe].filter(Boolean).join("; ")}. Add no marks, moles or features that are not in the reference.`,
    "They wear plain jeans and white sneakers for the full-body views.",
    "Clean grey background, consistent and natural lighting, photorealistic, realistic skin texture with visible pores, no skin smoothing, no text, no labels."
  ].join(" ");
}

const PICK_SCHEMA = Object.freeze({ type: "object", additionalProperties: false, required: ["pick", "reason"], properties: { pick: { type: "number" }, reason: { type: "string" } } });
const SHEET_SCHEMA = Object.freeze({ type: "object", additionalProperties: false, required: ["ok", "problems"], properties: { ok: { type: "boolean" }, problems: { type: "array", items: { type: "string" } } } });
const SEEN_SCHEMA = Object.freeze({ type: "object", additionalProperties: false, required: ["visible", "other", "accessory"], properties: { visible: { type: "array", items: { type: "string" } }, other: { type: "array", items: { type: "string" } }, accessory: { type: "string" } } });
const DESCRIBE_SCHEMA = Object.freeze({ type: "object", additionalProperties: false, required: ["description", "marks", "accessory", "wardrobe"], properties: { description: { type: "string" }, marks: { type: "array", items: { type: "string" } }, accessory: { type: "string" }, wardrobe: { type: "string" } } });

/**
 * One image on fal from a model's own schema: the prompt, the aspect (ratio or size), raw mode where
 * offered (Flux Ultra: less polished, more like a phone), references where taken. → the saved file
 */
export async function falImage(client, model, { prompt, aspect, references = [], out, pollMs = 2000 }) {
  const props = inputProperties((await client.meta(model))?.openapi);
  const input = { prompt };
  const [w, h] = aspect.split(":").map(Number);
  // Some models name their sizes instead (openai/gpt-image-2: portrait_4_3, landscape_16_9).
  const named = { "3:4": "portrait_4_3", "9:16": "portrait_16_9", "4:3": "landscape_4_3", "16:9": "landscape_16_9", "1:1": "square_hd" }[aspect];
  const sizes = (props?.image_size?.anyOf ?? [props?.image_size]).flatMap((option) => option?.enum ?? []);
  if (!props || props.aspect_ratio?.enum?.includes(aspect) || (props.aspect_ratio && !props.aspect_ratio.enum)) input.aspect_ratio = aspect;
  else if (sizes.includes(named)) input.image_size = named;
  else if (props.image_size) input.image_size = { width: Math.round((1536 * w) / Math.max(w, h)), height: Math.round((1536 * h) / Math.max(w, h)) };
  if (props?.raw) input.raw = true;
  if (props?.output_format?.enum?.includes("jpeg")) input.output_format = "jpeg";
  if (references.length) {
    if (props && !props.image_urls) throw new Error(`${model} takes no reference images (image_urls); pick an edit model, e.g. ${SHEET_MODEL}`);
    input.image_urls = await Promise.all(references.map((file) => dataUri(file)));
  }
  const job = await client.submit(model, input);
  for (;;) {
    const status = await client.poll(job);
    if (status.state === "done") break;
    if (status.state === "failed") throw new Error(`${model}: ${status.error}`);
    await sleep(pollMs);
  }
  const result = await client.call(job.response_url);
  const image = result.images?.[0] ?? result.image;
  if (!image?.url) throw new Error(`${model} returned no image for request ${job.request_id}`);
  await rename(await client.download(image.url, image.content_type, path.dirname(out), job.request_id, "jpg"), out);
  return out;
}

const image = async (file) => ({ url: await dataUri(file), detail: "high" });

/**
 * Make a persona in dir: portrait candidates, the best kept as portrait.jpg, the sheet, persona.json.
 * options: {id, brief, marks?, accessory?, wardrobe?, room?, portrait? (a file to use instead of
 * generating; needs rights), rights?, candidates = 2, model, sheetModel, judge? (a runStructured client),
 * voice?, set?, client?, notice}. PAID: about $0.06 a portrait candidate and $0.15 for the sheet on the defaults.
 */
export async function makePersona(dir, options = {}) {
  const { brief, portrait: given = null, candidates = 2, model = PORTRAIT_MODEL, sheetModel = SHEET_MODEL, judge = null, notice = () => {}, env = process.env } = options;
  const id = options.id ?? path.basename(path.resolve(dir)).toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  if (given && !options.rights) throw new Error("--portrait is your own image: say whose it is with --rights owned|licensed|consented");
  const spec = characterSpec({ id, brief, marks: options.marks, accessory: options.accessory, wardrobe: options.wardrobe, room: options.room });
  const client = options.client ?? createFalClient({ env });
  await mkdir(dir, { recursive: true });
  const portrait = path.join(dir, "portrait.jpg");
  const made = { portrait_model: given ? null : model, sheet_model: sheetModel, candidates: [] };
  if (given) await copyFile(given, portrait);
  else {
    const count = Math.max(1, Math.min(4, Number(candidates) || 2));
    for (let n = 1; n <= count; n++) {
      notice(`persona: portrait candidate ${n} of ${count} on ${model}`);
      made.candidates.push(path.basename(await falImage(client, model, { prompt: portraitPrompt(spec), aspect: "3:4", out: path.join(dir, `portrait-${n}.jpg`) })));
    }
    let pick = 1;
    if (judge && count > 1) {
      const { value } = await judge.runStructured({
        instructions: "You pick the photo that looks most like a real phone selfie and least like AI. Look closely at teeth, ears, hair edges and loose strands, hands and fingers, skin texture (pores, uneven tone, marks) and the background. Reject smooth, plastic or symmetrical faces.",
        input: `There are ${count} candidates, images 1 to ${count}. Answer with the number of the best one and a short reason.`,
        images: await Promise.all(made.candidates.map((file) => image(path.join(dir, file)))), schema: PICK_SCHEMA, maxOutputTokens: 400
      });
      if (Number.isInteger(value.pick) && value.pick >= 1 && value.pick <= count) pick = value.pick;
      notice(`persona: the judge kept candidate ${pick} (${value.reason})`);
    } else if (count > 1) notice(`persona: kept candidate 1; look at portrait-*.jpg and rerun with --portrait <file> --rights owned to use another`);
    await copyFile(path.join(dir, made.candidates[pick - 1]), portrait);
    made.picked = made.candidates[pick - 1];
  }
  // What the portrait really shows: a model may leave out a planned mark or add its own. The persona
  // records the face as made, so the sheet and every take are asked for what is there.
  if (judge) {
    const { value } = await judge.runStructured({
      instructions: `Look closely at the person in the photo. Of these planned details, list the ones clearly visible, word for word: ${spec.marks.join("; ")}. Under other, list up to two other distinctive, clearly visible details of the face (a mole and where, freckles, a scar, a gap in the teeth, uneven eyebrows); none if there are none. accessory: the visible accessory, in a short phrase, or an empty string.`,
      input: "What does this face really show?", images: [await image(portrait)], schema: SEEN_SCHEMA, maxOutputTokens: 400
    });
    const seen = [...(value.visible ?? []).filter((mark) => spec.marks.includes(mark)), ...(value.other ?? [])].map((mark) => String(mark).trim()).filter(Boolean).slice(0, 3);
    if (JSON.stringify(seen) !== JSON.stringify(spec.marks)) notice(`persona: the portrait shows ${seen.join("; ") || "no distinct marks"} (planned: ${spec.marks.join("; ")}); the persona keeps what it shows`);
    made.planned_marks = spec.marks;
    spec.marks = seen;
    if (value.accessory?.trim()) spec.accessory = value.accessory.trim();
  }
  // The sheet, from the portrait; checked for the same person, the marks kept, and skin not smoothed. One retry.
  const sheet = path.join(dir, "sheet.jpg");
  let problems = [];
  for (let attempt = 1; attempt <= (judge ? 2 : 1); attempt++) {
    notice(`persona: character sheet on ${sheetModel}${attempt > 1 ? " (again)" : ""}`);
    await falImage(client, sheetModel, { prompt: sheetPrompt(spec), aspect: "16:9", references: [portrait], out: sheet });
    if (!judge) break;
    const { value } = await judge.runStructured({
      instructions: "Image 1 is a selfie of a person; image 2 is a character sheet that must show the same person. Check that it is the same person in every view (face, hair, skin tone), that these details are kept and none added: " + [...spec.marks, spec.accessory].join("; ") + ", and that the skin is not smoothed or airbrushed compared with the selfie. List each problem in a short phrase.",
      input: "Check the sheet against the selfie.", images: [await image(portrait), await image(sheet)], schema: SHEET_SCHEMA, maxOutputTokens: 500
    });
    problems = value.ok ? [] : value.problems ?? ["the sheet check failed it"];
    if (value.ok) break;
    notice(`persona: sheet rejected (${problems.join("; ")})`);
  }
  const persona = {
    schema: PERSONA_SCHEMA, id,
    portrait: "portrait.jpg", identity_image: "portrait.jpg", sheet: "sheet.jpg",
    identity_rights: options.rights ?? "owned",
    description: spec.description, marks: spec.marks, accessory: spec.accessory, wardrobe: spec.wardrobe, room: spec.room,
    voice: { provider: "fal", voice_id: options.voice ?? defaultVoice(spec.description) },
    set: options.set ?? "bed-sitting", gestures: "calm", keyframes: {},
    made: { ...made, ...(problems.length ? { sheet_problems: problems } : {}), at: new Date().toISOString() }
  };
  const file = path.join(dir, "persona.json");
  await writeFile(file, `${JSON.stringify(persona, null, 2)}\n`);
  const checked = checkPersona(persona, { base: dir });
  if (checked.problems.length) throw new Error(`persona ${file} cannot be used:\n- ${checked.problems.join("\n- ")}`);
  return { file, persona, problems };
}

// An ElevenLabs voice name for fal speech: one that suits the brief, to change in the file.
function defaultVoice(description) {
  return /\b(man|guy|male|boy|dad|father|him)\b/i.test(description) ? "Chris" : "Jessica";
}

/**
 * Import ready characters: every <name>-portrait.(jpg|png) with a <name>-sheet beside it becomes
 * <out>/<name>/persona.json. rights is required (whose likeness it is). With a judge, the description,
 * marks, accessory and clothes are read from the images; without one they are left for you to fill in.
 */
export async function importKit(dir, { out = "personas", rights, judge = null, notice = () => {} } = {}) {
  if (!rights) throw new Error("import-kit needs --rights owned|licensed|consented: whose likeness these are");
  const files = await readdir(dir);
  const names = files.map((file) => /^(.+)-portrait\.(jpe?g|png|webp)$/i.exec(file)?.[1]).filter(Boolean);
  if (!names.length) throw new Error(`no <name>-portrait images in ${dir}`);
  const made = [];
  for (const name of names) {
    const sheet = files.find((file) => new RegExp(`^${name}-sheet\\.(jpe?g|png|webp)$`, "i").test(file));
    const portrait = files.find((file) => new RegExp(`^${name}-portrait\\.`, "i").test(file));
    const id = name.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
    const target = path.join(out, id);
    if (existsSync(path.join(target, "persona.json"))) { notice(`persona: ${id} exists, left as it is`); continue; }
    await mkdir(target, { recursive: true });
    await copyFile(path.join(dir, portrait), path.join(target, `portrait${path.extname(portrait)}`));
    if (sheet) await copyFile(path.join(dir, sheet), path.join(target, `sheet${path.extname(sheet)}`));
    let look = { description: `fictional person shown in the ${name} portrait and sheet`, marks: [], accessory: null, wardrobe: "the clothes in the portrait" };
    if (judge) {
      const { value } = await judge.runStructured({
        instructions: "Describe the person in the photo for a video prompt. description: age range, gender, skin tone, eyes, eyebrows, hair (colour, length, texture), build, in one phrase. marks: each visible distinguishing detail (freckles, moles and where, a gap in the teeth, scars, acne marks). accessory: the one most noticeable accessory, or an empty string. wardrobe: the top they wear.",
        input: "Describe this person.", images: [await image(path.join(target, `portrait${path.extname(portrait)}`))], schema: DESCRIBE_SCHEMA, maxOutputTokens: 500
      });
      look = { description: value.description, marks: value.marks ?? [], accessory: value.accessory || null, wardrobe: value.wardrobe || look.wardrobe };
    } else notice(`persona: ${id}: fill in description, marks and accessory in ${path.join(target, "persona.json")} (or import with --judge fal to read them from the image)`);
    const persona = {
      schema: PERSONA_SCHEMA, id, portrait: `portrait${path.extname(portrait)}`, identity_image: `portrait${path.extname(portrait)}`,
      ...(sheet ? { sheet: `sheet${path.extname(sheet)}` } : {}), identity_rights: rights,
      description: look.description, marks: look.marks, ...(look.accessory ? { accessory: look.accessory } : {}), wardrobe: look.wardrobe,
      voice: { provider: "fal", voice_id: defaultVoice(look.description) }, set: "bed-sitting", gestures: "calm", keyframes: {}
    };
    await writeFile(path.join(target, "persona.json"), `${JSON.stringify(persona, null, 2)}\n`);
    made.push({ id, file: path.join(target, "persona.json"), sheet: Boolean(sheet) });
  }
  return made;
}

function capital(text) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}
