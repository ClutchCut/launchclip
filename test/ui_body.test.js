import test from 'node:test';
import assert from 'node:assert/strict';
import {uiArtTable} from '@launchclip/core/ui-objects.mjs';
import {uiBodyAt} from '@launchclip/core/ui-body.mjs';
import {POSES, POSE_TABLE} from '@launchclip/core/characters/rig.mjs';

test('the itch arts: a path is interpolated, the skin close-up is the ankle frame, the spark gains a face', () => {
  const path = [{at: 0, x: 0, y: 100, k: 1, a: 0}, {at: 2, x: 200, y: 300, k: 3, a: 1}];
  assert.deepEqual(uiBodyAt(path, 1), {x: 100, y: 200, k: 2, a: 0.5});
  assert.deepEqual(uiBodyAt(path, 9), {x: 200, y: 300, k: 3, a: 1});
  const art = uiArtTable();
  for (const name of ['itch-spark', 'skin-close', 'lab-mouse', 'room-light']) assert.ok(art[name].flat, name);
  // Without a dive, and at the end of a dive in, skin-close is the ankle frame: skin, one bite at (540, 1150), the spark dot r 14.
  const close = art['skin-close'].draw({}, 0.5);
  for (const bit of ['#f2a990', '#f7c2ad', '#e8806b', '#d4664f', '#ff4b3e', 'cx="540"', 'r="90"']) assert.ok(close.includes(bit), bit);
  const dived = art['skin-close'].draw({dive: {at: 0, dur: 1, x: 300, y: 1500, k: 0.2}}, 1);
  assert.ok(dived.includes('r="90"') && dived.includes('cy="1150"'), 'a finished dive lands on the ankle frame');
  assert.equal(art['skin-close'].draw({dive: {at: 0, dur: 1, x: 300, y: 1500, k: 0.2, out: true}}, 1), '', 'a finished pull-out leaves nothing');
  const spark = {path: [{at: 0, x: 500, y: 500, k: 1, a: 1}], face: 1};
  assert.ok(!art['itch-spark'].draw(spark, 0.5).includes('<path'));
  assert.ok(art['itch-spark'].draw(spark, 1.5).includes('<path'), 'a grin after face');
});

test('the scratch poses loop', () => {
  for (const pose of ['scratch-ankle', 'scratch-arm']) {
    assert.ok(POSES.includes(pose), pose);
    assert.ok(POSE_TABLE[pose].gesture.period > 0, `${pose} loops`);
  }
});
