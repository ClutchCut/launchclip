// launchclip style learn --from <link> (docs/LEARNED_STYLES_RFC.md §2.1, phase 14):
// one video or channel link becomes the set (the channel's 10–20 videos that
// most outperform its typical one), the set is fetched slowly into
// $LAUNCHCLIP_HOME/sets/<id>/, learned into a kit as `style learn <folder>`
// does, its sources written to PROVENANCE.md, and the media deleted. With
// --make "<topic>", a new video is made with the kit where the route is built.
//
//   channelOf(link)                  → {platform, account} for a channel link, else null
//   rankSet(rows, count)             → the `count` posts furthest above their channel's usual views
//   fetchSet(rows, dir, io)          → {fetched, kept, failed}: resumes, and backs off on 429
//   routeOf(layout, env)             → "code" | "ugc" | "talking-head"
//   styleLearnFromLink(link, flags, env, io)
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import path from "node:path";
import { editingStyles } from "./editing_style.js";
import { formatNames, formatsDir } from "./format_card.js";
import { videoInfo } from "./reference.js";
import { PACKAGE_ROOT } from "./runtime_paths.js";
import { listPosts } from "./scoring/discover.js";
import { importPosts, withOutliers } from "./scoring/library.js";
import { downloadVideo } from "./scoring/video.js";
import { styleLearnCommand } from "./style_learn.js";

export const SET_SIZE = Object.freeze({ min: 10, max: 20, usual: 15 });
// Enough of the channel's posts for its usual views to mean something.
const LISTED = 60;
const SET_FILE = "set.json";
// Layouts with a person on camera: a generated presenter (UGC) when a key is there, else the person films it.
const PERSON_LAYOUTS = new Set(["talking-head", "talking-head-edit", "plain-yap", "podcast-clip", "reaction", "screen-camera"]);
const RATE_LIMITED = /\b429\b|too many requests/i;
const slug = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/** A channel's own link (youtube.com/@name, tiktok.com/@name) → {platform, account}; a video's link → null. */
export function channelOf(link) {
  const url = new URL(link);
  const name = url.pathname.match(/^\/@([\w.-]+)\/?(?:shorts|videos|featured)?\/?$/)?.[1];
  if (!name) return null;
  if (/(^|\.)youtube\.com$/i.test(url.hostname)) return { platform: "youtube", account: name };
  if (/(^|\.)tiktok\.com$/i.test(url.hostname)) return { platform: "tiktok", account: name };
  return null;
}

/** The `count` posts furthest above their channel's usual views (withOutliers), best first. */
export function rankSet(rows, count = SET_SIZE.usual) {
  return withOutliers(rows).filter((row) => row.outlier !== null && row.url).sort((a, b) => b.outlier - a.outlier).slice(0, count);
}

/**
 * Downloads each row into dir as <id>.<ext>, one at a time with `gap` ms
 * between them. A video already there is kept (a re-run resumes). A 429 is
 * retried after delay·2^n ms up to `retries` times, then thrown, leaving what
 * was fetched for the next run; any other failure skips that video.
 */
export async function fetchSet(rows, dir, { download = downloadVideo, sleep = wait, gap = 5000, delay = 30000, retries = 4, log = () => {} } = {}) {
  const done = { fetched: [], kept: [], failed: [] };
  for (const row of rows) {
    const have = (await readdir(dir)).find((name) => name.startsWith(`${row.id}.`));
    if (have) { done.kept.push(row.id); continue; }
    if (done.fetched.length) await sleep(gap);
    for (let attempt = 0; ; attempt++) {
      const work = path.join(dir, `.${row.id}.part`);
      await rm(work, { recursive: true, force: true });
      await mkdir(work, { recursive: true });
      try {
        const file = await download(row, work);
        await rename(file, path.join(dir, `${row.id}${path.extname(file) || ".mp4"}`));
        done.fetched.push(row.id);
        break;
      } catch (error) {
        if (!RATE_LIMITED.test(error.message)) { done.failed.push({ id: row.id, error: String(error.message).split("\n")[0] }); break; }
        if (attempt >= retries) throw new Error(`the site is limiting requests (429) at ${row.id}: ${done.fetched.length + done.kept.length} of ${rows.length} videos are in ${dir}; run the same command later to resume`);
        log(`429 on ${row.id}: waiting ${Math.round((delay * 2 ** attempt) / 1000)} s`);
        await sleep(delay * 2 ** attempt);
      } finally {
        await rm(work, { recursive: true, force: true });
      }
    }
  }
  return done;
}

/** How a kit's layout is made: by code, with a generated presenter, or filmed by the person. */
export function routeOf(layout, env = process.env) {
  if (!PERSON_LAYOUTS.has(layout)) return "code";
  return env.FAL_KEY ? "ugc" : "talking-head";
}

function sourcesMarkdown(set, failed, keepMedia) {
  return [
    "",
    "## Sources",
    "",
    `Set from ${set.link} (${set.platform} channel ${set.account}): its ${set.videos.length} videos furthest above the channel's usual views, of ${set.listed} listed on ${set.listed_at.slice(0, 10)}.`,
    `Used for: measurements only (script, look, motion and sound statistics). The downloaded media was ${keepMedia ? "kept on this machine (--keep-media)" : "deleted after learning"}; no frame, word or audio of these videos is in the kit.`,
    "",
    "| Video | Views | Times the channel's usual |",
    "| --- | --- | --- |",
    ...set.videos.map((row) => `| ${row.url} | ${row.views ?? "—"} | ${row.outlier} |`),
    ...(failed.length ? ["", "Not fetched, so not measured:", "", ...failed.map((entry) => `- ${entry.id}: ${entry.error}`)] : []),
    ""
  ].join("\n");
}

/**
 * launchclip style learn --from <link> --format <id> --layout <id> [--id <id>] [--count 10-20]
 *   [--rights public-statistics|licensed|own] [--keep-media] [--make "<topic>"] [--force]
 * io: {info(link), list(account, {platform, perCreator}), download, sleep, gap, delay, learn(dir, flags), make(topic, id), log}
 */
export async function styleLearnFromLink(link, flags = {}, env = process.env, io = {}) {
  if (!/^https?:\/\//i.test(String(link ?? ""))) throw new Error("usage: launchclip style learn --from <video or channel link> --format <id> --layout <id> [--make \"<topic>\"]");
  if (flags.make === true || flags.make === "") throw new Error("--make needs a topic: --make \"<topic>\"");
  const count = Number(flags.count ?? SET_SIZE.usual);
  if (!Number.isInteger(count) || count < SET_SIZE.min || count > SET_SIZE.max) throw new Error(`--count must be a whole number from ${SET_SIZE.min} to ${SET_SIZE.max}`);
  // Checked before anything is fetched; style learn checks them again.
  if (!formatNames().some((entry) => entry.id === flags.format)) throw new Error(`style learn --from needs --format <id> (the channel's format): ${formatNames().map((entry) => entry.id).join(", ")}`);
  if (!editingStyles().some((entry) => entry.id === flags.layout)) throw new Error(`style learn --from needs --layout <id> (the channel's editing style; it picks the route for --make): ${editingStyles().map((entry) => entry.id).join(", ")}`);
  const log = io.log ?? ((line) => process.stderr.write(`${line}\n`));
  // 1. The link's channel; a video's link resolves to the channel that posted it.
  let channel = channelOf(link);
  if (!channel) {
    const info = await (io.info ?? videoInfo)(link);
    if (!info.account) throw new Error(`could not tell which channel posted ${link}`);
    channel = { platform: info.platform === "tiktok" ? "tiktok" : "youtube", account: info.account };
  }
  const id = String(flags.id ?? slug(channel.account)).toLowerCase();
  const dir = path.join(path.dirname(formatsDir(env)), "sets", id);
  await mkdir(dir, { recursive: true });
  // 2. The set: kept in set.json, so a re-run after a 429 fetches the same videos.
  const file = path.join(dir, SET_FILE);
  let set = existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : null;
  if (!set || set.link !== link || set.count !== count) {
    // shortcut: a YouTube channel is listed by its Shorts only (listPosts); long-form channels need their /videos tab listed.
    const rows = await importPosts(await (io.list ?? listPosts)(channel.account, { platform: channel.platform, perCreator: LISTED }), { platform: channel.platform });
    const best = rankSet(rows, count);
    if (!best.length) throw new Error(`${channel.account} has too few posts with view counts to rank (needs 5 or more)`);
    set = { link, ...channel, count, listed: rows.length, listed_at: new Date().toISOString(), videos: best.map((row) => ({ id: slug(row.id) || row.id, url: row.url, views: row.metrics?.views ?? null, outlier: row.outlier })) };
    await writeFile(file, `${JSON.stringify(set, null, 2)}\n`);
  }
  log(`set: ${set.videos.length} videos from ${set.platform} channel ${set.account}, fetching into ${dir}`);
  const fetched = await fetchSet(set.videos, dir, { log, ...(io.download ? { download: io.download } : {}), ...(io.sleep ? { sleep: io.sleep } : {}), ...(io.gap !== undefined ? { gap: io.gap } : {}), ...(io.delay !== undefined ? { delay: io.delay } : {}) });
  if (!fetched.fetched.length && !fetched.kept.length) throw new Error(`none of the ${set.videos.length} videos could be fetched: ${fetched.failed[0]?.error ?? ""}`);
  // 3–4. Learn the kit exactly as `style learn <folder>` does, then state where each video came from.
  const learnFlags = { ...flags, id, rights: flags.rights ?? "public-statistics" };
  delete learnFlags.from; delete learnFlags.make; delete learnFlags.count; delete learnFlags["keep-media"];
  const learned = await (io.learn ?? ((folder, options) => styleLearnCommand(folder, options, env)))(dir, learnFlags);
  const measured = { ...set, videos: set.videos.filter((row) => !fetched.failed.some((entry) => entry.id === row.id)) };
  await appendFile(path.join(learned.kit, "PROVENANCE.md"), sourcesMarkdown(measured, fetched.failed, Boolean(flags["keep-media"])));
  // Media goes only once the kit is on disk: a failed learn keeps it for the re-run.
  if (!flags["keep-media"]) await rm(dir, { recursive: true, force: true });
  const result = { ...learned, from: { link, ...channel, videos: measured.videos.length, failed: fetched.failed, media: flags["keep-media"] ? dir : "deleted" } };
  if (!flags.make) return result;
  // 5. The video: the route follows the kit's layout.
  const card = JSON.parse(await readFile(path.join(learned.kit, "card.json"), "utf8"));
  const route = routeOf(card.layout, env);
  if (route !== "code") {
    const what = route === "ugc" ? "a generated presenter (launchclip presenter)" : "the shoot plan (launchclip shoot plan), filmed by you";
    return { ...result, make: { route, status: "not-built", message: `The kit is learned, but making a ${card.layout} video from a kit with ${what} is not built yet. Stopped after the kit; make it by hand with the kit as the style: --style ${id}.` } };
  }
  // make --style <kit> closes the plan against the kit (style gap rounds) before its one render.
  const make = io.make ?? ((topic, kit) => spawnSync(process.execPath, [path.join(PACKAGE_ROOT, "bin", "launchclip.js"), "make", topic, "--style", kit], { stdio: "inherit" }).status);
  const status = await make(String(flags.make), id);
  return { ...result, make: { route, topic: String(flags.make), exit: status } };
}
