// The teleprompter: on the computer running the studio, read each scene's
// lines and record it with the browser's own camera. Space is the one main
// key: it starts a take, and pressed again keeps it and moves to the next
// scene, while the take is saved in the background. R does it again, P keeps
// a pickup and stays. A kept take is sent to the studio, which files it under
// its video and scene; nothing leaves the machine. The lines advance at a set
// pace or by hand: they do not follow the voice, because browsers recognise
// speech by sending the sound to a service.
import { h, icon } from "/static/dom.js";
import { DEFAULT_PREFS, PACE, SIZE, keyAction, pictureRects, readPrefs, screenPassFor, sizePercent, uploadRetryDelay } from "/static/teleprompter-logic.js";

const PREFS = "launchclip.shoot.teleprompter";
const TYPES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const wordCount = (text) => text.trim().split(/\s+/).filter(Boolean).length;
/** A scene's lines as the sentences read one at a time. */
export const sentencesOf = (lines) => String(lines).split(/\n+/).flatMap((line) => line.match(/[^.!?…]+[.!?…]+["”’)]*|[^.!?…]+$/g) ?? []).map((part) => part.trim()).filter(Boolean);

export function mountRecorder(root, ctx) {
  const { sheet } = ctx, blockKey = ctx.key;
  const every = sheet.setups.flatMap((setup, setupIndex) => setup.items.map((item) => ({ item, setup, setupIndex, sentences: sentencesOf(item.lines) })));
  // Add your voice (?voice=<video>/<scene>, or ?voice=all): the teleprompter with the scene's screen recording playing under the
  // lines, muted, as the guide. Its scenes are those with a screen recorded; the voice is that recording's camera, lined up by
  // the playback clock, as on the computer.
  const voiceAt = new URLSearchParams(location.search).get("voice");
  let scenes = voiceAt ? [] : every;
  const b = `b=${encodeURIComponent(blockKey)}`;
  let stored = null;
  try { stored = localStorage.getItem(PREFS); } catch { /* a private window */ }
  const prefs = readPrefs(stored);
  const remember = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* a private window */ } };

  let at = Math.min(Number(prefs.at?.[blockKey]) || 0, Math.max(0, scenes.length - 1));
  let state = "off"; // off | idle | count | rec | done (after the last scene)
  let stream = null, recorder = null, takes = [], devices = { video: [], audio: [] };
  let recAt = 0, playAt = 0;
  let line = 0, lineStarted = 0, started = 0, counting = 0, countTimer = null, frame = 0, meter = null, gone = false, message = null, afterStop = null;
  const saves = []; // takes on their way to the block: {label, state: "saving" | "saved" | "failed", blob, target, mark, error}
  const ui = {};

  const scene = () => scenes[at];
  const kept = () => takes.filter((take) => take.status === "assigned" && take.video === scene().item.video_id && take.scenes.includes(scene().item.scene_id));
  const loadTakes = () => fetch(`/api/shoot/takes?${b}`).then((response) => (response.ok ? response.json() : null)).then((data) => { if (data) { takes = data.takes; voiceScenes(); } }, () => {});
  const passOf = (entry) => (entry ? screenPassFor(takes, entry.item.video_id, entry.item.scene_id) : null);
  // The scenes with a screen to talk over, once the takes are known; the one asked for first.
  let placed = false;
  function voiceScenes() {
    if (!voiceAt || state === "rec" || state === "count") return;
    const current = scenes[at];
    scenes = every.filter((entry) => passOf(entry));
    const wanted = placed ? scenes.indexOf(current) : scenes.findIndex((entry) => `${entry.item.video_id}/${entry.item.scene_id}` === voiceAt);
    at = Math.max(0, wanted);
    placed = true;
  }
  const broke = (error) => { message = `Something went wrong: ${error.message}`; paint(); };

  let awake = null, hiddenInTake = false;
  async function keepAwake(on) {
    try {
      if (on && !awake && document.visibilityState === "visible") { awake = (await navigator.wakeLock?.request("screen")) ?? null; awake?.addEventListener("release", () => { awake = null; }); }
      else if (!on && awake) await awake.release();
    } catch { /* not allowed here: the screen keeps its own timer */ }
  }

  // The camera
  async function openCamera() {
    message = null;
    if (!navigator.mediaDevices?.getUserMedia) { message = "This browser cannot use a camera on this address. On the computer, open the studio at http://127.0.0.1 in Chrome, Edge, Firefox or Safari; on a phone, open the https address the Film page shows when the studio is started with --tailscale."; return paint(); }
    closeCamera();
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: prefs.camera ? { exact: prefs.camera } : undefined, facingMode: prefs.camera ? undefined : "user", width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
        audio: { deviceId: prefs.microphone ? { exact: prefs.microphone } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });
    } catch (error) {
      // A camera unplugged since last time: fall back to whatever is there.
      if (error.name === "OverconstrainedError" && (prefs.camera || prefs.microphone)) { prefs.camera = ""; prefs.microphone = ""; remember(); return openCamera(); }
      message = error.name === "NotAllowedError" ? "The browser was not allowed to use the camera and microphone. Allow them for this page (the camera icon in the address bar), then try again."
        : error.name === "NotFoundError" ? "No camera or microphone was found. Plug one in, then try again."
          : error.name === "NotReadableError" ? "The camera is in use by another app. Close it there, then try again." : `The camera could not be opened (${error.message}).`;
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
    keepAwake(true);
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
  function placeLines({ instant = false } = {}) {
    if (!ui.lines) return;
    // Lines that were just drawn again are put where they were, not slid there from the top.
    if (instant) ui.lines.style.transition = "none";
    [...ui.lines.children].forEach((el, index) => { el.classList.toggle("now", index === line); el.classList.toggle("said", index < line); });
    const current = ui.lines.children[line];
    // The current sentence sits at the top, by the lens, so the eyes reading it look almost into the camera.
    if (current) ui.lines.style.transform = `${prefs.mirrorText ? "scaleX(-1) " : ""}translateY(${Math.round(Math.min(ui.stage.clientHeight * 0.06, 32) - current.offsetTop)}px)`;
    if (instant) { void ui.lines.offsetHeight; ui.lines.style.transition = ""; }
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
      // This recording's own pieces and recorder: a later one never mixes into them.
      const mine = [], own = recorder;
      own.ondataavailable = (event) => { if (event.data.size) mine.push(event.data); };
      own.onstop = () => { const blob = new Blob(mine, { type: own.mimeType || type || "video/webm" }); const then = afterStop; afterStop = null; then?.(blob); };
      recAt = playAt = 0;
      recorder.onstart = () => { recAt = performance.now(); if (voiceAt) { screenEl.currentTime = 0; screenEl.play().catch(() => {}); } };
      recorder.start(1000);
      started = lineStarted = performance.now();
      state = "rec";
      paint();
    };
    countTimer = setTimeout(step, 750);
  }
  // Stop the recorder and hand the take to `then`; while counting down there is no take yet.
  function stop(then) {
    screenEl.pause();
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
    // A voice is the screen recording's camera: where in the screen it starts (negative: the camera started first).
    const pass = voiceAt ? passOf(scene()) : null;
    if (pass) Object.assign(entry, { label: `${entry.label} · voice`, url: `/api/shoot/take/${encodeURIComponent(pass.id)}/camera?${b}&offset=${(recAt && playAt ? (recAt - playAt) / 1000 : 0).toFixed(3)}` });
    saves.unshift(entry);
    send(entry);
  }
  // The take goes to the studio in the background, with how far it has got; one that does not arrive is tried again by itself, then offered by hand.
  const upload = (entry) => new Promise((resolve, reject) => {
    const call = new XMLHttpRequest();
    call.open("POST", entry.url ?? `/api/shoot/take?${b}&${entry.target}${entry.mark ? `&mark=${entry.mark}` : ""}`);
    call.setRequestHeader("Content-Type", entry.blob.type.split(";")[0]);
    call.upload.onprogress = (event) => { if (event.lengthComputable) { entry.sent = event.loaded / event.total; paintSaving(); } };
    call.onload = () => { let answer = {}; try { answer = JSON.parse(call.responseText); } catch { /* not ours */ } resolve({ status: call.status, answer }); };
    call.onerror = call.ontimeout = () => reject(new Error("the studio could not be reached"));
    call.send(entry.blob);
  });
  async function send(entry, attempt = 0) {
    entry.state = "saving";
    entry.error = null;
    entry.sent = 0;
    paintSaves();
    let status = null;
    try {
      const { status: answered, answer } = await upload(entry);
      status = answered;
      if (status < 200 || status >= 300) throw new Error(answer.error ?? `the server answered ${status}`);
      entry.state = "saved";
      entry.seconds = answer.end;
      entry.blob = null;
      await loadTakes();
    } catch (error) {
      // The take is still held here: it is sent again by itself while that can help, and by hand after that.
      const wait = gone ? null : uploadRetryDelay(attempt, status);
      entry.error = error.message;
      entry.state = wait === null ? "failed" : "waiting";
      if (wait !== null) setTimeout(() => { if (!gone && entry.state === "waiting") send(entry, attempt + 1); }, wait);
    }
    if (!gone) { paintSaves(); paintKept(); }
  }
  // Whether a take is still on its way, said where it is always in view.
  function paintSaving() {
    if (!ui.saving) return;
    const unsaved = saves.filter((entry) => entry.state !== "saved"), failed = unsaved.some((entry) => entry.state === "failed"), going = unsaved.find((entry) => entry.state === "saving");
    ui.saving.hidden = !unsaved.length;
    ui.saving.className = `tp-saving${failed ? " failed" : ""}`;
    ui.saving.textContent = failed ? "A take was not saved: open Settings" : going ? `saving… ${Math.round((going.sent ?? 0) * 100)}%` : "not sent yet: trying again…";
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
    if (state === "rec" && !voiceAt) stop((blob) => { if (blob) save(blob, "pickup"); paint(); });
  }
  function go(next, { then = null } = {}) {
    if (state === "rec" || state === "count") return;
    if (state === "done") state = stream ? "idle" : "off";
    at = Math.max(0, Math.min(scenes.length - 1, next));
    // The voice's scenes are a few of the block's: where the teleprompter was is kept apart from them.
    if (!voiceAt) { prefs.at = { ...prefs.at, [blockKey]: at }; remember(); }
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
  const adjust = (key, by, range) => { prefs[key] = Math.max(range.min, Math.min(range.max, prefs[key] + by)); remember(); paint(); };

  function paintSaves() {
    paintSaving();
    if (!ui.saves) return;
    ui.saves.replaceChildren(...saves.slice(0, 4).map((entry) => h("div", { class: `save ${entry.state}` },
      h("span", {}, entry.label), h("b", {}, entry.state === "saving" ? "saving…" : entry.state === "waiting" ? "trying again…" : entry.state === "saved" ? `saved · ${clock(entry.seconds ?? 0)}` : "not saved"),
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
    const keysOf = (keys) => h("span", { class: "keys" }, keys.map((key) => h("kbd", {}, key)));
    const stepper = (label, value, less, more, keys) => h("div", { class: "set" }, h("small", {}, label), h("div", { class: "stepper" }, h("button", { class: "btn", type: "button", "aria-label": `${label}: less`, onclick: less }, "−"), h("b", {}, value), h("button", { class: "btn", type: "button", "aria-label": `${label}: more`, onclick: more }, "+")), keysOf(keys));
    const choice = (label, options, current, pick, key) => h("div", { class: "set" }, h("small", {}, label), h("div", { class: "chips" }, options.map(([value, text]) => h("button", { class: `chip${current === value ? " on" : ""}`, type: "button", "aria-pressed": String(current === value), onclick: () => pick(value) }, text))), keysOf([key]));
    const pickDevice = (label, key, list) => h("label", { class: "set" }, h("small", {}, label), h("select", { class: "picker", disabled: state !== "idle", onchange: (event) => { prefs[key] = event.target.value; event.target.blur(); remember(); openCamera().catch(broke); } },
      list.map((device, index) => h("option", { value: device.deviceId, selected: (prefs[key] || stream?.[key === "camera" ? "getVideoTracks" : "getAudioTracks"]()[0]?.getSettings().deviceId) === device.deviceId }, device.label || `${label} ${index + 1}`))));
    ui.settings.replaceChildren(...[
      stepper("Speed", `${prefs.wpm} wpm`, () => act("slower"), () => act("faster"), ["[", "]"]),
      stepper("Text", `${sizePercent(prefs.size)}%`, () => act("smaller"), () => act("larger"), ["−", "+"]),
      choice("Lines move", [["timed", "At the speed"], ["manual", "By hand"]], prefs.mode, (value) => set("mode", value), "T"),
      choice("Behind the text", [["picture", "The picture"], ["black", "Plain black"]], prefs.backdrop, (value) => set("backdrop", value), "B"),
      choice("Text", [[false, "Normal"], [true, "Mirrored"]], prefs.mirrorText, (value) => set("mirrorText", value), "M"),
      choice("Picture", [[true, "Mirrored"], [false, "As filmed"]], prefs.mirrorPreview, (value) => set("mirrorPreview", value), "V"),
      h("p", { class: "tp-hint" }, "Mirrored text is for a glass in front of the lens; plain black keeps a bright room from washing the words out on it. The recording is never mirrored. By hand, the lines move with the arrow keys or a tap on them."),
      stream ? pickDevice("Camera", "camera", devices.video) : null,
      stream ? pickDevice("Microphone", "microphone", devices.audio) : null].filter(Boolean));
  }

  // The view is built once and kept: the camera's picture is its background, and a video element that leaves the page stops.
  const cam = h("video", { class: "tp-cam", autoplay: true, muted: true, playsInline: true });
  // Add your voice: the screen recording, small under the lines; it holds its last frame if the voice runs on.
  const screenEl = h("video", { class: "tp-screen", muted: true, playsInline: true, preload: "auto" });
  screenEl.addEventListener("playing", () => { if (!playAt) playAt = performance.now(); });
  const guideEl = h("i", { class: "tp-guide", hidden: true }, h("small", {}));
  const over = h("div", { class: "tp-over" });
  const view = h("main", { class: "tp" }, cam, h("i", { class: "tp-scrim" }), guideEl, over);
  let peekTimer = null;
  const aspect = sheet.aspect ?? "9:16";
  const touch = matchMedia("(pointer: coarse)").matches;

  // The picture is placed so the part that is kept fills the window, whatever its shape, and the guide marks that part.
  function placeGuide() {
    // A phone shows its whole picture, which is what it records: the size it reports can be the sensor's, sideways.
    cam.classList.toggle("whole", touch);
    if (touch) { cam.removeAttribute("style"); guideEl.hidden = true; return; }
    const { picture, guide } = stream ? pictureRects({ width: view.clientWidth, height: view.clientHeight }, { width: cam.videoWidth, height: cam.videoHeight }, aspect) : { picture: null, guide: null };
    if (picture) Object.assign(cam.style, { left: `${picture.left}px`, top: `${picture.top}px`, width: `${picture.width}px`, height: `${picture.height}px` });
    guideEl.hidden = !guide || prefs.backdrop !== "picture";
    if (!guide) return;
    Object.assign(guideEl.style, { left: `${guide.left}px`, top: `${guide.top}px`, width: `${guide.width}px`, height: `${guide.height}px` });
    guideEl.firstChild.textContent = `${aspect} is kept`;
  }
  cam.addEventListener("loadedmetadata", placeGuide);
  cam.addEventListener("resize", placeGuide);
  // In the clean view the controls come back while the mouse moves, and go again when it rests.
  const peek = () => { if (!prefs.clean) return; view.classList.add("peek"); clearTimeout(peekTimer); peekTimer = setTimeout(() => view.classList.remove("peek"), 2500); };
  view.addEventListener("mousemove", peek);
  view.addEventListener("touchstart", peek, { passive: true });

  function set(key, value) { prefs[key] = value; remember(); paint(); }
  /** Everything a key or a button can ask for goes through here, so both do exactly the same. */
  function act(action) {
    if (action === "main") return main();
    if (action === "redo") return redo();
    if (action === "pickup") return pickup();
    // A voice is kept on Stop, as on the computer: Esc saves and stops.
    if (action === "stop") return stop((blob) => { if (blob && voiceAt) save(blob, "good"); paint(); });
    if (action === "clean") { view.classList.remove("peek"); return set("clean", !prefs.clean); }
    if (action === "fullscreen") return document.fullscreenElement ? document.exitFullscreen() : view.requestFullscreen?.().catch(() => { message = "This browser did not allow full screen for this window."; paint(); });
    if (action === "panel") return set("panel", !prefs.panel);
    if (action === "backdrop") return set("backdrop", prefs.backdrop === "black" ? "picture" : "black");
    if (action === "mirrorText") return set("mirrorText", !prefs.mirrorText);
    if (action === "mirrorPreview") return set("mirrorPreview", !prefs.mirrorPreview);
    if (action === "mode") return set("mode", prefs.mode === "timed" ? "manual" : "timed");
    if (action === "lineDown") return setLine(line + 1);
    if (action === "lineUp") return setLine(line - 1);
    if (action === "nextScene") return go(at + 1);
    if (action === "previousScene") return go(at - 1);
    if (action === "faster") return adjust("wpm", PACE.step, PACE);
    if (action === "slower") return adjust("wpm", -PACE.step, PACE);
    if (action === "larger") return adjust("size", SIZE.step, SIZE);
    if (action === "smaller") return adjust("size", -SIZE.step, SIZE);
  }

  function paint() {
    if (gone) return;
    if (!scenes.length && voiceAt) { root.replaceChildren(h("main", { class: "tp" }, h("div", { class: "tp-none" }, h("h1", {}, "No screen to add a voice to"), h("p", {}, "Record the scene's screen first, on the computer: its card's step ① Record the screen."), h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("storyboard") }, "Back to the storyboard")))); return; }
    if (!scenes.length) { root.replaceChildren(h("main", { class: "tp" }, h("div", { class: "tp-none" }, h("h1", {}, "Nothing to film"), h("p", {}, "Every video of this block is faceless."), h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView("overview") }, "Back to the block")))); return; }
    const { item, setup, sentences } = scene();
    const live = state === "rec", busy = live || state === "count";
    if (view.parentNode !== root) root.replaceChildren(view);
    if (cam.srcObject !== stream) cam.srcObject = stream;
    cam.classList.toggle("mirror", prefs.mirrorPreview);
    view.className = `tp ${state}${prefs.clean ? " clean" : ""}${prefs.panel ? " open" : ""}${prefs.backdrop === "black" || !stream ? " black" : ""}${view.classList.contains("peek") ? " peek" : ""}`;
    placeGuide();

    const back = h("a", { class: "tp-back", href: "?view=storyboard", onclick: (event) => { event.preventDefault(); if (!busy) ctx.setView("storyboard"); } }, `← ${sheet.title}`);
    const pass = voiceAt ? passOf(scene()) : null;
    if (pass && screenEl.dataset.take !== pass.id) { screenEl.dataset.take = pass.id; screenEl.src = `/shoot/take/${encodeURIComponent(pass.id)}?${b}#t=0.1`; }
    view.classList.toggle("voice", Boolean(pass));
    const top = h("header", { class: "tp-top" }, back, h("b", {}, pass ? "Add your voice" : "Teleprompter"),
      h("span", { class: "tp-tools" },
        h("button", { class: "btn quiet", type: "button", title: "Only the picture, the lines and the recording state; move the mouse to bring the controls back", onclick: () => act("clean") }, "Clean view ", h("kbd", {}, "F")),
        document.fullscreenEnabled ? h("button", { class: "btn quiet", type: "button", onclick: () => act("fullscreen") }, document.fullscreenElement ? "Leave full screen " : "Full screen ", h("kbd", {}, "⇧F")) : null,
        h("button", { class: "btn quiet", type: "button", "aria-expanded": String(prefs.panel), onclick: () => act("panel") }, prefs.panel ? "Hide settings " : "Settings ", h("kbd", {}, "S"))));

    // Always on screen, in every view: whether it is recording, which scene, and whether a take is still on its way to disk.
    ui.timer = h("b", {}, "");
    ui.saving = h("span", { class: "tp-saving", hidden: true });
    const status = h("div", { class: "tp-status" },
      live ? h("span", { class: "rec" }, h("i"), "REC ", ui.timer) : state === "count" ? h("span", { class: "rec soon" }, "Starting…") : h("span", { class: "rec off" }, state === "off" ? "Camera off" : "Ready"),
      h("span", { class: "tp-scene" }, `Scene ${at + 1} of ${scenes.length}`),
      h("div", { class: "progress", role: "presentation" }, scenes.map((entry, index) => h("i", { class: [index === at ? "on" : "", takes.some((take) => take.status === "assigned" && take.video === entry.item.video_id && take.scenes.includes(entry.item.scene_id)) ? "done" : ""].join(" ") }))),
      ui.saving,
      prefs.clean ? h("span", { class: "tp-clean-hint" }, touch ? "Tap for the controls" : "Move the mouse, or press F, for the controls") : null);

    ui.lines = h("div", { class: "tp-lines", style: { fontSize: `calc(${(prefs.size / DEFAULT_PREFS.size).toFixed(3)} * clamp(22px, 2.2vw + 2.6vh, 132px))` } }, sentences.map((text) => h("p", {}, text)));
    ui.count = h("div", { class: "tp-count", hidden: state !== "count" }, String(counting));
    // With no keyboard (a phone), a tap on the lines moves them on when they move by hand.
    ui.stage = h("div", { class: `tp-stage ${state}`, onclick: () => { if (prefs.mode === "manual" && state === "rec") setLine(line + 1); } },
      state === "done" ? h("div", { class: "tp-done" }, h("h1", {}, "That was the last scene"), h("p", {}, "Every take you kept is in the block. Check them, or go back over a scene."), h("button", { class: "btn primary", type: "button", onclick: () => ctx.setView(voiceAt ? "storyboard" : "takes") }, voiceAt ? "Back to the storyboard" : "See the takes")) : ui.lines,
      message ? h("p", { class: "tp-message", role: "alert" }, message) : null);

    const mainLabel = state === "off" ? "Turn on the camera" : state === "idle" ? (pass ? (pass.camera ? "Record the voice again" : "Record your voice") : kept().length ? "Record another take" : "Record") : state === "count" ? "Cancel" : at < scenes.length - 1 ? "Keep take, next scene" : "Keep take, finish";
    const controls = h("div", { class: "tp-controls" },
      h("div", { class: "tp-buttons" },
        h("button", { class: "btn", type: "button", disabled: !busy, onclick: () => act("redo") }, "Redo ", h("kbd", {}, "R")),
        h("button", { class: `btn primary${live ? " live" : ""}`, type: "button", disabled: state === "done", onclick: () => act("main") }, state === "off" ? icon("camera") : null, ` ${mainLabel} `, h("kbd", {}, "Space")),
        pass ? h("button", { class: "btn", type: "button", disabled: !busy, onclick: () => act("stop") }, "Stop ", h("kbd", {}, "Esc"))
          : h("button", { class: "btn", type: "button", disabled: !live, title: "Keep this as a part said again, and stay on the scene", onclick: () => act("pickup") }, "Pickup ", h("kbd", {}, "P"))),
      h("div", { class: "tp-nav" }, h("button", { class: "btn quiet", type: "button", disabled: busy || at === 0, onclick: () => act("previousScene") }, h("kbd", {}, "←"), " Previous scene"), h("button", { class: "btn quiet", type: "button", disabled: busy || at === scenes.length - 1, onclick: () => act("nextScene") }, "Next scene ", h("kbd", {}, "→"))));

    ui.level = h("i", {});
    ui.kept = h("div", { class: "tp-kept" });
    ui.saves = h("div", { class: "tp-saves" });
    ui.settings = h("div", { class: "tp-settings" });
    const side = h("aside", { class: "tp-side", hidden: !prefs.panel, "aria-label": "Settings" },
      h("button", { class: "btn quiet tp-side-close", type: "button", onclick: () => act("panel") }, "Done"),
      // What to film here lives in the panel, not over the lines: the lines stay by the lens.
      h("div", { class: "tp-notes" }, h("b", {}, `Video ${item.video} · ${item.title}`), h("span", {}, setup.where), h("span", {}, item.cue), h("span", {}, `${item.shot}, ${item.framing}`)),
      stream ? h("div", { class: "level", title: "Microphone level" }, ui.level) : h("p", { class: "tp-hint" }, "The picture appears behind the lines once the camera is on. It asks for your camera and microphone when you press Space."),
      ui.settings, ui.kept, ui.saves,
      h("p", { class: "tp-foot" }, touch ? "Takes are saved in this block's folder on the computer running the studio. Keep this page open and the screen on while you record: a locked screen, a call or another app can end a take." : "Takes are saved in this block's folder on this computer. Nothing is uploaded."));

    over.replaceChildren(top, status, h("div", { class: "tp-body" }, ui.stage, side), pass && state !== "done" ? screenEl : null, controls, ui.count);
    paintSettings();
    paintKept();
    paintSaves();
    placeLines({ instant: true });
  }

  // The screen stays on while the camera is: a phone that dims and locks mid-take ends the recording.
  const shown = () => {
    if (document.visibilityState === "hidden") { if (state === "rec") hiddenInTake = true; return; }
    keepAwake(Boolean(stream));
    if (hiddenInTake && state === "rec") { message = "This page was in the background during the take, and the browser may have stopped the camera for that time. Check the take, or do it again."; paint(); }
    hiddenInTake = false;
  };
  const keys = (event) => {
    const action = keyAction({ key: event.key, shiftKey: event.shiftKey, metaKey: event.metaKey, ctrlKey: event.ctrlKey, altKey: event.altKey, typing: /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName) }, state, { clean: prefs.clean });
    if (!action) return;
    event.preventDefault();
    // A button that has the focus would also fire on Space: the key is the teleprompter's alone.
    if (event.target.tagName === "BUTTON") event.target.blur();
    act(action);
  };
  // A take being recorded or still being saved would be lost with the page: ask first.
  const leaving = (event) => { if (state === "rec" || saves.some((entry) => entry.state !== "saved")) { event.preventDefault(); event.returnValue = ""; } };
  const resized = () => { placeLines(); placeGuide(); };
  const screened = () => paint();
  addEventListener("keydown", keys);
  addEventListener("beforeunload", leaving);
  addEventListener("resize", resized);
  document.addEventListener("fullscreenchange", screened);
  document.addEventListener("visibilitychange", shown);
  frame = requestAnimationFrame(tick);
  loadTakes().then(paint, paint);
  // Already allowed (a refresh mid-scene, say): the picture comes straight back, without a key.
  navigator.permissions?.query({ name: "camera" }).then((camera) => { if (camera.state === "granted" && state === "off" && !gone) openCamera().catch(broke); }, () => {});

  return () => {
    gone = true;
    removeEventListener("keydown", keys);
    removeEventListener("beforeunload", leaving);
    removeEventListener("resize", resized);
    document.removeEventListener("fullscreenchange", screened);
    document.removeEventListener("visibilitychange", shown);
    keepAwake(false);
    clearTimeout(peekTimer);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    cancelAnimationFrame(frame);
    closeCamera();
  };
}
