// launchclip shoot <action> <block>: one sitting, several videos
// (docs/guide/shoot-block.md). Every action reads the block folder and can be
// run again.
import path from "node:path";
import { writeFileAtomic } from "../atomic_write.js";
import { SHEET_FILE, readPlan } from "./block.js";
import { sheetMarkdown, shootSheet } from "./plan.js";
import { assignTake, formatIngest, ingestFootage, readTakes, takesReport } from "./takes.js";

export const SHOOT_ACTIONS = Object.freeze(["plan", "sheet", "ingest", "assign", "status"]);

/** → {text, json, failed?}: what to print, and whether the command exits 1. */
export async function runShootCommand([action, target, ...more], flags = {}, io = {}) {
  if (!SHOOT_ACTIONS.includes(action)) throw new Error(`launchclip shoot ${SHOOT_ACTIONS.join("|")} <block>`);
  if (!target) throw new Error(`launchclip shoot ${action} needs the block folder`);
  const block = path.resolve(target);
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
  const plan = await readPlan(block);
  const sheet = shootSheet(plan);
  if (action === "status") {
    const report = takesReport(plan, (await readTakes(block)).takes, { block });
    return { json: report, text: formatIngest(report) };
  }
  if (action === "plan") {
    const filmed = sheet.videos.filter((video) => video.kind === "filmed").length;
    return { json: { block, plan, estimate: sheet.estimate }, text: [
      `${plan.title}: the plan can be filmed.`,
      ...sheet.videos.map((video) => `  video ${video.n}  ${video.kind.padEnd(8)} ${video.format.padEnd(14)} ${video.title}${video.kind === "filmed" ? ` (${video.scenes} scenes)` : ""}`),
      `${filmed} to film in ${sheet.setups.length} ${sheet.setups.length === 1 ? "setup" : "setups"}, about ${sheet.estimate.minutes} minutes; ${sheet.videos.length - filmed} faceless.`,
      `next: launchclip shoot sheet ${target}`
    ].join("\n") + "\n" };
  }
  const file = path.join(block, SHEET_FILE), markdown = sheetMarkdown(sheet);
  await writeFileAtomic(file, markdown);
  return { json: { block, file, sheet }, text: `${markdown}\nwritten to ${file}\non this computer and as cue cards on a phone: launchclip studio ${target} --lan\n` };
}
