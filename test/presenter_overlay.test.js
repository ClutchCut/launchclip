import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {castCaptionZones} from '@launchclip/core/cast-captions.mjs';
import {PRESENTER_POSES, presenterErrors} from '@launchclip/core/presenter-story.mjs';
import {presenterBand, presenterCues, presenterElements, presenterModels, presenterTimeline} from '@launchclip/core/presenter.mjs';
import {resolveStory} from '@launchclip/core/story.mjs';

const dir = new URL('../examples/story/presenter-9x16/', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
const story = read('storyboard.json'), {words} = read('NARRATION.json');
const resolved = (() => { const out = resolveStory(story, {words}); return out.story ?? out; })();

test('a presenter overlay is checked as written', () => {
  const ok = {type: 'presenter', character: 'juno', from: 1};
  assert.deepEqual(presenterErrors(ok), []);
  const paths = presenterErrors({...ok, until: 1.2, cues: [{at: 2, pose: 'wave'}, {at: 3, pose: 'hold'}]}).map(([path]) => path);
  assert.deepEqual(paths, ['.until', '.cues[0].pose', '.cues[1]']);
});

test('gestures from the words: known poses, never the same twice running, each held 2 s or more', () => {
  const cues = presenterCues(words.map(w => [w.start, w.end, w.text]), 0, story.format.duration);
  assert.ok(cues.length >= 4, `${cues.length} cues`);
  cues.forEach((cue, i) => {
    assert.ok(PRESENTER_POSES.includes(cue.pose) && !cue.turn);
    if (i) { assert.notEqual(cue.pose, cues[i - 1].pose); assert.ok(cue.at - cues[i - 1].at >= 2 && cue.at - cues[i - 1].at <= 4.5); }
  });
});

test('gestures travel: no joint jumps, however close the cues; only a turn spins', () => {
  const timeline = cues => presenterTimeline(presenterModels({...resolved, overlays: [{type: 'presenter', character: 'juno', from: 0, until: 9, cues}]})[0]);
  const ops = timeline([{at: 0, pose: 'two'}, {at: 1, pose: 'level'}, {at: 1.2, pose: 'hold', holds: 'cup'}, {at: 3, pose: 'tired'}, {at: 3.3, pose: 'one'}]);
  const last = new Map();
  let moves = 0;
  for (const op of ops.filter(op => op.type === 'tween' && /-(arm|fore|hand)-[lr]/.test(op.target)).sort((a, b) => a.start - b.start)) {
    const before = last.get(op.target);
    if (before) {
      assert.ok(op.start >= before.start + before.duration - 1e-3, `${op.target} overlaps at ${op.start}`);
      for (const prop of Object.keys(op.from)) assert.ok(Math.abs(op.from[prop] - before.to[prop]) < 1e-3, `${op.target} ${prop} jumps at ${op.start}`);
    }
    last.set(op.target, op);
    moves++;
  }
  assert.ok(moves > 10);
  const spins = list => list.filter(op => /-spin$/.test(op.target)).length;
  assert.equal(spins(ops), 0);
  assert.equal(spins(timeline([{at: 0, pose: 'one'}, {at: 2, pose: 'two', turn: true}])), 2);
});

test('a listener keeps its mouth closed, and a second light moves exactly as the first', () => {
  const out = resolveStory({...story, overlays: [{type: 'presenter', character: 'juno', from: 0, speaks: false, size: 0.6, light: [{color: '#7c9cdc', dir: 270}, {at: 'word:First', color: '#ffd9ae'}], cues: [{at: 0, pose: 'tired'}, {at: 6, pose: 'ease', nod: true}]}]}, {words});
  const [model] = presenterModels(out.story ?? out), ops = presenterTimeline(model);
  assert.equal(model.content.actor.speech.length, 0);
  const of = cid => ops.filter(op => op.target.startsWith(`${cid}-`)).map(op => ({...op, target: op.target.slice(cid.length)}));
  assert.deepEqual(of('lc-presenter-c1'), of('lc-presenter-c'));
  assert.equal(ops.find(op => op.target === 'lc-presenter-lit1').start, words.find(w => w.text === 'First,').start);
});

test('every pose the story accepts is drawn; a bad prop or face is named', () => {
  const draw = cue => presenterModels({...resolved, overlays: [{type: 'presenter', character: 'juno', from: 0, until: 5, cues: [{at: 0, ...cue}]}]});
  for (const pose of PRESENTER_POSES) draw({pose, ...(pose === 'hold' ? {holds: 'cup'} : {})});
  assert.throws(() => draw({pose: 'hold', holds: 'no-such-thing'}), /holds must be/);
  assert.throws(() => draw({pose: 'one', expression: 'smug-ish'}), /expression must be/);
});

test('a presenter plays over scenes, leaves and comes back; captions and the layout check know its band', () => {
  const [model, back] = presenterModels(resolved);
  assert.ok(model.start < resolved.scenes[0].end && model.end > resolved.scenes[1].start);
  assert.ok(back.start > model.end && back.id !== model.id, 'it leaves and comes back');
  assert.ok(presenterTimeline(model).length > 0);
  const [element] = presenterElements(resolved);
  assert.deepEqual(element.rect, presenterBand(story.format));
  assert.ok(castCaptionZones(resolved).length > 0);
});
