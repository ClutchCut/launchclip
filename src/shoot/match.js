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
  const want = pairs(spokenWords(lines)), got = pairs(Array.isArray(heard) ? heard : spokenWords(heard));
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
    const mine = takes.filter((take) => take.status === "assigned" && take.video === video.id && take.scenes.includes(scene.id));
    const full = mine.filter((take) => take.mark !== "pickup" && take.mark !== "redo");
    const main = full.findLast((take) => take.mark === "good") ?? full.at(-1) ?? null;
    if (!main) { missing.push(key); continue; }
    chosen[key] = [main.id, ...mine.slice(mine.indexOf(main) + 1).filter((take) => take.mark === "pickup").map((take) => take.id)];
  }
  return { chosen, missing };
}
