// What the storyboard page decides from the storyboard API's state, with no DOM: kept apart so it can be tested.

/** The one main button, following the stage: capture what is the person's, then make the video, then approve the draft.
 * → {step: "capture"|"make"|"approve", label, disabled}. */
export function mainStep(state) {
  const notes = state.notes ?? [];
  const approved = (start) => notes.some((note) => note.mark === "approve" && note.status === "open" && !note.scene && note.note.startsWith(start));
  // A video of its own (made from a prompt) is approved here and rendered by its agent: nothing of the person's is required.
  if (state.single && !state.latest) return { step: "make", label: approved("Storyboard approved") ? "Approved" : "Approve → render", disabled: approved("Storyboard approved") || !state.planned || Boolean(state.job?.running) };
  // What holds the video back is what the person says to camera; B-roll still to collect never does.
  const left = (state.cards ?? []).filter((card) => card.source === "film" && (card.part ?? 1) === 1 && !card.take).length;
  if (left > 0) return { step: "capture", label: `Capture (${left} to go)`, disabled: false };
  // Made: a draft rendered from the approved storyboard is what is approved next.
  if (state.latest && approved("Storyboard approved")) return { step: "approve", label: approved("Draft approved") ? "Approved" : "Approve", disabled: approved("Draft approved") || Boolean(state.job?.running) };
  return { step: "make", label: "Make my video", disabled: Boolean(state.job?.running) };
}

/** A scene's last note and the agent's answer to it, or null. */
export function lastExchange(notes, scene) {
  const note = (notes ?? []).filter((entry) => entry.scene === scene && entry.mark === "change").at(-1);
  return note ? { note: note.note, reply: note.reply ?? null, open: note.status === "open" } : null;
}

/** The newest change to a scene still to be looked at, or null: its Undo is the one on the card. */
export const newestChange = (changes, scene) => (changes ?? []).filter((change) => change.status === "new" && change.scenes.includes(scene)).at(-1) ?? null;

/** Grid or list, as the person last chose it on this browser. */
export const LAYOUT_KEY = "launchclip.storyboard.layout";
export function readLayout(storage) {
  try { return storage?.getItem(LAYOUT_KEY) === "list" ? "list" : "grid"; } catch { return "grid"; }
}

/** A card the person still has to film, record or add a clip for: a capture with no take yet. */
export const needsCapture = (card) => Boolean(card?.capture && !card.capture.optional && !card.take);

/** "To capture": how many cards are left, and whether a card shows with the filter on or off. */
export function captureFilter(cards, on) {
  // A filmed line split into several cards (one a sentence) is one capture: count each scene or B-roll shot once.
  const left = new Set((cards ?? []).filter(needsCapture).map((card) => card.capture.scene ? `scene:${card.capture.scene}` : card.capture.broll ? `broll:${card.capture.broll}` : `card:${card.id}`)).size;
  return { left, shows: (card) => !on || needsCapture(card) };
}

/**
 * A Screen + camera video's steps, in order, each with its progress: 1 the screens, 2 the voice over them, and the scenes said
 * to camera. cards: the storyboard's cards. → [{id: "screens"|"voices"|"camera", n, label, done, total}] (empty for any other video)
 */
// One card a filmed scene: a planned scene that is part of a longer one names the same scene, and counts once.
const byScene = (cards, keep = () => true) => { const seen = new Set(); return (cards ?? []).filter((card) => card.source === "film" && (card.part ?? 1) === 1 && card.capture?.scene && keep(card) && !seen.has(card.capture.scene) && seen.add(card.capture.scene)); };

export function captureSteps(cards) {
  const first = byScene(cards);
  const screens = first.filter((card) => card.capture.screen);
  if (!screens.length) return [];
  const camera = first.filter((card) => !card.capture.screen);
  return [
    { id: "screens", n: 1, label: "Record the screens", done: screens.filter((card) => card.steps?.screen || card.take).length, total: screens.length },
    { id: "voices", n: 2, label: "Add your voice", done: screens.filter((card) => card.steps?.voice || card.take).length, total: screens.length },
    ...(camera.length ? [{ id: "camera", n: 3, label: "Film to camera", done: camera.filter((card) => card.take).length, total: camera.length }] : [])
  ];
}

/**
 * The cards a step works on now: the screens still to record, the voices whose screen is recorded, the scenes to camera
 * still to film. On a phone, which cannot share its screen, the screen scenes are one take of the camera ("run").
 */
export function stepCards(cards, id, { computer = true } = {}) {
  const first = byScene(cards, (card) => !card.take);
  if (id === "camera") return first.filter((card) => !card.capture.screen);
  const screens = first.filter((card) => card.capture.screen);
  if (!computer || id === "run") return screens;
  return id === "screens" ? screens.filter((card) => !card.steps?.screen && !card.capture.voice) : screens.filter((card) => card.steps?.screen || card.capture.voice);
}

/**
 * The main button on a Screen + camera storyboard: the next step, in order. → {action, cards, label} or null when every
 * step is done (or the video is not Screen + camera). computer: the browser can share a window.
 */
export function screenStep(cards, { computer }) {
  const steps = captureSteps(cards);
  if (!steps.length) return null;
  const count = (list) => `${list.length} ${list.length === 1 ? "scene" : "scenes"}`;
  if (!computer) {
    // A phone adds the voices over screens recorded on the computer (the teleprompter), and records the rest in one take of the camera.
    const voices = stepCards(cards, "voices");
    if (voices.length) return { action: "voices", cards: voices, label: `2 · Add your voice (${count(voices)})` };
    const run = stepCards(cards, "run", { computer });
    if (run.length) return { action: "run", cards: run, label: `Record the video (${count(run)})` };
  } else {
    for (const id of ["screens", "voices"]) {
      const list = stepCards(cards, id);
      if (list.length) return { action: id, cards: list, label: `${id === "screens" ? "1 · Record the screens" : "2 · Add your voice"} (${count(list)})` };
    }
  }
  const camera = stepCards(cards, "camera");
  return camera.length ? { action: "camera", cards: camera, label: `3 · Film to camera (${count(camera)})` } : null;
}

/** How a screen pass's length compares with the scene's aim: under, about right (within a fifth), or long. */
export const aimState = (seconds, aim) => (!(aim > 0) ? null : seconds < aim * 0.8 ? "under" : seconds > aim * 1.2 ? "long" : "about right");

/** A screen + camera card's capture label: what tapping it does. */
export const screenLabel = (card, computer) => (!computer ? "Record on a computer, or tap to add the recording" : card.capture?.voice ? "Add your voice" : "Record the screen");

/** A scene named in a few words: its first ones, cut at the end of the first sentence if that comes sooner. */
export function shortLabel(text, words = 6) {
  const first = String(text ?? "").replace(/\s+/g, " ").trim().split(/(?<=[.!?…])\s/)[0];
  const list = first.split(" ").filter(Boolean);
  return list.length > words ? `${list.slice(0, words).join(" ")}…` : first.replace(/[.!?…]$/, "");
}
