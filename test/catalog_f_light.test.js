// Person-aware lighting (kit/core/catalog-f-light.mjs): the eight light-* modules.
import test from 'node:test';
import assert from 'node:assert/strict';
import {MODULES, catalogFTimeline, catalogFView} from '@launchclip/core/catalog-f.mjs';
import {FLASH_RATE, LIGHT_IDS, toneMatrix} from '@launchclip/core/catalog-f-light.mjs';
import {frameState} from '@launchclip/core/catalog-b-view.mjs';
import {layerFilter, needsSubject, subjectFilterAt, subjectFilterChanges, subjectModelErrors} from '@launchclip/core/subject-layer.mjs';
import {knownModules} from '@launchclip/core/modules.mjs';
import {EMITTERS} from '../kit/hyperframes/catalog-f.mjs';

const brand = {colors: {bg: '#06070d', primary: '#fdb022', accent: '#46d4ff', ink: '#06070d', paper: '#f2eee6'}, fonts: {display: 'anton', body: 'space-grotesk', meta: 'jetbrains-mono'}};
const subject = {available: true, framing: 'medium', head: {x: 420, y: 560, width: 240, height: 300}, placement: 'measured'};
const ctx = (overrides = {}) => ({id: 'scene', start: 1, duration: 4, format: {width: 1080, height: 1920, fps: 30, duration: 30}, brand, aspect: '9:16', subject, ...overrides});
const resolve = (id, params, overrides) => ({...MODULES[id].resolve(params, ctx(overrides)), module: id});
const text = (node) => JSON.stringify(node);

test('the eight lights are modules in both renderers, and need the cut-out', () => {
  assert.equal(LIGHT_IDS.length, 8);
  for (const id of LIGHT_IDS) {
    assert.ok(knownModules().includes(id), id);
    assert.equal(typeof EMITTERS[id], 'function', id);
    assert.deepEqual(MODULES[id].needs, ['subject']);
    assert.equal(MODULES[id].layer, 'split');
  }
});

for (const id of LIGHT_IDS) {
  test(`${id}: the room, the presenter's filter and the shade ease in and out together`, () => {
    const model = resolve(id, {});
    assert.deepEqual(subjectModelErrors(model), []);
    assert.ok(needsSubject({module: id}, model));
    const ops = catalogFTimeline(model);
    const room = (t) => frameState(ops, t).get('scene-room').opacity;
    assert.equal(room(1), 0);
    assert.ok(room(1.3) > 0 && room(1.3) < 1, 'part-way through the ease');
    assert.equal(room(3), 1);
    assert.equal(frameState(ops, 3).get('scene-shade').opacity, 1);
    assert.ok(room(4.9) < 0.1);
    // One filter sample per frame, unlit on the first and last.
    const samples = model.subjectLight.samples;
    assert.equal(samples.length, 121);
    assert.equal(samples[0].filter, 'none');
    assert.equal(samples.at(-1).filter, 'none');
    assert.equal(subjectFilterAt([model], 1), 'none');
    assert.match(subjectFilterAt([model], 3), /^url\(#scene-lf\d+\)$/);
    assert.equal(subjectFilterAt([model], 5.2), 'none');
    // Every filter a sample names is defined in the view, and nothing else is.
    const view = catalogFView(model);
    const named = new Set(samples.map((sample) => sample.filter).filter((filter) => filter !== 'none').map((filter) => filter.slice(5, -1)));
    assert.deepEqual([...named].sort(), model.content.filters.map((filter) => filter.id).sort());
    for (const name of named) assert.ok(text(view.behind).includes(`"id":"${name}"`), name);
    // The HyperFrames changes land on the same filters as the per-frame lookup.
    for (const change of subjectFilterChanges([model])) assert.equal(change.filter, subjectFilterAt([model], change.time));
    // Same inputs, same model: a pure function of time and the matte.
    assert.deepEqual(resolve(id, {}), model);
  });
}

test('amount scales all three layers, and 0 draws nothing', () => {
  const half = resolve('light-spot', {amount: 0.5});
  assert.equal(frameState(catalogFTimeline(half), 3).get('scene-room').opacity, 0.5);
  const full = resolve('light-spot', {});
  const matrix = (model) => model.content.filters.at(-1).primitives.find((node) => node.tag === 'feColorMatrix').attrs.values;
  assert.notEqual(matrix(half), matrix(full));
  const off = resolve('light-spot', {amount: 0});
  assert.equal(off.subjectLight, undefined);
  assert.equal(catalogFTimeline(off).length, 0);
  assert.throws(() => resolve('light-spot', {amount: 1.2}), /params\.amount/);
  assert.throws(() => resolve('light-spot', {in: 3, out: 3}), /lengthen the scene/);
});

test('without a matte a light draws nothing, so the scene plays unlit', () => {
  for (const sub of [null, {...subject, available: false}]) {
    const model = resolve('light-rim', {}, {subject: sub});
    assert.equal(model.subjectLight, undefined);
    const view = catalogFView(model);
    assert.deepEqual(view.behind.children, []);
    assert.deepEqual(view.front.children, []);
    assert.equal(catalogFTimeline(model).length, 0);
  }
});

test('light-neon takes its two colours from the palette and swaps sides', () => {
  const left = resolve('light-neon', {}), right = resolve('light-neon', {side: 'right'});
  // Primary #fdb022 as a light is rgb(255, 177, 34); accent #46d4ff is rgb(70, 212, 255).
  assert.match(text(catalogFView(left).behind), /rgba\(255, 177, 34, 0\.36\)/);
  assert.match(text(catalogFView(left).behind), /rgba\(70, 212, 255, 0\.22\)/);
  const hotShift = (model) => model.content.filters.at(-1).primitives.find((node) => node.tag === 'feOffset').attrs.dx;
  assert.ok(hotShift(left) > 0 && hotShift(right) === -hotShift(left));
  assert.throws(() => resolve('light-spot', {side: 'left'}), /side/);
});

test('light-flash never flashes more than three times a second', () => {
  assert.equal(FLASH_RATE.max, 3);
  assert.throws(() => resolve('light-flash', {rate: 3.5}), /params\.rate/);
  for (const rate of [FLASH_RATE.default, FLASH_RATE.max]) {
    const model = resolve('light-flash', {rate});
    const washes = model.content.washes;
    // A flash starts where a side's level leaves zero.
    const onsets = [];
    for (let i = 1; i < washes.length; i++) for (const side of [0, 1]) if (washes[i].levels[side] > 0 && washes[i - 1].levels[side] === 0) onsets.push({t: washes[i].t, side});
    for (let i = 1; i < onsets.length; i++) {
      assert.ok(onsets[i].t - onsets[i - 1].t >= 1 / rate - 1 / 30 - 1e-6, `flashes ${onsets[i - 1].t} and ${onsets[i].t} at ${rate}/s`);
      assert.notEqual(onsets[i].side, onsets[i - 1].side, 'sides take turns');
    }
    for (let from = 1; from < 4; from += 0.1) assert.ok(onsets.filter((onset) => onset.t >= from && onset.t < from + 1).length <= 3, `at most three flashes in the second from ${from}`);
    for (const sample of washes) assert.ok(sample.levels[0] === 0 || sample.levels[1] === 0, 'one side at a time');
  }
});

test('toneMatrix: identity by default, and a grade keeps alpha', () => {
  assert.deepEqual(toneMatrix().map((value) => Math.round(value * 1e6) / 1e6), [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]);
  assert.deepEqual(toneMatrix({exposure: 0.3, saturation: 0}).slice(15), [0, 0, 0, 1, 0]);
});

test('a camera that has finished blurring hands the filter back to the light', () => {
  // Remotion keeps a camera's last sample, "none", for the rest of the timeline; a later light or room dim must still show.
  assert.equal(layerFilter('none', 'url(#l1)'), 'url(#l1)');
  assert.equal(layerFilter('none', 'brightness(0.6)'), 'brightness(0.6)');
  assert.equal(layerFilter('blur(8px) url(#l1)', 'url(#l1)'), 'blur(8px) url(#l1)', 'a blurred sample carries the light already');
  assert.equal(layerFilter(undefined, 'url(#l1)'), 'url(#l1)');
  assert.equal(layerFilter('none', undefined), 'none');
  assert.equal(layerFilter(undefined, undefined), undefined);
});
