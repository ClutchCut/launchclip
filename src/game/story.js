// The game's story, written down once: GAME-STORY.json beside the game's
// stage. The world, who is in it and what they want, how each of them talks,
// what keeps going wrong, and the films worth making. Every film made in the
// game names it (GAME.json "story"), so the same person has the same voice and
// the same flaw in a six-second ad and a ten-minute story.
//
// It is to a game what BIBLE.json (kit/core/bible.mjs) is to a cast LaunchClip
// draws. The game already decides what everybody looks like, so this holds
// what the pictures cannot say.
//
//   {schema, title, world, feeling,
//    trouble: the thing that keeps going wrong and is never solved for good,
//    look: {palette: {bg, primary, accent, ink?, paper?}, fonts?, always?: [..], never?: [..]},
//    cast: [{id (the stage's actor), name, want, flaw, speech, sounds_like: [two or more lines],
//            never_says?: [words], feels?: {other: how}, voice?, speed?, settings?}],
//    returns: [{id, what}]        running jokes, or what is at stake: they come back from film to film
//    films: [{id, kind, tone, idea, leads: [ids], from?}]
//    settled: [facts]             what the films made so far have shown to be true
//    guessed: [text]}             what the agent made up, for the person to correct
//
//   storyProblems(story, {stage})        → [problem]
//   scriptAgainstStory(script, story)    → {errors, warnings} in checkGameScript's shape
//   castFromStory(script, story)         → the script with each character's voice and manner filled in
//   storyPage(story)                     → the whole of it as one page of plain text
import { engineFindings } from "@launchclip/core/bible.mjs";
import { GAME_KINDS } from "./kinds.js";
import { GAME_TONES } from "./script.js";

export const STORY_SCHEMA = "launchclip.game-story.v1";
export const STORY_FILE = "GAME-STORY.json";
export const FILM_KINDS = GAME_KINDS;

const ID = /^[a-z][a-z0-9-]{0,23}$/;
const HEX = /^#[0-9a-f]{6}$/i;
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) => typeof value === "string" && value.trim() !== "";
const list = (value) => (Array.isArray(value) ? value : []);
const plain = (value) => ` ${String(value).toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim()} `;
const says = (line, phrase) => plain(line).includes(plain(phrase));

/** Everything wrong with a GAME-STORY.json. stage: the stage's description, when the game has been looked at. */
export function storyProblems(story, { stage = null } = {}) {
  if (!isObject(story)) return [`${STORY_FILE} must be a JSON object`];
  const problems = [];
  const say = (message) => problems.push(message);
  if (story.schema !== STORY_SCHEMA) say(`schema must be "${STORY_SCHEMA}"`);
  for (const [key, why] of [["title", "the game's name"], ["world", "one sentence: where it is and the one thing that is different there"], ["feeling", "what somebody should feel when a film ends"], ["trouble", "what keeps going wrong and is never solved for good"]]) if (!text(story[key])) say(`${key} is empty: ${why}`);
  if (story.look !== undefined) {
    if (!isObject(story.look)) say("look must be {palette, fonts?, always?, never?}");
    else for (const [role, value] of Object.entries(story.look.palette ?? {})) if (!HEX.test(value)) say(`look.palette.${role} must be a colour like "#1a2b3c"`);
  }
  const actors = stage ? new Set(stage.actors.map((entry) => entry.id)) : null;
  const cast = list(story.cast);
  if (!cast.length) say("cast must hold at least one lead");
  const ids = new Set();
  cast.forEach((lead, index) => {
    const who = isObject(lead) && text(lead.id) ? lead.id : `cast[${index}]`;
    if (!isObject(lead) || !ID.test(lead.id ?? "")) { say(`${who} needs an id: lower-case letters, digits and hyphens, at most 24 characters`); return; }
    if (ids.has(lead.id)) say(`"${lead.id}" is in the cast twice`);
    ids.add(lead.id);
    if (actors && !actors.has(lead.id)) say(`${who} is not in the game (${[...actors].join(", ")}): a lead has to be somebody the game can show`);
    for (const [key, why] of [["want", "the small clear thing they are always after"], ["flaw", "what in themselves gets in their way"], ["speech", "how they talk, so you know them with the names hidden"]]) if (!text(lead[key])) say(`${who}.${key} is empty: ${why}`);
    if (list(lead.sounds_like).filter(text).length < 2) say(`${who}.sounds_like needs two or more lines only they would say`);
    for (const phrase of list(lead.never_says)) for (const line of list(lead.sounds_like)) if (text(phrase) && says(line, phrase)) say(`${who} never says "${phrase}", but one of their own lines does`);
  });
  for (const lead of cast) for (const other of Object.keys(lead?.feels ?? {})) if (!ids.has(other)) say(`${lead.id}.feels names "${other}", who is not in the cast`);
  // Two people who talk alike are one person.
  const speech = new Map();
  for (const lead of cast) if (text(lead?.speech)) { const key = plain(lead.speech); if (speech.has(key)) say(`${lead.id} talks exactly like ${speech.get(key)}`); speech.set(key, lead.id); }
  const voices = new Map();
  for (const lead of cast) if (text(lead?.voice)) { if (voices.has(lead.voice)) say(`${lead.id} and ${voices.get(lead.voice)} have the same voice`); voices.set(lead.voice, lead.id); }
  if (!list(story.returns).some((entry) => text(entry?.what))) say("returns is empty: name one running joke, or one thing at stake, that comes back from film to film");
  const films = list(story.films);
  const seen = new Set();
  films.forEach((film, index) => {
    const which = text(film?.id) ? `film ${film.id}` : `films[${index}]`;
    if (!isObject(film) || !ID.test(film.id ?? "")) { say(`${which} needs an id`); return; }
    if (seen.has(film.id)) say(`${which} is listed twice`);
    seen.add(film.id);
    if (!FILM_KINDS.includes(film.kind)) say(`${which}.kind must be one of ${FILM_KINDS.join(", ")}`);
    if (!GAME_TONES.includes(film.tone)) say(`${which}.tone must be one of ${GAME_TONES.join(", ")}`);
    if (!text(film.idea)) say(`${which}.idea is empty: who wants what, what happens every time, until what`);
    if (!list(film.leads).length) say(`${which} needs its leads`);
    for (const id of list(film.leads)) if (!ids.has(id)) say(`${which} is led by "${id}", who is not in the cast`);
  });
  if (text(story.trouble)) problems.push(...engineFindings({ problem: story.trouble, episodes: films.map((film) => film?.idea) }).map((finding) => finding.replace(/^the engine is too weak: it gives/, "the trouble does not give enough films: there are").replace(/Fix the engine, not the pitches/, "Fix the trouble, not the ideas").replace(/episode/g, "film")));
  return problems;
}

/** What a script gets wrong about people the game's story already describes. */
export function scriptAgainstStory(script, story) {
  const errors = [];
  const warnings = [];
  const cast = new Map(list(story.cast).map((lead) => [lead.id, lead]));
  for (const character of list(script.characters)) {
    const lead = cast.get(character?.id);
    if (!lead) { warnings.push({ id: "not-in-story", message: `${character?.id} is not in ${STORY_FILE}.`, fix: "Add them to the cast there first, so they are the same person next time." }); continue; }
    if (character.voice && lead.voice && character.voice !== lead.voice) errors.push({ id: "voice-changed", message: `${character.id} speaks with "${character.voice}" here and "${lead.voice}" in every other film.`, fix: `Leave voice out of the script; it comes from ${STORY_FILE}.` });
  }
  for (const line of list(script.beats).flatMap((beat) => list(beat?.lines))) {
    const lead = cast.get(line?.speaker);
    for (const phrase of list(lead?.never_says)) if (text(phrase) && says(line.text, phrase)) errors.push({ id: "out-of-character", line: line.id, message: `${line.speaker} says "${phrase}" in ${line.id}, and never would.`, fix: `Say it their way: ${lead.speech}.` });
  }
  if (script.film !== undefined && !list(story.films).some((film) => film?.id === script.film)) errors.push({ id: "film-unknown", message: `The script is for the film "${script.film}", which ${STORY_FILE} does not list.`, fix: `Use one of ${list(story.films).map((film) => film.id).join(", ")}, or add it.` });
  const film = list(story.films).find((entry) => entry?.id === script.film);
  if (film && film.kind !== (script.kind ?? "short")) errors.push({ id: "film-kind", message: `The story calls "${film.id}" a ${film.kind}; the script says ${script.kind ?? "short"}.`, fix: `Set kind to "${film.kind}", or change the story.` });
  return { errors, warnings };
}

/** The script with each character's voice, speed and settings from the story, where the script gives none. */
export function castFromStory(script, story) {
  const cast = new Map(list(story?.cast).map((lead) => [lead.id, lead]));
  return { ...script, characters: list(script.characters).map((character) => {
    const { voice, speed, settings } = cast.get(character?.id) ?? {};
    return { ...(voice ? { voice } : {}), ...(speed ? { speed } : {}), ...(settings ? { settings } : {}), ...character };
  }) };
}

/** The colours and fonts of every film, as a storyboard's brand, or null. */
export function storyBrand(story, usual) {
  const look = story?.look;
  if (!isObject(look?.palette)) return null;
  return { colors: { ...usual.colors, ...look.palette }, fonts: { ...usual.fonts, ...(look.fonts ?? {}) } };
}

/** The story on one page, for the person to read and correct. */
export function storyPage(story) {
  const out = [`# ${story.title}`, "", story.world, "", `**What keeps going wrong:** ${story.trouble}`, "", `**How it should feel:** ${story.feeling}`, "", "## Who is in it", ""];
  for (const lead of story.cast) out.push(`- **${lead.name ?? lead.id}** wants ${lead.want.replace(/^wants?\s+/i, "")}. What gets in the way: ${lead.flaw}. Sounds like: ${lead.sounds_like.map((line) => `"${line}"`).join(" ")}`);
  out.push("", "## What comes back", "", ...story.returns.map((entry) => `- ${entry.what}`), "", "## Films worth making", "");
  story.films.forEach((film, index) => out.push(`${index + 1}. **${film.id}** (${film.kind}, ${film.tone}): ${film.idea}`));
  if (list(story.guessed).length) out.push("", "## Made up, so please correct it", "", ...story.guessed.map((entry) => `- ${entry}`));
  return `${out.join("\n")}\n`;
}
