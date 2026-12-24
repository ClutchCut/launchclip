// What a listener hears over the whole video, as a finish gate: a voice that
// keeps stopping or crawls, a stand-in voice, and a short with no music or
// long stretches without one sound effect. The audio gate reads levels in the
// rendered file; this one reads the take's own word times and the sound plan,
// so it answers before a render too.
//
//   soundPauses(words, {narration, story}) → [{at, seconds, planned, after}]
//   soundGate({story, words, narration, sound, cues, voiceWanted}) → a gate result
//
// A pause is planned when the script wrote it: a gap on a narration line
// (audio.narration.lines[].gap, carried in NARRATION.json as lines + gaps) or
// a scene's sound.hush. Planned pauses may be long, for a beat with no words;
// together they may not take over the video.
//
// A person's own recording (footage, or a supplied voiceover) breathes as
// people do, so it is held only for a real hole; the rest is advice there.
import { SHORT_SECONDS } from "./short_form_checks.js";
import { CHARACTER_SCENE_MODULES } from "@launchclip/core/explainer.mjs";
import { SOUND_HUSH_FOR, storyBase } from "@launchclip/core/story.mjs";

export const SOUND_RULES = Object.freeze({
  // A gap between words is heard as a pause from here (src/voice/narration_check.js).
  pause: 0.35,
  // An unplanned pause: worth a look, and holding the video.
  pauseWarn: 0.6, pauseMax: 0.8,
  // The same for a person's own recording, and for a long video, which rests between its parts.
  recordedMax: 1.5, longMax: 1.5, longRecordedMax: 2.5,
  // The share of the talking spent in unplanned pauses.
  shareWarn: 0.15, shareMax: 0.25,
  // Planned pauses: one at most this long, and all of them at most this share of the video.
  // Characters who act carry more of a story without words.
  plannedMax: 4, plannedShare: 0.2, actedShare: 0.45,
  // Words a minute, planned pauses left out: a calm story reads at about 135, an explainer at 150 and up.
  // A story that asks to be calm (energy: "calm") may read slower.
  wpmWarn: 135, wpmMin: 125, calmWarn: 115, calmMin: 100, wpmWords: 20,
  // Seconds without one sound effect, once a short is long enough to need them.
  effectsWarn: 8, effectsMax: 12, effectsFrom: 15
});
// What LaunchClip can voice a finished video with. A computer's own system voice is a stand-in.
const VOICES = new Set(["kokoro", "elevenlabs", "fal", "supplied"]);
const SYSTEM_VOICE = /\b(?:macos|say|espeak|pico|festival|sapi|system)\b/i;

const round = (value) => Math.round(value * 100) / 100;
const quote = (text) => (text ? ` after "${text.length > 60 ? `…${text.slice(-57)}` : text}"` : "");
const finding = (rule, severity, detail, at) => ({ rule, severity, ...(Number.isFinite(at) ? { at: round(at) } : {}), ids: [], detail });

/** Every pause between words: where it is, how long, what was just said, and whether the script wrote it. */
export function soundPauses(words = [], { narration = null, story = null } = {}) {
  const lines = Array.isArray(narration?.lines) ? narration.lines : [];
  const gaps = Array.isArray(narration?.gaps) ? narration.gaps : [];
  const hushes = (story?.scenes ?? []).map((scene) => scene?.sound?.hush).filter((hush) => Number.isFinite(Number(hush?.at)) && Number(hush?.for) > 0).map((hush) => ({ start: Number(hush.at) - Math.min(Number(hush.for), SOUND_HUSH_FOR[1]), end: Number(hush.at) }));
  const pauses = [];
  for (let index = 1; index < words.length; index += 1) {
    const start = Number(words[index - 1].end), end = Number(words[index].start), seconds = end - start;
    if (!(seconds > SOUND_RULES.pause)) continue;
    // The written gap between the two lines this pause sits between. A short one is only the breath between lines.
    const line = lines.findIndex((entry, i) => i < lines.length - 1 && Math.abs(Number(entry.end) - start) < 0.4);
    const written = line >= 0 && Number(gaps[line]) > SOUND_RULES.pause && seconds <= Number(gaps[line]) + 0.4;
    // A hush covers the quiet it asks for, and the breath either side of it.
    const hushed = hushes.some((hush) => hush.end > start - 0.1 && hush.start < end + 0.1 && seconds <= hush.end - hush.start + 0.6);
    const said = words.slice(Math.max(0, index - 6), index).map((word) => word.text).join(" ");
    pauses.push({ at: round(start), seconds: round(seconds), planned: (written && seconds > SOUND_RULES.pauseWarn) || hushed, after: said });
  }
  return pauses;
}

function pauseFindings(pauses, { span, duration, recorded, short, acted }) {
  const found = [];
  const k = SOUND_RULES;
  const loose = pauses.filter((pause) => !pause.planned);
  const max = short ? (recorded ? k.recordedMax : k.pauseMax) : recorded ? k.longRecordedMax : k.longMax;
  for (const pause of loose) {
    if (pause.seconds > max) found.push(finding("long-pause", "error", `the voice stops for ${pause.seconds.toFixed(2)} s${quote(pause.after)}; cut the gap, or write it as a planned pause (a gap on that narration line) with something happening on screen`, pause.at));
    else if (!recorded && short && pause.seconds > k.pauseWarn) found.push(finding("long-pause", "warning", `the voice stops for ${pause.seconds.toFixed(2)} s${quote(pause.after)}`, pause.at));
  }
  const share = span > 0 ? loose.reduce((sum, pause) => sum + pause.seconds, 0) / span : 0;
  if (share > k.shareWarn) found.push(finding("halting-voice", !recorded && share > k.shareMax ? "error" : "warning", `${Math.round(share * 100)}% of the talking is pauses (${loose.length}); ${Math.round(k.shareWarn * 100)}% or less sounds natural. Join short sentences, or cut the gaps`, loose[0]?.at));
  const planned = pauses.filter((pause) => pause.planned);
  for (const pause of planned) if (pause.seconds > k.plannedMax) found.push(finding("long-pause", "error", `a planned pause runs ${pause.seconds.toFixed(2)} s${quote(pause.after)}; ${k.plannedMax} s is the longest one picture can carry`, pause.at));
  const held = planned.reduce((sum, pause) => sum + pause.seconds, 0);
  const most = acted ? k.actedShare : k.plannedShare;
  if (duration > 0 && held > duration * most) found.push(finding("halting-voice", "error", `planned pauses add up to ${held.toFixed(1)} s of ${Math.round(duration)} s; keep them under ${Math.round(most * 100)}%`, planned[0]?.at));
  return { found, share: round(share), planned: round(held), longest: Math.max(0, ...loose.map((pause) => pause.seconds)) };
}

/** Longest stretch without an effect: {from, seconds}. */
export function effectsGap(times, duration) {
  const at = [0, ...times.map(Number).filter((time) => time >= 0 && time <= duration).sort((a, b) => a - b), duration];
  return at.slice(1).reduce((best, time, index) => (time - at[index] > best.seconds ? { from: at[index], seconds: time - at[index] } : best), { from: 0, seconds: 0 });
}

/**
 * story: the resolved story; words: the take's words; narration: the
 * NARRATION.json document; sound: what the sound stage did ({music, asked,
 * effects: "off"|mode, score}) or null when it did not run; cues: seconds of
 * every effect in the mix; voiceWanted: the provider asked for when another one spoke.
 */
export function soundGate({ story, words = [], narration = null, sound = null, cues = null, voiceWanted = null } = {}) {
  const duration = Number(story?.resolved?.duration ?? story?.format?.duration) || 0;
  const short = duration > 0 && duration <= SHORT_SECONDS;
  const base = Boolean(storyBase(story));
  const provider = String(narration?.provider ?? "").toLowerCase() || null;
  const voiceName = typeof narration?.voice === "string" ? narration.voice : "";
  const system = SYSTEM_VOICE.test(voiceName) || (provider && SYSTEM_VOICE.test(provider));
  const recorded = base || (provider === "supplied" && !system) || (!provider && !system);
  const acted = (story?.scenes ?? []).some((scene) => scene?.module !== "character-cameo" && CHARACTER_SCENE_MODULES.includes(scene?.module));
  const findings = [];
  const measures = { duration: round(duration) };
  // Asked for by name to try a cut offline: a tone has no pace to judge.
  if (provider === "test") return { status: "passed", findings: [finding("stand-in-voice", "warning", "the voice is a test tone; voice it with Kokoro (free) or ElevenLabs before it goes out")], errors: [], measures };

  if (words?.length > 1) {
    const span = Number(words.at(-1).end) - Number(words[0].start);
    const pauses = soundPauses(words, { narration, story });
    const { found, share, planned, longest } = pauseFindings(pauses, { span, duration, recorded, short, acted });
    findings.push(...found);
    const wpm = span - planned > 0 ? Math.round(words.length / (span - planned) * 60) : null;
    Object.assign(measures, { words: words.length, words_per_minute: wpm, pause_share: share, longest_pause: longest, planned_pauses: planned });
    const calm = story?.energy === "calm";
    const [warn, least] = calm ? [SOUND_RULES.calmWarn, SOUND_RULES.calmMin] : [SOUND_RULES.wpmWarn, SOUND_RULES.wpmMin];
    if (short && wpm && words.length >= SOUND_RULES.wpmWords && wpm < warn) findings.push(finding("slow-voice", !recorded && wpm < least ? "error" : "warning", `the voice runs at ${wpm} words a minute; ${calm ? "even a calm short" : "a short"} needs ${least} at least, and about ${calm ? 135 : 150} sounds natural. Use a quicker voice speed or cut the gaps`));
  }
  if (words?.length) {
    if (system) findings.push(finding("stand-in-voice", "error", `the voice is a computer's built-in one (${voiceName || provider}); voice it with Kokoro (free) or ElevenLabs`));
    else if (provider && !VOICES.has(provider)) findings.push(finding("stand-in-voice", "error", `the voice comes from "${provider}", which LaunchClip does not know; voice it with Kokoro (free) or ElevenLabs`));
    if (voiceWanted && provider && voiceWanted !== provider) findings.push(finding("voice-swapped", "error", `${voiceWanted} was asked for, but ${provider} spoke the video. Run it again to get the voice that was chosen, or choose ${provider}`));
  }

  if (short && words?.length > 1 && !base) {
    if (!sound) findings.push(finding("sound-unchecked", "warning", "the sound came ready mixed, so nothing here checked it for music or effects"));
    else {
      // Silence somebody asked for is a choice; silence nobody asked for is a fault.
      measures.music = sound.music ?? null;
      if (!sound.music && !sound.score) findings.push(finding("no-music", sound.asked === "none" ? "warning" : "error", sound.asked === "none" ? "there is no music, as asked" : "there is no music under the voice; give audio.music a bed, or pass --music none to leave it out on purpose"));
      if (duration >= SOUND_RULES.effectsFrom && !sound.score) {
        if (sound.effects === "off") findings.push(finding("no-effects", "warning", "sound effects are off, as asked"));
        else {
          const gap = effectsGap(cues ?? [], duration);
          Object.assign(measures, { effects: cues?.length ?? 0, longest_without_effects: round(gap.seconds) });
          if (!cues?.length) findings.push(finding("no-effects", "error", "the whole video has no sound effects; give the hits, reveals and entrances a sound"));
          else if (gap.seconds > SOUND_RULES.effectsWarn) findings.push(finding("effects-gap", gap.seconds > SOUND_RULES.effectsMax ? "error" : "warning", `no sound effect for ${gap.seconds.toFixed(1)} s; give something that happens there a sound`, gap.from));
        }
      }
    }
  }
  if (!words?.length && !findings.length) return { status: "skipped", reason: "nothing is spoken" };
  const errors = findings.filter((entry) => entry.severity === "error");
  return { status: errors.length ? "failed" : "passed", findings, errors: errors.map((entry) => entry.detail), measures };
}
