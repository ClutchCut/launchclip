// The shoot sheet of a block, two ways: Cards (one scene a screen, for the
// person filming) and Sheet (the whole block on one page, which also prints).
// It only reads; ticking a scene off is remembered in this browser.
import { h, icon } from "/static/dom.js";

const root = document.getElementById("root"), picker = document.getElementById("block"), views = document.getElementById("views");
const query = new URLSearchParams(location.search);
let data = null, sheet = null, steps = [], at = 0, view = query.get("view") === "sheet" ? "sheet" : "cards";

const span = (seconds) => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`);
const store = {
  key: () => `launchclip.shoot.${data.block.key}`,
  read() { try { return JSON.parse(localStorage.getItem(this.key())) ?? {}; } catch { return {}; } },
  write(value) { try { localStorage.setItem(this.key(), JSON.stringify(value)); } catch { /* a private window: ticks last until the page closes */ } }
};
let memory = { done: {}, at: 0 };

function go(next) {
  at = Math.max(0, Math.min(steps.length - 1, next));
  memory.at = at;
  store.write(memory);
  paint();
}

function setView(next) {
  view = next;
  const url = new URL(location.href);
  if (view === "sheet") url.searchParams.set("view", "sheet"); else url.searchParams.delete("view");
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

function paint() {
  views.hidden = !sheet;
  if (!sheet) return;
  views.replaceChildren(...[
    h("a", { href: "#", "aria-current": view === "cards" ? "page" : null, onclick: (event) => { event.preventDefault(); setView("cards"); } }, "Cards"),
    h("a", { href: "#", "aria-current": view === "sheet" ? "page" : null, onclick: (event) => { event.preventDefault(); setView("sheet"); } }, "Sheet"),
    view === "sheet" ? h("a", { href: "#", onclick: (event) => { event.preventDefault(); window.print(); } }, "Print") : null].filter(Boolean));
  if (view === "sheet") paintSheet(); else paintCards();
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
