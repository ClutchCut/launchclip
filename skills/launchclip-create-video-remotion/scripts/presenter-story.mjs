// The presenter overlay as story.mjs reads it: its checks and its times. No
// imports (story.mjs takes only import-free siblings); presenter.mjs draws it
// and checks what needs the cast: the character, expressions and held props.

export const PRESENTER_POSES = Object.freeze(['stand', 'open-hands', 'point', 'one', 'two', 'three', 'four', 'five', 'level', 'measure', 'hold', 'think', 'amazed', 'shrug', 'tired', 'doubt', 'curious', 'realise', 'ease', 'look', 'proud']);

/** Problems with a presenter overlay as written. → [[path, message]] */
export function presenterErrors(overlay) {
  const out = [];
  const time = value => (typeof value === 'number' && value >= 0) || (typeof value === 'string' && value !== '');
  if (typeof overlay.character !== 'string' || !overlay.character) out.push(['.character', 'must name a cast or starter character']);
  if (!time(overlay.from)) out.push(['.from', 'must be seconds or an anchor']);
  if (overlay.until !== undefined && !time(overlay.until)) out.push(['.until', 'must be seconds or an anchor']);
  if (typeof overlay.from === 'number' && typeof overlay.until === 'number' && overlay.until - overlay.from < 1) out.push(['.until', 'must be at least 1 s after from']);
  if (overlay.speaks !== undefined && typeof overlay.speaks !== 'boolean') out.push(['.speaks', 'must be true or false']);
  if (overlay.size !== undefined && !(overlay.size >= 0.4 && overlay.size <= 1)) out.push(['.size', 'must be 0.4 to 1']);
  if (overlay.light !== undefined && !(Array.isArray(overlay.light) && overlay.light.length && overlay.light.every((light, i) => light && typeof light === 'object' && (i ? time(light.at) : light.at === undefined)))) out.push(['.light', 'must be [{color, dir?, intensity?}, {at, color, …}, …]']);
  if (overlay.cues !== undefined && !Array.isArray(overlay.cues)) out.push(['.cues', 'must be an array of {at, pose, expression?, holds?, turn?, nod?}']);
  else (overlay.cues ?? []).forEach((cue, i) => {
    const at = `.cues[${i}]`;
    if (!cue || typeof cue !== 'object') { out.push([at, 'must be {at, pose, expression?, holds?, turn?, nod?}']); return; }
    for (const key of Object.keys(cue)) if (!['at', 'pose', 'expression', 'holds', 'turn', 'nod'].includes(key)) out.push([`${at}.${key}`, 'is not supported (allowed: at, pose, expression, holds, turn, nod)']);
    if (!time(cue.at)) out.push([`${at}.at`, 'must be seconds or an anchor']);
    if (!PRESENTER_POSES.includes(cue.pose)) out.push([`${at}.pose`, `must be one of ${PRESENTER_POSES.join(', ')}`]);
    for (const key of ['turn', 'nod']) if (cue[key] !== undefined && typeof cue[key] !== 'boolean') out.push([`${at}.${key}`, 'must be true or false']);
    if ((cue.pose === 'hold') !== (cue.holds !== undefined)) out.push([at, 'pose "hold" and holds go together']);
  });
  return out;
}

/** An overlay with its anchors as story seconds and the words it speaks (its own in a dialogue, else all). */
export function resolvePresenter(overlay, {resolve, words = [], duration}) {
  const out = {...overlay, from: resolve(overlay.from, 'from'), until: Math.min(resolve(overlay.until ?? duration, 'until'), duration)};
  if (Array.isArray(overlay.cues)) out.cues = overlay.cues.map((cue, i) => ({...cue, at: resolve(cue.at, `cues[${i}].at`)}));
  if (Array.isArray(overlay.light)) out.light = overlay.light.map((light, i) => (i ? {...light, at: resolve(light.at, `light[${i}].at`)} : light));
  const own = words.filter(word => word.speaker === overlay.character);
  if (words.length && overlay.speaks !== false) out.spoken = (own.length ? own : words).map(word => [Number(word.start), Number(word.end), String(word.text ?? word.word ?? '').trim(), ...(word.phonemes ? [word.phonemes] : [])]);
  return out;
}
