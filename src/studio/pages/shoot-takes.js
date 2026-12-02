// Capturing from the storyboard: what a card's Capture button does. A line to
// camera opens the teleprompter at its scene; a B-roll shot is recorded from
// this browser's screen (getDisplayMedia) and filed under its request; a
// screen + camera scene records the screen, the camera and the microphone
// together (the camera is filed beside the take); Add
// file files a clip under either. A take is filed where it was asked for,
// so nothing has to be sorted afterwards. Footage from another camera is
// dropped into the block and sorted. Loaded on the computer running the
// studio and the person's own devices on the tailnet.
import { h } from "/static/dom.js";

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

  return { state, key, upload, captureScreen, captureScreenCamera, record, addFile, sendFootage, assign, stop: () => state.recording?.stop() };
}
