// How many previews are alive at once. A preview is a whole page in a frame,
// so the gallery keeps only the ones on screen, and never more than a fixed
// number: the one shown longest ago gives way.
export const LIVE_LIMIT = 18;
// A card must stay on screen this long before its preview loads, so scrolling past it costs nothing.
export const SETTLE_MS = 160;
// The gap between one preview starting to load and the next.
export const MOUNT_GAP_MS = 45;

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
