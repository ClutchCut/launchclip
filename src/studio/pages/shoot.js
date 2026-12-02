// The Shoot section of the studio: one block (a sitting of several videos)
// at a time. This file is the shell every device gets: the block's row under
// its own header, the cue cards (one scene a screen) and the shot list
// (the whole block on a page that prints). The views that change things
// (Storyboard, Capture with the teleprompter, Review) are loaded on the
// computer running the studio and the person's own devices on the tailnet;
// another device is given the cue cards.
import { h, icon } from "/static/dom.js";

const root = document.getElementById("root"), blockbar = document.getElementById("blockbar");
const query = new URLSearchParams(location.search);
// The three steps, in the order the person works, and the views inside them.
// Two steps a video: its storyboard, where everything is captured on its cards, then its review.
const STEPS = [["storyboard", "Storyboard"], ["review", "Review"]];
const LOCAL_VIEWS = ["storyboard", "review", "teleprompter", "draft"], ANY_VIEWS = ["cards", "sheet"];
// What the server says this device may use: every page and action, or the cue cards and the shot list only.
const full = () => data?.access === "full";
// side: the studio's sidebar, on the devices that get the whole studio.
let side = null, data = null, progress = null, sheet = null, steps = [], at = 0, view = query.get("view"), leave = null, memory = { done: {}, at: 0 };

export const span = (seconds) => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`);
const store = {
  key: () => `launchclip.shoot.${data.block.key}`,
  read() { try { return JSON.parse(localStorage.getItem(this.key())) ?? {}; } catch { return {}; } },
  write(value) { try { localStorage.setItem(this.key(), JSON.stringify(value)); } catch { /* a private window: ticks last until the page closes */ } }
};

/** Go to a view of the block. The address keeps it, so a refresh or the back button lands in the same place. */
function setView(next, { replace = false, video = null } = {}) {
  view = next;
  const url = new URL(location.href);
  // Which video a view is about (the storyboard) rides in the address too; the Storyboard step stays on the video it was on.
  const about = video ?? (next === "storyboard" ? url.searchParams.get("v") ?? sheet?.videos[0]?.id : null);
  if (about) url.searchParams.set("v", about); else url.searchParams.delete("v");
  url.searchParams.set("view", view);
  history[replace ? "replaceState" : "pushState"](null, "", url);
  paint();
}
addEventListener("popstate", () => { view = new URLSearchParams(location.search).get("view"); if (data) { settleView(); paint(); } });

function settleView() {
  const allowed = full() ? [...LOCAL_VIEWS, ...ANY_VIEWS] : ANY_VIEWS;
  // Without a plan there is nothing to film from: the Storyboard step says what is missing.
  if (!sheet) view = full() ? "storyboard" : "cards";
  else if (!allowed.includes(view)) view = full() ? "storyboard" : "cards";
}

// The block's own row, its header: which block, where it stands, and its places.
function paintBlockbar(state) {
  if (!data?.block) { blockbar.hidden = true; return; }
  const tab = (id, label, on = view === id) => h("a", { href: `?b=${encodeURIComponent(data.block.key)}&view=${id}`, "aria-current": on ? "page" : null, onclick: (event) => { event.preventDefault(); setView(id); } }, label);
  // Which step a view belongs to: the cue cards, the shot list and the teleprompter are ways to capture, which is the storyboard's; a draft is reviewed.
  const step = { teleprompter: "storyboard", cards: "storyboard", sheet: "storyboard", draft: "review" }[view] ?? view;
  // What is captured is said once, in the block's row by the storyboard ("2 of 3 captured"), not again on its tab.
  const said = { storyboard: sheet ? " ✓" : "", review: progress?.counts?.drafts ? ` · ${progress.counts.drafts}` : "" };
  // A video's storyboard and draft carry their own header: the video's title and its two stages.
  blockbar.hidden = Boolean(sheet && full() && (view === "storyboard" || view === "draft"));
  blockbar.replaceChildren(
    h("div", { class: "which" }, h("b", {}, sheet?.title ?? data.block.name), h("span", { id: "blockstate" }, state ?? "")),
    full()
      ? h("nav", { class: "tabs steps-bar", "aria-label": "Steps" }, STEPS.map(([id, label]) => tab(id, `${label}${said[id]}`, step === id)))
      : h("nav", { class: "tabs" }, tab("cards", "Cue cards"), tab("sheet", "Shot list")));
}
/** A view that has just read the block's overview passes it on, so the steps' counts stay true. */
function setProgress(overview) {
  const before = JSON.stringify([progress?.capture, progress?.counts?.drafts]);
  progress = overview;
  if (before !== JSON.stringify([overview?.capture, overview?.counts?.drafts]) && view !== "teleprompter") { const state = document.getElementById("blockstate")?.textContent; paintBlockbar(state); }
}
/** A view says where the block stands, in the block's row. */
function setState(text) { const el = document.getElementById("blockstate"); if (el) el.textContent = text; }

const paragraphs = (lines) => lines.split(/\n+/).map((line) => h("p", {}, line));
const keycap = (key) => h("kbd", {}, key);

// Cue cards: one scene a screen, for the person filming with their own camera.
function go(next) {
  if (view !== "cards") return;
  at = Math.max(0, Math.min(steps.length - 1, next));
  memory.at = at;
  store.write(memory);
  paint();
}

function sceneCard(step) {
  const { item, setup } = step, done = memory.done[item.key];
  // What to pick up while the camera is still here: the B-roll this scene asks for.
  const shots = item.broll.filter((request) => request.source === "film");
  return h("div", { class: "card" },
    h("div", { class: "over" }, h("b", {}, `Scene ${step.n} of ${step.of} · ${setup.where}`), h("span", {}, `Video ${item.video} · ${item.title}`), done ? h("span", { class: "done" }, "Filmed") : null),
    h("div", { class: "slate" }, h("small", {}, "Say first"), h("strong", {}, `“${item.slate}”`)),
    h("div", { class: `lines${item.lines.length > 220 ? " long" : ""}` }, paragraphs(item.lines)),
    h("div", { class: "direct" },
      h("div", {}, h("small", {}, "How"), item.cue),
      h("div", {}, h("small", {}, "Frame"), `${item.shot}, ${item.framing}`),
      h("div", {}, h("small", {}, "About"), span(item.seconds))),
    shots.map((request) => h("p", { class: "extra" }, h("b", {}, "After this, film the B-roll: "), `${request.what}. Say “${sheet.broll.find((entry) => entry.key === `${item.key}/${request.id}`)?.slate ?? "b-roll"}” first.`)));
}

function setupCard({ setup, setupIndex }) {
  const videos = new Set(setup.items.map((item) => item.video)).size;
  return h("div", { class: "card setup-card" },
    h("div", { class: "over" }, h("b", {}, `Setup ${setupIndex + 1} of ${sheet.setups.length}`), h("span", {}, "Set up here first")),
    h("h2", {}, setup.where),
    h("dl", {},
      h("div", {}, h("dt", {}, "Light"), h("dd", {}, setup.lighting)),
      h("div", {}, h("dt", {}, "Camera"), h("dd", {}, setup.camera)),
      h("div", {}, h("dt", {}, "Sound"), h("dd", {}, setup.audio)),
      setup.notes ? h("div", {}, h("dt", {}, "Note"), h("dd", {}, setup.notes)) : null),
    sheet.hold ? h("p", { class: "hold" }, sheet.hold) : null,
    h("p", { class: "count" }, `${setup.items.length} ${setup.items.length === 1 ? "scene" : "scenes"} across ${videos} ${videos === 1 ? "video" : "videos"} are filmed here, ${span(setup.seconds)} of speaking. When the light, camera and sound are as above, press Ready for the first line.`));
}

function endCard() {
  const toFilm = sheet.broll.filter((request) => request.source === "film");
  const left = steps.filter((step) => step.type === "scene" && !memory.done[step.item.key]).length;
  return h("div", { class: "card end-card" },
    h("h2", {}, left ? `${left} ${left === 1 ? "scene" : "scenes"} left to film` : "That is every scene"),
    toFilm.length ? h("div", {}, h("p", {}, "B-roll to film before you pack up:"), h("ul", {}, toFilm.map((request) => h("li", {}, h("strong", {}, `“${request.slate}” `), request.what, h("small", {}, `${request.why} · under “${request.under}”`))))) : null,
    h("p", {}, full() ? "Then copy the files from your camera into this block and sort them." : "Then copy the files from your camera to the computer running the studio: drop them on the storyboard, or into the block's footage folder, and press Sort footage."),
    full() ? h("p", {}, h("button", { class: "btn primary", type: "button", onclick: () => setView("storyboard") }, "Add the footage")) : null);
}

function paintCards() {
  const step = steps[at];
  const scenes = steps.filter((entry) => entry.type === "scene"), filmed = scenes.filter((entry) => memory.done[entry.item.key]).length;
  setState(`Cue cards · ${filmed} of ${scenes.length} ${scenes.length === 1 ? "scene" : "scenes"} ticked off on this device`);
  const progress = h("div", { class: "progress", role: "presentation" }, steps.map((entry, index) => h("i", { class: [entry.type === "setup" ? "setup" : "", entry.type === "scene" && memory.done[entry.item.key] ? "done" : "", index === at ? "on" : ""].join(" ") })));
  const card = step.type === "scene" ? sceneCard(step) : step.type === "setup" ? setupCard(step) : endCard();
  const isDone = step.type === "scene" && memory.done[step.item.key];
  const main = step.type === "scene"
    ? h("button", { class: `btn ${isDone ? "did" : "primary"}`, type: "button", onclick: mainAction }, isDone ? [icon("check"), "Filmed · undo"] : ["Filmed, next ", keycap("Space")])
    : h("button", { class: "btn primary", type: "button", disabled: at === steps.length - 1, onclick: mainAction }, step.type === "setup" ? ["Ready ", keycap("Space")] : "Done");
  root.replaceChildren(h("main", { class: "cards" }, progress, card,
    h("div", { class: "steps" },
      h("button", { class: "btn", type: "button", disabled: at === 0, onclick: () => go(at - 1) }, keycap("←"), " Back"), main,
      h("button", { class: "btn", type: "button", disabled: at === steps.length - 1, onclick: () => go(at + 1) }, "Skip ", keycap("→")))));
}
// The one main action of a card: tick the scene off and move on (or undo the tick).
function mainAction() {
  const step = steps[at];
  if (step.type !== "scene") return go(at + 1);
  if (memory.done[step.item.key]) { delete memory.done[step.item.key]; return go(at); }
  memory.done[step.item.key] = true;
  go(at + 1);
}

// The shot list: the whole block on one page, and the page that prints.
function paintSheet() {
  const filmed = sheet.videos.filter((video) => video.kind === "filmed"), faceless = sheet.videos.length - filmed.length;
  setState("Shot list · everything filmed in one place is together");
  root.replaceChildren(h("main", { class: "sheet" },
    h("div", { class: "sheet-top" }, h("h1", {}, sheet.title), h("button", { class: "btn", type: "button", onclick: () => window.print() }, "Print")),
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
          item.broll.map((request) => h("p", { class: "extra" }, h("b", {}, request.source === "film" ? "B-roll to film: " : request.source === "library" ? "B-roll from the library: " : "Drawn: "), `${request.what}, under “${request.under}”`))))))),
    sheet.broll.some((request) => request.source === "film") ? h("section", {}, h("h2", {}, "B-roll to film"),
      sheet.broll.filter((request) => request.source === "film").map((request) => h("article", {}, h("span", { class: "box" }), h("div", {}, h("h3", {}, h("strong", {}, `“${request.slate}”`), ` · ${request.title}`), h("blockquote", {}, request.what), h("p", {}, `${request.why} · under “${request.under}”`))))) : null));
}

const showError = (error) => { root.prepend(h("p", { class: "error", style: { padding: "12px 20px 0" } }, error.message)); };

// What the views loaded on the computer are given: the block, how to move, and how to say where the block stands.
const context = () => ({ tailnet: Boolean(data.tailnet), key: data.block.key, name: data.block.name, sheet, setView, setState, setProgress, showError, reload: load, blockbar });

function paint() {
  // Leaving a view lets go of what it held (the camera, a timer).
  leave?.();
  leave = null;
  // The teleprompter takes the whole window: nothing on screen but the lines and the take.
  const full = view === "teleprompter";
  document.body.classList.toggle("full", full);
  side?.mark();
  paintBlockbar();
  if (full) blockbar.hidden = true;
  const mount = (file, name) => { const wanted = view; import(file).then((module) => { if (view === wanted) leave = module[name](root, context()) ?? null; }).catch(showError); };
  if (view === "sheet") paintSheet();
  else if (view === "cards") paintCards();
  // Before there is a plan, the Storyboard step is the block's first steps: ideas, then the plan.
  else if (view === "storyboard" && !sheet) mount("/static/shoot-home.js", "mountHome");
  else if (view === "storyboard") mount("/static/shoot-storyboard.js", "mountStoryboard");
  // A video of its own is reviewed on the review page, as every project made outside a block.
  else if ((view === "review" || view === "draft") && sheet?.single) location.replace(`/review?p=${encodeURIComponent(data.block.key)}`);
  else if (view === "review") mount("/static/shoot-home.js", "mountDrafts");
  else if (view === "teleprompter") mount("/static/record.js", "mountRecorder");
  else if (view === "draft") mount("/static/shoot-storyboard.js", "mountDraft");
}

function empty() {
  // No block here yet: what one is, and the two ways to start one.
  root.replaceChildren(h("main", { class: "home" }, h("div", { class: "none" },
    h("h1", {}, "Film several videos in one sitting"),
    h("p", {}, "A shoot block is one folder for one sitting: a handful of short videos on a theme, one plan of what to film, and one sheet that orders the filming so you set up each place once. You film; your agent turns the footage into drafts, and you review them here."),
    h("div", { class: "ways" },
      h("div", { class: "way" }, h("small", {}, "With your agent"), h("b", {}, "Ask for a block"), h("p", {}, "Say what the videos are about. The agent proposes ideas, writes the scripts and the plan, and this page fills in."), h("code", {}, "Plan a shoot block of short videos about <your theme>")),
      h("div", { class: "way" }, h("small", {}, "In a terminal"), h("b", {}, "Start one yourself"), h("p", {}, "Three commands get you to a plan you can film from."), h("code", {}, "launchclip shoot ideas my-block \"<your theme>\""))),
    h("p", { class: "hint" }, "This page looks for blocks in the folder the studio was started in. Start it in the folder that holds your block: ", h("code", {}, "launchclip studio <folder>")))));
}

async function load() {
  const key = new URLSearchParams(location.search).get("b");
  const response = await fetch(`/api/shoot${key ? `?b=${encodeURIComponent(key)}` : ""}`);
  data = await response.json();
  if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
  // Another device is given the cue cards and the sheet only: the studio's other pages stay on the computer.
  if (!full()) document.body.classList.add("remote");
  // Loaded only here: another device is not served the sidebar or what it reads.
  else if (!side) import("/static/side.js").then((module) => { side = module; module.mountSide(); }).catch(() => {});
  if (!data.block) { blockbar.hidden = true; empty(); return; }
  // The address names the block, so the sidebar shows which one this is.
  if (!key) { const url = new URL(location.href); url.searchParams.set("b", data.block.key); history.replaceState(null, "", url); }
  sheet = data.block.sheet ?? null;
  document.title = `${sheet?.title ?? data.block.name} · Shoot`;
  if (sheet) {
    const scenes = sheet.setups.reduce((sum, setup) => sum + setup.items.length, 0);
    let n = 0;
    steps = sheet.setups.flatMap((setup, setupIndex) => [{ type: "setup", setup, setupIndex }, ...setup.items.map((item) => ({ type: "scene", item, setup, setupIndex, n: (n += 1), of: scenes }))]);
    steps.push({ type: "end" });
    memory = { done: {}, at: 0, ...store.read() };
    at = Math.min(Number(memory.at) || 0, steps.length - 1);
  } else if (!full()) {
    root.replaceChildren(h("div", { class: "problem" }, h("h3", {}, "This block has no plan to film from yet"), h("p", {}, "The cue cards appear here once its plan is written, on the computer running the studio.")));
    paintBlockbar();
    return;
  }
  settleView();
  // The storyboard is one video's: the first, when the address names none.
  if (view === "storyboard" && sheet && !new URLSearchParams(location.search).get("v")) { const url = new URL(location.href); url.searchParams.set("v", sheet.videos[0].id); history.replaceState(null, "", url); }
  paint();
  if (full()) fetch(`/api/shoot/overview?b=${encodeURIComponent(data.block.key)}`).then((response) => (response.ok ? response.json() : null)).then((overview) => overview && setProgress(overview), () => {});
}

addEventListener("keydown", (event) => {
  if (!sheet || view !== "cards" || event.metaKey || event.ctrlKey || event.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
  if (event.key === " " || event.key === "Enter") { event.preventDefault(); mainAction(); }
  if (event.key === "ArrowRight") { event.preventDefault(); go(at + 1); }
  if (event.key === "ArrowLeft") { event.preventDefault(); go(at - 1); }
});

load().catch((error) => { root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "The Shoot pages could not be loaded"), h("p", {}, error.message))); });
