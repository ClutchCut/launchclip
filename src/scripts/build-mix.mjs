#!/usr/bin/env node
// Deterministic offline mix: narration + music bed ducked under the voice +
// an optional ambience loop (looped to length, ducked too) + SFX cues placed
// on their visible events. Mount the result as the single root <audio>
// track, then master the render with master-loudness.mjs.
// Usage:
//   node build-mix.mjs --cues <cues.json> --out <mix.wav> --duration <s>
//     [--voice narration.wav] [--music bed.wav] [--sfx-dir assets/audio/sfx]
//     [--music-volume 0.42] [--ambience loop.wav] [--ambience-volume 0.5]
//     [--sfx-manifest qa/sfx.json] [--key footage.mp4] [--music-duck 0.42]
// --music-duck: the bed's level under speech as a share of its level in the
// pauses (0–1; 1 = no ducking). Unset: MUSIC_DUCK.
// --key: speech that plays outside this mix (a talking-head recording's own
// audio): it ducks the bed and ambience like --voice but is not mixed in.
// --stems <dir>: also write the stems at mix gain (voice.wav, music.wav with
// the ambience, effects.wav), each after its level, duck and reverb, before
// the master limiter. --words NARRATION.json --story story.resolved.json:
// duck the bed from the word times (a level curve) instead of the sidechain,
// at a level per section solved against the voice (or --music-duck's share),
// with sound.music "out" sections silent; with --stems, measure the
// voice-over-bed margin per section and exit 1 on a buried line. --story with
// --sfx-manifest records the story's picture lock; --verify-lock checks a
// manifest's lock against --story and exits 1 when the sound plan is stale.
// cues.json: [{ "cue": "whoosh", "at": 5.72, "volume": 0.5, "shot": "B1", "intent": "pan" }]
// A cue may name a file instead: { "file": "assets/audio/hit.wav", "at": 1.2 }.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { directSound } from '@launchclip/core/sound/directing.mjs';
import { checkPictureLock, pictureLock, solveSectionLevels, soundSections, voiceMargins, wordDuck } from '@launchclip/core/sound/levels.mjs';

export function normalizeCues(cues, sfxDir) {
  if (!Array.isArray(cues)) throw new Error('cues must be an array');
  return cues.map((cue, index) => {
    const at = Number(cue.at ?? cue.at_seconds);
    if (!Number.isFinite(at) || at < 0) throw new Error(`cue ${index + 1} needs a non-negative "at"`);
    const file = cue.file ?? (cue.cue ? path.join(sfxDir, `${cue.cue}.wav`) : null);
    if (!file) throw new Error(`cue ${index + 1} needs "cue" or "file"`);
    // offset: seconds into the file to start from (a tally fitted to a short count skips its first blips).
    const offset = Number(cue.offset ?? 0);
    return { cue: cue.cue ?? path.basename(file, path.extname(file)), at, volume: Number(cue.volume ?? 0.35), shot: cue.shot ?? null, intent: cue.intent ?? '', file: path.resolve(file), ...(offset > 0 ? { offset } : {}) };
  });
}

// Key segments: [{ sourceStart, duration }] — the stretches of the key file
// the video plays, in order (a trimmed footage base); none plays it from 0.
function keySource(index, segments) {
  if (!segments?.length) return `[${index}]anull`;
  const cuts = segments.map((segment, i) => `[${index}]atrim=start=${segment.sourceStart}:duration=${segment.duration},asetpts=PTS-STARTPTS[kc${i}]`);
  return segments.length === 1 ? cuts[0].replace(/\[kc0\]$/, '') : `${cuts.join(';')};${segments.map((_, i) => `[kc${i}]`).join('')}concat=n=${segments.length}:v=0:a=1`;
}

// How far speech pushes the beds down. The music sits about 12 dB under a
// voice and comes back up in the pauses; a harder duck (threshold 0.03,
// ratio 6) left it about 22 dB down, which is silent on a phone speaker.
// Ambience ducks a little less: it is a room tone, not a tune.
export const MUSIC_DUCK = Object.freeze({ threshold: 0.1, ratio: 3, attack: 30, release: 400 });
export const AMBIENCE_DUCK = Object.freeze({ threshold: 0.1, ratio: 2.5, attack: 40, release: 600 });

function sidechain({ threshold, ratio, attack, release }) {
  return `sidechaincompress=threshold=${threshold}:ratio=${ratio}:attack=${attack}:release=${release}:makeup=1`;
}

// --music-duck as compressor settings. The duck's depth depends on how far
// the voice sits over the threshold: the threshold is set that far under a
// typical narration (its detector level, about DUCK_VOICE_DB) that the ratio
// takes the asked-for dB off the bed. Checked against a real narration and
// bed, it lands within about 1 dB (0.42 → -8.5 dB for -7.5 asked).
const DUCK_VOICE_DB = -13;
const DUCK_RATIO = 4;
export function duckSettings(depth) {
  if (depth === null || depth === undefined) return MUSIC_DUCK;
  const share = Math.min(1, Math.max(0.03, Number(depth)));
  if (share >= 1) return null;
  const cut = -20 * Math.log10(share);
  const thresholdDb = DUCK_VOICE_DB - cut / (1 - 1 / DUCK_RATIO);
  const threshold = Math.min(0.5, Math.max(0.0005, Math.round(10 ** (thresholdDb / 20) * 100000) / 100000));
  return Object.freeze({ threshold, ratio: DUCK_RATIO, attack: MUSIC_DUCK.attack, release: MUSIC_DUCK.release });
}

export function mixGraph({ cues, duration, hasVoice, hasMusic, musicVolume = 0.42, musicDuck = null, hasAmbience = false, ambienceVolume = 0.5, hasKey = false, keySegments = null, mono = [], direct = null, duck = null, stems = false }) {
  const parts = [];
  const { beds, gate, wet, music } = directFilters(direct);
  // A word-keyed duck (a level curve from the word times) replaces the bed's sidechain.
  const curve = duck?.length ? directFilters({ levels: duck }).beds : '';
  const mixInputs = [];
  let index = 0;
  const keys = (hasMusic ? 1 : 0) + (hasAmbience ? 1 : 0);
  if (hasVoice) {
    parts.push(keys === 2 ? `[${index}]asplit=3[vo][key][akey]` : keys === 1 ? `[${index}]asplit=2[vo][${hasMusic ? 'key' : 'akey'}]` : `[${index}]anull[vo]`);
    mixInputs.push({ label: '[vo]', input: index, role: 'voice' });
    index += 1;
  }
  // A key without a voice: the speech is heard elsewhere, so it only feeds
  // the sidechains. With a voice the voice keys, and the key is ignored.
  const keyed = hasVoice || (hasKey && keys > 0);
  if (keyed && !hasVoice) {
    parts.push(`${keySource(index, keySegments)},aformat=channel_layouts=stereo${keys === 2 ? ',asplit=2[key][akey]' : `[${hasMusic ? 'key' : 'akey'}]`}`);
    index += 1;
  } else if (hasKey && !hasVoice) {
    index += 1;
  }
  if (hasMusic) {
    parts.push(`[${index}]volume=${musicVolume}${beds}${music}${curve}[bedraw]`);
    // Duck the bed under speech; with no voice the bed plays as is. The key is
    // padded to the full duration because sidechaincompress stops when its
    // sidechain ends, which would cut the bed off after the last word.
    const settings = duckSettings(musicDuck);
    // --music-duck 1: the key still has to be read, so it feeds a null sink.
    parts.push(!keyed ? '[bedraw]anull[bed]' : settings && !curve ? `[key]apad=whole_dur=${duration}[keypad];[bedraw][keypad]${sidechain(settings)}[bed]` : '[key]anullsink;[bedraw]anull[bed]');
    mixInputs.push({ label: '[bed]', input: index, role: 'music' });
    index += 1;
  }
  if (hasAmbience) {
    // The loop arrives endless (-stream_loop -1): cut it to length first.
    parts.push(`[${index}]atrim=0:${duration},asetpts=PTS-STARTPTS,afade=t=in:d=1,volume=${ambienceVolume}${beds}[ambraw]`);
    parts.push(keyed ? `[akey]apad=whole_dur=${duration}[akeypad];[ambraw][akeypad]${sidechain(AMBIENCE_DUCK)}[amb]` : '[ambraw]anull[amb]');
    mixInputs.push({ label: '[amb]', input: index, role: 'music' });
    index += 1;
  }
  cues.forEach((cue, i) => {
    const trim = cue.offset > 0 ? `atrim=start=${cue.offset},asetpts=PTS-STARTPTS,afade=t=in:d=0.004,` : '';
    parts.push(`[${index + i}]${trim}adelay=${Math.round(cue.at * 1000)}:all=1,volume=${cue.volume}${gate}[s${i}]`);
    if (!wet) mixInputs.push({ label: `[s${i}]`, input: index + i, role: 'effects' });
  });
  // A hall (sound.space) adds the room the kit's cues lack: the cues share one reverb send.
  // shortcut: "dry" can't strip the room a palette bakes into its files; it only adds none.
  if (wet && cues.length) {
    cues.forEach((_, i) => parts.push(`[s${i}]${mono.includes(index + i) ? 'pan=stereo|c0=c0|c1=c0' : 'aformat=channel_layouts=stereo'}[st${i}]`));
    parts.push(`${cues.map((_, i) => `[st${i}]`).join('')}amix=inputs=${cues.length}:normalize=0,asplit=2[cuedry][cuewetin]`, ...roomIr('cue'), `[cuewetin][cueir]afir=dry=0:wet=1:gtype=none,volume='0.07*max(0,${wet}-1)':eval=frame[cuewet]`);
    mixInputs.push({ label: '[cuedry]', input: -1, role: 'effects' }, { label: '[cuewet]', input: -1, role: 'effects' });
  }
  if (!mixInputs.length) throw new Error('nothing to mix: pass --voice, --music or cues');
  const fadeStart = Math.max(0, duration - 0.25);
  // amix settles on one channel layout, and a mono input (a narration, usually)
  // makes that layout mono: every stereo cue would fold to the centre. So each
  // input goes in as stereo. A mono one is copied to both sides at full level,
  // because aformat's upmix would drop it 3 dB against the stereo inputs.
  mixInputs.forEach(({ label, input }, i) => parts.push(`${label}${mono.includes(input) ? 'pan=stereo|c0=c0|c1=c0' : 'aformat=channel_layouts=stereo'}[mix${i}]`));
  const labels = stems ? stemTaps(parts, mixInputs.map(({ role }, i) => ({ label: `[mix${i}]`, role })), duration) : mixInputs.map((_, i) => `[mix${i}]`);
  parts.push(`${labels.join('')}amix=inputs=${mixInputs.length}:normalize=0,apad=whole_dur=${duration},atrim=0:${duration},afade=t=out:st=${fadeStart}:d=0.25,alimiter=limit=0.89:level=0[out]`);
  return parts.join(';');
}

export const STEM_ROLES = Object.freeze(['voice', 'music', 'effects']);

/**
 * Stems at mix gain: each input is split before the final sum, and each
 * role's share is summed to [stem_<role>] (padded to the video's length).
 * Pushes the filters to parts and returns the labels the final mix takes.
 */
function stemTaps(parts, inputs, duration) {
  const labels = inputs.map(({ label }, i) => {
    parts.push(`${label}asplit=2[mt${i}][tap${i}]`);
    return `[mt${i}]`;
  });
  for (const role of STEM_ROLES) {
    const taps = inputs.flatMap((input, i) => (input.role === role ? [`[tap${i}]`] : []));
    if (!taps.length) continue;
    parts.push(`${taps.join('')}${taps.length > 1 ? `amix=inputs=${taps.length}:normalize=0,` : ''}apad=whole_dur=${duration},atrim=0:${duration}[stem_${role}]`);
  }
  return labels;
}

/** The roles a graph writes stems for. */
export const stemRoles = (graph) => STEM_ROLES.filter((role) => graph.includes(`[stem_${role}]`));

/** A short decaying stereo room (two noise tails), labelled [<tag>ir]. */
function roomIr(tag) {
  return [...[[3, 'l'], [5, 'r']].map(([seed, side]) => `anoisesrc=d=1.4:c=pink:r=48000:s=${seed},afade=t=out:st=0:d=1.4:curve=exp,highpass=f=200,lowpass=f=9000[${tag}ir${side}]`), `[${tag}irl][${tag}irr]join=inputs=2:channel_layout=stereo[${tag}ir]`];
}

/**
 * Sound directing (kit/core/sound/directing.mjs) as filter pieces: beds, a
 * volume to append to the bed, ambience and room; gate, one to append to each
 * cue (an into: silence); wet, the reverb send's multiplier expression (null: unchanged).
 */
export function directFilters(direct) {
  const level = (points) => (points?.length ? `,asetnsamples=n=480:p=0,volume='${levelExpression(points)}':eval=frame` : '');
  return { beds: level(direct?.levels), gate: level(direct?.gate), music: level(direct?.music), wet: direct?.wet?.length ? `(${levelExpression(direct.wet)})` : null };
}

/** A level over time as an ffmpeg expression: straight lines between [seconds, level] points. */
export function levelExpression(points) {
  if (!points.length) return '1';
  // Leaves in time order, each [start, expression]; a balanced if() tree over them keeps the nesting at log2(n),
  // since ffmpeg refuses an expression nested one if() per point once a video has about 25 scenes.
  const leaves = points[0][0] > 0 ? [[-Infinity, String(points[0][1])]] : [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const [a, levelA] = points[i];
    const [b, levelB] = points[i + 1];
    leaves.push([a, `${levelA}+(${levelB}-(${levelA}))*(t-${a})/(${b}-${a})`]);
  }
  leaves.push([points[points.length - 1][0], String(points[points.length - 1][1])]);
  const node = (lo, hi) => {
    if (lo === hi) return leaves[lo][1];
    const mid = (lo + hi) >> 1;
    return `if(lt(t,${leaves[mid + 1][0]}),${node(lo, mid)},${node(mid + 1, hi)})`;
  };
  return node(0, leaves.length - 1);
}

/**
 * The sound score's mix (src/sfx/score.js). Each cue has a place in the stereo
 * field: a pan with a few milliseconds between the sides (the way a room tells
 * the ears where a sound is), or a sweep across it. The cues share a decaying
 * stereo room, so they sit in one space. Under them, a low room tone with a
 * different noise in each ear follows the score's levels. The voice stays
 * centred and on top: it ducks everything but never moves.
 */
export function scoreGraph({ cues, duration, hasVoice, hasMusic = false, musicVolume = 0.42, room = [], mono = [], direct = null, duck = null, stems = false }) {
  const parts = [];
  const { beds, gate, wet, music } = directFilters(direct);
  const curve = duck?.length ? directFilters({ levels: duck }).beds : '';
  let index = 0;
  const voiceInput = hasVoice ? index++ : null;
  const musicInput = hasMusic ? index++ : null;
  const labels = [];
  cues.forEach((cue, i) => {
    const input = index + i;
    const trim = cue.offset > 0 ? `atrim=start=${cue.offset},asetpts=PTS-STARTPTS,` : '';
    const stereo = mono.includes(input) ? 'pan=stereo|c0=c0|c1=c0' : 'aformat=channel_layouts=stereo';
    let place;
    let delay;
    const ms = cue.at * 1000;
    if (Array.isArray(cue.sweep)) {
      const [from, to] = cue.sweep;
      const span = cue.sweep_seconds ?? 1.4;
      const position = `(${from}+(${to}-(${from}))*min(t/${span},1))`;
      place = `aeval='val(0)*min(1,1-${position})|val(1)*min(1,1+${position})':c=stereo`;
      delay = `adelay=${ms.toFixed(1)}:all=1`;
    } else {
      const pan = Number(cue.pan) || 0;
      const gap = Math.abs(pan) * 12;
      place = `pan=stereo|c0=${Math.min(1, 1 - pan).toFixed(3)}*c0|c1=${Math.min(1, 1 + pan).toFixed(3)}*c1`;
      delay = `adelay=${(ms + (pan < 0 ? gap : 0)).toFixed(1)}|${(ms + (pan > 0 ? gap : 0)).toFixed(1)}`;
    }
    parts.push(`[${input}]${trim}${stereo},${place},${delay},volume=${cue.volume}[s${i}]`);
    labels.push(`[s${i}]`);
  });
  if (!labels.length) throw new Error('a score needs cues');
  for (const [seed, tag] of [[11, 'ra'], [23, 'rb']]) parts.push(`anoisesrc=d=${duration}:c=brown:r=48000:s=${seed}:a=0.95,lowpass=f=95,highpass=f=26,tremolo=f=0.11:d=0.4,volume=0.3[${tag}]`);
  parts.push('[ra][rb]join=inputs=2:channel_layout=stereo[low]');
  for (const [seed, tag] of [[31, 'aa'], [37, 'ab']]) parts.push(`anoisesrc=d=${duration}:c=pink:r=48000:s=${seed}:a=0.5,highpass=f=7000,lowpass=f=17000,tremolo=f=0.23:d=0.6,volume=0.018[${tag}]`);
  parts.push('[aa][ab]join=inputs=2:channel_layout=stereo[air]');
  parts.push(`[low][air]amix=inputs=2:normalize=0,volume='${levelExpression(room)}':eval=frame${beds}[roomraw]`);
  parts.push(...roomIr(''));
  parts.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0,asplit=2[dry][wetin]`);
  parts.push(`[wetin][ir]afir=dry=0:wet=1:gtype=none,volume=${wet ? `'0.07*${wet}':eval=frame` : '0.07'}[wet]`);
  parts.push(`[dry][wet]amix=inputs=2:normalize=0,alimiter=limit=0.85:level=0${gate}[fxraw]`);
  const mixed = [];
  if (hasVoice) {
    const voice = mono.includes(voiceInput) ? 'pan=stereo|c0=c0|c1=c0' : 'aformat=channel_layouts=stereo';
    const keys = hasMusic ? 3 : 2;
    parts.push(`[${voiceInput}]highpass=f=70,acompressor=threshold=0.12:ratio=2.5:attack=8:release=120:makeup=1.3,${voice},asplit=2[voice][keyraw]`);
    parts.push(`[keyraw]apad=whole_dur=${duration},asplit=${keys}${Array.from({ length: keys }, (_, k) => `[k${k}]`).join('')}`);
    parts.push('[fxraw][k0]sidechaincompress=threshold=0.1:ratio=2:attack=6:release=180:makeup=1[fx]');
    parts.push('[roomraw][k1]sidechaincompress=threshold=0.07:ratio=1.8:attack=30:release=350:makeup=1[room]');
    mixed.push('[voice]', '[fx]', '[room]');
  } else {
    parts.push('[fxraw]anull[fx];[roomraw]anull[room]');
    mixed.push('[fx]', '[room]');
  }
  if (hasMusic) {
    parts.push(`[${musicInput}]aformat=channel_layouts=stereo,volume=${musicVolume}${beds}${music}${curve}[bedraw]`);
    parts.push(!hasVoice ? '[bedraw]anull[bed]' : curve ? '[k2]anullsink;[bedraw]anull[bed]' : `[bedraw][k2]${sidechain(duckSettings(null))}[bed]`);
    mixed.push('[bed]');
  }
  const fadeStart = Math.max(0, duration - 0.25);
  // One gain would keep the dips and the hits apart; the master's loudnorm then
  // only has to level the whole, and the limiter takes the very tops of the kicks.
  const roles = { '[voice]': 'voice', '[fx]': 'effects', '[room]': 'music', '[bed]': 'music' };
  const summed = stems ? stemTaps(parts, mixed.map((label) => ({ label, role: roles[label] })), duration) : mixed;
  parts.push(`${summed.join('')}amix=inputs=${mixed.length}:normalize=0:duration=longest,atrim=0:${duration},afade=t=out:st=${fadeStart}:d=0.25,alimiter=limit=0.89:level=0[out]`);
  return parts.join(';');
}

/**
 * The option that reads a filter graph from a file: ffmpeg 9 dropped -filter_complex_script, and its
 * -/filter_complex replacement needs ffmpeg 7 (Ubuntu 24.04 ships 6). `version` is `ffmpeg -version`'s output.
 */
export function graphFileOption(version = execFileSync('ffmpeg', ['-version'], { encoding: 'utf8', timeout: 10000 })) {
  return Number(/^ffmpeg version \D?(\d+)\./.exec(version)?.[1] ?? 9) < 7 ? '-filter_complex_script' : '-/filter_complex';
}

/** The score's mix: too many inputs for a command line's filter, so the graph goes in a file. */
function buildScoreMix({ voice, music, cues, duration, out, musicVolume, room, direct, duck, stems }) {
  const inputs = [];
  if (voice) inputs.push('-i', voice);
  if (music) inputs.push('-i', music);
  for (const cue of cues) inputs.push('-i', cue.file);
  const files = inputs.flatMap((value, i) => (inputs[i - 1] === '-i' ? [value] : []));
  const filter = scoreGraph({ cues, duration, hasVoice: Boolean(voice), hasMusic: Boolean(music), musicVolume, room, mono: monoInputs(files), direct, duck, stems: Boolean(stems) });
  mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const dir = mkdtempSync(path.join(os.tmpdir(), 'score-mix-'));
  try {
    const script = path.join(dir, 'graph.txt');
    writeFileSync(script, filter);
    const written = stemOutputs(filter, stems);
    runMixFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', ...inputs, graphFileOption(), script, '-map', '[out]', '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', out, ...written.args], mixTimeoutMs(duration));
    return { stems: written.files };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The extra outputs for the stems a graph writes: {args, files: {role: path}} (none without a stems dir). */
function stemOutputs(filter, dir) {
  if (!dir) return { args: [], files: null };
  mkdirSync(dir, { recursive: true });
  const files = Object.fromEntries(stemRoles(filter).map((role) => [role, path.join(dir, `${role}.wav`)]));
  return { args: Object.entries(files).flatMap(([role, file]) => ['-map', `[stem_${role}]`, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', file]), files };
}

/** A file as mono float samples at `rate` (ffmpeg decodes). */
export function decodeMono(file, rate = 24000) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length - (raw.length % 4)));
}

/**
 * The voice-over-bed margin per section, measured from the stems at mix
 * gain (kit/core/sound/levels.mjs voiceMargins): the bed is the music and
 * effects stems summed. Null without a voice stem or words.
 */
export function measureStemMargins({ stems, words, story, duration, rate = 24000 }) {
  if (!stems?.voice || !words?.length) return null;
  const voice = decodeMono(stems.voice, rate);
  const bed = new Float32Array(voice.length);
  for (const role of ['music', 'effects']) {
    if (!stems[role]) continue;
    const part = decodeMono(stems[role], rate);
    for (let i = 0; i < bed.length && i < part.length; i += 1) bed[i] += part[i];
  }
  return voiceMargins({ voice, bed, rate, words, sections: soundSections(story, duration) });
}

/**
 * The bed's word-keyed duck: a level per section solved against the voice
 * (or one fixed share, depth: --music-duck), as a curve for the mix's duck.
 * {points, levels}; points is empty when nothing ducks.
 */
export function solveDuck({ voice, music, musicVolume = 0.42, words, story, duration, depth = null, rate = 24000 }) {
  const sections = soundSections(story, duration);
  if (depth !== null && depth !== undefined) return { points: Number(depth) >= 1 ? [] : wordDuck(words, { sections, depth, duration }), levels: null };
  const raw = decodeMono(music, rate);
  const bed = raw.map((sample) => sample * musicVolume);
  const levels = solveSectionLevels({ voice: decodeMono(voice, rate), music: bed, rate, words, sections });
  return { points: wordDuck(words, { sections, levels, duration }), levels };
}

/** The indexes of the inputs with one channel. An input that can't be read is left for ffmpeg to report. */
function monoInputs(files) {
  const channels = new Map();
  const channelsOf = (file) => {
    if (!channels.has(file)) {
      try {
        channels.set(file, Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim()));
      } catch {
        channels.set(file, null);
      }
    }
    return channels.get(file);
  };
  return files.flatMap((file, index) => (channelsOf(file) === 1 ? [index] : []));
}

export function buildMix({ voice, music, ambience = null, cues = [], duration, out, musicVolume = 0.42, musicDuck = null, ambienceVolume = 0.5, key = null, keySegments = null, score = null, direct = null, duck = null, stems = null }) {
  if (score) return buildScoreMix({ voice, music, cues, duration, out, musicVolume, room: score.room ?? [], direct, duck, stems });
  const inputs = [];
  const useKey = Boolean(key) && !voice && Boolean(music || ambience);
  if (voice) inputs.push('-i', voice);
  else if (useKey) inputs.push('-vn', '-i', key);
  if (music) inputs.push('-i', music);
  if (ambience) inputs.push('-stream_loop', '-1', '-i', ambience);
  for (const cue of cues) inputs.push('-i', cue.file);
  const files = inputs.flatMap((value, i) => (inputs[i - 1] === '-i' ? [value] : []));
  const filter = mixGraph({ mono: monoInputs(files), cues, duration, hasVoice: Boolean(voice), hasMusic: Boolean(music), musicVolume, musicDuck, hasAmbience: Boolean(ambience), ambienceVolume, hasKey: useKey, keySegments, direct, duck, stems: Boolean(stems) });
  mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const written = stemOutputs(filter, stems);
  // A word-keyed duck's expression can outgrow a command line: the graph goes in a file then.
  const dir = mkdtempSync(path.join(os.tmpdir(), 'mix-'));
  try {
    const script = path.join(dir, 'graph.txt');
    writeFileSync(script, filter);
    runMixFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', ...inputs, graphFileOption(), script, '-map', '[out]', '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', out, ...written.args], mixTimeoutMs(duration));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return { stems: written.files };
}

/** Three times the video's length, at least a minute: a mix takes seconds. */
// Whole milliseconds: Node refuses a fractional timeout, and video lengths are rarely whole seconds.
export const mixTimeoutMs = (duration) => Math.ceil(Math.max(60, Number(duration) * 3) * 1000);

/**
 * ffmpeg 7.1 (Debian trixie) can deadlock on a many-input mix: every thread
 * asleep on a lock, no CPU, forever (container smoke, 2026-11-30). A stuck mix
 * is killed and run once more; stuck twice, the sound stage fails with a reason.
 * shortcut: a retry, not the cause; drop it once a pinned ffmpeg no longer stalls.
 */
export function runMixFfmpeg(args, timeoutMs) {
  const run = () => execFileSync('ffmpeg', args, { timeout: timeoutMs, killSignal: 'SIGKILL' });
  try {
    run();
  } catch (error) {
    if (error.code !== 'ETIMEDOUT') throw error;
    process.stderr.write(`sound: the ffmpeg mix stalled for ${Math.round(timeoutMs / 1000)} s; running it once more\n`);
    try {
      run();
    } catch (again) {
      if (again.code === 'ETIMEDOUT') throw new Error(`the ffmpeg mix stalled twice (${Math.round(timeoutMs / 1000)} s each); this ffmpeg build deadlocks on the mix: try another ffmpeg`);
      throw again;
    }
  }
}

async function main(argv) {
  const flag = (name, fallback) => { const index = argv.indexOf(name); return index >= 0 ? argv[index + 1] : fallback; };
  const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const storyFile = flag('--story');
  const story = storyFile ? readJson(storyFile) : null;
  const manifest = flag('--sfx-manifest');
  if (argv.includes('--verify-lock')) {
    if (!story || !manifest) throw new Error('usage: build-mix.mjs --verify-lock --story <story.resolved.json> --sfx-manifest <qa/sfx.json>');
    checkPictureLock(story, readJson(manifest).picture_lock, { what: `the sound plan in ${manifest}` });
    console.log(JSON.stringify({ picture_lock: pictureLock(story), fresh: true }));
    return;
  }
  const out = flag('--out');
  const duration = Number(flag('--duration'));
  if (!out || !Number.isFinite(duration) || duration <= 0) throw new Error('usage: build-mix.mjs --cues <cues.json> --out <mix.wav> --duration <s> [--voice v.wav] [--music bed.wav] [--sfx-dir dir] [--music-volume 0.42] [--ambience loop.wav] [--ambience-volume 0.5] [--sfx-manifest qa/sfx.json] [--key footage.mp4] [--music-duck 0-1] [--stems dir] [--words NARRATION.json --story story.resolved.json]');
  const cuesPath = flag('--cues');
  const cues = cuesPath ? normalizeCues(JSON.parse(readFileSync(cuesPath, 'utf8')), flag('--sfx-dir', 'assets/audio/sfx')) : [];
  const voice = flag('--voice');
  const music = flag('--music');
  const musicVolume = Number(flag('--music-volume', 0.42));
  const musicDuck = flag('--music-duck') == null ? null : Number(flag('--music-duck'));
  const wordsFile = flag('--words');
  const words = wordsFile ? narrationWordList(readJson(wordsFile)) : [];
  const sectioned = story ?? { scenes: [] };
  // Words and a voice: the bed ducks from the word times, at a level per section solved against the voice.
  const solved = voice && music && words.length ? solveDuck({ voice, music, musicVolume, words, story: sectioned, duration, depth: musicDuck }) : null;
  // sound.music "out" sections drop the bed (the story's sound directing).
  const direct = story ? directSound(story, { fps: story.resolved?.fps ?? story.format?.fps ?? 30 }) : null;
  const stems = flag('--stems');
  const mixed = buildMix({ voice, music, ambience: flag('--ambience'), cues, duration, out, musicVolume, musicDuck, ambienceVolume: Number(flag('--ambience-volume', 0.5)), key: flag('--key'), direct, duck: solved?.points ?? null, stems });
  const margins = stems ? measureStemMargins({ stems: mixed.stems, words, story: sectioned, duration }) : null;
  if (manifest) {
    mkdirSync(path.dirname(path.resolve(manifest)), { recursive: true });
    // Same shape cinematic-check reads through AUDIO-MANIFEST.json → sfx_manifest.
    writeFileSync(manifest, `${JSON.stringify({ cues: cues.map((cue, i) => ({ id: `sfx-${String(i + 1).padStart(2, '0')}-${cue.cue}`, cue: cue.cue, shot_id: cue.shot, at_seconds: cue.at, volume: cue.volume, intent: cue.intent, file: cue.file })), ...(story ? { picture_lock: pictureLock(story) } : {}), ...(mixed.stems ? { stems: mixed.stems } : {}), ...(solved?.levels ? { music_levels: solved.levels } : {}), ...(margins ? { voice_margin: margins } : {}) }, null, 2)}\n`);
  }
  console.log(JSON.stringify({ out, cues: cues.length, voice: Boolean(voice), music: Boolean(music), ...(mixed.stems ? { stems: mixed.stems } : {}), ...(solved ? { ducking: 'word-keyed', music_levels: solved.levels } : {}), ...(margins ? { voice_margin: margins } : {}) }));
  if (margins?.errors.length) {
    for (const error of margins.errors) console.error(error);
    process.exitCode = 1;
  }
}

/** NARRATION.json's words: {words: [...]}, {segments: [{words}]} or a bare list. */
function narrationWordList(doc) {
  const list = Array.isArray(doc) ? doc : Array.isArray(doc?.words) ? doc.words : (doc?.segments ?? []).flatMap((segment) => segment.words ?? []);
  return list.map((word) => ({ text: String(word.text ?? word.word ?? ''), start: Number(word.start), end: Number(word.end) }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exit(1); });
