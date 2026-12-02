// A video's storyboard as cards: one card for each thing the viewer sees,
// in order, saying what is said, what is seen and where the picture comes
// from. The cards are worked out, never stored: from the plan alone at first,
// then with the takes that were kept, then with the scenes of the planned
// video. The shot list is the same cards, those to film or collect.
import { ESTIMATE, slateLine, spokenWords } from "./plan.js";
import { chooseTakes } from "./match.js";

/** Where a card's picture comes from. film: the person to camera. collect: B-roll they film. library: B-roll found for them. graphic: a motion or drawn scene. voice: narration with pictures over it. */
export const CARD_SOURCES = Object.freeze(["film", "collect", "library", "graphic", "voice"]);
const BROLL_SOURCE = Object.freeze({ film: "collect", library: "library", draw: "graphic" });
const round = (seconds) => Math.round(seconds * 100) / 100;
const sentences = (text) => (String(text).match(/[^.!?…]+[.!?…]+["”’)]*|[^.!?…]+$/g) ?? []).map((part) => part.trim()).filter(Boolean);
const wordsIn = (text) => spokenWords(text).length;

/** Where a phrase starts in a line, as a share of the line's words (0 when it is not found). */
function phraseAt(line, phrase) {
  const all = spokenWords(line), part = spokenWords(phrase);
  if (!part.length) return 0;
  for (let i = 0; i + part.length <= all.length; i += 1) if (part.every((word, k) => all[i + k] === word)) return i / all.length;
  return 0;
}

/**
 * The cards of one video.
 * options: takes (the block's takes), story (the planned video's resolved story, when it is planned), words (its narration words).
 * → {video: {id, n, title, kind}, stage: "plan" | "planned", cards: [...], to_film: {total, done}}
 * A card: {id, n, source, state, says, shows, how, setup, slate, start, end, seconds, take, scene, planned, under}
 *   state: "to film" | "filmed" | "to collect" | "collected" | "found for you" | "made for you" | "not in the plan yet"
 *   scene: the id of the planned scene it is, once planned; under: for B-roll, the id of the spoken card it plays under.
 *   capture: what the person captures for it, {scene, screen?} (every sentence card of a scene names the same scene: it is filmed once; screen: recorded as screen + camera) or {broll}; absent when nothing is theirs to capture.
 */
export function videoCards(plan, videoId, { takes = [], story = null, words = null } = {}) {
  const index = plan.videos.findIndex((entry) => entry.id === videoId);
  if (index < 0) throw new Error(`no video ${videoId} in this plan`);
  const video = plan.videos[index], n = index + 1;
  const { chosen } = chooseTakes(plan, takes);
  const byId = new Map(takes.map((take) => [take.id, take]));
  const takeOf = (ids) => { const take = byId.get((ids ?? [])[0]); return take ? { id: take.id, file: take.file, start: take.start, seconds: round(take.end - take.start), source: take.source } : null; };
  const cards = [];

  if (video.kind === "filmed") {
    let clock = 0, brollN = 0;
    // Screen + camera: each scene is a recording of the screen and the camera together, talked through live.
    const style = video.style === "screen-camera";
    for (const [sceneIndex, scene] of video.scenes.entries()) {
      // A scene said to camera inside it (to_camera) is filmed like any line to camera.
      const screen = style && !scene.to_camera;
      const seconds = scene.seconds ?? Math.max(1, Math.round(wordsIn(scene.lines) / ESTIMATE.WORDS_PER_SECOND));
      const take = takeOf(chosen[`${video.id}/${scene.id}`]);
      const setup = plan.setups.find((entry) => entry.id === scene.setup);
      // Do, then say: the screen recorded and its voice still to come (the card asks for the voice, on that take). One marked redo is not counted.
      const waiting = screen && !take ? takes.findLast((entry) => entry.pass === "screen" && !entry.camera && entry.mark !== "redo" && entry.status === "assigned" && entry.video === video.id && entry.scenes.includes(scene.id)) : null;
      // Its two steps, marked off as they are done: the screen (the screen pass, or a take that has it), then the voice (a take).
      const screenTake = screen ? (take ? byId.get(take.id) : waiting) : null;
      const steps = screen ? { screen: screenTake ? { take: screenTake.id, start: screenTake.start, seconds: round((screenTake.screen_end ?? screenTake.end) - screenTake.start) } : null, voice: Boolean(take) } : null;
      // One card a sentence, so the storyboard shows every beat of the video; the scene is filmed once, so only its first card is a thing to film.
      // A screen + camera scene is one card: it is recorded in one go, talked through live.
      const lines = screen ? [scene.lines.replace(/\s+/g, " ").trim()] : sentences(scene.lines), total = wordsIn(scene.lines) || 1;
      const parts = [];
      let at = clock;
      for (const [k, line] of lines.entries()) {
        const length = seconds * (wordsIn(line) / total);
        parts.push({
          id: k ? `${scene.id}-${k + 1}` : scene.id, source: "film", state: take ? "filmed" : waiting ? "voice to add" : "to film", says: line,
          shows: screen ? (scene.shows ?? "Your screen, with you in the corner") : k ? "You, or a graphic for this line" : `You, to camera: ${scene.shot}, ${scene.framing}`, how: k ? null : scene.cue,
          setup: setup ? { id: setup.id, where: setup.where } : null, slate: k ? null : slateLine(n, sceneIndex + 1), start: at, end: at + length, seconds: length, take, scene: null, planned: false, under: null, words: wordsIn(line), capture: { scene: scene.id, ...(screen ? { screen: true } : {}), ...(waiting ? { voice: waiting.id } : {}) }, ...(steps ? { steps, aim: Math.round(seconds) } : {}), ...(lines.length > 1 ? { part: k + 1 } : {})
        });
        at += length;
      }
      cards.push(...parts);
      for (const request of scene.broll ?? []) {
        brollN += 1;
        const source = BROLL_SOURCE[request.source] ?? "graphic";
        const mine = source === "collect" ? takeOf(takes.filter((entry) => entry.status === "assigned" && entry.video === video.id && entry.broll === request.id).map((entry) => entry.id)) : null;
        // It plays under the sentence that holds its phrase, from where the phrase falls in it.
        const home = parts.find((part) => phraseAt(part.says, request.under) > 0 || spokenWords(part.says).join(" ").startsWith(spokenWords(request.under).join(" "))) ?? parts[0];
        const from = home.start + home.seconds * phraseAt(home.says, request.under), length = Math.max(1, Math.round(wordsIn(request.under) / ESTIMATE.WORDS_PER_SECOND));
        cards.push({
          id: `${scene.id}/${request.id}`, source, state: source === "collect" ? (mine ? "collected" : "to collect") : source === "library" ? "found for you" : "made for you",
          says: request.under, shows: request.what, how: request.why ?? null, setup: null, slate: source === "collect" ? slateLine(n, brollN, "broll") : null,
          start: from, end: Math.min(home.end, from + length), seconds: length, take: mine, scene: null, planned: false, under: home.id, words: 0, ...(source === "collect" ? { capture: { broll: request.id } } : {})
        });
      }
      clock += seconds;
    }
  } else {
    let clock = 0;
    for (const [i, sentence] of sentences(video.script).entries()) {
      const seconds = Math.max(1, Math.round((wordsIn(sentence) / ESTIMATE.WORDS_PER_SECOND) * 10) / 10);
      cards.push({ id: `v${i + 1}`, source: "voice", state: "made for you", says: sentence, shows: "A picture or a graphic for this line, chosen when the video is planned", how: null, setup: null, slate: null, start: clock, end: clock + seconds, seconds, take: null, scene: null, planned: false, under: null, words: wordsIn(sentence) });
      clock += seconds;
    }
  }

  const planned = Array.isArray(story?.scenes) && story.scenes.some((scene) => typeof scene.start === "number" && typeof scene.end === "number");
  if (planned) joinPlanned(cards, story, words ?? [], video.kind);
  // What there is to capture is counted from the plan's own cards (a scene split into sentences is filmed once), before a planned video's cards are reduced to what it shows.
  const filming = cardsToFilm(cards).map((card) => ({ take: card.take }));
  if (planned) showPlanned(cards, story);
  cards.sort((a, b) => a.start - b.start || (a.under ? 1 : 0) - (b.under ? 1 : 0));
  cards.forEach((card, i) => { card.n = i + 1; card.start = round(card.start); card.end = round(card.end); card.seconds = round(card.end - card.start); delete card.words; });
  return { video: { id: video.id, n, title: video.title, kind: video.kind }, stage: planned ? "planned" : "plan", cards, to_film: { total: filming.length, done: filming.filter((card) => card.take).length } };
}

/**
 * The planned video is the truth for what renders. Its scenes become cards; a plan card is given its real time from the narration
 * (the script's words, in order), and a B-roll or voice card whose stretch a planned scene covers becomes that scene.
 */
function joinPlanned(cards, story, words, kind) {
  // The spoken cards share the narration out between them by their word counts, in order.
  const spoken = cards.filter((card) => card.words > 0), total = spoken.reduce((sum, card) => sum + card.words, 0);
  const timed = words.filter((word) => typeof word.start === "number" && typeof word.end === "number");
  if (timed.length && total) {
    let seen = 0;
    for (const card of spoken) {
      const first = Math.min(timed.length - 1, Math.round((seen / total) * timed.length)), last = Math.max(first, Math.min(timed.length - 1, Math.round(((seen + card.words) / total) * timed.length) - 1));
      const was = { start: card.start, end: card.end };
      card.start = timed[first].start; card.end = timed[last].end;
      // B-roll under it keeps its place inside the line.
      for (const extra of cards.filter((entry) => entry.under === card.id)) {
        const share = was.end > was.start ? (extra.start - was.start) / (was.end - was.start) : 0, length = extra.end - extra.start;
        extra.start = card.start + share * (card.end - card.start); extra.end = Math.min(card.end, extra.start + length);
      }
      seen += card.words;
    }
  }
  const overlap = (a, b) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
  const label = (scene) => { const params = scene.params ?? {}; const text = [params.headline, params.title, params.text, params.caption, params.label].find((value) => typeof value === "string" && value.trim()); return text ? `${text.trim()} (${scene.module})` : scene.module; };
  const scenes = story.scenes.filter((scene) => typeof scene.start === "number" && typeof scene.end === "number").slice().sort((a, b) => a.start - b.start);
  const taken = new Set();
  for (const scene of scenes) {
    // A B-roll request, or a faceless line, that this scene covers most of is this scene.
    const candidates = cards.filter((card) => !card.scene && !taken.has(card.id) && (card.under || card.source === "voice") && overlap(card, scene) > 0.5 * Math.min(card.end - card.start, scene.end - scene.start));
    const match = candidates.sort((a, b) => overlap(b, scene) - overlap(a, scene))[0];
    if (match) {
      taken.add(match.id);
      Object.assign(match, { scene: scene.id, planned: true, start: scene.start, end: scene.end, shows: match.source === "voice" ? label(scene) : `${match.shows} (${scene.module})` });
    } else {
      cards.push({ id: scene.id, source: "graphic", state: "made for you", says: timed.filter((word) => word.start >= scene.start - 0.05 && word.start < scene.end - 0.05).map((word) => word.text).join(" "), shows: label(scene), how: null, setup: null, slate: null, start: scene.start, end: scene.end, seconds: scene.end - scene.start, take: null, scene: scene.id, planned: true, under: null, words: 0 });
    }
  }
  for (const card of cards) {
    if (card.source === "film") card.planned = true;
    else if (!card.scene) { card.state = card.take ? card.state : card.source === "collect" ? card.state : "not in the plan yet"; card.planned = false; }
  }
  // A faceless video's lines are all planned scenes now, whichever line each scene was matched to.
  if (kind === "faceless") for (const card of cards) if (card.source === "voice" && !card.scene) card.state = "not in the plan yet";
}

/** Shorter than this, a stretch of the person alone between two scenes is not a card of its own. */
const ALONE_MIN_SECONDS = 0.8;

/**
 * A planned video's cards are what it shows, in order: its scenes, and the person alone where no scene covers their footage.
 * A filmed line is not a card beside the scenes laid over it (that counted the video twice); a stretch of it that nothing
 * covers becomes a card of its own and keeps the line's take.
 */
function showPlanned(cards, story) {
  const spans = story.scenes.filter((scene) => typeof scene.start === "number" && typeof scene.end === "number").map((scene) => [scene.start, scene.end]).sort((a, b) => a[0] - b[0]);
  // A line still to film keeps its card: that is where it is captured from.
  const lines = cards.filter((card) => card.source === "film" && card.take);
  for (const line of lines) cards.splice(cards.indexOf(line), 1);
  for (const line of lines) {
    let from = line.start, k = 0;
    const gaps = [];
    for (const [start, end] of spans) {
      if (end <= from || start >= line.end) continue;
      if (start > from) gaps.push([from, start]);
      from = Math.max(from, end);
    }
    if (from < line.end) gaps.push([from, line.end]);
    for (const [start, end] of gaps.filter(([a, b]) => b - a >= ALONE_MIN_SECONDS)) {
      k += 1;
      const { part, ...rest } = line;
      cards.push({ ...rest, id: k === 1 ? line.id : `${line.id}-${k}`, shows: line.capture?.screen ? line.shows : "You, to camera", start, end, seconds: end - start, planned: true });
    }
  }
}

/** The shot list of one video: its cards to film or collect. */
export const cardsToFilm = (cards) => cards.filter((card) => (card.source === "film" && (card.part ?? 1) === 1) || card.source === "collect");
