// The film clock: a page script that runs before the game does and takes its
// time away from the wall. Every clock a browser game reads (animation frames,
// timers, performance.now, Date, CSS animations) then moves only when the
// camera asks for the next frame, and Math.random is dealt from a seed, so a
// slow computer films perfectly even motion and the same shot films the same
// way twice.
//
// window.__launchclipClock:
//   now              the film's time in milliseconds
//   step(ms)         move on: due timers first, then one animation frame
//   seed(n)          deal Math.random again from n (each shot starts alike)
//   wait(ms)         a promise on the real clock, for work that really loads
//
// Not covered: workers, <video> and Web Audio run on their own clocks. A game
// that steps its physics in a worker needs its stage to step it by hand.

/** Runs in the page (addInitScript), so it closes over nothing. */
export function installFilmClock({ seed = 1, epoch = Date.UTC(2026, 0, 1, 10), start = 1000 } = {}) {
  const RealDate = Date;
  const realTimeout = window.setTimeout.bind(window);
  let now = start;
  let nudge = 0;
  let nextId = 1;
  let frames = [];
  const timers = new Map();
  // Each look at the clock costs a hair, so a loop that works "for 7 ms" still ends.
  const time = () => { nudge = Math.min(nudge + 0.02, 1000); return now + nudge; };

  Object.defineProperty(performance, "now", { value: time, configurable: true });
  window.Date = class extends RealDate {
    constructor(...args) { if (args.length) super(...args); else super(epoch + now); }
    static now() { return epoch + now; }
  };
  window.requestAnimationFrame = (callback) => { frames.push({ id: nextId, callback }); return nextId++; };
  window.cancelAnimationFrame = (id) => { frames = frames.filter((frame) => frame.id !== id); };
  const add = (callback, delay, args, repeat) => {
    const ms = Math.max(0, Number(delay) || 0);
    timers.set(nextId, { at: now + ms, callback, args, every: repeat ? Math.max(1, ms) : 0 });
    return nextId++;
  };
  window.setTimeout = (callback, delay, ...args) => add(callback, delay, args, false);
  window.setInterval = (callback, delay, ...args) => add(callback, delay, args, true);
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };

  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const run = (callback, args) => {
    // One broken timer must not stop the film; the page's console carries it to the report.
    try { if (typeof callback === "function") callback(...args); } catch (error) { console.error(error); }
  };
  const cssStarts = new WeakMap();
  window.__launchclipClock = {
    get now() { return now; },
    seed(value) { state = value >>> 0; },
    wait: (ms) => new Promise((resolve) => { realTimeout(resolve, ms); }),
    step(ms) {
      const until = now + ms;
      // Timers in the order they fall due, each at its own moment. The cap ends a timer that re-arms itself at zero.
      for (let guard = 0; guard < 2000; guard += 1) {
        let due = null;
        for (const [id, timer] of timers) if (timer.at <= until && (!due || timer.at < due.timer.at)) due = { id, timer };
        if (!due) break;
        now = Math.max(now, due.timer.at);
        nudge = 0;
        if (due.timer.every) due.timer.at += due.timer.every; else timers.delete(due.id);
        run(due.timer.callback, due.timer.args);
      }
      now = until;
      nudge = 0;
      const batch = frames;
      frames = [];
      for (const { callback } of batch) run(callback, [now]);
      // Style sheet animations and transitions follow the same clock.
      for (const animation of document.getAnimations?.() ?? []) {
        if (!cssStarts.has(animation)) { cssStarts.set(animation, now - ms); animation.pause(); }
        const end = animation.effect?.getComputedTiming?.().endTime;
        const at = now - cssStarts.get(animation);
        if (Number.isFinite(end) && at >= end) animation.finish(); else animation.currentTime = at;
      }
    }
  };
}
