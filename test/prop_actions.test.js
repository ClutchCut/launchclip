// Prop actions (catalog-world.mjs propActionOps): a robot that reaches and
// strokes on its cues, eased at the cast's pose timing and seek-safe.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PROPS, PROP_ACTIONS} from '@launchclip/core/worlds/props.mjs';
import {worldTimeline, worldView} from '@launchclip/core/catalog-world.mjs';
import {frameState} from '@launchclip/core/catalog-b-view.mjs';
import {ACTING} from '@launchclip/core/characters/acting.mjs';
import {resolveModule} from '@launchclip/core/modules.mjs';
import {resolveStory, validateStory} from '@launchclip/core/story.mjs';

const brand = {colors: {bg: '#06070d', primary: '#3d7cff', accent: '#ff7a59', ink: '#101218', paper: '#f4f1ea'}, fonts: {display: 'anton', body: 'space-grotesk', meta: 'jetbrains-mono'}};
const cues = [{at: 'word:arm', action: 'reach'}, {at: 'word:strokes', action: 'stroke', dur: 2}];
const scene = {id: 'lab', module: 'world', start: 0, end: 6, params: {kind: 'workshop', camera: 'still', props: [{id: 'robot', cues}]}};
const story = {schema: 'launchclip.story.v1', lane: 'motion', format: {width: 1080, height: 1920, fps: 30, duration: 6}, brand, scenes: [scene]};
const words = [{text: 'A', start: 0.4, end: 0.5}, {text: 'robot', start: 0.5, end: 0.8}, {text: 'arm', start: 0.8, end: 1.1}, {text: 'strokes', start: 2, end: 2.5}];
const rotation = (ops, t, part) => frameState(ops, t).get(`lab-prop0-${part}`)?.rotation;

test('a world scene cues the robot on words: it reaches, then strokes, eased like a pose change', () => {
  assert.deepEqual(validateStory(story).errors, []);
  const resolved = resolveStory(story, {words});
  const play = resolved.story ?? resolved;
  const model = resolveModule(play.scenes[0], play);
  assert.deepEqual(model.content.propCues, [{prop: 0, id: 'robot', at: 0.8, action: 'reach'}, {prop: 0, id: 'robot', at: 2, action: 'stroke', dur: 2}]);
  // The arm's parts are joints in the view.
  const view = JSON.stringify(worldView(model));
  for (const part of ['body', 'head', 'arm', 'fore', 'hand']) assert.ok(view.includes(`"id":"lab-prop0-${part}"`), part);
  const ops = worldTimeline(model);
  assert.deepEqual(worldTimeline(resolveModule(play.scenes[0], play)), ops, 'deterministic');
  const {parts, actions} = PROPS.robot;
  const T = ACTING.poseTween;
  const share = t => (rotation(ops, t, 'arm') - parts.arm) / (actions.reach.pose.arm - parts.arm);
  assert.equal(rotation(ops, 0.7, 'arm'), undefined, 'at rest (the drawing) until the cue');
  // Slow, fast, slow: a quarter of the way in it has moved less than a quarter; halfway, half.
  assert.ok(share(0.8 + T / 4) < 0.2);
  assert.ok(Math.abs(share(0.8 + T / 2) - 0.5) < 1e-6);
  assert.equal(rotation(ops, 0.8 + T, 'arm'), actions.reach.pose.arm);
  assert.equal(rotation(ops, 2 + T, 'arm'), actions.stroke.pose.arm);
  // The stroke sweeps whole cycles while held, then eases back to rest after its 2 s.
  assert.ok(Math.abs(rotation(ops, 2 + T + actions.stroke.period / 2, 'arm') - actions.stroke.to.arm) < 1e-6);
  assert.equal(rotation(ops, 4 + T + 0.01, 'arm'), parts.arm);
  // Seek-safe: a frame is the same whatever was drawn before it.
  assert.deepEqual(frameState(ops, 2.9), frameState([...ops].reverse(), 2.9));
});

test('an unknown action is a validation error naming the valid ones', () => {
  assert.deepEqual(PROP_ACTIONS.robot, ['idle', 'wave', 'reach', 'stroke']);
  const bad = {...scene, params: {...scene.params, props: [{id: 'robot', cues: [{at: 1, action: 'dance'}]}]}};
  assert.throws(() => resolveModule(bad, {...story, scenes: [bad]}), /cues\[0\]\.action must be one of idle, wave, reach, stroke/);
  const crowded = {...scene, params: {...scene.params, props: [{id: 'robot', cues: [{at: 1, action: 'reach'}, {at: 1.2, action: 'wave'}]}]}};
  assert.throws(() => resolveModule(crowded, {...story, scenes: [crowded]}), /0\.45 s between cues/);
  const stateless = {...scene, params: {...scene.params, props: [{id: 'bench', cues: [{at: 1, action: 'wave'}]}]}};
  assert.throws(() => resolveModule(stateless, {...story, scenes: [stateless]}), /bench has no states or actions to cue/);
});
