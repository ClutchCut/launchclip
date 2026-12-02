// The review page: play a project's newest render, see its scenes on a
// timeline, and leave notes on a scene or a time range. Notes go to the
// project's REVIEW-NOTES.json through this server; the page asks again every
// few seconds, so a reply written by `launchclip notes done` shows up here.
import { clock, h, icon } from "/static/dom.js";
import { mark, mountSide } from "/static/side.js";

const root = document.getElementById("root");
const query = new URLSearchParams(location.search);
let key = query.get("p");
let detail = null, render = null, video = null;
let t = 0, target = { kind: "playhead" }; // playhead | whole | {kind: "range", scene, start, end}
let shots = [], seenNotes = "", ui = {};

const api = (path) => `${path}${path.includes("?") ? "&" : "?"}p=${encodeURIComponent(key)}`;
const media = (file) => api(`/media/${file.split("/").map(encodeURIComponent).join("/")}`);
async function send(method, path, body, type = "application/json") {
  const response = await fetch(api(path), { method, headers: body === undefined ? {} : { "Content-Type": type }, body: body === undefined ? undefined : type === "application/json" ? JSON.stringify(body) : body });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
  return data;
}

const duration = () => (video && Number.isFinite(video.duration) && video.duration > 0 ? video.duration : detail.format?.duration ?? Math.max(1, ...detail.scenes.map((scene) => scene.end)));
const sceneAt = (time) => detail.scenes.filter((scene) => time >= scene.start && time < scene.end).sort((a, b) => a.track - b.track)[0] ?? null;
const ago = (iso) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  return s < 90 ? "just now" : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : new Date(iso).toLocaleDateString();
};
function where(note) {
  const range = note.start === null ? "" : note.end !== null && note.end > note.start ? `${clock(note.start)}–${clock(note.end)}` : clock(note.start);
  return [note.scene, range].filter(Boolean).join(" · ") || "whole video";
}
// What a new note points at, in the note's own fields.
function aim() {
  if (target.kind === "whole") return { scene: null, start: null, end: null };
  if (target.kind === "range") return { scene: target.scene ?? null, start: target.start, end: target.end };
  return { scene: sceneAt(t)?.id ?? null, start: Math.round(t * 10) / 10, end: null };
}

function seek(time, { play = false } = {}) {
  t = Math.max(0, Math.min(duration(), time));
  if (video) { video.currentTime = t; if (play) video.play().catch(() => {}); }
  paintHead();
}

function paintHead() {
  if (!ui.head) return;
  const d = duration();
  ui.head.style.left = `${(t / d) * 100}%`;
  ui.clock.textContent = `${clock(t)} / ${clock(d)}`;
  const a = aim();
  ui.where.replaceChildren(h("span", {}, "On"), h("b", { title: where(a) }, where(a)), target.kind === "whole" ? null : h("button", { class: "btn quiet", type: "button", title: "Make the note about the whole video", onclick: () => { target = { kind: "whole" }; paintSelection(); } }, "Whole video"));
}

function paintSelection() {
  const d = duration();
  ui.sel.hidden = target.kind !== "range";
  if (target.kind === "range") { ui.sel.style.left = `${(target.start / d) * 100}%`; ui.sel.style.width = `${Math.max(0.2, ((target.end - target.start) / d) * 100)}%`; }
  for (const el of ui.timeline.querySelectorAll(".scene")) el.classList.toggle("on", target.kind === "range" && target.scene === el.dataset.id);
  paintHead();
}

function buildTimeline() {
  const d = duration();
  const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((value) => d / value <= 12) ?? 600;
  const ruler = h("div", { class: "ruler" });
  for (let at = 0; at < d; at += step) ruler.append(h("span", { style: { left: `${(at / d) * 100}%` } }, clock(at).replace(/\.0$/, "")));
  const tracks = [...new Set(detail.scenes.map((scene) => scene.track))].sort((a, b) => a - b).map((track) => h("div", { class: "track" }, detail.scenes.filter((scene) => scene.track === track).map((scene) =>
    h("div", { class: "scene", "data-id": scene.id, title: `${scene.id} · ${scene.module} · ${clock(scene.start)}–${clock(scene.end)}${scene.label ? `\n${scene.label}` : ""}`, style: { left: `${(scene.start / d) * 100}%`, width: `calc(${((scene.end - scene.start) / d) * 100}% - 2px)` } }, h("b", {}, scene.id), h("span", {}, scene.label || scene.module)))));
  ui.pins = h("div", { class: "pins" });
  ui.sel = h("div", { class: "sel", hidden: true });
  ui.head = h("div", { class: "head" });
  ui.timeline.replaceChildren(ruler, ...(tracks.length ? tracks : [h("div", { class: "track" })]), ui.pins, ui.sel, ui.head);
  paintPins(); paintSelection();
}

function paintPins() {
  const d = duration();
  ui.pins.replaceChildren(...detail.notes.filter((note) => note.start !== null).map((note) => {
    const ranged = note.end !== null && note.end > note.start;
    return h("div", { class: `pin ${note.mark} ${note.status}${ranged ? " range" : ""}`, title: `${note.id}: ${note.note || note.mark}`, style: { left: `${(note.start / d) * 100}%`, width: ranged ? `${((note.end - note.start) / d) * 100}%` : null }, onpointerdown: (event) => { event.stopPropagation(); seek(note.start); document.getElementById(`note-${note.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); } });
  }));
}

// A click on a scene picks it; a drag picks a range; a click on empty time moves the playhead.
function timelinePointer(down) {
  if (down.button !== 0) return;
  // By touch a swipe along the timeline scrubs (a range is set with the Start here and End here buttons); with a mouse a drag marks a range.
  const scrubs = down.pointerType !== "mouse";
  const box = ui.timeline.getBoundingClientRect();
  const at = (event) => Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * duration();
  const from = at(down), scene = down.target.closest(".scene");
  let dragged = false;
  ui.timeline.setPointerCapture(down.pointerId);
  const move = (event) => {
    if (!dragged && Math.abs(event.clientX - down.clientX) < 5) return;
    dragged = true;
    const to = at(event);
    if (scrubs) { seek(to); return; }
    target = { kind: "range", scene: null, start: Math.round(Math.min(from, to) * 10) / 10, end: Math.round(Math.max(from, to) * 10) / 10 };
    paintSelection();
  };
  const up = () => {
    ui.timeline.removeEventListener("pointermove", move);
    if (dragged) { if (!scrubs) seek(target.start); return; }
    if (scene) {
      const picked = detail.scenes.find((entry) => entry.id === scene.dataset.id);
      target = { kind: "range", scene: picked.id, start: picked.start, end: picked.end };
      seek(picked.start);
    } else { target = { kind: "playhead" }; seek(from); }
    paintSelection();
  };
  ui.timeline.addEventListener("pointermove", move);
  ui.timeline.addEventListener("pointerup", up, { once: true });
}

async function grabFrame() {
  if (!video || !video.videoWidth) throw new Error("there is no frame to capture yet");
  const canvas = h("canvas", { width: video.videoWidth, height: video.videoHeight });
  canvas.getContext("2d").drawImage(video, 0, 0);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  const saved = await send("POST", "/api/shots", blob, "image/jpeg");
  shots.push(saved.path);
  paintShots();
}

function paintShots() {
  ui.shots.replaceChildren(...shots.map((file) => h("div", { class: "shot" }, h("img", { src: media(file), alt: "Captured frame" }), h("button", { type: "button", "aria-label": "Remove the screenshot", onclick: () => { shots = shots.filter((entry) => entry !== file); paintShots(); } }, "×"))));
  ui.shots.hidden = !shots.length;
}

async function submit(mark) {
  ui.error.hidden = true;
  try {
    const whole = mark !== "change" && target.kind === "playhead";
    const approving = onStoryboard() && mark === "approve" && whole;
    await send("POST", "/api/notes", { ...(whole ? { scene: null, start: null, end: null } : aim()), note: ui.text.value || (approving ? "Storyboard approved: render it." : ""), mark, shots, render: render?.path ?? null });
    if (approving) ui.approved.hidden = false;
    ui.text.value = ""; shots = []; paintShots();
    target = { kind: "playhead" };
    await refresh(true);
    paintSelection();
  } catch (error) { ui.error.textContent = error.message.replace(/^./, (c) => c.toUpperCase()); ui.error.hidden = false; }
}

function noteCard(note) {
  const label = note.mark === "approve" ? "Approved" : note.mark === "reject" ? "Rejected" : note.status === "done" ? "Done" : "Change";
  const act = (method, path) => async () => { await send(method, path).catch((error) => alert(error.message)); refresh(true); };
  return h("article", { class: `note ${note.mark} ${note.status}`, id: `note-${note.id}` },
    h("div", { class: "top" },
      h("span", { class: `badge ${note.mark}` }, label),
      h("button", { class: "at", type: "button", title: "Go to this moment", onclick: () => { if (note.start !== null) seek(note.start); } }, where(note)),
      h("span", { class: "grow" }),
      h("span", { title: new Date(note.created).toLocaleString() }, ago(note.created)),
      note.status === "done" ? h("button", { class: "btn quiet", type: "button", onclick: act("POST", `/api/notes/${note.id}?do=reopen`) }, "Reopen") : null,
      h("button", { class: "btn quiet", type: "button", "aria-label": `Delete note ${note.id}`, title: "Delete", onclick: act("DELETE", `/api/notes/${note.id}`) }, "×")),
    note.note ? h("p", {}, note.note) : null,
    note.shots?.length ? h("div", { class: "shots" }, note.shots.map((file) => h("a", { class: "shot", href: media(file), target: "_blank", rel: "noopener" }, h("img", { src: media(file), alt: "Screenshot attached to the note", loading: "lazy" })))) : null,
    note.reply ? h("div", { class: "reply" }, h("small", {}, h("span", { style: { width: "12px", height: "12px", display: "inline-grid" } }, icon("check")), "Answered"), h("p", {}, note.reply)) : null);
}

function paintNotes() {
  const open = detail.notes.filter((note) => note.status === "open").reverse(), done = detail.notes.filter((note) => note.status === "done").reverse();
  ui.notes.replaceChildren(
    h("h3", {}, h("span", {}, "Open"), h("span", {}, open.length)),
    ...(open.length ? open.map(noteCard) : [h("div", { class: "quiet-note" }, detail.notes.length ? "Nothing open. Every note has been answered." : "No notes yet. Pick a scene or drag across the timeline, then say what should change.")]),
    ...(done.length ? [h("h3", {}, h("span", {}, "Answered"), h("span", {}, done.length)), ...done.map(noteCard)] : []));
  if (ui.pins) paintPins();
}

// The storyboard: no render yet, so the plan plays live (the preview player, with its voice and music) in a frame.
// The frame is driven by messages (src/preview.js playerPage); this stands in for the <video> the rest of the page drives.
function loadStoryboard() {
  const [w, hgt] = detail.format?.width && detail.format?.height ? [detail.format.width, detail.format.height] : [9, 16];
  const frame = h("iframe", { src: `${detail.storyboard.preview}?v=${Date.now()}`, title: "The storyboard, playing live", allow: "autoplay", style: { aspectRatio: `${w} / ${hgt}`, width: `min(100%, calc(var(--ph) * ${w / hgt}))` } });
  const tell = (type, extra) => frame.contentWindow?.postMessage({ type, ...extra }, "*");
  let paused = true;
  video = {
    duration: detail.format?.duration ?? NaN, videoWidth: 0,
    get paused() { return paused; },
    get currentTime() { return t; },
    set currentTime(time) { tell("launchclip:seek", { time }); },
    play() { paused = false; tell("launchclip:play"); return Promise.resolve(); },
    pause() { paused = true; tell("launchclip:pause"); }
  };
  ui.player.replaceChildren(frame);
}
addEventListener("message", (event) => {
  const frame = ui.player?.querySelector("iframe");
  if (!frame || event.source !== frame.contentWindow || typeof event.data?.type !== "string") return;
  const { type, time, duration: length } = event.data;
  if (Number.isFinite(length) && length > 0 && video) video.duration = length;
  if (type === "launchclip:ended") video?.pause();
  if (Number.isFinite(time) && type !== "launchclip:ready") { t = time; paintHead(); }
});

function loadRender(file) {
  render = file;
  ui.banner.hidden = true;
  if (!file && detail.storyboard?.preview) return loadStoryboard();
  if (!file) {
    video = null;
    ui.player.replaceChildren(h("div", { class: "none" }, h("div", {}, detail.storyboard ? "No render and no playable storyboard yet. Notes can still be left on the scenes." : "No render in this project yet. Notes can still be left on the scenes."), h("code", {}, detail.storyboard ? `launchclip finish ${detail.name} --plan-only` : `launchclip finish ${detail.name}`)));
    return;
  }
  video = h("video", { src: `${media(file.path)}&v=${encodeURIComponent(file.modified)}`, controls: true, playsInline: true, preload: "metadata" });
  video.addEventListener("timeupdate", () => { t = video.currentTime; paintHead(); });
  video.addEventListener("seeking", () => { t = video.currentTime; paintHead(); });
  video.addEventListener("loadedmetadata", () => { buildTimeline(); if (t) video.currentTime = Math.min(t, video.duration); });
  ui.player.replaceChildren(video);
}

async function refresh(force = false) {
  const next = await fetch(api("/api/project")).then((response) => response.json());
  if (next.error) return;
  const notes = JSON.stringify(next.notes);
  const scenes = JSON.stringify(next.scenes) !== JSON.stringify(detail.scenes);
  detail = next;
  if (force || notes !== seenNotes) { seenNotes = notes; paintNotes(); }
  if (scenes) buildTimeline();
  // The agent changed the plan: the storyboard plays the new one.
  if (scenes && onStoryboard()) loadStoryboard();
  if (!render && !detail.latest && detail.storyboard?.preview && !ui.player.querySelector("iframe")) loadRender(null);
  paintTimes();
  // A new render while the page is open is offered, not swapped in under the reviewer.
  if (detail.latest && (!render || detail.latest.path !== render.path || detail.latest.modified !== render.modified)) {
    if (!render) loadRender(detail.latest);
    else { ui.banner.hidden = false; ui.banner.firstChild.textContent = `A newer render is ready: ${detail.latest.name}, ${ago(detail.latest.modified)}.`; }
  }
}

const onStoryboard = () => !detail.latest && Boolean(detail.storyboard?.preview);
function paintTimes() {
  if (!ui.times) return;
  const { storyboard, approve, video: made } = detail.timings?.seconds ?? {};
  const said = (s) => (s >= 60 ? `${Math.floor(Math.round(s) / 60)}m ${Math.round(s) % 60}s` : `${Math.round(s)}s`);
  ui.times.textContent = [storyboard != null && `storyboard in ${said(storyboard)}`, approve != null && `approved after ${said(approve)}`, made != null && `video in ${said(made)}`].filter(Boolean).join(" · ");
}

function build() {
  document.title = `${detail.title} · ${onStoryboard() ? "Storyboard" : "Review"} · LaunchClip Studio`;
  ui = {};
  ui.banner = h("div", { class: "banner", hidden: true }, h("span", {}), h("button", { class: "btn primary", type: "button", onclick: () => { loadRender(detail.latest); buildTimeline(); } }, "Load it"));
  ui.player = h("div", { class: "player" });
  ui.clock = h("span", { class: "clock" });
  ui.timeline = h("div", { class: "timeline", onpointerdown: timelinePointer });
  ui.where = h("div", { class: "where" });
  // For a thumb: the scenes as a strip of buttons, and the two ends of a range set from the playhead.
  let markedStart = null;
  const mark = (end) => {
    if (!end) { markedStart = Math.round(t * 10) / 10; target = { kind: "range", scene: null, start: markedStart, end: markedStart }; }
    else { const from = Math.min(markedStart ?? 0, t), to = Math.max(markedStart ?? 0, t); target = { kind: "range", scene: null, start: Math.round(from * 10) / 10, end: Math.round(to * 10) / 10 }; }
    paintSelection();
  };
  ui.touchbar = h("div", { class: "touchbar" },
    h("div", { class: "marks" }, h("button", { class: "btn", type: "button", onclick: () => mark(false) }, "Start here"), h("button", { class: "btn", type: "button", onclick: () => mark(true) }, "End here")),
    detail.scenes.length ? h("div", { class: "scene-strip", role: "group", "aria-label": "Scenes" }, detail.scenes.filter((scene) => scene.track === 0).map((scene) => h("button", { class: "chip", type: "button", title: scene.label || scene.module, onclick: () => { target = { kind: "range", scene: scene.id, start: scene.start, end: scene.end }; seek(scene.start); paintSelection(); } }, scene.id))) : null);
  ui.text = h("textarea", { placeholder: "What should change here?", "aria-label": "Note", onkeydown: (event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit("change"); } });
  ui.shots = h("div", { class: "shots", hidden: true });
  ui.error = h("div", { class: "error", hidden: true, role: "alert" });
  ui.notes = h("div", { class: "notes", "aria-live": "polite" });
  ui.times = h("span", { class: "times" });
  const command = `launchclip finish ${detail.name}`;
  ui.approved = h("div", { class: "approved", role: "status", hidden: !(onStoryboard() && detail.timings?.approve) },
    h("strong", {}, "Approved."), " Tell your agent ", h("b", {}, "render it"), " (it sees this approval), or run ", h("code", {}, command), " ",
    h("button", { class: "btn quiet", type: "button", onclick: (event) => navigator.clipboard?.writeText(command).then(() => { event.target.textContent = "Copied"; }) }, "Copy"));
  const frameButton = h("button", { class: "btn", type: "button", hidden: onStoryboard(), title: "Attach the frame on screen to the note", onclick: () => grabFrame().catch((error) => { ui.error.textContent = error.message.replace(/^./, (c) => c.toUpperCase()); ui.error.hidden = false; }) }, h("span", { style: { width: "14px", height: "14px", display: "inline-grid", verticalAlign: "-2px", marginRight: "6px" } }, icon("camera")), "Attach frame");
  const renders = detail.renders.length > 1 ? h("select", { class: "picker", "aria-label": "Render", onchange: (event) => { loadRender(detail.renders.find((file) => file.path === event.target.value)); buildTimeline(); } }, detail.renders.map((file) => h("option", { value: file.path }, `${file.name} · ${ago(file.modified)}`))) : null;
  root.replaceChildren(h("main", { class: "review" },
    h("section", {},
      ui.banner, ui.player,
      h("div", { class: "meta" }, h("strong", {}, detail.title), detail.storyboard?.page ? h("a", { href: detail.storyboard.page }, "Storyboard") : null, renders ?? (detail.latest ? h("span", {}, `${detail.latest.name} · rendered ${ago(detail.latest.modified)}`) : onStoryboard() ? h("span", { class: "badge" }, "Storyboard · not rendered") : null), ui.times, h("span", { style: { flex: 1 } }), ui.clock),
      detail.warning ? h("div", { class: "warn" }, detail.warning) : null,
      ui.timeline,
      ui.touchbar,
      h("div", { class: "tip" }, detail.scenes.length ? (matchMedia("(pointer: coarse)").matches ? "Tap a scene to note on it, swipe along the timeline to scrub, and set a range with Start here and End here." : "Click a scene to note on it, drag across the timeline for a time range, or click empty time to move the playhead.") : "This project has no storyboard.json, so there are no scenes to show. Drag across the timeline for a time range.")),
    h("aside", { class: "side" },
      h("div", { class: "composer" }, ui.where, ui.text, ui.shots,
        h("div", { class: "actions" }, frameButton, h("span", { class: "grow" }), h("button", { class: "btn primary", type: "button", title: "Add the note (Cmd or Ctrl + Enter)", onclick: () => submit("change") }, "Add note")),
        ui.error,
        onStoryboard()
          ? h("div", { class: "verdict" }, h("span", {}, "Happy with the plan?"), h("button", { class: "btn good", type: "button", title: "Approve the storyboard: your agent renders the video", onclick: () => { target = { kind: "playhead" }; submit("approve"); } }, "Approve → render"))
          : h("div", { class: "verdict" }, h("span", {}, "Or give a verdict"), h("button", { class: "btn good", type: "button", title: "Approve the video, or the selected scene or range", onclick: () => submit("approve") }, "Approve"), h("button", { class: "btn bad", type: "button", title: "Reject the video, or the selected scene or range", onclick: () => submit("reject") }, "Reject")),
        ui.approved),
      ui.notes)));
  loadRender(detail.latest);
  buildTimeline();
  paintTimes();
  seenNotes = JSON.stringify(detail.notes);
  paintNotes();
}

async function start() {
  const list = await fetch("/api/projects").then((response) => response.json());
  if (!list.projects.length) {
    root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "No project here yet"), h("p", {}, `A project is a folder with storyboard.json or a renders folder. None was found in ${list.workspace} or three levels under it.`), h("code", {}, "launchclip studio path/to/project")));
    return;
  }
  // The project asked for, else the one with the newest render.
  // A storyboard waiting for approval counts by when it was planned.
  const lastTouched = (entry) => [entry.latest?.modified ?? "", entry.planned ?? ""].sort().at(-1);
  const newest = [...list.projects].sort((a, b) => lastTouched(b).localeCompare(lastTouched(a)))[0];
  if (!key || !list.projects.some((entry) => entry.key === key)) key = newest.key;
  // The address names the project, so the sidebar shows which one this is.
  if (query.get("p") !== key) { history.replaceState(null, "", `?p=${encodeURIComponent(key)}`); mark(); }
  detail = await fetch(api("/api/project")).then((response) => response.json());
  if (detail.error) throw new Error(detail.error);
  // Not rendered yet: every video's storyboard is the Storyboard page.
  if (!detail.latest && detail.storyboard?.page) return location.replace(detail.storyboard.page);
  build();
  setInterval(() => { if (!document.hidden) refresh().catch(() => {}); }, 4000);
}

// A phone's keyboard covers the bottom of the page: the note box is brought back into view when it opens, and while it resizes the page.
const keepNoteInView = () => { if (document.activeElement === ui.text) ui.text.scrollIntoView({ block: "center", behavior: "smooth" }); };
addEventListener("focusin", (event) => { if (event.target === ui.text && matchMedia("(pointer: coarse)").matches) setTimeout(keepNoteInView, 320); });
window.visualViewport?.addEventListener("resize", keepNoteInView);

addEventListener("keydown", (event) => {
  if (event.code === "Space" && video && !/^(TEXTAREA|INPUT|SELECT|BUTTON|VIDEO)$/.test(document.activeElement?.tagName ?? "")) { event.preventDefault(); if (video.paused) video.play().catch(() => {}); else video.pause(); }
});

mountSide();
start().catch((error) => { root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "The project could not be opened"), h("p", {}, error.message))); });
