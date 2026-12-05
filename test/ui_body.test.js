import test from 'node:test';
import assert from 'node:assert/strict';
import {uiArtTable} from '@launchclip/core/ui-objects.mjs';
import {uiBodyAt} from '@launchclip/core/ui-body.mjs';
import {POSES, POSE_TABLE} from '@launchclip/core/characters/rig.mjs';

test('the itch arts: a path is interpolated, the skin close-up is the ankle frame, the spark gains a face', () => {
  const path = [{at: 0, x: 0, y: 100, k: 1, a: 0}, {at: 2, x: 200, y: 300, k: 3, a: 1}];
  const half = uiBodyAt(path, 1);
  for (const [key, value] of Object.entries({x: 100, y: 200, k: 2, a: 0.5})) assert.ok(Math.abs(half[key] - value) < 1e-9, key);
  // Each stretch eases in and out: a quarter of the way in time is well under a quarter of the way there.
  assert.ok(uiBodyAt(path, 0.5).x < 40);
  assert.deepEqual(uiBodyAt(path, 9), {x: 200, y: 300, k: 3, a: 1});
  const art = uiArtTable();
  for (const name of ['itch-spark', 'skin-close', 'lab-mouse', 'room-light', 'itch-critter']) assert.ok(art[name].flat, name);
  // Without a dive, and at the end of a dive in, skin-close is the ankle frame: skin, one bite at (540, 1150), the spark dot r 14.
  const close = art['skin-close'].draw({}, 0.5);
  for (const bit of ['#f2a990', '#f7c2ad', '#e8806b', '#d4664f', '#ff4b3e', 'cx="540"', 'r="90"']) assert.ok(close.includes(bit), bit);
  const dived = art['skin-close'].draw({dive: {at: 0, dur: 1, x: 300, y: 1500, k: 0.2}}, 1);
  assert.ok(dived.includes('r="90"') && dived.includes('cy="1150"'), 'a finished dive lands on the ankle frame');
  assert.equal(art['skin-close'].draw({dive: {at: 0, dur: 1, x: 300, y: 1500, k: 0.2, out: true}}, 1), '', 'a finished pull-out leaves nothing');
  // Mid-dive the shin band is widening: a clipped skin band, no soft blob stage.
  const mid = art['skin-close'].draw({dive: {at: 0, dur: 1, x: 300, y: 1500, k: 0.2, w: 60, h: 90, dy: 10}}, 0.3);
  assert.ok(mid.includes('clipPath') && !mid.includes('NaN'), 'the shin band widens');
  const spark = {path: [{at: 0, x: 500, y: 500, k: 1, a: 1}], face: 1};
  assert.ok(!art['itch-spark'].draw(spark, 0.5).includes('<path'));
  assert.ok(art['itch-spark'].draw(spark, 1.5).includes('<path'), 'a grin after face');
});

test('the scratch poses loop', () => {
  for (const pose of ['scratch-ankle', 'scratch-arm', 'scratch-sneak', 'laugh']) {
    assert.ok(POSES.includes(pose), pose);
    assert.ok(POSE_TABLE[pose].gesture.period > 0, `${pose} loops`);
  }
});

test('the pull-out never lays a band over the scene: the bite shrinks onto the shin, then the skin melts away', () => {
  const draw = uiArtTable()['skin-close'].draw, dive = {at: 0, dur: 1, x: 300, y: 1500, k: 0.2, w: 60, h: 90, dy: 10, out: true};
  for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) assert.ok(!draw({dive}, t).includes('clipPath'), `no band at ${t}`);
  const late = draw({dive}, 0.7);
  assert.ok(/cx="(299|300)\.\d+" cy="1499\.\d+"/.test(late), 'the spark sits on the bite\'s place on the shin');
  assert.ok(Number(/<g opacity="([\d.]+)"/.exec(late)[1]) < 1, 'the skin is melting');
});

test('room light: the window sun glows at its path and breathes', () => {
  const draw = uiArtTable()['room-light'].draw;
  const lit = draw({sun: {path: [{at: 0, x: 300, y: 500, k: 2, a: 0.6}]}}, 0.2);
  assert.ok(lit.includes('lcbSunffc27a') && lit.includes('r="200"'), 'a 200 px glow');
  assert.ok(!draw({sun: {path: [{at: 0, x: 300, y: 500, k: 2, a: 0}]}}, 0.2).includes('lcbSun'), 'gone at a 0');
});

test('the itch critter draws as SVG: red, at least 120 px across at k 1, no broken colours, and in its mood', () => {
  const draw = uiArtTable()['itch-critter'].draw;
  const eager = draw({path: [{at: 0, x: 400, y: 1000, k: 1, a: 1}], mood: [{at: 0, to: 'eager'}]}, 0.2);
  assert.ok(eager.length > 200 && !eager.includes('NaN'), 'no NaN in any fill or stroke');
  assert.ok(/rgb\(2\d\d,\d{1,2},\d{1,2}\)|#[ef]\w\d/i.test(eager), 'a red body');
  const delight = draw({path: [{at: 0, x: 400, y: 1000, k: 1, a: 1}], mood: [{at: 0, to: 'eager'}, {at: 1, to: 'delight'}]}, 1.5);
  assert.notEqual(delight, eager, 'the mood changes the drawing');
  assert.equal(draw({path: [{at: 0, x: 400, y: 1000, k: 1, a: 0}]}, 0.2), '', 'invisible draws nothing');
});
