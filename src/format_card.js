// Formats by name (docs/FORMATS_CATALOGUE_RFC.md): the prompt a Formats-tab
// card copies, and how make reads one back.
//
//   formatPrompt(recipe, layout, format) → "Make a … video in the … format (format card: <id>). … About: "
//   namedFormat(prompt)                  → format | null ("<name> format", a title or alias of kit/formats/catalogue.json)
//   formatSettings(format)               → {skeleton} | {format} (its first backing the engine knows)
//   promptCard(prompt)                   → recipe | null ("(format card: <id>)", a starter in kit/recipes)
//   promptSettings(prompt)               → {settings, card, format, hook}: make flags the prompt pins
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { SCRIPT_FORMATS, SCRIPT_SKELETONS } from "@launchclip/core/script-formats.mjs";
import { loadSkeletonLibrary } from "./skeletons.js";
import { PACKAGE_ROOT } from "./runtime_paths.js";

export const RECIPES_DIR = path.join(PACKAGE_ROOT, "kit", "recipes");
const FORMAT_NAMES = path.join(PACKAGE_ROOT, "kit", "formats", "catalogue.json");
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

/** The starter recipe a prompt's "(format card: <id>)" tag names; an unknown id is an error. */
export function promptCard(prompt) {
  const id = String(prompt ?? "").match(TAG)?.[1]?.toLowerCase();
  if (!id) return null;
  const file = path.join(RECIPES_DIR, id, "recipe.json");
  if (!existsSync(file)) throw new Error(`the prompt names format card ${id}, which is not in kit/recipes (open the studio's Formats tab for the cards)`);
  return JSON.parse(readFileSync(file, "utf8"));
}

/**
 * The make settings a prompt pins: a card's format, profile, aspect and
 * length; else a format named "<name> format". `hook` is the card's hook in
 * words, to stand in for the tag in the text the script writer reads.
 */
export function promptSettings(prompt, { project = null } = {}) {
  const card = promptCard(prompt);
  const format = card ? formatNames().find((entry) => entry.id === card.format) ?? null : namedFormat(prompt);
  const settings = { ...formatSettings(format, { project }) };
  if (card) for (const key of ["profile", "aspect", "duration"]) if (card[key] != null) settings[key] = card[key];
  const hook = card?.hook ? `Open on ${HOOK_WORDS[card.hook.visual] ?? card.hook.visual}, say ${HOOK_WORDS[card.hook.spoken] ?? card.hook.spoken}, and show ${HOOK_WORDS[card.hook.text] ?? card.hook.text} on screen.` : null;
  // The tag is for make, not the writer: the hook goes where it was, ahead of "About:".
  const text = card ? String(prompt).replace(new RegExp(`\\s*${TAG.source}`, "i"), "").replace(/\s+About:/i, hook ? ` ${hook} About:` : " About:").replace(/ {2,}/g, " ").trim() : String(prompt);
  return { settings, card, format, hook, text: card && hook && !text.includes(hook) ? `${text} ${hook}` : text };
}
