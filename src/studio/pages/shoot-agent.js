// Handing work to the person's own agent from the Shoot pages: the question
// asked before any agent is started, the sentence to paste when there is none,
// and the running job with its Stop. The server side is src/studio/agent.js.
import { h } from "/static/dom.js";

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
export function pasteAsk(sentence, { label = "No agent here? Paste this into yours" } = {}) {
  const button = h("button", { class: "btn quiet", type: "button", onclick: () => navigator.clipboard.writeText(sentence).then(() => { button.textContent = "Copied"; }, () => { button.textContent = "Select and copy it"; }) }, "Copy");
  return h("div", { class: "ask" }, h("small", {}, label), h("p", {}, `“${sentence}”`), button, h("small", {}, "This page updates by itself when the agent has done the work."));
}

/**
 * Asked once, before anything is started: an agent found on this computer,
 * the exact command, what it may do, and whose account it runs on.
 * agent: {configured, detected}. changed() is called after a yes.
 */
export function consent(agent, { changed, showError }) {
  if (agent.configured || !agent.detected.length) return null;
  return h("div", { class: "ask agent-consent" },
    h("small", {}, "Let your agent do this"),
    agent.detected.map((entry) => h("div", { class: "agent-offer" },
      h("p", {}, `${entry.name} is installed on this computer. With your yes, this page starts it for Make, Approve and notes with this command:`),
      h("code", {}, entry.command),
      h("p", {}, `${entry.allows} It runs on your own ${entry.name} subscription, in this block's folder. LaunchClip needs no key for it and sends nothing anywhere. Nothing starts until you press a button here.`),
      h("button", { class: "btn primary", type: "button", onclick: () => call("POST", "/api/agent", { id: entry.id }).then(changed, showError) }, `Yes, use ${entry.name}`))),
    h("p", { class: "sb-note" }, "A different command: launchclip studio --agent \"<command>\". You can take the yes back at any time."));
}

/** One line under a button: which command runs, and a way to take the yes back. */
export function agreedLine(agent, { changed, showError }) {
  if (!agent.configured) return null;
  return h("span", { class: "fine agent-line" }, `${agent.configured.name}, on your own subscription: `, h("code", {}, agent.configured.command), " ",
    h("button", { class: "btn quiet", type: "button", title: "Forget this command; the page asks again before it starts an agent", onclick: () => call("DELETE", "/api/agent").then(changed, showError) }, "Stop using it"));
}

/** An agent job as it runs and as it ended. → an element, or null when the job is not an agent's. */
export function agentJob(job, key, { changed, showError, onDone } = {}) {
  if (job?.kind !== "agent") return null;
  const lines = h("pre", { class: "agent-lines" }, job.lines.slice(-8).join("\n") || "starting");
  if (job.running) return h("div", { class: "job running", role: "status" }, h("b", {}, "Your agent is working…"), lines,
    h("small", {}, "It runs on this computer, on your own subscription. You can carry on; this page keeps up."),
    job.stoppable ? h("button", { class: "btn", type: "button", onclick: () => stopJob(key).then(changed, showError) }, "Stop") : null);
  if (job.error) return h("div", { class: "job failed", role: "alert" }, h("b", {}, "Your agent stopped with an error"), lines, h("pre", {}, job.error));
  return h("div", { class: `job ${job.result?.stopped ? "failed" : "done"}` }, h("b", {}, job.result?.stopped ? "Stopped. What it had finished is kept." : "Your agent has finished"), lines,
    onDone && !job.result?.stopped ? h("button", { class: "btn", type: "button", onclick: onDone }, "Review the drafts") : null);
}
