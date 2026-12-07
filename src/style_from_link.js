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
//   prepareSet(dir, client, io)      → {breakdowns, of, notes, waiting}: each video's transcript and checked breakdown
//   checkLabels(dir)                 → {status, videos}: the agent's breakdowns checked as `reference add` checks a model's
//   styleLearnFromLink(link, flags, env, io)
//   styleFinishLabels(dir, flags, env, io): the script layer learned again from the agent's labels
//
// With no model (or --labels agent) the subscription agent running the skill
// labels each video's beats and hook: --from stops after the other layers with
// labels-needed.md in the set's folder, and `style learn <set> --only script`
// finishes the kit once `style labels check <set>` passes.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import path from "node:path";
import { REFERENCE_VIDEO } from "./cadence_measures.js";
import { editingStyles } from "./editing_style.js";
import { formatNames, formatsDir } from "./format_card.js";
import { analysisInstructions, breakDown, breakdownProblems, videoInfo } from "./reference.js";
import { normalizeRecordingTranscript } from "./recording_edit.js";
import { PACKAGE_ROOT } from "./runtime_paths.js";
import { clauseSheets, clausesOf, STAGING_LABELS, stagingProblems } from "./learn/staging.js";
import { STORY_LABELS, storyProblems } from "./learn/story.js";
import { listPosts } from "./scoring/discover.js";
import { importPosts, withOutliers } from "./scoring/library.js";
import { downloadVideo } from "./scoring/video.js";
import { kitGaps } from "./learn/index.js";
import { styleLearnCommand } from "./style_learn.js";
import { setsLabelInstructions, setsLabelProblems } from "./learn/sets.js";

export const SET_SIZE = Object.freeze({ min: 10, max: 20, usual: 15 });
// Enough of the channel's posts for its usual views to mean something.
const LISTED = 60;
const SET_FILE = "set.json";
const LABELS_FILE = "labels-needed.md";
// A breakdown field sharing this many of the transcript's words in a row copies it.
const COPIED_WORDS = 8;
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

/** The model breakdowns and --make use (--model, else a key's default) → {client} or {client: null, why}. */
async function modelFor(flags, env) {
  const { createMakeClient, selectMakeModel } = await import("./make/models.js");
  try {
    const made = createMakeClient(selectMakeModel(flags.model, env).spec);
    return made.vision ? { client: made.client } : { client: null, why: `${made.provider}:${made.model} cannot read images, which a breakdown needs` };
  } catch (error) {
    return { client: null, why: error.message };
  }
}

/**
 * What the script and sound layers need from each video, made here so the set
 * needs nothing more: its word-timed transcript (<id>.json, local Whisper) and,
 * with a model, its checked breakdown (<id>.breakdown.json, as `reference add`
 * makes it), whose beats and hook kind the script layer reads. Both stay in the
 * set's folder, which is deleted after learning. → {breakdowns, of, notes}
 */
export async function prepareSet(dir, client, { transcribe, breakDown: breakdown = breakDown, agent = false, sheets = clauseSheets } = {}) {
  const notes = [], waiting = [];
  const videos = (await readdir(dir)).filter((name) => REFERENCE_VIDEO.test(name)).sort();
  let breakdowns = 0;
  for (const name of videos) {
    const stem = name.replace(/\.[^.]+$/, ""), video = path.join(dir, name);
    const words = path.join(dir, `${stem}.json`), labels = path.join(dir, `${stem}.breakdown.json`);
    let transcript = existsSync(words) ? JSON.parse(await readFile(words, "utf8")) : null;
    if (!transcript) {
      try {
        transcript = await (transcribe ?? (await import("./recording_workflow.js")).transcribeRecording)(video);
        await writeFile(words, JSON.stringify(transcript));
      } catch (error) { notes.push(`${stem}: no transcript, local transcription failed (${String(error.message).split("\n")[0]})`); }
    }
    const had = existsSync(labels) ? JSON.parse(await readFile(labels, "utf8")) : null;
    // On the agent path a breakdown is done once its story and staging are labelled too.
    if (had && !(agent ? labelProblems(had, { transcript }) : breakdownProblems(had)).length) { breakdowns += 1; continue; }
    if (!client && !agent) continue;
    try {
      // Without a client breakDown leaves the analysis empty, with its frame strips beside it, for the agent.
      const done = await breakdown(video, { dir: path.join(dir, ".breakdowns"), client: agent ? null : client, adapters: { transcribe: async () => transcript ?? { segments: [] } } });
      if (done.status === "ready") { await writeFile(labels, JSON.stringify(done.doc)); breakdowns += 1; } else if (agent) {
        // A file the agent has started on is theirs: only a missing one gets the empty breakdown.
        if (!had) await writeFile(labels, `${JSON.stringify(done.doc, null, 2)}\n`);
        // A frame at each clause's middle, for the staging labels.
        const clauses = transcript ? clausesOf(normalizeRecordingTranscript(transcript)) : [];
        let clauseFrames = [];
        try { if (clauses.length) clauseFrames = await sheets(video, clauses, done.folder); } catch (error) { notes.push(`${stem}: no clause frames (${String(error.message).split("\n")[0]})`); }
        waiting.push({ id: stem, breakdown: labels, transcript: words, strips: ["hook.jpg", "sheet.jpg"].map((name) => path.join(done.folder, name)), clauses, clause_sheets: clauseFrames, duration: done.doc.measured?.duration_seconds ?? null });
      } else notes.push(`${stem}: breakdown not usable (${done.problems[0]})`);
    } catch (error) { notes.push(`${stem}: no breakdown (${String(error.message).split("\n")[0]})`); }
  }
  return { breakdowns, of: videos.length, notes, waiting };
}

const wordsOf = (value) => String(value).toLowerCase().match(/[a-z0-9']+/g) ?? [];
// Every string in an analysis, with its path.
const strings = (value, at) => (typeof value === "string" ? [[at, value]] : value && typeof value === "object" ? Object.entries(value).flatMap(([key, item]) => strings(item, `${at}.${key}`)) : []);

/** One breakdown's problems: the schema `reference check` uses, beats inside the video, and no run of COPIED_WORDS transcript words. */
export function labelProblems(doc, { duration = null, transcript = null } = {}) {
  const problems = breakdownProblems(doc);
  const length = Number(duration ?? doc?.measured?.duration_seconds);
  if (!(length > 0)) problems.push("no duration: measured.duration_seconds is missing");
  for (const [index, beat] of (Array.isArray(doc?.analysis?.script?.beats) ? doc.analysis.script.beats : []).entries()) {
    if (!Number.isFinite(beat?.start) || beat.start < 0 || (length > 0 && beat.start >= length)) problems.push(`analysis.script.beats[${index}] (${beat?.role ?? "no role"}) starts at ${beat?.start} s, outside the video (0 to ${length > 0 ? length : "?"} s)`);
  }
  if (doc?.analysis && typeof doc.analysis === "object") problems.push(...storyProblems(doc.analysis.story, length > 0 ? length : null), ...stagingProblems(doc.analysis.staging, transcript ? clausesOf(normalizeRecordingTranscript(transcript)) : null));
  const said = wordsOf(transcript ? normalizeRecordingTranscript(transcript).map((entry) => entry.word).join(" ") : "");
  const runs = new Set(said.slice(COPIED_WORDS - 1).map((_, i) => said.slice(i, i + COPIED_WORDS).join(" ")));
  for (const [at, value] of strings(doc?.analysis, "analysis")) {
    const words = wordsOf(value);
    if (words.slice(COPIED_WORDS - 1).some((_, i) => runs.has(words.slice(i, i + COPIED_WORDS).join(" ")))) problems.push(`${at} copies ${COPIED_WORDS} or more of the transcript's words in a row: say what it does in your own words`);
  }
  return problems;
}

/** launchclip style labels check <set>: each video's <id>.breakdown.json checked → {status: "passed" | "refused", videos: [{id, status, problems}]} */
export async function checkLabels(folder) {
  const dir = path.resolve(String(folder ?? ""));
  if (!existsSync(dir)) throw new Error("usage: launchclip style labels check <set folder>");
  const videos = [];
  for (const name of (await readdir(dir)).filter((entry) => REFERENCE_VIDEO.test(entry)).sort()) {
    const stem = name.replace(/\.[^.]+$/, ""), file = path.join(dir, `${stem}.breakdown.json`), words = path.join(dir, `${stem}.json`);
    let problems;
    if (!existsSync(file)) problems = [`${stem}.breakdown.json is missing`];
    else {
      try {
        problems = labelProblems(JSON.parse(await readFile(file, "utf8")), { transcript: existsSync(words) ? JSON.parse(await readFile(words, "utf8")) : null });
      } catch (error) { problems = [`${stem}.breakdown.json is not JSON (${error.message})`]; }
    }
    // Place labels (src/learn/sets.js) are optional; written, they are checked too.
    const places = path.join(dir, `${stem}.sets.json`);
    if (existsSync(places)) {
      try { problems = [...problems, ...setsLabelProblems(JSON.parse(await readFile(places, "utf8"))).map((problem) => `${stem}.sets.json: ${problem}`)]; } catch (error) { problems = [...problems, `${stem}.sets.json is not JSON (${error.message})`]; }
    }
    videos.push({ id: stem, status: problems.length ? "refused" : "passed", problems });
  }
  if (!videos.length) throw new Error(`${dir} has no videos to check labels for`);
  return { stage: "style", action: "labels-check", status: videos.every((entry) => entry.status === "passed") ? "passed" : "refused", dir, videos };
}

const listed = (labels) => Object.entries(labels).map(([id, does]) => `${id} (${does})`).join(", ");
/** The story and staging fields the agent adds to analysis (src/learn/story.js, src/learn/staging.js). */
export function storyStagingInstructions() {
  return [
    "- story: the story pattern.",
    `  protagonist: ${listed(STORY_LABELS.protagonist)}.`,
    `  ${Object.keys(STORY_LABELS.beats).join(", ")}: the second each starts, or null: ${listed(STORY_LABELS.beats)}.`,
    `  explanation, where the reason or science lands: ${listed(STORY_LABELS.explanation)}.`,
    `  moves, a list (empty when none): ${listed(STORY_LABELS.moves)}.`,
    `  ending: ${listed(STORY_LABELS.ending)}.`,
    "- staging: one entry for each clause listed for the video, in order, read from its frame on the clause sheets and the words said over it:",
    "  {place: the kind of place (a kitchen, a street, a lab; the same words for the same place), framing, shows: what is on screen (\"protagonist\", other characters by kind, the key prop), action: what is done on screen (\"\" when nothing), camera, transition, new_place: true when the place is new to the video, literal: true when a thing or action the clause names is shown}.",
    `  framing: ${STAGING_LABELS.framing.join(", ")}. camera: ${listed(STAGING_LABELS.camera)}. transition: ${listed(STAGING_LABELS.transition)}.`,
    ""
  ].join("\n");
}

function labelsMarkdown(dir, id, waiting) {
  return [
    `# Labels needed for ${id}`,
    "",
    `${waiting.length} video${waiting.length === 1 ? "" : "s"} need their beats, hook, story and staging labelled before the script, story and shots layers are learned. No model key is needed: the agent running the skill labels them (the learned-styles reference, "Labelling a set").`,
    "",
    "For each video, read its transcript, frame strips and clause frames, then fill in `analysis` in its breakdown file (the rest of the file stays as it is). Beat starts are seconds inside the video. Say what each part does, never its words: a field with " + COPIED_WORDS + " or more of the transcript's words in a row is refused, so write `hook.spoken.line` as a short pattern, not the line.",
    "",
    ...waiting.flatMap((entry) => [`## ${entry.id}`, "", `- duration: ${entry.duration ?? "?"} s`, `- transcript: ${entry.transcript}`, `- frame strips: ${entry.strips.join(", ")}`,
      `- clause frames (a frame at each clause's middle, 12 a sheet, left to right then down): ${entry.clause_sheets?.join(", ") || "none"}`,
      `- ${entry.clauses?.length ?? 0} clauses, start–end in seconds (one analysis.staging entry each, in order): ${(entry.clauses ?? []).map((clause, i) => `${i + 1} ${clause.start}–${clause.end}`).join(" · ")}`,
      `- write: ${entry.breakdown} → "analysis"`, ""]),
    "## The fields of `analysis`",
    "",
    analysisInstructions(),
    storyStagingInstructions(),
    "## Places (the sets layer)",
    "",
    setsLabelInstructions(),
    "## Then",
    "",
    "```",
    `launchclip style labels check ${dir}`,
    `launchclip style learn ${dir} --only script --id ${id}`,
    "```",
    ""
  ].join("\n");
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
 *   [--model provider:model]
 * io: {info(link), list(account, {platform, perCreator}), download, sleep, gap, delay, model() → {client, why},
 *   transcribe(file), breakDown(file, options), learn(dir, flags), make(topic, id, flags), log}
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
  // Said before a long fetch and learn: without a model the agent labels the beats (the default), or with --labels model they go unlabelled and --make fails at its first stage.
  const model = await (io.model ?? (() => modelFor(flags, env)))();
  const labels = flags.labels ?? (model.client ? "model" : "agent");
  if (!["agent", "model"].includes(labels)) throw new Error("--labels must be agent (the agent running the skill labels the beats) or model (a model key does)");
  const agent = labels === "agent";
  const makes = flags.make && routeOf(flags.layout, env) === "code";
  if (agent) log(`labels: the agent running the skill labels each video's beats and hook; this stops at ${LABELS_FILE} in the set's folder${flags.make ? ", and --make is left to the agent (--style <id>)" : ""}.`);
  else if (!model.client) log(`warning: no model for the breakdowns${makes ? " or --make" : ""} (${model.why}). The kit is still learned, with its beats and hook marked unreliable${makes ? "; --make will fail after learning" : ""}.`);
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
  // 3. Each video's words and beats, then the kit learned exactly as `style learn <folder>` does, then where each video came from.
  const prepared = await prepareSet(dir, model.client, { agent, ...(io.transcribe ? { transcribe: io.transcribe } : {}), ...(io.breakDown ? { breakDown: io.breakDown } : {}) });
  for (const note of prepared.notes) log(note);
  const learnFlags = { ...flags, id, rights: flags.rights ?? "public-statistics" };
  delete learnFlags.from; delete learnFlags.make; delete learnFlags.count; delete learnFlags["keep-media"]; delete learnFlags.model; delete learnFlags.labels;
  const learned = await (io.learn ?? ((folder, options) => styleLearnCommand(folder, options, env)))(dir, learnFlags);
  const measured = { ...set, videos: set.videos.filter((row) => !fetched.failed.some((entry) => entry.id === row.id)) };
  if (prepared.waiting.length) {
    // Stopped for the agent's labels: the media stays for them, and the finish step reads what was asked for from set.json.
    await writeFile(path.join(dir, LABELS_FILE), labelsMarkdown(dir, id, prepared.waiting));
    await writeFile(file, `${JSON.stringify({ ...set, labels: { status: "waiting", id, format: flags.format, layout: flags.layout, failed: fetched.failed, keep_media: Boolean(flags["keep-media"]), ...(flags.make ? { make: String(flags.make) } : {}) } }, null, 2)}\n`);
    return { ...learned, status: "waiting-for-labels", labels: path.join(dir, LABELS_FILE), beats: { status: "waiting", breakdowns: prepared.breakdowns, of: prepared.of }, ...(prepared.notes.length ? { prepare_notes: prepared.notes } : {}), from: { link, ...channel, videos: measured.videos.length, failed: fetched.failed, media: dir },
      next: [`launchclip style labels check ${dir}`, `launchclip style learn ${dir} --only script --id ${id}`] };
  }
  await appendFile(path.join(learned.kit, "PROVENANCE.md"), sourcesMarkdown(measured, fetched.failed, Boolean(flags["keep-media"])));
  // Media goes only once the kit is on disk: a failed learn keeps it for the re-run.
  if (!flags["keep-media"]) await rm(dir, { recursive: true, force: true });
  const beats = prepared.breakdowns === prepared.of ? { status: "learned", breakdowns: prepared.breakdowns, of: prepared.of }
    : { status: prepared.breakdowns ? "partial" : "unreliable", breakdowns: prepared.breakdowns, of: prepared.of, reason: model.client ? prepared.notes.filter((note) => /breakdown/.test(note)).join("; ") : `no model for the breakdowns: ${model.why}` };
  const result = { ...learned, beats, ...(prepared.notes.length ? { prepare_notes: prepared.notes } : {}), from: { link, ...channel, videos: measured.videos.length, failed: fetched.failed, media: flags["keep-media"] ? dir : "deleted" } };
  if (!flags.make) return result;
  if (agent) return { ...result, make: makeByAgent(id) };
  // 5. The video: the route follows the kit's layout.
  const card = JSON.parse(await readFile(path.join(learned.kit, "card.json"), "utf8"));
  const route = routeOf(card.layout, env);
  if (route !== "code") {
    const what = route === "ugc" ? "a generated presenter (launchclip presenter)" : "the shoot plan (launchclip shoot plan), filmed by you";
    return { ...result, make: { route, status: "not-built", message: `The kit is learned, but making a ${card.layout} video from a kit with ${what} is not built yet. Stopped after the kit; make it by hand with the kit as the style: --style ${id}.` } };
  }
  // A kit with a gap stops before make runs (kit.json), unless --allow-gap names each one.
  const allow = [flags["allow-gap"]].flat().filter((value) => value != null && value !== true).map(String);
  const { gaps } = await kitGaps(learned.kit, { allow });
  if (gaps.length) return { ...result, status: "make-failed", make: { route, topic: String(flags.make), status: "gaps", gaps, message: `The kit is learned, but it has gaps the video needs; make would fill them with defaults. Learn them, or make it with launchclip make "${flags.make}" --style ${id} --allow-gap <layer>.` } };
  // make --style <kit> closes the plan against the kit (style gap rounds) before its one render.
  const make = io.make ?? ((topic, kit) => spawnSync(process.execPath, [path.join(PACKAGE_ROOT, "bin", "launchclip.js"), "make", topic, "--style", kit, ...(flags.model ? ["--model", String(flags.model)] : []), ...(allow.length ? ["--allow-gap", allow.join(",")] : [])], { stdio: "inherit" }).status);
  const status = await make(String(flags.make), id, flags);
  // The command fails with make (the CLI exits 1 on status "make-failed"); the kit stays.
  if (status !== 0) return { ...result, status: "make-failed", make: { route, topic: String(flags.make), exit: status, message: `launchclip make failed (exit ${status}${model.client ? "" : `: ${model.why}`}). The kit is kept in ${learned.kit}: make it again with launchclip make "${flags.make}" --style ${id}` } };
  return { ...result, make: { route, topic: String(flags.make), exit: status } };
}

const makeByAgent = (id) => ({ route: "agent", status: "not-run", message: `On the skill path the agent makes the video: launchclip-create-video with the kit as the style (--style ${id}). A model key lets launchclip make do it alone.` });

/**
 * launchclip style learn <set> --only script --id <id> on a set waiting for
 * labels: checked as `style labels check` checks them, the script layer learned
 * again from them into the kit, the sources written to PROVENANCE.md and the
 * media deleted unless --keep-media. A set not waiting is learned as any folder.
 */
export async function styleFinishLabels(folder, flags = {}, env = process.env, io = {}) {
  const dir = path.resolve(folder), file = path.join(dir, SET_FILE);
  const set = JSON.parse(await readFile(file, "utf8"));
  const learn = io.learn ?? ((where, options) => styleLearnCommand(where, options, env));
  if (!set.labels) return learn(dir, flags);
  const pending = set.labels, id = String(flags.id ?? pending.id).toLowerCase();
  const check = await checkLabels(dir);
  if (check.status !== "passed") throw new Error(`the labels are not ready (launchclip style labels check ${dir}):\n${check.videos.filter((entry) => entry.problems.length).map((entry) => `- ${entry.id}: ${entry.problems.join("; ")}`).join("\n")}`);
  const learned = await learn(dir, { ...flags, only: "script", id, format: flags.format ?? pending.format, layout: flags.layout ?? pending.layout });
  // Place labels written beside the videos: the sets layer is learned again from them while the media is still here.
  if ((await readdir(dir)).some((name) => name.endsWith(".sets.json"))) await learn(dir, { ...flags, only: "sets", id });
  const keep = Boolean(flags["keep-media"] || pending.keep_media);
  const measured = { ...set, videos: set.videos.filter((row) => !pending.failed.some((entry) => entry.id === row.id)) };
  await appendFile(path.join(learned.kit, "PROVENANCE.md"), `${sourcesMarkdown(measured, pending.failed, keep)}\nBeats and hook labelled by the agent running the skill (${check.videos.length} breakdowns, checked by launchclip style labels check); the script layer was learned from them on ${new Date().toISOString().slice(0, 10)}.\n`);
  const { labels, ...done } = set;
  if (keep) await writeFile(file, `${JSON.stringify(done, null, 2)}\n`); else await rm(dir, { recursive: true, force: true });
  return { ...learned, beats: { status: "learned", breakdowns: check.videos.length, of: check.videos.length, by: "agent" }, media: keep ? dir : "deleted", ...(pending.make ? { make: { ...makeByAgent(id), topic: pending.make } } : {}) };
}
