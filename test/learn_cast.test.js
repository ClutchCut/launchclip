// The cast layer's measures (src/learn/cast.js) on frames drawn by our own
// renderer: two people in a known drawing style on a plain backdrop. Each
// style's frames must be read back as that style.
import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {poseJoints} from '@launchclip/core/characters/rig.mjs';
import {characterLook, starterCharacter} from '@launchclip/core/characters/cast.mjs';
import {drawCharacter, styleGeometry, styleHeight} from '@launchclip/core/characters/styles.mjs';
import {resolveModule} from '@launchclip/core/modules.mjs';
import {svgMarkup} from '../eval/per-frame-rig/preview.mjs';
import {CAST_SCHEMA, castTraits, chooseCastStyle, figuresInFrame, learnCastLayer, measureCast, originalCast, styleHeadsTall} from '../src/learn/cast.js';
import {kitFiles} from '../src/learn/index.js';

const W = 1080, H = 1920;

/** A 9:16 frame of `ids` standing side by side in `style`, each `share` of the frame tall. */
async function frame(style, ids = ['maya', 'kwame'], {share = 0.42, background = '#d9e4ea', expression = 'neutral'} = {}) {
  const people = ids.map((id, i) => {
    const {params} = starterCharacter(id);
    const {colors} = characterLook(params, {style});
    const node = drawCharacter(style, params, colors, {id, joints: poseJoints('stand', {geometry: styleGeometry(style, params)}), expression, static: true});
    const k = (H * share) / styleHeight(style, params);
    return `<g transform="translate(${(W * (i + 1)) / (ids.length + 1)} ${H * 0.78}) scale(${k})">${svgMarkup(node)}</g>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${background}"/>${people.join('')}</svg>`;
  const data = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer();
  return {width: W, height: H, data};
}

for (const [style, expected] of [['round-stick', {eyes: 'dots', limbs: 'stick', plain: true}], ['chibi', {eyes: 'large', limbs: 'filled', plain: false}]]) {
  test(`cast measures: ${style} figures read back as ${style}`, async () => {
    const frames = [await frame(style), await frame(style, ['priya', 'oliver'], {background: '#efe2cf', share: 0.36})];
    const record = measureCast(frames);
    assert.equal(record.figures.length, 4, `found ${record.figures.length} faces`);
    const {traits, ranges} = castTraits([record]);
    assert.equal(traits.eyes.kind, expected.eyes);
    assert.equal(traits.limbs.kind, expected.limbs);
    assert.equal(traits.head.shape, 'round');
    assert.equal(traits.placement.kind, '2d-on-2d');
    assert.equal(traits.together.median, 2);
    // The figures are drawn 42% and 36% of the frame tall.
    assert.ok(traits.figure_share.value > 0.34 && traits.figure_share.value < 0.44, `figure share ${traits.figure_share.value}`);
    assert.ok(Math.abs(traits.heads_tall.value - styleHeadsTall(style)) / styleHeadsTall(style) < 0.15, `${traits.heads_tall.value} heads tall, the style draws ${styleHeadsTall(style)}`);
    const choice = chooseCastStyle(traits, ranges);
    assert.equal(choice.style, style, JSON.stringify(choice.ranked.slice(0, 3)));
  });
}

test('cast measures: a frame with no drawn face finds none', async () => {
  const data = await sharp({create: {width: 540, height: 960, channels: 3, background: '#88aacc'}}).raw().toBuffer();
  assert.deepEqual(figuresInFrame({width: 540, height: 960, data}), []);
});

test('cast measures: labels fill what the masks cannot read, and an unsure height is not held against a style', () => {
  const figure = {head: {aspect: 0.9, lower: 1, share_h: 0.1}, eyes: {kind: 'dots', size: 0.08}, mouth: {kind: 'line'}, outline: {weight: 0.05, px: 10, color: '#202020'}, fill: {span: 4, residual: 2, luma: 250, color: '#fbfaf6'}, figure: null, limbs: null};
  const record = {figures: Array.from({length: 24}, () => figure), per_frame: Array.from({length: 30}, () => ({faces: 2, shading: 0.6}))};
  const bare = castTraits([record]);
  assert.ok(bare.unreliable.includes('cast.limbs') && bare.unreliable.includes('cast.heads_tall'));
  assert.equal(bare.traits.placement.kind, 'cards-in-3d');
  const labelled = castTraits([record], {limbs: 'stick', heads_tall: 3.7, hands: 'dots', clothing: 'simple', accessories: {hats: 0.3, glasses: 0.1}, placement: 'cards-in-3d'});
  assert.equal(labelled.traits.limbs.by, 'agent');
  assert.deepEqual(labelled.ranges.heads_tall, [3.15, 4.26]);
  assert.equal(chooseCastStyle(labelled.traits, labelled.ranges).style, 'round-stick');
  // Hats on a third of the people: a street wardrobe; 2–4 new people, none a starter.
  const {set, members} = originalCast(labelled.traits, {seed: 'test'});
  assert.equal(set, 'city-crowd');
  assert.ok(members.length >= 2 && members.length <= 4);
  for (const member of members) assert.ok(!['maya', 'theo', 'fatima'].includes(member.id));
});

test('cast fit: two round-stick figures stand side by side in 9:16 at medium framing without their heads meeting', () => {
  const brand = {colors: {bg: '#f4ead8', primary: '#a8572b', accent: '#2c6e63', ink: '#fffaf0', paper: '#1d1a17'}, fonts: {display: 'anton', body: 'inter', meta: 'jetbrains-mono'}};
  for (const set of ['standing', 'sofa']) {
    const scene = {id: 'c', module: 'cast-scene', start: 0, end: 4, params: {set, shot: 'medium', cast: [{id: 'maya'}, {id: 'theo'}]}};
    const story = {schema: 'launchclip.story.v1', lane: 'motion', format: {width: W, height: H, fps: 30, duration: 4}, brand, cast: {style: 'round-stick', characters: [{id: 'maya'}, {id: 'theo'}]}, scenes: [scene]};
    const [a, b] = resolveModule(scene, story).content.actors;
    const head = actor => [actor.x - (actor.marks.headW / 2) * actor.scale, actor.x + (actor.marks.headW / 2) * actor.scale];
    const [, aRight] = head(a), [bLeft] = head(b);
    assert.ok(aRight < bLeft, `${set}: heads overlap (${aRight} ≥ ${bLeft})`);
    for (const actor of [a, b]) assert.ok(head(actor)[0] >= 0 && head(actor)[1] <= W, `${set}: a head leaves the frame`);
  }
});

test('cast layer: it picks the style and an original cast, and the kit writes cast/cast.json', async () => {
  const frames = [await frame('round-stick'), await frame('round-stick', ['priya', 'oliver'], {share: 0.36, background: '#efe2cf'})];
  const layer = await learnCastLayer({dir: '.', videos: [{id: 'v1', path: 'v1.mp4'}]}, {options: {id: 'test'}}, {frames: async () => frames, labels: null});
  assert.equal(layer.status, undefined);
  assert.equal(layer.cast?.style, 'round-stick');
  const files = kitFiles({layers: {cast: layer}, draft: null, unreliable: layer.unreliable}, {id: "test", now: new Date(0)});
  const file = files['cast/cast.json'];
  assert.equal(file.schema, CAST_SCHEMA);
  assert.equal(file.style, 'round-stick');
  assert.ok(file.characters.length >= 2 && file.characters.length <= 4);
});
