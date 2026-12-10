// The presenter prompt (docs/GENERATED_PRESENTER_RFC.md §6): one take's
// prompt from the persona, the set and the take. The performance, camera,
// realism and never-list are fixed: they are what makes a take read as a
// phone recording. Two routes:
//
//   native:  the model speaks the script itself (Wan 3.0-style image to video
//            with native audio); the prompt carries the script and the voice.
//   lipsync: the audio is made first and supplied; the prompt carries only
//            the look and the performance.
//   reference: voice first too, and the motion comes from a reference clip
//            (Video 1: the still moved by a simulated phone camera, rig.js);
//            the model only paints the persona into it and lip-syncs to
//            Audio 1 (docs/AUTHENTIC_UGC_RFC.md §7, measured in phase 0).
//
// Captions, music and B-roll are never asked of the model: LaunchClip adds
// them afterwards, from the script and the word timings.
import { createHash } from "node:crypto";
import { identityDetails } from "./persona.js";
import { CAMERA_MODES } from "./rig.js";

export const ROUTES = Object.freeze(["lipsync", "native", "reference"]);
/** Routes whose takes are made to the persona's own voice file (made first, then kept). */
export const voicedRoute = (route) => route === "lipsync" || route === "reference";
export const PROMPT_VERSION = 1;

export const NEVER = Object.freeze([
  "on-screen text, subtitles or captions",
  "cuts, transitions, graphics or B-roll",
  "background music",
  "beauty filters or artificial skin smoothing",
  "identity drift or a changing face",
  "distorted hands or extra fingers",
  "invented, repeated or skipped words",
  "exaggerated or theatrical acting",
  "logos or brand names"
]);

// Each take gets one performance beat on top of the fixed performance, so a
// multi-take video does not repeat the same open and close.
const ROLE_BEATS = Object.freeze({
  single: "They start speaking immediately, mid-thought, leaning in slightly, and end with a small smile while holding eye contact for half a second.",
  hook: "They start speaking immediately, mid-thought, leaning in slightly toward the camera as if about to share a secret.",
  body: "They settle into the explanation, with a gentle hand movement on the key words.",
  close: "They finish warmly, with a small nod and a smile, holding eye contact for half a second after the last word."
});

// How the hands move. Video models smear fast hands (measured on Kling Avatar v2, 2026-12:
// calm gestures moved about a third less, so fewer frames smeared), so calm is the default;
// persona.gestures "lively" asks for the bigger, quicker gestures of the original yap prompt.
export const GESTURES = Object.freeze({
  calm: "The free hand moves slowly and smoothly, with relaxed, small gestures close to the body: a gentle open palm or a soft point on a key word, then it rests. No fast or sweeping hand movements. Head, shoulders and upper body stay naturally animated. No static posture, no repeated gestures, no robotic movement.",
  lively: "The free hand makes natural gestures in time with the words: pinches, open palms, small points. Head, shoulders and upper body stay naturally animated. No static posture, no repeated gestures, no robotic movement."
});

/** The fixed negative, for models that take negative_prompt. */
export const negativePrompt = () => NEVER.join(", ");

/**
 * One take's prompt. persona: a loaded persona (persona.js); set: a resolved
 * set; take: {text, seconds, role}; route: "lipsync" | "native".
 * → {prompt, negative, hash}
 */
export function takePrompt({ persona, set, take, route = "lipsync", aspect = "9:16" }) {
  if (!ROUTES.includes(route)) throw new Error(`route must be one of ${ROUTES.join(", ")}`);
  if (route === "reference") return referencePrompt({ persona, take });
  const seconds = Math.max(1, Math.round(take.seconds));
  const vertical = aspect === "9:16" ? "vertical 9:16" : aspect;
  const lines = [
    `Hyper-realistic ${seconds}-second ${vertical} iPhone front-camera video of the person in the reference image.`,
    "",
    `IDENTITY: Use the reference image as the only identity reference. Keep their face, hairstyle, skin tone and build exactly the same for the whole video. ${sentence(persona.description)}${details(persona)}`,
    "",
    `SET: ${set.scene} They wear ${trimStop(persona.wardrobe)}.${persona.prop ? ` ${sentence(persona.prop)}` : ""}`,
    "",
    `PERFORMANCE: They talk as if telling a close friend something interesting. Personality: ${trimStop(persona.energy)}. Natural blinking, frequent eyebrow movement, small eye widening, quick spontaneous smiles, head tilts, small nods and the odd glance away from the camera. ${GESTURES[persona.gestures] ?? GESTURES.calm} ${(persona.gestures === "lively" ? ROLE_BEATS[take.role]?.replace("a gentle hand movement", "a little more hand movement") : ROLE_BEATS[take.role]) ?? ROLE_BEATS.body}`,
    "",
    `CAMERA: Handheld-steady iPhone front camera, ${set.framing}. Camera slightly below eye level, with space above the head. ${sentence(set.light)} Realistic skin texture with visible pores, natural shadows, slight low-light noise and phone compression. Sharp, steady detail on the face and hands.`,
    ""
  ];
  if (route === "native") {
    const voice = persona.voice?.brief ? trimStop(persona.voice.brief) : "a new, realistic voice that suits them";
    lines.push(
      "SCRIPT (say exactly this, word for word, starting immediately):",
      `"${String(take.text).replace(/"/g, "'")}"`,
      "",
      `VOICE: ${capital(voice)}. Natural conversational pace, varied intonation, small breaths and spontaneous pitch changes. Talking to a friend, not reading a script or recording an ad. Expressions, eyebrows, gestures and intensity follow the meaning of each line. Accurate lip sync.`,
      ""
    );
  } else {
    lines.push("Lip sync exactly to the supplied audio. Expressions, eyebrows, gestures and intensity follow the speech.", "");
  }
  lines.push(
    "It must feel like a spontaneous Instagram Reel a real creator filmed themselves. Prefer natural expressiveness and imperfect phone quality over polish.",
    "",
    `NEVER: ${NEVER.join("; ")}.`
  );
  const prompt = lines.join("\n");
  const negative = negativePrompt();
  const hash = `sha256:${createHash("sha256").update(JSON.stringify({ v: PROMPT_VERSION, prompt, negative, route })).digest("hex")}`;
  return { prompt, negative, hash };
}

/** The keyframe (still) prompt: the person on the set, mouth closed, before they speak. */
export function keyframePrompt({ persona, set, aspect = "9:16" }) {
  return [
    `Photorealistic ${aspect === "9:16" ? "vertical 9:16" : aspect} iPhone front-camera still of the person in the reference image, a moment before they start talking to the camera.`,
    `Keep their face, hairstyle, skin tone and build exactly as in the reference. ${sentence(persona.description)}${details(persona)}`,
    `${set.scene} They wear ${trimStop(persona.wardrobe)}.${persona.prop ? ` ${sentence(persona.prop)}` : ""}`,
    `Framing: ${set.framing}, camera slightly below eye level, space above the head. ${sentence(set.light)}`,
    "Relaxed natural expression, mouth closed, looking into the lens. Realistic skin texture with visible pores, natural shadows, slight phone noise. No text, no logos, no filters."
  ].join("\n");
}

// Only for a persona that names its marks or accessory, so older personas keep their prompts (and their takes).
function details(persona) {
  const named = identityDetails(persona);
  return named ? ` Keep exactly these details: ${named}. Do not add moles, marks or features that are not in the reference.` : "";
}

// The camera of Video 1, in words, per camera mode (rig.js).
const HELD = Object.freeze({
  "selfie-handheld": "held at arm's length in their own hand",
  "selfie-walking": "held at arm's length in their own hand while they walk",
  propped: "propped up on a dashboard or a shelf",
  tripod: "on a small tripod",
  "held-by-friend": "held by a friend standing in front of them"
});

/**
 * The reference route's prompt (phase 0's swap prompt, after the ai-reactions kit): Video 1 carries
 * the camera, the images carry the person, Audio 1 carries the words. take.camera is a rig mode.
 */
function referencePrompt({ persona, take }) {
  const mode = CAMERA_MODES[take.camera] ? take.camera : "selfie-handheld";
  const images = persona.sheet ? "Image 1 (character sheet) and Image 2 (face close-up)" : "Image 1";
  const looks = [trimStop(persona.description), identityDetails(persona), `wearing ${trimStop(persona.wardrobe)}`].filter(Boolean).join("; ");
  const motion = mode === "tripod" ? "its stillness" : "its handheld shake, small reframes";
  const hands = persona.gestures === "lively" ? GESTURES.lively : "Their free hand stays mostly out of frame; at most a small, slow gesture close to the body.";
  const lines = [
    `Video 1 is the camera only: a phone ${HELD[mode]}, with its exact framing, camera angle and distance, ${motion}, auto-exposure changes and timing. Do not zoom, reframe, stabilize or smooth the camera of Video 1.`,
    `Replace the still person in Video 1 with the person from ${images}: ${looks}. Use the images only for their looks and ignore their pose, framing and background. Keep the room and the light of Video 1.`,
    `They talk to the phone camera, saying the words of Audio 1 word for word, their lips matching Audio 1 exactly, as if telling a close friend something. Personality: ${trimStop(persona.energy)}. Natural blinks every 2 to 5 seconds, their eyes mostly on their own image on the screen just below the lens, a brief glance away while thinking, small natural head movements, no rapid eye movements. ${hands} ${ROLE_BEATS[take.role] ?? ROLE_BEATS.body}`,
    "Do not add moles, marks or features that are not in the images. No text, captions, subtitles, logos or watermarks. Front-camera iPhone look: realistic skin texture with visible pores, uneven tone, slight noise and mild compression. No beauty filter, no skin smoothing, no makeup look."
  ];
  const prompt = lines.join("\n\n");
  const negative = negativePrompt();
  const hash = `sha256:${createHash("sha256").update(JSON.stringify({ v: PROMPT_VERSION, prompt, negative, route: "reference" })).digest("hex")}`;
  return { prompt, negative, hash };
}

function trimStop(text) {
  return String(text ?? "").trim().replace(/[.\s]+$/, "");
}

function sentence(text) {
  const value = trimStop(text);
  return value ? `${capital(value)}.` : "";
}

function capital(text) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}
