// The storyboard of one video of a block, before anything renders: each
// scene as a frame of the live preview, and a panel to talk about one scene.
// What is said becomes a note on that scene (the notes the review page and
// `launchclip notes` already share); the agent's reply and the changed frame
// arrive here by themselves, with "Looks right" and "Undo" on each change.
import { h } from "/static/dom.js";
import { KEY_HINT, agreedLine, consent, handOff, pasteAsk, stopJob } from "/static/shoot-agent.js";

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

/** The words grouped into phrases at each pause: the blocks of the timeline's voice row. */
export function phrases(words, gap = 0.3) {
  const out = [];
  for (const word of words ?? []) {
    const last = out.at(-1);
    if (last && word.start - last.end <= gap) { last.end = word.end; last.text += ` ${word.text}`; } else out.push({ start: word.start, end: word.end, text: word.text });
  }
  return out;
}

export const mountStoryboard = (root, ctx) => mount(root, ctx, "storyboard");
/** The rendered draft with its timeline: the same scenes and the same conversation, on the video as it was rendered. */
export const mountDraft = (root, ctx) => mount(root, ctx, "draft");

function mount(root, ctx, mode) {
  const draft = mode === "draft";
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
    const scene = scenes().find((entry) => entry.id === sceneId);
    if (draft && scene && player.readyState) player.currentTime = scene.start + 0.02;
    paint();
  }

  async function send() {
    const scene = scenes().find((entry) => entry.id === selected), note = input.value.trim();
    if (!scene || !note || sending) return;
    sending = true; problem = null; paint();
    try {
      const made = await call("POST", `/api/notes?p=${encodeURIComponent(state.video.key)}`, { note, scene: scene.id, start: scene.start, end: scene.end, mark: "change" });
      input.value = "";
      remember({ [`text.${selected}`]: "" });
      // The note goes to the agent the person agreed to; with none, it waits to be asked for.
      if (state.agent?.configured) await handOff(ctx.key, "note", { video: state.video.id, note: made.id }).catch((error) => { problem = `Your note is saved. ${error.message}`; });
    } catch (error) { problem = error.message; }
    sending = false;
    await refresh();
  }
  const settle = async (what, change) => {
    try {
      await call("POST", `/api/shoot/storyboard/${what}${query}&c=${encodeURIComponent(change.id)}`);
      // The plan is back, but the draft was rendered from the change: the scene has to be rendered again, and the agent is told so.
      if (draft && what === "undo") for (const scene of scenes().filter((entry) => change.scenes.includes(entry.id))) await call("POST", `/api/notes?p=${encodeURIComponent(state.video.key)}`, { note: "I undid your last change to this scene. Render it again from the plan as it is now.", scene: scene.id, start: scene.start, end: scene.end, mark: "change" });
    } catch (error) { problem = error.message; }
    await refresh();
  };

  async function approve() {
    problem = null;
    try {
      // The approval is a note too: an agent building the video sees it where it sees every other note.
      // The approval is of the plan on screen: its fingerprint goes with it, and the server refuses one for a plan that has changed.
      if (!draft && state.agent?.configured) await handOff(ctx.key, "approve", { video: state.video.id, sha: state.sha });
      await call("POST", `/api/notes?p=${encodeURIComponent(state.video.key)}`, { note: draft ? "Draft approved." : `Storyboard approved: render this video. (plan ${String(state.sha).slice(0, 12)})`, mark: "approve" });
      if (!draft && !state.agent?.configured && state.make_model) await call("POST", `/api/shoot/storyboard/approve${query}`);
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
      note.reply ? h("p", { class: "sb-reply" }, note.reply) : h("p", { class: "sb-wait", role: "status" }, draft ? "Waiting for your agent. It changes this scene and renders it alone; the draft here updates by itself." : "Waiting for your agent. It reads this with launchclip notes.")
    ]);
    const changes = changesOf(scene).map((change) => change.status === "new"
      ? h("div", { class: "sb-change" }, h("span", {}, draft ? "This scene changed and was rendered again. Have a look at it in the draft." : "This scene changed. Have a look at its frame."),
        h("button", { class: "btn", type: "button", onclick: () => settle("accept", change) }, "Looks right"),
        h("button", { class: "btn", type: "button", title: draft ? "Puts the plan back and asks your agent to render the scene again" : "Puts the plan back as it was before this change", onclick: () => settle("undo", change) }, "Undo"))
      : h("p", { class: "sb-settled" }, change.status === "undone" ? "A change to this scene was undone." : "A change to this scene was kept."));
    return h("aside", { class: "sb-talk" },
      h("h2", { class: "label" }, `Scene ${n}${scene.label ? ` · ${scene.label}` : ""}`),
      said ? h("p", { class: "sb-said" }, `“${said}”`) : null,
      h("div", { class: "sb-thread" }, thread, changes,
        // A note with no agent started from here waits to be asked for: the sentence that asks.
        !state.agent?.configured && notesOf(scene).some((note) => note.status === "open") ? pasteAsk(state.asks.note, { label: "No agent is started from this page yet. Paste this into yours" }) : null),
      h("div", { class: "sb-say" },
        problem ? h("p", { class: "bad", role: "alert" }, problem) : null,
        input,
        h("button", { class: "btn primary", type: "button", disabled: sending, onclick: () => send() }, sending ? "Sending…" : "Send to your agent", h("kbd", {}, "⌘ Enter"))));
  }

  const shell = { top: h("header", { class: "sb-top" }), strip: h("div", { class: "sb-strip" }), hint: h("div", {}), side: h("div", { class: "sb-side" }), main: null, order: "" };
  // The draft's stage: the rendered video, what the selected scene holds, and the timeline under both.
  const player = h("video", { controls: true, playsInline: true, preload: "auto" });
  shell.head = h("i", { class: "dr-head" });
  shell.contents = h("div", { class: "dr-contents" });
  shell.lanes = h("div", { class: "dr-lanes" });
  shell.screen = h("div", { class: "dr-screen" }, player);
  shell.stage = h("div", { class: "dr-stage" }, h("div", { class: "dr-watch" }, shell.screen, shell.contents), shell.lanes);
  shell.main = h("main", { class: `sb${draft ? " dr" : ""}` }, shell.top, h("div", { class: "sb-body" }, h("section", { class: "sb-scenes" }, shell.hint, draft ? shell.stage : shell.strip), shell.side));
  let length = 1, arrived = null;
  const moveHead = () => { shell.head.style.left = `${Math.min(100, (player.currentTime / length) * 100)}%`; };
  player.addEventListener("timeupdate", moveHead);
  player.addEventListener("seeked", moveHead);

  function paintDraft(list, format) {
    const latest = project.latest, key = encodeURIComponent(state.video.key);
    if (latest && player.dataset.version !== latest.modified) {
      // A newer render (a scene rendered again and spliced in) replaces the picture where the person was watching.
      const again = Boolean(player.dataset.version), at = player.currentTime || 0;
      if (again) arrived = latest.modified;
      player.dataset.version = latest.modified;
      player.src = `/media/${latest.path}?p=${key}&m=${encodeURIComponent(latest.modified)}`;
      player.addEventListener("loadedmetadata", () => { player.currentTime = again ? at : (list.find((scene) => scene.id === selected)?.start ?? 0); }, { once: true });
    }
    length = Number(project.format?.duration) || state.duration || list.at(-1)?.end || 1;
    shell.screen.style.aspectRatio = `${format.width} / ${format.height}`;
    const chosen = list.find((scene) => scene.id === selected);
    const about = (what) => () => { if (!input.value.trim() || /^About [^:]*: $/.test(input.value)) input.value = `About ${what}: `; remember({ [`text.${selected}`]: input.value }); input.focus(); input.setSelectionRange(input.value.length, input.value.length); };
    const item = (name, detail, what) => h("button", { class: "dr-item", type: "button", onclick: about(what) }, h("b", {}, name), h("small", {}, detail));
    shell.contents.replaceChildren(...(chosen ? [
      h("h2", { class: "label" }, `Scene ${list.indexOf(chosen) + 1} · what's on screen`),
      state.layers?.base ? item("Your take", `${clock(chosen.start)} to ${clock(chosen.end)}`, "the take") : null,
      item(chosen.label || chosen.module, chosen.label ? chosen.module : "graphic", `the ${chosen.module}`),
      ...list.filter((scene) => scene.id !== chosen.id && scene.start < chosen.end && scene.end > chosen.start).map((scene) => item(scene.label || scene.module, `${scene.module} · ${clock(scene.start)} to ${clock(scene.end)}`, `the ${scene.module}`)),
      ...(state.layers?.captions ?? []).map((captions) => item("Captions", [captions.style, captions.position].filter(Boolean).join(" · "), "the captions")),
      h("p", { class: "dr-hint" }, "Click anything to say what should change. Only this scene is rendered again.")
    ].filter(Boolean) : []));
    const place = (start, end) => ({ left: `${(start / length) * 100}%`, width: `${Math.max(0.6, ((end - start) / length) * 100)}%` });
    const block = (scene) => h("button", { class: `dr-block${scene.id === selected ? " on" : ""}${changesOf(scene).some((change) => change.status === "new") ? " changed" : ""}`, type: "button", style: place(scene.start, scene.end), title: `${scene.label || scene.module} · ${clock(scene.start)} to ${clock(scene.end)}`, onclick: (event) => { event.stopPropagation(); select(scene.id); } }, `${list.indexOf(scene) + 1} ${scene.label || scene.module}`);
    const lane = (name, blocks) => h("div", { class: "dr-lane" }, h("small", {}, name), h("div", { class: "dr-track" }, blocks));
    const step = length > 40 ? 10 : length > 12 ? 5 : 1, ticks = [];
    for (let t = 0; t <= length; t += step) ticks.push(h("span", { style: { left: `${(t / length) * 100}%` } }, clock(t)));
    const seek = (event) => { const box = event.currentTarget.getBoundingClientRect(); if (player.readyState) player.currentTime = Math.max(0, Math.min(length, ((event.clientX - box.left) / box.width) * length)); };
    shell.lanes.replaceChildren(
      h("div", { class: "dr-lane" }, h("small", {}, ""), h("div", { class: "dr-ruler" }, ticks)),
      h("div", { class: "dr-rows", onclick: seek },
        lane("Scenes", list.filter((scene) => !scene.track).map(block)),
        list.some((scene) => scene.track) ? lane("Graphics", list.filter((scene) => scene.track).map(block)) : null,
        state.words?.length ? lane("Voice", phrases(state.words).map((phrase) => h("span", { class: "dr-voice", style: place(phrase.start, phrase.end), title: phrase.text }, phrase.text))) : null,
        h("div", { class: "dr-lane dr-over" }, h("small", {}, ""), h("div", { class: "dr-track" }, shell.head))),
      h("p", { class: "dr-hint" }, "Scenes, graphics and voice. Click a block to open it; click empty time to move there."));
    moveHead();
  }

  function paint() {
    if (gone || !state) return;
    const video = state.video, back = h("a", { class: "sb-back", href: "?view=drafts", onclick: (event) => { event.preventDefault(); ctx.setView("drafts"); } }, "← Drafts");
    const job = state.job?.running ? state.job : null;
    // Who does the work: the agent the person agreed to, else launchclip make with a key, else nobody from this page.
    const agent = state.agent ?? { configured: null, detected: [] }, again = { changed: () => refresh(), showError: ctx.showError }, canRun = Boolean(agent.configured) || state.make_model;
    if (!state.planned) {
      ctx.setState(`Video ${video.n} · no storyboard yet`);
      root.replaceChildren(h("main", { class: "sb" }, h("div", { class: "none" },
        back, h("h1", {}, `Video ${video.n} has no storyboard yet`),
        h("p", {}, "A storyboard is the video planned scene by scene and playable here, with nothing rendered. Checking it first means a change takes seconds, not a render."),
        job ? h("p", { class: "running", role: "status" }, `${job.kind === "agent" ? "Your agent is planning" : "Planning"}… ${job.lines.at(-1) ?? ""} `, job.stoppable ? h("button", { class: "btn", type: "button", onclick: () => stopJob(ctx.key).then(refresh, ctx.showError) }, "Stop") : null)
          : agent.configured ? h("p", {}, h("button", { class: "btn primary", type: "button", onclick: () => handOff(ctx.key, "plan", { video: video.id }).then(refresh, ctx.showError) }, "Plan the storyboard with your agent"), agreedLine(agent, again))
            : [consent(agent, again),
              state.make_model ? h("p", {}, h("button", { class: "btn", type: "button", onclick: () => call("POST", `/api/shoot/storyboard/plan${query}`).then(refresh, ctx.showError) }, "Plan with launchclip make (uses your API key)")) : h("p", { class: "sb-note" }, KEY_HINT),
              pasteAsk(state.asks.plan, agent.detected.length ? { label: "Or paste this into your agent yourself" } : undefined)],
        state.job?.error ? h("p", { class: "bad", role: "alert" }, state.job.error.split("\n")[0]) : null)));
      return;
    }
    const list = scenes();
    if (!list.some((scene) => scene.id === selected)) { selected = list.find((scene) => scene.id === memory().selected)?.id ?? list[0]?.id ?? null; input.value = memory()[`text.${selected}`] ?? ""; }
    const waiting = (project.notes ?? []).filter((note) => note.status === "open" && note.mark === "change").length, fresh = state.changes.filter((change) => change.status === "new").length;
    if (draft && !project.latest) {
      ctx.setState(`Video ${video.n} · no draft yet`);
      root.replaceChildren(h("main", { class: "sb" }, h("div", { class: "none" }, back, h("h1", {}, `Video ${video.n} is not rendered yet`), h("p", {}, "It is planned. Check its storyboard, then approve it to render."),
        h("p", {}, h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("storyboard", { video: video.id }) }, "Check the storyboard")))));
      return;
    }
    ctx.setState(draft ? `Video ${video.n} · draft · ${clock(Number(project.format?.duration) || state.duration || 0)}` : `Video ${video.n} · storyboard · ${state.rendered ? "a draft exists; approving renders this plan" : "nothing rendered yet"}`);
    // The storyboard and the draft are approved apart: each has its own approval note.
    const approved = (project.notes ?? []).some((note) => note.mark === "approve" && note.status === "open" && note.note.startsWith(draft ? "Draft approved" : "Storyboard approved"));
    const format = project.format ?? { width: 9, height: 16 };
    const typing = document.activeElement === input, caret = typing ? [input.selectionStart, input.selectionEnd] : null;
    if (shell.main.parentNode !== root) root.replaceChildren(shell.main);
    const status = job ? `${job.kind === "agent" ? "Your agent is working" : job.kind === "plan" ? "Planning" : "Rendering"}… ${job.lines.at(-1) ?? ""}` : waiting ? `${waiting} ${waiting === 1 ? "note is" : "notes are"} with your agent` : fresh ? `${fresh} ${fresh === 1 ? "change" : "changes"} to look at`
      : draft ? (approved ? "Approved." : arrived ? "Rendered again just now: the changed scene is in the draft." : "Watch it, click a scene, say what should change.")
        : approved && !canRun ? "Approved. Ask your agent to render it: the sentence is below." : state.job?.kind === "agent" && state.job.error ? `Your agent stopped: ${state.job.error.split("\n")[0]}` : "Check the plan before anything renders.";
    const made = !draft && state.job && !state.job.running && state.job.kind === "make" && state.job.result?.made?.length;
    // replaceChildren writes a null as the word "null": the parts that are not there are left out.
    shell.top.replaceChildren(...[back,
      h("div", { class: "sb-which" }, h("b", {}, `Video ${video.n} · ${video.title}`), h("span", {}, status)),
      draft ? h("button", { class: "btn", type: "button", onclick: () => ctx.setView("storyboard", { video: video.id }) }, "Storyboard") : null,
      job?.stoppable ? h("button", { class: "btn", type: "button", onclick: () => stopJob(ctx.key).then(refresh, ctx.showError) }, "Stop") : null,
      made ? h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("draft", { video: video.id }) }, "Open the draft")
        : h("button", { class: "btn primary", type: "button", disabled: Boolean(job) || (approved && (draft || !canRun)), onclick: () => approve() },
          draft ? (approved ? "Approved" : "Approve video") : agent.configured ? "Approve: your agent renders it" : state.make_model ? "Approve and make the video (API key)" : approved ? "Approved" : "Approve the storyboard", approved && (draft || !canRun) ? null : h("kbd", {}, "⇧ Enter"))].filter(Boolean));
    if (draft) { shell.hint.replaceChildren(); paintDraft(list, format); } else {
      shell.hint.replaceChildren(
        h("p", { class: "lead" }, "Each frame is the plan, playing live. Click a scene to talk about it; a change here takes seconds."),
        // Who renders on Approve: said here, with the question before any agent is started and the sentence to paste when none is.
        ...[agreedLine(agent, again), consent(agent, again),
          agent.configured ? null : h("p", { class: "sb-note" }, state.make_model ? "Approving renders with launchclip make, on your API key." : `Approving leaves a note for your agent; nothing starts from this page. ${KEY_HINT}`),
          canRun ? null : pasteAsk(state.asks.approve, agent.detected.length ? { label: "Or paste this into your agent yourself" } : undefined)].filter(Boolean));
      const cards = list.map((scene, index) => card(scene, index, format)), order = list.map((scene) => scene.id).join("|");
      for (const sceneId of [...frames.keys()]) if (!list.some((scene) => scene.id === sceneId)) frames.delete(sceneId);
      if (order !== shell.order) { shell.strip.replaceChildren(...cards); shell.order = order; }
    }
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
    const now = JSON.stringify([state, project?.scenes, project?.notes, project?.latest, sending, problem]);
    if (now !== seen) { seen = now; paint(); }
    timer = setTimeout(refresh, POLL_MS);
  }

  const keys = (event) => {
    if (!state?.planned) return;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); send(); return; }
    if (event.target === input || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
    if (event.key === "Enter" && event.shiftKey) { event.preventDefault(); root.querySelector(".sb-top .btn.primary:not(:disabled)")?.click(); return; }
    if (draft && event.key === " " && event.target.tagName !== "BUTTON") { event.preventDefault(); if (player.paused) player.play().catch(() => {}); else player.pause(); return; }
    const list = scenes(), at = list.findIndex((scene) => scene.id === selected);
    if (event.key === "ArrowRight" && at < list.length - 1) select(list[at + 1].id);
    else if (event.key === "ArrowLeft" && at > 0) select(list[at - 1].id);
  };
  addEventListener("keydown", keys);
  root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "Reading the storyboard…")));
  refresh();
  return () => { gone = true; clearTimeout(timer); removeEventListener("keydown", keys); player.pause(); player.removeAttribute("src"); };
}
