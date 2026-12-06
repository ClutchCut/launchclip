// Your formats: cards saved from analysed references, so a proven structure
// can be named in any prompt ("(format card: <id>)") without the original
// folder (guide: docs/guide/references.md).
//
//   saveFormat(target, flags, env) → {id, file, card, prompt}: a checked breakdown → <LAUNCHCLIP_HOME>/formats/<id>/card.json
//   listFormats(env)               → your cards, most proven first, each with its prompt
//   runFormatCommand(action, target, flags) → save | list | show
//
// A card keeps the structure and the measures only: format, editing style,
// hook kinds, beats ({role, does, at}), the measured pace, the borrow notes and
// where it came from. The video, transcript, captions, pictures, spoken hook
// and its formula are another person's and are never copied.
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { editingStyles } from "./editing_style.js";
import { CARD_SCHEMA, RECIPES_DIR, formatNames, formatPrompt, formatsDir } from "./format_card.js";
import { BREAKDOWN_FILE, referenceSettings, resolveReference } from "./reference.js";
import { nichesDir } from "./scoring/niche.js";

const ID = /^[a-z0-9][a-z0-9-]*$/;
const slug = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));

// A breakdown's folder: the path given, or a breakdown id under any niche's references.
async function breakdownFolder(target, flags) {
  if (existsSync(target)) return target.endsWith(".json") ? path.dirname(target) : target;
  const root = nichesDir(flags);
  for (const niche of existsSync(root) ? await readdir(root) : []) {
    const folder = path.join(root, niche, "references", String(target));
    if (existsSync(path.join(folder, BREAKDOWN_FILE))) return folder;
  }
  throw new Error(`${target} is not a breakdown folder, nor a breakdown id under ${root} (launchclip reference add <link>)`);
}

/** The card for a checked breakdown; nothing of the original's words is in it. */
export function cardFromBreakdown(doc, { id, title, subject = null, now = new Date() } = {}) {
  const a = doc.analysis, m = doc.measured;
  const format = formatNames().find((entry) => entry.id === a.format), layout = editingStyles().find((entry) => entry.id === a.editing_style);
  const duration = m.duration_seconds > 0 ? m.duration_seconds : null;
  return {
    schema: CARD_SCHEMA, id,
    title: title ?? `${[layout?.title, format?.title].filter(Boolean).join(" · ")}${subject ? `, from ${subject.replace(/-/g, " ")}` : ""}`,
    format: a.format, layout: a.editing_style,
    hook: Object.fromEntries(["visual", "spoken", "text"].map((part) => [part, a.hook[part]?.kind ?? null])),
    ...(m.width && m.height ? { aspect: m.height > m.width ? "9:16" : m.width > m.height ? "16:9" : "1:1" } : {}),
    ...(duration ? { duration: Math.round(duration) } : {}),
    ...(referenceSettings(doc).pace ? { pace: referenceSettings(doc).pace } : {}),
    beats: a.script.beats.map((beat) => ({ role: beat.role, does: beat.does, ...(duration && Number.isFinite(beat.start) ? { at: Math.round((beat.start / duration) * 100) / 100 } : {}) })),
    measured: m,
    ...(doc.drawing ? { drawing: doc.drawing } : {}),
    borrow: a.borrow,
    provenance: { reference: doc.id, ...(doc.source.url ? { url: doc.source.url } : {}), account: doc.source.account ?? null, outlier: doc.source.outlier ?? null, ...(subject ? { subject } : {}), saved_at: now.toISOString() }
  };
}

/** Saves a checked breakdown (a folder, its BREAKDOWN.json, or its id) as a card of yours. */
export async function saveFormat(target, flags = {}, env = process.env) {
  if (!target) throw new Error("usage: launchclip format save <breakdown folder|id> [--id <name>] [--title \"...\"]");
  const folder = await breakdownFolder(String(target), flags);
  // resolveReference refuses a breakdown whose analysis is missing or does not pass `reference check`.
  const doc = await resolveReference(folder, { dir: nichesDir(flags) });
  const subject = path.basename(path.dirname(path.resolve(folder))) === "references" ? path.basename(path.dirname(path.dirname(path.resolve(folder)))) : null;
  const dir = formatsDir(env);
  let id = flags.id ? String(flags.id).toLowerCase() : slug([doc.analysis.format, doc.analysis.editing_style, subject].filter(Boolean).join("-"));
  if (!ID.test(id)) throw new Error(`--id ${flags.id}: use letters, numbers and dashes`);
  if (existsSync(path.join(RECIPES_DIR, id))) throw new Error(`${id} is a starter card's id: choose another with --id`);
  if (!flags.id) {
    // A default id that is taken by another reference's card gets a number; the same reference saved again keeps its card.
    const base = id;
    for (let n = 2; existsSync(path.join(dir, id, "card.json")) && (await readJson(path.join(dir, id, "card.json"))).provenance?.reference !== doc.id; n++) id = `${base}-${n}`;
  }
  const card = cardFromBreakdown(doc, { id, title: flags.title ? String(flags.title) : undefined, subject });
  const file = path.join(dir, id, "card.json");
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(card, null, 2)}\n`);
  return { id, file, card, prompt: cardPrompt(card) };
}

/** The topic-free prompt a card copies, as the studio shows it. */
export const cardPrompt = (card) => formatPrompt(card, editingStyles().find((entry) => entry.id === card.layout), formatNames().find((entry) => entry.id === card.format));

/** Your cards, the most proven (highest outlier) first. */
export async function listFormats(env = process.env) {
  const dir = formatsDir(env);
  const cards = [];
  for (const name of existsSync(dir) ? (await readdir(dir)).sort() : []) {
    const file = path.join(dir, name, "card.json");
    if (!existsSync(file)) continue;
    try {
      const card = await readJson(file);
      if (card.schema === CARD_SCHEMA && card.id === name) cards.push({ ...card, prompt: cardPrompt(card) });
    } catch { /* a broken card is skipped, not fatal */ }
  }
  return cards.sort((a, b) => (b.provenance?.outlier ?? 0) - (a.provenance?.outlier ?? 0));
}

/** `launchclip format save|list|show`. */
export async function runFormatCommand(action, target, flags = {}, env = process.env) {
  if (action === "save") return { action, ...await saveFormat(target, flags, env) };
  if (action === "list") return { action, folder: formatsDir(env), formats: (await listFormats(env)).map((card) => ({ id: card.id, title: card.title, format: card.format, layout: card.layout, beats: card.beats.map((beat) => beat.role).join(" → "), outlier: card.provenance?.outlier ?? null, account: card.provenance?.account ?? null, prompt: card.prompt })) };
  if (action === "show" && target) {
    const card = (await listFormats(env)).find((entry) => entry.id === String(target).toLowerCase());
    if (!card) throw new Error(`no format card ${target} in ${formatsDir(env)} (launchclip format list)`);
    return { action, file: path.join(formatsDir(env), card.id, "card.json"), ...card };
  }
  throw new Error("usage: launchclip format save <breakdown folder|id> [--id <name>] [--title \"...\"] [--dir <niches>] | list | show <id>");
}
