// Handing work to the person's own agent from the Shoot pages: the question
// asked before any agent is started, the sentence to paste when there is none,
// and the running job with its Stop. The server side is src/studio/agent.js.
import { h } from "/static/dom.js";

/** Detail kept off the page until asked for: one "More" line. */
export const more = (...children) => h("details", { class: "more" }, h("summary", {}, "More"), ...children);

export const KEY_HINT = "launchclip make plans with a model key: put OPENAI_API_KEY or ANTHROPIC_API_KEY in ~/.launchclip/.env (launchclip doctor --models shows what it finds). Your agent needs no key.";

async function call(method, url, body) {
  const response = await fetch(url, { method, headers: body === undefined ? {} : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
  return data;
}

/** Start a task with the agreed agent. task: make | plan | approve | note. */
export const handOff = (key, task, fields = {}) => call("POST", `/api/shoot/agent?b=${encodeURIComponent(key)}`, { task, ...fields });
export const stopJob = (key) => call("POST", `/api/shoot/job/stop?b=${encodeURIComponent(key)}`);

/** The sentence to paste into an agent, with a button that copies it. */
export function pasteAsk(sentence, { label = "Or paste into your agent" } = {}) {
  const button = h("button", { class: "btn quiet", type: "button", onclick: () => navigator.clipboard.writeText(sentence).then(() => { button.textContent = "Copied"; }, () => { button.textContent = "Select and copy it"; }) }, "Copy");
  return h("div", { class: "ask" }, h("small", {}, label), h("p", {}, `“${sentence}”`), button);
}

/**
 * Asked once, before anything is started: an agent found on this computer,
 * the exact command, what it may do, and whose account it runs on.
 * agent: {configured, detected}. changed() is called after a yes.
 */
export function consent(agent, { changed, showError }) {
  if (agent.configured || !agent.detected.length) return null;
  return h("div", { class: "ask agent-consent" },
    agent.detected.map((entry) => h("div", { class: "agent-offer" },
      h("p", {}, `Use ${entry.name}? It runs here, on your subscription.`),
      h("button", { class: "btn primary", type: "button", onclick: () => call("POST", "/api/agent", { id: entry.id }).then(changed, showError) }, `Yes, use ${entry.name}`),
      more(h("p", {}, "This page starts it for Make, Approve and notes with:"), h("code", {}, entry.command),
        h("p", {}, `${entry.allows} It works in this block's folder. LaunchClip needs no key for it and sends nothing anywhere. Another command: launchclip studio --agent "<command>". You can take the yes back at any time.`)))));
}

/**
 * The same question as a small dialog, asked when Make or Send is pressed with no agent agreed: never a card on the page.
 * With no agent found, the sentence to paste instead. → a promise of true after a yes, false when closed.
 */
export function askAgent(agent, { showError, paste }) {
  return new Promise((resolve) => {
    let yes = false;
    const close = h("button", { class: "btn quiet", type: "button", onclick: () => dialog.close() }, "Not now");
    const body = agent.detected.length ? consent(agent, { showError, changed: () => { yes = true; dialog.close(); } })
      : h("div", { class: "ask" }, pasteAsk(paste, { label: "No agent found here. Paste into yours" }), more(h("p", {}, KEY_HINT)));
    const dialog = h("dialog", { class: "agent-ask", onclose: () => { dialog.remove(); resolve(yes); } }, body, close);
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** One line under a button: which command runs, and a way to take the yes back. */
export function agreedLine(agent, { changed, showError }) {
  if (!agent.configured) return null;
  return h("span", { class: "fine agent-line", title: agent.configured.command }, `Using ${agent.configured.name} `,
    h("button", { class: "btn quiet", type: "button", title: "Forget this command; the page asks again before it starts an agent", onclick: () => call("DELETE", "/api/agent").then(changed, showError) }, "Stop using it"));
}

// Elapsed times tick once a second on every status line on the page; a line that is gone stops counting.
const clocks = new Set();
setInterval(() => { for (const el of clocks) { if (!el.isConnected) { clocks.delete(el); continue; } el.textContent = since(el.dataset.started); } }, 1000);
const since = (iso) => { const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000)); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`; };

/**
 * A running job in one line, the way a coding agent shows its work: moving dots, the time so far, what it is doing now in a
 * few words; the last steps behind a tap; Stop when it can be stopped. job: {kind, started, lines, stoppable}.
 */
export function jobStatus(job, { onStop, label } = {}) {
  const clock = h("span", { class: "js-time", "data-started": job.started ?? new Date().toISOString() }, since(job.started ?? new Date().toISOString()));
  clocks.add(clock);
  const now = job.lines.at(-1) ?? label ?? (job.kind === "plan" ? "Planning" : job.kind === "make" ? "Rendering" : job.kind === "sort" ? "Sorting the footage" : "Starting");
  const steps = job.lines.slice(-8);
  return h("div", { class: "js", role: "status" },
    h("span", { class: "js-dots", "aria-hidden": "true" }, h("i"), h("i"), h("i")), clock, h("span", { class: "js-sep", "aria-hidden": "true" }, "·"),
    steps.length > 1 ? h("details", { class: "js-more" }, h("summary", {}, now), h("ol", {}, steps.slice(0, -1).map((step) => h("li", {}, step)))) : h("span", { class: "js-now" }, now),
    job.stoppable && onStop ? h("button", { class: "link js-stop", type: "button", onclick: onStop }, "Stop") : null);
}

/** An agent job as it runs and as it ended. → an element, or null when the job is not an agent's. */
export function agentJob(job, key, { changed, showError, onDone } = {}) {
  if (job?.kind !== "agent") return null;
  const lines = h("pre", { class: "agent-lines" }, job.lines.slice(-8).join("\n") || "starting");
  if (job.running) return h("div", { class: "job running" }, jobStatus(job, { onStop: () => stopJob(key).then(changed, showError) }));
  if (job.error) return h("div", { class: "job failed", role: "alert" }, h("b", {}, "Your agent stopped with an error"), lines, h("pre", {}, job.error));
  return h("div", { class: `job ${job.result?.stopped ? "failed" : "done"}` }, h("b", {}, job.result?.stopped ? "Stopped. What it had finished is kept." : "Your agent has finished"), lines,
    onDone && !job.result?.stopped ? h("button", { class: "btn", type: "button", onclick: onDone }, "See what it made") : null);
}
