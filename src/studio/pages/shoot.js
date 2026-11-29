// The shoot sheet of a block, two ways: Cards (one scene a screen, for the
// person filming) and Sheet (the whole block on one page, which also prints).
// It only reads; ticking a scene off is remembered in this browser.
import { h, icon } from "/static/dom.js";

const root = document.getElementById("root"), picker = document.getElementById("block"), views = document.getElementById("views");
const query = new URLSearchParams(location.search);
let data = null, sheet = null, steps = [], at = 0, view = ["sheet", "takes", "record"].includes(query.get("view")) ? query.get("view") : "cards";

const span = (seconds) => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`);
const store = {
  key: () => `launchclip.shoot.${data.block.key}`,
  read() { try { return JSON.parse(localStorage.getItem(this.key())) ?? {}; } catch { return {}; } },
  write(value) { try { localStorage.setItem(this.key(), JSON.stringify(value)); } catch { /* a private window: ticks last until the page closes */ } }
};
let memory = { done: {}, at: 0 };

function go(next) {
  if (view !== "cards") return;
  at = Math.max(0, Math.min(steps.length - 1, next));
  memory.at = at;
  store.write(memory);
  paint();
}

function setView(next) {
  view = next;
  const url = new URL(location.href);
  if (view === "cards") url.searchParams.delete("view"); else url.searchParams.set("view", view);
  history.replaceState(null, "", url);
  paint();
}

const paragraphs = (lines) => lines.split(/\n+/).map((line) => h("p", {}, line));
const brollLine = (request) => h("p", { class: "extra" }, h("b", {}, request.source === "film" ? "B-roll to film: " : request.source === "library" ? "B-roll from the library: " : "Drawn: "), `${request.what}, under “${request.under}”`);

function sceneCard(step) {
  const { item, setup, setupIndex } = step, done = memory.done[item.key];
  return h("div", { class: "card" },
    h("div", { class: "over" }, h("b", {}, `Video ${item.video} · ${item.title}`), h("span", {}, `Scene ${item.scene} · setup ${setupIndex + 1}, ${setup.where}`), done ? h("span", { class: "done" }, "Filmed") : null),
    h("div", { class: "slate" }, h("small", {}, "Say first"), h("strong", {}, `“${item.slate}”`)),
    h("div", { class: `lines${item.lines.length > 220 ? " long" : ""}` }, paragraphs(item.lines)),
    h("div", { class: "direct" },
      h("div", {}, h("small", {}, "How"), item.cue),
      h("div", {}, h("small", {}, "Frame"), `${item.shot}, ${item.framing}`),
      h("div", {}, h("small", {}, "About"), span(item.seconds))),
    item.broll.map(brollLine));
}

function setupCard({ setup, setupIndex }) {
  return h("div", { class: "card setup-card" },
    h("div", { class: "over" }, h("b", {}, `Setup ${setupIndex + 1} of ${sheet.setups.length}`)),
    h("h2", {}, setup.where),
    h("dl", {},
      h("div", {}, h("dt", {}, "Light"), h("dd", {}, setup.lighting)),
      h("div", {}, h("dt", {}, "Camera"), h("dd", {}, setup.camera)),
      h("div", {}, h("dt", {}, "Sound"), h("dd", {}, setup.audio)),
      setup.notes ? h("div", {}, h("dt", {}, "Note"), h("dd", {}, setup.notes)) : null),
    sheet.hold ? h("p", { class: "hold" }, sheet.hold) : null,
    h("p", { class: "count" }, `${setup.items.length} ${setup.items.length === 1 ? "scene" : "scenes"} here, ${span(setup.seconds)} of speaking.`));
}

function endCard() {
  const toFilm = sheet.broll.filter((request) => request.source === "film");
  const left = steps.filter((step) => step.type === "scene" && !memory.done[step.item.key]).length;
  return h("div", { class: "card end-card" },
    h("h2", {}, toFilm.length ? "B-roll to film" : "That is every scene"),
    toFilm.length ? h("ul", {}, toFilm.map((request) => h("li", {}, h("strong", {}, `“${request.slate}” `), request.what, h("small", {}, `${request.why} · under “${request.under}”`)))) : null,
    h("p", {}, left ? `${left} ${left === 1 ? "scene is" : "scenes are"} not ticked off yet.` : "Every scene is ticked off."),
    h("p", {}, "Then put the files from your camera in one folder and run ", h("code", {}, "launchclip shoot ingest <block> <folder>"), "."));
}

function paintCards() {
  const step = steps[at];
  const bar = h("div", { class: "progress", role: "presentation" }, steps.map((entry, index) => h("i", { class: [entry.type === "setup" ? "setup" : "", entry.type === "scene" && memory.done[entry.item.key] ? "done" : "", index === at ? "on" : ""].join(" ") })));
  const card = step.type === "scene" ? sceneCard(step) : step.type === "setup" ? setupCard(step) : endCard();
  const isDone = step.type === "scene" && memory.done[step.item.key];
  const middle = step.type === "scene"
    ? h("button", { class: `btn ${isDone ? "did" : "primary"}`, type: "button", onclick: () => { if (isDone) { delete memory.done[step.item.key]; go(at); } else { memory.done[step.item.key] = true; go(at + 1); } } }, isDone ? [icon("check"), "Filmed · undo"] : "Filmed, next")
    : h("button", { class: "btn primary", type: "button", disabled: at === steps.length - 1, onclick: () => go(at + 1) }, step.type === "setup" ? "Ready" : "Done");
  root.replaceChildren(h("main", { class: "cards" }, bar, card,
    h("div", { class: "steps" },
      h("button", { class: "btn", type: "button", disabled: at === 0, onclick: () => go(at - 1) }, "Back"), middle,
      h("button", { class: "btn", type: "button", disabled: at === steps.length - 1, onclick: () => go(at + 1) }, "Skip"))));
}

function paintSheet() {
  const filmed = sheet.videos.filter((video) => video.kind === "filmed"), faceless = sheet.videos.length - filmed.length;
  root.replaceChildren(h("main", { class: "sheet" },
    h("h1", {}, sheet.title),
    h("p", { class: "sum" }, `${filmed.length} to film · ${sheet.estimate.scenes} scenes in ${sheet.setups.length} ${sheet.setups.length === 1 ? "setup" : "setups"} · about ${sheet.estimate.minutes} minutes${faceless ? ` · ${faceless} faceless, nothing to film` : ""}`),
    sheet.hold ? h("p", { class: "how hold" }, sheet.hold) : null,
    h("p", { class: "how" }, "Before each take, say its slate out loud, then leave a second of quiet."),
    h("ol", { class: "videos" }, sheet.videos.map((video) => h("li", {}, `Video ${video.n}: ${video.title} `, h("small", {}, video.kind === "filmed" ? `${video.scenes} scenes, ${span(video.seconds)}` : "faceless")))),
    sheet.setups.map((setup, index) => h("section", {},
      h("h2", {}, `Setup ${index + 1}: ${setup.where}`),
      h("ul", { class: "kit" }, h("li", {}, h("b", {}, "Light "), setup.lighting), h("li", {}, h("b", {}, "Camera "), setup.camera), h("li", {}, h("b", {}, "Sound "), setup.audio), setup.notes ? h("li", {}, h("b", {}, "Note "), setup.notes) : null),
      setup.items.map((item) => h("article", {}, h("span", { class: "box" }),
        h("div", {},
          h("h3", {}, h("strong", {}, `“${item.slate}”`), ` · ${item.title}`),
          h("blockquote", {}, paragraphs(item.lines)),
          h("p", {}, `${item.shot}, ${item.framing} · ${item.cue} · ${span(item.seconds)}`),
          item.broll.map(brollLine)))))),
    sheet.broll.some((request) => request.source === "film") ? h("section", {}, h("h2", {}, "B-roll to film"),
      sheet.broll.filter((request) => request.source === "film").map((request) => h("article", {}, h("span", { class: "box" }), h("div", {}, h("h3", {}, h("strong", {}, `“${request.slate}”`), ` · ${request.title}`), h("blockquote", {}, request.what), h("p", {}, `${request.why} · under “${request.under}”`))))) : null));
}

// Takes: what the footage was sorted into, with the ones a person must settle first.
const stamp = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const b = () => `b=${encodeURIComponent(data.block.key)}`;
let playing = null, leaveRecorder = null;

async function assign(take, change) {
  const response = await fetch(`/api/shoot/assign?${b()}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ take, ...change }) });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `the server answered ${response.status}`);
  await paintTakes();
}

function takeRow(take, videos) {
  const current = take.status !== "assigned" ? "" : take.broll ? `${take.video}/broll/${take.broll}` : `${take.video}/${take.scenes.join("+")}`;
  const options = [h("option", { value: "", disabled: true, selected: !current && take.by !== "hand" }, "Where does it go?"),
    // Grouped by video, the take's own video first: "Scene 1" alone does not say whose.
    ...[...videos].sort((a, b) => (b.id === take.video) - (a.id === take.video) || a.n - b.n).map((video) => h("optgroup", { label: `Video ${video.n} · ${video.title}` },
      video.scenes.map((scene, index) => h("option", { value: `${video.id}/${scene.id}`, selected: current === `${video.id}/${scene.id}` }, `Scene ${index + 1}: ${scene.lines.slice(0, 60)}`)),
      current && current.includes("+") && current.startsWith(`${video.id}/`) ? h("option", { value: current, selected: true }, `Scenes ${take.scenes.join(", ")} in one take`) : null,
      video.broll.map((request) => h("option", { value: `${video.id}/broll/${request.id}`, selected: current === `${video.id}/broll/${request.id}` }, `B-roll: ${request.what.slice(0, 60)}`)))),
    h("option", { value: "none", selected: take.status === "unmatched" && take.by === "hand" }, "Leave it out")];
  const isVideo = /\.(mp4|mov|m4v|webm|mkv)$/i.test(take.file);
  const play = h("button", { class: "btn", type: "button", onclick: () => {
    if (playing) { playing.pause(); playing.remove(); playing = null; }
    playing = h(isVideo ? "video" : "audio", { src: `/shoot/take/${take.id}?${b()}#t=${take.start},${take.end}`, controls: true, autoplay: true, playsInline: true });
    row.append(playing);
  } }, icon("play"), " Play");
  const row = h("article", { class: `take ${take.status}` },
    h("header", {}, h("b", {}, take.id), h("span", {}, `${take.file} · ${stamp(take.start)}–${stamp(take.end)}`), take.status === "assigned" ? h("span", { class: "by" }, take.by === "hand" ? "set by hand" : take.by === "studio" ? "recorded here" : `by ${take.by}`) : null),
    h("p", { class: "heard" }, take.heard ? `“${take.heard}”` : "(no speech)"),
    take.why ? h("p", { class: "why" }, take.why) : null,
    take.trimmed ? h("p", { class: "tries" }, `Cut off, not this scene's words: ${[take.trimmed.before ? `before, “${take.trimmed.before}”` : null, take.trimmed.after ? `after, “${take.trimmed.after}”` : null].filter(Boolean).join("; ")}`) : null,
    take.attempts ? h("p", { class: "tries" }, `Attempt ${take.attempts.kept} of ${take.attempts.count} in this recording is used. Dropped: ${take.attempts.dropped.map((attempt) => `${stamp(attempt.start)}–${stamp(attempt.end)} “${attempt.heard}”`).join("; ")}`) : null,
    h("div", { class: "actions" }, play,
      h("select", { class: "picker", "aria-label": `Where take ${take.id} goes`, onchange: (event) => assign(take.id, { target: event.target.value }).catch(showError) }, options),
      take.status === "assigned" && !take.broll ? ["good", "redo", "pickup"].map((mark) => h("button", { class: `btn mark ${take.mark === mark ? "on" : ""}`, type: "button", title: mark === "good" ? "Use this take" : mark === "redo" ? "Do not use this take" : "A part said again: used after the main take", onclick: () => assign(take.id, { mark: take.mark === mark ? null : mark }).catch(showError) }, mark)) : null));
  return row;
}

async function paintTakes() {
  const response = await fetch(`/api/shoot/takes?${b()}`);
  const info = await response.json();
  if (!response.ok) throw new Error(info.error ?? `the server answered ${response.status}`);
  const { takes, report, videos } = info;
  if (!takes.length) {
    root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "No takes yet"), h("p", {}, "Put the files from your camera in the block's footage folder, then:"), h("code", {}, "launchclip shoot ingest <block>")));
    return;
  }
  const group = (title, list, note) => (list.length ? h("section", {}, h("h2", {}, `${title} `, h("small", {}, String(list.length))), note ? h("p", { class: "sum" }, note) : null, list.map((take) => takeRow(take, videos))) : null);
  const open = takes.filter((take) => take.status === "ambiguous"), spare = takes.filter((take) => take.status === "unmatched");
  const used = new Set(report.videos.flatMap((video) => video.scenes.flatMap((scene) => scene.chosen)));
  root.replaceChildren(h("main", { class: "sheet takes" },
    h("h1", {}, "Takes"),
    h("p", { class: "sum" }, `${report.assigned} of ${report.takes} assigned · ${open.length} to settle · ${report.missing.length} ${report.missing.length === 1 ? "scene" : "scenes"} still to film`),
    report.missing.length ? h("p", { class: "how" }, `Still to film: ${report.missing.join(", ")}`) : null,
    group("Settle these", open, "LaunchClip could not tell where these go. Play each and choose."),
    group("Not used", spare, "No scene fits these. They are left out unless you place them."),
    report.videos.map((video) => h("section", {}, h("h2", {}, `Video ${video.n}: ${video.title} `, h("small", {}, video.ready ? "every scene has a take" : "not complete")),
      takes.filter((take) => take.status === "assigned" && take.video === video.id).map((take) => { const row = takeRow(take, videos); if (used.has(take.id)) row.classList.add("used"); return row; })))));
}

const showError = (error) => { root.prepend(h("p", { class: "error", style: { padding: "0 20px" } }, error.message)); };

function paint() {
  views.hidden = !sheet;
  if (!sheet) return;
  views.replaceChildren(...[
    h("a", { href: "#", "aria-current": view === "cards" ? "page" : null, onclick: (event) => { event.preventDefault(); setView("cards"); } }, "Cards"),
    h("a", { href: "#", "aria-current": view === "sheet" ? "page" : null, onclick: (event) => { event.preventDefault(); setView("sheet"); } }, "Sheet"),
    data.local ? h("a", { href: "#", "aria-current": view === "record" ? "page" : null, onclick: (event) => { event.preventDefault(); setView("record"); } }, "Record") : null,
    data.local ? h("a", { href: "#", "aria-current": view === "takes" ? "page" : null, onclick: (event) => { event.preventDefault(); setView("takes"); } }, "Takes") : null,
    view === "sheet" ? h("a", { href: "#", onclick: (event) => { event.preventDefault(); window.print(); } }, "Print") : null].filter(Boolean));
  // Leaving the teleprompter lets go of the camera.
  leaveRecorder?.();
  leaveRecorder = null;
  if (view === "sheet") paintSheet();
  else if (view === "takes" && data.local) paintTakes().catch(showError);
  else if (view === "record" && data.local) import("/static/record.js").then(({ mountRecorder }) => { if (view === "record") leaveRecorder = mountRecorder(root, { blockKey: data.block.key, sheet }); }).catch(showError);
  else paintCards();
}

async function load() {
  const key = query.get("b");
  const response = await fetch(`/api/shoot${key ? `?b=${encodeURIComponent(key)}` : ""}`);
  data = await response.json();
  if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
  // Another device is given this page only: the studio's other pages stay on the computer.
  if (!data.local) document.getElementById("home").removeAttribute("href");
  if (data.blocks.length > 1) {
    picker.hidden = false;
    picker.replaceChildren(...data.blocks.map((block) => h("option", { value: block.key, selected: block.key === data.block?.key }, block.name)));
    picker.onchange = () => { location.search = `?b=${encodeURIComponent(picker.value)}`; };
  }
  if (!data.block) {
    root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "No shoot block here yet"), h("p", {}, "A shoot block is a folder with a shoot-plan.json: the videos of one sitting and the scenes to film."), h("code", {}, "launchclip shoot plan <folder>")));
    return;
  }
  if (data.block.error) {
    root.replaceChildren(h("div", { class: "problem" }, h("h3", {}, "This plan cannot be filmed yet"), h("pre", {}, data.block.error)));
    return;
  }
  sheet = data.block.sheet;
  document.title = `${sheet.title} · Shoot`;
  steps = sheet.setups.flatMap((setup, setupIndex) => [{ type: "setup", setup, setupIndex }, ...setup.items.map((item) => ({ type: "scene", item, setup, setupIndex }))]);
  steps.push({ type: "end" });
  memory = { done: {}, at: 0, ...store.read() };
  at = Math.min(Number(memory.at) || 0, steps.length - 1);
  paint();
}

addEventListener("keydown", (event) => {
  if (!sheet || view !== "cards" || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === "ArrowRight" || event.key === " ") { event.preventDefault(); go(at + 1); }
  if (event.key === "ArrowLeft") { event.preventDefault(); go(at - 1); }
});

load().catch((error) => { root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "The shoot sheet could not be loaded"), h("p", {}, error.message))); });
