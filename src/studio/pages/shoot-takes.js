// Capturing from the storyboard: what a card's Capture button does. A line to
// camera opens the teleprompter at its scene; a B-roll shot is recorded from
// this browser's screen (getDisplayMedia) and filed under its request; Add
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

  return { state, key, upload, captureScreen, record, addFile, sendFootage, assign, stop: () => state.recording?.stop() };
}
