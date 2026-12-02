// The storyboard of one video of a block, before anything renders: each
// scene a card that plays where it is, and opens in place to say what should
// change. What is said becomes a note on that scene (the notes the review page
// and `launchclip notes` already share); the agent's reply and the changed
// scene arrive here by themselves, and the whole planned video plays beside.
import { h, icon } from "/static/dom.js";
import { agreedLine, askAgent, handOff, jobStatus, more, stopJob } from "/static/shoot-agent.js";
import { phoneCode } from "/static/shoot-home.js";
import { canCapture, capturer } from "/static/shoot-takes.js";
import { LAYOUT_KEY, captureFilter, captureSteps, lastExchange, mainStep, needsCapture, newestChange, readLayout, screenLabel, screenStep, shortLabel, stepCards } from "/static/storyboard-steps.js";
import { steps as showSteps } from "/static/one-take-logic.js";

const POLL_MS = 2000;
// The agent question is asked once on Send: closed without a yes, notes are kept and wait to be asked for.
const ASKED_KEY = "launchclip.agent.asked";
const WIDE = "(min-width: 981px)";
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
  let layout = readLayout(globalThis.localStorage), wholeOpen = false;
  const frames = new Map();
  // Capture lives on the cards: a take arriving, or a recording starting, draws the page again.
  const cap = capturer(ctx, { changed: () => { seen = ""; refresh(); } });
  let studio = null, stale = false, unreachable = false;
  // Screen + camera: each step as last seen (a step that lands gets its tick drawn in), the card showing the phone's code, the progress bar.
  const stepsSeen = new Map(), progressFill = h("i");
  let phoneFor = null;
  const scriptOpen = new Set();
  const fail = (error) => { if (error?.name !== "NotAllowedError") { problem = error.message; seen = ""; refresh(); } };
  const memory = () => { try { return JSON.parse(localStorage.getItem(drafts)) ?? {}; } catch { return {}; } };
  const remember = (patch) => { try { localStorage.setItem(drafts, JSON.stringify({ ...memory(), ...patch })); } catch { /* a private window */ } };
  // What is typed about a scene: one box a card on the storyboard; the draft's one box beside the player.
  const noteBox = (sceneId) => {
    const box = h("textarea", { rows: 2, placeholder: "Say what to change", "aria-label": "What to change in this scene" });
    box.addEventListener("input", () => remember({ [`text.${box.dataset.scene}`]: box.value }));
    box.dataset.scene = sceneId ?? "";
    box.value = sceneId ? memory()[`text.${sceneId}`] ?? "" : "";
    return box;
  };
  const input = noteBox(null);
  // "To capture": only the cards still to film, record or add, remembered per video.
  let todoOnly = memory().todo === true;
  const filter = () => captureFilter(draft ? [] : state?.cards, todoOnly);
  const boxOf = (sceneId) => (draft ? input : frames.get(sceneId)?.input);

  // Whose the card is, said plainly: what the person still films, and what is made for them.
  const WHO = { "to film": "You film", "to collect": "You film", "made for you": "Made for you", "found for you": "Made for you", yours: "Yours: your agent puts it in" };
  const SOURCE = { film: "To camera", collect: "B-roll you capture", library: "B-roll from the library", graphic: "Drawn", voice: "Voice and pictures" };
  // The storyboard is the video's cards (src/shoot/cards.js), at every stage; the draft is the planned video's own scenes on its timeline.
  // A card that is a planned scene is known by that scene's id, so a note left on it here is the same note on the draft.
  const scenes = () => (draft ? (project?.scenes ?? []).slice().sort((a, b) => a.start - b.start || a.track - b.track)
    : (state?.cards ?? []).map((card) => ({ id: card.scene ?? card.id, start: card.start, end: card.end, label: card.steps ? shortLabel(card.says) : card.source === "film" ? card.says : card.shows, module: SOURCE[card.source], track: 0, card })));
  const allNotes = () => state?.notes ?? project?.notes ?? [];
  const notesOf = (scene) => allNotes().filter((note) => note.scene === scene.id && note.mark === "change");
  // Where a scene's unanswered note stands: the running agent is on it (it was there when the run began), it waits for the next run, or neither.
  const busyOf = (scene) => {
    const open = notesOf(scene).filter((note) => note.status === "open" && !note.reply);
    if (!open.length) return null;
    const job = state.job?.running && state.job.kind === "agent" ? state.job : null;
    if (!job) return "waiting";
    return open.some((note) => note.created <= job.started) ? "working" : "queued";
  };
  const busyLine = (scene) => {
    const busy = busyOf(scene);
    if (busy === "working") return h("p", { class: "sb-wait", role: "status" }, h("span", { class: "js-dots", "aria-hidden": "true" }, h("i"), h("i"), h("i")), " Working on it");
    if (busy === "queued") return h("p", { class: "sb-wait", role: "status" }, "Queued: next, after the change under way");
    return busy === "waiting" ? h("p", { class: "sb-wait" }, "With your agent…") : null;
  };
  const changesOf = (scene) => (state?.changes ?? []).filter((change) => change.scenes.includes(scene.id));

  function select(sceneId) {
    if (selected === sceneId) return;
    stopAll();
    selected = sceneId;
    remember({ selected });
    if (draft) {
      input.dataset.scene = selected;
      input.value = memory()[`text.${selected}`] ?? "";
      const scene = scenes().find((entry) => entry.id === sceneId);
      if (scene && player.readyState) player.currentTime = scene.start + 0.02;
    }
    paint();
    // The open card takes two columns and may move to the next row: it is brought into view.
    if (!draft) frames.get(sceneId)?.el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // A card plays where it is: its own frame, the live preview paused in the scene, plays the scene with sound and stops at its end.
  const tell = (held, type, extra) => held.iframe?.contentWindow?.postMessage({ type, ...extra }, "*");
  function playIn(held) {
    const take = held.frame.querySelector("video");
    held.playing = true;
    if (take) { take.muted = false; take.currentTime = held.take?.start ?? 0; take.play().catch(() => {}); return; }
    if (!held.iframe) return;
    if (!held.ready) { held.pending = true; return; }
    tell(held, "launchclip:seek", { time: held.scene.start + 0.01 }); tell(held, "launchclip:unmute"); tell(held, "launchclip:play");
  }
  function stopIn(held) {
    if (!held.playing && !held.pending) return;
    held.playing = false; held.pending = false;
    const take = held.frame.querySelector("video");
    if (take) { take.pause(); take.muted = true; return; }
    tell(held, "launchclip:pause"); tell(held, "launchclip:mute"); tell(held, "launchclip:seek", { time: held.at });
  }
  const stopAll = () => { for (const held of frames.values()) stopIn(held); };
  const heard = (event) => {
    const held = [...frames.values()].find((entry) => entry.iframe && entry.iframe.contentWindow === event.source);
    if (!held) return;
    if (event.data?.type === "launchclip:ready") { held.ready = true; if (held.pending) { held.pending = false; playIn(held); } }
    else if (event.data?.type === "launchclip:time" && held.playing && event.data.time >= held.scene.end - 0.04) stopIn(held);
  };
  addEventListener("message", heard);

  // Ask once for an agent: on Make always (nothing is made without one, unless a key is used and agreed to), on Send only the first time.
  async function agentAgreed(paste) {
    if (state.agent?.configured) return true;
    const yes = await askAgent(state.agent ?? { detected: [] }, { showError: ctx.showError, paste });
    if (yes) { seen = ""; await refresh(); }
    return yes;
  }

  async function send(sceneId = selected) {
    const scene = scenes().find((entry) => entry.id === sceneId), box = boxOf(sceneId), note = box?.value.trim();
    if (!scene || !note || sending) return;
    sending = true; problem = null; paint();
    try {
      const made = await call("POST", `/api/shoot/storyboard/note${query}`, { note, card: scene.id, start: scene.start, end: scene.end, mark: "change" });
      box.value = "";
      remember({ [`text.${scene.id}`]: "" });
      // A note on a planned or rendered scene goes to the agent the person agreed to, for that scene alone; with none, it waits to be asked for.
      let agreed = Boolean(state.agent?.configured);
      if (!agreed && state.planned) {
        let asked = false;
        try { asked = localStorage.getItem(ASKED_KEY) === "yes"; localStorage.setItem(ASKED_KEY, "yes"); } catch { /* a private window asks each time */ }
        if (!asked) agreed = await agentAgreed(state.asks?.note);
      }
      if (agreed && state.planned) await handOff(ctx.key, "note", { video: state.video.id, note: made.id }).catch((error) => { problem = `Your note is saved. ${error.message}`; });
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
    if (!(await agentAgreed(state.asks?.draft))) return;
    try { await handOff(ctx.key, "draft", { video: state.video.id }); } catch (error) { problem = error.message; }
    await refresh();
  }

  async function approve(what = draft ? "draft" : "storyboard") {
    problem = null;
    const storyboard = what === "storyboard";
    if (storyboard && state.single) {
      // A video of its own is rendered by the agent that made it: the approval note is the hand-over, and an agreed agent is started on it.
      if (!state.agent?.configured && state.agent?.detected?.length) await agentAgreed(state.asks?.approve);
      try {
        await call("POST", `/api/shoot/storyboard/note${query}`, { note: "Storyboard approved: render this video.", mark: "approve" });
        if (state.agent?.configured) await call("POST", `/api/shoot/storyboard/approve${query}&sha=${encodeURIComponent(state.sha ?? "")}`);
      } catch (error) { problem = error.message; }
      return refresh();
    }
    if (storyboard && !state.agent?.configured) {
      // No agent agreed: the question first. With none found and a key set, the make is billed to the person, so it is asked first.
      if (state.agent?.detected?.length || !state.make_model) { if (!(await agentAgreed(state.asks?.approve))) return; }
      else if (!window.confirm("No agent is set up, so this uses launchclip make on your API key, billed to you. Go ahead?")) return;
    }
    try {
      // The approval is a note too: an agent building the video sees it where it sees every other note.
      // The server starts the person's agent when they agreed to one, else launchclip make on a key. An approval of a planned storyboard carries its fingerprint, and is refused if the plan changed since.
      if (storyboard) await call("POST", `/api/shoot/storyboard/approve${query}${state.sha ? `&sha=${encodeURIComponent(state.sha)}` : ""}`);
      await call("POST", `/api/shoot/storyboard/note${query}`, { note: storyboard ? "Storyboard approved: render this video." : "Draft approved.", mark: "approve" });
    } catch (error) { problem = error.message; }
    await refresh();
  }

  // A card the person supplies: the teleprompter for a line to camera (the whole scene, from its first line), this screen for B-roll.
  function capture(card) {
    const target = { video: state.video.id, ...card.capture };
    if (card.capture.screen) {
      if (canCapture()) return screenCapture(card.capture.voice ? "voices" : "screens", [card]);
      // A phone cannot share its screen: the recording is made on a computer, or added here as a file.
      fail(new Error("Screen + camera is recorded on a computer: a phone cannot share its screen. Record it on the computer, or add the recording here."));
      return frames.get(card.scene ?? card.id)?.el.querySelector(".sb-cap input[type=file]")?.click();
    }
    if (!card.capture.broll) return cap.record(target);
    if (canCapture()) return cap.captureScreen(target).catch(fail);
    // A phone cannot record its screen: a file it is.
    frames.get(card.scene ?? card.id)?.el.querySelector(".sb-cap input[type=file]")?.click();
  }
  // Screen + camera: record screens (DO), add voices over them (SAY), or one take talked over live (run; the camera alone on a phone).
  function screenCapture(action, cards) {
    if (action === "camera") return capture(cards[0]);
    // The voice on a phone: the teleprompter, the screen recording playing under the lines.
    if (action === "voices" && !canCapture()) return location.assign(voiceLink(cards[0]));
    const scenes = cards.map((card) => ({ id: card.capture.scene, take: card.capture.voice ?? card.steps?.screen?.take, lines: linesOf(card), shows: card.shows || card.how, aim: card.aim }));
    if (action === "screens") return cap.recordScreens(state.video.id, scenes).catch(fail);
    if (action === "voices") return cap.recordVoices(scenes.filter((scene) => scene.take).map((scene) => ({ take: scene.take, scene: scene.id, lines: scene.lines }))).catch(fail);
    return cap.recordRun(state.video.id, scenes).catch(fail);
  }
  // The whole scene's lines (a scene is recorded once, whichever of its sentences was tapped).
  const linesOf = (card) => (ctx.sheet?.setups ?? []).flatMap((setup) => setup.items).find((item) => item.key === `${state.video.id}/${card.capture.scene}`)?.lines ?? card.says;
  // A video of its own needs nothing from the person: its cards offer Capture and Add file without asking for them.
  const needs = (card) => !draft && needsCapture(card);

  // A Screen + camera card's two steps, each marked off as it is done and each a tap away: ① the screen, ② the voice over it.
  // Open, it says what to show and how long to aim for.
  // The teleprompter's Add your voice for one scene, from there through the rest that have a screen recorded.
  const voiceLink = (card, origin = "") => `${origin ? `${origin}&` : `/shoot?b=${encodeURIComponent(ctx.key)}&`}view=teleprompter&voice=${encodeURIComponent(`${state.video.id}/${card.capture.scene}`)}`;

  // The open card's two parts: the Visual (the screen recording, under the picture) and the Voice + camera (beside it). Each says
  // where it stands and has its buttons; a step that lands while the page is open draws its tick in. The script is folded
  // away in the voice part: it matters while recording, and the teleprompter shows it in full.
  // Made once a paint: the visual and the voice are drawn in two places, and a step lands only once.
  let made = new Map();
  function parts(card) {
    if (!made.has(card)) made.set(card, makeParts(card));
    return made.get(card);
  }
  function makeParts(card) {
    const { screen, voice } = card.steps, computer = canCapture(), busyNow = Boolean(cap.state.recording), scene = card.capture.scene;
    const landed = (name, done) => { const key = `${state.video.id}/${scene}/${name}`, before = stepsSeen.get(key); stepsSeen.set(key, done); return done && before === false; };
    const tile = (name, n, mark, title, done, status, body, actions) => h("section", { class: `sb-tile${done ? " done" : ""}${landed(name, done) ? " landed" : ""}`, "aria-label": `Step ${n}: ${title}` },
      h("header", {}, h("span", { class: "sb-tile-icon" }, icon(mark)), h("b", {}, title), h("span", { class: "sb-tile-state" }, done ? h("span", { class: "sb-tick" }, icon("check")) : null, status)),
      ...body, h("div", { class: "sb-tile-actions" }, ...actions.filter(Boolean)));
    const button = (label, onclick, { primary = false, disabled = false } = {}) => h("button", { class: `btn${primary ? " primary" : " quiet"}`, type: "button", disabled: disabled || busyNow, onclick }, label);
    const seconds = screen?.seconds >= 1 ? `${Math.round(screen.seconds)} s` : "";
    // Again: the screen pass before is marked redo (kept, not deleted) and the card asks for the screen again; a voice again is a new file over the same screen.
    const screenAgain = () => cap.assign(screen.take, { mark: "redo" }).then(() => screenCapture("screens", [card])).catch(fail);
    const phoneReady = Boolean(state.phone && state.phone_films);
    const shows = showSteps(card.shows), words = String(card.says ?? "").split(/\s+/).filter(Boolean).length;
    const script = h("details", { class: "sb-script", open: scriptOpen.has(scene), ontoggle: (event) => { if (event.target.open) scriptOpen.add(scene); else scriptOpen.delete(scene); } },
      h("summary", {}, `Script · ${words} ${words === 1 ? "word" : "words"} · about ${card.aim ?? Math.max(1, Math.round(words / 2.5))} s`), h("p", {}, card.says));
    return {
      visual: tile("screen", 1, "monitor", "Visual", Boolean(screen), screen ? seconds || "Done" : "To do",
        [h("ol", { class: "sb-shows" }, (shows.length ? shows : ["Show what this scene is about"]).map((step) => h("li", {}, step))),
          card.aim ? h("small", {}, `Aim for about ${card.aim} s`) : null,
          computer ? null : h("small", {}, "Recorded on a computer: a phone cannot share its screen.")],
        [screen ? null : button("Record the screen", () => screenCapture("screens", [card]), { primary: true, disabled: !computer }),
          screen ? button("Record again", screenAgain, { disabled: !computer }) : null]),
      voice: tile("voice", 2, "mic", "Voice + camera", voice, voice ? "Done" : screen ? "To do" : "After the screen",
        [phoneFor === scene && phoneReady && computer ? h("div", { class: "sb-phone" }, phoneCode(voiceLink(card, state.phone)), h("small", {}, "Point your phone's camera at the code: it opens this scene's voice, the lines by the front camera.")) : null,
          !phoneReady && computer && screen && !voice ? h("small", {}, "On your phone too, once the studio is started with --tailscale.") : null,
          script],
        screen ? [
          button(voice ? "Record again" : computer ? "On this computer" : "Add your voice", () => screenCapture("voices", [card]), { primary: !voice }),
          computer && phoneReady ? button(phoneFor === scene ? "Hide the code" : "On your phone", () => { phoneFor = phoneFor === scene ? null : scene; seen = ""; paint(); }) : null] : [])
    };
  }

  function checklist(card) {
    const { screen, voice } = card.steps, phone = !canCapture(), busyNow = Boolean(cap.state.recording);
    // A step done is done again with Record again: the screen pass before it is marked redo (kept, not deleted), so the card asks
    // for the screen again; a voice recorded again is a new file over the same screen.
    const item = (done, text, onclick, disabled, again, againOff = false) => h("li", { class: done ? "done" : null }, h("button", { class: "link", type: "button", disabled: disabled || busyNow, onclick }, text),
      done && again ? h("button", { class: "link again", type: "button", disabled: busyNow || againOff, onclick: again }, "Record again") : null);
    const screenAgain = () => cap.assign(screen.take, { mark: "redo" }).then(() => screenCapture("screens", [card])).catch(fail);
    return h("div", { class: "sb-check" },
      h("ol", {},
        item(Boolean(screen), screen ? `① Screen ✓${screen.seconds >= 1 ? ` ${Math.round(screen.seconds)} s` : ""}` : "① Screen: to record", () => screenCapture("screens", [card]), phone || voice, screenAgain, phone),
        item(voice, voice ? "② Voice ✓" : screen ? "② Voice: to add" : "② Voice: after the screen", () => screenCapture("voices", [card]), !screen || voice, () => screenCapture("voices", [card]))));
  }

  // Under an open card that needs something from the person: what is under way, Retake, and Add file as the fallback.
  function captureRow(card, open) {
    if (draft || !card?.capture) return [];
    const target = { video: state.video.id, ...card.capture }, key = cap.key(target), busy = cap.state.busy[key], live = cap.state.recording?.key === key;
    const done = Boolean(card.take);
    if (busy) return [h("small", { role: "status" }, busy)];
    if (live) return [h("button", { class: "btn rec", type: "button", onclick: () => cap.stop() }, "Stop")];
    if (card.steps) return open ? [parts(card).visual, cap.addFile(target, done ? "Replace" : "Add file")] : [checklist(card)];
    const row = !open ? [] : card.capture.optional
      // Film it with the teleprompter, record this screen, or add a clip, screenshot or photo: each replaces the scene's picture.
      ? [h("button", { class: "btn quiet", type: "button", disabled: Boolean(cap.state.recording), onclick: () => cap.record(target) }, "Capture"),
        canCapture() ? h("button", { class: "btn quiet", type: "button", disabled: Boolean(cap.state.recording), onclick: () => cap.captureScreen(target).catch(fail) }, "Record screen") : null,
        cap.addFile(target, done ? "Replace" : "Add file", "video/*,image/png,image/jpeg,image/webp")]
      : [done ? h("button", { class: "btn quiet", type: "button", disabled: Boolean(cap.state.recording), onclick: () => capture(card) }, "Retake") : null, cap.addFile(target, done ? "Replace" : "Add file")];
    // A take that could not be placed, on the card it most likely is: use it here, or leave it out.
    const first = !card.part || card.part === 1;
    const loose = first ? (state.loose ?? []).filter((take) => (take.guess.scene && take.guess.scene === card.capture.scene) || (take.guess.broll && take.guess.broll === card.capture.broll)) : [];
    return [...row.filter(Boolean), ...loose.map((take) => h("div", { class: "sb-loose" },
      h("small", {}, `Not placed: ${take.heard ? `“${take.heard.split(/\s+/).slice(0, 8).join(" ")}…”` : take.file.split("/").pop()}`),
      h("a", { class: "btn quiet", href: `/shoot/take/${encodeURIComponent(take.id)}?b=${encodeURIComponent(ctx.key)}#t=${take.start}`, target: "_blank", rel: "noopener" }, "Play"),
      h("button", { class: "btn", type: "button", onclick: () => cap.assign(take.id, { target: card.capture.scene ? `${state.video.id}/${card.capture.scene}` : `${state.video.id}/broll/${card.capture.broll}` }).catch(fail) }, "Use this"),
      h("button", { class: "btn quiet", type: "button", onclick: () => cap.assign(take.id, { target: "none" }).catch(fail) }, "Leave out")))];
  }

  // What an open card says: its line, where it stands, one line if it changed, the last note and the reply.
  function about(scene) {
    const card = scene.card, change = newestChange(state.changes, scene.id), last = lastExchange(allNotes(), scene.id);
    const history = changesOf(scene), notes = notesOf(scene);
    // Screen + camera: the voice part, and only what changed or was said about the scene; its script is folded in the voice part.
    if (card.steps && !draft) return [parts(card).voice,
      change ? h("p", { class: "sb-changed" }, "Changed · ", h("button", { class: "link", type: "button", title: "Puts the plan back as it was before this change", onclick: () => settle("undo", change) }, "Undo")) : null,
      last ? h("p", { class: "sb-mine" }, last.note) : null,
      last?.reply ? h("p", { class: "sb-reply" }, last.reply) : busyLine(scene)];
    return [
      h("p", { class: "sb-line" }, `“${card.says}”`),
      h("small", { class: "sb-state" }, WHO[card.state] ?? `${card.state[0].toUpperCase()}${card.state.slice(1)}`),
      change ? h("p", { class: "sb-changed" }, "Changed · ", h("button", { class: "link", type: "button", title: "Puts the plan back as it was before this change", onclick: () => settle("undo", change) }, "Undo")) : null,
      last ? h("p", { class: "sb-mine" }, last.note) : null,
      last?.reply ? h("p", { class: "sb-reply" }, last.reply) : busyLine(scene),
      more(
        h("p", {}, `On screen: ${card.shows}`),
        card.how ? h("p", {}, `${card.source === "film" ? "How" : "Why"}: ${card.how}`) : null,
        card.setup ? h("p", {}, `Where: ${card.setup.where}`) : null,
        card.slate && !card.take ? h("p", {}, `Say first: “${card.slate}”`) : null,
        history.length ? h("ul", { class: "sb-history" }, history.map((entry) => h("li", {}, `${new Date(entry.at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })} · ${entry.status === "new" ? "changed" : entry.status === "undone" ? "undone" : "kept"}`,
          entry.status === "new" ? [" ", h("button", { class: "link", type: "button", onclick: () => settle("accept", entry) }, "Looks right"), " ", h("button", { class: "link", type: "button", onclick: () => settle("undo", entry) }, "Undo")] : null))) : null,
        notes.length > 1 ? h("div", { class: "sb-thread" }, notes.slice(0, -1).flatMap((note) => [h("p", { class: "sb-mine" }, note.note), note.reply ? h("p", { class: "sb-reply" }, note.reply) : null])) : null)
    ];
  }

  // One card a scene, kept between updates: an iframe that leaves the page and comes back loads again, so nothing here is rebuilt
  // unless it has to be. A scene's frame is the live preview paused in that scene, drawn again only when the scene changed.
  // Lazy: each frame is the whole video's player (megabytes at 20 minutes), and a long video has hundreds of scenes.
  // From five minutes (long form) a closed card is its words, not a player: one 20-minute player takes ~4 s to load and ~8 s to first seek.
  const LIVE_CARDS_BELOW_SECONDS = 300;
  function card(scene, index, format) {
    let held = frames.get(scene.id);
    if (!held) {
      held = { frame: h("span", { class: "sb-frame" }), badge: h("span", { class: "sb-busy", hidden: true }), title: h("b", {}), flag: h("small", { class: "sb-flag" }), info: h("div", { class: "sb-info" }), actions: h("div", { class: "sb-cap" }), input: noteBox(scene.id), key: null };
      held.btn = h("button", { class: "sb-scene", type: "button", onclick: () => tap(scene.id) }, held.frame, held.badge, held.title, held.flag);
      held.send = h("button", { class: "btn", type: "button", onclick: () => send(scene.id) }, "Send", h("kbd", {}, "⌘↵"));
      held.el = h("div", { class: "sb-card" }, held.btn, held.info, held.actions, h("div", { class: "sb-say" }, held.input, held.send));
      frames.set(scene.id, held);
    }
    const take = scene.card?.capture ? scene.card.take : null, need = needs(scene.card);
    // Do, then say: as soon as the screen is recorded the card shows it, not the stand-in.
    const pass = !take && scene.card?.steps?.screen ? scene.card.steps.screen : null;
    // A scene of a video of its own with the person's file shows that file until the agent puts it in.
    // A long plan's player takes seconds to load and seek, and the cards share one page: only the open card is live, the rest show their words.
    const light = (state.duration ?? 0) >= LIVE_CARDS_BELOW_SECONDS && scene.id !== selected;
    const live = state.planned && !light && scene.card?.planned !== false && !(scene.card?.capture?.optional && take);
    held.scene = scene; held.take = take;
    held.at = Math.round((scene.start + Math.max(Math.min(0.4, scene.end - scene.start), (scene.end - scene.start) * 0.6)) * 100) / 100;
    const version = changesOf(scene).map((change) => `${change.id}${change.status}`).join(",");
    // Planned, every card is that moment of the video itself (the cut, the level, the stand-in where a recording is still to come), so the card and the video agree.
    const key = pass ? `pass|${pass.take}` : live ? `${scene.start}|${scene.end}|${version}|${need ? `need${scene.card.capture.voice ?? ""}` : ""}` : need ? `need|${scene.card.capture.screen ? `screen-camera${scene.card.capture.voice ?? ""}` : scene.card.capture.broll ? "screen" : "film"}` : take ? `take|${take.id}` : `words|${scene.card.source}|${scene.card.state}|${scene.card.says}|${scene.card.shows}`;
    if (held.key !== key) {
      stopIn(held);
      held.iframe = null; held.ready = false;
      // Still to capture: a dashed space to tap. Captured: the person's own take. Planned: the live preview, paused in the scene.
      // Not planned yet: the plan in words, which is all there is to show, and nothing is rendered either way.
      const capturing = need ? (scene.card.capture.screen ? (canCapture() ? screenLabel(scene.card, true) : "Add a screen recording") : scene.card.capture.broll ? (canCapture() ? "Record your screen" : "Add a clip") : "Film this") : null;
      held.frame.replaceChildren(...(pass ? [h("video", { src: `/shoot/take/${encodeURIComponent(pass.take)}?b=${encodeURIComponent(ctx.key)}#t=${pass.start ?? 0}`, muted: true, playsInline: true, preload: "metadata" })]
        : live ? [(held.iframe = h("iframe", { loading: "lazy", src: `${state.preview}?bare&muted&t=${held.at}&v=${encodeURIComponent(version)}`, title: `Scene ${index + 1}`, tabIndex: -1, allow: "autoplay" })), capturing ? h("span", { class: "sb-standin" }, icon("camera"), `Stand-in · ${capturing}`) : null].filter(Boolean)
        : [need ? h("span", { class: "sb-need" }, icon("camera"), scene.card.capture.screen ? (canCapture() ? `Tap to ${screenLabel(scene.card, true).toLowerCase()}` : screenLabel(scene.card, false)) : scene.card.capture.broll ? (canCapture() ? "Tap to record your screen" : "Tap to add a clip") : "Tap to film")
        : take?.still ? h("img", { src: `/shoot/take/${encodeURIComponent(take.id)}?b=${encodeURIComponent(ctx.key)}`, alt: "Your picture for this scene" })
        : take ? h("video", { src: `/shoot/take/${encodeURIComponent(take.id)}?b=${encodeURIComponent(ctx.key)}#t=${take.start ?? 0}`, muted: true, playsInline: true, preload: "metadata" })
            : h("span", { class: `sb-words ${scene.card.source}` }, h("span", { class: "sb-says" }, scene.card.source === "film" || scene.card.source === "voice" || light ? `“${scene.card.says}”` : scene.card.shows), light && scene.card.source !== "film" && scene.card.source !== "voice" ? h("small", {}, scene.card.shows) : null)]));
      held.key = key;
    }
    const open = scene.id === selected, shown = open || layout === "list";
    const waiting = notesOf(scene).filter((note) => note.status === "open").length, changed = Boolean(newestChange(state.changes, scene.id));
    held.frame.style.aspectRatio = `${format.width} / ${format.height}`;
    held.el.className = `sb-card${open ? " open" : ""}${shown ? " shown" : ""}${scene.card?.steps && !draft ? " two-part" : ""}`;
    held.btn.className = `sb-scene${changed ? " changed" : ""}${need ? " to-capture" : ""}${scene.card?.steps?.voice ? " done" : ""}`;
    held.btn.setAttribute("aria-pressed", String(open));
    held.info.replaceChildren(...(shown ? about(scene) : []).filter(Boolean));
    held.actions.replaceChildren(...captureRow(scene.card, shown));
    held.send.disabled = sending;
    // A scene with no words on screen (a cut, a punch-in) is named by what is said in it.
    const name = scene.label || saidIn(state.words, scene.start, scene.end).split(" ").slice(0, 6).join(" ");
    held.title.textContent = `${index + 1}${name ? ` · ${name}` : ""}`;
    // On a closed card, one word on what it waits for.
    // Over the picture while the agent works on this scene, or while a note waits its turn.
    const busy = busyOf(scene);
    held.badge.hidden = busy !== "working" && busy !== "queued";
    held.badge.replaceChildren(...(busy === "working" ? [h("span", { class: "js-dots", "aria-hidden": "true" }, h("i"), h("i"), h("i")), "Working"] : busy === "queued" ? ["Queued"] : []));
    held.flag.textContent = busy === "working" ? "Working on it" : busy === "queued" ? "Queued" : changed ? "Changed" : waiting ? "With your agent" : scene.card.steps?.voice ? "Done ✓" : need ? "" : WHO[scene.card.state] ?? "";
    held.flag.className = `sb-flag${changed || waiting ? "" : scene.card.steps?.voice ? " done" : " quiet"}`;
    return held.el;
  }
  // A tap: a card to capture opens the capture; another card opens in place and plays; the open card plays again.
  function tap(sceneId) {
    const held = frames.get(sceneId);
    if (needs(held?.scene.card)) { select(sceneId); return capture(held.scene.card); }
    select(sceneId);
    if (held.playing) stopIn(held); else playIn(held);
  }

  // The draft keeps its panel beside the player: the scene's line, the conversation and the box.
  function talk(scene, n) {
    const said = saidIn(state.words, scene.start, scene.end);
    const thread = notesOf(scene).flatMap((note) => [
      h("p", { class: "sb-mine" }, note.note),
      note.reply ? h("p", { class: "sb-reply" }, note.reply) : busyLine(scene)
    ]);
    const change = newestChange(state.changes, scene.id);
    return h("aside", { class: "sb-talk" },
      h("h2", { class: "label" }, `Scene ${n}${scene.label ? ` · ${scene.label}` : ""}`),
      said ? h("p", { class: "sb-said" }, `“${said}”`) : null,
      change ? h("p", { class: "sb-changed" }, "Rendered again · ", h("button", { class: "link", type: "button", title: "Puts the plan back and asks your agent to render the scene again", onclick: () => settle("undo", change) }, "Undo")) : null,
      h("div", { class: "sb-thread" }, thread),
      h("div", { class: "sb-say" }, input, h("button", { class: "btn", type: "button", disabled: sending, onclick: () => send() }, sending ? "Sending…" : "Send", h("kbd", {}, "⌘↵"))));
  }

  const shell = { top: h("header", { class: "sb-top" }), status: h("p", { class: "sb-status", role: "status" }), done: h("p", { class: "sb-done", role: "status", hidden: true }, "Everything is captured."), strip: h("div", { class: "sb-strip" }), side: h("div", { class: "sb-side" }), main: null, order: "" };
  // The whole planned video beside the cards (on a phone, above them behind a bar): the live player, reloaded when the plan changes.
  shell.whole = h("aside", { class: "sb-whole" });
  shell.wholeBar = h("button", { class: "sb-whole-bar", type: "button", "aria-expanded": "false", onclick: () => { wholeOpen = !wholeOpen; paint(); } });
  shell.wholeScreen = h("div", { class: "sb-whole-screen" });
  shell.whole.append(shell.wholeBar, shell.wholeScreen);
  const wide = matchMedia(WIDE), resized = () => paint();
  wide.addEventListener("change", resized);
  // The draft's stage: the rendered video, what the selected scene holds, and the timeline under both.
  const player = h("video", { controls: true, playsInline: true, preload: "auto" });
  shell.head = h("i", { class: "dr-head" });
  shell.contents = h("div", { class: "dr-contents" });
  shell.lanes = h("div", { class: "dr-lanes" });
  shell.screen = h("div", { class: "dr-screen" }, player);
  shell.stage = h("div", { class: "dr-stage" }, h("div", { class: "dr-watch" }, shell.screen, shell.contents), shell.lanes);
  shell.main = h("main", { class: `sb${draft ? " dr" : ""}` }, shell.top, shell.status, h("div", { class: "sb-body" }, h("section", { class: "sb-scenes" }, draft ? shell.stage : [shell.done, shell.strip]), draft ? shell.side : shell.whole));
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
    const aboutIt = (what) => () => { if (!input.value.trim() || /^About [^:]*: $/.test(input.value)) input.value = `About ${what}: `; remember({ [`text.${selected}`]: input.value }); input.focus(); input.setSelectionRange(input.value.length, input.value.length); };
    const item = (name, detail, what) => h("button", { class: "dr-item", type: "button", onclick: aboutIt(what) }, h("b", {}, name), h("small", {}, detail));
    shell.contents.replaceChildren(...(chosen ? [
      h("h2", { class: "label" }, `Scene ${list.indexOf(chosen) + 1} · what's on screen`),
      state.layers?.base ? item("Your take", `${clock(chosen.start)} to ${clock(chosen.end)}`, "the take") : null,
      item(chosen.label || chosen.module, chosen.label ? chosen.module : "graphic", `the ${chosen.module}`),
      ...list.filter((scene) => scene.id !== chosen.id && scene.start < chosen.end && scene.end > chosen.start).map((scene) => item(scene.label || scene.module, `${scene.module} · ${clock(scene.start)} to ${clock(scene.end)}`, `the ${scene.module}`)),
      ...(state.layers?.captions ?? []).map((captions) => item("Captions", [captions.style, captions.position].filter(Boolean).join(" · "), "the captions"))
    ].filter(Boolean) : []));
    const place = (start, end) => ({ left: `${(start / length) * 100}%`, width: `${Math.max(0.6, ((end - start) / length) * 100)}%` });
    const block = (scene) => h("button", { class: `dr-block${scene.id === selected ? " on" : ""}${newestChange(state.changes, scene.id) ? " changed" : ""}`, type: "button", style: place(scene.start, scene.end), title: `${scene.label || scene.module} · ${clock(scene.start)} to ${clock(scene.end)}`, onclick: (event) => { event.stopPropagation(); select(scene.id); } }, `${list.indexOf(scene) + 1} ${scene.label || scene.module}`);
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
        h("div", { class: "dr-lane dr-over" }, h("small", {}, ""), h("div", { class: "dr-track" }, shell.head))));
    moveHead();
  }

  function paintWhole() {
    shell.whole.hidden = !state.preview;
    if (!state.preview) return;
    const shown = wide.matches || wholeOpen;
    shell.wholeBar.replaceChildren(icon("play"), `Whole video · ${clock(state.duration ?? 0)}`, h("span", { class: "sb-caret" }, wholeOpen ? "▴" : "▾"));
    shell.wholeBar.setAttribute("aria-expanded", String(wholeOpen));
    const src = `${state.preview}?v=${encodeURIComponent(state.sha ?? "")}`;
    // Hidden on a phone, the player is let go of, so it neither loads nor plays.
    if (!shown) shell.wholeScreen.replaceChildren();
    else if (shell.wholeScreen.firstChild?.dataset.src !== src) {
      const [aw, ah] = String(ctx.sheet?.aspect ?? "9:16").split(":").map(Number), format = project?.format ?? { width: aw || 9, height: ah || 16 };
      shell.wholeScreen.replaceChildren(h("iframe", { src, "data-src": src, title: "The whole video, as planned", allow: "autoplay", style: { aspectRatio: `${format.width} / ${format.height}` } }));
    }
  }

  const approvedStoryboard = () => allNotes().some((note) => note.mark === "approve" && note.status === "open" && !note.scene && note.note.startsWith("Storyboard approved"));
  // How long the video took, as the review page says it: "storyboard in 57s · approved after 2m 3s · video in 4m 1s".
  const timesLine = (timings) => {
    const said = (s) => (s >= 60 ? `${Math.floor(Math.round(s) / 60)}m ${Math.round(s) % 60}s` : `${Math.round(s)}s`);
    const { storyboard, approve, video } = timings?.seconds ?? {};
    const text = [storyboard != null && `storyboard in ${said(storyboard)}`, approve != null && `approved after ${said(approve)}`, video != null && `video in ${said(video)}`].filter(Boolean).join(" · ");
    return text ? h("small", { class: "sb-times" }, text) : null;
  };

  // The More under the header: everything the page can do besides its one next step.
  function extras(agent, film) {
    const again = { changed: () => { seen = ""; refresh(); }, showError: ctx.showError };
    const live = (state.cards ?? []).filter((card) => card.source === "film" && (card.part ?? 1) === 1 && !card.take && card.capture?.screen);
    const left = (state.cards ?? []).some((card) => card.source === "film" && !card.take), extra = (state.cards ?? []).filter((card) => card.source === "collect" && !card.take).length;
    return more(
      agreedLine(agent, again),
      !state.planned && state.video.kind === "filmed" && left ? h("p", {}, h("button", { class: "btn", type: "button", disabled: Boolean(state.job?.running), onclick: planFirst }, "Plan it first"), " on a stand-in, before you film") : null,
      extra ? h("p", {}, `${extra} B-roll ${extra === 1 ? "shot" : "shots"} still to collect (optional)`) : null,
      // The second way for Screen + camera: everything in one take, talking over the screen live from prompts.
      live.length && canCapture() ? h("p", {}, h("button", { class: "btn quiet", type: "button", disabled: Boolean(cap.state.recording), onclick: () => screenCapture("run", live) }, "Record live (talk over it)"), " one take, the screen and you together, from prompts") : null,
      film.total ? h("p", {}, h("button", { class: "btn quiet", type: "button", onclick: () => ctx.setView("sheet") }, "Shot list"), " ", h("button", { class: "btn quiet", type: "button", onclick: () => ctx.setView("cards") }, "Cue cards"),
        " ", h("label", { class: "btn quiet" }, "Add camera files", h("input", { type: "file", multiple: true, hidden: true, accept: "video/*,audio/*", onchange: (event) => { problem = "Adding and sorting…"; seen = ""; paint(); cap.sendFootage([...event.target.files]).then(() => { problem = null; }, fail); } }))) : null,
      ...(!ctx.tailnet && film.total && state.phone_films && state.phone ? [h("p", {}, "Record on your phone: open this with Tailscale on."), phoneCode(state.phone)] : []),
      // The sidebar's own dialog: it knows whether this is the block's last video.
      h("p", {}, h("button", { class: "btn quiet bad", type: "button", disabled: Boolean(state.job?.running), onclick: () => import("/static/side.js").then((side) => side.askDelete(`v:${ctx.key}/${state.video.id}`)) }, "Delete video")));
  }

  function paint() {
    made = new Map();
    if (gone || !state) return;
    const video = state.video, job = state.job?.running ? state.job : null;
    // A draft is a render of a planned video; a video that is not planned has a storyboard and no draft.
    if (draft && !state.planned) return ctx.setView("storyboard", { video: video.id, replace: true });
    const list = scenes();
    if (!list.some((scene) => scene.id === selected)) {
      selected = list.find((scene) => scene.id === memory().selected)?.id ?? (draft ? list[0]?.id : null) ?? null;
      if (draft) { input.dataset.scene = selected ?? ""; input.value = memory()[`text.${selected}`] ?? ""; }
    }
    document.title = `${video.title} · LaunchClip Studio`;
    if (draft && !state.latest) {
      root.replaceChildren(h("main", { class: "sb" }, h("div", { class: "none" }, h("h1", {}, `${video.title} is not rendered yet`), h("p", {}, "Check its storyboard, then make it."),
        h("p", {}, h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("storyboard", { video: video.id }) }, "Storyboard")))));
      return;
    }
    const film = state.to_film ?? { total: 0, done: 0 };
    const [aw, ah] = String(ctx.sheet?.aspect ?? "9:16").split(":").map(Number);
    const format = project?.format ?? { width: aw || 9, height: ah || 16 };
    const typing = root.contains(document.activeElement) && document.activeElement.tagName === "TEXTAREA" ? document.activeElement : null, caret = typing ? [typing.selectionStart, typing.selectionEnd] : null;
    if (shell.main.parentNode !== root) root.replaceChildren(shell.main);
    const agent = state.agent ?? { configured: null, detected: [] };
    // Only what is under way or went wrong is said; the rest is on the cards.
    const status = problem ?? (job ? "running"
      : state.single && !state.latest && approvedStoryboard() ? `Approved. Tell your agent “render it” (it sees this approval), or run launchclip finish ${ctx.key}`
      : state.job?.kind === "agent" && state.job.error ? `Your agent stopped: ${state.job.error.split("\n")[0]}` : draft && arrived ? "Rendered again just now: the changed scene is in the draft." : "");
    // A recording that could not be saved is kept here until it is: the reason, and Try again.
    const unsaved = cap.state.unsaved.map((entry) => h("span", { class: "sb-unsaved" }, `Couldn't save the ${entry.label}: ${entry.error}`, h("button", { class: "link", type: "button", onclick: () => entry.retry() }, "Try again")));
    const notice = unreachable ? "The studio can't be reached: is it still running? This page tries again by itself."
      : stale ? [`The studio was updated or restarted since this page opened${unsaved.length ? ": save the recordings below first" : ""}.`, h("button", { class: "link", type: "button", disabled: unsaved.length > 0, onclick: () => location.reload() }, "Reload")] : null;
    const lines = [notice ? h("span", {}, ...[notice].flat()) : null, ...unsaved, job && !problem ? jobStatus(job, { onStop: () => stopJob(ctx.key).then(refresh, ctx.showError) }) : status ? h("span", {}, status) : null].filter(Boolean);
    shell.status.replaceChildren(...lines);
    shell.status.className = `sb-status${problem || unsaved.length || unreachable ? " bad" : ""}`;
    shell.status.hidden = !lines.length;
    // One main button, and it follows the stage: capture what is yours, then make the video, then approve the draft.
    const step = draft ? (() => { const done = allNotes().some((note) => note.mark === "approve" && note.status === "open" && !note.scene && note.note.startsWith("Draft approved")); return { step: "approve", label: done ? "Approved" : "Approve", disabled: done }; })() : mainStep(state);
    // Screen + camera, do then say: the screens first, then the voice over them; one take of the camera on a phone.
    const screenWork = step.step === "capture" ? screenStep(state.cards, { computer: canCapture() }) : null;
    if (screenWork) step.label = screenWork.label;
    const go = screenWork ? () => screenCapture(screenWork.action, screenWork.cards)
      : step.step === "capture" ? () => capture((state.cards ?? []).find((card) => card.source === "film" && (card.part ?? 1) === 1 && !card.take))
      : step.step === "approve" ? () => approve("draft") : () => approve("storyboard");
    const stage = (label, on, onclick, enabled = true) => h("button", { class: "sb-stage", type: "button", "aria-current": on ? "step" : null, disabled: !enabled, onclick }, label);
    const view = (name, label) => h("button", { class: "sb-view", type: "button", title: label, "aria-label": label, "aria-pressed": String(layout === name), onclick: () => { layout = name; try { localStorage.setItem(LAYOUT_KEY, name); } catch { /* not remembered */ } paint(); } }, icon(name));
    const todo = filter();
    // Screen + camera: the steps in order, each with how far it has got; a step is a tap away while it has scenes left.
    const capSteps = draft ? [] : captureSteps(state.cards);
    const doneSteps = capSteps.reduce((sum, entry) => sum + entry.done, 0), allSteps = capSteps.reduce((sum, entry) => sum + entry.total, 0);
    if (allSteps) requestAnimationFrame(() => { progressFill.style.width = `${Math.round((doneSteps / allSteps) * 100)}%`; });
    const progress = allSteps ? h("div", { class: "sb-progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(allSteps), "aria-valuenow": String(doneSteps) }, h("span", { class: "bar" }, progressFill), h("small", {}, `${doneSteps} of ${allSteps} steps done`)) : null;
    const stepsBar = capSteps.length ? h("ol", { class: "sb-steps", "aria-label": "Steps" }, capSteps.map((entry) => {
      const list = stepCards(state.cards, entry.id), finished = entry.done === entry.total;
      const usable = list.length > 0 && !cap.state.recording && (entry.id !== "screens" || canCapture());
      return h("li", { class: finished ? "done" : null }, h("button", { class: "sb-step", type: "button", disabled: !usable, onclick: () => screenCapture(entry.id, list) }, h("b", {}, entry.n), ` ${entry.label}`, h("small", {}, `${entry.done} of ${entry.total}${finished ? " ✓" : ""}`)));
    })) : null;
    // Shown while there is something to capture, and while it is on, so it can always be turned off.
    const todoButton = !draft && (todo.left || todoOnly) ? h("div", { class: "sb-views" }, h("button", { class: "sb-view sb-todo", type: "button", "aria-pressed": String(todoOnly), onclick: () => { todoOnly = !todoOnly; remember({ todo: todoOnly }); paint(); } }, `To capture (${todo.left})`)) : null;
    shell.top.replaceChildren(...[
      h("h1", { class: "sb-title" }, video.title),
      h("nav", { class: "sb-stages", "aria-label": "Stage" }, stage("Storyboard", !draft, () => ctx.setView("storyboard", { video: video.id })), h("span", { "aria-hidden": "true" }, "·"),
        stage("Review", draft, () => (state.single ? location.assign(`/review?p=${encodeURIComponent(ctx.key)}`) : ctx.setView("draft", { video: video.id })), Boolean(state.latest))),
      timesLine(state.timings),
      draft ? null : h("div", { class: "sb-views" }, view("grid", "Grid"), view("list", "List")),
      todoButton,
      draft ? null : extras(agent, film),
      h("button", { class: "btn primary", type: "button", disabled: step.disabled || Boolean(cap.state.recording), onclick: go }, step.label, step.disabled ? null : h("kbd", {}, "⇧↵")),
      progress, stepsBar].filter(Boolean));
    if (draft) {
      paintDraft(list, format);
      const chosen = list.find((scene) => scene.id === selected);
      shell.side.replaceChildren(...(chosen ? [talk(chosen, list.indexOf(chosen) + 1)] : []));
    } else {
      shell.strip.className = `sb-strip ${layout}${format.width > format.height ? " wide" : ""}`;
      const cards = list.map((scene, index) => card(scene, index, format)), order = list.map((scene) => scene.id).join("|");
      for (const sceneId of [...frames.keys()]) if (!list.some((scene) => scene.id === sceneId)) frames.delete(sceneId);
      if (order !== shell.order) { shell.strip.replaceChildren(...cards); shell.order = order; }
      list.forEach((scene, index) => { cards[index].hidden = !todo.shows(scene.card); });
      shell.done.hidden = !(todoOnly && !todo.left);
      paintWhole();
    }
    if (typing && root.contains(typing)) { typing.focus(); typing.setSelectionRange(...caret); }
  }

  async function refresh() {
    clearTimeout(timer);
    if (gone) return;
    try {
      state = await call("GET", `/api/shoot/storyboard${query}`);
      project = draft && (state.planned || state.latest) ? await call("GET", `/api/project?p=${encodeURIComponent(state.video.key)}`) : null;
      // Restarted, or its pages changed since this one loaded: this page is out of date, and says so.
      unreachable = false; studio ??= state.studio; stale = Boolean(state.studio && state.studio !== studio);
    } catch (error) {
      if (!state) { ctx.showError(error); return; }
      // fetch's own TypeError ("Failed to fetch"): the studio is not there, which is not this page's problem to word.
      if (error instanceof TypeError) unreachable = true; else problem = error.message;
    }
    if (gone) return;
    // The page is drawn again only when something it shows changed: a note being typed is never disturbed for nothing.
    const now = JSON.stringify([state, project?.scenes, project?.notes, project?.latest, sending, problem, unreachable, stale]);
    if (now !== seen) { seen = now; paint(); }
    timer = setTimeout(refresh, POLL_MS);
  }

  const keys = (event) => {
    if (!state?.cards || event.target.closest?.("dialog")) return;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); send(event.target.tagName === "TEXTAREA" && event.target.dataset.scene ? event.target.dataset.scene : selected); return; }
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
    if (event.key === "Enter" && event.shiftKey) { event.preventDefault(); root.querySelector(".sb-top .btn.primary:not(:disabled)")?.click(); return; }
    if (draft && event.key === " " && event.target.tagName !== "BUTTON") { event.preventDefault(); if (player.paused) player.play().catch(() => {}); else player.pause(); return; }
    const list = scenes().filter((scene) => draft || filter().shows(scene.card)), at = list.findIndex((scene) => scene.id === selected);
    if (event.key === "c" || event.key === "C") { event.preventDefault(); return void boxOf(selected)?.focus(); }
    if (event.key === "Escape" && !draft && selected) { stopAll(); selected = null; remember({ selected: null }); paint(); return; }
    if (event.key === "ArrowRight" && at < list.length - 1) select(list[at + 1].id);
    else if (event.key === "ArrowLeft" && at > 0) select(list[at - 1].id);
  };
  addEventListener("keydown", keys);
  root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "Reading the storyboard…")));
  refresh();
  return () => { gone = true; clearTimeout(timer); removeEventListener("keydown", keys); removeEventListener("message", heard); wide.removeEventListener("change", resized); player.pause(); player.removeAttribute("src"); };
}
