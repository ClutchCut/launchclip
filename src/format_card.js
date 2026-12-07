// Formats by name (docs/FORMATS_CATALOGUE_RFC.md): the prompt a Formats-tab
// card copies, and how make reads one back.
//
//   formatPrompt(recipe, layout, format) → "Make a … video in the … format (format card: <id>). … About: "
//   namedFormat(prompt)                  → format | null ("<name> format", a title or alias of kit/formats/catalogue.json)
//   formatSettings(format)               → {skeleton} | {format} (its first backing the engine knows)
//   promptCard(prompt)                   → recipe | card | null ("(format card: <id>)": your formats, community kits, then kit/recipes)
//   kitDir(id, file)                     → a learned kit's folder: yours, then kit/community
//   cardReference(card)                  → a saved card as the reference make builds on | null for a starter
//   promptSettings(prompt)               → {settings, card, format, hook, reference}: make flags the prompt pins
//
// Your formats are cards saved from analysed references (`launchclip format
// save`, src/format_library.js) in <LAUNCHCLIP_HOME>/formats/<id>/card.json.
// A card of yours wins over a starter with the same id: it is the one you copied.
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCRIPT_FORMATS, SCRIPT_SKELETONS } from "@launchclip/core/script-formats.mjs";
import { loadSkeletonLibrary } from "./skeletons.js";
import { PACKAGE_ROOT } from "./runtime_paths.js";

export const RECIPES_DIR = path.join(PACKAGE_ROOT, "kit", "recipes");
// Community kits (docs/LEARNED_STYLES_RFC.md §6.1), shipped with LaunchClip: looked up after the person's own.
export const COMMUNITY_DIR = path.join(PACKAGE_ROOT, "kit", "community");
const FORMAT_NAMES = path.join(PACKAGE_ROOT, "kit", "formats", "catalogue.json");
export const CARD_SCHEMA = "launchclip.format-card.v1";
export const formatsDir = (env = process.env) => path.join(path.resolve(env.LAUNCHCLIP_HOME || path.join(os.homedir(), ".launchclip")), "formats");
const TAG = /\(format card: ([a-z0-9][a-z0-9-]*)\)/i;
// The hook kinds a card pins, in words the script writer reads.
export const HOOK_WORDS = Object.freeze({ "the-thing-itself": "the thing itself, close up", "unusual-image": "an image that does not fit the feed", "subject-motion": "a fast move on the first frame", "pattern-interrupt": "a cut on the beat", "bold-claim": "a strong claim", "curiosity-gap": "a question it answers later", "personal-stake": "what you stand to gain or lose", contrast: "two things set against each other", claim: "the promise in a few words", question: "the question it answers", label: "names what you see" });

const sentence = (text) => String(text ?? "").trim().replace(/\.$/, "");
const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);

/** The topic-free prompt a format card copies: the style and format, one line on each, its tag, then "About: ". */
export function formatPrompt(recipe, layout, format) {
  const style = layout?.title ?? recipe.layout, name = format?.title ?? recipe.format;
  const lines = [format?.definition && `${name}: ${lowerFirst(sentence(format.definition))}.`, layout?.definition && `${style}: ${lowerFirst(sentence(layout.definition))}.`];
  return [`Make a${/^[aeiou]/i.test(style) ? "n" : ""} ${style.toLowerCase()} video in the ${name} format (format card: ${recipe.id}).`, ...lines.filter(Boolean), "About: "].join(" ");
}

let formats = null;
export function formatNames() {
  formats ??= JSON.parse(readFileSync(FORMAT_NAMES, "utf8")).formats;
  return formats;
}

const words = (text) => ` ${String(text ?? "").toLowerCase().replace(/[^a-z0-9&]+/g, " ").trim()} `;

/** The format a prompt names as "<title or alias> format" (so "an explainer about X" stays unpinned); the longest name wins. */
export function namedFormat(prompt, list = formatNames()) {
  const text = words(prompt);
  let best = null;
  for (const format of list) {
    for (const name of [format.title, format.id, ...(format.aliases ?? [])]) {
      const needle = words(`${name} format`);
      if (text.includes(needle) && (!best || needle.length > best.length)) best = { format, length: needle.length };
    }
  }
  return best?.format ?? null;
}

/** The make setting a format resolves to: its first backing that is a skeleton (library or script format's), else a script format. */
export function formatSettings(format, { project = null } = {}) {
  const library = new Set(loadSkeletonLibrary({ project }).skeletons.map((skeleton) => skeleton.id));
  for (const id of format?.backed_by ?? []) {
    if (library.has(id) || SCRIPT_SKELETONS[id]) return { skeleton: id };
    if (SCRIPT_FORMATS[id]) return { format: id };
  }
  return {};
}

/**
 * A learned style's kit folder (RFC §6): the person's own (<LAUNCHCLIP_HOME>/formats/<id>), then a community
 * kit (kit/community/<id>), the first holding `file`; null when neither does.
 */
export function kitDir(id, file = "card.json", { env = process.env } = {}) {
  return [path.join(formatsDir(env), id), path.join(COMMUNITY_DIR, id)].find((dir) => /^[a-z0-9][a-z0-9-]*$/.test(id) && existsSync(path.join(dir, file))) ?? null;
}

/**
 * The card a prompt's "(format card: <id>)" tag names: yours first, then a community kit's, then a starter; an
 * unknown id is an error. With no tag, `style` naming a learned kit gives that kit's card (`--style <kit>`).
 */
export function promptCard(prompt, { env = process.env, style = null } = {}) {
  const tagged = String(prompt ?? "").match(TAG)?.[1]?.toLowerCase();
  const id = tagged ?? (typeof style === "string" && kitDir(style.toLowerCase(), "card.json", { env }) ? style.toLowerCase() : null);
  if (!id) return null;
  const kit = kitDir(id, "card.json", { env });
  const file = kit ? path.join(kit, "card.json") : [path.join(RECIPES_DIR, id, "recipe.json")].find((candidate) => existsSync(candidate));
  if (!file) throw new Error(`the prompt names format card ${id}, which is not in kit/recipes, kit/community or ${formatsDir(env)} (launchclip format list, or the studio's Formats tab)`);
  return JSON.parse(readFileSync(file, "utf8"));
}

/**
 * A saved card in the shape of a breakdown, so make builds on it exactly as on
 * --reference: its beats drive the script, its measures the pace and the
 * critic. Only what the card keeps is there: no words of the original.
 */
export function cardReference(card) {
  if (card?.schema !== CARD_SCHEMA) return null;
  const part = (kind) => (kind ? { kind } : null);
  const duration = card.measured?.duration_seconds ?? card.duration ?? 0;
  return {
    id: card.provenance?.reference ?? card.id,
    source: { url: card.provenance?.url ?? null, account: card.provenance?.account ?? null, outlier: card.provenance?.outlier ?? null },
    measured: card.measured ?? {},
    analysis: {
      summary: card.title, format: card.format, editing_style: card.layout,
      hook: { visual: part(card.hook?.visual), spoken: part(card.hook?.spoken), text: part(card.hook?.text) },
      script: { beats: (card.beats ?? []).map((beat) => ({ role: beat.role, start: Math.round((beat.at ?? 0) * duration * 100) / 100, does: beat.does })) },
      borrow: card.borrow ?? [], leave: [], why_it_may_work: []
    }
  };
}

/**
 * The make settings a prompt pins: a card's format, profile, aspect, length
 * and pace; else a format named "<name> format". `reference`: a saved card's
 * beats and measures, which make builds on as it would on --reference. `hook` is the card's hook in
 * words, to stand in for the tag in the text the script writer reads.
 */
export function promptSettings(prompt, { project = null, env = process.env, style = null } = {}) {
  const card = promptCard(prompt, { env, style });
  const format = card ? formatNames().find((entry) => entry.id === card.format) ?? null : namedFormat(prompt);
  const settings = { ...formatSettings(format, { project }) };
  if (card) for (const key of ["profile", "aspect", "duration", "pace"]) if (card[key] != null) settings[key] = card[key];
  // A learned kit's card brings its style (template/style.json): a kit is a named style when the prompt names it (RFC §6).
  if (card && kitDir(card.id, path.join("template", "style.json"), { env })) settings.style = card.id;
  // A saved card's hook may lack a part (a video with no words on screen): only the parts it has are said.
  const parts = card?.hook ? [["Open on", card.hook.visual], ["say", card.hook.spoken], ["show", card.hook.text, " on screen"]].filter(([, kind]) => kind).map(([verb, kind, end = ""]) => `${verb} ${HOOK_WORDS[kind] ?? kind}${end}`) : [];
  const hook = parts.length ? `${parts.length > 1 ? `${parts.slice(0, -1).join(", ")}, and ${parts.at(-1)}` : parts[0]}.`.replace(/^./, (first) => first.toUpperCase()) : null;
  // The tag is for make, not the writer: the hook goes where it was, ahead of "About:".
  const text = card ? String(prompt).replace(new RegExp(`\\s*${TAG.source}`, "i"), "").replace(/\s+About:/i, hook ? ` ${hook} About:` : " About:").replace(/ {2,}/g, " ").trim() : String(prompt);
  return { settings, card, format, hook, reference: cardReference(card), text: card && hook && !text.includes(hook) ? `${text} ${hook}` : text };
}
