// The teleprompter: on the computer running the studio, read each scene's
// lines and record it with the browser's own camera. Space is the one main
// key: it starts a take, and pressed again keeps it and moves to the next
// scene, while the take is saved in the background. R does it again, P keeps
// a pickup and stays. A kept take is sent to the studio, which files it under
// its video and scene; nothing leaves the machine. The lines advance at a set
// pace or by hand: they do not follow the voice, because browsers recognise
// speech by sending the sound to a service.
import { h, icon } from "/static/dom.js";

const PREFS = "launchclip.shoot.teleprompter";
const TYPES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
const SIZE = { min: 28, max: 104, step: 6 }, PACE = { min: 90, max: 230, step: 10 };
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const wordCount = (text) => text.trim().split(/\s+/).filter(Boolean).length;
/** A scene's lines as the sentences read one at a time. */
export const sentencesOf = (lines) => String(lines).split(/\n+/).flatMap((line) => line.match(/[^.!?…]+[.!?…]+["”’)]*|[^.!?…]+$/g) ?? []).map((part) => part.trim()).filter(Boolean);

export function mountRecorder(root, ctx) {
  const { sheet } = ctx, blockKey = ctx.key;
  const scenes = sheet.setups.flatMap((setup, setupIndex) => setup.items.map((item) => ({ item, setup, setupIndex, sentences: sentencesOf(item.lines) })));
  const b = `b=${encodeURIComponent(blockKey)}`;
  let prefs = { size: 56, wpm: 150, mode: "timed", mirrorText: false, mirrorPreview: true, camera: "", microphone: "", at: {} };
  try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(PREFS)) }; } catch { /* first visit */ }
  const remember = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* a private window */ } };

  let at = Math.min(Number(prefs.at?.[blockKey]) || 0, Math.max(0, scenes.length - 1));
  let state = "off"; // off | idle | count | rec | done (after the last scene)
  let stream = null, recorder = null, chunks = [], takes = [], devices = { video: [], audio: [] };
  let line = 0, lineStarted = 0, started = 0, counting = 0, countTimer = null, frame = 0, meter = null, gone = false, message = null, afterStop = null, showDevices = false;
  const saves = []; // takes on their way to the block: {label, state: "saving" | "saved" | "failed", blob, target, mark, error}
  const ui = {};

  const scene = () => scenes[at];
  const kept = () => takes.filter((take) => take.status === "assigned" && take.video === scene().item.video_id && take.scenes.includes(scene().item.scene_id));
  const loadTakes = () => fetch(`/api/shoot/takes?${b}`).then((response) => (response.ok ? response.json() : null)).then((data) => { if (data) takes = data.takes; }, () => {});
  const broke = (error) => { message = `Something went wrong: ${error.message}`; paint(); };

  // The camera
  async function openCamera() {
    message = null;
    if (!navigator.mediaDevices?.getUserMedia) { message = "This browser cannot use a camera on this address. Open the studio at http://127.0.0.1 in Chrome, Edge, Firefox or Safari on this computer."; return paint(); }
    closeCamera();
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: prefs.camera ? { exact: prefs.camera } : undefined, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
        audio: { deviceId: prefs.microphone ? { exact: prefs.microphone } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });
    } catch (error) {
      // A camera unplugged since last time: fall back to whatever is there.
      if (error.name === "OverconstrainedError" && (prefs.camera || prefs.microphone)) { prefs.camera = ""; prefs.microphone = ""; remember(); return openCamera(); }
      message = error.name === "NotAllowedError" ? "The browser was not allowed to use the camera and microphone. Allow them for this page (the camera icon in the address bar), then press Space again."
        : error.name === "NotFoundError" ? "No camera or microphone was found. Plug one in, then press Space again."
          : error.name === "NotReadableError" ? "The camera is in use by another app. Close it there, then press Space again." : `The camera could not be opened (${error.message}).`;
      stream = null;
      state = "off";
      return paint();
    }
    if (gone) return closeCamera();
    const found = await navigator.mediaDevices.enumerateDevices();
    devices = { video: found.filter((device) => device.kind === "videoinput"), audio: found.filter((device) => device.kind === "audioinput") };
    const Context = window.AudioContext ?? window["webkitAudioContext"];
    if (Context && stream.getAudioTracks().length) {
      const context = new Context(), analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaStreamSource(stream).connect(analyser);
      meter = { context, analyser, data: new Uint8Array(analyser.fftSize) };
    }
    state = "idle";
    paint();
  }
  function closeCamera() {
    clearTimeout(countTimer);
    if (recorder && recorder.state !== "inactive") { recorder.ondataavailable = null; recorder.onstop = null; recorder.stop(); }
    recorder = null;
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    meter?.context.close().catch(() => {});
    meter = null;
  }

  // The lines: one sentence is the current one; it advances at the pace, or by hand.
  const secondsFor = (text) => Math.max(0.8, wordCount(text) / (prefs.wpm / 60));
  function setLine(next, { restart = true } = {}) {
    line = Math.max(0, Math.min(scene().sentences.length - 1, next));
    if (restart) lineStarted = performance.now();
    placeLines();
  }
  function placeLines() {
    if (!ui.lines) return;
    [...ui.lines.children].forEach((el, index) => { el.classList.toggle("now", index === line); el.classList.toggle("said", index < line); });
    const current = ui.lines.children[line];
    // The current sentence sits a third of the way down, where the eye rests nearest the lens.
    if (current) ui.lines.style.transform = `${prefs.mirrorText ? "scaleX(-1) " : ""}translateY(${Math.round(ui.stage.clientHeight * 0.3 - current.offsetTop)}px)`;
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (state === "rec") {
      if (prefs.mode === "timed" && line < scene().sentences.length - 1 && (now - lineStarted) / 1000 >= secondsFor(scene().sentences[line])) setLine(line + 1);
      if (ui.timer) ui.timer.textContent = `${clock((now - started) / 1000)} · about ${clock(scene().item.seconds)}`;
    }
    if (meter && ui.level) {
      meter.analyser.getByteTimeDomainData(meter.data);
      let peak = 0;
      for (const value of meter.data) peak = Math.max(peak, Math.abs(value - 128) / 128);
      ui.level.style.width = `${Math.min(100, Math.round(peak * 140))}%`;
      ui.level.classList.toggle("hot", peak > 0.95);
    }
  }

  // A take
  function record() {
    if (state !== "idle") return;
    message = null;
    setLine(0);
    state = "count";
    counting = 3;
    paint();
    const step = () => {
      if (state !== "count") return;
      if (counting > 1) { counting -= 1; ui.count.textContent = String(counting); countTimer = setTimeout(step, 750); return; }
      const type = TYPES.find((candidate) => window.MediaRecorder?.isTypeSupported(candidate));
      try { recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 192_000 }); } catch (error) { message = `This browser cannot record here (${error.message}).`; state = "idle"; return paint(); }
      chunks = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => { const blob = new Blob(chunks, { type: recorder.mimeType || type || "video/webm" }); chunks = []; const then = afterStop; afterStop = null; then?.(blob); };
      recorder.start(1000);
      started = lineStarted = performance.now();
      state = "rec";
      paint();
    };
    countTimer = setTimeout(step, 750);
  }
  // Stop the recorder and hand the take to `then`; while counting down there is no take yet.
  function stop(then) {
    if (state === "count") { clearTimeout(countTimer); state = "idle"; then(null); return; }
    if (state !== "rec") return;
    afterStop = then;
    state = "idle";
    recorder.stop();
  }
  // Keep the take: it is saved while the person carries on.
  function save(blob, mark) {
    const { item } = scene();
    const entry = { label: `Video ${item.video} · scene ${item.scene}${mark === "pickup" ? " · pickup" : ""}`, state: "saving", blob, mark, target: `video=${encodeURIComponent(item.video_id)}&scene=${encodeURIComponent(item.scene_id)}` };
    saves.unshift(entry);
    send(entry);
  }
  async function send(entry) {
    entry.state = "saving";
    entry.error = null;
    paintSaves();
    try {
      const response = await fetch(`/api/shoot/take?${b}&${entry.target}${entry.mark ? `&mark=${entry.mark}` : ""}`, { method: "POST", headers: { "Content-Type": entry.blob.type.split(";")[0] }, body: entry.blob });
      const saved = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(saved.error ?? `the server answered ${response.status}`);
      entry.state = "saved";
      entry.seconds = saved.end;
      entry.blob = null;
      await loadTakes();
    } catch (error) {
      // The take is still held here: it can be sent again once the problem is fixed.
      entry.state = "failed";
      entry.error = error.message;
    }
    if (!gone) { paintSaves(); paintKept(); }
  }

  // The three things to do with a take, and the one before there is a take.
  function main() {
    if (state === "off") return openCamera().catch(broke);
    if (state === "idle") return record();
    if (state === "count") return stop(() => paint());
    if (state === "rec") return stop((blob) => { if (blob) save(blob, "good"); if (at < scenes.length - 1) go(at + 1); else { state = "done"; paint(); } });
  }
  function redo() {
    if (state === "rec" || state === "count") stop(() => { paint(); record(); });
  }
  function pickup() {
    if (state === "rec") stop((blob) => { if (blob) save(blob, "pickup"); paint(); });
  }
  function go(next, { then = null } = {}) {
    if (state === "rec" || state === "count") return;
    if (state === "done") state = stream ? "idle" : "off";
    at = Math.max(0, Math.min(scenes.length - 1, next));
    prefs.at = { ...prefs.at, [blockKey]: at };
    remember();
    line = 0;
    paint();
    then?.();
  }
  async function remove(take) {
    const response = await fetch(`/api/shoot/take/${take.id}?${b}`, { method: "DELETE" });
    if (!response.ok) message = (await response.json().catch(() => ({}))).error ?? "The take could not be removed.";
    await loadTakes();
    paint();
  }
  const adjust = (key, by, range) => { prefs[key] = Math.max(range.min, Math.min(range.max, prefs[key] + by)); remember(); if (key === "size") { ui.lines.style.fontSize = `min(${prefs.size}px, 9vw)`; placeLines(); } paintSettings(); };

  function paintSaves() {
    if (!ui.saves) return;
    ui.saves.replaceChildren(...saves.slice(0, 4).map((entry) => h("div", { class: `save ${entry.state}` },
      h("span", {}, entry.label), h("b", {}, entry.state === "saving" ? "saving…" : entry.state === "saved" ? `saved · ${clock(entry.seconds ?? 0)}` : "not saved"),
      entry.state === "failed" ? [h("small", {}, entry.error), h("button", { class: "btn quiet", type: "button", onclick: () => send(entry) }, "Try again")] : null)));
  }
  function paintKept() {
    if (!ui.kept) return;
    const mine = kept();
    ui.kept.replaceChildren(h("small", {}, mine.length ? `Takes of this scene · ${mine.length}` : "No take of this scene yet"),
      ...mine.map((take, index) => h("div", { class: "row" }, h("span", {}, `Take ${index + 1} · ${clock(take.end - take.start)}${take.mark ? ` · ${take.mark}` : ""}${take.source === "studio" ? "" : ` · from footage (${take.file.split("/").pop()})`}`), take.source === "studio" ? h("button", { class: "btn quiet", type: "button", disabled: state === "rec" || state === "count", onclick: () => remove(take).catch(broke) }, "Remove") : null)));
  }
  function paintSettings() {
    if (!ui.settings) return;
    const stepper = (label, value, less, more, keys) => h("div", { class: "set" }, h("small", {}, label), h("div", { class: "stepper" }, h("button", { class: "btn", type: "button", "aria-label": `${label}: less`, onclick: less }, "−"), h("b", {}, value), h("button", { class: "btn", type: "button", "aria-label": `${label}: more`, onclick: more }, "+")), h("span", { class: "keys" }, keys.map((key) => h("kbd", {}, key))));
    const pickDevice = (label, key, list) => h("label", { class: "set" }, h("small", {}, label), h("select", { class: "picker", disabled: state !== "idle", onchange: (event) => { prefs[key] = event.target.value; remember(); openCamera().catch(broke); } },
      list.map((device, index) => h("option", { value: device.deviceId, selected: (prefs[key] || stream?.[key === "camera" ? "getVideoTracks" : "getAudioTracks"]()[0]?.getSettings().deviceId) === device.deviceId }, device.label || `${label} ${index + 1}`))));
    ui.settings.replaceChildren(...[
      stepper("Speed", `${prefs.wpm} wpm`, () => adjust("wpm", -PACE.step, PACE), () => adjust("wpm", PACE.step, PACE), ["[", "]"]),
      stepper("Text", `${prefs.size}`, () => adjust("size", -SIZE.step, SIZE), () => adjust("size", SIZE.step, SIZE), ["−", "+"]),
      h("div", { class: "set" }, h("small", {}, "Lines move"), h("div", { class: "chips" }, ["timed", "manual"].map((mode) => h("button", { class: `chip${prefs.mode === mode ? " on" : ""}`, type: "button", onclick: () => { prefs.mode = mode; remember(); paintSettings(); } }, mode === "timed" ? "At the speed" : "By hand")), h("span", { class: "keys" }, h("kbd", {}, "↑"), h("kbd", {}, "↓")))),
      h("label", { class: "set check" }, h("input", { type: "checkbox", checked: prefs.mirrorText, onchange: (event) => { prefs.mirrorText = event.target.checked; remember(); placeLines(); } }), h("span", {}, "Mirror the text (for a glass in front of the lens)")),
      h("label", { class: "set check" }, h("input", { type: "checkbox", checked: prefs.mirrorPreview, onchange: (event) => { prefs.mirrorPreview = event.target.checked; remember(); ui.cam?.classList.toggle("mirror", prefs.mirrorPreview); } }), h("span", {}, "Mirror the preview (the recording never is)")),
      stream ? h("button", { class: "btn quiet", type: "button", onclick: () => { showDevices = !showDevices; paintSettings(); } }, showDevices ? "Hide camera and microphone" : "Camera and microphone") : null,
      stream && showDevices ? [pickDevice("Camera", "camera", devices.video), pickDevice("Microphone", "microphone", devices.audio)] : null].flat().filter(Boolean));
  }

  function paint() {
    if (gone) return;
    if (!scenes.length) { root.replaceChildren(h("main", { class: "tp" }, h("div", { class: "tp-none" }, h("h1", {}, "Nothing to film"), h("p", {}, "Every video of this block is faceless."), h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("overview") }, "Back to the block")))); return; }
    const { item, setup, sentences } = scene();
    const live = state === "rec", busy = live || state === "count";
    const back = h("a", { class: "tp-back", href: "?view=film", onclick: (event) => { event.preventDefault(); if (!busy) ctx.setView("film"); } }, `← ${sheet.title}`);
    ui.timer = h("b", {}, "");
    const status = live ? h("span", { class: "rec" }, h("i"), "REC ", ui.timer) : state === "count" ? h("span", { class: "rec soon" }, "Starting…") : state === "off" ? h("span", { class: "rec off" }, "Camera off") : h("span", { class: "rec off" }, "Ready");
    const top = h("header", { class: "tp-top" }, back, h("b", {}, "Teleprompter"), h("span", {}, `Scene ${at + 1} of ${scenes.length}`), status,
      h("div", { class: "progress", role: "presentation" }, scenes.map((entry, index) => h("i", { class: [index === at ? "on" : "", takes.some((take) => take.status === "assigned" && take.video === entry.item.video_id && take.scenes.includes(entry.item.scene_id)) ? "done" : ""].join(" ") }))));

    ui.lines = h("div", { class: "tp-lines", style: { fontSize: `min(${prefs.size}px, 9vw)` } }, sentences.map((text) => h("p", {}, text)));
    ui.count = h("div", { class: "tp-count", hidden: state !== "count" }, String(counting));
    ui.stage = h("div", { class: `tp-stage ${state}` },
      h("div", { class: "tp-where" }, `Video ${item.video} · ${item.title} · ${setup.where}`),
      state === "done" ? h("div", { class: "tp-done" }, h("h1", {}, "That was the last scene"), h("p", {}, "Every take you kept is in the block. Check them, or go back over a scene."), h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("takes") }, "See the takes")) : ui.lines,
      ui.count,
      message ? h("p", { class: "tp-message", role: "alert" }, message) : null);

    const mainLabel = state === "off" ? "Turn on the camera" : state === "idle" ? (kept().length ? "Record another take" : "Record") : state === "count" ? "Cancel" : at < scenes.length - 1 ? "Keep take, next scene" : "Keep take, finish";
    const buttons = h("div", { class: "tp-buttons" },
      h("button", { class: "btn", type: "button", disabled: !busy, onclick: redo }, "Redo ", h("kbd", {}, "R")),
      h("button", { class: `btn primary${live ? " live" : ""}`, type: "button", disabled: state === "done", onclick: main }, state === "off" ? icon("camera") : null, ` ${mainLabel} `, h("kbd", {}, "Space")),
      h("button", { class: "btn", type: "button", disabled: !live, title: "Keep this as a part said again, and stay on the scene", onclick: pickup }, "Pickup ", h("kbd", {}, "P")));

    ui.cam = h("video", { class: `cam${prefs.mirrorPreview ? " mirror" : ""}`, autoplay: true, muted: true, playsInline: true });
    if (stream) ui.cam.srcObject = stream;
    // The part of the picture a tall video keeps: stay inside it.
    const guide = stream && sheet.aspect !== "16:9" ? h("i", { class: `guide${sheet.aspect === "1:1" ? " square" : ""}` }, h("small", {}, sheet.aspect === "1:1" ? "1:1" : "9:16")) : null;
    ui.level = h("i", {});
    ui.kept = h("div", { class: "tp-kept" });
    ui.saves = h("div", { class: "tp-saves" });
    ui.settings = h("div", { class: "tp-settings" });
    const side = h("aside", { class: "tp-side" },
      h("div", { class: "tp-preview" }, stream ? [ui.cam, guide] : h("div", { class: "off" }, "The camera preview appears here.", h("small", {}, "It asks for your camera and microphone when you press Space.")), stream ? h("small", { class: "cap" }, guide ? `Camera preview · ${sheet.aspect === "1:1" ? "1:1" : "9:16"} guide` : "Camera preview") : null),
      stream ? h("div", { class: "level", title: "Microphone level" }, ui.level) : null,
      h("dl", {}, h("dt", {}, "How"), h("dd", {}, item.cue), h("dt", {}, "Frame"), h("dd", {}, `${item.shot}, ${item.framing}`)),
      ui.settings, ui.kept, ui.saves,
      h("p", { class: "tp-foot" }, "Takes are saved in this block's folder on this computer. Nothing is uploaded."));

    const nav = h("div", { class: "tp-nav" }, h("button", { class: "btn quiet", type: "button", disabled: busy || at === 0, onclick: () => go(at - 1) }, h("kbd", {}, "←"), " Previous scene"), h("button", { class: "btn quiet", type: "button", disabled: busy || at === scenes.length - 1, onclick: () => go(at + 1) }, "Next scene ", h("kbd", {}, "→")));
    root.replaceChildren(h("main", { class: "tp" }, top, h("div", { class: "tp-body" }, h("div", { class: "tp-main" }, ui.stage, buttons, nav), side)));
    paintSettings();
    paintKept();
    paintSaves();
    placeLines();
  }

  const keys = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
    const key = event.key;
    if (key === " " || key === "Enter") { event.preventDefault(); if (event.target.tagName === "BUTTON") event.target.blur(); main(); }
    else if (key === "r" || key === "R") redo();
    else if (key === "p" || key === "P") pickup();
    else if (key === "Escape" && (state === "rec" || state === "count")) stop(() => paint());
    else if (key === "ArrowDown") { event.preventDefault(); setLine(line + 1); }
    else if (key === "ArrowUp") { event.preventDefault(); setLine(line - 1); }
    else if (key === "ArrowRight") go(at + 1);
    else if (key === "ArrowLeft") go(at - 1);
    else if (key === "]") adjust("wpm", PACE.step, PACE);
    else if (key === "[") adjust("wpm", -PACE.step, PACE);
    else if (key === "+" || key === "=") adjust("size", SIZE.step, SIZE);
    else if (key === "-" || key === "_") adjust("size", -SIZE.step, SIZE);
  };
  // A take being recorded or still being saved would be lost with the page: ask first.
  const leaving = (event) => { if (state === "rec" || saves.some((entry) => entry.state !== "saved")) { event.preventDefault(); event.returnValue = ""; } };
  const resized = () => placeLines();
  addEventListener("keydown", keys);
  addEventListener("beforeunload", leaving);
  addEventListener("resize", resized);
  frame = requestAnimationFrame(tick);
  loadTakes().then(paint, paint);

  return () => {
    gone = true;
    removeEventListener("keydown", keys);
    removeEventListener("beforeunload", leaving);
    removeEventListener("resize", resized);
    cancelAnimationFrame(frame);
    closeCamera();
  };
}
