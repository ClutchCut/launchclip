// One take for the whole video: the person records once and steps through the
// scenes with the teleprompter. → (or space) ends a scene and starts the next,
// R throws the scene's attempt away and starts it again, Esc stops. The
// recording never stops in between; what is kept is each scene's last
// attempt, as {scene, start, end} seconds into the recording. No imports, so
// the page and the tests read the same file.

/** What a key does while recording: "next" | "redo" | "stop" | null. */
export function oneTakeKey(event) {
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  if (event.key === "ArrowRight" || event.key === " " || event.key === "Enter") return "next";
  if (event.key === "r" || event.key === "R") return "redo";
  if (event.key === "Escape") return "stop";
  return null;
}

/** A run through scenes (ids, in order), from second `at` of the recording. */
export function startRun(scenes, at = 0) {
  return { scenes: [...scenes], index: 0, attempts: [{ scene: scenes[0], start: at, end: null, redone: false }], done: false };
}

/** The run after an action at second `at`. A next on the last scene stops. */
export function stepRun(run, action, at) {
  if (run.done) return run;
  const attempts = run.attempts.map((attempt, i) => (i === run.attempts.length - 1 ? { ...attempt, end: at, redone: action === "redo" } : attempt));
  if (action === "redo") return { ...run, attempts: [...attempts, { scene: run.scenes[run.index], start: at, end: null, redone: false }] };
  if (action === "next" && run.index + 1 < run.scenes.length) return { ...run, index: run.index + 1, attempts: [...attempts, { scene: run.scenes[run.index + 1], start: at, end: null, redone: false }] };
  return { ...run, attempts, done: true };
}

/** The spans kept: each scene's last attempt that was not redone, in scene order. */
export function runMarks(run) {
  const kept = new Map();
  for (const attempt of run.attempts) if (!attempt.redone && attempt.end !== null && attempt.end > attempt.start) kept.set(attempt.scene, { scene: attempt.scene, start: attempt.start, end: attempt.end });
  return run.scenes.filter((scene) => kept.has(scene)).map((scene) => kept.get(scene));
}

// A scene's lines as prompts to talk from, not a script: each sentence's first words.
export const bullets = (lines) => String(lines ?? "").split(/(?<=[.!?…])\s+/).map((line) => line.trim()).filter(Boolean).map((line) => { const words = line.split(/\s+/); return words.length > 6 ? `${words.slice(0, 6).join(" ")}…` : line; });
// What to show, as short steps: the plan's shows (or cue), split at its semicolons and full stops.
export const steps = (shows) => String(shows ?? "").split(/;\s*|(?<=\.)\s+/).map((step) => step.trim().replace(/\.$/, "")).filter(Boolean);
