// The block home, the Film choice and the Drafts list: the views of a shoot
// block that say where it stands and offer the one next thing to do. Loaded
// on the computer running the studio only.
import { h, icon } from "/static/dom.js";
import { KEY_HINT, agentJob, agreedLine, consent, pasteAsk } from "/static/shoot-agent.js";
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
  if (job.running) return h("div", { class: "job running", role: "status" }, h("b", {}, `${what}…`), h("span", {}, job.lines.at(-1) ?? "starting"), h("small", {}, "This runs on this computer. You can carry on; this page keeps up."));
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

  // The agent's yes is asked for where it is needed: after the main button is pressed, the first time only.
  let asking = false;
  function stepRow(step, overview) {
    const next = overview.next === step.id, action = step.action;
    const make = action?.do === "make", agent = overview.agent ?? { configured: null, detected: [] };
    const full = make && overview.make && !overview.make.fits ? `${overview.make.line} Free some space first.` : null;
    const running = Boolean(action?.do && overview.job?.running);
    const enter = (primary) => (primary ? h("kbd", {}, "Enter") : null);
    let main = null, body = [];
    if (make && !full) {
      // Local making runs on the person's own agent. launchclip make with an API key costs money: it is offered, never the default.
      const mine = agent.configured ?? agent.detected[0] ?? null;
      const viaAgent = () => act({ ...action, with: "agent" }).catch(ctx.showError);
      const viaKey = () => { if (window.confirm("launchclip make plans each video with your API key, and that is billed to you. Go ahead?")) act({ ...action, with: "key" }).catch(ctx.showError); };
      // While the agent's question is open its own Yes is the one button; Not now closes it.
      if (mine && !(asking && !agent.configured)) main = h("button", { class: `btn${next ? " primary" : ""}`, type: "button", disabled: running, onclick: () => (agent.configured ? viaAgent() : ((asking = true), paint(overview))) }, `${action.label} with ${mine.name === "Your agent" ? "your agent" : mine.name}`, enter(next));
      body = [
        agent.configured ? agreedLine(agent, again) : null,
        !agent.configured && asking ? consent(agent, { showError: ctx.showError, changed: () => { asking = false; viaAgent(); } }) : null,
        !agent.configured && asking ? h("button", { class: "btn quiet", type: "button", onclick: () => { asking = false; paint(overview); } }, "Not now") : null,
        // A make that is running, or has just ended, is shown here, where it was started.
        agentJob(overview.job, ctx.key, { ...again, onDone: () => ctx.setView("drafts") }) ?? (overview.job?.kind === "make" ? jobPanel(overview.job, { onDone: () => ctx.setView("drafts") }) : null),
        agent.configured || asking ? null : pasteAsk(overview.asks?.make ?? "Make the videos of this shoot block", mine ? { label: "Or paste this into your agent yourself" } : undefined),
        overview.make_model ? h("button", { class: "btn quiet paid", type: "button", disabled: running, onclick: viaKey }, "Or use launchclip make with your API key (billed to you)")
          : mine ? null : h("span", { class: "fine" }, KEY_HINT)
      ].filter(Boolean);
    } else if (action?.label) {
      const blocked = full !== null;
      main = h("button", { class: `btn${next && !blocked ? " primary" : ""}`, type: "button", disabled: blocked || running, onclick: () => act(action).catch(ctx.showError) }, action.label, enter(next && !blocked));
    }
    return h("div", { class: `step${step.done ? " done" : ""}${next ? " next" : ""}` },
      h("span", { class: "n" }, step.done ? icon("check") : String(step.n)),
      h("div", { class: "what" }, h("b", {}, step.title), h("span", {}, step.state),
        step.problem ? h("pre", { class: "problem-text" }, step.problem) : null,
        action?.ask && next ? ask(action) : null,
        full ? h("span", { class: "blocked" }, full) : make && overview.make ? h("span", { class: "fine" }, overview.make.line) : null),
      main ?? (step.done ? h("span", { class: "donetag" }, "Done") : null),
      // What a step needs beyond one line (the agent's question, the sentence to paste) takes the row's full width under it.
      body.length ? h("div", { class: "step-body" }, body) : null);
  }

  function paint(overview) {
    ctx.setState(overview.summary);
    const waiting = { ready: "Ready to make", made: "Draft made", waiting: "Waiting on footage", changed: "Changed since its draft" };
    root.replaceChildren(h("main", { class: "home" },
      h("div", { class: "flow" },
        h("h2", { class: "label" }, "Where this block is"),
        overview.steps.map((step) => stepRow(step, overview)),
        // A job that belongs to no step (sorting footage) is shown under the steps; a make is shown in step 5.
        overview.steps.some((step) => step.action?.do === "make") && ["agent", "make"].includes(overview.job?.kind) ? null : agentJob(overview.job, ctx.key, { ...again, onDone: () => ctx.setView("drafts") }) ?? jobPanel(overview.job, { onDone: () => ctx.setView("drafts") })),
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

/** Film: the two ways to film side by side, and a place to drop footage already shot. */
// The address a phone opens, as a code to point its camera at and as text to type.
function phoneCode(address) {
  const { d, side } = qrPath(address);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${side} ${side}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `QR code for ${address}`);
  svg.innerHTML = `<rect width="${side}" height="${side}" fill="#fff"/><path d="${d}" fill="#000"/>`;
  return h("div", { class: "phone-code" }, svg, h("code", { class: "addr" }, address.replace(/^https:\/\//, "")));
}

export function mountFilm(root, ctx) {
  let gone = false, timer = null, uploads = [];
  const open = (view) => (event) => { event.preventDefault(); ctx.setView(view); };

  async function send(files, overview) {
    for (const file of files) {
      const entry = { name: file.name, state: "sending" };
      uploads.push(entry);
      paint(overview);
      try {
        const response = await fetch(api("/api/shoot/footage", ctx.key, `&name=${encodeURIComponent(file.name)}`), { method: "POST", body: file });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
        entry.state = "in the block";
      } catch (error) { entry.state = `not added: ${error.message}`; entry.failed = true; }
      if (gone) return;
      paint(overview);
    }
  }
  async function sort() { await call("POST", api("/api/shoot/sort", ctx.key)); await refresh(); }

  function paint(overview) {
    const c = overview.counts;
    ctx.setState(c ? `Step 3 of 5 · ${c.filmed} of ${c.scenes} ${c.scenes === 1 ? "scene" : "scenes"} filmed` : overview.summary);
    if (!c) { root.replaceChildren(h("main", { class: "film" }, h("h1", {}, "Nothing to film yet"), h("p", { class: "lead" }, "This block has no plan to film from. The Overview says what is missing."), h("p", {}, h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("overview") }, "Open the Overview")))); return; }
    const job = overview.job?.kind === "sort" ? overview.job : null;
    const sorted = job && !job.running && !job.error;
    const drop = h("div", { class: "drop", ondragover: (event) => { event.preventDefault(); drop.classList.add("over"); }, ondragleave: () => drop.classList.remove("over"), ondrop: (event) => { event.preventDefault(); drop.classList.remove("over"); send([...event.dataTransfer.files], overview).catch(ctx.showError); } },
      h("div", {}, h("b", {}, "Already filmed?"), h("span", {}, " Drop your files here, or copy them into the block's ", h("code", {}, overview.footage), " folder."),
        uploads.length ? h("ul", {}, uploads.map((entry) => h("li", { class: entry.failed ? "bad" : "" }, `${entry.name}: ${entry.state}`))) : null,
        job?.running ? h("p", { class: "running", role: "status" }, `Sorting… ${job.lines.at(-1) ?? ""}`) : job?.error ? h("p", { class: "bad", role: "alert" }, job.error.split("\n")[0])
          : sorted && job.result ? h("p", { class: "sorted-line", role: "status" }, `Sorted: ${job.result.takes} ${job.result.takes === 1 ? "take" : "takes"} found, ${job.result.assigned} placed${job.result.takes - job.result.assigned ? `, ${job.result.takes - job.result.assigned} for you to look at` : ""}.`) : null),
      h("label", { class: "btn quiet" }, "Choose files", h("input", { type: "file", multiple: true, hidden: true, accept: "video/*,audio/*", onchange: (event) => send([...event.target.files], overview).catch(ctx.showError) })),
      // Footage can arrive after a sort: sorting stays one press away.
      h("button", { class: "btn", type: "button", disabled: Boolean(job?.running), onclick: () => sort().catch(ctx.showError) }, job?.running ? "Sorting…" : sorted ? "Sort again" : "Sort footage"),
      sorted ? h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("takes") }, "See the takes") : null);
    root.replaceChildren(h("main", { class: "film" },
      h("h1", {}, "How are you filming today?"),
      h("p", { class: "lead" }, `${c.scenes} ${c.scenes === 1 ? "scene" : "scenes"} across ${overview.videos.filter((video) => video.kind === "filmed").length} ${overview.videos.filter((video) => video.kind === "filmed").length === 1 ? "video" : "videos"}, in ${c.setups} ${c.setups === 1 ? "setup" : "setups"}. About ${c.minutes} minutes. You can mix both ways.`),
      h("div", { class: "ways" },
        h("div", { class: "way" },
          h("small", {}, ctx.tailnet ? "On this phone" : "On this computer"), h("b", {}, "Record with the teleprompter"),
          h("p", {}, ctx.tailnet ? "Your lines scroll over the picture while this phone's camera records. Each take you keep is sent to the computer running the studio and filed under its video and scene." : "Your lines scroll over the picture while this computer's camera records. Each take is filed under its video and scene the moment you keep it."),
          h("ul", {}, h("li", {}, "Asks for your camera and microphone when you start."), h("li", {}, ctx.tailnet ? "Takes go to your own computer over your tailnet, and nowhere else." : "Nothing is uploaded; takes stay in this block's folder.")),
          h("a", { class: "btn primary", href: "?view=teleprompter", onclick: open("teleprompter") }, "Open the teleprompter")),
        h("div", { class: "way" },
          h("small", {}, "Phone or camera"), h("b", {}, "Film it yourself, with cue cards"),
          h("p", {}, "Open the cue cards on your phone, or print the shot list. Say the slate before each take, then drop the files into this block and press Sort footage."),
          h("ul", {}, h("li", {}, "Does not use this computer's camera."),
            ctx.tailnet ? null
              : overview.phone_films ? h("li", {}, "Your phone can film too: open this on it, with Tailscale on.")
                : overview.tailscale_problem ? h("li", { class: "bad" }, overview.tailscale_problem)
                  : overview.phone ? h("li", {}, "Phone on the same wifi (cue cards and the shot list): ", h("code", { class: "addr" }, overview.phone.replace(/^http:\/\//, "")))
                    : h("li", {}, "To film with your phone's browser, start the studio with ", h("code", {}, "--tailscale"), "; for the cue cards alone on the same wifi, ", h("code", {}, "--lan"), ".")),
          !ctx.tailnet && overview.phone_films ? phoneCode(overview.phone) : null,
          h("div", { class: "pair" }, h("a", { class: "btn", href: "?view=cards", onclick: open("cards") }, "Cue cards"), h("a", { class: "btn", href: "?view=sheet", onclick: open("sheet") }, "Shot list")))),
      drop));
  }

  async function refresh() {
    clearTimeout(timer);
    if (gone) return;
    const overview = await call("GET", api("/api/shoot/overview", ctx.key));
    if (gone) return;
    paint(overview);
    if (overview.job?.running) timer = setTimeout(() => refresh().catch(ctx.showError), POLL_MS);
  }
  root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "Reading the block…")));
  refresh().catch(ctx.showError);
  return () => { gone = true; clearTimeout(timer); };
}

/** Drafts: each video of the block, and its draft on the review page when it has one. */
export function mountDrafts(root, ctx) {
  let gone = false;
  call("GET", api("/api/shoot/overview", ctx.key)).then((overview) => {
    if (gone) return;
    const drafts = overview.videos.filter((video) => video.render);
    ctx.setState(`Step 5 of 5 · ${drafts.length} ${drafts.length === 1 ? "draft" : "drafts"} to review`);
    const said = { ready: "Ready to make", waiting: "Waiting on footage", changed: "Its takes or script changed since this draft", made: "Draft made" };
    root.replaceChildren(h("main", { class: "drafts" },
      h("h1", {}, drafts.length ? "Watch each draft and say what should change" : "No drafts yet"),
      h("p", { class: "lead" }, drafts.length ? "A draft opens with its timeline: click a scene and say what should change. Your agent changes that scene, renders it alone, and the draft here updates." : "A video appears here once it is made. The Overview shows what can be made now."),
      h("div", { class: "list" }, overview.videos.map((video) => h("div", { class: "video" },
        h("small", {}, `Video ${video.n} · ${video.kind}`), h("b", {}, video.title),
        h("span", {}, video.state === "waiting" && video.why ? `Waiting: ${video.why}` : said[video.state] ?? video.state),
        h("div", { class: "row-actions" },
          video.render ? h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("draft", { video: video.id }) }, "Open the draft") : null,
          // The storyboard is the whole video from the plan on: it is always there, and is the thing to open until there is a draft.
          h("button", { class: `btn${video.render ? "" : " primary"}`, type: "button", onclick: () => ctx.setView("storyboard", { video: video.id }) }, "Storyboard"))))),
      drafts.length ? null : h("p", {}, h("button", { class: "btn", type: "button", onclick: () => ctx.setView("overview") }, "Open the Overview"))));
  }).catch(ctx.showError);
  return () => { gone = true; };
}
