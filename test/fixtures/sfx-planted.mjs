// A 30 s soundtrack with known effects planted against known staging, for
// test/learn_sfx.test.js. A drawn voice (pitched syllables with consonant
// hiss) speaks in three phrases over a low bed; whooshes lead cuts by two
// frames (some under the voice), impacts land on actions, a boing and dings
// sit in the pauses. `sounds` swaps in our own kit's renders (family → mono
// floats at RATE) for the drawn ones.
export const RATE = 22050;
export const FPS = 30;

let seed = 11;
const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff) - 1;
const drawn = (seconds, fn) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => fn(i / RATE));

export const DRAWN = {
  whoosh: () => drawn(0.6, (t) => noise() * Math.sin(Math.PI * t / 0.6) ** 2),
  impact: () => drawn(0.5, (t) => (Math.sin(2 * Math.PI * 55 * t) + 0.3 * (t < 0.01 ? noise() : 0)) * Math.exp(-t / 0.12)),
  ding: () => drawn(0.7, (t) => Math.sin(2 * Math.PI * 2400 * t) * Math.exp(-t / 0.2)),
  boing: () => drawn(0.5, (t) => Math.sin(2 * Math.PI * (300 * t + 700 * t * t)) * Math.exp(-t / 0.2))
};

// Phrases of 0.3 s words, 0.08 s apart.
const PHRASES = [[1, 8.5], [11.5, 17], [21.5, 24.5]];
export const WORDS = PHRASES.flatMap(([a, b]) => { const out = []; for (let t = a; t + 0.3 <= b; t += 0.38) out.push({ start: Math.round(t * 1000) / 1000, end: Math.round((t + 0.3) * 1000) / 1000 }); return out; });

export const STAGING = { cut: [4, 10, 14, 19, 27], move: [], action: [7, 18, 23.15] };
// What is planted: at (the effect's start), family, anchor and lead in frames.
export const PLANTED = [
  ...STAGING.cut.map((cut) => ({ at: cut - 2 / FPS, family: "whoosh", on: "cut", lead_frames: 2 })),
  ...STAGING.action.map((at) => ({ at, family: "impact", on: "action", lead_frames: 0 })),
  { at: 9.2, family: "ding", on: null }, { at: 20, family: "ding", on: null }, { at: 26, family: "boing", on: null }
];

/** {samples, words, staging, planted} at RATE. */
export function plantedMix({ sounds = {}, gain = 0.5 } = {}) {
  seed = 11;
  const n = 30 * RATE, out = new Float32Array(n);
  let lp = 0, h1 = 0, h2 = 0, h3 = 0;
  for (let i = 0; i < n; i += 1) { lp += 0.02 * (noise() - lp); out[i] = 0.02 * lp; }
  for (const word of WORDS) {
    const a = Math.round(word.start * RATE), b = Math.round(word.end * RATE), f0 = 110 + 30 * Math.sin(word.start);
    for (let i = a; i < b; i += 1) {
      const t = (i - a) / RATE, shape = Math.sin(Math.PI * t / (word.end - word.start));
      let v = 0;
      for (let h = 1; h <= 20; h += 1) v += Math.sin(2 * Math.PI * f0 * h * t) / h * (1 + 2 * Math.exp(-((((f0 * h) - 700) / 300) ** 2)));
      // A consonant: hiss above about 4 kHz over the word's first 60 ms (white noise differenced three times).
      const n0 = noise(); const hiss = t < 0.06 ? 0.05 * (n0 - 3 * h1 + 3 * h2 - h3) : 0; h3 = h2; h2 = h1; h1 = n0;
      out[i] += 0.12 * shape * v + hiss;
    }
  }
  for (const p of PLANTED) {
    const sound = sounds[p.family] ?? DRAWN[p.family]();
    const a = Math.round(p.at * RATE);
    for (let i = 0; i < sound.length && a + i < n; i += 1) out[a + i] += gain * sound[i];
  }
  return { samples: out, words: WORDS, staging: { ...STAGING, word: WORDS.map((w) => w.start) }, planted: PLANTED };
}
