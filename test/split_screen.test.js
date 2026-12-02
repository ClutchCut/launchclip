// Split screen (docs/FORMATS_CATALOGUE_RFC.md §4, §8 step 3): the presenter
// in one half and a panel in the other, top/bottom on 9:16 and left/right on
// 16:9; footage plays in the panel; the panel is never left empty; and the
// gates that assumed a full-frame presenter count the split correctly.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveStory, validateStory} from '@launchclip/core/story.mjs';
import {layoutPlan, storySections} from '@launchclip/core/footage-layout.mjs';
import {resolveModule} from '@launchclip/core/modules.mjs';
import {clipTimeline, clipView, panelClip} from '@launchclip/core/catalog-d-clip.mjs';
import {compileStoryToHyperFrames} from '../kit/hyperframes/story-compiler.mjs';
import {storyboardMeasures} from '@launchclip/core/cadence.mjs';
import {editSpec} from '@launchclip/core/edit-spec.mjs';
import {resolveFeel} from '@launchclip/core/feel.mjs';
import {splitFindings} from '../src/layout_check.js';
import {readExamples} from '../src/studio/examples.js';
import {densityGate} from '../src/direction_guardrails.js';
import {profileForStory} from '../src/profile_store.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RECIPE = join(ROOT, 'kit/recipes/split-a-vs-b');
const errors = (value) => validateStory(value).errors.join('\n');

function story(extra = {}) {
  return {schema: 'launchclip.story.v1', lane: 'footage-led', layout: 'split-screen', format: {width: 1080, height: 1920, fps: 30, duration: 10},
    brand: {colors: {bg: '#0f1420', primary: '#ffb020', accent: '#46d4ff', ink: '#0f1420', paper: '#f4f1ea'}, fonts: {display: 'anton', body: 'space-grotesk', meta: 'jetbrains-mono'}},
    base: {src: 'assets/recording.mp4'},
    scenes: [
      {id: 'shot', module: 'clip', track: 1, start: 0, end: 4, params: {media: 'assets/shot.jpg'}},
      {id: 'both', module: 'media-compare', track: 1, start: 4, end: 7, layout: 'insert', params: {left: {media: 'assets/a.jpg', label: 'A'}, right: {media: 'assets/b.jpg', label: 'B'}}},
      {id: 'num', module: 'count-up', track: 1, start: 7, end: 10, params: {value: 3, label: 'x', rect: {x: 80, y: 290, width: 860, height: 610}}}
    ], ...extra};
}
const wide = (extra = {}) => story({format: {width: 1920, height: 1080, fps: 30, duration: 10}, ...extra});

test('the contract: split-screen resolves to stacked on 9:16 and split-left/right on 16:9, and cuts', () => {
  assert.deepEqual(validateStory(story()).errors, []);
  assert.deepEqual(validateStory(story({layout: {id: 'split-screen', side: 'top', share: 0.45}})).errors, []);
  assert.match(errors(story({layout: {id: 'split-screen', side: 'left'}})), /layout\.side must be top or bottom on a tall canvas/);
  assert.match(errors(wide({layout: {id: 'split-screen', share: 0.5}})), /layout\.share is the presenter's share of the height on a tall canvas/);
  assert.match(errors(story({base: undefined})), /split-screen needs the footage-led lane and a recording/);
  const tall = storySections(resolveStory(story()));
  assert.deepEqual(tall.map((s) => [s.layout, s.side, s.start, s.end, s.transition.type]), [['stacked', 'bottom', 0, 4, 'cut'], ['insert', null, 4, 7, 'cut'], ['stacked', 'bottom', 7, 10, 'cut']]);
  assert.deepEqual(storySections(resolveStory(wide({layout: {id: 'split-screen', side: 'right'}}))).map((s) => s.layout), ['split-right', 'insert', 'split-right']);
  assert.deepEqual(storySections(resolveStory(wide())).map((s) => s.layout), ['split-left', 'insert', 'split-left']);
  // A cut, never a layout-shift: the presenter never slides through the panel.
  assert.deepEqual(layoutPlan(resolveStory(story())).boundaries, []);
});

test('a split screen moves as one frame: the feel camera and kicks stay on over the recording', () => {
  const kicks = {camera: {kicks: [{at: 1}]}};
  assert.deepEqual(validateStory(story(kicks)).errors, []);
  assert.match(errors(story({...kicks, layout: undefined})), /zoom kicks are for motion lanes/);
  assert.equal(resolveFeel(story({motion: {feel: 'kinetic'}})).camera, true);
  assert.equal(resolveFeel(story({layout: undefined, motion: {feel: 'kinetic'}})).camera, false);
});

test('footage in a split section plays in the panel, its move clipped to it', () => {
  const resolved = resolveStory(story());
  const model = resolveModule(resolved.scenes.find((scene) => scene.id === 'shot'), resolved);
  assert.deepEqual(model.layout.rect, {x: 0, y: 0, width: 1080, height: 960});
  assert.deepEqual(model.content.frame, {x: 0, y: 0, width: 1080, height: 960});
  const c = model.content;
  // At rest the clip is exactly the bleed; pushed in it grows so the picture stays inside the panel.
  const rest = panelClip(c, {scale: 1, x: 0, y: 0});
  assert.equal(rest.clipL, Math.round((c.bleed / (1080 + 2 * c.bleed)) * 1e5) / 1e3);
  const pushed = panelClip(c, {scale: 1.06, x: 0, y: 0});
  assert.ok(pushed.clipT > rest.clipT && pushed.clipB > rest.clipB);
  // The visible box maps back onto the panel's edges.
  const h = 960 + 2 * c.bleed, o = c.origin.y + c.bleed;
  const screenTop = (pushed.clipT / 100) * h;
  assert.ok(Math.abs(o + 1.06 * (screenTop - o) - c.bleed) < 0.1);
  // Both renderers draw the view and the ops: the box is the panel plus the bleed, the clip an inset() per frame.
  const view = clipView(model);
  assert.equal(view.media.style.top, -c.bleed);
  assert.equal(view.media.style.height, 960 + 2 * c.bleed);
  assert.ok(clipTimeline(model).some((op) => op.target === 'shot-media' && op.props?.clipT > 0));
  // Full frame (no section) is unchanged.
  const full = resolveStory({...story(), layout: undefined});
  const fullModel = resolveModule(full.scenes[0], full);
  assert.equal(fullModel.content.frame, null);
  assert.deepEqual(panelClip(fullModel.content, {scale: 1, x: 0, y: 0}), {});
});

test('HyperFrames places the panel footage and clips it per frame', async () => {
  const {html} = await compileStoryToHyperFrames(resolveStory(story()), {write: false});
  assert.match(html, /id="shot-media"[^>]*left:-64px;top:-64px;width:1208px;height:1088px/);
  assert.match(html, /inset\(5\.882% 5\.298% 5\.882% 5\.298%\)/);
  // With the feel camera on, the wrapper holds the recording and the layout frame too (as Remotion's feel layer), so the frame never covers the scenes.
  const {html: felt} = await compileStoryToHyperFrames(resolveStory(story({motion: {feel: 'kinetic'}})), {write: false});
  const at = (pattern) => felt.search(pattern);
  assert.ok(at(/id="lc-feel"/) >= 0 && at(/id="lc-feel"/) < at(/id="lc-layout-frame"/) && at(/id="lc-layout-frame"/) < at(/id="shot-media"/));
});

test('layout check: a split panel left empty for over a second is an error', () => {
  assert.deepEqual(splitFindings(resolveStory(story())), []);
  const bare = story();
  bare.scenes[0] = {...bare.scenes[0], start: 2, end: 4};
  const findings = splitFindings(resolveStory(bare));
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule, 'split-screen');
  assert.match(findings[0].detail, /empty from 0 to 2 s/);
  assert.deepEqual(splitFindings(resolveStory({...bare, layout: undefined})), []);
});

test('gates: insert sections hide the presenter, the presenter half is not empty, the style picks its profile', () => {
  const resolved = resolveStory(story());
  assert.equal(storyboardMeasures(resolved).face_time, 0.7);
  const rects = [{id: 'num', role: 'text', rect: {x: 80, y: 290, width: 860, height: 610}, start: 0, end: 10}];
  assert.equal(densityGate(resolved, {rects}).status, 'passed');
  assert.equal(densityGate({...resolved, sections: []}, {rects}).status, 'failed');
  const layout = JSON.parse(readFileSync(join(ROOT, 'kit/layouts/split-screen.json'), 'utf8'));
  assert.equal(layout.status, 'ready');
  assert.equal(editSpec(layout).profile, 'split-screen-reel');
  assert.equal(profileForStory({...resolved, meta: {edit: editSpec(layout)}}).profile.id, 'split-screen-reel');
  // Without the style a footage story still gets short-talking-head.
  assert.equal(profileForStory(resolved).profile.id, 'short-talking-head');
});

test('the starter recipe: Split screen × A vs B with its story and example', () => {
  const recipe = JSON.parse(readFileSync(join(RECIPE, 'recipe.json'), 'utf8'));
  assert.equal(recipe.layout, 'split-screen');
  assert.equal(recipe.format, 'a-vs-b');
  const sample = JSON.parse(readFileSync(join(RECIPE, recipe.example.story), 'utf8'));
  assert.deepEqual(validateStory(sample).errors, []);
  assert.equal(sample.layout, 'split-screen');
  // The example video lives on a GitHub release (kit/recipes/examples.json), not in git.
  assert.ok(readExamples().videos['split-a-vs-b'], 'split-a-vs-b has a published example');
  assert.ok(existsSync(join(RECIPE, 'PROVENANCE.md')));
  assert.deepEqual(splitFindings(resolveStory(sample)), []);
});
