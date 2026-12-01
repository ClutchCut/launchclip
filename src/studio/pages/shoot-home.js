// The block's first steps before there is a plan, Make the video (shown at the
// end of Capture) and the Review list of drafts. Loaded on the computer
// running the studio and the person's own devices on the tailnet.
import { h, icon } from "/static/dom.js";
import { KEY_HINT, agentJob, agreedLine, consent, more, pasteAsk } from "/static/shoot-agent.js";
import { qrPath } from "/static/qr.js";

const POLL_MS = 1500;
// With no job of this page running, an agent in a terminal may be doing the work: the page looks again this often.
const IDLE_POLL_MS = 5000;
const api = (path, key, extra = "") => `${path}?b=${encodeURIComponent(key)}${extra}`;
async function call(method, url, body) {
  const response = await fetch(url, { method, headers: body === undefined ? {} : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
  return data;
}
const span = (seconds) => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`);

// A long job the page started, shown where it was started: what it is doing now, then how it ended.
function jobPanel(job, { onDone } = {}) {
  if (!job) return null;
  const what = job.kind === "sort" ? "Sorting the footage" : job.kind === "plan" ? "Planning the storyboard" : "Making the videos";
  if (job.running) return h("div", { class: "job running", role: "status" }, h("b", {}, `${what}…`), h("span", {}, job.lines.at(-1) ?? "starting"), null);
  if (job.error) return h("div", { class: "job failed", role: "alert" }, h("b", {}, `${what} stopped`), h("pre", {}, job.error));
  if (job.kind === "make" && job.result) {
    const { made = [], failed = [], waiting = [] } = job.result;
    return h("div", { class: `job ${failed.length ? "failed" : "done"}` },
      h("b", {}, `${made.length} made${failed.length ? ` · ${failed.length} failed` : ""}${waiting.length ? ` · ${waiting.length} waiting` : ""}`),
      failed.map((item) => h("span", {}, `${item.id}: ${item.why}`)),
      made.length && onDone ? h("button", { class: "btn", type: "button", onclick: onDone }, "Review the drafts") : null);
  }
  return null;
}

/** The block home: five steps with where the block is, and one highlighted next action. */
export function mountHome(root, ctx) {
  let gone = false, timer = null, shown = "";
  const ask = (action) => h("div", { class: "ask" },
    h("small", {}, "Ask your agent"), h("p", {}, `“${action.ask}”`),
    h("small", {}, "or in a terminal"), h("code", {}, action.command));

  async function act(action) {
    if (action.view) return ctx.setView(action.view);
    if (action.do === "make") { await call("POST", api("/api/shoot/make", ctx.key), { only: action.only ?? [], ...(action.with === "key" ? { with: "key" } : {}) }); return refresh(); }
  }
  const again = { changed: () => refresh().catch(ctx.showError), showError: ctx.showError };

  function stepRow(step, overview) {
    const next = overview.next === step.id, action = step.action;
    const enter = (primary) => (primary ? h("kbd", {}, "Enter") : null);
    const main = action?.label ? h("button", { class: `btn${next ? " primary" : ""}`, type: "button", disabled: Boolean(action.do && overview.job?.running), onclick: () => act(action).catch(ctx.showError) }, action.label, enter(next)) : null;
    return h("div", { class: `step${step.done ? " done" : ""}${next ? " next" : ""}` },
      h("span", { class: "n" }, step.done ? icon("check") : String(step.n)),
      h("div", { class: "what" }, h("b", {}, step.title), h("span", {}, step.state),
        step.problem ? h("pre", { class: "problem-text" }, step.problem) : null,
        action?.ask && next ? ask(action) : null),
      main ?? (step.done ? h("span", { class: "donetag" }, "Done") : null));
  }

  function paint(overview) {
    ctx.setState(overview.summary);
    const waiting = { ready: "Ready to make", made: "Draft made", waiting: "Waiting on footage", changed: "Changed since its draft" };
    root.replaceChildren(h("main", { class: "home" },
      h("div", { class: "flow" },
        overview.steps.map((step) => stepRow(step, overview)),
        agentJob(overview.job, ctx.key, { ...again, onDone: () => ctx.setView("review") }) ?? jobPanel(overview.job, { onDone: () => ctx.setView("review") })),
      overview.videos.length ? h("aside", { class: "videos" },
        h("h2", { class: "label" }, "Videos in this block"),
        overview.videos.map((video) => h("div", { class: "video" },
          h("small", {}, `Video ${video.n} · ${video.kind}${video.kind === "filmed" && video.seconds ? ` · ${span(video.seconds)}` : ""}`),
          h("b", {}, video.title),
          h("span", { class: video.state === "made" ? "good" : video.state === "ready" ? "ready" : "" },
            video.kind === "filmed" && video.state !== "made" ? `${video.filmed} of ${video.scenes} ${video.scenes === 1 ? "scene" : "scenes"}${video.broll_to_film ? ` · ${video.broll_to_film} B-roll ${video.broll_to_film === 1 ? "shot" : "shots"} to film` : ""}${video.state === "ready" ? " · ready to make" : video.state === "changed" ? " · changed since its draft" : ""}` : waiting[video.state] ?? video.state),
          h("div", { class: "row-actions" },
            h("button", { class: "btn quiet", type: "button", onclick: () => ctx.setView("storyboard", { video: video.id }) }, "Storyboard"),
            video.render ? h("button", { class: "btn quiet", type: "button", onclick: () => ctx.setView("draft", { video: video.id }) }, "Open the draft") : null)))) : null));
    // Enter does the highlighted thing, when it is a button.
    key = (event) => {
      if (event.key !== "Enter" || event.metaKey || event.ctrlKey || /^(INPUT|SELECT|TEXTAREA|BUTTON|A)$/.test(event.target.tagName)) return;
      const step = overview.steps.find((entry) => entry.id === overview.next);
      if (step?.action?.label) root.querySelector(".step.next .btn:not(:disabled)")?.click();
    };
  }
  let key = () => {};
  const onKey = (event) => key(event);
  addEventListener("keydown", onKey);

  async function refresh() {
    clearTimeout(timer);
    if (gone) return;
    const overview = await call("GET", api("/api/shoot/overview", ctx.key));
    if (gone) return;
    // The free space moves by the byte; what is shown of it is the line.
    const now = JSON.stringify({ ...overview, make: overview.make && [overview.make.line, overview.make.fits] });
    if (now !== shown) { shown = now; paint(overview); }
    // While a job runs the page keeps up with it; a finished one stays as it ended.
    // Repainting would take the focus from a button: idle, the page is drawn again only when something changed.
    timer = setTimeout(() => refresh().catch(ctx.showError), overview.job?.running ? POLL_MS : IDLE_POLL_MS);
  }
  root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "Reading the block…")));
  refresh().catch(ctx.showError);
  return () => { gone = true; clearTimeout(timer); removeEventListener("keydown", onKey); };
}

// The address a phone opens, as a code to point its camera at and as text to type.
export function phoneCode(address) {
  const { d, side } = qrPath(address);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${side} ${side}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `QR code for ${address}`);
  svg.innerHTML = `<rect width="${side}" height="${side}" fill="#fff"/><path d="${d}" fill="#000"/>`;
  return h("div", { class: "phone-code" }, svg, h("code", { class: "addr" }, address.replace(/^https:\/\//, "")));
}

/**
 * Make the video, at the end of Capture: one button, the agent's question the first time it is pressed, and the make as it runs.
 * ui: {asking, ask(bool), refresh()}. → {main: the button or null, body: [what goes under it]}
 */
export function makeControls(overview, ctx, { asking, ask, refresh }) {
  const action = overview.steps.find((step) => step.id === "make")?.action, agent = overview.agent ?? { configured: null, detected: [] };
  const again = { changed: refresh, showError: ctx.showError }, toReview = () => ctx.setView("review");
  const job = agentJob(overview.job, ctx.key, { ...again, onDone: toReview }) ?? (overview.job?.kind === "make" ? jobPanel(overview.job, { onDone: toReview }) : null);
  if (action?.do !== "make") return { main: action?.view === "review" ? h("button", { class: "btn primary", type: "button", onclick: toReview }, action.label) : null, body: [job].filter(Boolean) };
  if (overview.make && !overview.make.fits) return { main: null, body: [h("span", { class: "blocked" }, `${overview.make.line} Free some space first.`), job].filter(Boolean) };
  const running = Boolean(overview.job?.running);
  const start = (via) => call("POST", api("/api/shoot/make", ctx.key), { only: action.only ?? [], ...(via === "key" ? { with: "key" } : {}) }).then(refresh, ctx.showError);
  // Local making runs on the person's own agent. launchclip make with an API key costs money: it is offered, never the default, and always asks.
  const mine = agent.configured ?? agent.detected[0] ?? null;
  const viaKey = () => { if (window.confirm("launchclip make plans each video with your API key, and that is billed to you. Go ahead?")) start("key"); };
  // While the agent's question is open its own Yes is the one button; Not now closes it.
  const main = mine && !(asking && !agent.configured)
    ? h("button", { class: "btn primary big", type: "button", disabled: running, onclick: () => (agent.configured ? start("agent") : ask(true)) }, running ? "Making…" : "Make the video")
    : null;
  return { main, body: [
    agent.configured ? agreedLine(agent, again) : null,
    !agent.configured && asking ? consent(agent, { showError: ctx.showError, changed: () => { ask(false); start("agent"); } }) : null,
    !agent.configured && asking ? h("button", { class: "btn quiet", type: "button", onclick: () => ask(false) }, "Not now") : null,
    job,
    // The other ways are one tap away, not on the page: pasting into an agent yourself, or a paid make with a key.
    agent.configured || asking ? null : more(pasteAsk(overview.asks?.make ?? "Make the videos of this shoot block"),
      overview.make_model ? h("button", { class: "btn quiet paid", type: "button", disabled: running, onclick: viaKey }, "Use my API key instead (billed to me)")
        : mine ? null : h("p", {}, KEY_HINT))
  ].filter(Boolean) };
}

/** Drafts: each video of the block, and its draft on the review page when it has one. */
export function mountDrafts(root, ctx) {
  let gone = false;
  call("GET", api("/api/shoot/overview", ctx.key)).then((overview) => {
    if (gone) return;
    const drafts = overview.videos.filter((video) => video.render);
    ctx.setProgress?.(overview);
    ctx.setState(`${drafts.length} ${drafts.length === 1 ? "draft" : "drafts"} to review`);
    const said = { ready: "Ready to make", waiting: "Waiting on footage", changed: "Its takes or script changed since this draft", made: "Draft made" };
    root.replaceChildren(h("main", { class: "drafts" },
      h("h1", {}, drafts.length ? "Review" : "No drafts yet"),
      h("p", { class: "lead" }, drafts.length ? "Open one, tap a scene, say what to change." : "Made videos appear here."),
      h("div", { class: "list" }, overview.videos.map((video) => h("div", { class: "video" },
        h("small", {}, `Video ${video.n} · ${video.kind}`), h("b", {}, video.title),
        h("span", {}, video.state === "waiting" && video.why ? `Waiting: ${video.why}` : said[video.state] ?? video.state),
        h("div", { class: "row-actions" },
          video.render ? h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("draft", { video: video.id }) }, "Open the draft") : null,
          // The storyboard is the whole video from the plan on: it is always there, and is the thing to open until there is a draft.
          h("button", { class: `btn${video.render ? "" : " primary"}`, type: "button", onclick: () => ctx.setView("storyboard", { video: video.id }) }, "Storyboard"))))),
      drafts.length ? null : h("p", {}, h("button", { class: "btn", type: "button", onclick: () => ctx.setView("storyboard") }, "Open the storyboard"))));
  }).catch(ctx.showError);
  return () => { gone = true; };
}
