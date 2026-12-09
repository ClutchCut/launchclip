// The sfx layer (src/learn/sfx.js): effects found, typed and aligned on a
// soundtrack with known planted effects (test/fixtures/sfx-planted.mjs), the
// layer's rules and gate ranges, and the build's placement from a kit.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { alignEffects, detectEffects, learnSfx, measureSfxVideo, placeLearnedEffects, sfxLayer, stagingFromShots } from "../src/learn/sfx.js";
import { kitRanges, kitUnreliable } from "../src/style_gap.js";
import { decodeMono } from "../src/scripts/build-mix.mjs";
import { PLANTED, RATE, STAGING, plantedMix } from "./fixtures/sfx-planted.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

/** Each planted effect's nearest detection within 0.15 s, and the detections near none. */
function score(events, within = 0.15) {
  const matched = PLANTED.map((p) => ({ ...p, got: events.find((e) => Math.abs(e.at - p.at) <= within) ?? null }));
  return { matched, extra: events.filter((e) => !PLANTED.some((p) => Math.abs(e.at - p.at) <= within)) };
}

function checkRecovered(samples, words) {
  const { events } = detectEffects(samples, { words });
  const aligned = alignEffects(events, { ...STAGING, word: words.map((w) => w.start) });
  const { matched, extra } = score(aligned);
  const got = (family) => matched.filter((m) => m.family === family && m.got);
  assert.deepEqual(extra.map((e) => `${e.at} ${e.family}`), [], "no detection away from a planted effect");
  // Whooshes lead their cuts, two of them under the voice.
  const whooshes = got("whoosh");
  assert.ok(whooshes.length >= 4, `whooshes found: ${whooshes.length} of 5`);
  for (const m of whooshes) {
    assert.equal(m.got.family, "whoosh", `${m.at}: ${m.got.family}`);
    assert.equal(m.got.on, "cut");
    assert.ok(Math.abs(m.got.lead_frames - m.lead_frames) <= 2, `${m.at}: leads ${m.got.lead_frames} frames, planted ${m.lead_frames}`);
  }
  const impacts = got("impact");
  assert.ok(impacts.length >= 2 && impacts.every((m) => m.got.family === "impact" && m.got.on === "action"), JSON.stringify(impacts.map((m) => m.got)));
  assert.ok(got("ding").some((m) => m.got.family === "ding"), "a ding in a pause");
  assert.equal(got("boing")[0]?.got.family, "boing", "the pitch glide reads as a boing");
  return aligned;
}

test("planted effects: families, anchors and leads recovered, none invented", () => {
  const { samples, words } = plantedMix();
  checkRecovered(samples, words);
});

test("the layer: family rates, a whoosh-on-cuts rule with its lead, gate ranges; trusted with no music under", async () => {
  const { samples, words } = plantedMix();
  const dir = await mkdtemp(path.join(tmpdir(), "launchclip-sfx-layer-"));
  const transcript = path.join(dir, "words.json");
  await writeFile(transcript, JSON.stringify({ words }));
  const record = { duration_seconds: 30, events: { cuts: STAGING.cut, moves: [], bursts: STAGING.action }, shots: { types: ["wide", "close", "wide", "close", "wide", "close"] } };
  const videos = [];
  for (const id of ["a", "b", "c"]) videos.push(await measureSfxVideo({ id, path: `${id}.mp4`, record, transcript }, { decode: () => samples }));
  // The kit contract: records come from the motion layer, the result is {data, notes, unreliable}; a gate drops onsets.
  const learned = await learnSfx({ dir, videos: [{ id: "a", path: "a.mp4", transcript }] }, { records: async () => [record] }, { decode: () => samples, gate: async () => (event) => event.family !== "boing" });
  assert.equal(learned.data.videos, 1);
  assert.deepEqual(learned.unreliable, []);
  assert.equal(learned.data.families.boing, undefined);
  assert.equal(learned.status, undefined);
  await rm(dir, { recursive: true, force: true });
  assert.ok(videos.every((v) => v.audio && v.staging === "motion"));
  const layer = sfxLayer(videos);
  assert.deepEqual(layer.unreliable, []);
  assert.equal(layer.families.whoosh.source, "library");
  assert.ok(layer.families.whoosh.per_minute.p50 >= 8, JSON.stringify(layer.families.whoosh));
  const rule = layer.rules.find((r) => r.family === "whoosh" && r.on === "cut");
  assert.ok(rule && rule.count >= 12 && rule.of === 15, JSON.stringify(rule));
  assert.match(rule.says, /^a whoosh on \d+\/15 cuts, leading [0-3] frames?$/);
  assert.ok(layer.ranges.effects_per_min && layer.ranges.effects_whoosh_per_min);
  assert.ok(layer.ambience.wide && layer.ambience.close, JSON.stringify(layer.ambience));
});

test("a music bed under the set: sfx.effects unreliable, its rules kept aside and not checked by the gap", () => {
  const event = (at, on) => ({ at, family: "whoosh", type: "whoosh", on, lead_frames: 2, in_speech: false, confidence: 0.9, source: "library" });
  const video = (id, music) => ({ id, audio: true, music, duration_seconds: 60, events: [event(1, "cut"), event(5, "cut"), event(9, "cut")], anchors: { cut: 3, move: 0, action: 0, word: 100 }, beats: [{ role: "hook", start: 0 }, { role: "body", start: 20 }], beds: [{ type: "shot", bed: "music", lufs: -24 }] });
  const quiet = sfxLayer([video("a", false), video("b", false)]);
  assert.equal(quiet.rules[0].says, "a whoosh on 6/6 cuts, leading 2 frames");
  assert.deepEqual(Object.keys(quiet.rates.by_beat).sort(), ["body", "hook"]);
  const loud = sfxLayer([video("a", true), video("b", false)]);
  assert.deepEqual(loud.unreliable, ["sfx.effects"]);
  assert.deepEqual(loud.rules, []);
  assert.equal(loud.unreliable_rules[0].id, "sfx.effects.whoosh.on_cut");
  const kit = { look: { sound: { ranges: {} } }, sfx: loud };
  assert.ok(kitRanges(kit).sound.effects_per_min);
  assert.equal(kitUnreliable(kit, "sound", "effects_per_min"), true);
  assert.equal(kitUnreliable({ look: {}, sfx: quiet }, "sound", "effects_per_min"), false);
});

test("the build places the kit's effects: its share of cuts, leading as learned; its family on unnamed hits", () => {
  const story = { scenes: [{ id: "s1", start: 0 }, { id: "s2", start: 3 }, { id: "s3", start: 6 }] };
  const sfx = { rules: [
    { id: "sfx.effects.whoosh.on_cut", family: "whoosh", on: "cut", count: 10, of: 10, lead_frames: { p50: 3 }, says: "a whoosh on 10/10 cuts, leading 3 frames" },
    { id: "sfx.effects.impact.on_action", family: "impact", on: "action", count: 5, of: 5, lead_frames: { p50: 0 }, says: "an impact on 5/5 actions" }
  ] };
  const cues = [{ cue: "pop", at: 4, source: "hit" }, { cue: "ding", at: 5, source: "hit", explicit: true }];
  const out = placeLearnedEffects(cues, story, sfx, { storyId: "x", levels: { whoosh: 0.4, impact: 0.55 } });
  assert.deepEqual(out.map((cue) => `${cue.cue}@${cue.at}`), ["whoosh@2.9", "impact@4", "ding@5", "whoosh@5.9"]);
  assert.deepEqual(placeLearnedEffects(cues, story, { rules: [] }), cues);
});

test("shots.json is staging when the story and shots layer wrote one", () => {
  const staging = stagingFromShots({ shots: [{ start: 0, end: 4, place_type: "street", camera_moves: [{ at: 1 }], actions: [{ at: 2.5 }] }, { start: 4, end: 9, place_type: "room" }] });
  assert.deepEqual(staging, { cut: [4], move: [1], action: [2.5], places: [{ from: 0, to: 4, type: "street" }, { from: 4, to: 9, type: "room" }] });
});

// The same planted soundtrack with our own kit's rendered effects (src/scripts/synth-audio-kit.mjs) in place of the drawn ones.
test("planted effects from our kit's renders are recovered", { skip: !process.env.LAUNCHCLIP_MEDIA_TESTS && "media test: run with npm run test:media (LAUNCHCLIP_MEDIA_TESTS=1)", timeout: 180_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "launchclip-sfx-planted-"));
  try {
    execFileSync(process.execPath, [path.join(ROOT, "src/scripts/synth-audio-kit.mjs"), dir, "--only", "whoosh,impact,ding,boing"], { stdio: "ignore", timeout: 120_000 });
    const sounds = Object.fromEntries(["whoosh", "impact", "ding", "boing"].map((family) => [family, decodeMono(path.join(dir, "sfx", `${family}.wav`), RATE)]));
    const { samples, words } = plantedMix({ sounds });
    const { events } = detectEffects(samples, { words });
    const { matched } = score(alignEffects(events, { ...STAGING, word: words.map((w) => w.start) }), 0.25);
    const whooshes = matched.filter((m) => m.family === "whoosh" && m.got?.on === "cut");
    assert.ok(whooshes.length >= 3, `kit whooshes on cuts: ${whooshes.length} of 5`);
    // Our whoosh fades in over its first 0.2 s, so it is heard a few frames late: the median lead is within 3 of the planted 2.
    const leads = whooshes.map((m) => m.got.lead_frames).sort((a, b) => a - b);
    assert.ok(Math.abs(leads[leads.length >> 1] - 2) <= 3, JSON.stringify(leads));
    assert.ok(matched.filter((m) => m.family === "impact" && m.got).length >= 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

