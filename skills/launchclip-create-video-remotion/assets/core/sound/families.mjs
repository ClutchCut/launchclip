// Effect families, parameterised: build(T, r) draws one variant of a family
// in a palette's timbre T (palettes.mjs) with a seeded generator r (dsp.mjs
// rng). The same (family, palette, seed) always gives the same sound; a new
// seed gives a fresh variant in the same character.
//
// A spec is {duration, master, fade, layers, space?} (synth-audio-kit.mjs
// renders it): layers are summed, shaped by master, given the palette's
// finishing chain and room, faded and normalised.
import { attack, decay, fmt, glidePhase, layer, noise, semi, wave } from './dsp.mjs';
import { MATERIALS, paletteChain } from './palettes.mjs';
import { SFX_FAMILY_NAMES, TALLY_LANDS_AT } from './options.mjs';

const clampHz = (f) => Math.min(16000, Math.max(30, f));

/** A struck body at f Hz in the palette's material: summed partials, each with its own decay. */
function body(T, r, f, d, { gain = 1, delay = 0, at = 0.0008, shape, bend = T.bend, seed } = {}) {
  const m = MATERIALS[T.material] ?? MATERIALS.glass;
  const waveform = shape ?? (T.material === 'chip' ? 'square' : T.material === 'string' ? T.wave : 'sine');
  const wob = bend > 0 ? `+${fmt(bend * 0.6)}*sin(2*PI*${fmt(r.range(9, 14))}*t)*${decay(d * 0.5)}` : '';
  const voice = (detune) => m.ratios.map((ratio, i) => {
    const freq = clampHz(f * ratio * detune);
    if (freq >= 15000) return null;
    return `${fmt(m.gains[i])}*${wave(waveform, `2*PI*${fmt(freq)}*t${wob}`)}*${decay(Math.max(0.004, d * m.decays[i]))}`;
  }).filter(Boolean).join('+');
  return layer(`(${voice(1)})*${attack(at * T.attack)}`, { right: `(${voice(1.0018)})*${attack(at * T.attack)}`, gain, delay, seed: seed ?? r.seed() });
}

/** Filtered noise with an envelope (expression of t), stereo-decorrelated. */
function hiss(r, env, filter, { gain = 1, delay = 0, k = 0 } = {}) {
  return layer(`${noise(k)}*${env}`, { right: `${noise(k + 1)}*${env}`, filter, gain, delay, seed: r.seed() });
}

/** A tone gliding from f0 to f1 in the palette's waveform. */
function sweep(T, r, f0, f1, tau, env, { gain = 1, delay = 0, shape = T.wave } = {}) {
  return layer(`${wave(shape, glidePhase(clampHz(f0), clampHz(f1), tau))}*${env}`, { right: `${wave(shape, glidePhase(clampHz(f0 * 1.002), clampHz(f1 * 1.002), tau))}*${env}`, gain, delay, seed: r.seed() });
}

/** f folded down by octaves until it sits at or below `max` (keeps bells out of the piercing band). */
const fold = (f, max = 2400) => { let x = f; while (x > max) x /= 2; return x; };
const band = (f, q = 1) => `bandpass=f=${fmt(clampHz(f))}:width_type=q:w=${q}`;
/** A melodic note from the palette's scale: degree steps above the root, octave shift. */
const scaleNote = (T, degree, octave = 0) => fold(T.root * semi(T.scale[Math.min(degree, T.scale.length - 1)] + 12 * octave));

// ---------------------------------------------------------------------------
// The families.

// The historic seven families and the keys carry the most variety: each
// variant first picks a character (a different construction, not just other
// numbers), then draws wide but tasteful parameters inside it.

/** A skewed bump over [0, d]: x^a (1-x)^b, normalised to peak at 1 (a > b peaks late). */
const skew = (d, a, b) => {
  const peak = (a / (a + b)) ** a * (b / (a + b)) ** b;
  return `pow(min(t/${fmt(d)},1),${fmt(a)})*pow(max(1-t/${fmt(d)},0),${fmt(b)})/${fmt(peak)}`;
};

function whoosh(T, r, { short = false } = {}) {
  const character = short ? r.pick(['swish', 'flick', 'swish']) : r.pick(['swell', 'late', 'early', 'flutter', 'pass']);
  const duration = (short ? r.range(0.22, 0.38) : character === 'pass' ? r.range(0.6, 0.95) : r.range(0.4, 0.85)) * Math.sqrt(T.decay);
  const [a, b] = { swell: [2, 2], late: [3.2, 1], early: [1, 3], flutter: [2, 2], pass: [2.5, 2.5], swish: [1.6, 2], flick: [1, 2.6] }[character];
  const shape = skew(duration, a, b);
  const peakAt = a / (a + b);
  const up = r.chance(0.5);
  const count = short ? r.int(2, 4) : r.int(3, 6);
  const spacing = r.range(0.75, 1.15);
  const lo = (short ? r.range(550, 850) : r.range(240, 460)) * Math.min(1.15, T.bright);
  const bands = Array.from({ length: count }, (_, i) => Math.min(9000, lo * 2 ** (i * spacing)));
  if (!up) bands.reverse();
  const q = character === 'pass' ? r.range(2, 3) : r.range(0.8, 1.5);
  const width = (short ? r.range(0.1, 0.18) : r.range(0.14, 0.28)) * duration;
  const spread = r.range(0.35, 0.6);
  // Pan: a sweep of random extent, or held near the centre.
  const panFrom = r.chance(0.25) ? 0.5 + r.range(-0.08, 0.08) : r.range(0.1, 0.9);
  const panTo = 1 - panFrom + r.range(-0.15, 0.15);
  const d = fmt(duration);
  const panL = `(${fmt(panFrom)}+${fmt(panTo - panFrom)}*min(t/${d},1))`;
  const panR = `(${fmt(1 - panFrom)}+${fmt(panFrom - panTo)}*min(t/${d},1))`;
  const flutter = character === 'flutter' ? `*(1-${fmt(r.range(0.35, 0.6))}*pow(sin(PI*${fmt(r.range(14, 26))}*t),2))` : '';
  const layers = bands.map((freq, i) => {
    const centre = Math.max(0.05, Math.min(0.95, peakAt + spread * (i / Math.max(1, count - 1) - 0.5))) * duration;
    const env = `exp(-pow((t-${fmt(centre)})/${fmt(width)},2))*${shape}${flutter}`;
    return layer(`${noise(i % 4)}*${env}*${panL}`, { right: `${noise((i % 4) + 4)}*${env}*${panR}`, filter: band(freq, q), gain: 1.2, seed: r.seed() });
  });
  layers.push(hiss(r, `${shape}${flutter}`, `lowpass=f=${fmt(r.range(200, 420) + 200 * T.body)}`, { gain: r.range(0.15, 0.45) + 0.35 * T.air, k: 8 }));
  // A tonal sweep gives the palette's colour: a slide whistle, a glass sweep, a chip zap.
  if (T.bend > 0.5 || ['glass', 'chip', 'string'].includes(T.material)) {
    const f0 = Math.min(1300, (T.material === 'glass' ? 800 : 500) * T.pitch * r.range(0.8, 1.2));
    layers.push(sweep(T, r, up ? f0 : f0 * 2.2, up ? f0 * 2.2 : f0, duration * 0.6, shape, { gain: T.material === 'chip' ? 0.25 : 0.1 }));
  }
  if (T.body > 0.8 && !short) layers.push(sweep(T, r, 70, 38, duration, shape, { gain: 0.35, shape: 'sine' }));
  return { duration, master: `highpass=f=${short ? 220 : 110},lowpass=f=${fmt(Math.min(11000, 8000 * T.bright))}${!short && r.chance(0.5) ? `,aphaser=type=t:speed=${fmt(r.range(0.8, 1.9))}:decay=0.4` : ''}`, fade: short ? 0.04 : 0.06, layers };
}

function impact(T, r) {
  const character = r.pick(['boom', 'slam', 'thump', 'ring', 'crunch']);
  const p = {
    boom: { from: [100, 150], to: [32, 42], body: [0.35, 0.5], crack: [500, 800], crackGain: [0.2, 0.35], tail: [0.12, 0.2], sub: true },
    slam: { from: [150, 200], to: [45, 55], body: [0.15, 0.24], crack: [1100, 1800], crackGain: [0.55, 0.75], tail: [0.04, 0.09] },
    thump: { from: [90, 130], to: [38, 50], body: [0.2, 0.32], crack: [400, 700], crackGain: [0, 0.12], tail: [0.05, 0.1] },
    ring: { from: [120, 170], to: [40, 50], body: [0.22, 0.34], crack: [700, 1300], crackGain: [0.35, 0.55], tail: [0.06, 0.12], ring: true },
    crunch: { from: [130, 180], to: [42, 52], body: [0.18, 0.28], crack: [800, 1400], crackGain: [0.45, 0.65], tail: [0.1, 0.16], grit: true }
  }[character];
  const fFrom = r.range(...p.from) * T.pitch;
  const fTo = r.range(...p.to) * Math.max(0.75, T.pitch);
  const bodyDecay = r.range(...p.body) * T.decay;
  const crack = r.range(...p.crack) * T.bright;
  const layers = [
    layer(`${wave(T.material === 'chip' ? 'square' : 'sine', glidePhase(fFrom, fTo, r.range(0.03, 0.06)))}*${decay(bodyDecay)}*${attack(0.002)}`, { filter: 'lowpass=f=420', gain: 0.6 + 0.5 * T.body, seed: r.seed() }),
    hiss(r, `${attack(0.0002)}*${decay(r.range(0.002, 0.004))}`, 'highpass=f=1600', { gain: character === 'thump' ? 0.25 : 0.6, k: 0 }),
    hiss(r, `${attack(0.0005)}*${decay(r.range(0.025, 0.045) * T.decay)}`, band(crack, 0.7), { gain: r.range(...p.crackGain), k: 2 }),
    hiss(r, `${attack(0.01)}*${decay(r.range(0.25, 0.45) * T.decay)}`, `lowpass=f=${fmt(r.range(800, 1400))}`, { gain: r.range(...p.tail) + 0.08 * T.body, k: 4 })
  ];
  if (p.sub) layers.push(layer(`sin(2*PI*${fmt(r.range(38, 48))}*t)*${attack(0.01)}*${decay(r.range(0.55, 0.9) * T.decay)}`, { gain: 0.45, seed: r.seed() }));
  if (p.grit) layers.push(hiss(r, `${attack(0.001)}*${decay(0.06)}*(0.5+0.5*sin(2*PI*${fmt(r.range(35, 60))}*t))`, band(r.range(300, 600), 1.2), { gain: 0.35, k: 6 }));
  if (p.ring || ['metal', 'wood', 'glass'].includes(T.material)) layers.push(body(p.ring && !['metal', 'glass', 'wood'].includes(T.material) ? { ...T, material: 'metal' } : T, r, r.range(150, 280) * T.pitch, r.range(0.14, p.ring ? 0.4 : 0.22) * T.decay, { gain: p.ring ? 0.3 : T.material === 'metal' ? 0.35 : 0.22 }));
  return { duration: (p.sub ? r.range(1.3, 1.6) : r.range(0.9, 1.3)) * Math.min(1.4, T.decay), master: 'highpass=f=28,lowpass=f=9000', fade: 0.2, layers };
}

// Risers stay 1.4 s long: finish anchors a kit riser so it ends on its moment.
const RISER_SECONDS = 1.4;

function riser(T, r) {
  // No filtered-noise character: a noise sweep is a white-noise wash that rides
  // over the voice (sfx/timbre.js refuses one), so every riser climbs in tone.
  const character = r.pick(['tonal', 'shepard', 'pulse']);
  const duration = RISER_SECONDS;
  const d = fmt(duration);
  const curve = r.range(2, 3);
  const build = `pow(t/${d},${fmt(curve)})`;
  const base = r.range(90, 200) * T.pitch;
  const k = Math.log(r.range(3.5, 8)) / duration;
  const phase = (f) => `2*PI*${fmt(f)}*(exp(${fmt(k)}*t)-1)/${fmt(k)}`;
  const air = [
    // A breath of air under the tone, kept low and below the hiss band.
    hiss(r, `pow(t/${d},${fmt(curve + 0.6)})`, band(r.range(1200, 1800) * Math.min(1.1, T.bright), 1.2), { gain: 0.05 + 0.08 * T.air, k: 0 })
  ];
  let layers;
  if (character === 'shepard') {
    // Octave-spaced sweeps fading in and out, so the climb seems to keep going.
    layers = [0, 1, 2].map((octave) => {
      const f = base * 2 ** octave;
      const fade = `pow(sin(PI*min((t/${d}+${fmt(octave / 3)})*0.75,1)),2)`;
      return layer(`0.35*${wave(T.wave === 'saw' ? 'soft-saw' : T.wave, phase(f))}*${fade}*${build}`, { right: `0.35*${wave(T.wave === 'saw' ? 'soft-saw' : T.wave, phase(f * 1.006))}*${fade}*${build}`, seed: r.seed() });
    });
    layers.push(...air);
  } else {
    const spread = r.pick([1.5, 2, 1.335, 1.26]);
    const trem = character === 'pulse' ? `*(0.55+0.45*sin(2*PI*(${fmt(r.range(2.5, 5))}*t+${fmt(r.range(4, 10))}*t*t)))` : '';
    layers = [
      layer(`0.5*${wave(T.wave, phase(base))}*${build}${trem}`, { right: `0.5*${wave(T.wave, phase(base * 1.008))}*${build}${trem}`, seed: r.seed() }),
      layer(`0.28*${wave(T.wave, phase(base * spread))}*${build}${trem}`, { right: `0.28*${wave(T.wave, phase(base * spread * 1.006))}*${build}${trem}`, seed: r.seed() }),
      ...air
    ];
  }
  return { duration, master: 'highpass=f=150,lowpass=f=11000', fade: 0.012, layers };
}

// A tally: pitched blips that speed up and climb the palette's scale while a
// number counts or a chart builds, then land on a two-note chord at the
// moment (TALLY_LANDS_AT into the file, where finish anchors it). Dry and
// tonal throughout: a count should sound like play, not a noise build.
function tally(T, r) {
  const character = T.material === 'chip' ? 'blip' : r.pick(['blip', 'pluck', 'wood']);
  const count = r.int(5, 9);
  const span = TALLY_LANDS_AT;
  // Each variant starts on its own step of the scale, so repeats are told apart.
  const base = fold(T.root * T.pitch * semi(r.pick([0, 2, 4, 5, 7, 9])), 800);
  const steps = T.scale.length;
  const noteAt = (degree) => fold(base * semi(T.scale[degree % steps] + 12 * Math.floor(degree / steps)), 2600);
  const voice = (f, d, gain, delay) => {
    if (character === 'pluck') return [body(T, r, f, d * 1.4, { gain, delay })];
    if (character === 'wood') return [layer(`(sin(2*PI*${fmt(f * 0.75)}*t)*${decay(d * 0.35)}+0.4*sin(2*PI*${fmt(f * 1.9)}*t)*${decay(d * 0.2)})*${attack(0.0004)}`, { gain, delay, seed: r.seed() })];
    return [layer(`(${wave(T.material === 'chip' ? 'square' : 'sine', `2*PI*${fmt(f)}*t`)}+0.3*sin(2*PI*${fmt(f * 2)}*t))*${decay(d)}*${attack(0.001)}`, { right: `(${wave(T.material === 'chip' ? 'square' : 'sine', `2*PI*${fmt(f * 1.003)}*t`)}+0.3*sin(2*PI*${fmt(f * 2.006)}*t))*${decay(d)}*${attack(0.001)}`, gain, delay, seed: r.seed() })];
  };
  const d = r.range(0.028, 0.045) * T.decay;
  const layers = [];
  for (let i = 0; i < count; i++) {
    // (i/count)^0.65: the gaps shrink, so the count accelerates into its landing.
    const at = span * (i / count) ** 0.65;
    layers.push(...voice(noteAt(Math.round(i * steps * 1.5 / count)), d, 0.3 + 0.3 * (i / count), at));
  }
  // The landing is short: the chord marks the moment and is gone with the motion.
  const top = noteAt(Math.round(steps * 1.5));
  layers.push(...voice(top, d * 3, 0.7, span), ...voice(fold(top * 1.5, 2600), d * 2.5, 0.35, span));
  return { duration: span + 0.22, master: 'highpass=f=120,lowpass=f=7000', fade: 0.06, layers };
}

function tick(T, r) {
  const character = T.material === 'wood' ? r.pick(['wood', 'wood', 'click', 'double']) : r.pick(['click', 'glass', 'double', 'soft', 'wood']);
  const register = character === 'wood' ? r.range(850, 1500) : character === 'soft' ? r.range(1100, 1800) : r.range(1500, 2400);
  const f1 = Math.min(2400, register * Math.min(1.2, T.bright));
  const ratio = character === 'glass' ? r.range(2.6, 2.9) : character === 'wood' ? r.range(2.4, 2.7) : r.range(1.4, 1.6);
  const d1 = (character === 'soft' ? r.range(0.022, 0.035) : character === 'wood' ? r.range(0.006, 0.012) : r.range(0.012, 0.022)) * T.decay;
  const shape = T.material === 'chip' ? 'square' : 'sine';
  const one = (delay, gain) => [
    layer(`(${wave(shape, `2*PI*${fmt(f1)}*t`)}*${decay(d1)}+${fmt(character === 'soft' ? 0.15 : 0.4)}*sin(2*PI*${fmt(f1 * ratio)}*t)*${decay(d1 * 0.6)})*${attack(character === 'soft' ? 0.0015 : 0.0003)}`, { gain, delay, seed: r.seed() }),
    hiss(r, `${attack(0.0002)}*${decay(character === 'wood' ? 0.0015 : 0.0008)}`, `highpass=f=${character === 'wood' ? 1800 : 4000}`, { gain: (character === 'wood' ? 0.6 : character === 'soft' ? 0.1 : 0.35) * gain, delay })
  ];
  const layers = character === 'double' ? [...one(0, 1), ...one(r.range(0.018, 0.035), r.range(0.45, 0.7))] : one(0, 1);
  return { duration: 0.12, master: 'highpass=f=400', fade: 0.02, layers };
}

function pop(T, r) {
  const character = r.pick(['bubble', 'plop', 'cork', 'bloop']);
  const base = r.range(170, 360) * T.pitch;
  const ratio = r.range(1.7, 2.8) * (1 + T.bend * 0.5);
  const [fFrom, fTo] = character === 'plop' ? [base * ratio, base] : [base, base * ratio];
  const rate = character === 'bloop' ? r.range(14, 22) : r.range(24, 44);
  const bodyDecay = (character === 'bloop' ? r.range(0.05, 0.07) : r.range(0.026, 0.05)) * T.decay;
  const phase = `2*PI*(${fmt(fTo)}*t+${fmt((fFrom - fTo) / rate)}*(1-exp(-${fmt(rate)}*t)))`;
  const shape = T.material === 'chip' ? 'square' : T.wave === 'saw' ? 'soft-saw' : 'sine';
  const layers = [
    layer(`${wave(shape, phase)}*${decay(bodyDecay)}*${attack(0.0008)}`, { seed: r.seed() }),
    hiss(r, `${attack(0.0002)}*${decay(character === 'cork' ? 0.004 : 0.0015)}`, band(r.range(1800, 3200) * Math.min(1.1, T.bright), 1), { gain: character === 'cork' ? 0.6 : 0.25 })
  ];
  if (r.chance(0.4)) layers.push(layer(`0.3*sin(${phase}*1.5)*${decay(bodyDecay * 0.6)}*${attack(0.001)}`, { seed: r.seed() }));
  return { duration: character === 'bloop' ? 0.26 : 0.2, master: 'highpass=f=120', fade: 0.03, layers };
}

function shimmer(T, r) {
  const start = r.int(0, 3);
  const shapes = [[0, 2, 4], [0, 2, 4, 5], [0, 1, 2, 4], [0, 2, 4, 6, 7], [0, 3, 4], [0, 4, 7]];
  const steps = r.pick(shapes);
  const order = r.pick(['up', 'down', 'together']);
  const notes = steps.map((step) => scaleNote(T, start + step, 1));
  if (order === 'down') notes.reverse();
  const stagger = order === 'together' ? 0 : r.range(0.03, 0.09);
  const tail = r.range(0.3, 0.48);
  const layers = notes.map((f, i) => body(T, r, f, (tail - i * 0.03) * T.decay, { gain: 0.5 / (1 + i * 0.3), delay: i * stagger, at: 0.002, bend: 0 }));
  layers.push(hiss(r, `${attack(r.range(0.003, 0.03))}*${decay(r.range(0.12, 0.28))}`, `highpass=f=${fmt(Math.min(9000, r.range(6000, 8000) * T.bright))}`, { gain: 0.06 + 0.14 * T.air }));
  return { duration: 1.6, master: 'anull', fade: 0.3, layers };
}

function subdrop(T, r) {
  const character = r.pick(['clean', 'clean', 'growl', 'drop-hit']);
  const fFrom = r.range(62, 110) * Math.max(0.8, T.pitch);
  const fTo = r.range(27, 38);
  const tau = r.range(0.2, 0.55);
  const wobble = character === 'growl' ? `*(0.8+0.2*sin(2*PI*${fmt(r.range(4, 7))}*t))` : '';
  const third = character === 'growl' ? `+0.12*${glide(fFrom * 3, fTo * 3, tau)}` : '';
  const layers = [layer(`(${glide(fFrom, fTo, tau)}+${fmt(T.material === 'chip' ? 0.3 : r.range(0, 0.25))}*${glide(fFrom * 2, fTo * 2, tau)}${third})${wobble}*${attack(r.range(0.01, 0.04))}*${decay(r.range(0.45, 0.75) * T.decay)}`, { seed: r.seed() })];
  if (character === 'drop-hit') layers.push(hiss(r, `${attack(0.001)}*${decay(0.05)}`, 'lowpass=f=300', { gain: 0.6 }));
  return { duration: r.range(1.5, 2), master: character === 'growl' ? 'lowpass=f=320' : 'lowpass=f=200', fade: 0.3, layers };
}

function glide(f0, f1, tau) {
  return `sin(${glidePhase(f0, f1, tau)})`;
}

function click(T, r) {
  const freq = Math.min(3100, r.range(1900, 3100) * T.bright);
  const bodyHz = r.range(430, 780) * T.pitch;
  return {
    duration: 0.06,
    master: 'highpass=f=200',
    fade: 0.01,
    layers: [
      hiss(r, `${attack(0.0001)}*${decay(0.0009)}`, `highpass=f=${fmt(r.range(2600, 4200) * T.bright)}`, { gain: 0.7 }),
      layer(`${wave(T.material === 'chip' ? 'square' : 'sine', `2*PI*${fmt(freq)}*t`)}*${attack(0.0002)}*${decay(0.005 * T.decay)}`, { gain: 0.6, seed: r.seed() }),
      layer(`sin(2*PI*${fmt(bodyHz)}*t)*${attack(0.0005)}*${decay(0.0035 * T.decay)}`, { gain: 0.35, delay: 0.0005, seed: r.seed() })
    ]
  };
}

/**
 * One keyboard per kit: the board (switch type, register, body) comes from
 * the kit's generator, so every key of a seed sounds like the same keyboard,
 * and each key varies a little around it.
 */
export function keyboard(kitR) {
  const switchType = kitR.pick(['clicky', 'tactile', 'linear']);
  return {
    switchType,
    click: { clicky: kitR.range(0.85, 1.1), tactile: kitR.range(0.4, 0.6), linear: kitR.range(0.12, 0.25) }[switchType],
    leaf: switchType === 'clicky' ? 0.18 : 0.04,
    clickHz: kitR.range(3200, 5000),
    thock: kitR.range(280, 420),
    body: kitR.range(0.012, 0.022),
    bottom: kitR.range(0.0065, 0.0105),
    plate: kitR.range(3.2, 4),
    bottomGain: kitR.range(0.35, 0.65)
  };
}

function keystroke(T, r, kind = 'key', board = keyboard(r)) {
  const heavy = kind !== 'key';
  const jitter = () => r.range(0.94, 1.06);
  const clickHz = board.clickHz * (heavy ? 0.75 : 1) * jitter() * T.bright;
  const thock = board.thock * (heavy ? 0.75 : 1) * jitter() * Math.max(0.75, T.pitch);
  const bodyDecay = board.body * (heavy ? 1.7 : 1) * jitter() * Math.max(0.6, T.decay);
  const seed = r.seed();
  const layers = [
    layer(`${noise(0)}*${attack(0.0002)}*${decay(r.range(0.0019, 0.003))}`, { filter: `highpass=f=1500,${band(clickHz, 0.9)}`, gain: board.click * (heavy ? 0.7 : 1) * 1.8, seed }),
    layer(`sin(2*PI*${fmt(clickHz * 1.22)}*t)*${decay(0.0016)}*${attack(0.0002)}`, { gain: board.leaf, seed }),
    layer(`(0.75*${glide(thock, thock * 0.53, 0.006)}*${decay(bodyDecay * 0.5)}+0.8*${noise(1)}*${decay(bodyDecay * 0.4)})*${attack(0.0012)}`, { filter: 'lowpass=f=1500', gain: heavy ? 1 : board.switchType === 'linear' ? 1 : 0.85, delay: 0.0012, seed }),
    layer(`sin(2*PI*${fmt(thock * board.plate)}*t)*${decay(0.009)}*${attack(0.0005)}`, { gain: 0.1, delay: 0.001, seed }),
    layer(`${noise(2)}*${attack(0.0002)}*${decay(0.0014)}`, { filter: 'highpass=f=2200', gain: board.bottomGain * jitter(), delay: board.bottom * (heavy ? 1.4 : 1) * jitter(), seed })
  ];
  if (T.material === 'chip') layers.push(layer(`${wave('square', `2*PI*${fmt(r.range(900, 1600))}*t`)}*${attack(0.0005)}*${decay(0.012)}`, { gain: 0.25, seed }));
  if (heavy) layers.push(layer(`${noise(3)}*${attack(0.001)}*${decay(r.range(0.012, 0.022))}`, { filter: band(r.range(1500, 2100), 2.5), gain: r.range(0.18, 0.3), delay: r.range(0.003, 0.005), seed }));
  return { duration: kind === 'space' ? 0.17 : heavy ? 0.15 : 0.11, master: 'highpass=f=70,lowpass=f=13000', fade: 0.012, layers, dry: true };
}

function slide(T, r) {
  const duration = r.range(0.4, 0.62) * Math.sqrt(T.decay);
  const d = fmt(duration);
  const env = `${attack(0.03 * T.attack)}*clip((${d}-t)/${fmt(duration * 0.45)},0,1)`;
  const f = r.range(900, 1600) * T.bright;
  const rise = r.range(1.2, 1.6);
  const layers = [
    hiss(r, `${env}*(1-t/${d})`, band(f, 1.6), { gain: 1 }),
    hiss(r, `${env}*(t/${d})`, band(f * rise, 1.6), { gain: 1, k: 2 }),
    hiss(r, `${env}*(0.6+0.4*sin(2*PI*${fmt(r.range(18, 30))}*t))`, `lowpass=f=${fmt(400 + 300 * T.body)}`, { gain: 0.25 + 0.3 * T.body, k: 4 })
  ];
  if (T.bend > 0.5 || T.material === 'chip') layers.push(sweep(T, r, r.range(500, 700) * T.pitch, r.range(1100, 1500) * T.pitch, duration * 0.8, env, { gain: 0.22 }));
  return { duration, master: 'highpass=f=150', fade: 0.04, layers };
}

function snap(T, r) {
  const f = r.range(1900, 2900) * Math.sqrt(T.bright);
  return {
    duration: 0.16,
    master: 'highpass=f=300,lowpass=f=12000',
    fade: 0.02,
    layers: [
      hiss(r, `${attack(0.0003)}*${decay(r.range(0.008, 0.014) * T.decay)}`, band(f, 1.4), { gain: 1.6 }),
      hiss(r, `${attack(0.0001)}*${decay(0.0012)}`, 'highpass=f=3500', { gain: 0.7, k: 2 }),
      layer(`sin(2*PI*${fmt(r.range(900, 1300) * T.pitch)}*t)*${attack(0.0005)}*${decay(0.012 * T.decay)}`, { gain: 0.25, delay: 0.001, seed: r.seed() })
    ]
  };
}

function thud(T, r) {
  const f = r.range(85, 130) * Math.max(0.7, T.pitch);
  return {
    duration: r.range(0.45, 0.6),
    master: 'highpass=f=30,lowpass=f=3500',
    fade: 0.08,
    layers: [
      layer(`${glide(f, f * 0.5, 0.03)}*${attack(0.002)}*${decay(r.range(0.09, 0.14) * T.decay)}`, { gain: 0.8 + 0.3 * T.body, seed: r.seed() }),
      hiss(r, `${attack(0.001)}*${decay(r.range(0.025, 0.04) * T.decay)}`, `lowpass=f=${fmt(r.range(450, 800))}`, { gain: 0.9 }),
      hiss(r, `${attack(0.0003)}*${decay(0.004)}`, band(r.range(700, 1200) * T.bright, 0.9), { gain: 0.3, k: 2 })
    ]
  };
}

function chime(T, r) {
  const start = r.int(0, 2);
  const steps = r.pick([[0, 2, 4], [0, 1, 2], [0, 2, 3, 4], [0, 3]]);
  const gap = r.range(0.07, 0.12);
  const layers = steps.map((step, i) => body(T, r, scaleNote(T, start + step), r.range(0.4, 0.55) * T.decay, { gain: 0.5, delay: i * gap, at: 0.0015, bend: 0 }));
  return { duration: 1.4 + steps.length * gap, master: 'highpass=f=200', fade: 0.35, layers };
}

function ding(T, r) {
  const f = scaleNote(T, r.int(0, 4));
  return { duration: 1.3, master: 'highpass=f=180', fade: 0.4, layers: [body(T, r, f, r.range(0.45, 0.65) * T.decay, { gain: 0.7, at: 0.001, bend: 0 }), hiss(r, `${attack(0.0002)}*${decay(0.002)}`, `highpass=f=${fmt(5000 * T.bright)}`, { gain: 0.2 })] };
}

function ping(T, r) {
  const f = fold(r.range(1500, 2300) * T.pitch, 2400);
  const shape = T.material === 'chip' ? 'square' : 'sine';
  return {
    duration: 0.8,
    master: 'highpass=f=300',
    fade: 0.25,
    layers: [
      layer(`${wave(shape, glidePhase(f * 1.04, f, 0.02))}*${attack(0.0008 * T.attack)}*${decay(r.range(0.12, 0.2) * T.decay)}`, { right: `${wave(shape, glidePhase(f * 1.042, f * 1.001, 0.02))}*${attack(0.0008 * T.attack)}*${decay(r.range(0.12, 0.2) * T.decay)}`, gain: 0.7, seed: r.seed() }),
      layer(`0.2*sin(2*PI*${fmt(f * 2)}*t)*${decay(0.05)}`, { gain: 0.6, seed: r.seed() })
    ]
  };
}

function glitch(T, r) {
  const duration = r.range(0.3, 0.45);
  const count = r.int(6, 10);
  const layers = [];
  let at = 0;
  for (let i = 0; i < count && at < duration - 0.02; i++) {
    const length = r.range(0.015, 0.05);
    const gate = `between(t,${fmt(at)},${fmt(at + length)})*clip((t-${fmt(at)})/0.001,0,1)*clip((${fmt(at + length)}-t)/0.001,0,1)`;
    if (r.chance(0.55)) {
      const f = r.range(300, 2400) * T.pitch;
      layers.push(layer(`${wave(r.pick(['square', 'saw', 'pulse']), `2*PI*${fmt(f)}*t`)}*${gate}`, { gain: 0.35, seed: r.seed() }));
    } else {
      layers.push(hiss(r, gate, band(r.range(800, 6000) * T.bright, 0.8), { gain: 0.8, k: (i % 3) * 2 }));
    }
    at += length + (r.chance(0.3) ? r.range(0.005, 0.03) : 0);
  }
  return { duration, master: `highpass=f=180,lowpass=f=9000,acrusher=bits=${T.crush ? T.crush.bits : 8}:samples=${r.int(2, 4)}:mode=lin:aa=1:mix=0.6`, fade: 0.02, layers };
}

function tapeStop(T, r) {
  const duration = r.range(0.55, 0.8);
  const d = fmt(duration);
  const chord = [0, r.pick([3, 4]), 7].map((step) => r.range(160, 220) * T.pitch * semi(step));
  // Frequency falls as (1 - t/d)^2: phase = 2π f0 d/3 (1 - (1 - t/d)^3).
  const phase = (f) => `2*PI*${fmt(f * duration / 3)}*(1-pow(max(1-t/${d},0),3))`;
  const env = `${attack(0.003)}*pow(max(1-t/${d},0),0.6)`;
  return {
    duration,
    master: 'highpass=f=40,lowpass=f=5000',
    fade: 0.04,
    layers: [
      ...chord.map((f) => layer(`${wave(T.wave === 'sine' ? 'soft-saw' : T.wave, phase(f))}*${env}`, { right: `${wave(T.wave === 'sine' ? 'soft-saw' : T.wave, phase(f * 1.004))}*${env}`, gain: 0.3, seed: r.seed() })),
      hiss(r, `${env}*pow(max(1-t/${d},0),2)`, `lowpass=f=${fmt(2500 * T.bright)}`, { gain: 0.12 })
    ]
  };
}

function pageTurn(T, r) {
  const duration = r.range(0.5, 0.7);
  const d = fmt(duration);
  const swell = `pow(sin(PI*min(t/${d},1)),1.5)`;
  // Crinkle: sparse random spikes through a resonant band, under a swell.
  const crinkle = `gt(random(0),${fmt(r.range(0.985, 0.993))})*2*(random(1)-0.5)`;
  return {
    duration,
    master: 'highpass=f=250,lowpass=f=11000',
    fade: 0.05,
    layers: [
      layer(`${crinkle}*${swell}`, { right: `gt(random(0),0.988)*2*(random(1)-0.5)*${swell}`, filter: band(r.range(2500, 4000) * T.bright, 0.7), gain: 3, seed: r.seed() }),
      hiss(r, `${swell}*(0.5+0.5*sin(2*PI*${fmt(r.range(7, 12))}*t))`, band(r.range(1800, 3200) * T.bright, 0.9), { gain: 0.7, k: 2 }),
      hiss(r, `exp(-pow((t-${fmt(duration * 0.7)})/${fmt(duration * 0.12)},2))`, `lowpass=f=${fmt(500 + 300 * T.body)}`, { gain: 0.6, k: 4 })
    ]
  };
}

function penScribble(T, r) {
  const duration = r.range(0.7, 1.1);
  const d = fmt(duration);
  const rate = r.range(5, 8);
  const strokes = `pow(abs(sin(PI*${fmt(rate)}*t+${fmt(r.range(0.3, 0.5))}*sin(2*PI*${fmt(rate * 0.37)}*t))),3)`;
  const env = `${attack(0.02)}*clip((${d}-t)/0.08,0,1)`;
  return {
    duration,
    master: 'highpass=f=600,lowpass=f=10000',
    fade: 0.04,
    layers: [
      hiss(r, `${strokes}*${env}`, band(r.range(3200, 4800) * T.bright, 1.3), { gain: 1.2 }),
      hiss(r, `${strokes}*${env}*(0.7+0.3*random(4))`, band(r.range(1400, 2000), 2), { gain: 0.5, k: 2 })
    ]
  };
}

function cameraShutter(T, r) {
  const second = r.range(0.055, 0.11);
  const clack = (delay, gain) => [
    hiss(r, `${attack(0.0002)}*${decay(r.range(0.004, 0.007))}`, band(r.range(2200, 3500) * T.bright, 1.2), { gain: 1.4 * gain, delay }),
    layer(`(sin(2*PI*${fmt(r.range(1100, 1500))}*t)+0.5*sin(2*PI*${fmt(r.range(2600, 3300))}*t))*${attack(0.0003)}*${decay(0.008)}`, { gain: 0.25 * gain, delay, seed: r.seed() }),
    hiss(r, `${attack(0.0008)}*${decay(0.018)}`, `lowpass=f=900`, { gain: 0.35 * gain, delay, k: 2 })
  ];
  const layers = [...clack(0, 1), ...clack(second, 0.8)];
  if (!['glass', 'chip'].includes(T.material) && r.chance(0.6)) {
    const start = second + 0.03;
    layers.push(layer(`${wave('saw', `2*PI*${fmt(r.range(180, 260))}*t`)}*${attack(0.01)}*clip((0.16-t)/0.03,0,1)*between(t,0,0.16)`, { filter: band(1800, 1), gain: 0.12, delay: start, seed: r.seed() }));
  }
  return { duration: 0.42, master: 'highpass=f=150,lowpass=f=12000', fade: 0.05, layers };
}

function cash(T, r) {
  const f = scaleNote(T, r.int(2, 4), 1);
  const ring = r.range(0.35, 0.5) * T.decay;
  const tines = ['metal', 'glass', 'chip'].includes(T.material) ? T : { ...T, material: 'metal' };
  return {
    duration: 1.3,
    master: 'highpass=f=120',
    fade: 0.35,
    layers: [
      hiss(r, `${attack(0.0005)}*${decay(0.02)}`, band(r.range(900, 1400), 0.8), { gain: 1 }),
      layer(`${glide(160, 90, 0.02)}*${attack(0.001)}*${decay(0.05)}`, { gain: 0.45, seed: r.seed() }),
      body(tines, r, f, ring, { gain: 0.42, delay: r.range(0.06, 0.09), bend: 0 }),
      body(tines, r, f * semi(r.pick([4, 5, 7])), ring * 1.2, { gain: 0.42, delay: r.range(0.14, 0.19), bend: 0 })
    ]
  };
}

function notification(T, r) {
  const first = scaleNote(T, r.int(0, 3));
  const interval = r.pick([5, 7, 4, 12]);
  const gap = r.range(0.09, 0.14);
  return {
    duration: 0.9,
    master: 'highpass=f=200',
    fade: 0.25,
    layers: [
      body(T, r, first, r.range(0.16, 0.24) * T.decay, { gain: 0.55, at: 0.002, bend: 0 }),
      body(T, r, first * semi(interval), r.range(0.24, 0.32) * T.decay, { gain: 0.55, delay: gap, at: 0.002, bend: 0 })
    ]
  };
}

function errorBuzz(T, r) {
  const f = r.range(130, 190) * Math.max(0.8, Math.min(1.2, T.pitch));
  const pulse = r.range(0.1, 0.14);
  const gap = r.range(0.05, 0.08);
  const shape = T.material === 'chip' ? 'square' : r.pick(['pulse', 'saw', 'square']);
  const one = (delay) => layer(`${wave(shape, `2*PI*${fmt(f)}*t`)}*${attack(0.004)}*clip((${fmt(pulse)}-t)/0.012,0,1)`, { right: `${wave(shape, `2*PI*${fmt(f * 1.006)}*t`)}*${attack(0.004)}*clip((${fmt(pulse)}-t)/0.012,0,1)`, gain: 0.5, delay, seed: r.seed() });
  const layers = [one(0), one(pulse + gap)];
  if (r.chance(0.5)) layers.push(one(2 * (pulse + gap)));
  return { duration: 0.6, master: 'highpass=f=90,lowpass=f=2600', fade: 0.04, layers, dry: true };
}

function success(T, r) {
  const start = r.int(0, 1);
  const steps = r.pick([[0, 2, 4], [0, 2, 4, 5], [0, 4, 5], [0, 2, 5]]);
  const gap = r.range(0.08, 0.11);
  const layers = steps.map((step, i) => body(T, r, scaleNote(T, start + step), (i === steps.length - 1 ? 0.5 : 0.18) * T.decay, { gain: 0.48, delay: i * gap, at: 0.0015, bend: 0 }));
  layers.push(hiss(r, `${attack(0.004)}*${decay(0.25)}`, `highpass=f=${fmt(7000 * Math.min(1.2, T.bright))}`, { gain: 0.06 + 0.08 * T.air, delay: (steps.length - 1) * gap }));
  return { duration: 1.2 + steps.length * gap, master: 'highpass=f=180', fade: 0.35, layers };
}

function boing(T, r) {
  const f0 = r.range(140, 240) * T.pitch;
  const vib = r.range(9, 14);
  const depth = r.range(0.25, 0.4);
  const tau = r.range(0.18, 0.28) * T.decay;
  // Frequency rising from f0 and wobbling at vib Hz, the wobble dying away.
  const phase = `2*PI*(${fmt(f0)}*t+${fmt(f0 * r.range(0.15, 0.35))}*t*t)-${fmt((depth * f0) / vib)}*exp(-t/${fmt(tau)})*cos(2*PI*${fmt(vib)}*t)`;
  const env = `${attack(0.002)}*${decay(r.range(0.2, 0.3) * T.decay)}`;
  return {
    duration: 0.8,
    master: 'highpass=f=80,lowpass=f=6000',
    fade: 0.12,
    layers: [layer(`${wave(T.material === 'chip' ? 'square' : 'triangle', phase)}*${env}`, { gain: 0.8, seed: r.seed() }), hiss(r, `${attack(0.0005)}*${decay(0.01)}`, `lowpass=f=1200`, { gain: 0.3 })]
  };
}

function sparkle(T, r) {
  const count = r.int(6, 10);
  const span = r.range(0.45, 0.7);
  const layers = [];
  for (let i = 0; i < count; i++) {
    const at = (span * i) / count + r.range(0, span / count);
    const f = fold(scaleNote(T, r.int(0, T.scale.length - 1), 1) * (T.material === 'chip' ? 1 : r.pick([1, 2])), 3000);
    const pan = r.range(0.2, 0.8);
    const tone = `${wave(T.material === 'chip' ? 'square' : 'sine', `2*PI*${fmt(f)}*t`)}*${attack(0.001)}*${decay(r.range(0.05, 0.12) * T.decay)}`;
    layers.push(layer(`${fmt(pan)}*${tone}`, { right: `${fmt(1 - pan)}*${tone}`, gain: 0.32 + 0.15 * (1 - i / count), delay: at, seed: r.seed() }));
  }
  layers.push(hiss(r, `${attack(0.05)}*${decay(0.3)}`, `highpass=f=${fmt(Math.min(10000, 8000 * T.bright))}`, { gain: 0.05 + 0.08 * T.air }));
  return { duration: span + 0.7, master: 'highpass=f=500', fade: 0.3, layers };
}

function footstep(T, r) {
  const toe = r.range(0.03, 0.06);
  const crunch = T.material === 'wood' ? 0.4 : r.range(0.5, 0.9);
  const step = (delay, gain) => [
    hiss(r, `${attack(0.001)}*${decay(r.range(0.018, 0.03))}`, `lowpass=f=${fmt(r.range(300, 500))}`, { gain: 1.1 * gain, delay }),
    layer(`${glide(r.range(90, 130), 55, 0.02)}*${attack(0.001)}*${decay(0.04)}`, { gain: 0.45 * gain * (0.5 + T.body), delay, seed: r.seed() }),
    hiss(r, `${attack(0.0008)}*${decay(r.range(0.012, 0.02))}`, band(r.range(1200, 2400) * T.bright, 0.8), { gain: crunch * gain * 0.8, delay, k: 2 })
  ];
  return { duration: 0.32, master: 'highpass=f=40,lowpass=f=8000', fade: 0.05, layers: [...step(0, 1), ...step(toe, 0.6)] };
}

function door(T, r) {
  const latch = r.range(0.11, 0.18);
  return {
    duration: 1,
    master: 'highpass=f=35,lowpass=f=8000',
    fade: 0.2,
    layers: [
      layer(`${glide(r.range(90, 120), 48, 0.03)}*${attack(0.002)}*${decay(r.range(0.12, 0.18) * T.decay)}`, { gain: 0.9, seed: r.seed() }),
      hiss(r, `${attack(0.002)}*${decay(0.06 * T.decay)}`, `lowpass=f=${fmt(r.range(600, 900))}`, { gain: 0.9 }),
      hiss(r, `${attack(0.003)}*${decay(0.25 * T.decay)}`, band(r.range(250, 400), 2), { gain: 0.25, k: 2 }),
      hiss(r, `${attack(0.0002)}*${decay(0.004)}`, band(r.range(2500, 3500), 1.5), { gain: 0.9, delay: latch, k: 4 }),
      layer(`(sin(2*PI*${fmt(r.range(1600, 2100))}*t)+0.5*sin(2*PI*${fmt(r.range(3400, 4200))}*t))*${attack(0.0003)}*${decay(0.01)}`, { gain: 0.2, delay: latch, seed: r.seed() })
    ]
  };
}

// ---------------------------------------------------------------------------
// The synthesis families of docs/LEARNED_STYLES_RFC.md §10.5: friction,
// water, breaks, crowds and voices, each built from physical parts so the
// free library covers what a kit asks for. All tonal or dry at heart (a
// periodic excitation through resonators), so they pass the hiss and wash
// guard under a voice.

/** A sharp periodic pulse train of a phase expression: a stick-slip excitation, a glottal source. */
const pulses = (phase, sharp) => `pow(max(0,sin(${phase})),${sharp})`;
/** Phase (radians) of a tone gliding linearly from f0 to f1 over d seconds (held after). */
const linearPhase = (f0, f1, d) => `2*PI*(${fmt(f0)}*min(t,${fmt(d)})+${fmt((f1 - f0) / (2 * d))}*pow(min(t,${fmt(d)}),2)+${fmt(f1)}*max(t-${fmt(d)},0))`;
/** An excitation through resonators: one bandpass layer per [Hz, gain], same source. */
function resonate(r, source, modes, { q = 8, gain = 1, delay = 0, pan = 0.5 } = {}) {
  const seed = r.seed();
  return modes.map(([f, g]) => layer(`${fmt(2 * (1 - pan))}*${source}`, { right: `${fmt(2 * pan)}*${source}`, filter: band(Math.min(4200, f), q), gain: gain * g, delay, seed }));
}

// Vowel formants (F1, F2, F3) of an adult voice.
const VOWELS = Object.freeze({ a: [730, 1090, 2440], ae: [660, 1720, 2410], e: [530, 1840, 2480], i: [300, 2200, 2900], o: [570, 840, 2410], u: [320, 870, 2240], er: [490, 1350, 1690] });
/** A voiced sound: a glottal pulse train on `phase` through a vowel's formants, under `env`. */
function voiced(r, phase, vowel, env, { gain = 1, delay = 0, pan = 0.5, q = 5 } = {}) {
  const [f1, f2, f3] = VOWELS[vowel];
  const source = `${pulses(phase, 10)}*${env}`;
  return resonate(r, source, [[f1, 1], [f2, 0.55], [f3, 0.18]], { q, gain, delay, pan });
}

function creak(T, r) {
  const character = r.pick(['creak', 'groan', 'squeak']);
  const p = {
    creak: { d: [0.7, 1.3], rate: [28, 55], end: [0.6, 1.5], modes: [[350, 600], [800, 1300], [1700, 2600]], q: [7, 14], sharp: 18 },
    groan: { d: [1.2, 2], rate: [9, 18], end: [0.7, 1.3], modes: [[90, 160], [220, 380], [500, 800]], q: [5, 9], sharp: 14 },
    squeak: { d: [0.18, 0.4], rate: [380, 700], end: [1.15, 1.6], modes: [[1100, 1600], [1900, 2600], [2800, 3400]], q: [3, 5], sharp: 6 }
  }[character];
  const duration = r.range(...p.d) * Math.sqrt(T.decay);
  const f0 = r.range(...p.rate) * Math.sqrt(T.pitch);
  const f1 = f0 * r.range(...p.end);
  // Stick-slip: the slip rate wanders and the grip comes and goes, so no two cycles match.
  const phase = `${linearPhase(f0, f1, duration)}+${fmt(r.range(1.5, 3))}*sin(2*PI*${fmt(r.range(2, 5))}*t)`;
  const grip = `(0.55+0.45*pow(sin(2*PI*${fmt(r.range(1.5, 4))}*t+${fmt(r.range(0, 3))}),2))`;
  const source = `${pulses(phase, p.sharp)}*${grip}*${skew(duration, r.range(1.1, 1.8), r.range(0.9, 1.4))}`;
  const scale = (character === 'groan' ? T.pitch : T.bright);
  const modes = p.modes.map(([lo, hi], i) => [r.range(lo, hi) * scale, [1, 0.7, 0.4][i]]);
  return { duration: duration + 0.08, master: `highpass=f=${character === 'groan' ? 50 : 150},lowpass=f=${character === 'groan' ? 2500 : 4500}`, fade: 0.06, layers: resonate(r, source, modes, { q: r.range(...p.q), pan: r.range(0.35, 0.65) }) };
}

function water(T, r) {
  const character = r.pick(['bubbles', 'drip', 'gurgle']);
  // A bubble rings at its size's frequency and rises as it closes (a Minnaert bubble).
  const bubble = (at, f0, rise, tau, gain, pan) => {
    const tone = `sin(2*PI*${fmt(f0)}*(t+${fmt(rise / 2)}*t*t))*${attack(0.0005)}*${decay(tau)}`;
    return layer(`${fmt(2 * (1 - pan))}*${tone}`, { right: `${fmt(2 * pan)}*${tone}`, gain, delay: at, seed: r.seed() });
  };
  const layers = [];
  let span;
  if (character === 'drip') {
    span = r.range(0.25, 0.4);
    layers.push(hiss(r, `${attack(0.0002)}*${decay(0.003)}`, band(r.range(1500, 2500), 1), { gain: 0.25 }));
    layers.push(bubble(0.002, fold(r.range(600, 1200) * T.pitch, 2200), r.range(15, 30), r.range(0.03, 0.06) * T.decay, 1, 0.5));
    if (r.chance(0.6)) layers.push(bubble(r.range(0.15, 0.28), fold(r.range(700, 1400) * T.pitch, 2200), r.range(15, 30), r.range(0.02, 0.04) * T.decay, 0.4, r.range(0.3, 0.7)));
  } else {
    const gurgle = character === 'gurgle';
    const count = gurgle ? r.int(14, 22) : r.int(5, 9);
    span = gurgle ? r.range(0.8, 1.2) : r.range(0.4, 0.8);
    for (let i = 0; i < count; i++) {
      const f0 = fold((gurgle ? r.range(180, 600) : r.range(350, 1400)) * Math.sqrt(T.pitch), 2200);
      layers.push(bubble(r.range(0, span), f0, r.range(4, 12), r.range(gurgle ? 0.02 : 0.015, gurgle ? 0.07 : 0.05) * T.decay, r.range(0.4, 1), r.range(0.25, 0.75)));
    }
  }
  return { duration: span + 0.3, master: `highpass=f=120,lowpass=f=${character === 'gurgle' ? 2500 : 6000}`, fade: 0.1, layers };
}

function breaking(T, r) {
  const character = r.pick(['glass', 'wood', 'ceramic']);
  const shard = character === 'glass' ? { ...T, material: 'glass' } : character === 'ceramic' ? { ...T, material: 'glass', decay: T.decay * 0.5 } : { ...T, material: 'wood' };
  // Stage 1, the crack: a sharp transient and the material's first ring.
  const crack = Math.min(4000, r.range(1800, 3200) * T.bright);
  const layers = [
    hiss(r, `${attack(0.0002)}*${decay(r.range(0.003, 0.006))}`, band(crack, 0.8), { gain: 1 }),
    body(shard, r, r.range(character === 'glass' ? 1400 : 500, character === 'glass' ? 2400 : 900), 0.05, { gain: 0.4, bend: 0 })
  ];
  // Stage 2, the break: the body gives way.
  const at = r.range(0.03, 0.09);
  layers.push(
    layer(`${glide(r.range(110, 180) * T.pitch, r.range(50, 70), 0.04)}*${attack(0.002)}*${decay(r.range(0.08, 0.15) * T.decay)}`, { gain: 0.5 + 0.4 * T.body, delay: at, seed: r.seed() }),
    hiss(r, `${attack(0.001)}*${decay(r.range(0.04, 0.08) * T.decay)}`, band(r.range(600, 1500), 0.9), { gain: 0.6, delay: at, k: 2 })
  );
  // Stage 3, the debris: pieces land one after another, each quieter.
  const pieces = r.int(6, 11);
  let time = at + 0.04;
  for (let i = 0; i < pieces; i++) {
    time += r.range(0.03, 0.12) * (1 + i * 0.15);
    const level = 0.5 * 0.85 ** i * r.range(0.7, 1.1);
    // Splinters knock like wood; shards and chips ring.
    const [lo, hi] = { wood: [280, 700], glass: [1600, 3600], ceramic: [900, 2200] }[character];
    layers.push(body(shard, r, fold(r.range(lo, hi) * T.pitch, 3800), r.range(0.04, character === 'wood' ? 0.07 : 0.12), { gain: level, delay: time, bend: 0 }));
  }
  return { duration: time + 0.35, master: 'highpass=f=45,lowpass=f=7500', fade: 0.15, layers };
}

function crowd(T, r) {
  const character = r.pick(['murmur', 'cheer', 'laugh']);
  const duration = { murmur: r.range(1.4, 2), cheer: r.range(1.2, 1.8), laugh: r.range(1, 1.6) }[character];
  const d = fmt(duration);
  const layers = [];
  const voices = character === 'murmur' ? r.int(5, 7) : r.int(4, 6);
  for (let i = 0; i < voices; i++) {
    const f0 = r.range(character === 'cheer' ? 160 : 95, character === 'cheer' ? 320 : 230) * Math.sqrt(T.pitch);
    const start = character === 'murmur' ? 0 : r.range(0, 0.25);
    const vibrato = `+0.4*sin(2*PI*${fmt(r.range(4.5, 6))}*t)`;
    let phase, env, vowel;
    if (character === 'murmur') {
      // Babble: syllables at a talking rate, each voice its own vowel colour.
      phase = `2*PI*${fmt(f0)}*t+${fmt(r.range(2, 6))}*sin(2*PI*${fmt(r.range(0.6, 1.4))}*t)`;
      env = `pow(sin(PI*${fmt(r.range(3, 6))}*t+${fmt(r.range(0, 3))}),2)*(0.6+0.4*sin(2*PI*${fmt(r.range(0.4, 1))}*t))*min(t/0.3,1)*min((${d}-t)/0.4,1)`;
      vowel = r.pick(['a', 'e', 'o', 'er', 'u']);
    } else if (character === 'cheer') {
      // "Yeah!": one held vowel sliding up, then falling away.
      phase = `${linearPhase(f0, f0 * r.range(1.2, 1.5), duration * 0.5)}${vibrato}`;
      env = `${skew(duration - start, r.range(1, 1.6), r.range(1.4, 2))}`;
      vowel = r.pick(['ae', 'e', 'a', 'o']);
    } else {
      // "Ha-ha-ha": quick gated syllables on a falling pitch.
      phase = `${linearPhase(f0 * 1.15, f0 * 0.8, duration)}${vibrato}`;
      env = `pow(max(0,sin(PI*${fmt(r.range(4.5, 6.5))}*t)),3)*${skew(duration - start, 1, 1.6)}`;
      vowel = r.pick(['a', 'ae']);
    }
    layers.push(...voiced(r, phase, vowel, env, { gain: 0.5, delay: start, pan: r.range(0.2, 0.8) }));
  }
  // Claps under a cheer: short bursts, few enough that the voices lead.
  if (character === 'cheer') for (let i = 0, n = r.int(4, 8); i < n; i++) layers.push(hiss(r, `${attack(0.0005)}*${decay(0.012)}`, band(r.range(1000, 2200), 1.5), { gain: 0.35, delay: r.range(0.1, duration - 0.2), k: (i % 3) * 2 }));
  return { duration: duration + 0.2, master: 'highpass=f=90,lowpass=f=3800', fade: 0.25, layers };
}

function reaction(T, r) {
  const character = r.pick(['ooh', 'aah', 'huh', 'wow', 'uh-oh']);
  const f0 = r.pick([r.range(105, 150), r.range(185, 250)]) * Math.sqrt(T.pitch);
  const vibrato = `+0.35*sin(2*PI*${fmt(r.range(4.8, 6))}*t)`;
  const layers = [];
  let duration;
  if (character === 'uh-oh') {
    // Two syllables: a short high "uh", a lower held "oh".
    const gap = r.range(0.17, 0.24);
    duration = gap + r.range(0.3, 0.42);
    layers.push(...voiced(r, `2*PI*${fmt(f0 * 1.12)}*t`, 'a', `${attack(0.02)}*clip((0.14-t)/0.03,0,1)`, { gain: 0.8 }));
    layers.push(...voiced(r, `${linearPhase(f0 * 0.88, f0 * 0.8, duration - gap)}${vibrato}`, 'o', skew(duration - gap, 0.6, 1.4), { gain: 0.9, delay: gap }));
  } else if (character === 'wow') {
    // W–a–u: the lips open into "a" and close again; two formant sets crossfade.
    duration = r.range(0.6, 0.9);
    const d = fmt(duration);
    const phase = `2*PI*${fmt(f0)}*(t+${fmt(r.range(0.15, 0.3) * duration / Math.PI)}*(1-cos(PI*min(t,${d})/${d})))${vibrato}`;
    const open = `pow(sin(PI*min(t,${d})/${d}),1.5)`;
    layers.push(...voiced(r, phase, 'a', `${open}*${skew(duration, 0.8, 1.2)}`, { gain: 1 }));
    layers.push(...voiced(r, phase, 'u', `(1-${open})*${skew(duration, 0.6, 1)}`, { gain: 0.7 }));
  } else {
    const shape = { ooh: ['u', [0.7, 1], 0.25], aah: ['a', [0.6, 0.9], -0.22], huh: ['er', [0.3, 0.45], 0.5] }[character];
    duration = r.range(...shape[1]);
    const d = fmt(duration);
    // Pitch contour: an impressed "ooh" rises and falls, a realised "aah" falls, a puzzled "huh?" rises.
    const contour = character === 'ooh'
      ? `2*PI*${fmt(f0)}*(t+${fmt(shape[2] * duration / Math.PI)}*(1-cos(PI*min(t,${d})/${d})))`
      : linearPhase(f0, f0 * (1 + shape[2] * r.range(0.8, 1.2)), duration);
    layers.push(...voiced(r, `${contour}${vibrato}`, shape[0], skew(duration, character === 'huh' ? 0.5 : 0.8, character === 'huh' ? 0.7 : 1.3), { gain: 1 }));
    // The breath of the "h".
    if (character !== 'ooh') layers.push(hiss(r, `${attack(0.005)}*${decay(0.04)}`, 'lowpass=f=1800', { gain: 0.15 }));
  }
  return { duration: duration + 0.15, master: 'highpass=f=80,lowpass=f=4500', fade: 0.08, layers };
}

// ---------------------------------------------------------------------------
// The everyday families of the free library (docs/LEARNED_STYLES_RFC.md
// §10.5): a whip, a walk by surface, UI hover and toggle, knocks by
// material, a slide whistle and a cartoon zip. Same rules as the synthesis
// families: seeded, varied in construction, band-limited so they pass the
// hiss and wash guard under a voice.

/** A layer placed at pan (0 left, 1 right) with equal-power-ish gains. */
const panned = (r, left, right, pan, opts = {}) => layer(`${fmt(2 * (1 - pan))}*${left}`, { right: `${fmt(2 * pan)}*${right}`, seed: r.seed(), ...opts });

function whip(T, r) {
  const character = r.pick(['whip-pan', 'crack', 'zing']);
  const duration = r.range(0.13, 0.2) * Math.sqrt(T.decay);
  const d = fmt(duration);
  const shape = skew(duration, r.range(2.4, 3.4), 1);
  // A dark palette still keeps the bands up: a narrow low band reads as a note.
  const lo = r.range(550, 800) * Math.min(1.15, Math.max(0.85, T.bright));
  const bands = [lo, lo * 2, lo * 3.6].map((f) => Math.min(3600, f));
  if (r.chance(0.6)) bands.reverse();
  const panFrom = r.range(0.1, 0.3);
  const flip = r.chance(0.5);
  const panL = `(${fmt(flip ? 1 - panFrom : panFrom)}+${fmt((flip ? -1 : 1) * (1 - 2 * panFrom))}*min(t/${d},1))`;
  const panR = `(1-${panL})`;
  const width = duration * r.range(0.18, 0.28);
  const layers = bands.map((f, i) => {
    const env = `exp(-pow((t-${fmt(duration * (0.45 + 0.2 * i))})/${fmt(width)},2))*${shape}`;
    return layer(`2*${noise(i)}*${env}*${panL}`, { right: `2*${noise(i + 4)}*${env}*${panR}`, filter: band(f, r.range(0.7, 1.1)), gain: 1.2, seed: r.seed() });
  });
  layers.push(hiss(r, shape, `lowpass=f=${fmt(250 + 150 * T.body)}`, { gain: 0.12 + 0.15 * T.body, k: 6 }));
  // The crack: the tip snaps where the sweep peaks.
  if (character === 'crack') layers.push(hiss(r, `${attack(0.0002)}*${decay(0.004)}`, band(r.range(1800, 2600), 1), { gain: 0.9, delay: duration * 0.78, k: 2 }));
  if (character === 'zing' || T.bend > 0.5 || T.material === 'chip') {
    const f0 = r.range(500, 800) * T.pitch;
    layers.push(sweep(T, r, f0, Math.min(2400, f0 * r.range(2, 2.8)), duration * 0.5, shape, { gain: character === 'zing' ? 0.22 : 0.12 }));
  }
  return { duration: duration + 0.06, master: 'highpass=f=180,lowpass=f=7000', fade: 0.03, layers };
}

const SURFACES = Object.freeze({
  // heel: the knock's pitch; scuff: the noise of the sole; grains: how many bits crunch under it.
  wood: { heel: [120, 170], heelDecay: 0.045, scuff: [900, 1400], scuffGain: 0.3, grains: [0, 0], ring: true },
  concrete: { heel: [85, 115], heelDecay: 0.03, scuff: [1600, 2400], scuffGain: 0.55, grains: [0, 0] },
  grass: { heel: [70, 95], heelDecay: 0.03, scuff: [600, 1000], scuffGain: 0.45, grains: [5, 8], grainBand: [700, 1400], swish: true },
  gravel: { heel: [80, 110], heelDecay: 0.03, scuff: [900, 1400], scuffGain: 0.3, grains: [10, 16], grainBand: [800, 1900] }
});

function footsteps(T, r) {
  const surface = r.pick(Object.keys(SURFACES));
  const s = SURFACES[surface];
  const steps = r.int(3, 4);
  const pace = r.range(0.42, 0.56);
  const lead = r.chance(0.5) ? 0 : 1;
  const wood = { ...T, material: 'wood' };
  const layers = [];
  let at = 0;
  for (let i = 0; i < steps; i++) {
    // Left and right feet: each sits to its side and lands a little differently.
    const left = (i + lead) % 2 === 0;
    const pan = (left ? 0.38 : 0.62) + r.range(-0.04, 0.04);
    const level = (left ? 1 : r.range(0.8, 0.92)) * r.range(0.9, 1.05);
    const heel = r.range(...s.heel) * Math.max(0.75, T.pitch) * (left ? 1 : r.range(0.9, 0.97));
    const toe = at + r.range(0.035, 0.06);
    layers.push(panned(r, `${glide(heel, heel * 0.6, 0.02)}*${attack(0.001)}*${decay(s.heelDecay)}`, `${glide(heel, heel * 0.6, 0.02)}*${attack(0.001)}*${decay(s.heelDecay)}`, pan, { gain: 0.25 * level * (0.5 + T.body), delay: at }));
    layers.push(panned(r, `${noise(0)}*${attack(0.001)}*${decay(0.02)}`, `${noise(1)}*${attack(0.001)}*${decay(0.02)}`, pan, { filter: `${band(r.range(300, 500), 0.8)}`, gain: 0.6 * level, delay: at }));
    layers.push(panned(r, `${noise(2)}*${attack(s.swish ? 0.012 : 0.001)}*${decay(s.swish ? 0.05 : 0.015)}`, `${noise(3)}*${attack(s.swish ? 0.012 : 0.001)}*${decay(s.swish ? 0.05 : 0.015)}`, pan, { filter: band(r.range(...s.scuff) * Math.min(1, T.bright), 0.9), gain: 1.6 * s.scuffGain * level, delay: toe }));
    if (s.ring) layers.push(body(wood, r, r.range(180, 260), 0.05, { gain: 0.25 * level, delay: at, bend: 0 }));
    for (let g = 0, n = r.int(...s.grains); g < n; g++) {
      const when = at + r.range(0, 0.09);
      layers.push(panned(r, `${noise(4)}*${attack(0.0003)}*${decay(r.range(0.002, 0.005))}`, `${noise(5)}*${attack(0.0003)}*${decay(r.range(0.002, 0.005))}`, pan + r.range(-0.05, 0.05), { filter: band(r.range(...s.grainBand), 2.5), gain: r.range(0.4, 0.8) * level, delay: when }));
    }
    at += pace * r.range(0.94, 1.06);
  }
  return { duration: at + 0.15, master: 'highpass=f=45,lowpass=f=6000', fade: 0.06, layers };
}

function hover(T, r) {
  const character = r.pick(['blip', 'lift', 'glass']);
  const f = fold(scaleNote(T, r.int(2, 5), 1), 2200);
  const at = 0.006 * Math.max(0.8, T.attack);
  const ring = r.range(0.03, 0.05) * Math.sqrt(T.decay);
  const layers = character === 'glass'
    ? [body({ ...T, material: T.material === 'chip' ? 'chip' : 'glass' }, r, f, ring, { gain: 0.5, at, bend: 0 })]
    : [layer(`${wave(T.material === 'chip' ? 'square' : 'sine', character === 'lift' ? glidePhase(f * 0.85, f, 0.02) : `2*PI*${fmt(f)}*t`)}*${attack(at)}*${decay(ring)}`, { right: `${wave(T.material === 'chip' ? 'square' : 'sine', character === 'lift' ? glidePhase(f * 0.852, f * 1.002, 0.02) : `2*PI*${fmt(f * 1.002)}*t`)}*${attack(at)}*${decay(ring)}`, gain: 0.5, seed: r.seed() })];
  // A blip carries a faint fifth above: a touch of shine without a second hit.
  if (character === 'blip') layers.push(layer(`sin(2*PI*${fmt(fold(f * 1.5, 3000))}*t)*${attack(at)}*${decay(ring * 0.6)}`, { gain: 0.12, seed: r.seed() }));
  return { duration: 0.16, master: `highpass=f=${character === 'glass' ? 400 : 300},lowpass=f=6000`, fade: 0.04, layers, dry: true };
}

function toggle(T, r) {
  const character = r.pick(['on', 'off', 'switch']);
  const gap = r.range(0.04, 0.06);
  const f = Math.min(2800, r.range(1500, 2300) * T.bright);
  const second = character === 'on' ? r.range(1.2, 1.4) : character === 'off' ? r.range(0.7, 0.82) : r.range(0.9, 1.1);
  const tick = (hz, delay, gain) => [
    layer(`${wave(T.material === 'chip' ? 'square' : 'sine', `2*PI*${fmt(hz)}*t`)}*${attack(0.0002)}*${decay(0.006 * T.decay)}`, { gain: 0.55 * gain, delay, seed: r.seed() }),
    hiss(r, `${attack(0.0001)}*${decay(0.0012)}`, band(Math.min(3800, hz * 1.4), 1.2), { gain: 0.6 * gain, delay }),
    layer(`sin(2*PI*${fmt(r.range(350, 600) * T.pitch)}*t)*${attack(0.0005)}*${decay(0.006)}`, { gain: 0.3 * gain, delay: delay + 0.0005, seed: r.seed() })
  ];
  const layers = [...tick(f, 0, 1), ...tick(f * second, gap, character === 'switch' ? 1.1 : 0.85)];
  // A switch throws: a short body thock under the second click.
  if (character === 'switch') layers.push(layer(`${glide(r.range(160, 220), 90, 0.01)}*${attack(0.001)}*${decay(0.02)}`, { gain: 0.4, delay: gap, seed: r.seed() }));
  return { duration: gap + 0.1, master: 'highpass=f=200,lowpass=f=9000', fade: 0.02, layers, dry: true };
}

function knock(T, r) {
  const material = r.pick(['wood', 'metal', 'glass', 'cardboard', 'cloth']);
  const twice = material === 'wood' && r.chance(0.5);
  const hit = (delay, gain) => {
    if (material === 'cloth') return [
      hiss(r, `${attack(0.008)}*${decay(0.05)}`, `lowpass=f=${fmt(r.range(500, 800))}`, { gain: 1.2 * gain, delay }),
      layer(`${glide(r.range(80, 110), 55, 0.03)}*${attack(0.006)}*${decay(0.05)}`, { gain: 0.4 * gain, delay, seed: r.seed() })
    ];
    if (material === 'cardboard') return [
      layer(`${glide(r.range(150, 210) * T.pitch, r.range(85, 110), 0.015)}*${attack(0.001)}*${decay(0.04)}`, { gain: 0.8 * gain, delay, seed: r.seed() }),
      hiss(r, `${attack(0.0008)}*${decay(0.03)}`, band(r.range(350, 650), 1.4), { gain: 0.9 * gain, delay, k: 2 }),
      layer(`sin(2*PI*${fmt(r.range(220, 320))}*t)*${attack(0.001)}*${decay(0.06)}`, { gain: 0.25 * gain, delay, seed: r.seed() })
    ];
    const f = { wood: r.range(220, 380), metal: r.range(320, 620), glass: r.range(1200, 1900) }[material] * T.pitch;
    const ring = { wood: r.range(0.04, 0.07), metal: r.range(0.3, 0.55), glass: r.range(0.12, 0.22) }[material] * Math.min(1.1, T.decay);
    return [
      body({ ...T, material }, r, fold(f, 2400), ring, { gain: 0.65 * gain, delay, bend: 0 }),
      hiss(r, `${attack(0.0002)}*${decay(0.003)}`, band(material === 'wood' ? r.range(900, 1500) : r.range(1800, 2800), 1), { gain: 0.45 * gain, delay, k: 2 })
    ];
  };
  const layers = [...hit(0, 1), ...(twice ? hit(r.range(0.16, 0.22), r.range(0.6, 0.75)) : [])];
  const tail = { wood: 0.3, metal: 1, glass: 0.6, cardboard: 0.25, cloth: 0.25 }[material] * Math.min(1.1, Math.max(1, T.decay));
  return { duration: (twice ? 0.22 : 0) + tail, master: 'highpass=f=50,lowpass=f=8000', fade: Math.min(0.2, tail * 0.4), layers };
}

function slideWhistle(T, r) {
  const character = r.pick(['up', 'down', 'up-down']);
  const duration = r.range(0.45, 0.8) * Math.sqrt(T.decay);
  const lo = r.range(420, 600) * Math.sqrt(T.pitch);
  const hi = Math.min(2000, lo * r.range(2.2, 2.8));
  const d = fmt(duration);
  const vibrato = `+${fmt(r.range(0.25, 0.5))}*sin(2*PI*${fmt(r.range(5, 7))}*t)`;
  // Phase of the slide: linear up or down, or a rise from the middle and a fall to well below it
  // (f = mid + A sin(pi t/d) - B t/d, integrated).
  const mid = lo * 1.3, fall = lo * 0.75, arc = hi - mid + fall / 2;
  const phase = character === 'up-down'
    ? `2*PI*(${fmt(mid)}*t+${fmt((arc * duration) / Math.PI)}*(1-cos(PI*min(t,${d})/${d}))-${fmt(fall / (2 * duration))}*pow(min(t,${d}),2))`
    : character === 'up' ? linearPhase(lo, hi, duration) : linearPhase(hi, lo, duration);
  const env = `${attack(0.02 * T.attack)}*clip((${d}-t)/0.06,0,1)`;
  const tone = `(${wave(T.material === 'chip' ? 'square' : 'sine', `${phase}${vibrato}`)}+0.12*sin(2*(${phase})))*${env}`;
  return {
    duration: duration + 0.05,
    master: 'highpass=f=200,lowpass=f=5000',
    fade: 0.03,
    // Some whistles are blown with breath you can hear, some are clean.
    layers: [layer(tone, { gain: 0.6, seed: r.seed() }), ...(r.chance(0.6) ? [hiss(r, env, band(lo * 2, 1.5), { gain: 0.05 + 0.08 * T.air })] : [])]
  };
}

function zip(T, r) {
  const character = r.pick(['zip', 'dash', 'zing']);
  const duration = r.range(0.14, 0.24) * Math.sqrt(T.decay);
  const f0 = r.range(220, 380) * Math.sqrt(T.pitch);
  const f1 = Math.min(2600, f0 * r.range(5, 7));
  const env = `${attack(0.004)}*clip((${fmt(duration)}-t)/0.03,0,1)`;
  const vib = character === 'zing' ? `+${fmt(r.range(0.6, 1))}*sin(2*PI*${fmt(r.range(28, 40))}*t)` : '';
  const shape = T.material === 'chip' ? 'square' : character === 'dash' ? 'triangle' : T.wave === 'saw' ? 'soft-saw' : 'triangle';
  const layers = [layer(`${wave(shape, `${linearPhase(f0, f1, duration)}${vib}`)}*${env}`, { gain: 0.55, seed: r.seed() })];
  if (character === 'dash') layers.push(hiss(r, `${env}*(t/${fmt(duration)})`, band(r.range(1200, 1800), 1.2), { gain: 0.5 }));
  return { duration: duration + 0.04, master: 'highpass=f=150,lowpass=f=6000', fade: 0.02, layers };
}

/** family → {intent, variants (count with a palette), build(T, r)}. */
export const FAMILY_BUILDERS = Object.freeze({
  whoosh: { intent: 'spatial travel, push, whip pan', variants: 4, build: (T, r) => whoosh(T, r) },
  impact: { intent: 'big reveal, law/headline lock, scene slam', variants: 4, build: impact },
  riser: { intent: 'tension into a payoff or rehook (ends on the hit)', variants: 3, build: riser },
  tally: { intent: 'a number counts up or a chart builds (tonal blips that land on the moment)', variants: 5, build: tally },
  tick: { intent: 'counter step, data point lands, small UI state change', variants: 4, build: tick },
  pop: { intent: 'object or label appears', variants: 4, build: pop },
  shimmer: { intent: 'insight, equilibrium, satisfying resolve', variants: 3, build: shimmer },
  subdrop: { intent: 'final payoff weight under the last line', variants: 3, build: subdrop },
  click: { intent: 'UI click, toggle, button press', variants: 4, build: click },
  keystroke: { intent: 'one mechanical key press (typing track)', variants: 6, build: (T, r, kitR) => keystroke(T, r, 'key', keyboard(kitR)) },
  'keystroke-space': { intent: 'space bar: heavier, longer key with stabiliser rattle', variants: 2, build: (T, r, kitR) => keystroke(T, r, 'space', keyboard(kitR)) },
  'keystroke-enter': { intent: 'enter/return: a firmer, heavier key', variants: 2, build: (T, r, kitR) => keystroke(T, r, 'enter', keyboard(kitR)) },
  swipe: { intent: 'a quick card or screen swipe', variants: 3, build: (T, r) => whoosh(T, r, { short: true }) },
  slide: { intent: 'an object slides into place', variants: 3, build: slide },
  snap: { intent: 'a snap into place, finger snap, quick lock', variants: 3, build: snap },
  thud: { intent: 'something heavy lands softly', variants: 3, build: thud },
  chime: { intent: 'a pleasant little arpeggio: idea, unlock, welcome', variants: 3, build: chime },
  ding: { intent: 'one bell note: done, correct, attention', variants: 3, build: ding },
  ping: { intent: 'a short bright ping: highlight, location, sonar', variants: 3, build: ping },
  glitch: { intent: 'a digital stutter: error, hack, data corruption', variants: 3, build: glitch },
  'tape-stop': { intent: 'everything grinds to a halt: a twist, a stop', variants: 2, build: tapeStop },
  'page-turn': { intent: 'paper turns: a new chapter, a document', variants: 3, build: pageTurn },
  'pen-scribble': { intent: 'writing or signing', variants: 3, build: penScribble },
  'camera-shutter': { intent: 'a photo is taken, a screenshot', variants: 3, build: cameraShutter },
  cash: { intent: 'money in: a sale, revenue, a price', variants: 3, build: cash },
  notification: { intent: 'a message arrives', variants: 3, build: notification },
  'error-buzz': { intent: 'wrong, denied, failed', variants: 3, build: errorBuzz },
  success: { intent: 'it worked: a win, a check mark', variants: 3, build: success },
  boing: { intent: 'a springy bounce, a playful pop-up', variants: 3, build: boing },
  sparkle: { intent: 'magic, polish, something new and shiny', variants: 3, build: sparkle },
  footstep: { intent: 'a step: someone walks in', variants: 3, build: footstep },
  door: { intent: 'a door closes: an exit, an entrance, an ending', variants: 2, build: door },
  creak: { intent: 'friction: a door or floorboard creaks, a hull groans, a rubber squeak', variants: 3, build: creak },
  water: { intent: 'water: bubbles rise, a drop falls, a pipe gurgles', variants: 3, build: water },
  break: { intent: 'something breaks: a crack, the break, then the debris settling', variants: 3, build: breaking },
  crowd: { intent: 'people: a room murmurs, a crowd cheers, a group laughs', variants: 3, build: crowd },
  reaction: { intent: 'a voice reacts: ooh, aah, huh?, wow, uh-oh', variants: 3, build: reaction },
  whip: { intent: 'a fast whip pan: quicker than a swipe, a crack or a zing at the end', variants: 3, build: whip },
  footsteps: { intent: 'a few steps on wood, concrete, grass or gravel, left and right feet', variants: 4, build: footsteps },
  hover: { intent: 'UI hover: a soft, tiny blip', variants: 3, build: hover },
  toggle: { intent: 'UI toggle: a switch flips on (rising) or off (falling)', variants: 3, build: toggle },
  knock: { intent: 'a knock by material: wood knock, metal clang, glass tink, cardboard thump, soft cloth', variants: 5, build: knock },
  'slide-whistle': { intent: 'a cartoon slide whistle: up, down, or up and back down', variants: 3, build: slideWhistle },
  zip: { intent: 'a cartoon zip: something dashes off', variants: 3, build: zip }
});

for (const name of SFX_FAMILY_NAMES) if (!FAMILY_BUILDERS[name]) throw new Error(`sfx family ${name} has no builder`);

/**
 * A family's spec in a palette with the palette's chain and room applied.
 * r draws this variant; kitR (a generator keyed by the kit's seed and
 * palette, fresh per call) draws what all variants of a kit share, like the
 * keyboard.
 * A palette room extends the duration so its tail is not cut.
 */
export function familySpec(family, T, r, kitR = r) {
  const entry = FAMILY_BUILDERS[family];
  if (!entry) throw new Error(`Unknown SFX family "${family}"`);
  const spec = entry.build(T, r, kitR);
  const space = spec.dry ? null : T.space;
  const tail = space ? Math.min(space.seconds * 0.6, 1.4) : 0;
  const { dry, ...rest } = spec;
  return { ...rest, duration: Number((spec.duration + tail).toFixed(3)), master: `${spec.master},${paletteChain(T)}`, fade: spec.fade + tail * 0.5, ...(space ? { space } : {}) };
}
