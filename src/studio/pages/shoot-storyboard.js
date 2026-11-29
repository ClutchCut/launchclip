// The storyboard of one video of a block, before anything renders: each
// scene as a frame of the live preview, and a panel to talk about one scene.
// What is said becomes a note on that scene (the notes the review page and
// `launchclip notes` already share); the agent's reply and the changed frame
// arrive here by themselves, with "Looks right" and "Undo" on each change.
import { h } from "/static/dom.js";

const POLL_MS = 2000;
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
async function call(method, url, body) {
  const response = await fetch(url, { method, headers: body === undefined ? {} : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
  return data;
}

/** The words of the narration that fall in a scene, as one line. */
export function saidIn(words, start, end) {
  return (words ?? []).filter((word) => word.start >= start - 0.05 && word.start < end - 0.05).map((word) => word.text).join(" ");
}

export function mountStoryboard(root, ctx) {
  const id = new URLSearchParams(location.search).get("v");
  const query = `?b=${encodeURIComponent(ctx.key)}&v=${encodeURIComponent(id ?? "")}`;
  const drafts = `launchclip.storyboard.${ctx.key}.${id}`;
  let gone = false, timer = null, state = null, project = null, seen = "", selected = null, sending = false, problem = null;
  const frames = new Map();
  const input = h("textarea", { rows: 3, placeholder: "Say what should change in this scene", "aria-label": "What should change in this scene" });
  const memory = () => { try { return JSON.parse(localStorage.getItem(drafts)) ?? {}; } catch { return {}; } };
  const remember = (patch) => { try { localStorage.setItem(drafts, JSON.stringify({ ...memory(), ...patch })); } catch { /* a private window */ } };
  input.addEventListener("input", () => remember({ [`text.${selected}`]: input.value }));

  const scenes = () => (project?.scenes ?? []).slice().sort((a, b) => a.start - b.start || a.track - b.track);
  const notesOf = (scene) => (project?.notes ?? []).filter((note) => note.scene === scene.id && note.mark === "change");
  const changesOf = (scene) => (state?.changes ?? []).filter((change) => change.scenes.includes(scene.id));

  function select(sceneId) {
    selected = sceneId;
    remember({ selected });
    input.value = memory()[`text.${selected}`] ?? "";
    paint();
  }

  async function send() {
    const scene = scenes().find((entry) => entry.id === selected), note = input.value.trim();
    if (!scene || !note || sending) return;
    sending = true; problem = null; paint();
    try {
      await call("POST", `/api/notes?p=${encodeURIComponent(state.video.key)}`, { note, scene: scene.id, start: scene.start, end: scene.end, mark: "change" });
      input.value = "";
      remember({ [`text.${selected}`]: "" });
    } catch (error) { problem = error.message; }
    sending = false;
    await refresh();
  }
  const settle = (what, change) => call("POST", `/api/shoot/storyboard/${what}${query}&c=${encodeURIComponent(change.id)}`).then(refresh, (error) => { problem = error.message; paint(); });

  async function approve() {
    problem = null;
    try {
      // The approval is a note too: an agent building the video sees it where it sees every other note.
      await call("POST", `/api/notes?p=${encodeURIComponent(state.video.key)}`, { note: "Storyboard approved: render this video.", mark: "approve" });
      if (state.make_model) await call("POST", `/api/shoot/storyboard/approve${query}`);
    } catch (error) { problem = error.message; }
    await refresh();
  }

  // One card a scene, kept between updates: an iframe that leaves the page and comes back loads again, so nothing here is rebuilt
  // unless it has to be. A scene's frame is the live preview paused in that scene, drawn again only when the scene changed.
  function card(scene, index, format) {
    let held = frames.get(scene.id);
    if (!held) {
      held = { frame: h("span", { class: "sb-frame" }), title: h("b", {}), when: h("small", {}), flag: h("small", { class: "sb-flag" }), key: null };
      held.el = h("button", { class: "sb-scene", type: "button", onclick: () => select(scene.id) }, held.frame, held.title, held.when, held.flag);
      frames.set(scene.id, held);
    }
    const version = changesOf(scene).map((change) => `${change.id}${change.status}`).join(","), key = `${scene.start}|${scene.end}|${version}`;
    if (held.key !== key) {
      const at = Math.round((scene.start + Math.max(Math.min(0.4, scene.end - scene.start), (scene.end - scene.start) * 0.6)) * 100) / 100;
      held.frame.replaceChildren(h("iframe", { src: `${state.preview}?bare&muted&t=${at}&v=${encodeURIComponent(version)}`, title: `Scene ${index + 1} at ${clock(at)}`, tabIndex: -1 }));
      held.key = key;
    }
    const open = notesOf(scene).filter((note) => note.status === "open").length, changed = changesOf(scene).some((change) => change.status === "new");
    held.frame.style.aspectRatio = `${format.width} / ${format.height}`;
    held.el.className = `sb-scene${scene.id === selected ? " on" : ""}${changed ? " changed" : ""}`;
    held.el.setAttribute("aria-pressed", String(scene.id === selected));
    // A scene with no words on screen (a cut, a punch-in) is named by what is said in it.
    const name = scene.label || saidIn(state.words, scene.start, scene.end).split(" ").slice(0, 6).join(" ");
    held.title.textContent = `${index + 1}${name ? ` · ${name}` : ""}`;
    held.when.textContent = `${clock(scene.start)} to ${clock(scene.end)} · ${scene.module}`;
    held.flag.textContent = changed ? "Changed: have a look" : open ? `${open} ${open === 1 ? "note" : "notes"} from you` : "";
    return held.el;
  }

  function talk(scene, n) {
    const said = saidIn(state.words, scene.start, scene.end);
    const thread = notesOf(scene).flatMap((note) => [
      h("p", { class: "sb-mine" }, note.note),
      note.reply ? h("p", { class: "sb-reply" }, note.reply) : h("p", { class: "sb-wait", role: "status" }, "Waiting for your agent. It reads this with launchclip notes.")
    ]);
    const changes = changesOf(scene).map((change) => change.status === "new"
      ? h("div", { class: "sb-change" }, h("span", {}, "This scene changed. Have a look at its frame."),
        h("button", { class: "btn", type: "button", onclick: () => settle("accept", change) }, "Looks right"),
        h("button", { class: "btn", type: "button", onclick: () => settle("undo", change) }, "Undo"))
      : h("p", { class: "sb-settled" }, change.status === "undone" ? "A change to this scene was undone." : "A change to this scene was kept."));
    return h("aside", { class: "sb-talk" },
      h("h2", { class: "label" }, `Scene ${n}${scene.label ? ` · ${scene.label}` : ""}`),
      said ? h("p", { class: "sb-said" }, `“${said}”`) : null,
      h("div", { class: "sb-thread" }, thread, changes),
      h("div", { class: "sb-say" },
        problem ? h("p", { class: "bad", role: "alert" }, problem) : null,
        input,
        h("button", { class: "btn primary", type: "button", disabled: sending, onclick: () => send() }, sending ? "Sending…" : "Send to your agent", h("kbd", {}, "⌘ Enter"))));
  }

  const shell = { top: h("header", { class: "sb-top" }), strip: h("div", { class: "sb-strip" }), hint: h("div", {}), side: h("div", { class: "sb-side" }), main: null, order: "" };
  shell.main = h("main", { class: "sb" }, shell.top, h("div", { class: "sb-body" }, h("section", { class: "sb-scenes" }, shell.hint, shell.strip), shell.side));

  function paint() {
    if (gone || !state) return;
    const video = state.video, back = h("a", { class: "sb-back", href: "?view=drafts", onclick: (event) => { event.preventDefault(); ctx.setView("drafts"); } }, "← Drafts");
    const job = state.job?.running ? state.job : null;
    if (!state.planned) {
      ctx.setState(`Video ${video.n} · no storyboard yet`);
      root.replaceChildren(h("main", { class: "sb" }, h("div", { class: "none" },
        back, h("h1", {}, `Video ${video.n} has no storyboard yet`),
        h("p", {}, "A storyboard is the video planned scene by scene and playable here, with nothing rendered. Checking it first means a change takes seconds, not a render."),
        job ? h("p", { class: "running", role: "status" }, `Planning… ${job.lines.at(-1) ?? ""}`)
          : state.make_model ? h("p", {}, h("button", { class: "btn primary", type: "button", onclick: () => call("POST", `/api/shoot/storyboard/plan${query}`).then(refresh, ctx.showError) }, "Plan the storyboard"))
            : h("div", { class: "ask" }, h("small", {}, "Ask your agent"), h("p", {}, `“Plan video ${video.n} of this block and stop at the storyboard”`), h("small", {}, "or in a terminal, in the video's folder"), h("code", {}, "launchclip finish . --plan-only")),
        state.job?.error ? h("p", { class: "bad", role: "alert" }, state.job.error.split("\n")[0]) : null)));
      return;
    }
    const list = scenes();
    if (!list.some((scene) => scene.id === selected)) { selected = list.find((scene) => scene.id === memory().selected)?.id ?? list[0]?.id ?? null; input.value = memory()[`text.${selected}`] ?? ""; }
    const waiting = (project.notes ?? []).filter((note) => note.status === "open" && note.mark === "change").length, fresh = state.changes.filter((change) => change.status === "new").length;
    ctx.setState(`Video ${video.n} · storyboard · ${state.rendered ? "a draft exists; approving renders this plan" : "nothing rendered yet"}`);
    const approved = (project.notes ?? []).some((note) => note.mark === "approve" && note.status === "open");
    const format = project.format ?? { width: 9, height: 16 };
    const typing = document.activeElement === input, caret = typing ? [input.selectionStart, input.selectionEnd] : null;
    if (shell.main.parentNode !== root) root.replaceChildren(shell.main);
    shell.top.replaceChildren(back,
      h("div", { class: "sb-which" }, h("b", {}, `Video ${video.n} · ${video.title}`),
        h("span", {}, job ? `${job.kind === "plan" ? "Planning" : "Rendering"}… ${job.lines.at(-1) ?? ""}` : waiting ? `${waiting} ${waiting === 1 ? "note is" : "notes are"} with your agent` : fresh ? `${fresh} ${fresh === 1 ? "change" : "changes"} to look at` : approved && !state.make_model ? "Approved. Your agent renders it from here." : "Check the plan before anything renders.")),
      state.job && !state.job.running && state.job.kind === "make" && state.job.result?.made?.length ? h("a", { class: "btn primary", href: `/review?p=${encodeURIComponent(video.key)}` }, "Review the draft")
        : h("button", { class: "btn primary", type: "button", disabled: Boolean(job) || (approved && !state.make_model), onclick: () => approve() }, state.make_model ? "Approve and make the video" : approved ? "Approved" : "Approve the storyboard", approved && !state.make_model ? null : h("kbd", {}, "⇧ Enter")));
    shell.hint.replaceChildren(
      h("p", { class: "lead" }, "Each frame is the plan, playing live. Click a scene to talk about it; a change here takes seconds."),
      ...(state.make_model ? [] : [h("p", { class: "sb-note" }, "launchclip make has no model set up on this computer, so approving leaves a note for your agent instead of starting a render here.")]));
    const cards = list.map((scene, index) => card(scene, index, format)), order = list.map((scene) => scene.id).join("|");
    for (const sceneId of [...frames.keys()]) if (!list.some((scene) => scene.id === sceneId)) frames.delete(sceneId);
    if (order !== shell.order) { shell.strip.replaceChildren(...cards); shell.order = order; }
    const chosen = list.find((scene) => scene.id === selected);
    shell.side.replaceChildren(...(chosen ? [talk(chosen, list.indexOf(chosen) + 1)] : []));
    if (typing) { input.focus(); input.setSelectionRange(...caret); }
  }

  async function refresh() {
    clearTimeout(timer);
    if (gone) return;
    try {
      state = await call("GET", `/api/shoot/storyboard${query}`);
      project = state.planned ? await call("GET", `/api/project?p=${encodeURIComponent(state.video.key)}`) : null;
    } catch (error) { if (!state) { ctx.showError(error); return; } problem = error.message; }
    if (gone) return;
    // The page is drawn again only when something it shows changed: a note being typed is never disturbed for nothing.
    const now = JSON.stringify([state, project?.scenes, project?.notes, sending, problem]);
    if (now !== seen) { seen = now; paint(); }
    timer = setTimeout(refresh, POLL_MS);
  }

  const keys = (event) => {
    if (!state?.planned) return;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); send(); return; }
    if (event.target === input || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
    if (event.key === "Enter" && event.shiftKey) { event.preventDefault(); root.querySelector(".sb-top .btn.primary:not(:disabled)")?.click(); return; }
    const list = scenes(), at = list.findIndex((scene) => scene.id === selected);
    if (event.key === "ArrowRight" && at < list.length - 1) select(list[at + 1].id);
    else if (event.key === "ArrowLeft" && at > 0) select(list[at - 1].id);
  };
  addEventListener("keydown", keys);
  root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "Reading the storyboard…")));
  refresh();
  return () => { gone = true; clearTimeout(timer); removeEventListener("keydown", keys); };
}
