// Notes presenter and Reaction (docs/FORMATS_CATALOGUE_RFC.md §8, steps 2
// and 4): the page-scroll and reaction-clip modules, their word anchors, both
// renderers' output, the edit spec's scene rule and the layout check's
// page-mark, reaction-share and reaction-rights findings.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {resolveStory} from '@launchclip/core/story.mjs';
import {resolveModule} from '@launchclip/core/modules.mjs';
import {catalogHTimeline, catalogHView} from '@launchclip/core/catalog-h.mjs';
import {reactionClipTimeline, reactionClipView, reactionStretches} from '@launchclip/core/catalog-d.mjs';
import {applyEditingStyle, editFindings} from '@launchclip/core/edit-spec.mjs';
import {EMITTERS} from '../kit/hyperframes/catalog-d.mjs';
import {pageAndClipFindings} from '../src/layout_check.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const layout = (id) => JSON.parse(readFileSync(join(ROOT, 'kit/layouts', `${id}.json`), 'utf8'));
const brand = {colors: {bg: '#0d1117', primary: '#ffd23f', accent: '#ff4d6d', ink: '#0d1117', paper: '#f5f5f0'}, fonts: {display: 'anton', body: 'space-grotesk', meta: 'jetbrains-mono'}};
const words = [{text: 'A', start: 1, end: 1.1}, {text: 'tiny', start: 1.2, end: 1.5}, {text: 'microphone', start: 1.6, end: 2.2}, {text: 'Nope.', start: 4, end: 4.4}, {text: 'flips', start: 5, end: 5.3}];
const page = (marks, extra = {}) => ({id: 'page', module: 'page-scroll', track: 1, start: 0, end: 8, params: {page: {src: 'assets/page.png', width: 1080, height: 2600}, marks}, ...extra});
const clip = (params = {}) => ({id: 'clip', module: 'reaction-clip', track: 1, start: 0, end: 8, params: {media: 'assets/clip.mp4', rights: 'own', pauses: [{at: 'word:nope-0.1', until: 6}], ...params}});
const footage = (scenes, extra = {}) => resolveStory({schema: 'launchclip.story.v1', lane: 'footage-led', layout: 'cutout-presenter', format: {width: 1080, height: 1920, fps: 30, duration: 8}, brand,
  base: {src: 'assets/recording.mp4', subject: {mattes: [{src: 'assets/subject/m.webm', in: 0, out: 8}]}}, scenes, ...extra}, {words});

test('both editing styles are ready, built on the cutout, with an edit spec and render bands', () => {
  for (const [id, module] of [['notes-presenter', 'page-scroll'], ['reaction', 'reaction-clip']]) {
    const style = layout(id);
    assert.equal(style.status, 'ready');
    assert.equal(style.footage_layout, 'cutout-presenter');
    assert.deepEqual(style.scene_modules, [module]);
    for (const key of ['pace', 'busyness', 'motion', 'sound', 'render']) assert.ok(style.edit[key], `${id}.edit.${key}`);
    assert.ok(style.edit.render.still_share.max <= 0.02);
  }
  assert.match(layout('reaction').notes.join(' '), /never downloads/);
});

test('the edit spec asks for the scene a style is built on', () => {
  const plain = {schema: 'launchclip.story.v1', lane: 'footage-led', base: {src: 'assets/r.mp4'}, scenes: [{id: 'a', module: 'kinetic-words'}]};
  const {story} = applyEditingStyle(plain, layout('notes-presenter'));
  assert.equal(story.layout, 'cutout-presenter');
  assert.deepEqual(editFindings(story).map((f) => [f.rule, f.severity]), [['scene-module', 'error']]);
  assert.deepEqual(editFindings({...story, scenes: [{id: 'p', module: 'page-scroll'}]}).filter((f) => f.rule === 'scene-module'), []);
});

test('page-scroll: marks land on their words, ride the page and frame above the presenter', () => {
  const story = footage([page([{at: 'word:microphone', box: {x: 84, y: 655, width: 521, height: 52}}, {at: 'word:flips', box: {x: 84, y: 2450, width: 700, height: 52}, style: 'circle'}])]);
  assert.deepEqual(story.scenes[0].params.marks.map((mark) => mark.at), [1.6, 5]);
  assert.equal(story.scenes[0].layer, 'behind');
  const model = resolveModule(story.scenes[0], story);
  assert.deepEqual(model.events.filter((e) => e.name.startsWith('mark')).map((e) => [e.time, e.cue]), [[1.6, 'pen-scribble'], [5, 'pop']]);
  const ops = catalogHTimeline(model);
  assert.ok(ops.filter((op) => op.target === 'page-page').length > 200, 'one sample per frame');
  assert.ok(JSON.stringify(catalogHView(model)).includes('page-mark-1'));
  // Never still: the page keeps moving between marks.
  const samples = model.content.samples;
  assert.ok(samples.every((s, i) => i === 0 || s.x !== samples[i - 1].x || s.y !== samples[i - 1].y || s.scale !== samples[i - 1].scale));
  // The last passage, near the page's end, still reaches the area above the band.
  assert.deepEqual(pageAndClipFindings(story), []);
  // A passage too tall to show above the presenter fails the layout check.
  const tall = footage([page([{at: 2, box: {x: 84, y: 400, width: 900, height: 1500}}])]);
  assert.deepEqual(pageAndClipFindings(tall).map((f) => f.rule), ['page-mark']);
  assert.throws(() => resolveModule(page([{at: 1, box: {x: 84, y: 2590, width: 100, height: 52}}]), tall), /inside the page/);
});

test('reaction-clip: stretches freeze on the lines and resume where they stopped', () => {
  const stretches = reactionStretches(0, 10, [{at: 0, until: 2}, {at: 4, until: 6}], 0);
  assert.deepEqual(stretches.map((s) => [s.kind, s.start, s.end, s.sourceStart, s.rate]), [
    ['pause', 0, 2, 0, 0.1], ['play', 2, 4, 0, 1], ['pause', 4, 6, 1.8, 0.1], ['play', 6, 10, 2, 1]]);
  const story = footage([clip({credit: 'clip: a stand-in'})], {layout: {id: 'cutout-presenter', share: 0.5}});
  const model = resolveModule(story.scenes[0], story);
  assert.deepEqual(model.content.pauses.map((p) => [p.at, p.until]), [[3.9, 6]]);
  assert.ok(model.content.window.y + model.content.window.height < 1920 * 0.5, 'the window sits above the band');
  assert.equal(reactionClipView(model).videos.length, 3);
  assert.ok(reactionClipTimeline(model).some((op) => op.target === 'clip-badge'));
  const html = EMITTERS['reaction-clip'](model).html;
  assert.match(html, /data-playback-rate="0.1"/);
  assert.equal((html.match(/<audio/g) ?? []).length, 2, 'sound only while it plays');
  const findings = pageAndClipFindings(story);
  assert.deepEqual(findings.map((f) => [f.rule, f.severity]), [['reaction-rights', 'warning']]);
  // A window bigger than the presenter's band fails.
  const big = footage([clip({aspect: '4:5'})], {layout: {id: 'cutout-presenter', share: 0.3}});
  assert.ok(pageAndClipFindings(big).some((f) => f.rule === 'reaction-share' && f.severity === 'error'));
  // Only a supplied local clip, with the person's word on its rights.
  assert.throws(() => resolveModule({...clip(), params: {media: 'assets/clip.mp4'}}, story), /rights is required/);
  assert.throws(() => resolveModule({...clip(), params: {media: 'https://example.com/a.mp4', rights: 'own'}}, story), /project-local assets/);
});
