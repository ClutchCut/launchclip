// The default look (docs/SEEDED_STYLES_RFC.md §4 amended): a video with no
// style and no brand gets one of the designed themes in kit/styles, chosen to
// fit the topic, the tone and the editing style. A seeded style only when the
// prompt asks for a new look ("surprise me", "a new look") or --seed is given.
//
//   pickTheme(text, {editingStyle, tone}) → {name, reason, candidates}
//   themeFits(pack, layout)               → whether the theme's motion fits the editing style
//   asksForNewLook(text)                  → the prompt wants a generated look
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { toneFromText } from "@launchclip/core/style-seed.mjs";
import { PACKAGE_ROOT } from "./runtime_paths.js";

const STYLES_DIR = path.join(PACKAGE_ROOT, "kit", "styles");

// Topic words → the themes that suit them, best first. A prompt can match several; earlier rows lead.
export const THEME_TOPICS = Object.freeze([
  [/\b(ai|software|app|apps|code|coding|developer|api|cli|terminal|automation|workflow|tool|tools|database|cloud|server|git|prompt)\b/, ["signal-ui", "glass-explainer", "minimal-tech"]],
  [/\b(product|launch|saas|feature|startup|dashboard|plugin|extension|gadget|device)\b/, ["minimal-tech", "signal-ui", "bold-creator"]],
  [/\b(money|finance|financial|invest\w*|interest|saving|savings|save|budget\w*|stocks?|crypto|tax|taxes|debt|loan|bank\w*|salary|wealth|retire\w*|inflation|economy)\b/, ["bold-creator", "editorial-dark", "neon-explainer"]],
  [/\b(science|space|planet\w*|star|stars|physics|chemistry|biology|math|maths|brain|body|atom\w*|quantum|universe|climate|ocean|dna|cell|cells|energy|gravity|black holes?|light|sound|evolution|weather|volcano\w*|moon|sun|earth)\b/, ["neon-explainer", "glass-explainer", "comic-print"]],
  [/\b(history|historical|ancient|empire|war|wars|century|medieval|biography|archive|documentary)\b/, ["warm-documentary", "paper-collage", "editorial-dark"]],
  [/\b(how to|how-to|tutorial|step by step|steps|guide|setup|set up|install|sharpen\w*|fix|repair)\b/, ["minimal-tech", "bold-creator", "signal-ui"]],
  [/\b(food|cook\w*|recipe|kitchen|coffee|travel|nature|garden\w*|animal\w*|horse\w*|farm\w*|craft|wood\w*|home)\b/, ["warm-documentary", "comic-print", "bold-creator"]],
  [/\b(kids?|children|fun|funny|comic|joke|cartoon|myth|myths|story|stories|game|games)\b/, ["comic-print", "neon-explainer", "bold-creator"]],
  [/\b(habit\w*|productivity|tips?|hacks?|career|motivation|fitness|gym|workout|creator|social media|tiktok|youtube|challenge)\b/, ["bold-creator", "signal-ui", "neon-explainer"]],
  [/\b(business|strategy|culture|books?|philosophy|psychology|news|politics|law|design|art)\b/, ["editorial-dark", "paper-collage", "bold-creator"]]
]);
const TONE_THEMES = Object.freeze({
  calm: ["warm-documentary", "editorial-dark", "glass-explainer"],
  serious: ["editorial-dark", "signal-ui", "warm-documentary"],
  warm: ["warm-documentary", "comic-print", "paper-collage"],
  energetic: ["bold-creator", "neon-explainer", "signal-ui"],
  playful: ["comic-print", "neon-explainer", "bold-creator"],
  premium: ["editorial-dark", "glass-explainer", "minimal-tech"],
  technical: ["signal-ui", "glass-explainer", "minimal-tech"]
});
const DEFAULT_THEMES = Object.freeze(["bold-creator", "neon-explainer", "signal-ui"]);

/** The tone a designed theme was made for (its first in TONE_THEMES), or null. */
export function themeTone(name) {
  return Object.keys(TONE_THEMES).find((tone) => TONE_THEMES[tone].includes(name)) ?? null;
}

const NEW_LOOK = /\b(surprise me|(new|fresh|different|random|unique|original|another) (look|style)|reroll)\b/i;
/** The prompt asks for a generated look rather than a designed theme. */
export const asksForNewLook = (text) => NEW_LOOK.test(String(text ?? ""));

let themes = null;
/** The designed themes in kit/styles, by name. */
export function designedThemes() {
  themes ??= new Map(readdirSync(STYLES_DIR).filter((file) => file.endsWith(".json")).sort().map((file) => {
    const pack = JSON.parse(readFileSync(path.join(STYLES_DIR, file), "utf8"));
    return [pack.name, pack];
  }));
  return themes;
}

const grammarOf = (pack) => pack.motion?.grammar?.base ?? pack.motion?.grammar ?? null;

/**
 * Whether a theme's motion fits an editing style: its grammar is one the
 * editing style uses, and it shares a transition with it (a theme's
 * transitions are the only ones the video may use). No editing style fits all.
 */
export function themeFits(pack, layout) {
  const motion = layout?.edit?.motion;
  if (!motion) return true;
  const grammar = grammarOf(pack);
  if (Array.isArray(motion.grammars) && grammar && !motion.grammars.includes(grammar)) return false;
  const own = pack.theme?.transitions;
  return !Array.isArray(own) || !Array.isArray(motion.transitions) || own.some((name) => motion.transitions.includes(name));
}

/** The designed theme for a video: the editing style's own look, else topic first, then tone, then a lively default, kept to those whose motion fits the editing style. */
export function pickTheme(text, { editingStyle = null, tone = null } = {}) {
  if (editingStyle?.style) return { name: editingStyle.style, reason: `the look of ${editingStyle.title}`, candidates: [editingStyle.style] };
  const value = String(text ?? "").toLowerCase();
  const matched = THEME_TOPICS.filter(([pattern]) => pattern.test(value));
  const toneName = tone ?? toneFromText(value);
  const candidates = [...new Set([...matched.flatMap(([, names]) => names), ...(TONE_THEMES[toneName] ?? []), ...DEFAULT_THEMES, ...designedThemes().keys()])];
  const all = designedThemes();
  const fitting = candidates.filter((name) => all.has(name) && themeFits(all.get(name), editingStyle));
  const name = fitting[0] ?? candidates[0];
  const why = [matched.length ? "the topic" : null, toneName && TONE_THEMES[toneName]?.includes(name) ? `the ${toneName} tone` : null].filter(Boolean).join(" and ") || "a lively default";
  return { name, reason: `${why}${editingStyle?.id ? `, with motion that fits ${editingStyle.id}` : ""}`, candidates: fitting };
}
