// Capturing from the storyboard: what a card's Capture button does. A line to
// camera opens the teleprompter at its scene; a B-roll shot is recorded from
// this browser's screen (getDisplayMedia) and filed under its request; a
// screen + camera scene records the screen, the camera and the microphone
// together (the camera is filed beside the take); Add
// file files a clip under either. A take is filed where it was asked for,
// so nothing has to be sorted afterwards. Record the video records once for
// every scene: the teleprompter steps through them (→ next, R redo, Esc stop)
// and each scene's last attempt becomes its take, a span of the one recording. Footage from another camera is
// dropped into the block and sorted. Loaded on the computer running the
// studio and the person's own devices on the tailnet.
import { h } from "/static/dom.js";
import { bullets, oneTakeKey, runMarks, sendUntilSaved, startRun, steps, stepRun } from "/static/one-take-logic.js";
import { uploadRetryDelay } from "/static/teleprompter-logic.js";
import { aimState } from "/static/storyboard-steps.js";

const PREFS = "launchclip.shoot.teleprompter";
// A window or another tab, never the whole screen (whatever floats on top would be recorded) nor this tab. Browsers that
// do not know these options ignore them and offer their usual choice.
const WINDOW_ONLY = { video: { frameRate: 30 }, audio: false, monitorTypeSurfaces: "exclude", selfBrowserSurface: "exclude", surfaceSwitching: "include", preferCurrentTab: false };
const TYPES = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
const api = (path, key, extra = "") => `${path}?b=${encodeURIComponent(key)}${extra}`;
async function call(method, url, body) {
  const response = await fetch(url, { method, headers: body === undefined ? {} : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
  return data;
}
// A phone's browser cannot record its screen: Capture screen is offered where it can.
export const canCapture = () => typeof navigator.mediaDevices?.getDisplayMedia === "function" && typeof window.MediaRecorder === "function";

/**
 * The capture actions of one block. target: {video, scene} or {video, broll}.
 * changed() is called when a take arrives or a recording starts or stops; busy and recording say what is under way.
 */
export function capturer(ctx, { changed }) {
  // unsaved: recordings that could not be saved, each {label, error, retry()}, kept here until they are.
  const state = { busy: {}, recording: null, unsaved: [] };
  const key = (target) => `${target.video}/${target.scene ?? `broll/${target.broll}`}`;
  // An error whose recording is kept with Try again is said there, not again.
  const report = (error) => { if (!error?.kept) ctx.showError(error); };

  // A recording is never lost to a failed save: tried again by itself, then kept (in this tab) with Try again until it is saved.
  // after(data): what follows a save (the camera after its screen), run again with it on Try again.
  // shortcut: kept in memory only, so closing the tab loses it; keep it in IndexedDB if that ever bites.
  async function save(label, url, blob, after = (data) => data, fallback = "video/webm") {
    let data;
    try {
      data = await sendUntilSaved(() => fetch(url, { method: "POST", headers: { "Content-Type": (blob.type || fallback).split(";")[0] }, body: blob }), uploadRetryDelay);
    } catch (error) {
      const entry = { label, error: error.message, retry: () => { state.unsaved = state.unsaved.filter((other) => other !== entry); changed(); return save(label, url, blob, after, fallback).catch(report); } };
      state.unsaved.push(entry);
      changed();
      throw Object.assign(error, { kept: true });
    }
    return after(data);
  }

  async function upload(target, blob, extra = "", after) {
    state.busy[key(target)] = "Adding…";
    changed();
    try {
      const where = target.scene ? `&scene=${encodeURIComponent(target.scene)}` : `&broll=${encodeURIComponent(target.broll)}`;
      return await save(`recording of “${target.scene ?? target.broll}”`, api("/api/shoot/take", ctx.key, `&video=${encodeURIComponent(target.video)}${where}${extra}`), blob, after, "video/mp4");
    } finally { delete state.busy[key(target)]; changed(); }
  }

  // The browser asks which window, tab or screen; the recording stops with Stop here or the browser's own Stop sharing.
  async function captureScreen(target) {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true });
    const type = TYPES.find((candidate) => MediaRecorder.isTypeSupported(candidate));
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : {});
    const chunks = [];
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      state.recording = null;
      const blob = new Blob(chunks, { type: recorder.mimeType || "video/webm" });
      // Leaving the page stops the recording; what was recorded is still sent.
      if (!blob.size) return changed();
      upload(target, blob).catch(report);
    };
    stream.getVideoTracks()[0]?.addEventListener("ended", () => { if (recorder.state !== "inactive") recorder.stop(); });
    state.recording = { key: key(target), stop: () => { if (recorder.state !== "inactive") recorder.stop(); } };
    recorder.start(1000);
    changed();
  }

  // Screen + camera: the screen (the browser asks which), the camera and the microphone, recorded together.
  // The screen recording carries the voice and is the take; the camera is sent after it, with how far apart the two started.
  // The scene's lines stay on top in a small window of their own where the browser has one (Document Picture-in-Picture).
  async function captureScreenCamera(target, lines = "") {
    const screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
    let camera;
    try {
      camera = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (error) {
      screen.getTracks().forEach((track) => track.stop());
      throw new Error(error.name === "NotAllowedError" ? "the browser was not allowed to use the camera and microphone: allow them for this page, then try again" : `the camera could not be opened (${error.message})`);
    }
    const type = TYPES.find((candidate) => MediaRecorder.isTypeSupported(candidate));
    const options = type ? { mimeType: type } : {};
    // The voice goes with the screen; the camera keeps its own copy so the two can be lined up by sound if need be.
    const recorders = [new MediaRecorder(new MediaStream([...screen.getVideoTracks(), ...camera.getAudioTracks()]), { ...options, videoBitsPerSecond: 8_000_000 }), new MediaRecorder(camera, { ...options, videoBitsPerSecond: 3_000_000 })];
    const chunks = [[], []], started = [0, 0];
    const prompter = await linesWindow(lines, () => stop());
    let left = 2;
    recorders.forEach((recorder, i) => {
      recorder.onstart = () => { started[i] = performance.now(); };
      recorder.ondataavailable = (event) => { if (event.data.size) chunks[i].push(event.data); };
      recorder.onstop = () => { if (--left === 0) finish(); };
    });
    function stop() { for (const recorder of recorders) if (recorder.state !== "inactive") recorder.stop(); }
    async function finish() {
      [...screen.getTracks(), ...camera.getTracks()].forEach((track) => track.stop());
      prompter?.close();
      state.recording = null;
      const [shown, face] = chunks.map((list, i) => new Blob(list, { type: recorders[i].mimeType || "video/webm" }));
      if (!shown.size) return changed();
      try {
        await upload(target, shown, "", (take) => (face.size && take?.id ? sendCamera(take.id, face, (started[1] - started[0]) / 1000) : take));
      } catch (error) { report(error); } finally { delete state.busy[key(target)]; changed(); }
    }
    screen.getVideoTracks()[0]?.addEventListener("ended", stop);
    state.recording = { key: key(target), stop };
    recorders.forEach((recorder) => recorder.start(1000));
    changed();
  }

  // Record the video: one recording, every scene. scenes: [{id, lines, shows}] in order. With screen (a computer), the screen,
  // the camera and the microphone; on a phone, the camera and the microphone. The prompter floats on top (Document
  // Picture-in-Picture) while another window is shared, else covers this page. Nothing stops between scenes.
  async function recordRun(videoId, scenes, { screen: withScreen = canCapture() } = {}) {
    const av = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    const shared = withScreen ? await navigator.mediaDevices.getDisplayMedia(WINDOW_ONLY) : null;
    let camera;
    try {
      camera = await navigator.mediaDevices.getUserMedia({ video: withScreen ? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } : { facingMode: "user" }, audio: av });
    } catch (error) {
      shared?.getTracks().forEach((track) => track.stop());
      throw new Error(error.name === "NotAllowedError" ? "the browser was not allowed to use the camera and microphone: allow them for this page, then try again" : `the camera could not be opened (${error.message})`);
    }
    const type = TYPES.find((candidate) => MediaRecorder.isTypeSupported(candidate));
    const options = type ? { mimeType: type } : {};
    // With a screen: the screen and the voice are the recording, the camera is its own file. Without: the camera is the recording.
    const recorders = shared
      ? [new MediaRecorder(new MediaStream([...shared.getVideoTracks(), ...camera.getAudioTracks()]), { ...options, videoBitsPerSecond: 8_000_000 }), new MediaRecorder(camera, { ...options, videoBitsPerSecond: 3_000_000 })]
      : [new MediaRecorder(camera, { ...options, videoBitsPerSecond: 5_000_000 })];
    const chunks = recorders.map(() => []), started = recorders.map(() => 0);
    let run = null, left = recorders.length;
    const now = () => (started[0] ? (performance.now() - started[0]) / 1000 : 0);
    const prompter = await runPrompter({ floating: Boolean(shared), camera: shared ? null : camera, act });
    function act(action) {
      if (!run || run.done) return;
      run = stepRun(run, action, now());
      if (run.done) stop(); else prompter.show(run, scenes);
    }
    recorders.forEach((recorder, i) => {
      recorder.onstart = () => { started[i] = performance.now(); if (i === 0) { run = startRun(scenes.map((scene) => scene.id), 0); prompter.show(run, scenes); } };
      recorder.ondataavailable = (event) => { if (event.data.size) chunks[i].push(event.data); };
      recorder.onstop = () => { if (--left === 0) finish(); };
    });
    function stop() {
      if (run && !run.done) run = stepRun(run, "stop", now());
      for (const recorder of recorders) if (recorder.state !== "inactive") recorder.stop();
    }
    async function finish() {
      [...(shared?.getTracks() ?? []), ...camera.getTracks()].forEach((track) => track.stop());
      prompter.close();
      state.recording = null;
      const marks = run ? runMarks(run) : [];
      const [shown, face] = chunks.map((list, i) => new Blob(list, { type: recorders[i].mimeType || "video/webm" }));
      if (!shown.size || !marks.length) return changed();
      const where = `${videoId}/run`;
      state.busy[where] = "Adding the recording…";
      changed();
      try {
        const url = api("/api/shoot/run", ctx.key, `&video=${encodeURIComponent(videoId)}&marks=${encodeURIComponent(JSON.stringify(marks.map((mark) => ({ scene: mark.scene, start: +mark.start.toFixed(3), end: +mark.end.toFixed(3) }))))}`);
        await save("recording of the video", url, shown, (data) => (face?.size && data.takes?.[0]?.id ? sendCamera(data.takes[0].id, face, (started[1] - started[0]) / 1000) : data));
      } catch (error) { report(error); } finally { delete state.busy[where]; changed(); }
    }
    shared?.getVideoTracks()[0]?.addEventListener("ended", stop);
    state.recording = { key: `${videoId}/run`, stop };
    recorders.forEach((recorder) => recorder.start(1000));
    changed();
  }

  // The run's teleprompter: the scene's lines large, what it shows, the scene number and the next one, and the keys.
  // floating: in a window of its own on top of the shared one, where the browser has one. camera: a preview (a phone).
  async function runPrompter({ floating, camera, act }) {
    let win = null;
    if (floating && window.documentPictureInPicture) {
      try { win = await window.documentPictureInPicture.requestWindow({ width: 520, height: 420 }); } catch { win = null; }
    }
    const doc = win ? win.document : document;
    const box = doc.createElement("div");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Recording");
    box.style.cssText = `${win ? "" : "position:fixed;inset:0;z-index:1000;"}box-sizing:border-box;min-height:100%;display:flex;flex-direction:column;gap:10px;padding:16px;background:#0d0d10;color:#f4f4f4;font:18px/1.4 system-ui,sans-serif`;
    if (win) doc.body.style.cssText = "margin:0;background:#0d0d10";
    const preview = camera ? Object.assign(doc.createElement("video"), { muted: true, playsInline: true, autoplay: true, srcObject: camera }) : null;
    if (preview) preview.style.cssText = "width:96px;height:96px;object-fit:cover;border-radius:50%;transform:scaleX(-1);align-self:flex-end";
    const head = doc.createElement("div"), lines = doc.createElement("div"), shows = doc.createElement("div"), next = doc.createElement("div"), bar = doc.createElement("div");
    head.style.cssText = "display:flex;align-items:center;gap:10px;font-weight:600";
    lines.style.cssText = "flex:1;overflow:auto;font-size:clamp(22px,4.2vw,40px);line-height:1.35";
    shows.style.cssText = "color:#9fd3ff;font-size:16px";
    next.style.cssText = "color:#9a9aa6;font-size:15px";
    bar.style.cssText = "display:flex;gap:8px;flex-wrap:wrap";
    const button = (label, action, color) => { const b = doc.createElement("button"); b.type = "button"; b.textContent = label; b.style.cssText = `flex:1;min-width:96px;min-height:48px;font:600 17px system-ui,sans-serif;border:0;border-radius:10px;color:#fff;background:${color}`; b.onclick = () => act(action); return b; };
    bar.append(button("Next →", "next", "#3a5bd9"), button("Redo (R)", "redo", "#55555f"), button("Stop (Esc)", "stop", "#e5484d"));
    box.append(...[preview, head, lines, shows, next, bar].filter(Boolean));
    doc.body.append(box);
    const keys = (event) => { if (event.repeat) return; const action = oneTakeKey(event); if (action) { event.preventDefault(); act(action); } };
    doc.addEventListener("keydown", keys);
    if (win) { document.addEventListener("keydown", keys); win.addEventListener("pagehide", () => act("stop")); }
    return {
      show(run, scenes) {
        const scene = scenes[run.index], upcoming = scenes[run.index + 1];
        const again = run.attempts.filter((attempt) => attempt.scene === scene.id).length;
        head.replaceChildren(`● Scene ${run.index + 1} of ${scenes.length}${again > 1 ? ` · attempt ${again}` : ""}`, Object.assign(doc.createElement("span"), { textContent: "→ next · R redo · Esc stop", style: "margin-left:auto;font-weight:400;color:#9a9aa6;font-size:15px" }));
        // Talking over it live: prompts to talk from, not a script to read while driving the demo.
        lines.replaceChildren(...bullets(scene.lines).map((line) => Object.assign(doc.createElement("p"), { textContent: `• ${line}`, style: "margin:0 0 .4em" })));
        shows.textContent = scene.shows ? `On screen: ${scene.shows}` : "";
        next.textContent = upcoming ? `Next: ${String(upcoming.lines ?? "").split(/\s+/).slice(0, 10).join(" ")}…` : "Last scene: → or Stop ends the recording";
      },
      close() { doc.removeEventListener("keydown", keys); document.removeEventListener("keydown", keys); box.remove(); win?.close(); }
    };
  }

  // Do, then say. DO: the screen alone, scene by scene, one window shared once; what to show floats beside it as steps.
  // scenes: [{id, shows}] in order. Next saves the scene's screen pass and starts the next; Stop saves it and ends.
  async function recordScreens(videoId, scenes) {
    const shared = await navigator.mediaDevices.getDisplayMedia(WINDOW_ONLY);
    const type = TYPES.find((candidate) => MediaRecorder.isTypeSupported(candidate));
    let index = 0, recorder = null, ended = false;
    const panel = await stepsPanel(() => next(), () => stop());
    const begin = () => {
      const chunks = [], scene = scenes[index];
      recorder = new MediaRecorder(new MediaStream(shared.getVideoTracks()), { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 8_000_000 });
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: recorder.mimeType || "video/webm" });
        if (blob.size) upload({ video: videoId, scene: scene.id }, blob, "&pass=screen").catch(report);
      };
      panel.show(index, scenes);
      recorder.start(1000);
    };
    function next() {
      if (ended) return;
      recorder?.stop();
      if (index + 1 < scenes.length) { index += 1; begin(); } else stop(true);
    }
    function stop(saved = false) {
      if (ended) return;
      ended = true;
      if (!saved && recorder?.state !== "inactive") recorder?.stop();
      shared.getTracks().forEach((track) => track.stop());
      panel.close();
      state.recording = null;
      changed();
    }
    shared.getVideoTracks()[0]?.addEventListener("ended", () => stop());
    state.recording = { key: `${videoId}/screens`, stop: () => stop() };
    begin();
    changed();
  }

  // The DO pass's steps: in a window of its own on top (it is not in the shared window), else a corner of this page.
  async function stepsPanel(onNext, onStop) {
    let win = null;
    if (window.documentPictureInPicture) { try { win = await window.documentPictureInPicture.requestWindow({ width: 360, height: 360 }); } catch { win = null; } }
    const doc = win ? win.document : document;
    const box = doc.createElement("div");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Recording the screen");
    box.style.cssText = `${win ? "" : "position:fixed;right:12px;bottom:12px;z-index:1000;width:min(360px,calc(100vw - 24px));border-radius:12px;"}box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:14px;background:#0d0d10;color:#f4f4f4;font:16px/1.4 system-ui,sans-serif`;
    if (win) doc.body.style.cssText = "margin:0;background:#0d0d10";
    const head = doc.createElement("div"), list = doc.createElement("ol"), bar = doc.createElement("div"), clock = doc.createElement("div");
    head.style.cssText = "font-weight:600";
    clock.setAttribute("role", "timer");
    clock.style.cssText = "font:600 18px/1.3 ui-monospace,monospace;color:#c9c9cf";
    // A running clock against the scene's aim (its voice at the plan's pace): a guide, never a limit.
    let began = 0, aim = 0, ticker = 0;
    const tick = () => {
      const seconds = (performance.now() - began) / 1000, where = aimState(seconds, aim);
      clock.textContent = `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}${aim ? ` · aim ${aim} s` : ""}${where ? ` · ${where}` : ""}`;
      clock.style.color = where === "about right" ? "#46a758" : where === "long" ? "#f5a524" : "#c9c9cf";
    };
    list.style.cssText = "margin:0;padding-left:1.2em;flex:1;overflow:auto";
    bar.style.cssText = "display:flex;gap:8px";
    const button = (label, onclick, color) => { const b = doc.createElement("button"); b.type = "button"; b.textContent = label; b.style.cssText = `flex:1;min-height:44px;font:600 16px system-ui,sans-serif;border:0;border-radius:10px;color:#fff;background:${color}`; b.onclick = onclick; return b; };
    const nextButton = button("Next scene →", onNext, "#3a5bd9");
    bar.append(nextButton, button("Stop", onStop, "#e5484d"));
    box.append(head, list, clock, bar);
    doc.body.append(box);
    win?.addEventListener("pagehide", onStop);
    return {
      show(index, scenes) {
        const scene = scenes[index];
        head.textContent = `● Screen only · scene ${index + 1} of ${scenes.length} · no need to talk`;
        list.replaceChildren(...(steps(scene.shows).length ? steps(scene.shows) : ["Show what this scene is about"]).map((step) => Object.assign(doc.createElement("li"), { textContent: step })));
        nextButton.textContent = index + 1 < scenes.length ? "Next scene →" : "Done";
        began = performance.now(); aim = scene.aim ?? 0;
        clearInterval(ticker); tick(); ticker = setInterval(tick, 250);
      },
      close() { clearInterval(ticker); box.remove(); win?.close(); }
    };
  }

  // SAY: each screen pass played back full width, the scene's lines in a band at the top (under the camera), the camera
  // and the microphone recording while it plays. → or space: save and go on; R: the voice again (the screen is kept);
  // Esc: save and stop. The voice is lined up with the screen by the playback clock. items: [{take, scene, lines}].
  async function recordVoices(items) {
    let camera;
    try {
      camera = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (error) {
      throw new Error(error.name === "NotAllowedError" ? "the browser was not allowed to use the camera and microphone: allow them for this page, then try again" : `the camera could not be opened (${error.message})`);
    }
    const type = TYPES.find((candidate) => MediaRecorder.isTypeSupported(candidate));
    const box = h("div", { class: "say", role: "dialog", "aria-label": "Add your voice" });
    box.style.cssText = "position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;background:#0d0d10;color:#f4f4f4;font:18px/1.4 system-ui,sans-serif";
    const band = h("div", {}), head = h("div", {}), screen = h("video", { playsinline: true, muted: true, preload: "auto" });
    band.style.cssText = "box-sizing:border-box;width:min(1100px,94vw);margin:0 auto;padding:14px 16px 8px;text-align:center;line-height:1.3;height:34vh;overflow:auto";
    head.style.cssText = "display:flex;flex-wrap:wrap;gap:8px 16px;justify-content:center;align-items:center;padding:6px 12px;color:#9a9aa6;font-size:15px";
    screen.style.cssText = "flex:1;min-height:0;width:100%;object-fit:contain;background:#000";
    const button = (label, action, color) => h("button", { type: "button", style: `min-height:44px;padding:0 16px;font:600 16px system-ui,sans-serif;border:0;border-radius:10px;color:#fff;background:${color}`, onclick: () => act(action) }, label);
    const where = h("strong", { style: "color:#f4f4f4" });
    head.append(where, "→ next · R redo · ↑↓ script · Esc stop", button("Next →", "next", "#3a5bd9"), button("Redo", "redo", "#55555f"), button("Stop", "stop", "#e5484d"));
    box.append(band, head, screen);
    document.body.append(box);
    let index = 0, recorder = null, started = 0, playing = 0, closed = false;
    // The script fits the band where it can (down to a size still read at arm's length); past that it scrolls with the
    // playback, so the line being said stays in view, and ↑/↓ move it by a line when the person runs ahead or behind.
    const FONT = { max: 34, min: 20 };
    let nudge = 0;
    function fitBand() {
      nudge = 0;
      let size = Math.max(FONT.min, Math.min(FONT.max, Math.round(innerWidth * 0.034)));
      band.style.fontSize = `${size}px`;
      while (band.scrollHeight > band.clientHeight && size > FONT.min) { size -= 2; band.style.fontSize = `${size}px`; }
      band.scrollTop = 0;
    }
    function place() {
      const room = band.scrollHeight - band.clientHeight, length = screen.duration;
      if (room > 0 && Number.isFinite(length) && length > 0) band.scrollTop = Math.max(0, Math.min(room, room * Math.min(1, screen.currentTime / length) + nudge));
    }
    // Smooth while the page is shown; the video's own events keep it placed when frames are not drawn.
    const follow = () => { if (closed) return; place(); requestAnimationFrame(follow); };
    requestAnimationFrame(follow);
    screen.addEventListener("timeupdate", place);
    screen.addEventListener("seeked", place);
    const line = () => parseFloat(band.style.fontSize) * 1.3;
    addEventListener("resize", fitBand);
    function begin() {
      const item = items[index];
      where.textContent = `● Scene ${index + 1} of ${items.length}`;
      band.replaceChildren(...String(item.lines ?? "").split(/\n+/).map((line) => h("p", { style: "margin:0 0 .3em" }, line)));
      fitBand();
      started = 0; playing = 0;
      screen.src = api(`/shoot/take/${encodeURIComponent(item.take)}`, ctx.key);
      screen.onplaying = () => { if (!playing) playing = performance.now(); };
      recorder = new MediaRecorder(camera, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 3_000_000 });
      // Each recorder keeps its own pieces: a stopped one still hands over its last piece after the next has begun (Next,
      // Redo), and that piece at the head of the next recording made a file with no header, which could not be read.
      const mine = (recorder.chunks = []);
      recorder.ondataavailable = (event) => { if (event.data.size) mine.push(event.data); };
      recorder.onstart = () => { started = performance.now(); screen.currentTime = 0; screen.play().catch(() => {}); };
      recorder.start(1000);
    }
    // Stops this scene's voice; keep: send it with where in the screen it starts (negative: the camera started first).
    function finish(keep) {
      const done = recorder, item = items[index], at = started && playing ? (started - playing) / 1000 : 0;
      const mine = done.chunks;
      done.onstop = () => {
        const blob = new Blob(mine, { type: done.mimeType || "video/webm" });
        if (keep && blob.size) sendCamera(item.take, blob, at).then(changed, report);
      };
      if (done.state !== "inactive") done.stop();
      screen.pause();
    }
    function act(action) {
      if (closed) return;
      if (action === "redo") { finish(false); return begin(); }
      finish(true);
      if (action === "next" && index + 1 < items.length) { index += 1; return begin(); }
      close();
    }
    function close() {
      closed = true;
      document.removeEventListener("keydown", keys);
      removeEventListener("resize", fitBand);
      camera.getTracks().forEach((track) => track.stop());
      box.remove();
      state.recording = null;
      changed();
    }
    const keys = (event) => {
      if (event.key === "ArrowUp" || event.key === "ArrowDown") { event.preventDefault(); nudge += (event.key === "ArrowDown" ? 1 : -1) * line(); place(); return; }
      if (event.repeat) return;
      const action = oneTakeKey(event);
      if (action) { event.preventDefault(); act(action); }
    };
    document.addEventListener("keydown", keys);
    state.recording = { key: "voices", stop: () => act("stop") };
    begin();
    changed();
  }

  const sendCamera = (id, blob, offset) => save("voice and camera", api(`/api/shoot/take/${encodeURIComponent(id)}/camera`, ctx.key, `&offset=${offset.toFixed(3)}`), blob);

  // A small window that stays on top with the lines and a Stop button, where the browser offers one; null elsewhere.
  async function linesWindow(lines, onStop) {
    if (!window.documentPictureInPicture || !lines) return null;
    try {
      const win = await window.documentPictureInPicture.requestWindow({ width: 420, height: 320 });
      win.document.body.style.cssText = "margin:0;padding:14px;font:20px/1.4 system-ui,sans-serif;background:#111;color:#f4f4f4;overflow:auto";
      const stopButton = win.document.createElement("button");
      stopButton.textContent = "Stop";
      stopButton.style.cssText = "position:sticky;top:0;float:right;font:inherit;padding:4px 14px;border-radius:8px;border:0;background:#e5484d;color:#fff";
      stopButton.onclick = onStop;
      win.document.body.append(stopButton, ...String(lines).split(/\n+/).map((line) => { const p = win.document.createElement("p"); p.textContent = line; return p; }));
      return win;
    } catch { return null; }
  }

  // The teleprompter, opened at this scene's first line: a scene is filmed whole, whichever of its sentences was tapped.
  function record(target) {
    const at = (ctx.sheet?.setups ?? []).flatMap((setup) => setup.items).findIndex((entry) => entry.key === key(target));
    try { const prefs = JSON.parse(localStorage.getItem(PREFS)) ?? {}; localStorage.setItem(PREFS, JSON.stringify({ ...prefs, at: { ...prefs.at, [ctx.key]: Math.max(0, at) } })); } catch { /* a private window: it opens where it was */ }
    ctx.setView("teleprompter", { video: target.video });
  }

  const addFile = (target, label = "Add file", accept = "video/*") => h("label", { class: "btn quiet" }, label,
    h("input", { type: "file", hidden: true, accept, onchange: (event) => { const file = event.target.files[0]; if (file) upload(target, file).catch(report); } }));

  // Footage from another camera: into the block's footage folder, then sorted by its slates and words.
  async function sendFootage(files) {
    for (const file of files) {
      const response = await fetch(api("/api/shoot/footage", ctx.key, `&name=${encodeURIComponent(file.name)}`), { method: "POST", body: file });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`${file.name}: ${data.error ?? `the server answered ${response.status}`}`);
    }
    await call("POST", api("/api/shoot/sort", ctx.key));
    changed();
  }
  const assign = (take, change) => call("POST", api("/api/shoot/assign", ctx.key), { take, ...change }).then(changed);

  return { state, key, upload, captureScreen, captureScreenCamera, recordRun, recordScreens, recordVoices, record, addFile, sendFootage, assign, stop: () => state.recording?.stop() };
}
