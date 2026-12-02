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
 * Screen + camera's capture, do then say: on a computer, the screens still to record first ("Record the screen"), then the
 * voices over them ("Add your voice"); on a phone, which cannot share its screen, one take of the camera ("Record the video").
 * cards: the storyboard's cards; computer: the browser can share a window. → {action: "screens"|"voices"|"run", cards, label} or null.
 */
export function screenStep(cards, { computer }) {
  const open = (cards ?? []).filter((card) => card.source === "film" && (card.part ?? 1) === 1 && !card.take && card.capture?.screen);
  if (!open.length) return null;
  const count = (list, one, many) => `${list.length} ${list.length === 1 ? one : many}`;
  if (!computer) return { action: "run", cards: open, label: `Record the video (${count(open, "scene", "scenes")})` };
  // A voice can be added as soon as its screen is recorded: waiting voices come first, the screens left after them.
  const voices = open.filter((card) => card.capture.voice);
  if (voices.length) return { action: "voices", cards: voices, label: `Add your voice (${count(voices, "scene", "scenes")})` };
  return { action: "screens", cards: open, label: `Record the screen (${count(open, "scene", "scenes")})` };
}

/** A screen + camera card's capture label: what tapping it does. */
export const screenLabel = (card, computer) => (!computer ? "Record on a computer, or tap to add the recording" : card.capture?.voice ? "Add your voice" : "Record the screen");
