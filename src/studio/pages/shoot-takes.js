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
import { oneTakeKey, runMarks, startRun, stepRun } from "/static/one-take-logic.js";

const PREFS = "launchclip.shoot.teleprompter";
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
  const state = { busy: {}, recording: null };
  const key = (target) => `${target.video}/${target.scene ?? `broll/${target.broll}`}`;

  async function upload(target, blob) {
    state.busy[key(target)] = "Adding…";
    changed();
    try {
      const where = target.scene ? `&scene=${encodeURIComponent(target.scene)}` : `&broll=${encodeURIComponent(target.broll)}`;
      const response = await fetch(api("/api/shoot/take", ctx.key, `&video=${encodeURIComponent(target.video)}${where}`), { method: "POST", headers: { "Content-Type": (blob.type || "video/mp4").split(";")[0] }, body: blob });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
      return data;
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
      upload(target, blob).catch(ctx.showError);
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
        const take = await upload(target, shown);
        if (face.size && take?.id) {
          state.busy[key(target)] = "Adding the camera…";
          changed();
          await sendCamera(take.id, face, (started[1] - started[0]) / 1000);
        }
      } catch (error) { ctx.showError(error); } finally { delete state.busy[key(target)]; changed(); }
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
    const shared = withScreen ? await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false }) : null;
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
        const response = await fetch(api("/api/shoot/run", ctx.key, `&video=${encodeURIComponent(videoId)}&marks=${encodeURIComponent(JSON.stringify(marks.map((mark) => ({ scene: mark.scene, start: +mark.start.toFixed(3), end: +mark.end.toFixed(3) }))))}`), { method: "POST", headers: { "Content-Type": (shown.type || "video/webm").split(";")[0] }, body: shown });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error ?? `the server answered ${response.status}`);
        if (face?.size && data.takes?.[0]?.id) {
          state.busy[where] = "Adding the camera…";
          changed();
          await sendCamera(data.takes[0].id, face, (started[1] - started[0]) / 1000);
        }
      } catch (error) { ctx.showError(error); } finally { delete state.busy[where]; changed(); }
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
        lines.replaceChildren(...String(scene.lines ?? "").split(/\n+/).map((line) => Object.assign(doc.createElement("p"), { textContent: line, style: "margin:0 0 .5em" })));
        shows.textContent = scene.shows ? `On screen: ${scene.shows}` : "";
        next.textContent = upcoming ? `Next: ${String(upcoming.lines ?? "").split(/\s+/).slice(0, 10).join(" ")}…` : "Last scene: → or Stop ends the recording";
      },
      close() { doc.removeEventListener("keydown", keys); document.removeEventListener("keydown", keys); box.remove(); win?.close(); }
    };
  }

  async function sendCamera(id, blob, offset) {
    const response = await fetch(api(`/api/shoot/take/${encodeURIComponent(id)}/camera`, ctx.key, `&offset=${offset.toFixed(3)}`), { method: "POST", headers: { "Content-Type": (blob.type || "video/webm").split(";")[0] }, body: blob });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`the camera recording was not saved: ${data.error ?? `the server answered ${response.status}`}`);
  }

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
    h("input", { type: "file", hidden: true, accept, onchange: (event) => { const file = event.target.files[0]; if (file) upload(target, file).catch(ctx.showError); } }));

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

  return { state, key, upload, captureScreen, captureScreenCamera, recordRun, record, addFile, sendFootage, assign, stop: () => state.recording?.stop() };
}
