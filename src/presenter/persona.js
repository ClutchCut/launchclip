// Personas and sets for a generated presenter (docs/GENERATED_PRESENTER_RFC.md §5, §6.2).
//
// A persona is a saved presenter, reused across a series so the same person
// and voice appear in every video:
//
//   { id, identity_image, identity_rights: "owned" | "licensed" | "consented",
//     description, voice: {provider, voice_id, brief?}, set: "<preset id>" | {scene, framing, light},
//     wardrobe, prop?, energy?, gestures?: "calm" | "lively", keyframes?: {"<set id>": "<still>"},
//     portrait?, sheet?, marks?: ["<a freckle, mole or scar>"], accessory?, room? }
//
// identity_rights has no default: a persona without it does not load. Paths
// are relative to the persona file. `portrait` is the face close-up (an alias
// of identity_image) and `sheet` a six-view character sheet; with both, the
// reference route shows the model the person from every angle. `marks` and
// `accessory` are the details that make a face someone in particular, and go
// into every prompt (docs/AUTHENTIC_UGC_RFC.md §9).
import { CAMERA_MODES } from "./rig.js";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PACKAGE_ROOT } from "../runtime_paths.js";

export const PERSONA_SCHEMA = "launchclip.persona.v1";
export const IDENTITY_RIGHTS = Object.freeze({
  owned: "generated for us, or our own likeness",
  licensed: "a paid model release is on file",
  consented: "a real person agreed in writing to this use"
});
export const SETS_FILE = path.join(PACKAGE_ROOT, "kit", "presenter", "sets.json");
export const DEFAULT_ENERGY = "expressive, charismatic, confident and slightly playful";

let setsCache = null;

/** The set presets in kit/presenter/sets.json → [{id, title, scene, framing, light}]. */
export async function loadSets() {
  setsCache ??= JSON.parse(await readFile(SETS_FILE, "utf8")).sets;
  return setsCache;
}

/** A set by preset id, or an inline {scene, framing, light}. */
export async function resolveSet(set) {
  if (set && typeof set === "object") {
    for (const field of ["scene", "framing", "light"]) {
      if (typeof set[field] !== "string" || !set[field].trim()) throw new Error(`an inline set needs ${field} (text)`);
    }
    if (set.camera !== undefined && !Object.hasOwn(CAMERA_MODES, set.camera)) throw new Error(`an inline set's camera must be one of ${Object.keys(CAMERA_MODES).join(", ")}`);
    return { id: set.id ?? "custom", title: set.title ?? "Custom set", scene: set.scene.trim(), framing: set.framing.trim(), light: set.light.trim(), ...(set.camera ? { camera: set.camera } : {}) };
  }
  const sets = await loadSets();
  const found = sets.find((entry) => entry.id === set);
  if (!found) throw new Error(`unknown set "${set}". Sets: ${sets.map((entry) => entry.id).join(", ")}`);
  return found;
}

/**
 * Check a persona object; paths resolve against `base`. → {persona, problems}
 * where problems is empty when it can be used. Files are checked to exist.
 */
export function checkPersona(raw, { base = process.cwd() } = {}) {
  const problems = [];
  const persona = raw && typeof raw === "object" ? { ...raw } : {};
  if (!raw || typeof raw !== "object") return { persona, problems: ["a persona is a JSON object"] };
  if (typeof persona.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(persona.id)) problems.push("id: lower-case letters, digits and hyphens");
  if (!Object.hasOwn(IDENTITY_RIGHTS, persona.identity_rights)) {
    problems.push(`identity_rights is required: one of ${Object.keys(IDENTITY_RIGHTS).map((key) => `"${key}" (${IDENTITY_RIGHTS[key]})`).join(", ")}`);
  }
  if (persona.public_figure === true) problems.push("a public figure or celebrity cannot be a generated presenter");
  persona.identity_image ??= persona.portrait;
  for (const field of ["identity_image", "sheet"]) {
    if (field === "sheet" && persona.sheet == null) continue;
    if (typeof persona[field] !== "string" || !persona[field]) { problems.push(field === "sheet" ? "sheet: the character sheet image" : "identity_image (or portrait): the reference image of the presenter"); continue; }
    persona[field] = path.resolve(base, persona[field]);
    if (!existsSync(persona[field])) problems.push(`${field} not found: ${persona[field]}`);
    else if (!/\.(png|jpe?g|webp)$/i.test(persona[field])) problems.push(`${field} must be a png, jpeg or webp image`);
  }
  if (persona.portrait != null) persona.portrait = persona.identity_image;
  if (persona.marks != null && (!Array.isArray(persona.marks) || !persona.marks.every((mark) => typeof mark === "string" && mark.trim()))) problems.push('marks: a list of short phrases, e.g. ["light freckles across the nose", "a small mole on the left cheek"]');
  for (const field of ["accessory", "room"]) if (persona[field] != null && (typeof persona[field] !== "string" || !persona[field].trim())) problems.push(`${field}: text`);
  if (typeof persona.description !== "string" || persona.description.trim().split(/\s+/).length < 4) problems.push("description: a sentence of what they look like (age range, hair, skin tone, build), at least four words");
  if (typeof persona.wardrobe !== "string" || !persona.wardrobe.trim()) problems.push("wardrobe: what they wear");
  if (persona.set == null) problems.push("set: a preset id (launchclip presenter sets) or {scene, framing, light}");
  const voice = persona.voice;
  if (voice != null && (typeof voice !== "object" || typeof voice.provider !== "string")) problems.push("voice: {provider, voice_id, brief?}");
  const keyframes = {};
  for (const [set, file] of Object.entries(persona.keyframes ?? {})) {
    const resolved = path.resolve(base, String(file));
    if (!existsSync(resolved)) problems.push(`keyframes.${set} not found: ${resolved}`);
    keyframes[set] = resolved;
  }
  persona.keyframes = keyframes;
  if (persona.gestures != null && persona.gestures !== "calm" && persona.gestures !== "lively") problems.push('gestures: "calm" (the default: slow, small hand movements, which smear less) or "lively"');
  persona.energy = typeof persona.energy === "string" && persona.energy.trim() ? persona.energy.trim() : DEFAULT_ENERGY;
  return { persona, problems };
}

/** Read and check a persona file; throws with every problem when it cannot be used. */
export async function loadPersona(file) {
  const raw = JSON.parse(await readFile(file, "utf8"));
  const { persona, problems } = checkPersona(raw, { base: path.dirname(path.resolve(file)) });
  if (problems.length) throw new Error(`persona ${file} cannot be used:\n- ${problems.join("\n- ")}`);
  return persona;
}

/** The details that make the face someone in particular, as one phrase for a prompt, or "" when the persona names none. */
export function identityDetails(persona) {
  const marks = (persona.marks ?? []).map((mark) => String(mark).trim().replace(/[.\s]+$/, "")).filter(Boolean);
  const parts = [...marks, persona.accessory ? String(persona.accessory).trim().replace(/[.\s]+$/, "") : null].filter(Boolean);
  return parts.join(", ");
}

/** A starter persona to fill in (launchclip presenter persona init). */
export function personaTemplate(id = "my-presenter") {
  return {
    schema: PERSONA_SCHEMA,
    id,
    identity_image: "identity.png",
    identity_rights: "owned",
    description: "woman in her late twenties, shoulder-length dark brown hair, warm olive skin, slim build",
    voice: { provider: "fal", voice_id: "Jessica", brief: "a warm, natural female voice (an ElevenLabs voice name or id; provider fal, elevenlabs or kokoro)" },
    set: "armchair-night",
    wardrobe: "an oversized cream knitted sweater and loose grey trousers",
    prop: "She holds a small white wired earphone microphone close to her mouth, the cable hanging across her sweater.",
    energy: DEFAULT_ENERGY,
    keyframes: {}
  };
}
