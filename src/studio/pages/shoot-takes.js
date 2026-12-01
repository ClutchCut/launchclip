// Capture: one numbered list of everything to capture for the block, in the
// order of the videos. Each line to camera has Record (the teleprompter);
// each B-roll shot has Capture screen (recorded in this browser) on a
// computer; both have Add file. The takes of an item are under it, and a take
// LaunchClip could not place is in the list too, with its best guess one
// click away. Make the video is at the end. Loaded on the computer running
// the studio and the person's own devices on the tailnet.
import { h, icon } from "/static/dom.js";
import { more } from "/static/shoot-agent.js";
import { makeControls, phoneCode } from "/static/shoot-home.js";

const POLL_MS = 1500, IDLE_POLL_MS = 4000;
const PREFS = "launchclip.shoot.teleprompter";
const TYPES = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
const stamp = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const api = (path, key, extra = "") => `${path}?b=${encodeURIComponent(key)}${extra}`;
async function call(method, url, body) {
  const response = await fetch(url, { method, headers: body === undefined ? {} : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
  return data;
}
const short = (text, words = 9) => { const all = String(text).split(/\s+/); return `${all.slice(0, words).join(" ")}${all.length > words ? "…" : ""}`; };
// A phone's browser cannot record its screen: Capture screen is offered where it can.
const canCapture = () => typeof navigator.mediaDevices?.getDisplayMedia === "function" && typeof window.MediaRecorder === "function";

export function mountCapture(root, ctx) {
  let gone = false, timer = null, overview = null, info = null, shown = "", playing = null, recording = null, asking = false, elsewhere = null;
  const uploads = [], busy = {};

  const refreshSoon = () => refresh().catch(ctx.showError);
  const assign = async (take, change) => { await call("POST", api("/api/shoot/assign", ctx.key), { take, ...change }); elsewhere = null; shown = ""; await refresh(); };
  // One take plays at a time, from where it starts to where it ends.
  function play(take, into) {
    if (playing) { playing.pause(); playing.remove(); playing = null; }
    const video = /\.(mp4|mov|m4v|webm|mkv)$/i.test(take.file);
    playing = h(video ? "video" : "audio", { src: `/shoot/take/${take.id}?b=${encodeURIComponent(ctx.key)}#t=${take.start},${take.end}`, controls: true, autoplay: true, playsInline: true });
    into.append(playing);
  }

  // A file or a screen recording for one item is filed under it straight away: nothing to sort, nothing to place by hand.
  async function upload(item, blob) {
    busy[item.id] = "Adding…";
    paint();
    try {
      const target = item.scene ? `&scene=${encodeURIComponent(item.scene.id)}` : `&broll=${encodeURIComponent(item.shot.id)}`;
      const response = await fetch(api("/api/shoot/take", ctx.key, `&video=${encodeURIComponent(item.video.id)}${target}`), { method: "POST", headers: { "Content-Type": (blob.type || "video/mp4").split(";")[0] }, body: blob });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
    } finally { delete busy[item.id]; }
    shown = "";
    await refresh();
  }

  // The browser asks which window, tab or screen; the recording stops with Stop here or the browser's own Stop sharing.
  async function captureScreen(item) {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true });
    const type = TYPES.find((candidate) => MediaRecorder.isTypeSupported(candidate));
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : {});
    const chunks = [];
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      recording = null;
      const blob = new Blob(chunks, { type: recorder.mimeType || "video/webm" });
      // Leaving the page stops the recording; what was recorded is still sent.
      if (!blob.size) return paint();
      upload(item, blob).catch((error) => { ctx.showError(error); paint(); });
    };
    stream.getVideoTracks()[0]?.addEventListener("ended", () => { if (recorder.state !== "inactive") recorder.stop(); });
    recording = { id: item.id, stop: () => { if (recorder.state !== "inactive") recorder.stop(); } };
    recorder.start(1000);
    paint();
  }

  // Record opens the teleprompter on this item's line.
  function record(item) {
    const at = ctx.sheet.setups.flatMap((setup) => setup.items).findIndex((entry) => entry.key === `${item.video.id}/${item.scene.id}`);
    try { const prefs = JSON.parse(localStorage.getItem(PREFS)) ?? {}; localStorage.setItem(PREFS, JSON.stringify({ ...prefs, at: { ...prefs.at, [ctx.key]: Math.max(0, at) } })); } catch { /* a private window: it opens where it was */ }
    ctx.setView("teleprompter");
  }

  async function send(files) {
    for (const file of files) {
      const entry = { name: file.name, state: "sending" };
      uploads.push(entry);
      paint();
      try {
        const response = await fetch(api("/api/shoot/footage", ctx.key, `&name=${encodeURIComponent(file.name)}`), { method: "POST", body: file });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
        entry.state = "in the block";
      } catch (error) { entry.state = `not added: ${error.message}`; entry.failed = true; }
      if (gone) return;
      paint();
    }
  }
  async function sort() { await call("POST", api("/api/shoot/sort", ctx.key)); shown = ""; await refresh(); }

  // Everything to capture, in the order of the videos: each line to camera, then each B-roll shot the person films.
  function items() {
    return (info?.videos ?? []).flatMap((video) => {
      const report = info.report.videos.find((entry) => entry.id === video.id);
      return [
        ...video.scenes.map((scene) => {
          const chosen = report?.scenes.find((entry) => entry.id === scene.id)?.chosen ?? [];
          const takes = info.takes.filter((take) => take.status === "assigned" && take.video === video.id && take.scenes.includes(scene.id));
          return { id: `${video.id}/${scene.id}`, video, scene, takes, chosen, done: chosen.length > 0 };
        }),
        ...(video.broll ?? []).filter((shot) => (shot.source ?? "film") === "film").map((shot) => {
          const ids = info.report.broll.find((entry) => entry.video === video.id && entry.broll === shot.id)?.takes ?? [];
          return { id: `${video.id}/broll/${shot.id}`, video, shot, takes: info.takes.filter((take) => ids.includes(take.id)), chosen: ids, done: ids.length > 0 };
        })];
    });
  }

  // The takes of one item: play, use this one, retake, leave out.
  function takeRow(item, take, row) {
    const used = item.scene ? item.chosen.includes(take.id) : true;
    return h("div", { class: `take${used ? " used" : ""}` },
      h("button", { class: "btn quiet", type: "button", "aria-label": `Play take ${take.id}`, onclick: () => play(take, row) }, icon("play"), ` ${stamp(Math.max(0, take.end - take.start))}`),
      h("span", {}, take.heard ? `“${short(take.heard, 10)}”` : take.file.split("/").pop()),
      item.scene && item.takes.length > 1 ? h("button", { class: `btn mark${take.mark === "good" ? " on" : ""}`, type: "button", onclick: () => assign(take.id, { mark: take.mark === "good" ? null : "good" }).catch(ctx.showError) }, used ? "Used" : "Use this one") : null,
      h("button", { class: "btn quiet", type: "button", onclick: () => assign(take.id, { target: "none" }).catch(ctx.showError) }, "Leave out"));
  }

  function addFile(item, primary) {
    return h("label", { class: `btn${primary ? " primary" : " quiet"}` }, item.done ? "Replace file" : "Add file",
      h("input", { type: "file", hidden: true, accept: "video/*", onchange: (event) => { const file = event.target.files[0]; if (file) upload(item, file).catch((error) => { ctx.showError(error); paint(); }); } }));
  }

  function itemRow(item, index) {
    const screen = canCapture(), live = recording?.id === item.id;
    const how = busy[item.id] ?? (live ? "Recording your screen…" : item.scene ? "To camera" : screen ? "B-roll on your screen" : "Capture on your computer");
    const buttons = item.scene
      ? [h("button", { class: `btn${item.done ? " quiet" : " primary"}`, type: "button", onclick: () => record(item) }, item.done ? "Retake" : "Record"), addFile(item, false)]
      : live ? [h("button", { class: "btn primary rec", type: "button", onclick: () => recording.stop() }, "Stop")]
        : [screen ? h("button", { class: `btn${item.done ? " quiet" : " primary"}`, type: "button", disabled: Boolean(recording), onclick: () => captureScreen(item).catch((error) => { if (error.name !== "NotAllowedError") ctx.showError(error); }) }, item.done ? "Capture again" : "Capture screen") : null, addFile(item, !screen && !item.done)];
    const row = h("li", { class: `cap${item.done ? " done" : ""}${live ? " live" : ""}` },
      h("span", { class: "n" }, item.done ? icon("check") : String(index + 1)),
      h("div", { class: "what" }, h("b", {}, item.scene ? `“${short(item.scene.lines)}”` : item.shot.what), h("small", {}, how)),
      h("div", { class: "cap-actions" }, buttons.filter(Boolean)));
    if (item.takes.length) row.append(h("div", { class: "cap-takes" }, item.takes.map((take) => takeRow(item, take, row))));
    return row;
  }

  // Every place a take can go, by video.
  function chooser(take) {
    return h("select", { class: "picker", "aria-label": `Where take ${take.id} goes`, onchange: (event) => assign(take.id, { target: event.target.value }).catch(ctx.showError) },
      h("option", { value: "", disabled: true, selected: true }, "Choose where it goes"),
      info.videos.map((video) => h("optgroup", { label: `Video ${video.n} · ${video.title}` },
        video.scenes.map((scene, index) => h("option", { value: `${video.id}/${scene.id}` }, `Scene ${index + 1}: ${scene.lines.slice(0, 60)}`)),
        video.broll.map((request) => h("option", { value: `${video.id}/broll/${request.id}` }, `B-roll: ${request.what.slice(0, 60)}`)))));
  }
  // A take that could not be placed: what was heard, the best guess, somewhere else, or leave it out.
  function unplaced(take) {
    const guess = take.candidates?.[0], video = guess && info.videos.find((entry) => entry.id === guess.video);
    const best = !video ? null : guess.scene ? video.scenes.find((scene) => scene.id === guess.scene)?.lines : video.broll.find((request) => request.id === guess.broll)?.what;
    const row = h("li", { class: "cap loose" },
      h("span", { class: "n" }, "?"),
      h("div", { class: "what" },
        h("b", {}, take.heard ? `“${short(take.heard, 12)}”` : take.file.split("/").pop()),
        h("small", {}, `Not placed · ${take.why ?? "no match"}`)),
      h("div", { class: "cap-actions" },
        h("button", { class: "btn quiet", type: "button", "aria-label": `Play take ${take.id}`, onclick: () => play(take, row) }, icon("play"), " Play"),
        best ? h("button", { class: "btn primary", type: "button", title: best, onclick: () => assign(take.id, { target: guess.scene ? `${guess.video}/${guess.scene}` : `${guess.video}/broll/${guess.broll}` }).catch(ctx.showError) }, `Use for “${short(best, 4)}”`) : null,
        elsewhere === take.id ? chooser(take) : h("button", { class: "btn quiet", type: "button", onclick: () => { elsewhere = take.id; paint(); } }, "Somewhere else"),
        h("button", { class: "btn quiet", type: "button", onclick: () => assign(take.id, { target: "none" }).catch(ctx.showError) }, "Leave out")));
    return row;
  }

  function paint() {
    if (gone || !overview) return;
    if (!overview.counts) { root.replaceChildren(h("main", { class: "film" }, h("h1", {}, "Nothing to capture yet"), h("p", {}, h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("storyboard") }, "Open the storyboard")))); return; }
    const list = items(), done = list.filter((item) => item.done).length;
    const loose = (info?.takes ?? []).filter((take) => take.status === "ambiguous" || (take.status === "unmatched" && take.why !== "left out by hand"));
    ctx.setState(list.length ? `${done} of ${list.length} captured${loose.length ? ` · ${loose.length} not placed` : ""}` : "");
    const job = overview.job?.kind === "sort" ? overview.job : null;
    const drop = h("div", { class: "drop", ondragover: (event) => { event.preventDefault(); drop.classList.add("over"); }, ondragleave: () => drop.classList.remove("over"), ondrop: (event) => { event.preventDefault(); drop.classList.remove("over"); send([...event.dataTransfer.files]).catch(ctx.showError); } },
      h("div", {}, h("b", {}, "Filmed on another camera?"), h("span", { title: overview.footage }, " Drop the files here, then sort them."),
        uploads.length ? h("ul", {}, uploads.map((entry) => h("li", { class: entry.failed ? "bad" : "" }, `${entry.name}: ${entry.state}`))) : null),
      h("label", { class: "btn quiet" }, "Choose files", h("input", { type: "file", multiple: true, hidden: true, accept: "video/*,audio/*", onchange: (event) => send([...event.target.files]).catch(ctx.showError) })),
      // Footage can arrive after a sort: sorting stays one press away.
      h("button", { class: "btn", type: "button", disabled: Boolean(job?.running), onclick: () => sort().catch(ctx.showError) }, job?.running ? "Sorting…" : "Sort footage"));
    const { main, body: made } = makeControls(overview, ctx, { asking, ask: (value) => { asking = value; shown = ""; paint(); }, refresh: refreshSoon });
    const others = [drop,
      h("p", {}, "Or print the shot list, or open the cue cards and say the slate before each take."),
      h("div", { class: "pair" }, h("button", { class: "btn", type: "button", onclick: () => ctx.setView("cards") }, "Cue cards"), h("button", { class: "btn", type: "button", onclick: () => ctx.setView("sheet") }, "Shot list")),
      ...(!ctx.tailnet && overview.phone_films ? [h("p", {}, "Record on your phone: open this with Tailscale on."), phoneCode(overview.phone)] : []),
      !ctx.tailnet && !overview.phone_films && overview.tailscale_problem ? h("p", { class: "bad" }, overview.tailscale_problem) : null].filter(Boolean);
    const shared = made.find((part) => part.matches?.("details.more")), body = made.filter((part) => part !== shared);
    const extra = shared ?? more();
    extra.append(...others);
    root.replaceChildren(h("main", { class: "film" },
      h("h1", {}, "Capture"),
      h("p", { class: "lead" }, list.length ? `${done} of ${list.length} captured` : "Every video is faceless: nothing to capture."),
      h("ol", { class: "caps" }, list.map(itemRow), loose.map(unplaced)),
      job?.running ? h("p", { class: "running", role: "status" }, `Sorting… ${job.lines.at(-1) ?? ""}`) : job?.error ? h("p", { class: "bad", role: "alert" }, job.error.split("\n")[0])
        : job?.result ? h("p", { class: "sorted-line", role: "status" }, `Sorted: ${job.result.takes} ${job.result.takes === 1 ? "take" : "takes"} found, ${job.result.assigned} placed.`) : null,
      h("div", { class: "make-end" }, main, overview.make ? h("small", { class: overview.make.fits ? "fine" : "blocked" }, overview.make.line) : !main ? h("small", { class: "fine" }, overview.videos.every((video) => video.state === "made") ? "Every video has its draft." : loose.length ? "Place the takes above first." : "Capture the lines to camera first.") : null, ...body),
      // One More line for the page: the make's other ways, when there are any, then other cameras and the phone.
      extra));
  }

  async function refresh() {
    clearTimeout(timer);
    if (gone) return;
    if (document.visibilityState === "hidden") { timer = setTimeout(refreshSoon, IDLE_POLL_MS); return; }
    const [next, ledger] = await Promise.all([call("GET", api("/api/shoot/overview", ctx.key)), call("GET", api("/api/shoot/takes", ctx.key)).catch(() => null)]);
    if (gone) return;
    overview = next; info = ledger;
    ctx.setProgress?.(overview);
    // Drawn again only when something changed, so a take playing here, or a button in focus, is left alone. Takes kept on the phone arrive by themselves.
    const seen = JSON.stringify([info?.takes.map((take) => [take.id, take.mark, take.status, take.video, take.scenes, take.broll]), overview.job?.running, overview.job?.lines?.at(-1), overview.job?.result, overview.agent?.configured, overview.make && [overview.make.line, overview.make.fits], overview.next]);
    if (seen !== shown && !recording) { shown = seen; paint(); }
    timer = setTimeout(refreshSoon, overview.job?.running ? POLL_MS : IDLE_POLL_MS);
  }
  root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "Reading the block…")));
  refreshSoon();
  return () => { gone = true; clearTimeout(timer); recording?.stop(); if (playing) playing.pause(); };
}
