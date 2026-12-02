// Where a shoot block is, for the studio's block home: the five steps (ideas,
// plan, film, sort footage, make and review) each with its state in a line
// and what moves it forward, the videos of the block, and what a make would
// need. Read from the block folder every time; nothing is kept in memory.
import { existsSync } from "node:fs";
import { readFile, statfs } from "node:fs/promises";
import path from "node:path";
import { FOOTAGE_DIR, readTakes, takesReport } from "./takes.js";
import { IDEAS_FILE } from "./ideas.js";
import { readPlan } from "./block.js";
import { shootSheet } from "./plan.js";
import { blockVideos, spaceNeeded } from "./make.js";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const gb = (bytes) => Math.max(0.1, Math.round(bytes / 1e8) / 10);

/**
 * block: the block folder. options: {key (the block's key in the studio), freeBytes(dir)}.
 * → {key, title, summary, error, steps: [{id, n, title, state, done, action}], next (a step id | null),
 *    videos: [{id, n, title, kind, format, seconds, scenes, filmed, broll_to_film, state, why, render, project}],
 *    make: {ready: [ids], bytes, free_bytes, fits, line}, capture: {done, total}, counts}
 * A step's action is {label, view} (a place in the page), {label, do} (something the server does) or {ask, command} (for the agent or a terminal).
 */
export async function blockOverview(block, options = {}) {
  const name = path.basename(block);
  let plan = null, error = null;
  try { plan = await readPlan(block); } catch (failure) { error = /has no shoot-plan/.test(failure.message) ? null : failure.message; }
  const ideas = await readFile(path.join(block, IDEAS_FILE), "utf8").then((text) => JSON.parse(text), () => null);
  const ideasLine = Array.isArray(ideas?.ideas) ? `${ideas.ideas.length} proposed, ${ideas.ideas.filter((idea) => idea.picked).length} picked${ideas.scored === false ? " (not scored)" : ""}` : null;
  const command = `launchclip shoot`;
  if (!plan) {
    // No plan that can be filmed yet: the block stops at step 1 or 2, and says which.
    const picked = Array.isArray(ideas?.ideas) && ideas.ideas.some((idea) => idea.picked);
    const steps = [
      { id: "ideas", n: 1, title: "Ideas", state: ideasLine ?? "No ideas yet", done: Boolean(ideasLine), action: ideasLine ? null : { ask: "Plan a shoot block of short videos on <your theme>", command: `${command} ideas ${name} "<theme>"` } },
      { id: "plan", n: 2, title: "Plan", state: error ? "The plan cannot be filmed yet" : "No plan yet", done: false, problem: error, action: picked || !ideasLine ? { ask: "Write the scripts and the shoot plan for this block", command: `${command} plan ${name} --write --setups "<where you can film>"` } : null },
      { id: "film", n: 3, title: "Film", state: "After the plan", done: false, action: null },
      { id: "sort", n: 4, title: "Sort footage", state: "After filming", done: false, action: null },
      { id: "make", n: 5, title: "Make and review", state: "After the footage is sorted", done: false, action: null }
    ];
    return { key: options.key ?? ".", title: ideas?.theme ?? name, summary: "Not planned yet", error, steps, next: steps.find((step) => !step.done && step.action)?.id ?? null, videos: [], make: null, counts: null };
  }

  const sheet = shootSheet(plan);
  const { takes } = await readTakes(block);
  const report = takesReport(plan, takes);
  const made = await blockVideos(block, plan, takes);
  const filmedVideos = sheet.videos.filter((video) => video.kind === "filmed");
  const scenes = sheet.estimate.scenes, filmed = report.videos.reduce((sum, video) => sum + video.scenes.filter((scene) => scene.chosen.length).length, 0);
  const open = report.ambiguous.length, spare = report.unmatched.filter((take) => take.why !== "left out by hand").length;
  const videos = sheet.videos.map((video) => {
    const state = made.find((entry) => entry.id === video.id), mine = report.videos.find((entry) => entry.id === video.id);
    const brollToFilm = report.broll_missing.filter((request) => request.video === video.id).length;
    return {
      id: video.id, n: video.n, title: video.title, kind: video.kind, format: video.format, seconds: video.seconds, scenes: video.scenes,
      filmed: mine ? mine.scenes.filter((scene) => scene.chosen.length).length : 0, broll_to_film: brollToFilm,
      state: state.state === "ready" && state.render && state.stale ? "changed" : state.state, why: state.why,
      render: state.render ? path.relative(block, state.render).split(path.sep).join("/") : null, project: `videos/${video.id}`,
      // Planned and playable, nothing rendered from this plan yet: its storyboard can be checked first.
      planned: existsSync(path.join(state.project, "PLAYER-MANIFEST.json"))
    };
  });
  const ready = made.filter((video) => video.state === "ready");
  const drafts = videos.filter((video) => video.render);
  const need = ready.length ? await spaceNeeded(ready) : null;
  const free = need ? await (options.freeBytes ?? (async (dir) => { const stats = await statfs(dir); return Number(stats.bavail) * Number(stats.bsize); }))(block).catch(() => null) : null;
  const faceless = ready.filter((video) => video.kind === "faceless"), readyFilmed = ready.filter((video) => video.kind === "filmed");

  const filmDone = filmedVideos.length === 0 || filmed === scenes;
  const sortState = !takes.length ? (filmedVideos.length ? "After filming" : "Nothing to sort: no video is filmed")
    : `${plural(report.assigned, "take")} sorted${open ? ` · ${open} ${open === 1 ? "needs" : "need"} you` : ""}${spare ? ` · ${spare} not used` : ""}`;
  const makeState = [ready.length ? (readyFilmed.length ? `${plural(ready.length, "video")} ready to make` : `${plural(faceless.length, "faceless video")} can start now`) : null,
    drafts.length ? `${plural(drafts.length, "draft")} to review` : null].filter(Boolean).join(" · ") || (videos.every((video) => video.state === "made") ? "Every video is made" : "After the footage is sorted");
  const steps = [
    { id: "ideas", n: 1, title: "Ideas", state: ideasLine ?? "The plan was written directly", done: true, action: null },
    { id: "plan", n: 2, title: "Plan", state: `Scripts written · ${filmedVideos.length ? `${plural(scenes, "scene")} in ${plural(sheet.setups.length, "setup")} · about ${plural(sheet.estimate.minutes, "minute")} to film` : "nothing to film"}`, done: true, action: null },
    { id: "film", n: 3, title: "Film", state: filmedVideos.length ? `${filmed} of ${plural(scenes, "scene")} filmed.${filmDone ? "" : " Record here, or film with your phone."}` : "Every video is faceless: nothing to film", done: filmDone, action: filmDone ? null : { label: filmed ? "Carry on filming" : "Start filming", view: "storyboard" } },
    { id: "sort", n: 4, title: "Sort footage", state: sortState, done: Boolean(takes.length) && !open && filmDone, action: open ? { label: `Settle ${plural(open, "take")}`, view: "storyboard" } : takes.length ? { label: "Look at the takes", view: "storyboard", quiet: true } : null },
    { id: "make", n: 5, title: "Make and review", state: makeState, done: videos.every((video) => video.state === "made") && !ready.length,
      action: ready.length ? { label: readyFilmed.length ? `Make ${plural(ready.length, "video")}` : faceless.length === 1 ? "Make the faceless one" : `Make ${plural(faceless.length, "faceless video")}`, do: "make", only: ready.map((video) => video.id) } : drafts.length ? { label: "Review the drafts", view: "review" } : null }
  ];
  // The next thing to do: the first step that is not done and has something to press.
  const next = steps.find((step) => !step.done && step.action && !step.action.quiet)?.id ?? null;
  return {
    key: options.key ?? ".", title: plan.title, aspect: sheet.aspect ?? null, error: null,
    summary: `${plural(sheet.videos.length, "video")}${filmedVideos.length ? ` · ${filmedVideos.length} to film` : ""}${sheet.videos.length - filmedVideos.length ? ` · ${sheet.videos.length - filmedVideos.length} faceless` : ""}`,
    steps, next, videos,
    make: need ? { ready: ready.map((video) => video.id), bytes: need.bytes, free_bytes: free, fits: free === null || free >= need.bytes, line: `Needs about ${gb(need.bytes)} GB free.${free === null ? "" : ` You have ${gb(free)} GB.`}` } : null,
    // The Capture step's count: every line to camera and every B-roll shot the person films, and how many have a take.
    capture: { total: scenes + report.broll.filter((request) => request.source === "film").length, done: filmed + report.broll.filter((request) => request.source === "film" && request.takes.length).length },
    counts: { scenes, filmed, takes: takes.length, assigned: report.assigned, ambiguous: open, unmatched: spare, drafts: drafts.length, minutes: sheet.estimate.minutes, setups: sheet.setups.length },
    footage: FOOTAGE_DIR
  };
}
