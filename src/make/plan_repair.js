// Plan repairs for `launchclip make --stop-after storyboard`.
//
// A planned story's checks run before anyone sees it, and a check that fails
// on the plan fails on the render too. So a failing plan goes back to the
// planner with what the checks said, the way the critic's findings do after a
// render (critic_repair.js), and the better of the two plans is the one shown.
// No render is spent on it.
//
// The pure parts live here; the stage wiring lives in src/make/index.js.

export const DEFAULT_PLAN_REPAIRS = 1;
export const MAX_PLAN_REPAIRS = 3;
const MAX_PROBLEMS = 12;
const MAX_PER_CHECK = 4;

/** --plan-repairs → rounds (0 to MAX_PLAN_REPAIRS; default DEFAULT_PLAN_REPAIRS). */
export function planRepairBudget(value) {
  if (value === undefined || value === null || value === "") return DEFAULT_PLAN_REPAIRS;
  const rounds = Number(value);
  if (!Number.isInteger(rounds) || rounds < 0 || rounds > MAX_PLAN_REPAIRS) throw new Error(`--plan-repairs must be a whole number from 0 to ${MAX_PLAN_REPAIRS}; got ${value}`);
  return rounds;
}

// A finding that only informs does not hold a gate.
const holds = (finding) => typeof finding === "string" ? !finding.startsWith("warning: ") : !["warning", "info", "minor"].includes(finding?.severity);
const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim();

// Some gates list their errors, some only count them.
const list = (value) => (Array.isArray(value) ? value : []);

/** What a failed gate says went wrong, one line each. */
function gateLines(gate) {
  const lines = [];
  for (const entry of [...list(gate?.errors), ...list(gate?.findings).filter(holds)]) {
    const text = oneLine(typeof entry === "string" ? entry : entry?.detail ?? entry?.message ?? entry?.rule);
    const at = typeof entry === "object" && Number.isFinite(Number(entry?.at)) && entry.at !== null ? ` (at ${entry.at} s)` : "";
    const ids = typeof entry === "object" && Array.isArray(entry?.ids) && entry.ids.length ? ` [${entry.ids.join(", ")}]` : "";
    if (text && !lines.some((line) => line.startsWith(text))) lines.push(`${text}${at}${ids}`);
  }
  if (!lines.length) lines.push(oneLine(gate?.error ?? gate?.reason ?? gate?.summary) || "failed");
  return lines;
}

// Layout warnings about how the frame is filled. They never fail a plan on their own: only a look at the frame says whether space is empty or calm.
const PHONE_RULES = new Set(["lower-third-empty", "centre-of-mass"]);

/** What the layout check measured about a plan's use of the frame, one line each. */
export function phoneNotes(gates) {
  return [...new Set(list(gates?.layout?.findings).filter((finding) => PHONE_RULES.has(finding?.rule) && finding.severity === "warning").map((finding) => oneLine(finding.detail)).filter(Boolean))].slice(0, MAX_PER_CHECK);
}

/** The failed gates of a plan → the planner's known problems, each prefixed with its check. */
export function planProblems(gates, failed) {
  return failed.flatMap((name) => gateLines(gates[name]).slice(0, MAX_PER_CHECK).map((line) => `check (${name}): ${line}`)).slice(0, MAX_PROBLEMS);
}

/** A plan's failed checks → {checks: how many failed, problems: how many things they name, review?: the visual review's blocking and major findings}. */
export function planScore(gates, failed, review = null) {
  return { checks: failed.length, problems: failed.reduce((sum, name) => sum + gateLines(gates[name]).length, 0), ...(review ? { review: review.length } : {}) };
}

/**
 * Whether `after` is the better plan: fewer failed checks and review findings
 * together, or as many with the checks naming fewer problems. A plan that was
 * looked at is not beaten by one that was not, unless fewer checks fail.
 */
export function planImproved(before, after) {
  if (before.review !== undefined && after.review === undefined) return after.checks < before.checks;
  const failures = (score) => score.checks + (score.review ?? 0);
  return failures(after) < failures(before) || (failures(after) === failures(before) && after.problems < before.problems);
}
