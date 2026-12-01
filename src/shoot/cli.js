// launchclip shoot <action> <block>: one sitting, several videos
// (docs/guide/shoot-block.md). Every action reads the block folder and can be
// run again.
import { rm } from "node:fs/promises";
import path from "node:path";
import { writeFileAtomic } from "../atomic_write.js";
import { OLD_SHEET_FILE, SHEET_FILE, readPlan } from "./block.js";
import { formatIdeas, pickIdeas, proposeIdeas, writePlan } from "./ideas.js";
import { draftVideo, retimeVideo } from "./draft.js";
import { blockVideos, formatMake, makeBlock } from "./make.js";
import { sheetMarkdown, shootSheet } from "./plan.js";
import { assignTake, formatIngest, ingestFootage, readTakes, takesReport } from "./takes.js";

export const SHOOT_ACTIONS = Object.freeze(["ideas", "pick", "plan", "list", "ingest", "assign", "make", "draft", "retime", "status"]);

/** → {text, json, failed?}: what to print, and whether the command exits 1. */
export async function runShootCommand([given, target, ...more], flags = {}, io = {}) {
  // The shot list was called the shoot sheet: the old word still runs it.
  const action = given === "sheet" ? "list" : given;
  if (!SHOOT_ACTIONS.includes(action)) throw new Error(`launchclip shoot ${SHOOT_ACTIONS.join("|")} <block>`);
  if (!target) throw new Error(`launchclip shoot ${action} needs the block folder`);
  const block = path.resolve(target);
  if (action === "ideas") {
    let brand = typeof flags.brand === "string" ? flags.brand : null, rules = null;
    if (flags.collection) {
      // A collection is the brand: its title and kind, and its RULES.md.
      const { collectionDir } = await import("../collection_cli.js");
      const { loadCollection, readRules } = await import("../collection.js");
      const collection = await loadCollection(collectionDir(flags.collection));
      brand = [`${collection.doc.title} (a ${collection.doc.kind})`, brand].filter(Boolean).join(". ");
      rules = (await readRules(collection))?.text ?? null;
    }
    const doc = await proposeIdeas(block, more.join(" "), { count: flags.count, pick: flags.pick, brand, rules, rubric: flags.rubric, model: flags.model, scorerModel: flags["scorer-model"] }, io.ideas);
    return { json: doc, text: formatIdeas(doc) };
  }
  if (action === "pick") {
    const doc = await pickIdeas(block, String(more[0] ?? "").split(",").map((id) => id.trim()).filter(Boolean));
    return { json: doc, text: formatIdeas(doc) };
  }
  if (action === "plan" && flags.write) {
    const written = await writePlan(block, { setups: flags.setups, aspect: flags.aspect, seconds: flags.duration, model: flags.model, again: Boolean(flags.again) }, { log: (line) => io.stderr?.write(`${line}\n`), ...io.ideas });
    const flagged = written.scripts.filter((script) => !script.ok);
    return { json: written, text: [`written: ${written.file}`, ...written.warnings.map((line) => `note: ${line}`), ...flagged.map((script) => `note: the script of ${script.id} still fails a script check after one repair (${script.errors[0]}); read it in ${target}/ideas.json before you film`), `next: launchclip shoot list ${target}`].join("\n") + "\n" };
  }
  if (action === "ingest") {
    const report = await ingestFootage(block, { from: more[0], model: flags["recording-model"] }, { log: (line) => io.stderr?.write(`${line}\n`), ...io.ingest });
    return { json: report, text: formatIngest(report) };
  }
  if (action === "assign") {
    if (!more[0] || (more[1] === undefined && flags.mark === undefined)) throw new Error("launchclip shoot assign <block> <take> <video>/<scene>|<video>/broll/<id>|none [--mark good|redo|pickup|none]");
    const take = await assignTake(block, more[0], more[1], flags.mark === undefined ? {} : { mark: flags.mark === "none" ? null : flags.mark });
    const where = take.status !== "assigned" ? "left out" : take.broll ? `${take.video}/broll/${take.broll}` : `${take.video}/${take.scenes.join("+")}`;
    return { json: take, text: `${take.id}: ${where}${take.mark ? `, marked ${take.mark}` : ""}\n` };
  }
  if (action === "make") {
    // Flags that are not this command's own go to every launchclip make it starts.
    const own = new Set(["only", "jobs", "again", "prepare", "json"]);
    const makeFlags = Object.entries(flags).filter(([name]) => !own.has(name)).flatMap(([name, value]) => (value === true ? [`--${name}`] : [`--${name}`, String(value)]));
    const voice = flags["voice-id"] ?? flags.voice;
    const report = await makeBlock(block, { only: typeof flags.only === "string" ? flags.only.split(",").map((id) => id.trim()).filter(Boolean) : [], jobs: flags.jobs, again: Boolean(flags.again), prepare: Boolean(flags.prepare), makeFlags, voiceFlags: voice ? ["--voice", String(voice)] : [] }, { log: (line) => io.stderr?.write(`${line}\n`), ...io.make });
    return { json: report, text: formatMake(report), failed: report.failed.length > 0 };
  }
  if (action === "draft" || action === "retime") {
    const ids = typeof flags.only === "string" ? flags.only.split(",").map((id) => id.trim()).filter(Boolean) : [];
    if (!ids.length) throw new Error(`launchclip shoot ${action} <block> --only <video id>[,<id>]`);
    const done = [];
    for (const id of ids) done.push(action === "draft" ? await draftVideo(block, id) : await retimeVideo(block, id));
    return { json: { [action === "draft" ? "drafted" : "retimed"]: done }, text: `${done.map((item) => action === "draft"
      ? `drafted ${item.id}  ${item.duration} s estimated, ${item.stand_in === "yours" ? "your presenter clip" : "a drawn presenter"} stands in\n         next: write videos/${item.id}/storyboard.json, then launchclip finish videos/${item.id} --plan-only`
      : `retimed ${item.id}  ${item.scenes} scenes on the real words, ${item.duration} s\n         next: swap each broll- card for its clip, then launchclip finish videos/${item.id} --plan-only`).join("\n")}\n` };
  }
  const plan = await readPlan(block);
  const sheet = shootSheet(plan);
  if (action === "status") {
    const { takes } = await readTakes(block);
    const report = takesReport(plan, takes, { block });
    const videos = (await blockVideos(block, plan, takes)).map(({ id, n, title, kind, state, why, render, stale }) => ({ id, n, title, kind, state: state === "ready" && render && stale ? "changed" : state, why, render }));
    const said = { ready: "ready to make", made: "made", waiting: "waiting", changed: "made, and its takes or script have changed since" };
    const lines = ["# Videos", "", ...videos.map((video) => `Video ${video.n} (${video.id}) ${video.kind.padEnd(8)} ${said[video.state]}${video.why ? `: ${video.why}` : ""}${video.render ? `  ${video.render}` : ""}`), ""];
    return { json: { ...report, make: videos }, text: `${lines.join("\n")}\n${takes.length ? formatIngest(report) : "No footage has been ingested yet: launchclip shoot ingest <block> [folder]\n"}` };
  }
  if (action === "plan") {
    const filmed = sheet.videos.filter((video) => video.kind === "filmed").length;
    return { json: { block, plan, estimate: sheet.estimate }, text: [
      `${plan.title}: the plan can be filmed.`,
      ...sheet.videos.map((video) => `  video ${video.n}  ${video.kind.padEnd(8)} ${video.format.padEnd(14)} ${video.title}${video.kind === "filmed" ? ` (${video.scenes} scenes)` : ""}`),
      `${filmed} to film in ${sheet.setups.length} ${sheet.setups.length === 1 ? "setup" : "setups"}, about ${sheet.estimate.minutes} minutes; ${sheet.videos.length - filmed} faceless.`,
      `next: launchclip shoot list ${target}`
    ].join("\n") + "\n" };
  }
  const file = path.join(block, SHEET_FILE), markdown = sheetMarkdown(sheet);
  await writeFileAtomic(file, markdown);
  // A block listed before the rename has the same page under its old name: one copy is kept, the new one.
  await rm(path.join(block, OLD_SHEET_FILE), { force: true });
  return { json: { block, file, sheet }, text: `${markdown}\nwritten to ${file}\non this computer and as cue cards on a phone: launchclip studio ${target} --lan\n` };
}
