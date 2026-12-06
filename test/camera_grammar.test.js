// A learned style's camera grammar and acting (docs/LEARNED_STYLES_RFC.md
// §10.1, §10.2): drift down to none, creep, glides with a speed cap, cuts
// past a threshold, kick shape, lens by shot size; an acting profile that
// holds still, a blink range and a reaction lead. Every key is optional and,
// left out, the camera and the acting are what they were.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {GLIDE_CAP, cameraGrammarErrors, driftShare, grammarErrors, grammarGlide, resolveGrammar} from '@launchclip/core/grammar.mjs';
import {cameraPlan, containerState} from '@launchclip/core/camera-world.mjs';
import {characterKeys} from '@launchclip/core/character-camera.mjs';
import {feelPlan} from '@launchclip/core/kinetic.mjs';
import {kickOps, kickShape, shakeOps} from '@launchclip/core/fluid-motion.mjs';
import {MOTION_CHECK, sceneMotionFindings} from '@launchclip/core/motion-check.mjs';
import {ACTING_PROFILES, ACTING_PROFILE_NAMES, actingOps, blinkTimes, dartTimes, shiftTimes} from '@launchclip/core/characters/acting.mjs';
import {poseJoints, rigGeometry} from '@launchclip/core/characters/rig.mjs';
import {starterCharacter} from '@launchclip/core/characters/cast.mjs';
import {resolveModule} from '@launchclip/core/modules.mjs';
import {MODULES as HARDWARE} from '@launchclip/core/catalog-h.mjs';
import {STORY_ACTING_PROFILES, resolveStory, validateStory} from '@launchclip/core/story.mjs';
import {sceneWindows} from '@launchclip/core/transitions.mjs';
import {applyStyle} from '@launchclip/core/style.mjs';
import {characterStory, characterWords} from './helpers/character_story.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const golden = (id) => {
  const dir = `${ROOT}examples/story/${id}`;
  const narration = JSON.parse(readFileSync(`${dir}/NARRATION.json`, 'utf8'));
  return resolveStory(JSON.parse(readFileSync(`${dir}/storyboard.json`, 'utf8')), {words: narration.words});
};
const planOf = (story) => cameraPlan(story, {windows: sceneWindows(story)});
const withCamera = (camera, base = 'editorial') => ({motion: {grammar: {base, camera}}});

test('the camera grammar keys validate, and drift "none" resolves to no drift; a preset is unchanged', () => {
  assert.deepEqual(cameraGrammarErrors({drift: 'none', creep: 0.0025, glide: {min: 18, max: 40}, cut: {frame: 0.5, zoom: 0.4}, kick: {frames: 6, roll: 1}, lens: {close: 8}}), []);
  const bad = cameraGrammarErrors({drift: -1, creep: 0.2, glide: {min: 40, max: 18}, cut: {}, kick: {frames: 20}, lens: {far: 3}});
  assert.equal(bad.length, 6, bad.join('\n'));
  assert.match(grammarErrors({base: 'smooth', camera: {glide: 3}}).join('\n'), /camera\.glide must be/);
  assert.equal(resolveGrammar(withCamera({drift: 'none'})).camera.drift, 0);
  assert.deepEqual(resolveGrammar({}).camera, resolveGrammar({motion: {grammar: 'editorial'}}).camera);
  assert.equal(driftShare(resolveGrammar({})), 1);
  assert.equal(driftShare(resolveGrammar(withCamera({drift: 7 / 2}))), 0.5);
  assert.equal(driftShare(resolveGrammar(withCamera({drift: 'none'}))), 0);
});

test('grammarGlide holds a move to the kit length and the peak-speed cap, and cuts past the threshold', () => {
  const g = (camera) => resolveGrammar(withCamera(camera));
  assert.deepEqual(grammarGlide(resolveGrammar({}), 0.8, {px: 2000, short: 1080}), {seconds: 0.8, cut: false}, 'no kit: unchanged');
  assert.equal(grammarGlide(g({glide: {min: 18, max: 40}}), 0.2, {px: 10, short: 1080}).seconds, 0.6, 'a short move takes the shortest glide');
  assert.equal(grammarGlide(g({glide: {min: 18, max: 40}}), 3, {px: 10, short: 1080}).seconds, 1.333333, 'a long one the longest');
  // 720 px at 720p may move no faster than GLIDE_CAP frames a px: 54 frames, past max.
  assert.equal(grammarGlide(g({glide: {min: 18, max: 40}}), 1, {px: 1080, short: 1080}).seconds, Math.round(GLIDE_CAP * 720 / 30 * 1e6) / 1e6);
  assert.deepEqual(grammarGlide(g({cut: {frame: 0.5}}), 1, {px: 600, short: 1080, fps: 30}), {seconds: Math.round(1e6 / 30) / 1e6, cut: true});
  assert.equal(grammarGlide(g({cut: {zoom: 0.4}}), 1, {px: 0, zoom: 1.5, short: 1080}).cut, true);
  assert.equal(grammarGlide(g({cut: {zoom: 0.4}}), 1, {px: 0, zoom: 1.3, short: 1080}).cut, false);
});

test('the camera-grammar golden: no drift, glides held to the cap, the push becomes a cut; the world-camera golden is as before', () => {
  const plan = planOf(golden('camera-grammar-9x16'));
  assert.equal(plan.drift, null, 'drift none: the world camera does not float');
  for (const t of [0.5, 6, 12, 18]) assert.deepEqual(containerState(plan, t).drift, {x: 0, y: 0, scale: 1});
  const cuts = plan.moves.filter((move) => move.cut);
  assert.deepEqual(cuts.map((move) => move.type), ['pan', 'push'], 'the pan down a whole frame and the dolly past 40% zoom cut');
  assert.ok(cuts.every((move) => move.duration < 0.034 && move.blur === 0 && move.ease === 'none'));
  for (const move of plan.moves.filter((m) => !m.cut && m.type !== 'whip-pan')) assert.ok(move.duration * 30 >= 18 - 1e-6, `${move.type} glides at least 18 frames`);
  const before = planOf(golden('world-camera-9x16'));
  assert.ok(before.drift, 'a preset grammar still drifts');
  assert.ok(before.moves.every((move) => !move.cut));
  assert.deepEqual(before.moves.map((move) => move.duration), [0.75, 0.8913, 0.9, 0.6948, 0.45]);
});

test('drift none turns the feel\'s floating ambient camera off; the stepping one stays', () => {
  const scenes = [{id: 'a', module: 'stat-card', start: 0, end: 4, params: {value: '12', label: 'videos a week', source: 'Example log'}}];
  const story = (motion) => resolveStory({schema: 'launchclip.story.v1', lane: 'motion', format: {width: 1080, height: 1920, fps: 30, duration: 4}, motion, camera: {mode: 'cuts'}, scenes});
  const plan = (s) => { const windows = sceneWindows(s); return feelPlan(s, {windows, camera: cameraPlan(s, {windows})}); };
  assert.ok(plan(story({feel: 'kinetic'}))?.ambient, 'kinetic floats by default');
  assert.equal(plan(story({feel: 'kinetic', grammar: {base: 'snappy', camera: {drift: 'none'}}}))?.ambient ?? null, null);
  assert.ok(plan(story({feel: 'snap', grammar: {base: 'snappy', camera: {drift: 'none'}}}))?.ambient, 'snap holds still between snaps');
});

test('the 3D world sways only as far as the grammar drifts', () => {
  const brand = {colors: {bg: '#0a0c0f', primary: '#3b82f6', accent: '#19e0c0', ink: '#0a0c0f', paper: '#f4f6f8'}, fonts: {}};
  const plan = (motion) => HARDWARE['hardware-world'].resolve({devices: [{id: 'hub', label: 'REST API'}]},
    {id: 'world', format: {width: 1080, height: 1920, fps: 30}, start: 0, duration: 6, brand, grammar: resolveGrammar({motion})}).content.plan;
  assert.equal(plan(undefined).drift, undefined, 'today\'s plans carry no drift key');
  assert.equal(plan({grammar: 'cinematic'}).drift, undefined);
  assert.equal(plan({grammar: {base: 'editorial', camera: {drift: 'none'}}}).drift, 0);
});

test('a kit creep sets the character camera\'s push; without one the push is as before', () => {
  const words = characterWords();
  const raw = characterStory();
  const keysOf = (story) => characterKeys(story, story.scenes.find((s) => s.id === 'foal-questions')).filter((key) => key.ease === 'none');
  const today = keysOf(resolveStory(raw, {words}));
  const kit = keysOf(resolveStory({...raw, motion: {grammar: {base: 'editorial', camera: {creep: 0.003}}}}, {words}));
  const push = (keys) => keys.at(-1).to.s / keys[0].from.s;
  const seconds = 2.92;
  assert.ok(Math.abs(push(kit) - Math.min(1.5, 1.003 ** (seconds * 30))) < 1e-3, `creep compounds per frame (${push(kit)})`);
  assert.ok(push(today) < push(kit));
});

test('a kit kick flips every frame, decays to rest with roll, and passes the shake check', () => {
  const ops = [];
  kickOps(ops, 'card-cam', 3, 14, {frames: 6, roll: 1.5, fps: 30});
  assert.equal(ops.length, 6);
  assert.ok(ops.every((op) => Math.abs(op.duration - 1 / 30) < 1e-4));
  const xs = ops.map((op) => op.to.x);
  assert.ok(xs.slice(0, -1).every((x, i) => i === 0 || Math.sign(x) === -Math.sign(xs[i - 1])), 'sign flips every frame');
  assert.ok(xs.every((x, i) => i === 0 || Math.abs(x) < Math.abs(xs[i - 1])), 'and decays');
  assert.deepEqual(ops.at(-1).to, {x: 0, y: 0, rotation: 0});
  assert.equal(ops[0].to.rotation, 1.5);
  const motion = {enterStart: 0, enterEnd: 0.5, exitStart: 9.6, enterDuration: 0.5, exitDuration: 0.35, enterEase: 'power3.out', exitEase: 'power2.in', enterFrom: {opacity: 1, x: 0, y: 40, scale: 0.97}, exitTo: {opacity: 0, x: 0, y: -28, scale: 1}};
  const enter = [{type: 'tween', target: 'card-a', start: 0.1, duration: 0.4, ease: 'power3.out', from: {opacity: 0, y: 18}, to: {opacity: 1, y: 0}}];
  assert.deepEqual(sceneMotionFindings({id: 'card', motion, ops: [...enter, ...ops], check: {...MOTION_CHECK, hold: Infinity}}), []);
  const today = [];
  shakeOps(today, 'card-cam', 3, 14, kickShape({grammar: resolveGrammar({})}));
  assert.equal(today.length, 4, 'no kit kick: today\'s four-step shake');
  assert.deepEqual(kickShape({grammar: resolveGrammar(withCamera({kick: {frames: 5}})), format: {fps: 60}}), {frames: 5, roll: 0, fps: 60});
});

test('a kit lens softens the set behind the cast by shot size; none leaves it sharp', () => {
  const words = characterWords();
  const model = (motion) => {
    const story = resolveStory({...characterStory(), ...(motion ? {motion} : {})}, {words});
    return resolveModule(story.scenes.find((s) => s.id === 'foal-questions'), story);
  };
  assert.equal(model(null).content.lens, undefined);
  const soft = model({grammar: {base: 'editorial', camera: {lens: {wide: 0, medium: 6}}}});
  assert.equal(soft.content.lens, 6, 'medium shot, px at 1080');
});

test('the still acting profile has no idle life but keeps its blinks; a kit blink range and expression blinks', () => {
  const geometry = rigGeometry(starterCharacter('maya').params);
  const actor = (extra = {}) => ({cid: 'c', id: 'maya', start: 0, end: 8, geometry, facing: 'right', seated: false, holds: null, speech: [],
    states: [{time: 0, pose: 'stand', expression: 'neutral'}, {time: 4, pose: 'stand', expression: 'happy'}], expressions: ['neutral', 'happy'], ...extra});
  const ops = [];
  actingOps(ops, actor({acting: 'still'}));
  const idle = ops.filter((op) => op.type === 'tween' && /-(breath|headidle|hbidle)$/.test(op.target));
  assert.ok(idle.every((op) => JSON.stringify(op.from) === JSON.stringify(op.to)), 'breath and sway do not move');
  assert.deepEqual(dartTimes('maya', 0, 40, ACTING_PROFILES.still), []);
  assert.deepEqual(shiftTimes('maya', 0, 40, ACTING_PROFILES.still), []);
  assert.ok(ops.some((op) => /-eyes-/.test(op.target)), 'it still blinks');
  // A range: every gap between ordinary blinks is inside it (double blinks are 0.3 s).
  const times = blinkTimes('maya', 0, 60, {...ACTING_PROFILES.default, blink: [2, 3]});
  const gaps = times.slice(1).map((t, i) => t - times[i]).filter((gap) => gap > 0.31);
  assert.ok(gaps.length > 10 && gaps.every((gap) => gap >= 2 - 0.31 - 1e-6 && gap <= 3 + 1e-6), gaps.join(', '));
  // With a range, a blink covers the expression change at 4 s.
  const withRange = [];
  actingOps(withRange, actor({blink: [5, 6]}));
  assert.ok(withRange.some((op) => op.target === 'c-eyes-neutral' && Math.abs(op.start - 4) < 1e-6));
  assert.deepEqual(poseJoints('stand', {geometry}), poseJoints('stand', {geometry}));
});

test('motion.acting validates, sets every character\'s profile and blinks, and leads word cues by its frames', () => {
  const raw = characterStory(), words = characterWords();
  assert.deepEqual(STORY_ACTING_PROFILES, [...ACTING_PROFILE_NAMES], 'story.mjs repeats the profile names');
  assert.deepEqual(validateStory({...raw, motion: {acting: {profile: 'still', blink: [2, 4], lead: 2}}}).errors, []);
  assert.match(validateStory({...raw, motion: {acting: {profile: 'frozen', blink: [4, 2], lead: 1.5, idle: true}}}).errors.join('\n'), /motion\.acting\.idle is not supported[\s\S]*profile must be one of[\s\S]*blink must be[\s\S]*lead must be whole frames/);
  const cueAt = (story) => story.scenes.find((s) => s.id === 'foal-questions').params.cast[0].cues[1].at;
  const today = resolveStory(raw, {words}), led = resolveStory({...raw, motion: {acting: {lead: 3}}}, {words});
  assert.ok(Math.abs(cueAt(today) - cueAt(led) - 0.1) < 1e-3, `three frames early (${cueAt(today)} → ${cueAt(led)})`);
  assert.equal(led.scenes.find((s) => s.id === 'foal-questions').params.cast[0].cues[0].at, 0.1, 'a cue in seconds is left as written');
  const model = resolveModule(resolveStory({...raw, motion: {acting: {profile: 'still', blink: [2, 4]}}}, {words}).scenes[0], resolveStory({...raw, motion: {acting: {profile: 'still', blink: [2, 4]}}}, {words}));
  assert.ok(model.content.actors.every((actor) => actor.acting === 'still' && actor.blink[0] === 2));
});

test('a style pack carries a kit camera grammar and acting into the story', () => {
  const motion = {grammar: {base: 'editorial', camera: {drift: 'none', creep: 0.002}}, acting: {profile: 'still', lead: 2}};
  const {story} = applyStyle({...characterStory(), style: 'kit'}, {schema: 'launchclip.style.v1', name: 'kit', motion});
  assert.deepEqual(story.motion, motion);
  assert.deepEqual(validateStory(story).errors, []);
});
