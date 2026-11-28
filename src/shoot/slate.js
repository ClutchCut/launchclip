// A slate is what the person says before a take so the footage can be sorted
// without looking at it: "video three, scene two", or "video three, b-roll
// one". findSlates() reads them out of a word-timed transcript.

const UNITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
// What a transcriber writes for a number said on its own after "video" or "scene".
const HEARD = { won: 1, to: 2, too: 2, tree: 3, for: 4, fore: 4, ate: 8 };
const FILLER = new Set(["number", "is", "and", "the", "a", "uh", "um", "take"]);
// Between "video N" and "scene N": the pause is short, and at most a filler word or two.
const GAP_WORDS = 3;

const clean = (word) => String(word ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "");

/** The number said at tokens[at…], with how many tokens it took: "3", "three", "twenty-one", "twenty one". */
export function spokenNumber(tokens, at) {
  const token = tokens[at];
  if (token === undefined) return null;
  if (/^\d{1,2}$/.test(token)) return { value: Number(token), length: 1 };
  if (token in UNITS) return { value: UNITS[token], length: 1 };
  const [tens, unit] = token.split("-");
  if (tens in TENS) {
    if (unit !== undefined) return unit in UNITS && UNITS[unit] < 10 && UNITS[unit] > 0 ? { value: TENS[tens] + UNITS[unit], length: 1 } : null;
    const next = tokens[at + 1];
    return next in UNITS && UNITS[next] > 0 && UNITS[next] < 10 ? { value: TENS[tens] + UNITS[next], length: 2 } : { value: TENS[tens], length: 1 };
  }
  if (token in HEARD) return { value: HEARD[token], length: 1 };
  return null;
}

// "scene", or "b-roll" as it is transcribed.
function part(tokens, at) {
  if (tokens[at] === "scene" || tokens[at] === "seen") return { kind: "scene", length: 1 };
  // After "video N" a transcriber also hears the b as v, p or d: "v -roll", "be roll", "p-roll".
  if (/^[bvpd]-?rolls?$/.test(tokens[at])) return { kind: "broll", length: 1 };
  if (/^(b|be|bee|v|p|d)$/.test(tokens[at]) && /^-?(roll|role)s?$/.test(tokens[at + 1] ?? "")) return { kind: "broll", length: 2 };
  return null;
}

/**
 * words: [{text, start, end}] in order. → the slates said, in order:
 * [{video, kind: "scene"|"broll", n, start, end, from, to}] where start/end are
 * seconds and from/to the word indexes (to is the first word after the slate).
 */
export function findSlates(words) {
  const tokens = words.map((word) => clean(word.text ?? word.word));
  const found = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i] !== "video") continue;
    let at = i + 1;
    if (FILLER.has(tokens[at])) at += 1;
    const video = spokenNumber(tokens, at);
    if (!video || video.value < 1) continue;
    at += video.length;
    let kind = null;
    for (let skipped = 0; skipped <= GAP_WORDS && !kind; skipped += 1) {
      kind = part(tokens, at + skipped);
      if (kind) at += skipped + kind.length;
      else if (!FILLER.has(tokens[at + skipped])) break;
    }
    if (!kind) continue;
    if (FILLER.has(tokens[at])) at += 1;
    const n = spokenNumber(tokens, at);
    if (!n || n.value < 1) continue;
    at += n.length;
    found.push({ video: video.value, kind: kind.kind, n: n.value, start: words[i].start, end: words[at - 1].end, from: i, to: at });
    i = at - 1;
  }
  return found;
}
