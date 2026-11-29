// The teleprompter: on the computer running the studio, read each scene's
// lines beside the lens and record it with the browser's own camera and
// recorder. A kept take is sent to the studio, which files it under its video
// and scene; nothing leaves the machine. The scroll is timed or by hand: it
// does not follow the voice, because browsers recognise speech by sending the
// sound to a service.
import { h, icon } from "/static/dom.js";

const PREFS = "launchclip.shoot.teleprompter";
const TYPES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const wordCount = (text) => text.trim().split(/\s+/).filter(Boolean).length;

/** Mount the teleprompter in root for a block's sheet. → unmount(), which also lets go of the camera. */
export function mountRecorder(root, { blockKey, sheet }) {
  const scenes = sheet.setups.flatMap((setup, setupIndex) => setup.items.map((item) => ({ item, setup, setupIndex })));
  const b = `b=${encodeURIComponent(blockKey)}`;
  let prefs = { size: 44, wpm: 150, mode: "timed", mirror: true, camera: "", microphone: "", at: {} };
  try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(PREFS)) }; } catch { /* first visit */ }
  const remember = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* a private window */ } };

  let at = Math.min(Number(prefs.at?.[blockKey]) || 0, scenes.length - 1);
  let state = "off"; // off | idle | count | rec | review | saving
  let stream = null, recorder = null, chunks = [], blob = null, blobUrl = null, takes = [];
  let offset = 0, running = false, last = 0, frame = 0, started = 0, counting = 0, meter = null, gone = false, message = null;
  const ui = {};

  // Anything unexpected is said on the page, not lost in the console.
  const broke = (error) => { message = `Something went wrong: ${error.message}`; if (!stream) state = "off"; paint(); };
  const scene = () => scenes[at];
  const mine = () => takes.filter((take) => take.status === "assigned" && take.video === scene().item.video_id && take.scenes.includes(scene().item.scene_id));

  async function loadTakes() {
    const response = await fetch(`/api/shoot/takes?${b}`);
    if (response.ok) takes = (await response.json()).takes;
  }

  // The camera
  async function openCamera() {
    message = null;
    if (!navigator.mediaDevices?.getUserMedia) { message = "This browser cannot use a camera here. Open the studio at http://127.0.0.1 in Chrome, Edge, Firefox or Safari on this computer."; return paint(); }
    closeCamera();
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: prefs.camera ? { exact: prefs.camera } : undefined, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
        audio: { deviceId: prefs.microphone ? { exact: prefs.microphone } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });
    } catch (error) {
      // A camera that was unplugged since last time: fall back to whatever is there.
      if (error.name === "OverconstrainedError" && (prefs.camera || prefs.microphone)) { prefs.camera = ""; prefs.microphone = ""; remember(); return openCamera(); }
      message = error.name === "NotAllowedError" ? "The browser was not allowed to use the camera and microphone. Allow them for this page (the camera icon in the address bar), then try again."
        : error.name === "NotFoundError" ? "No camera or microphone was found. Plug one in, then try again."
          : error.name === "NotReadableError" ? "The camera is in use by another app. Close it there, then try again." : `The camera could not be opened (${error.message}).`;
      stream = null;
      state = "off";
      return paint();
    }
    if (gone) return closeCamera();
    const devices = await navigator.mediaDevices.enumerateDevices();
    ui.devices = { video: devices.filter((device) => device.kind === "videoinput"), audio: devices.filter((device) => device.kind === "audioinput") };
    listen();
    state = "idle";
    paint();
  }

  function closeCamera() {
    if (recorder && recorder.state !== "inactive") { recorder.ondataavailable = null; recorder.onstop = null; recorder.stop(); }
    recorder = null;
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    meter?.context.close().catch(() => {});
    meter = null;
  }

  // A level beside the controls: the person can see the microphone is live before a take.
  function listen() {
    const Context = window.AudioContext ?? window["webkitAudioContext"];
    if (!Context || !stream.getAudioTracks().length) return;
    const context = new Context(), analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
    meter = { context, analyser, data: new Uint8Array(analyser.fftSize) };
  }

  // The scroll
  const travel = () => Math.max(0, (ui.text?.scrollHeight ?? 0) - (ui.prompt?.clientHeight ?? 0) * 0.45);
  function place() { if (ui.text) ui.text.style.transform = `translateY(${-offset}px)`; }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (running && prefs.mode === "timed") {
      // The whole of the lines passes the reading line in the time it takes to say them at this pace.
      const seconds = Math.max(1, wordCount(scene().item.lines) / (prefs.wpm / 60));
      offset = Math.min(travel(), offset + ((ui.text.scrollHeight / seconds) * dt));
      place();
    }
    if (state === "rec" && ui.timer) ui.timer.textContent = `${clock((now - started) / 1000)} / ${clock(scene().item.seconds)}`;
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
    offset = 0; place();
    state = "count";
    counting = 3;
    paint();
    const step = () => {
      if (state !== "count") return;
      if (counting > 1) { counting -= 1; ui.count.textContent = String(counting); setTimeout(step, 800); return; }
      const type = TYPES.find((candidate) => window.MediaRecorder?.isTypeSupported(candidate));
      try { recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 192_000 }); } catch (error) { message = `This browser cannot record here (${error.message}).`; state = "idle"; return paint(); }
      chunks = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        blob = new Blob(chunks, { type: recorder.mimeType || type || "video/webm" });
        blobUrl = URL.createObjectURL(blob);
        running = false;
        state = "review";
        paint();
      };
      recorder.start(1000);
      started = performance.now();
      running = true;
      state = "rec";
      paint();
    };
    setTimeout(step, 800);
  }
  function stop() { if (state === "count") { state = "idle"; paint(); } else if (state === "rec") recorder.stop(); }
  function discard() {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blob = null; blobUrl = null; chunks = [];
    offset = 0;
    state = stream ? "idle" : "off";
    paint();
  }
  async function keep(mark) {
    if (state !== "review") return;
    state = "saving";
    paint();
    try {
      const { item } = scene();
      const response = await fetch(`/api/shoot/take?${b}&video=${encodeURIComponent(item.video_id)}&scene=${encodeURIComponent(item.scene_id)}${mark ? `&mark=${mark}` : ""}`, { method: "POST", headers: { "Content-Type": blob.type.split(";")[0] }, body: blob });
      const saved = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(saved.error ?? `the server answered ${response.status}`);
      await loadTakes();
      message = null;
      discard();
    } catch (error) {
      // The take is still here: it can be kept again once the problem is fixed.
      message = `The take was not saved: ${error.message}`;
      state = "review";
      paint();
    }
  }
  async function remove(take) {
    const response = await fetch(`/api/shoot/take/${take.id}?${b}`, { method: "DELETE" });
    if (!response.ok) message = (await response.json().catch(() => ({}))).error ?? "The take could not be removed.";
    await loadTakes();
    paint();
  }
  function go(next) {
    if (state === "rec" || state === "count" || state === "saving") return;
    if (state === "review") discard();
    at = Math.max(0, Math.min(scenes.length - 1, next));
    prefs.at = { ...prefs.at, [blockKey]: at };
    remember();
    offset = 0;
    paint();
  }

  const range = (label, key, min, max, step, show) => {
    const value = h("output", {}, show(prefs[key]));
    return h("label", { class: "set" }, h("span", {}, label, value), h("input", { type: "range", min, max, step, value: prefs[key], oninput: (event) => { prefs[key] = Number(event.target.value); value.textContent = show(prefs[key]); remember(); if (key === "size") ui.text.style.fontSize = `${prefs.size}px`; } }));
  };
  const pick = (label, key, list) => h("label", { class: "set" }, h("span", {}, label), h("select", { class: "picker", disabled: state !== "idle", onchange: (event) => { prefs[key] = event.target.value; remember(); openCamera().catch(broke); } },
    list.map((device, index) => h("option", { value: device.deviceId, selected: (prefs[key] || stream?.[key === "camera" ? "getVideoTracks" : "getAudioTracks"]()[0]?.getSettings().deviceId) === device.deviceId }, device.label || `${label} ${index + 1}`))));

  function paint() {
    if (gone) return;
    const { item, setup, setupIndex } = scene(), kept = mine();
    const busy = state === "rec" || state === "count";
    ui.text = h("div", { class: "text", style: { fontSize: `${prefs.size}px` } }, item.lines.split(/\n+/).map((line) => h("p", {}, line)));
    ui.prompt = h("div", { class: "prompt", onwheel: (event) => { event.preventDefault(); offset = Math.max(0, Math.min(travel(), offset + event.deltaY)); place(); } }, ui.text, h("i", { class: "readline" }));
    ui.count = h("div", { class: "count", hidden: state !== "count" }, String(counting));
    ui.timer = h("b", {}, `0:00 / ${clock(item.seconds)}`);
    const cam = h("video", { class: `cam${prefs.mirror ? " mirror" : ""}`, autoplay: true, muted: true, playsInline: true, hidden: state === "review" || state === "saving" || !stream });
    if (stream) cam.srcObject = stream;
    const playback = state === "review" || state === "saving" ? h("video", { class: "cam", src: blobUrl, controls: true, autoplay: true, playsInline: true }) : null;
    const gate = !stream ? h("div", { class: "gate" },
      h("h2", {}, "Record here with this computer's camera"),
      h("p", {}, "The lines scroll beside the lens while you record. Each take you keep is filed under its video and scene on this machine; nothing is uploaded anywhere."),
      message ? h("p", { class: "error" }, message) : null,
      h("button", { class: "btn primary", type: "button", onclick: () => openCamera().catch(broke) }, icon("camera"), " Turn on the camera")) : null;
    const stage = h("div", { class: `stage ${state}` }, cam, playback, state === "review" || state === "saving" ? null : ui.prompt, ui.count, state === "rec" ? h("div", { class: "live" }, h("i"), ui.timer) : null, gate);

    ui.level = h("i", {});
    const panel = h("aside", { class: "panel" },
      h("div", { class: "spot" }, h("small", {}, `Shot ${at + 1} of ${scenes.length} · setup ${setupIndex + 1}, ${setup.where}`), h("b", {}, `Video ${item.video} · ${item.title}`), h("span", {}, `Scene ${item.scene}`)),
      h("dl", {}, h("dt", {}, "How"), h("dd", {}, item.cue), h("dt", {}, "Frame"), h("dd", {}, `${item.shot}, ${item.framing}`), h("dt", {}, "Light"), h("dd", {}, setup.lighting), h("dt", {}, "Sound"), h("dd", {}, setup.audio)),
      item.broll.length ? h("p", { class: "hint" }, `B-roll for this scene: ${item.broll.map((request) => request.what).join("; ")}`) : null,
      h("div", { class: "kept" }, h("h4", {}, kept.length ? `Takes kept (${kept.length})` : "No take kept yet"),
        kept.map((take, index) => h("div", { class: "row" }, h("span", {}, `Take ${index + 1} · ${clock(take.end - take.start)}${take.mark ? ` · ${take.mark}` : ""}${take.source === "studio" ? "" : ` · from footage (${take.file.split("/").pop()})`}`), take.source === "studio" ? h("button", { class: "btn quiet", type: "button", disabled: busy, onclick: () => remove(take) }, "Remove") : null)),
        kept.length > 1 ? h("p", { class: "hint" }, "The last take is used, unless one is marked good.") : null),
      stream ? h("div", { class: "sets" },
        h("div", { class: "level", title: "Microphone level" }, ui.level),
        pick("Camera", "camera", ui.devices?.video ?? []), pick("Microphone", "microphone", ui.devices?.audio ?? []),
        range("Text size", "size", 24, 84, 2, (value) => ` ${value}`), range("Pace", "wpm", 90, 220, 5, (value) => ` ${value} words a minute`),
        h("div", { class: "set" }, h("span", {}, "Scroll"), h("div", { class: "chips" }, ["timed", "manual"].map((mode) => h("button", { class: `chip${prefs.mode === mode ? " on" : ""}`, type: "button", onclick: () => { prefs.mode = mode; remember(); paint(); } }, mode === "timed" ? "Timed" : "By hand")))),
        h("label", { class: "set check" }, h("input", { type: "checkbox", checked: prefs.mirror, onchange: (event) => { prefs.mirror = event.target.checked; remember(); cam.classList.toggle("mirror", prefs.mirror); } }), h("span", {}, "Mirror the preview (the recording is never mirrored)")),
        h("p", { class: "hint" }, prefs.mode === "timed" ? "Space starts and stops a take. The lines scroll at your pace; the wheel or the arrow keys nudge them." : "Space starts and stops a take. Scroll with the wheel or the up and down arrows.")) : null,
      message && stream ? h("p", { class: "error" }, message) : null);

    const steps = state === "review" || state === "saving"
      ? h("div", { class: "steps" },
        h("button", { class: "btn", type: "button", disabled: state === "saving", onclick: discard }, "Redo"),
        h("button", { class: "btn primary", type: "button", disabled: state === "saving", onclick: () => keep("good") }, state === "saving" ? "Saving…" : [icon("check"), "Keep this take"]),
        h("button", { class: "btn", type: "button", disabled: state === "saving", title: "A part of the scene said again: used after the main take", onclick: () => keep("pickup") }, "Keep as a pickup"))
      : h("div", { class: "steps" },
        h("button", { class: "btn", type: "button", disabled: busy || at === 0, onclick: () => go(at - 1) }, "Back"),
        h("button", { class: `btn ${busy ? "stop" : "primary"}`, type: "button", disabled: !stream, onclick: () => (busy ? stop() : record()) }, busy ? [icon("stop"), state === "count" ? "Cancel" : "Stop"] : [h("i", { class: "dot" }), kept.length ? "Record another take" : "Record"]),
        h("button", { class: "btn", type: "button", disabled: busy || at === scenes.length - 1, onclick: () => go(at + 1) }, "Next scene"));
    root.replaceChildren(h("main", { class: "rec" }, h("div", { class: "work" }, stage, panel), steps));
    place();
  }

  const keys = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(event.target.tagName)) return;
    if (event.key === " ") { event.preventDefault(); if (state === "idle") record(); else if (state === "rec" || state === "count") stop(); }
    else if (event.key === "Enter" && state === "review") keep("good");
    else if ((event.key === "r" || event.key === "R") && state === "review") discard();
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); offset = Math.max(0, Math.min(travel(), offset + (event.key === "ArrowDown" ? 60 : -60))); place(); }
    else if (event.key === "ArrowRight") go(at + 1);
    else if (event.key === "ArrowLeft") go(at - 1);
  };
  addEventListener("keydown", keys);
  last = performance.now();
  frame = requestAnimationFrame(tick);
  if (!scenes.length) root.replaceChildren(h("div", { class: "empty" }, h("h3", {}, "Nothing to film"), h("p", {}, "Every video of this block is faceless.")));
  else loadTakes().then(paint, paint);

  return () => {
    gone = true;
    removeEventListener("keydown", keys);
    cancelAnimationFrame(frame);
    closeCamera();
    if (blobUrl) URL.revokeObjectURL(blobUrl);
  };
}
