// Cutout presenter (docs/FORMATS_CATALOGUE_RFC.md §4, §8 step 1): the
// matted presenter in a band at the bottom over the scenes behind. The
// contract (story layout, scene overrides, sections), the plan (camera,
// room, shadow), the refusal without a recording or matte, both compilers
// and the layout check. The example is examples/story/cutout-presenter.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveStory, validateStory} from '@launchclip/core/story.mjs';
import {CUTOUT_SHARE, cutoutNeeds, layoutAt, layoutPlan, layoutStateAt, storySections} from '@launchclip/core/footage-layout.mjs';
import {subjectFilterAt} from '@launchclip/core/subject-layer.mjs';
import {subjectDensityFindings} from '@launchclip/core/modules.mjs';
import {compileStoryToHyperFrames} from '../kit/hyperframes/story-compiler.mjs';
import {readProjectStory} from '../src/story_loader.js';
import {checkLayoutProject} from '../src/layout_check.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXAMPLE = join(ROOT, 'examples/story/cutout-presenter');
const example = () => JSON.parse(readFileSync(join(EXAMPLE, 'storyboard.json'), 'utf8'));
const errors = (value) => validateStory(value).errors.join('\n');
const matte = {src: 'assets/subject/m.webm', in: 0, out: 10};

function story(extra = {}) {
  return {schema: 'launchclip.story.v1', lane: 'footage-led', layout: 'cutout-presenter', format: {width: 1080, height: 1920, fps: 30, duration: 10},
    brand: {colors: {bg: '#06070d', primary: '#fdb022', accent: '#46d4ff', ink: '#06070d', paper: '#f2eee6'}, fonts: {display: 'anton', body: 'space-grotesk', meta: 'jetbrains-mono'}},
    base: {src: 'assets/recording.mp4', subject: {mattes: [matte]}},
    scenes: [{id: 'a', module: 'kinetic-words', track: 1, start: 0, end: 5, params: {words: [{text: 'Hi', at: 0.2}]}}, {id: 'b', module: 'count-up', track: 1, start: 5, end: 10, params: {value: 3, label: 'x'}}], ...extra};
}

test('the contract: story layout, its share, scene overrides and what a cutout needs', () => {
  assert.deepEqual(validateStory(story()).errors, []);
  assert.deepEqual(validateStory(story({layout: {id: 'cutout-presenter', share: 0.4}})).errors, []);
  assert.match(errors(story({layout: 'greenscreen'})), /layout must be "cutout-presenter"/);
  assert.match(errors(story({layout: {id: 'cutout-presenter', share: 0.9}})), /layout\.share must be 0\.3–0\.6/);
  assert.match(errors(story({base: undefined})), /cutout-presenter needs a recording: set base/);
  assert.match(errors(story({base: {src: 'assets/recording.mp4', subject: 'off'}})), /needs the cut-out presenter, but base\.subject is "off"/);
  assert.match(errors(story({lane: 'voiceover-motion', base: undefined})), /needs the footage-led lane and a recording/);
  assert.match(errors(story({sections: [{id: 's', start: 0, end: 5, layout: 'full'}]})), /layout and sections both set the layout/);
  const overlap = story();
  overlap.scenes[0].layout = 'full';
  overlap.scenes[1] = {...overlap.scenes[1], start: 4, layout: 'full'};
  assert.match(errors(overlap), /scene b: its layout overlaps scene a's/);
  // As a section: share and room.
  const sections = (section) => ({...story(), layout: undefined, sections: [{id: 's', start: 0, end: 10, layout: 'cutout-presenter', ...section}]});
  assert.deepEqual(validateStory(sections({share: 0.5})).errors, []);
  assert.match(errors(sections({room: 'dim'})), /always hides the room/);
  assert.match(errors(sections({share: 0.2})), /share must be 0\.3–0\.6/);
  // A style pack's layout settings object is still data, not an editing style.
  assert.deepEqual(validateStory({...story(), layout: {title_case: true}}).errors, []);
});

test('resolve: the layout becomes sections, a scene override cuts a hole, scenes sit behind', () => {
  const plain = resolveStory(story());
  assert.deepEqual(storySections(plain).map((s) => [s.layout, s.start, s.end, s.share, s.room]), [['cutout-presenter', 0, 10, CUTOUT_SHARE.default, 'replace']]);
  assert.deepEqual(plain.scenes.map((scene) => scene.layer), ['behind', 'behind']);
  // The resolved story validates again (its sections came from the layout).
  assert.deepEqual(validateStory(plain).errors, []);
  const mixed = story({layout: {id: 'cutout-presenter', share: 0.4}});
  mixed.scenes[1] = {...mixed.scenes[1], layout: 'full', layer: undefined};
  mixed.scenes.push({id: 'c', module: 'lower-third', track: 2, start: 1, end: 3, layer: 'front', params: {name: 'Ada'}});
  const resolved = resolveStory(mixed);
  assert.deepEqual(storySections(resolved).map((s) => [s.layout, s.start, s.end, s.share]), [['cutout-presenter', 0, 5, 0.4]]);
  assert.deepEqual(resolved.scenes.map((scene) => [scene.id, scene.layer]), [['a', 'behind'], ['c', 'front'], ['b', undefined]]);
  // A scene alone can ask for the cutout in a story without one.
  const one = story({layout: undefined});
  one.scenes[0].layout = 'cutout-presenter';
  assert.deepEqual(storySections(resolveStory(one)).map((s) => [s.layout, s.start, s.end]), [['cutout-presenter', 0, 5]]);
});

test('the plan: no panel, the room hidden, a soft shadow, the cut-out scaled into the band', async () => {
  const {resolved} = await readProjectStory(EXAMPLE);
  const plan = layoutPlan(resolved);
  const state = layoutStateAt(plan, 1);
  assert.deepEqual(state.window, {x: 0, y: 0, width: 1080, height: 1920}, 'the frame paints nothing');
  const {scale, x, y} = state.camera;
  assert.ok(scale > 0.3 && scale < 1, `scale ${scale}`);
  // The recording's bottom edge stays on the canvas's.
  assert.ok(Math.abs(960 + scale * 960 + y - 1920) < 1e-3);
  // The head is centred and its top sits in the band, under the band's top.
  const head = resolved.base.subject.mattes[0].summary.head;
  const headX = 540 + scale * (head.x * 1080 - 540) + x;
  assert.ok(Math.abs(headX - 540) < 2, `head x ${headX}`);
  const headTop = 960 + scale * ((head.y - head.h / 2) * 1920 - 960) + y;
  assert.ok(headTop > 1920 * (1 - CUTOUT_SHARE.default) && headTop < 1920 * (1 - CUTOUT_SHARE.default) + 150, `head top ${headTop}`);
  assert.deepEqual(plan.rooms, [{sceneId: 'layout:layout-1', start: 0, end: 10, room: {hide: true}, subjectStyle: {shadow: true}}]);
  assert.match(subjectFilterAt(plan.rooms, 2), /drop-shadow/);
  // Modules get the band and the graphics area above it.
  const layout = layoutAt(resolved, 1);
  assert.deepEqual(layout.presenter, {x: 0, y: 1056, width: 1080, height: 864});
  assert.ok(layout.safe.y + layout.safe.height <= 1056);
  // Behind scenes are the layout, not subject effects.
  assert.deepEqual(subjectDensityFindings(resolved), []);
});

test('a cutout cuts in and out: the room never shows half-scaled', () => {
  const value = story({layout: undefined});
  value.scenes[1].layout = 'cutout-presenter';
  const plan = layoutPlan(resolveStory(value));
  assert.deepEqual(plan.boundaries, []);
  assert.equal(layoutStateAt(plan, 4.99).camera.scale, 1);
  assert.ok(layoutStateAt(plan, 5).camera.scale < 1);
});

test('without a matte the story is refused, never drawn over the room', async () => {
  assert.deepEqual(cutoutNeeds(resolveStory(story())), []);
  const bare = resolveStory(story({base: {src: 'assets/recording.mp4', subject: {mattes: [{...matte, out: 4}]}}}));
  assert.match(cutoutNeeds(bare).join('\n'), /cutout-presenter \(layout-1, 0–10 s\) needs a matte of the recording over that time; run: launchclip subject matte assets\/recording\.mp4 --range 0-9\.966667/);
  const dir = mkdtempSync(join(tmpdir(), 'lc-cutout-'));
  try {
    const value = example();
    value.base.subject = 'auto';
    writeFileSync(join(dir, 'storyboard.json'), JSON.stringify(value));
    await assert.rejects(readProjectStory(dir), /cannot render: cutout-presenter \(layout-1, 0–10 s\) needs a matte/);
    // make and fx load it before they make the matte.
    assert.ok((await readProjectStory(dir, {cutout: false})).resolved);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('HyperFrames: the cut-out mounts over the behind scenes with the room hidden and its shadow', async () => {
  const {resolved} = await readProjectStory(EXAMPLE);
  const {html} = await compileStoryToHyperFrames(resolved, {write: false, sourceDir: EXAMPLE});
  assert.match(html, /class="clip lc-subject-media"/);
  assert.match(html, /tl\.set\('\.lc-base-media', \{"opacity":0,"filter":"none"\}, 0\)/);
  assert.match(html, /tl\.set\('\.lc-subject-media', \{"filter":"drop-shadow\(/);
});

test('a cutout with ambient.background draws the story background under everything, and only then', async () => {
  const {resolved} = await readProjectStory(EXAMPLE);
  const plain = (await compileStoryToHyperFrames(resolved, {write: false, sourceDir: EXAMPLE})).html;
  assert.doesNotMatch(plain, /lc-bg-cutout/);
  const moving = {...resolved, ambient: {background: true}, background: {kind: 'flow-field'}};
  const {html} = await compileStoryToHyperFrames(moving, {write: false, sourceDir: EXAMPLE});
  assert.match(html, /<div id="lc-bg"[^>]*><div id="lc-bg-field-cutout"/);
});

test('motion.feel.footage moves the recording and the cut-out with the scenes; without it the recording keeps its camera', async () => {
  const {resolved} = await readProjectStory(EXAMPLE);
  const feel = {preset: 'kinetic', ambient: {scale: [1.04, 1.08], shift: 0.02, period: [2, 3]}};
  const off = (await compileStoryToHyperFrames({...resolved, motion: {...resolved.motion, feel}}, {write: false, sourceDir: EXAMPLE})).html;
  assert.doesNotMatch(off, /id="lc-feel"/);
  const {html} = await compileStoryToHyperFrames({...resolved, motion: {...resolved.motion, feel: {...feel, footage: true}}}, {write: false, sourceDir: EXAMPLE});
  assert.match(html, /<div id="lc-feel" class="lc-feel"><video id="lc-base-0"/);
  assert.ok(html.indexOf('lc-subject-media') > html.indexOf('id="lc-feel"'));
});

test('camera.kicks on a footage story need motion.feel.footage', () => {
  const kicks = {camera: {kicks: [{at: 1}]}};
  assert.match(errors(story(kicks)), /footage-led stories keep their base camera/);
  assert.doesNotMatch(errors(story({...kicks, motion: {feel: {preset: 'kinetic', footage: true}}})), /camera\.kicks/);
});

test('layout check: the example passes; a missing matte fails the cutout rule', async () => {
  const report = await checkLayoutProject(EXAMPLE);
  assert.equal(report.status, 'passed', JSON.stringify(report.findings));
  assert.deepEqual(report.findings.filter((finding) => finding.rule === 'cutout-presenter'), []);
  const dir = mkdtempSync(join(tmpdir(), 'lc-cutout-'));
  try {
    cpSync(EXAMPLE, dir, {recursive: true});
    const value = example();
    value.base.subject.mattes[0].out = 5;
    const failed = await checkLayoutProject(dir, {story: value});
    assert.equal(failed.status, 'failed');
    assert.match(failed.findings.find((finding) => finding.rule === 'cutout-presenter').detail, /needs a matte/);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
