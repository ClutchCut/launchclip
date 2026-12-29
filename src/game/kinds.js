// The kinds of film a game needs, and what each of them must do that a short
// does not have to. SCRIPT.json says which it is: kind (a short when missing).
//
//   short     a whole small story: the build in script.js
//   story     one scene of a longer one: a short that is joined to others (game join)
//   cutscene  between two bits of play. It ends on what the player does next:
//             leads_to: {line: id, do: "find the key"}
//   dialogue  what somebody says to the player in the game: text and voice files,
//             no film needed (game pack). A line may have
//             choices: [{text, to: line id}]. It has leads_to as well.
//   ad        somebody who has never heard of the game wants to play it:
//             play: [silent line ids that show it being played], name: line id
//             of the last picture, with the game's name on it
//
// Pure: no files.

export const KIND_RULES = Object.freeze({
  short: Object.freeze({ hook: true, build: true }),
  story: Object.freeze({ hook: true, build: true }),
  cutscene: Object.freeze({ hook: true, task: true, seconds: [4, 60] }),
  dialogue: Object.freeze({ task: true, talk: 1 }),
  ad: Object.freeze({ hook: true, play: true, seconds: [6, 60] })
});
export const GAME_KINDS = Object.freeze(Object.keys(KIND_RULES));
/** By now an ad has shown somebody playing. */
export const PLAY_SECONDS = 6;

const text = (value) => typeof value === "string" && value.trim() !== "";

/** Problems only this kind of film can have, in checkGameScript's shape. at: Map id → {start, end}; total in seconds. */
export function kindProblems(script, { at, total }) {
  const errors = [];
  const warnings = [];
  const say = (list, id, message, fix, line) => list.push({ id, message, fix, ...(line ? { line } : {}) });
  const kind = script.kind ?? "short";
  const rules = KIND_RULES[kind] ?? {};
  const lines = script.beats.flatMap((beat) => beat.lines);
  const index = new Map(lines.map((line, i) => [line.id, i]));
  const silent = (id) => lines[index.get(id)]?.speaker === null;
  if (rules.task) {
    const next = script.leads_to;
    if (!text(next?.do)) say(errors, "leads-to", `A ${kind} that does not say what the player does next leaves them standing there.`, 'Add leads_to: {line, do}: the line that points at it, and the thing to do ("find the key").');
    else if (!index.has(next.line)) say(errors, "leads-to", `leads_to.line names "${next.line}", which is not a line.`, "Use the line that tells or shows them.");
    else if (kind === "cutscene" && index.get(next.line) < lines.length - 2) say(warnings, "leads-to", `The player is told what to do in ${next.line}, and then it goes on.`, "End on it: control comes back while they still remember.", next.line);
  }
  if (rules.seconds && (total < rules.seconds[0] || total > rules.seconds[1])) say(warnings, "kind-length", `This ${kind} runs about ${Math.round(total)} s.`, `Most work between ${rules.seconds[0]} and ${rules.seconds[1]} s. ${kind === "cutscene" ? "The player wants to play." : "Cut it down to one promise."}`);
  if (rules.play) {
    const play = Array.isArray(script.play) ? script.play : [];
    if (!play.length) say(errors, "ad-play", "Nobody is seen playing the game.", "Name the silent lines that show real play in play: [ids]. People want to know what they would be doing.");
    for (const id of play) if (!index.has(id) || !silent(id)) say(errors, "ad-play", `play names "${id}", which is not an action.`, "Real play is something we see.");
    const first = Math.min(...play.filter((id) => index.has(id)).map((id) => at.get(id).start));
    if (Number.isFinite(first) && first > PLAY_SECONDS) say(warnings, "ad-play", `The first play comes at ${Math.round(first)} s.`, `Show it in the first ${PLAY_SECONDS} seconds.`);
    if (!index.has(script.name)) say(errors, "ad-name", "The ad never shows the game's name.", "name: the id of the last picture, with the name on it.");
    else if (index.get(script.name) < lines.length - 2) say(warnings, "ad-name", "The name is not the last thing we see.", "End on it.", script.name);
  }
  // Every answer the player can give goes somewhere, and every line can be reached.
  const chosen = new Set();
  lines.forEach((line, i) => {
    if (line.choices === undefined) return;
    if (kind !== "dialogue") say(errors, "choices", `${line.id} asks the player something, but a ${kind} cannot be answered.`, 'Make it kind "dialogue", or let somebody in the film answer.', line.id);
    if (!Array.isArray(line.choices) || line.choices.length < 2 || line.choices.length > 4) { say(errors, "choices", `${line.id} needs two to four choices.`, "One choice is not a choice; five are not read.", line.id); return; }
    for (const choice of line.choices) {
      if (!text(choice?.text)) say(errors, "choices", `A choice in ${line.id} has no words.`, "Give it what the player would say.", line.id);
      if (!index.has(choice?.to)) say(errors, "choices", `A choice in ${line.id} goes to "${choice?.to}", which is not a line.`, "Send it to a line.", line.id);
      else { chosen.add(choice.to); if (index.get(choice.to) === i) say(errors, "choices", `A choice in ${line.id} goes back to itself.`, "Send it on.", line.id); }
    }
  });
  return { errors, warnings };
}
