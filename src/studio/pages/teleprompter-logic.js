// The parts of the teleprompter that are decisions, not drawing: what is
// remembered between visits, what each key does in each state, and where the
// picture and its crop guide sit in a window of any shape. No imports, so the
// page and the tests read the same file.

export const SIZE = Object.freeze({ min: 28, max: 104, step: 6 });
export const PACE = Object.freeze({ min: 90, max: 230, step: 10 });
export const BACKDROPS = Object.freeze(["picture", "black"]);
export const DEFAULT_PREFS = Object.freeze({ size: 56, wpm: 150, mode: "timed", mirrorText: false, mirrorPreview: true, backdrop: "picture", panel: false, clean: false, camera: "", microphone: "", at: {} });

const within = (value, range, fallback) => (Number.isFinite(Number(value)) ? Math.max(range.min, Math.min(range.max, Number(value))) : fallback);

/** What was stored (a JSON string, or nothing) → preferences that can be trusted: every field present, in range, of its kind. */
export function readPrefs(raw) {
  let stored = {};
  try { stored = JSON.parse(raw) ?? {}; } catch { /* first visit, or a damaged entry */ }
  if (typeof stored !== "object" || Array.isArray(stored)) stored = {};
  const d = DEFAULT_PREFS;
  return {
    size: within(stored.size, SIZE, d.size),
    wpm: within(stored.wpm, PACE, d.wpm),
    mode: stored.mode === "manual" ? "manual" : "timed",
    mirrorText: Boolean(stored.mirrorText),
    mirrorPreview: stored.mirrorPreview === undefined ? d.mirrorPreview : Boolean(stored.mirrorPreview),
    backdrop: BACKDROPS.includes(stored.backdrop) ? stored.backdrop : d.backdrop,
    panel: Boolean(stored.panel),
    // The clean view is remembered too: a window left on a prompter's display comes back as it was.
    clean: Boolean(stored.clean),
    camera: typeof stored.camera === "string" ? stored.camera : "",
    microphone: typeof stored.microphone === "string" ? stored.microphone : "",
    at: stored.at && typeof stored.at === "object" && !Array.isArray(stored.at) ? stored.at : {}
  };
}

/** The text size as a share of the default, for the settings ("100%"). */
export const sizePercent = (size) => Math.round((size / DEFAULT_PREFS.size) * 100);

/**
 * What a key does. event: {key, shiftKey, metaKey, ctrlKey, altKey, typing (the key was typed into a field)};
 * state: off | idle | count | rec | done; clean: the clean view is on.
 * → an action name, or null when the key is not the teleprompter's.
 */
export function keyAction(event, state, { clean = false } = {}) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.typing) return null;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const busy = state === "rec" || state === "count";
  if (key === " " || key === "Enter") return "main";
  if (key === "r") return busy ? "redo" : null;
  if (key === "p") return state === "rec" ? "pickup" : null;
  // Escape first stops a take, and only then leaves the clean view: a take is never kept or lost by a key meant for the view.
  if (key === "Escape") return busy ? "stop" : clean ? "clean" : null;
  if (key === "f") return event.shiftKey ? "fullscreen" : "clean";
  if (key === "s") return "panel";
  if (key === "b") return "backdrop";
  if (key === "m") return "mirrorText";
  if (key === "v") return "mirrorPreview";
  if (key === "t") return "mode";
  if (key === "ArrowDown") return "lineDown";
  if (key === "ArrowUp") return "lineUp";
  // Scenes change between takes, never during one.
  if (key === "ArrowRight") return busy ? null : "nextScene";
  if (key === "ArrowLeft") return busy ? null : "previousScene";
  if (key === "]") return "faster";
  if (key === "[") return "slower";
  if (key === "+" || key === "=") return "larger";
  if (key === "-" || key === "_") return "smaller";
  return null;
}

/**
 * Where the camera's picture lies in a view, and the part of it a video of another shape keeps.
 * The kept part is what is fitted to the view: in a wide window that is the whole picture; in a tall window a
 * vertical video's crop fills the height, and the sides of the picture that would be thrown away run off the edges.
 * view, video: {width, height}; aspect: "9:16" | "1:1" | "16:9" | null.
 * → {picture: {left, top, width, height}, guide: {left, top, width, height} | null}, in the view's pixels.
 */
export function pictureRects(view, video, aspect) {
  if (!(view.width > 0 && view.height > 0 && video.width > 0 && video.height > 0)) return { picture: null, guide: null };
  const [w, h] = String(aspect ?? "").split(":").map(Number);
  const have = video.width / video.height, wanted = w > 0 && h > 0 ? w / h : have;
  // The same shape as the camera: the whole picture is kept, and a guide would only be a frame around it.
  const same = Math.abs(wanted - have) < 0.01;
  const kept = same ? { width: video.width, height: video.height } : wanted < have ? { width: video.height * wanted, height: video.height } : { width: video.width, height: video.width / wanted };
  const scale = Math.min(view.width / kept.width, view.height / kept.height);
  const picture = { width: video.width * scale, height: video.height * scale };
  picture.left = (view.width - picture.width) / 2;
  picture.top = (view.height - picture.height) / 2;
  if (same) return { picture, guide: null };
  const guide = { width: kept.width * scale, height: kept.height * scale };
  guide.left = (view.width - guide.width) / 2;
  guide.top = (view.height - guide.height) / 2;
  return { picture, guide };
}

/**
 * How long to wait before sending a kept take again, or null when sending it again cannot help.
 * attempt: how many tries have failed before this one (0 for the first); status: the HTTP status, or null when the studio was not reached.
 * A phone drops off wifi for a moment; a take the studio refused (not video, no such scene) is refused the same way next time.
 */
export function uploadRetryDelay(attempt, status) {
  const worthIt = status === null || status === 408 || status === 429 || status >= 500;
  return worthIt ? [2000, 5000, 15000][attempt] ?? null : null;
}

/**
 * Add your voice: the screen pass a scene's voice is recorded over, or null. takes: the block's takes; the last screen pass
 * placed on the scene and not marked redo (with a voice already or not: a voice can be recorded again).
 */
export const screenPassFor = (takes, video, scene) => (takes ?? []).findLast((take) => take.pass === "screen" && take.status === "assigned" && take.mark !== "redo" && take.video === video && take.scenes?.includes(scene)) ?? null;
