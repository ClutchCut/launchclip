// How many previews are alive at once. A preview is a whole page in a frame,
// so the gallery keeps only the ones on screen, and never more than a fixed
// number: the one shown longest ago gives way.
export const LIVE_LIMIT = 18;
// A card must stay on screen this long before its preview loads, so scrolling past it costs nothing.
export const SETTLE_MS = 160;
// The gap between one preview starting to load and the next.
export const MOUNT_GAP_MS = 45;

/**
 * The limits for this screen. A phone (a narrow or short screen, or a touch one) holds a third as many
 * previews and waits longer before loading one: it has less memory and a slower connection.
 * → {limit, settle (ms), gap (ms), margin (px past the screen a card may be and still count as on it)}
 */
export function liveLimits({ width = 1440, height = 900, coarse = false } = {}) {
  const phone = width <= 700 || height <= 500 || coarse;
  return phone ? { limit: 6, settle: 260, gap: 90, margin: 0 } : { limit: LIVE_LIMIT, settle: SETTLE_MS, gap: MOUNT_GAP_MS, margin: 40 };
}

export class LivePool {
  constructor(max = LIVE_LIMIT) { this.max = Math.max(1, max); this.ids = new Set(); }
  get size() { return this.ids.size; }
  has(id) { return this.ids.has(id); }
  /** Let a preview in (or mark it as just used). → the ids that must be let go to make room. */
  admit(id) {
    this.ids.delete(id);
    this.ids.add(id);
    const out = [];
    for (const old of this.ids) { if (this.ids.size <= this.max) break; this.ids.delete(old); out.push(old); }
    return out;
  }
  release(id) { return this.ids.delete(id); }
  /** Of the ids that want a preview (in order), the ones there is room for now, let in. */
  refill(waiting) {
    const let_in = [];
    for (const id of waiting) { if (this.ids.size >= this.max) break; if (!this.ids.has(id)) { this.ids.add(id); let_in.push(id); } }
    return let_in;
  }
  clear() { const all = [...this.ids]; this.ids.clear(); return all; }
}
