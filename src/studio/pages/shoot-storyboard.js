// The storyboard of one video of a block, before anything renders: each
// scene as a frame of the live preview, and a panel to talk about one scene.
// What is said becomes a note on that scene (the notes the review page and
// `launchclip notes` already share); the agent's reply and the changed frame
// arrive here by themselves, with "Looks right" and "Undo" on each change.
import { h } from "/static/dom.js";
import { KEY_HINT, agreedLine, consent, handOff, more, pasteAsk, stopJob } from "/static/shoot-agent.js";
import { phoneCode } from "/static/shoot-home.js";
import { canCapture, capturer } from "/static/shoot-takes.js";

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
  // Capture lives on the cards: a take arriving, or a recording starting, draws the page again.
  const cap = capturer(ctx, { changed: () => { seen = ""; refresh(); } });
  const fail = (error) => { if (error?.name !== "NotAllowedError") { problem = error.message; seen = ""; refresh(); } };
  const input = h("textarea", { rows: 3, placeholder: "Say what should change in this scene", "aria-label": "What should change in this scene" });
  const memory = () => { try { return JSON.parse(localStorage.getItem(drafts)) ?? {}; } catch { return {}; } };
  const remember = (patch) => { try { localStorage.setItem(drafts, JSON.stringify({ ...memory(), ...patch })); } catch { /* a private window */ } };
  input.addEventListener("input", () => remember({ [`text.${selected}`]: input.value }));

  // How each card is captured, said on the card.
  // Whose the card is, said plainly: what the person still films, and what is made for them.
  const WHO = { "to film": "You film", "to collect": "You film", "made for you": "Made for you", "found for you": "Made for you" };
  const SOURCE = { film: "To camera", collect: "B-roll you capture", library: "B-roll from the library", graphic: "Drawn", voice: "Voice and pictures" };
  // The storyboard is the video's cards (src/shoot/cards.js), at every stage; the draft is the planned video's own scenes on its timeline.
  // A card that is a planned scene is known by that scene's id, so a note left on it here is the same note on the draft.
  const scenes = () => (draft ? (project?.scenes ?? []).slice().sort((a, b) => a.start - b.start || a.track - b.track)
    : (state?.cards ?? []).map((card) => ({ id: card.scene ?? card.id, start: card.start, end: card.end, label: card.source === "film" ? card.says : card.shows, module: SOURCE[card.source], track: 0, card })));
  const allNotes = () => state?.notes ?? project?.notes ?? [];
  const notesOf = (scene) => allNotes().filter((note) => note.scene === scene.id && note.mark === "change");
  const keptNote = (scene) => allNotes().find((note) => note.scene === scene.id && note.mark === "approve" && note.status === "open");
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
      const made = await call("POST", `/api/shoot/storyboard/note${query}`, { note, card: scene.id, start: scene.start, end: scene.end, mark: "change" });
      input.value = "";
      remember({ [`text.${selected}`]: "" });
      // A note on a planned or rendered scene goes to the agent the person agreed to, for that scene alone; with none, it waits to be asked for.
      if (state.agent?.configured && state.planned) await handOff(ctx.key, "note", { video: state.video.id, note: made.id }).catch((error) => { problem = `Your note is saved. ${error.message}`; });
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

  // Plan the video before it is filmed: the person's agent drafts it on a stand-in, free, and nothing renders.
  async function planFirst() {
    problem = null;
    try { await handOff(ctx.key, "draft", { video: state.video.id }); } catch (error) { problem = error.message; }
    await refresh();
  }
  // The whole planned video, played: the live player, not a render.
  let playing = false;
  const togglePlay = () => { playing = !playing; shell.play.replaceChildren(...(playing ? [h("iframe", { src: `${state.preview}?v=${encodeURIComponent(state.sha ?? "")}`, title: "The planned video", allow: "autoplay", style: { aspectRatio: String(ctx.sheet?.aspect ?? "9:16").replace(":", " / ") } })] : [])); paint(); };

  const canRun = () => Boolean(state.agent?.configured) || state.make_model;
  async function approve() {
    problem = null;
    // With no agent agreed, the server makes the video on the person's API key: that is billed, so it is asked first.
    if (!draft && !state.agent?.configured && state.make_model && !window.confirm("No agent is set up, so this uses launchclip make on your API key, billed to you. Go ahead?")) return;
    try {
      // The approval is a note too: an agent building the video sees it where it sees every other note.
      // The server starts the person's agent when they agreed to one, else launchclip make on a key. An approval of a planned storyboard carries its fingerprint, and is refused if the plan changed since.
      if (!draft && canRun()) await call("POST", `/api/shoot/storyboard/approve${query}${state.sha ? `&sha=${encodeURIComponent(state.sha)}` : ""}`);
      await call("POST", `/api/shoot/storyboard/note${query}`, { note: draft ? "Draft approved." : "Storyboard approved: render this video.", mark: "approve" });
    } catch (error) { problem = error.message; }
    await refresh();
  }

  async function keep(scene) {
    problem = null;
    const held = keptNote(scene);
    try {
      if (held) await call("DELETE", `/api/notes/${held.id}?p=${encodeURIComponent(state.video.key)}`);
      else await call("POST", `/api/shoot/storyboard/note${query}`, { note: "Keep this one as it is.", card: scene.id, start: scene.start, end: scene.end, mark: "approve" });
    } catch (error) { problem = error.message; }
    await refresh();
  }

  // Under a card that needs something from the person: Capture, which goes straight to the recorder, and Add file.
  // A scene split into sentences is filmed once: its sentence cards all open the teleprompter at the scene and share its take.
  function captureRow(card) {
    if (draft || !card?.capture) return [];
    const target = { video: state.video.id, ...card.capture }, key = cap.key(target), busy = cap.state.busy[key], live = cap.state.recording?.key === key;
    const screen = Boolean(card.capture.broll), done = Boolean(card.take);
    const go = () => (screen ? cap.captureScreen(target).catch(fail) : cap.record(target));
    const row = busy ? [h("small", { role: "status" }, busy)]
      : live ? [h("button", { class: "btn primary rec", type: "button", onclick: () => cap.stop() }, "Stop")]
        : [done ? h("small", { class: "sb-got" }, "Captured") : null,
          !screen || canCapture() ? h("button", { class: `btn${done ? " quiet" : ""}`, type: "button", disabled: Boolean(cap.state.recording), onclick: go }, done ? "Retake" : "Capture") : null,
          cap.addFile(target, done ? "Replace" : "Add file")];
    // A take that could not be placed, on the card it most likely is: use it here, or leave it out.
    const first = !card.part || card.part === 1;
    const loose = first ? (state.loose ?? []).filter((take) => (take.guess.scene && take.guess.scene === card.capture.scene) || (take.guess.broll && take.guess.broll === card.capture.broll)) : [];
    return [...row.filter(Boolean), ...loose.map((take) => h("div", { class: "sb-loose" },
      h("small", {}, `Not placed: ${take.heard ? `“${take.heard.split(/\s+/).slice(0, 8).join(" ")}…”` : take.file.split("/").pop()}`),
      h("a", { class: "btn quiet", href: `/shoot/take/${encodeURIComponent(take.id)}?b=${encodeURIComponent(ctx.key)}#t=${take.start}`, target: "_blank", rel: "noopener" }, "Play"),
      h("button", { class: "btn", type: "button", onclick: () => cap.assign(take.id, { target: card.capture.scene ? `${state.video.id}/${card.capture.scene}` : `${state.video.id}/broll/${card.capture.broll}` }).catch(fail) }, "Use this"),
      h("button", { class: "btn quiet", type: "button", onclick: () => cap.assign(take.id, { target: "none" }).catch(fail) }, "Leave out")))];
  }

  // One card a scene, kept between updates: an iframe that leaves the page and comes back loads again, so nothing here is rebuilt
  // unless it has to be. A scene's frame is the live preview paused in that scene, drawn again only when the scene changed.
  function card(scene, index, format) {
    let held = frames.get(scene.id);
    if (!held) {
      held = { frame: h("span", { class: "sb-frame" }), title: h("b", {}), when: h("small", {}), flag: h("small", { class: "sb-flag" }), actions: h("div", { class: "sb-cap" }), key: null };
      held.btn = h("button", { class: "sb-scene", type: "button", onclick: () => select(scene.id) }, held.frame, held.title, held.when, held.flag);
      held.el = h("div", { class: "sb-card" }, held.btn, held.actions);
      frames.set(scene.id, held);
    }
    const live = state.planned && scene.card?.planned !== false, take = scene.card?.capture ? scene.card.take : null;
    const version = changesOf(scene).map((change) => `${change.id}${change.status}`).join(","), key = take ? `take|${take.id}` : live ? `${scene.start}|${scene.end}|${version}` : `words|${scene.card.source}|${scene.card.state}|${scene.card.says}|${scene.card.shows}`;
    if (held.key !== key) {
      const at = Math.round((scene.start + Math.max(Math.min(0.4, scene.end - scene.start), (scene.end - scene.start) * 0.6)) * 100) / 100;
      // Planned: the live preview, paused in the scene. Not planned yet: the plan in words, which is all there is to show, and nothing is rendered either way.
      // Captured: the person's own take where the stand-in or the words were.
      held.frame.replaceChildren(take ? h("video", { src: `/shoot/take/${encodeURIComponent(take.id)}?b=${encodeURIComponent(ctx.key)}#t=${take.start ?? 0}`, muted: true, playsInline: true, preload: "metadata" }) : live ? h("iframe", { src: `${state.preview}?bare&muted&t=${at}&v=${encodeURIComponent(version)}`, title: `Scene ${index + 1} at ${clock(at)}`, tabIndex: -1 })
        : h("span", { class: `sb-words ${scene.card.source}` }, h("small", {}, SOURCE[scene.card.source]), h("span", { class: "sb-says" }, scene.card.source === "film" || scene.card.source === "voice" ? `“${scene.card.says}”` : scene.card.shows), scene.card.source === "film" || scene.card.source === "voice" ? null : h("span", { class: "sb-under" }, `under “${scene.card.says}”`)));
      held.key = key;
    }
    const open = notesOf(scene).filter((note) => note.status === "open").length, changed = changesOf(scene).some((change) => change.status === "new");
    held.frame.style.aspectRatio = `${format.width} / ${format.height}`;
    held.actions.replaceChildren(...captureRow(scene.card));
    held.btn.className = `sb-scene${scene.id === selected ? " on" : ""}${changed ? " changed" : ""}${scene.card ? ` ${scene.card.source}` : ""}${scene.card && keptNote(scene) ? " kept" : ""}`;
    held.btn.setAttribute("aria-pressed", String(scene.id === selected));
    // A scene with no words on screen (a cut, a punch-in) is named by what is said in it.
    const name = scene.label || saidIn(state.words, scene.start, scene.end).split(" ").slice(0, 6).join(" ");
    held.title.textContent = `${index + 1}${name ? ` · ${name}` : ""}`;
    held.when.textContent = `${clock(scene.start)} to ${clock(scene.end)} · ${scene.module}`;
    // What the card is waiting on comes first: a change to look at, a note with the agent, then whether it is filmed, collected or made for you.
    const stateLine = scene.card ? WHO[scene.card.state] ?? `${scene.card.state[0].toUpperCase()}${scene.card.state.slice(1)}` : "";
    held.flag.textContent = changed ? "Changed: have a look" : open ? `${open} ${open === 1 ? "note" : "notes"} from you` : scene.card && keptNote(scene) ? `Kept · ${stateLine}` : stateLine;
    held.flag.className = `sb-flag${!changed && !open && scene.card && !/^to /.test(scene.card.state) && scene.card.state !== "not in the plan yet" ? " quiet" : ""}`;
    return held.el;
  }

  function talk(scene, n) {
    const said = saidIn(state.words, scene.start, scene.end);
    const thread = notesOf(scene).flatMap((note) => [
      h("p", { class: "sb-mine" }, note.note),
      note.reply ? h("p", { class: "sb-reply" }, note.reply) : h("p", { class: "sb-wait", role: "status" }, "Waiting for your agent…")
    ]);
    const changes = changesOf(scene).map((change) => change.status === "new"
      ? h("div", { class: "sb-change" }, h("span", {}, draft ? "Rendered again. Have a look." : "Changed. Have a look."),
        h("button", { class: "btn", type: "button", onclick: () => settle("accept", change) }, "Looks right"),
        h("button", { class: "btn", type: "button", title: draft ? "Puts the plan back and asks your agent to render the scene again" : "Puts the plan back as it was before this change", onclick: () => settle("undo", change) }, "Undo"))
      : h("p", { class: "sb-settled" }, change.status === "undone" ? "A change to this scene was undone." : "A change to this scene was kept."));
    const card = scene.card, kept = card ? keptNote(scene) : null;
    return h("aside", { class: "sb-talk" },
      h("h2", { class: "label" }, card ? `${n} · ${SOURCE[card.source]} · ${card.state}` : `Scene ${n}${scene.label ? ` · ${scene.label}` : ""}`),
      card ? h("p", { class: "sb-said" }, `“${card.says}”`) : said ? h("p", { class: "sb-said" }, `“${said}”`) : null,
      card ? h("dl", { class: "sb-facts" },
        h("dt", {}, "On screen"), h("dd", {}, card.shows),
        card.how ? [h("dt", {}, card.source === "film" ? "How" : "Why"), h("dd", {}, card.how)] : null,
        card.setup ? [h("dt", {}, "Where"), h("dd", {}, card.setup.where)] : null,
        card.slate && !card.take ? [h("dt", {}, "Say first"), h("dd", {}, `“${card.slate}”`)] : null) : null,
      card?.take ? h("video", { class: "sb-take", controls: true, preload: "metadata", playsInline: true, src: `/shoot/take/${encodeURIComponent(card.take.id)}?b=${encodeURIComponent(ctx.key)}` }) : null,
      card ? h("div", { class: "sb-verdict" },
        h("button", { class: `btn${kept ? " on" : ""}`, type: "button", "aria-pressed": String(Boolean(kept)), onclick: () => keep(scene) }, kept ? "Kept" : "Keep", h("kbd", {}, "K")),
        h("button", { class: "btn", type: "button", onclick: () => input.focus() }, "Change", h("kbd", {}, "C"))) : null,
      h("div", { class: "sb-thread" }, thread, changes),
      h("div", { class: "sb-say" },
        problem ? h("p", { class: "bad", role: "alert" }, problem) : null,
        input,
        h("button", { class: "btn primary", type: "button", disabled: sending, onclick: () => send() }, sending ? "Sending…" : "Send to your agent", h("kbd", {}, "⌘ Enter"))));
  }

  const shell = { top: h("header", { class: "sb-top" }), strip: h("div", { class: "sb-strip" }), hint: h("div", {}), play: h("div", { class: "sb-play" }), side: h("div", { class: "sb-side" }), main: null, order: "" };
  // The draft's stage: the rendered video, what the selected scene holds, and the timeline under both.
  const player = h("video", { controls: true, playsInline: true, preload: "auto" });
  shell.head = h("i", { class: "dr-head" });
  shell.contents = h("div", { class: "dr-contents" });
  shell.lanes = h("div", { class: "dr-lanes" });
  shell.screen = h("div", { class: "dr-screen" }, player);
  shell.stage = h("div", { class: "dr-stage" }, h("div", { class: "dr-watch" }, shell.screen, shell.contents), shell.lanes);
  shell.main = h("main", { class: `sb${draft ? " dr" : ""}` }, shell.top, h("div", { class: "sb-body" }, h("section", { class: "sb-scenes" }, shell.hint, draft ? shell.stage : [shell.play, shell.strip]), shell.side));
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
      h("p", { class: "dr-hint" }, "Tap a scene to change it.")
    ].filter(Boolean) : []));
    const place = (start, end) => ({ left: `${(start / length) * 100}%`, width: `${Math.max(0.6, ((end - start) / length) * 100)}%` });
    const block = (scene) => h("button", { class: `dr-block${scene.id === selected ? " on" : ""}${changesOf(scene).some((change) => change.status === "new") ? " changed" : ""}`, type: "button", style: place(scene.start, scene.end), title: `${scene.label || scene.module} · ${clock(scene.start)} to ${clock(scene.end)}`, onclick: (event) => { event.stopPropagation(); select(scene.id); } }, `${list.indexOf(scene) + 1} ${scene.label || scene.module}`);
    const lane = (name, blocks) => h("div", { class: "dr-lane" }, h("small", {}, name), h("div", { class: "dr-track" }, blocks));
    const step = length > 40 ? 10 : length > 12 ? 5 : 1, ticks = [];
    for (let t = 0; t <= length; t += step) ticks.push(h("span", { style: { left: `${(t / length) * 100}%` } }, clock(t)));
    // A click, or a finger or the mouse dragged along the rows, moves through the video. The time is read off the track itself, whatever the label beside it takes.
    const seek = (event) => { const box = (event.currentTarget.querySelector(".dr-track") ?? event.currentTarget).getBoundingClientRect(); if (player.readyState) player.currentTime = Math.max(0, Math.min(length, ((event.clientX - box.left) / box.width) * length)); };
    const drag = (event) => { if (event.buttons || event.pointerType === "touch") seek(event); };
    shell.lanes.replaceChildren(
      h("div", { class: "dr-lane" }, h("small", {}, ""), h("div", { class: "dr-ruler" }, ticks)),
      h("div", { class: "dr-rows", onclick: seek, onpointermove: drag },
        lane("Scenes", list.filter((scene) => !scene.track).map(block)),
        list.some((scene) => scene.track) ? lane("Graphics", list.filter((scene) => scene.track).map(block)) : null,
        state.words?.length ? lane("Voice", phrases(state.words).map((phrase) => h("span", { class: "dr-voice", style: place(phrase.start, phrase.end), title: phrase.text }, phrase.text))) : null,
        h("div", { class: "dr-lane dr-over" }, h("small", {}, ""), h("div", { class: "dr-track" }, shell.head))),
      h("p", { class: "dr-hint" }, "Tap a block to open it."));
    moveHead();
  }

  function paint() {
    if (gone || !state) return;
    // The draft goes back to Review; the storyboard, the first step, switches between the block's videos.
    const video = state.video, videos = ctx.sheet?.videos ?? [], back = draft ? h("a", { class: "sb-back", href: "?view=review", onclick: (event) => { event.preventDefault(); ctx.setView("review"); } }, "← Review")
      : videos.length > 1 ? h("select", { class: "picker sb-pick", "aria-label": "Which video", onchange: (event) => ctx.setView("storyboard", { video: event.target.value }) }, videos.map((entry) => h("option", { value: entry.id, selected: entry.id === video.id }, `Video ${entry.n} · ${entry.title}`))) : null;
    const job = state.job?.running ? state.job : null;
    // A draft is a render of a planned video; a video that is not planned has a storyboard and no draft.
    if (draft && !state.planned) return ctx.setView("storyboard", { video: video.id, replace: true });
    const list = scenes();
    if (!list.some((scene) => scene.id === selected)) { selected = list.find((scene) => scene.id === memory().selected)?.id ?? list[0]?.id ?? null; input.value = memory()[`text.${selected}`] ?? ""; }
    const waiting = allNotes().filter((note) => note.status === "open" && note.mark === "change").length, fresh = (state.changes ?? []).filter((change) => change.status === "new").length;
    if (draft && !state.latest) {
      ctx.setState(`Video ${video.n} · no draft yet`);
      root.replaceChildren(h("main", { class: "sb" }, h("div", { class: "none" }, back, h("h1", {}, `Video ${video.n} is not rendered yet`), h("p", {}, "It is planned. Check its storyboard, then approve it to render."),
        h("p", {}, h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("storyboard", { video: video.id }) }, "Check the storyboard")))));
      return;
    }
    const film = state.to_film ?? { total: 0, done: 0 };
    // What has to be filmed before the video can be made is what the person says to camera. B-roll still to collect is worth having, and never holds the video back.
    const spoken = (state.cards ?? []).filter((card) => card.source === "film" && (card.part ?? 1) === 1), left = spoken.filter((card) => !card.take).length, extra = (state.cards ?? []).filter((card) => card.source === "collect" && !card.take).length;
    ctx.setState(draft ? `Video ${video.n} · draft · ${clock(Number(project?.format?.duration) || state.duration || 0)}`
      : film.total ? `${film.done} of ${film.total} captured` : `Video ${video.n} · ${state.latest ? "a draft exists" : state.planned ? "planned, nothing rendered yet" : "not planned yet"}`);
    // The storyboard and the draft are approved apart: each has its own approval note.
    const approved = allNotes().some((note) => note.mark === "approve" && note.status === "open" && !note.scene && note.note.startsWith(draft ? "Draft approved" : "Storyboard approved"));
    const [aw, ah] = String(ctx.sheet?.aspect ?? "9:16").split(":").map(Number);
    const format = project?.format ?? { width: aw || 9, height: ah || 16 };
    const typing = document.activeElement === input, caret = typing ? [input.selectionStart, input.selectionEnd] : null;
    if (shell.main.parentNode !== root) root.replaceChildren(shell.main);
    const agent = state.agent ?? { configured: null, detected: [] }, again = { changed: () => refresh(), showError: ctx.showError };
    const status = job ? `${job.kind === "agent" ? "Your agent is working" : job.kind === "plan" ? "Planning" : "Rendering"}… ${job.lines.at(-1) ?? ""}` : state.job?.kind === "agent" && state.job.error ? `Your agent stopped: ${state.job.error.split("\n")[0]}` : waiting ? `${waiting} ${waiting === 1 ? "note is" : "notes are"} with your agent` : fresh ? `${fresh} ${fresh === 1 ? "change" : "changes"} to look at`
      : draft ? (approved ? "Approved." : arrived ? "Rendered again just now: the changed scene is in the draft." : "Watch it, click a scene, say what should change.")
        : left ? "The ones marked to film are yours." : approved ? "Approved." : state.planned ? "Check it, then make it." : "Keep or change each card, then make it.";
    const made = !draft && state.job && !state.job.running && state.job.kind === "make" && state.job.result?.made?.length;
    const button = (label, onclick, { key = "⇧ Enter", disabled = false } = {}) => h("button", { class: "btn primary", type: "button", disabled, onclick }, label, disabled ? null : h("kbd", {}, key));
    // One main button, and it follows the stage: film what is yours, then make the video, then watch the draft.
    const main = draft ? button(approved ? "Approved" : "Approve video", () => approve(), { disabled: approved })
      : left ? button(`Capture (${film.total - film.done} to go)`, () => cap.record({ video: video.id, scene: spoken.find((card) => !card.take).capture.scene }))
        : made || (state.latest && !fresh && !waiting && approved) ? button("Open the draft", () => ctx.setView("draft", { video: video.id }))
          : button(approved ? "Approved" : "Make my video", () => approve(), { disabled: Boolean(job) || approved });
    // replaceChildren writes a null as the word "null": the parts that are not there are left out.
    shell.top.replaceChildren(...[back,
      h("div", { class: "sb-which" }, h("b", {}, `Video ${video.n} · ${video.title}`), h("span", {}, status)),
      draft ? h("button", { class: "btn", type: "button", onclick: () => ctx.setView("storyboard", { video: video.id }) }, "Storyboard") : null,
      !draft && state.latest ? h("button", { class: "btn", type: "button", onclick: () => ctx.setView("draft", { video: video.id }) }, "Draft") : null,
      job?.stoppable ? h("button", { class: "btn", type: "button", onclick: () => stopJob(ctx.key).then(refresh, ctx.showError) }, "Stop") : null,
      main].filter(Boolean));
    if (draft) { shell.hint.replaceChildren(); paintDraft(list, format); } else {
      const counts = Object.entries(list.reduce((sum, scene) => ({ ...sum, [scene.card.source]: (sum[scene.card.source] ?? 0) + 1 }), {})).map(([source, count]) => (source === "film" ? `${count} ${count === 1 ? "line" : "lines"} to camera` : `${count} ${SOURCE[source].toLowerCase()}`)).join(" · ");
      shell.hint.replaceChildren(...[
        h("p", { class: "lead" }, state.draft ? "Planned before filming: a stand-in plays you, times are estimated." : state.planned ? "Tap a frame to change it. Nothing renders yet." : "The whole video, card by card."),
        state.planned ? h("p", {}, h("button", { class: "btn", type: "button", "aria-pressed": String(playing), onclick: togglePlay }, playing ? "Hide the player" : "Play it")) : null,
        // Before filming, the video can be planned and played on a stand-in.
        ...(!state.planned && video.kind === "filmed" && left ? (agent.configured
          ? [h("p", {}, h("button", { class: "btn", type: "button", disabled: Boolean(job), onclick: planFirst }, "Plan it first"), " ", agreedLine(agent, again))]
          : [consent(agent, again), pasteAsk(state.asks.draft, { label: "To plan it first, paste into your agent" })]) : []),
        h("p", { class: "sb-count" }, counts, film.total ? [" · ", h("a", { href: "?view=sheet", onclick: (event) => { event.preventDefault(); ctx.setView("sheet"); } }, `Shot list: ${film.done} of ${film.total} filmed`)] : null),
        film.total ? more(
          h("p", {}, "Filmed on another camera? Add the files; they are sorted by what is said."),
          h("label", { class: "btn" }, "Add camera files", h("input", { type: "file", multiple: true, hidden: true, accept: "video/*,audio/*", onchange: (event) => { problem = "Adding and sorting…"; seen = ""; paint(); cap.sendFootage([...event.target.files]).then(() => { problem = null; }, fail); } })),
          h("p", {}, h("button", { class: "btn quiet", type: "button", onclick: () => ctx.setView("cards") }, "Cue cards"), " ", h("button", { class: "btn quiet", type: "button", onclick: () => ctx.setView("sheet") }, "Shot list")),
          ...(!ctx.tailnet && state.phone_films && state.phone ? [h("p", {}, "Record on your phone: open this with Tailscale on."), phoneCode(state.phone)] : [])) : null,
        !left && extra ? h("p", { class: "sb-count" }, `${extra} B-roll ${extra === 1 ? "shot" : "shots"} still to collect (optional)`) : null,
        // Who makes the video on the button: said here, with the question before any agent is started and the sentence to paste when there is none.
        ...(left ? [] : [agreedLine(agent, again), consent(agent, again),
          agent.configured || state.make_model ? null : more(h("p", {}, KEY_HINT)),
          canRun() ? null : pasteAsk(state.asks.approve)])].filter(Boolean));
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
      project = draft && (state.planned || state.latest) ? await call("GET", `/api/project?p=${encodeURIComponent(state.video.key)}`) : null;
    } catch (error) { if (!state) { ctx.showError(error); return; } problem = error.message; }
    if (gone) return;
    // The page is drawn again only when something it shows changed: a note being typed is never disturbed for nothing.
    const now = JSON.stringify([state, project?.scenes, project?.notes, project?.latest, sending, problem]);
    if (now !== seen) { seen = now; paint(); }
    timer = setTimeout(refresh, POLL_MS);
  }

  const keys = (event) => {
    if (!state?.cards) return;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); send(); return; }
    if (event.target === input || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
    if (event.key === "Enter" && event.shiftKey) { event.preventDefault(); root.querySelector(".sb-top .btn.primary:not(:disabled)")?.click(); return; }
    if (draft && event.key === " " && event.target.tagName !== "BUTTON") { event.preventDefault(); if (player.paused) player.play().catch(() => {}); else player.pause(); return; }
    const list = scenes(), at = list.findIndex((scene) => scene.id === selected);
    if (!draft && list[at] && (event.key === "k" || event.key === "K")) return void keep(list[at]);
    if (!draft && (event.key === "c" || event.key === "C")) { event.preventDefault(); return void input.focus(); }
    if (event.key === "ArrowRight" && at < list.length - 1) select(list[at + 1].id);
    else if (event.key === "ArrowLeft" && at > 0) select(list[at - 1].id);
  };
  addEventListener("keydown", keys);
  root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "Reading the storyboard…")));
  refresh();
  return () => { gone = true; clearTimeout(timer); removeEventListener("keydown", keys); player.pause(); player.removeAttribute("src"); };
}
