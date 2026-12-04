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

test('gestures from the words: known poses, never the same twice running, nothing held over 2.5 s', () => {
  const cues = presenterCues(words.map(w => [w.start, w.end, w.text]), 0, story.format.duration);
  assert.ok(cues.length >= 7, `${cues.length} cues`);
  cues.forEach((cue, i) => {
    assert.ok(PRESENTER_POSES.includes(cue.pose));
    if (i) { assert.notEqual(cue.pose, cues[i - 1].pose); assert.ok(cue.at - cues[i - 1].at <= 2.5); }
  });
});

test('every pose the story accepts is drawn; a bad prop or face is named', () => {
  const draw = cue => presenterModels({...resolved, overlays: [{type: 'presenter', character: 'juno', from: 0, until: 5, cues: [{at: 0, ...cue}]}]});
  for (const pose of PRESENTER_POSES) draw({pose, ...(pose === 'hold' ? {holds: 'cup'} : {})});
  assert.throws(() => draw({pose: 'hold', holds: 'no-such-thing'}), /holds must be/);
  assert.throws(() => draw({pose: 'one', expression: 'smug-ish'}), /expression must be/);
});

test('one presenter plays over every scene; captions and the layout check know its band', () => {
  const [model] = presenterModels(resolved);
  assert.ok(model.start < resolved.scenes[0].end && model.end > resolved.scenes[2].start);
  assert.ok(presenterTimeline(model).length > 0);
  const [element] = presenterElements(resolved);
  assert.deepEqual(element.rect, presenterBand(story.format));
  assert.ok(castCaptionZones(resolved).length > 0);
});
