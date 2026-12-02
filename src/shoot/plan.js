// The shoot plan of a block (docs/guide/shoot-block.md): a few setups and, for
// each filmed video, the scenes to film. checkPlan() is the contract: a filmed
// video's scenes say its script word for word, in order, so what is filmed is
// what was written. shootSheet() merges every video's scenes into one list
// ordered by setup, so everything filmed in one place is filmed together.
import { SCRIPT_FORMATS } from "../script_check.js";

export const SHOOT_PLAN_SCHEMA = "launchclip.shoot-plan.v1";
export const PLAN_FILE = "shoot-plan.json";
export const VIDEO_KINDS = Object.freeze(["filmed", "faceless"]);
export const VIDEO_FORMATS = Object.freeze(SCRIPT_FORMATS.filter((format) => format !== "long-form"));
export const SHOT_SIZES = Object.freeze(["wide", "medium", "medium-close", "close"]);
export const BROLL_SOURCES = Object.freeze(["film", "library", "draw"]);
export const BLOCK_VIDEOS_MAX = 20;
// Editing styles that change how a filmed video is captured: screen-camera records the screen and the camera together
// (kit/layouts/screen-camera.json), and its takes are composed into the look before they are joined.
export const CAPTURE_STYLES = Object.freeze(["screen-camera"]);
// The shape the block's videos are made in, when the plan says: it decides how to hold the camera.
export const BLOCK_ASPECTS = Object.freeze(["9:16", "16:9", "1:1"]);
const HOLD = Object.freeze({ "9:16": "Film upright: these videos are tall (9:16). A camera held sideways loses two thirds of its picture.", "16:9": "Film sideways: these videos are wide (16:9).", "1:1": "These videos are square (1:1): film upright and keep yourself in the middle of the frame." });
/** What the person filming is told about how to hold the camera, or null when the plan does not say the shape. */
export const holdLine = (aspect) => HOLD[aspect] ?? null;
// B-roll plays under a phrase, not a paragraph: the cut is placed on these words.
export const BROLL_PHRASE_WORDS = 10;
// The estimate: a line is said at 2.5 words a second; a scene costs three times
// its length to film (a slate, two takes, a breath); a setup takes five minutes
// to light and frame; a B-roll shot to film takes a minute.
export const ESTIMATE = Object.freeze({ WORDS_PER_SECOND: 2.5, TAKES: 3, SETUP_MINUTES: 5, BROLL_MINUTES: 1 });

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const text = (value) => (typeof value === "string" ? value.trim() : "");

/** The words of a line as they are compared: lower case, no punctuation, "don't" and "dont" alike. */
export function spokenWords(value) {
  return String(value ?? "").toLowerCase().replace(/[‘’']/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
}

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
/** 0–99 as it is said: 3 → "three", 21 → "twenty-one". */
export function numberWord(n) {
  if (!Number.isInteger(n) || n < 0 || n > 99) throw new Error(`numberWord takes 0 to 99, not ${n}`);
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ""}`;
}

/** What to say before a take: "video three, scene two"; before a B-roll shot: "video three, b-roll one". */
export function slateLine(video, n, kind = "scene") {
  return `video ${numberWord(video)}, ${kind === "broll" ? "b-roll" : "scene"} ${numberWord(n)}`;
}

const quote = (words, from, count = 6) => {
  const slice = words.slice(from, from + count).join(" ");
  return `"${from > 0 ? "… " : ""}${slice}${from + count < words.length ? " …" : ""}"`;
};

/**
 * Where a video's scenes stop saying its script, as one sentence, or null when
 * they cover it exactly.
 */
export function coverageError(script, scenes) {
  const want = spokenWords(script);
  const said = scenes.flatMap((scene) => spokenWords(scene.lines).map((word) => ({ word, scene: scene.id })));
  const at = want.findIndex((word, index) => said[index]?.word !== word);
  if (at === -1 && said.length === want.length) return null;
  if (at === -1) return `scene ${said[want.length].scene} says words the script does not have: ${quote(said.map((entry) => entry.word), want.length)}`;
  if (at >= said.length) return `the script goes on after the last scene: ${quote(want, at)}`;
  return `at word ${at + 1} the script says ${quote(want, at)} and scene ${said[at].scene} says ${quote(said.map((entry) => entry.word), at)}`;
}

/**
 * Check a plan and fill in what follows from it (a scene's seconds from its
 * words). → {plan, errors}: errors is empty when the plan can be filmed.
 */
export function validatePlan(input) {
  const errors = [];
  const bad = (message) => { errors.push(message); };
  if (!input || typeof input !== "object" || Array.isArray(input)) return { plan: null, errors: ["the plan is not a JSON object"] };
  if (input.schema !== SHOOT_PLAN_SCHEMA) bad(`schema must be "${SHOOT_PLAN_SCHEMA}"`);
  if (input.aspect !== undefined && !BLOCK_ASPECTS.includes(input.aspect)) bad(`aspect must be one of ${BLOCK_ASPECTS.join(", ")}: the shape the videos are made in`);
  const setups = [];
  for (const [index, entry] of (Array.isArray(input.setups) ? input.setups : []).entries()) {
    const id = text(entry?.id), label = `setup ${id || index + 1}`;
    if (!ID.test(id)) bad(`${label}: id must be lower-case letters, digits and dashes`);
    else if (setups.some((setup) => setup.id === id)) bad(`${label}: the id is used twice`);
    for (const field of ["where", "lighting", "camera", "audio"]) if (!text(entry?.[field])) bad(`${label}: ${field} is missing (say it in a few words, as you would to the person filming)`);
    setups.push({ id, where: text(entry?.where), lighting: text(entry?.lighting), camera: text(entry?.camera), audio: text(entry?.audio), ...(text(entry?.notes) ? { notes: text(entry.notes) } : {}) });
  }
  const videos = [];
  const list = Array.isArray(input.videos) ? input.videos : [];
  if (!list.length) bad("videos is empty: a block has at least one video");
  if (list.length > BLOCK_VIDEOS_MAX) bad(`a block holds at most ${BLOCK_VIDEOS_MAX} videos; this one has ${list.length}`);
  for (const [index, entry] of list.entries()) {
    const id = text(entry?.id), label = `video ${id || index + 1}`;
    if (!ID.test(id)) bad(`${label}: id must be lower-case letters, digits and dashes`);
    else if (videos.some((video) => video.id === id)) bad(`${label}: the id is used twice`);
    if (!text(entry?.title)) bad(`${label}: title is missing`);
    if (!VIDEO_KINDS.includes(entry?.kind)) bad(`${label}: kind must be ${VIDEO_KINDS.join(" or ")}`);
    if (!VIDEO_FORMATS.includes(entry?.format)) bad(`${label}: format must be one of ${VIDEO_FORMATS.join(", ")}`);
    if (!text(entry?.script)) bad(`${label}: script is missing`);
    if (entry?.style !== undefined && !(entry?.kind === "filmed" && CAPTURE_STYLES.includes(entry.style))) bad(`${label}: style must be ${CAPTURE_STYLES.join(" or ")}, on a filmed video`);
    const scenes = [];
    // B-roll is numbered through the video, not the scene: "video one, b-roll two" names one request.
    const requested = [];
    const given = Array.isArray(entry?.scenes) ? entry.scenes : [];
    if (entry?.kind === "faceless" && given.length) bad(`${label}: a faceless video is not filmed, so it has no scenes`);
    if (entry?.kind === "filmed" && !given.length) bad(`${label}: a filmed video needs scenes`);
    for (const [at, item] of given.entries()) {
      const sceneId = text(item?.id), where = `${label} scene ${sceneId || at + 1}`;
      if (!ID.test(sceneId)) bad(`${where}: id must be lower-case letters, digits and dashes`);
      else if (scenes.some((scene) => scene.id === sceneId)) bad(`${where}: the id is used twice`);
      const lines = text(item?.lines), words = spokenWords(lines);
      if (!words.length) bad(`${where}: lines is missing (the words to say)`);
      if (!setups.some((setup) => setup.id === item?.setup)) bad(`${where}: setup "${item?.setup ?? ""}" is not one of the plan's setups (${setups.map((setup) => setup.id).join(", ") || "none"})`);
      if (!SHOT_SIZES.includes(item?.shot)) bad(`${where}: shot must be one of ${SHOT_SIZES.join(", ")}`);
      if (!text(item?.framing)) bad(`${where}: framing is missing (where the person sits in the frame)`);
      if (!text(item?.cue)) bad(`${where}: cue is missing (how to say it, in a few words)`);
      // A Screen + camera video's scene said to camera (a hook, a sign-off): the face full frame, filmed with the teleprompter.
      if (item?.to_camera !== undefined && !(item.to_camera === true && entry?.style === "screen-camera")) bad(`${where}: to_camera is true, on a scene of a Screen + camera video (style screen-camera), for a scene said to camera with no screen`);
      if (item?.shows !== undefined && (!text(item.shows) || text(item.shows).length > 400)) bad(`${where}: shows is what is on the screen while the lines are said, in up to 400 characters`);
      const spoken = words.length / ESTIMATE.WORDS_PER_SECOND;
      const seconds = item?.seconds === undefined ? Math.max(1, Math.round(spoken)) : Number(item.seconds);
      if (!(seconds > 0) || seconds > 600) bad(`${where}: seconds must be a number from 1 to 600`);
      else if (words.length / seconds > 4.2) bad(`${where}: ${words.length} words do not fit in ${seconds} s; give it ${Math.ceil(spoken)} s or shorten the lines`);
      const broll = [];
      for (const request of Array.isArray(item?.broll) ? item.broll : []) {
        let brollId = text(request?.id);
        for (let n = requested.length + 1; !brollId; n += 1) if (!requested.includes(`b${n}`)) brollId = `b${n}`;
        const spot = `${where} b-roll ${brollId}`;
        if (!ID.test(brollId)) bad(`${spot}: id must be lower-case letters, digits and dashes`);
        else if (requested.includes(brollId)) bad(`${spot}: the id is used twice in this video`);
        requested.push(brollId);
        if (!text(request?.what)) bad(`${spot}: what is missing (what to capture)`);
        if (!text(request?.why)) bad(`${spot}: why is missing (what it shows the viewer)`);
        if (!BROLL_SOURCES.includes(request?.source)) bad(`${spot}: source must be film (real footage), library or draw`);
        const under = spokenWords(request?.under).join(" ");
        if (!under) bad(`${spot}: under is missing (the spoken phrase it plays under)`);
        else if (under.split(" ").length > BROLL_PHRASE_WORDS) bad(`${spot}: under is ${under.split(" ").length} words; name the few words the picture plays under (${BROLL_PHRASE_WORDS} at most)`);
        else if (!` ${words.join(" ")} `.includes(` ${under} `)) bad(`${spot}: under "${text(request.under)}" is not said in this scene's lines`);
        broll.push({ id: brollId, what: text(request?.what), why: text(request?.why), under: text(request?.under), source: request?.source });
      }
      scenes.push({ id: sceneId, setup: item?.setup, lines, cue: text(item?.cue), framing: text(item?.framing), shot: item?.shot, seconds, ...(text(item?.shows) ? { shows: text(item.shows) } : {}), ...(item?.to_camera === true ? { to_camera: true } : {}), ...(broll.length ? { broll } : {}) });
    }
    if (entry?.kind === "filmed" && scenes.length && text(entry?.script)) {
      const gap = coverageError(entry.script, scenes);
      if (gap) bad(`${label}: the scenes do not say the script word for word: ${gap}`);
    }
    videos.push({ id, title: text(entry?.title), kind: entry?.kind, format: entry?.format, ...(CAPTURE_STYLES.includes(entry?.style) ? { style: entry.style } : {}), ...(text(entry?.hook) ? { hook: text(entry.hook) } : {}), script: text(entry?.script), ...(entry?.score !== undefined ? { score: entry.score } : {}), ...(entry?.kind === "filmed" ? { scenes } : {}) });
  }
  if (videos.some((video) => video.kind === "filmed") && !setups.length) bad("setups is empty: a block with a filmed video needs at least one setup");
  for (const setup of setups) if (setup.id && !videos.some((video) => video.scenes?.some((scene) => scene.setup === setup.id))) bad(`setup ${setup.id}: no scene uses it`);
  return { plan: { schema: SHOOT_PLAN_SCHEMA, title: text(input.title) || "Shoot block", ...(BLOCK_ASPECTS.includes(input.aspect) ? { aspect: input.aspect } : {}), ...(text(input.brand) ? { brand: text(input.brand) } : {}), ...(text(input.theme) ? { theme: text(input.theme) } : {}), setups, videos }, errors };
}

/** The checked plan, or an error listing everything wrong with it. */
export function checkPlan(input, { file = PLAN_FILE } = {}) {
  const { plan, errors } = validatePlan(input);
  if (errors.length) throw new Error(`${file} cannot be filmed yet (${errors.length} ${errors.length === 1 ? "problem" : "problems"}):\n${errors.map((error) => `  - ${error}`).join("\n")}`);
  return plan;
}

/**
 * One sheet for the whole block: setups in the plan's order, and under each
 * every scene filmed there, video by video. Videos and scenes keep their
 * number in the plan, which is what the slate says.
 */
export function shootSheet(plan) {
  const numbered = plan.videos.map((video, index) => ({ ...video, n: index + 1 }));
  const broll = [];
  const setups = plan.setups.map((setup) => {
    const items = numbered.flatMap((video) => (video.scenes ?? []).map((scene, index) => ({ scene, n: index + 1, video })).filter(({ scene }) => scene.setup === setup.id).map(({ scene, n, video }) => ({
      key: `${video.id}/${scene.id}`, video: video.n, video_id: video.id, title: video.title, scene: n, scene_id: scene.id, slate: slateLine(video.n, n),
      lines: scene.lines, cue: scene.cue, framing: scene.framing, shot: scene.shot, seconds: scene.seconds, ...(scene.shows ? { shows: scene.shows } : {}), ...(scene.to_camera ? { to_camera: true } : {}), broll: scene.broll ?? []
    })));
    return { ...setup, items, seconds: items.reduce((sum, item) => sum + item.seconds, 0) };
  });
  for (const video of numbered) {
    let n = 0;
    for (const scene of video.scenes ?? []) for (const request of scene.broll ?? []) {
      n += 1;
      broll.push({ key: `${video.id}/${scene.id}/${request.id}`, video: video.n, video_id: video.id, title: video.title, scene_id: scene.id, n, slate: slateLine(video.n, n, "broll"), ...request });
    }
  }
  const speaking = setups.reduce((sum, setup) => sum + setup.seconds, 0);
  const toFilm = broll.filter((request) => request.source === "film").length;
  return {
    title: plan.title, ...(plan.aspect ? { aspect: plan.aspect, hold: holdLine(plan.aspect) } : {}),
    videos: numbered.map((video) => ({ n: video.n, id: video.id, title: video.title, kind: video.kind, format: video.format, hook: video.hook ?? null, scenes: video.scenes?.length ?? 0, seconds: (video.scenes ?? []).reduce((sum, scene) => sum + scene.seconds, 0) })),
    setups, broll,
    estimate: { scenes: setups.reduce((sum, setup) => sum + setup.items.length, 0), speaking_seconds: speaking, broll_to_film: toFilm, minutes: Math.ceil((speaking * ESTIMATE.TAKES) / 60 + setups.length * ESTIMATE.SETUP_MINUTES + toFilm * ESTIMATE.BROLL_MINUTES) }
  };
}

const span = (seconds) => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`);

/** The sheet as Markdown, for the terminal and for SHOT-LIST.md. */
export function sheetMarkdown(sheet) {
  const filmed = sheet.videos.filter((video) => video.kind === "filmed"), faceless = sheet.videos.filter((video) => video.kind === "faceless");
  const lines = [`# ${sheet.title}: shot list`, "",
    `${filmed.length} to film, ${sheet.estimate.scenes} scenes in ${sheet.setups.length} ${sheet.setups.length === 1 ? "setup" : "setups"}, about ${sheet.estimate.minutes} minutes (${span(sheet.estimate.speaking_seconds)} of speaking).${faceless.length ? ` ${faceless.length} faceless, nothing to film.` : ""}`, "",
    ...(sheet.hold ? [sheet.hold, ""] : []),
    "Before each take, say its slate out loud, then leave a second of quiet.", ""];
  for (const video of sheet.videos) lines.push(`- Video ${video.n}: ${video.title} (${video.kind === "filmed" ? `${video.scenes} scenes, ${span(video.seconds)}` : "faceless"})`);
  for (const [index, setup] of sheet.setups.entries()) {
    lines.push("", `## Setup ${index + 1}: ${setup.where}`, "", `- Light: ${setup.lighting}`, `- Camera: ${setup.camera}`, `- Sound: ${setup.audio}`, ...(setup.notes ? [`- Note: ${setup.notes}`] : []));
    for (const item of setup.items) {
      lines.push("", `### "${item.slate}" · ${item.title}`, "", `${item.shot}, ${item.framing} · ${item.cue} · ${span(item.seconds)}`, ...(item.shows ? ["", `On screen: ${item.shows}`] : []), "", ...item.lines.split(/\n+/).map((line) => `> ${line}`));
      for (const request of item.broll) lines.push("", `B-roll (${request.source}): ${request.what}, under "${request.under}"`);
    }
  }
  const toFilm = sheet.broll.filter((request) => request.source === "film");
  if (toFilm.length) {
    lines.push("", "## B-roll to film", "");
    for (const request of toFilm) lines.push(`- "${request.slate}" · ${request.what} (${request.why}; under "${request.under}")`);
  }
  return `${lines.join("\n")}\n`;
}
