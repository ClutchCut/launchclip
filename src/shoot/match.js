// Which video and scene a take belongs to (docs/guide/shoot-block.md). A slate
// decides when there is one and the words agree with it; otherwise the words
// decide, and only when one answer is clearly ahead. Everything else is
// reported as ambiguous or unmatched for a person to settle: nothing is guessed.
import { spokenWords } from "./plan.js";
import { findSlates } from "./slate.js";

// A take says a scene when it holds this share of the scene's word pairs; below
// MAYBE it is not that scene; a rival within MARGIN makes it ambiguous.
export const MATCH = Object.freeze({ SURE: 0.6, MAYBE: 0.35, MARGIN: 0.15, BROLL: 0.5, SPEECH_WORDS: 4 });

const STOP = new Set("a an and are as at be but by for from has have i in is it its of on or so that the this to was we with you your".split(" "));

function pairs(words) {
  if (words.length < 2) return new Set(words);
  const out = new Set();
  for (let i = 0; i < words.length - 1; i += 1) out.add(`${words[i]} ${words[i + 1]}`);
  return out;
}

/** The share of the scene's word pairs that the take says, 0–1. Retakes and extra words in the take do not lower it. */
export function saidShare(lines, heard) {
  // A transcriber writes "40" where the script says "forty".
  const plain = (token) => (token in NUMBERS ? String(NUMBERS[token]) : token);
  const want = pairs(spokenWords(lines).map(plain)), got = pairs((Array.isArray(heard) ? heard : spokenWords(heard)).map(plain));
  if (!want.size) return 0;
  let hit = 0;
  for (const pair of want) if (got.has(pair)) hit += 1;
  return hit / want.size;
}

const content = (value) => new Set(spokenWords(value).filter((word) => !STOP.has(word) && word.length > 2));
function describedShare(request, heard) {
  const want = content(`${request.what} ${request.under}`);
  if (!want.size) return 0;
  let hit = 0;
  for (const word of want) if (heard.has(word)) hit += 1;
  return hit / want.size;
}

/**
 * Cut one recording's transcript into takes at its slates. words: [{text,
 * start, end}]; duration: the file's length in seconds.
 * → [{start, end, words, slate: {video, kind, n} | null}]. Words before the
 * first slate are a take of their own when there is speech in them.
 */
export function splitAtSlates(words, duration) {
  const slates = findSlates(words);
  const last = words.length ? words[words.length - 1].end : 0;
  const end = Math.max(Number(duration) || 0, last);
  if (!slates.length) return [{ start: 0, end, words, slate: null }];
  const takes = [];
  const lead = words.slice(0, slates[0].from);
  if (lead.length >= MATCH.SPEECH_WORDS) takes.push({ start: 0, end: slates[0].start, words: lead, slate: null });
  slates.forEach((slate, index) => {
    const next = slates[index + 1];
    const body = words.slice(slate.to, next ? next.from : words.length);
    // The take starts where the slate ends and stops where the next slate starts.
    takes.push({ start: slate.end, end: next ? next.start : end, words: body, slate: { video: slate.video, kind: slate.kind, n: slate.n } });
  });
  return takes;
}

/**
 * Decide one take. take: {words, slate, name (the file's name, for B-roll)};
 * plan: a checked shoot plan.
 * → {status: "assigned"|"ambiguous"|"unmatched", by: "slate"|"words"|null,
 *    video, scenes: [ids], broll, score, why, candidates: [{video, scene|broll, score}]}
 */
export function matchTake(take, plan) {
  const heard = spokenWords(take.words.map((word) => word.text ?? word.word).join(" "));
  const filmed = plan.videos.map((video, index) => ({ video, n: index + 1 })).filter(({ video }) => video.kind === "filmed");
  const scored = filmed.flatMap(({ video }) => video.scenes.map((scene) => ({ video: video.id, scene: scene.id, score: Math.round(saidShare(scene.lines, heard) * 100) / 100 }))).sort((a, b) => b.score - a.score);
  const candidates = scored.filter((entry) => entry.score >= MATCH.MAYBE).slice(0, 4);
  const none = { video: null, scenes: [], broll: null, score: 0 };

  if (take.slate) {
    const target = plan.videos[take.slate.video - 1];
    const said = `"video ${take.slate.video}, ${take.slate.kind === "broll" ? "b-roll" : "scene"} ${take.slate.n}"`;
    if (!target || target.kind !== "filmed") return { ...none, status: "ambiguous", by: null, why: `the slate says ${said}, and the block has no filmed video ${take.slate.video}`, candidates };
    if (take.slate.kind === "broll") {
      const request = target.scenes.flatMap((scene) => scene.broll ?? [])[take.slate.n - 1];
      if (!request) return { ...none, status: "ambiguous", by: null, why: `the slate says ${said}, and video ${take.slate.video} has no B-roll ${take.slate.n}`, candidates: [] };
      return { status: "assigned", by: "slate", video: target.id, scenes: [], broll: request.id, score: 1, why: null, candidates: [] };
    }
    const scene = target.scenes[take.slate.n - 1];
    if (!scene) return { ...none, status: "ambiguous", by: null, why: `the slate says ${said}, and video ${take.slate.video} has ${target.scenes.length} scenes`, candidates };
    const own = saidShare(scene.lines, heard), rival = scored.find((entry) => !(entry.video === target.id && entry.scene === scene.id));
    // A slate is trusted unless the words plainly belong to another scene.
    if (own < MATCH.MAYBE && rival && rival.score >= MATCH.SURE) return { ...none, status: "ambiguous", by: null, why: `the slate says ${said}, but the words are those of ${rival.video}/${rival.scene}`, candidates: [{ video: target.id, scene: scene.id, score: Math.round(own * 100) / 100 }, ...candidates].slice(0, 4) };
    return { status: "assigned", by: "slate", video: target.id, scenes: [scene.id], broll: null, score: Math.round(own * 100) / 100, why: own < MATCH.MAYBE ? "the slate decided; few of the scene's words were heard" : null, candidates: [] };
  }

  if (heard.length >= MATCH.SPEECH_WORDS && scored[0]?.score >= MATCH.MAYBE) {
    const best = scored[0];
    // One take may run through several scenes of a video: it holds each scene it says.
    const scenes = scored.filter((entry) => entry.video === best.video && entry.score >= MATCH.SURE).map((entry) => entry.scene);
    const rival = scored.find((entry) => entry.video !== best.video || (!scenes.includes(entry.scene) && entry.score >= MATCH.MAYBE));
    if (best.score < MATCH.SURE) return { ...none, status: "ambiguous", by: null, why: `the words are nearest ${best.video}/${best.scene}, but only ${Math.round(best.score * 100)}% of it was heard`, candidates };
    if (rival && rival.video !== best.video && best.score - rival.score < MATCH.MARGIN) return { ...none, status: "ambiguous", by: null, why: `the words fit ${best.video}/${best.scene} and ${rival.video}/${rival.scene} equally`, candidates };
    const order = plan.videos.find((video) => video.id === best.video).scenes.map((scene) => scene.id);
    return { status: "assigned", by: "words", video: best.video, scenes: scenes.sort((a, b) => order.indexOf(a) - order.indexOf(b)), broll: null, score: best.score, why: null, candidates: [] };
  }

  // No scene: it may be B-roll, named by what is said over it or by its file name.
  const clue = content(`${heard.join(" ")} ${String(take.name ?? "").replace(/\.[a-z0-9]+$/i, "").replace(/[^a-z0-9]+/gi, " ")}`);
  const requests = filmed.flatMap(({ video }) => video.scenes.flatMap((scene) => (scene.broll ?? []).filter((request) => request.source === "film").map((request) => ({ video: video.id, broll: request.id, score: Math.round(describedShare(request, clue) * 100) / 100 })))).sort((a, b) => b.score - a.score);
  const [first, second] = requests;
  if (first?.score >= MATCH.BROLL && (!second || first.score - second.score >= MATCH.MARGIN)) return { status: "assigned", by: "words", video: first.video, scenes: [], broll: first.broll, score: first.score, why: null, candidates: [] };
  const near = requests.filter((entry) => entry.score >= MATCH.MAYBE).slice(0, 4);
  if (near.length) return { ...none, status: "ambiguous", by: null, why: "it may be B-roll, but its name and words fit more than one request or fit one only loosely", candidates: near };
  return { ...none, status: "unmatched", by: null, why: heard.length < MATCH.SPEECH_WORDS ? "no slate and no speech: name the file after the B-roll it is, or assign it by hand" : "the words fit no scene of this block", candidates: [...candidates, ...near].slice(0, 4) };
}

/**
 * For each filmed scene, the takes to use, in order. A scene's take is its
 * last one marked good, else its last one not marked redo (the same rule the
 * recording edit applies inside one file: the later attempt wins); pickups
 * recorded after it follow it.
 * takes: assigned takes in the order they were filmed.
 * → {chosen: {"<video>/<scene>": [takeId, …]}, missing: ["<video>/<scene>", …]}
 */
export function chooseTakes(plan, takes) {
  const chosen = {}, missing = [];
  for (const video of plan.videos) for (const scene of video.scenes ?? []) {
    const key = `${video.id}/${scene.id}`;
    // A screen pass still waiting for its voice is not a take yet.
    const mine = takes.filter((take) => take.status === "assigned" && take.video === video.id && take.scenes.includes(scene.id) && !(take.pass === "screen" && !take.camera));
    const full = mine.filter((take) => take.mark !== "pickup" && take.mark !== "redo");
    const main = full.findLast((take) => take.mark === "good") ?? full.at(-1) ?? null;
    if (!main) { missing.push(key); continue; }
    chosen[key] = [main.id, ...mine.slice(mine.indexOf(main) + 1).filter((take) => take.mark === "pickup").map((take) => take.id)];
  }
  return { chosen, missing };
}

// ---------------------------------------------------------------------------
// Inside one take. A person forgets the slate and runs straight on into the
// next scene, or stumbles and starts the scene again. The plan's lines are
// known, so both are read from the words: sortTake() cuts a take where it
// passes from one scene to the next, and keeps the attempt that says the
// scene best.

const NUMBERS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 };
// A scene's run of words must be at least this long to count; fewer is a phrase two scenes happen to share.
const RUN_WORDS = 3;
const PAD = Object.freeze({ BEFORE: 0.2, AFTER: 0.3, TIGHT: 0.12 });
// Words outside a scene's own are cut off a take only when there are at least this many: one stray word may be a mishearing.
const TRIM_WORDS = 2;

/** One token of a line as it is compared with a transcript: "forty" and "40" are the same word. */
const same = (token) => (token in NUMBERS ? String(NUMBERS[token]) : token);
/** A take's words as tokens, one per timed word (a word that is only punctuation is ""). */
const tokensOf = (words) => words.map((word) => same(spokenWords(word.text ?? word.word).join("")));
const linesOf = (lines) => spokenWords(lines).map(same);
const share = (lines, tokens) => {
  const want = pairs(linesOf(lines)), got = pairs(tokens.filter(Boolean));
  let hit = 0;
  for (const pair of want) if (got.has(pair)) hit += 1;
  return want.size ? hit / want.size : 0;
};

/**
 * Which scene of the video each word of a take belongs to: a word pair said in
 * exactly one scene marks its two words. → [{scene, from, to}] runs in the
 * order said (from/to are word indexes, to exclusive); words no scene claims
 * stay with the run before them.
 */
export function sceneRuns(words, video) {
  const tokens = tokensOf(words);
  const owner = new Map();
  for (const scene of video.scenes) for (const pair of pairs(linesOf(scene.lines))) owner.set(pair, owner.has(pair) && owner.get(pair) !== scene.id ? null : scene.id);
  const labels = tokens.map(() => null);
  let last = -1;
  for (let i = 0; i < tokens.length; i += 1) {
    if (!tokens[i]) continue;
    if (last >= 0) {
      const scene = owner.get(`${tokens[last]} ${tokens[i]}`);
      if (scene) { labels[last] = scene; labels[i] = scene; }
    }
    last = i;
  }
  const runs = [];
  for (let i = 0; i < labels.length; i += 1) {
    if (!labels[i]) continue;
    const run = runs.at(-1);
    if (run && run.scene === labels[i]) { run.last = i; run.count += 1; } else runs.push({ scene: labels[i], first: i, last: i, count: 1 });
  }
  // A few words that echo another scene are not a change of scene: a run says a fair part of its scene.
  const kept = [];
  const lines = Object.fromEntries(video.scenes.map((scene) => [scene.id, scene.lines]));
  for (const run of runs.filter((entry) => entry.count >= RUN_WORDS && share(lines[entry.scene], tokens.slice(entry.first, entry.last + 1)) >= MATCH.MAYBE)) {
    const before = kept.at(-1);
    if (before && before.scene === run.scene) { before.last = run.last; before.count += run.count; } else kept.push({ ...run });
  }
  // Each run ends where the longest pause before the next one starts falls.
  return kept.map((run, index) => {
    const next = kept[index + 1], previous = kept[index - 1];
    const cutBefore = (a, b) => { let at = b.first, gap = -1; for (let i = a.last + 1; i <= b.first; i += 1) { const pause = words[i].start - words[i - 1].end; if (pause > gap) { gap = pause; at = i; } } return at; };
    return { scene: run.scene, from: previous ? cutBefore(previous, run) : 0, to: next ? cutBefore(run, next) : words.length };
  });
}

/**
 * The attempt at a scene to keep, when a take holds more than one: an attempt
 * starts wherever the scene's opening words are said. The attempt that says
 * the most of the scene wins; the later of two equal ones.
 * → {from, to, attempts: [{from, to, score}], kept (index into attempts)}
 */
export function bestAttempt(words, scene) {
  const tokens = tokensOf(words), opening = linesOf(scene.lines).slice(0, 2);
  const starts = [];
  if (opening.length === 2) for (let i = 0; i < tokens.length - 1; i += 1) {
    let j = i + 1;
    while (j < tokens.length && !tokens[j]) j += 1;
    if (tokens[i] === opening[0] && tokens[j] === opening[1]) starts.push(i);
  }
  if (starts.length < 2) return { from: 0, to: words.length, attempts: [], kept: 0 };
  const attempts = starts.map((from, index) => ({ from: index === 0 ? 0 : from, to: starts[index + 1] ?? words.length })).map((attempt) => ({ ...attempt, score: Math.round(share(scene.lines, tokens.slice(attempt.from, attempt.to)) * 100) / 100 }));
  let kept = 0;
  attempts.forEach((attempt, index) => { if (attempt.score >= attempts[kept].score) kept = index; });
  return { from: attempts[kept].from, to: attempts[kept].to, attempts, kept };
}

/**
 * Where a scene's own words start and stop inside a take. Talk before the
 * scene ("okay, going again") and a sentence begun after it are not the scene:
 * they are cut off, but only when the scene's opening or closing words were
 * plainly heard and at least two other words lie beyond them, so a misheard
 * first or last word is never cut. → {from, to} (word indexes, to exclusive)
 */
export function sceneSpan(words, scene) {
  const tokens = tokensOf(words), lines = linesOf(scene.lines);
  let from = 0, to = words.length;
  if (lines.length < 2) return { from, to };
  const said = tokens.map((token, index) => ({ token, index })).filter((entry) => entry.token);
  const first = said.findIndex((entry, i) => entry.token === lines[0] && said[i + 1]?.token === lines[1]);
  if (first >= TRIM_WORDS) from = said[first].index;
  const last = said.findLastIndex((entry, i) => entry.token === lines.at(-1) && said[i - 1]?.token === lines.at(-2));
  if (last !== -1 && said.length - 1 - last >= TRIM_WORDS) to = said[last].index + 1;
  return from < to ? { from, to } : { from: 0, to: words.length };
}

const quote = (words) => words.slice(0, 14).map((word) => word.text ?? word.word).join(" ") + (words.length > 14 ? " …" : "");

/**
 * Decide one piece of a recording (what lies between two slates, or a whole
 * file), cutting it when it runs through several scenes. piece: {start, end,
 * words, slate, name}. → the takes it holds, in order: each {start, end,
 * heard, slate, …matchTake()'s decision, attempts?: {count, kept, dropped: [{start, end, heard}]}}.
 */
export function sortTake(piece, plan) {
  const whole = { start: piece.start, end: piece.end, slate: piece.slate, heard: quote(piece.words), ...matchTake(piece, plan) };
  if (whole.status !== "assigned" || whole.broll) return [whole];
  const video = plan.videos.find((entry) => entry.id === whole.video);
  const runs = sceneRuns(piece.words, video);
  const said = [...new Set(runs.map((run) => run.scene))];
  const tokens = tokensOf(piece.words);
  const spans = (from, to) => ({
    // A cut never falls inside the take's own first or last word: a transcriber's word times run into each other,
    // so when the neighbour is closer than the usual margin the cut keeps a short one (PAD.TIGHT) all the same.
    start: from === 0 ? piece.start : Math.round((piece.words[from].start - Math.min(PAD.BEFORE, Math.max(PAD.TIGHT, piece.words[from].start - piece.words[from - 1].end - 0.05))) * 100) / 100,
    end: to >= piece.words.length ? piece.end : Math.round((piece.words[to - 1].end + Math.min(PAD.AFTER, Math.max(PAD.TIGHT, piece.words[to].start - piece.words[to - 1].end - 0.05))) * 100) / 100
  });
  const single = (from, to, sceneId, by) => {
    const scene = video.scenes.find((entry) => entry.id === sceneId);
    const words = piece.words.slice(from, to);
    const attempt = bestAttempt(words, scene);
    // Inside the attempt kept, only the scene's own words: not what was said before it or begun after it.
    const own = sceneSpan(words.slice(attempt.from, attempt.to), scene);
    const best = { ...attempt, from: attempt.from + own.from, to: attempt.from + own.to };
    const kept = words.slice(best.from, best.to);
    const outside = { before: own.from > 0 ? quote(words.slice(attempt.from, best.from)) : null, after: best.to < attempt.to ? quote(words.slice(best.to, attempt.to)) : null };
    const take = { ...(outside.before || outside.after ? { trimmed: outside } : {}), ...spans(from + best.from, from + best.to), slate: by === "slate" ? piece.slate : null, heard: quote(kept), status: "assigned", by, video: video.id, scenes: [scene.id], broll: null, score: Math.round(share(scene.lines, tokens.slice(from + best.from, from + best.to)) * 100) / 100, why: null, candidates: [] };
    if (best.attempts.length > 1) take.attempts = { count: best.attempts.length, kept: best.kept + 1, dropped: best.attempts.filter((_, index) => index !== best.kept).map((attempt) => ({ ...spans(from + attempt.from, from + attempt.to), heard: quote(words.slice(attempt.from, attempt.to)) })) };
    return take;
  };
  // One scene (or none recognised, with a slate): the take as it was decided, trimmed to its best attempt.
  if (said.length <= 1) {
    const sceneId = whole.by === "slate" ? whole.scenes[0] : said[0] ?? whole.scenes[0];
    const take = single(0, piece.words.length, sceneId, whole.by);
    return [{ ...take, score: whole.by === "slate" ? whole.score : take.score, why: whole.why }];
  }
  // Several scenes in one take: cut it between them, if every part is clearly its scene.
  const slated = whole.by === "slate" ? whole.scenes[0] : null;
  const parts = runs.map((run) => single(run.from, run.to, run.scene, run.scene === slated && run === runs.find((entry) => entry.scene === slated) ? "slate" : "words"));
  // Two parts cut from one recording never share audio: where their margins would overlap, both stop at the middle.
  for (let i = 1; i < parts.length; i += 1) {
    if (parts[i - 1].end <= parts[i].start) continue;
    const middle = Math.round(((parts[i - 1].end + parts[i].start) / 2) * 100) / 100;
    parts[i - 1].end = middle;
    parts[i].start = middle;
  }
  if ((!slated || runs[0].scene === slated) && parts.every((part) => part.score >= MATCH.SURE)) return parts;
  const names = said.map((id) => `${video.id}/${id}`);
  return [{ ...whole, status: "ambiguous", by: null, video: null, scenes: [], score: 0,
    why: slated && runs[0].scene !== slated ? `the slate names ${video.id}/${slated}, but the take starts with the words of ${video.id}/${runs[0].scene} and runs through ${said.length} scenes` : `it runs through ${said.length} scenes (${names.join(", ")}) and could not be cut cleanly between them; assign it to ${video.id}/${said.join("+")} to use it for all of them, or to one`,
    candidates: parts.map((part) => ({ video: video.id, scene: part.scenes[0], score: part.score })).slice(0, 4) }];
}
