// Catalogue I 3D data objects (kit/core/catalog-i-3d.mjs): registration,
// every variant in both aspects and on dark and light brands, the CSS 3D
// rig's rules (no animated element carries a static transform, nothing
// that fades has 3D children), the projection fit, and each module's params.
import test from 'node:test';
import assert from 'node:assert/strict';
import {MODULES, VARIANTS, catalogHTimeline, catalogHView} from '@launchclip/core/catalog-h.mjs';
import {OBJECT_MODULES} from '@launchclip/core/catalog-i-3d.mjs';
import {camera, cameraStates, fitScene, project} from '@launchclip/core/catalog-i-3d-base.mjs';
import {frameState} from '@launchclip/core/catalog-b-view.mjs';
import {EMITTERS} from '../kit/hyperframes/catalog-h.mjs';
import {hyperframesEmitters} from '../kit/hyperframes/story-compiler.mjs';
import {knownModules} from '@launchclip/core/modules.mjs';
import {EXTRA_SAMPLES, SAMPLES} from '../scripts/element-samples.mjs';

const brand = {colors: {bg: '#06070d', primary: '#fdb022', accent: '#46d4ff', ink: '#06070d', paper: '#f2eee6'}, fonts: {display: 'anton', body: 'space-grotesk', meta: 'jetbrains-mono'}};
const light = {colors: {bg: '#f5f1e8', primary: '#b7791f', accent: '#1f6feb', ink: '#f5f1e8', paper: '#14161c'}, fonts: brand.fonts};
const FORMATS = {'9:16': {width: 1080, height: 1920, fps: 30}, '16:9': {width: 1920, height: 1080, fps: 30}};
const ctx = (aspect = '9:16', overrides = {}) => ({id: 'scene', start: 1, duration: 5, format: FORMATS[aspect], brand, aspect, hits: [], ...overrides});
const resolve = (id, params = SAMPLES[id], aspect, overrides) => ({...MODULES[id].resolve(params, ctx(aspect, overrides)), module: id});
const IDS = OBJECT_MODULES.map(def => def.id);
const walk = (node, fn, parents = []) => {
  if (!node || typeof node !== 'object') return;
  fn(node, parents);
  for (const child of node.children ?? []) walk(child, fn, [...parents, node]);
};
const cases = () => {
  const out = [];
  for (const id of IDS) for (const variant of VARIANTS[id]) for (const aspect of ['9:16', '16:9']) for (const b of [brand, light]) out.push({id, params: {...SAMPLES[id], variant}, aspect, b, label: `${id}/${variant} ${aspect} ${b.colors.bg}`});
  for (const extra of EXTRA_SAMPLES.filter(e => IDS.includes(e.module))) out.push({id: extra.module, params: {...extra.params, variant: extra.variant}, aspect: extra.shape === 'portrait' ? '9:16' : '16:9', b: brand, label: extra.name});
  return out;
};

test('catalogue I modules are registered in the registry, both renderers and the samples', () => {
  assert.ok(IDS.length >= 1);
  for (const id of IDS) {
    assert.ok(knownModules().includes(id), id);
    assert.ok(EMITTERS[id] && hyperframesEmitters()[id], id);
    assert.ok(SAMPLES[id], id);
    assert.ok(MODULES[id].events.includes('build'), id);
  }
});

test('every variant resolves in both aspects, on dark and light brands, with both renderers\' ids', () => {
  for (const {id, params, aspect, b, label} of cases()) {
    const model = resolve(id, params, aspect, {brand: b});
    const out = EMITTERS[id](model);
    assert.doesNotMatch(out.html + out.motion, /undefined|NaN|Infinity/, label);
    assert.ok(model.minTextPx >= 44 - 1e-6, `${label} key text ${model.minTextPx}`);
    const ids = [];
    walk(catalogHView(model), node => { if (node.id) ids.push(node.id); });
    assert.equal(new Set(ids).size, ids.length, `${label}: ids are unique`);
    for (const target of new Set(catalogHTimeline(model).map(op => op.target))) assert.ok(ids.includes(target), `${label}: op target ${target} is in the view`);
    for (const nodeId of ids) assert.ok(out.html.includes(`id="${nodeId}"`), `${label}: ${nodeId} in the HyperFrames HTML`);
  }
});

test('the CSS 3D rig: moved elements carry no static transform, and nothing that fades holds 3D children', () => {
  for (const {id, params, aspect, b, label} of cases()) {
    const model = resolve(id, params, aspect, {brand: b});
    const ops = catalogHTimeline(model);
    const keys = op => Object.keys(op.props ?? {...op.from, ...op.to});
    const moved = new Set(ops.filter(op => keys(op).some(k => ['x', 'y', 'scaleX', 'scaleY', 'rotation'].includes(k))).map(op => op.target));
    const faded = new Set(ops.filter(op => keys(op).includes('opacity')).map(op => op.target));
    walk(catalogHView(model), (node) => {
      if (!node.id) return;
      // GSAP owns a moved element's transform, so a static 3D transform there would be lost.
      if (moved.has(node.id) && node.id !== model.id) assert.ok(!node.style?.transform, `${label}: ${node.id} is moved and has transform ${node.style?.transform}`);
      // Opacity below 1 flattens preserve-3d, so a fading element must be a leaf of the 3D tree.
      if (faded.has(node.id) && node.id !== model.id) {
        let deep = false;
        walk(node, child => { if (child !== node && child.style?.transformStyle === 'preserve-3d') deep = true; });
        assert.ok(!deep, `${label}: ${node.id} fades but holds preserve-3d children`);
      }
    });
  }
});

test('the timeline is seek-safe: set and tween ops only, the same state from any seek order', () => {
  for (const id of IDS) {
    const model = resolve(id);
    const ops = catalogHTimeline(model);
    assert.ok(ops.every(op => op.type === 'set' || op.type === 'tween'), id);
    const times = [model.end - 0.2, model.start + 1.3, model.start + 0.4, model.start + 2.6];
    const forward = times.map(t => JSON.stringify([...frameState(ops, t)]));
    const back = [...times].reverse().map(t => JSON.stringify([...frameState(ops, t)])).reverse();
    assert.deepEqual(forward, back, id);
  }
});

test('project() mirrors the rig; fitScene keeps every point inside the box at every camera state', () => {
  const cam = camera({tilt: 60, perspective: 2000, orbit: [-10, 10], zoom: [1, 1.1]});
  const pts = [];
  for (const x of [-300, 300]) for (const y of [-200, 200]) for (const z of [0, 400]) pts.push([x, y, z]);
  const fit = fitScene(cam, 900, 700, k => ({points: pts.map(p => p.map(v => v * k)), labels: []}));
  for (const st of cameraStates(cam)) for (const p of pts) {
    const q = project(cam, p.map(v => v * fit.k), st.theta, st.zoom, st.pan, cam.zoomCentre);
    assert.ok(q.x >= -0.5 && q.x <= 900.5 && q.y >= -0.5 && q.y <= 700.5, `${q.x},${q.y}`);
  }
  // Up is up the screen; toward the viewer is down it and nearer.
  const base = project(cam, [0, 0, 0]), up = project(cam, [0, 0, 100]), near = project(cam, [0, 100, 0]);
  assert.ok(up.y < base.y && near.y > base.y && near.s > base.s);
});

test('glass-bars-3d: data, highlight, marker and reference are validated', () => {
  const r = (params, aspect) => resolve('glass-bars-3d', params, aspect);
  const data = SAMPLES['glass-bars-3d'].data;
  assert.throws(() => r({data: data.slice(0, 1)}), /params\.data/);
  assert.throws(() => r({data, highlight: 'Nope'}), /params\.highlight must be an index or one of the labels/);
  assert.throws(() => r({data, marker: {text: '59%', steps: [0]}}), /params\.marker is drawn by the staircase variant only/);
  assert.throws(() => r({data, reference: {value: 25}, variant: 'staircase'}), /params\.reference is drawn by the bars variant only/);
  const model = r({data, reference: {value: 25, label: 'half'}, highlight: 1});
  assert.ok(model.content.reference.h > 0);
  assert.ok(model.events.some(e => e.name === 'highlight'));
  const stairs = resolve('glass-bars-3d', {...EXTRA_SAMPLES.find(e => e.module === 'glass-bars-3d').params, variant: 'staircase'}, '16:9');
  const hs = stairs.content.bars.map(bar => bar.h);
  assert.deepEqual([...hs].sort((a, c) => c - a), hs, 'staircase steps descend');
  assert.deepEqual(stairs.events.filter(e => e.name.startsWith('marker-')).map(e => e.name), ['marker-0', 'marker-1', 'marker-2']);
});

test('coin-stack: counts follow per, are capped, and every coin lands on its stack', () => {
  const r = params => resolve('coin-stack', params);
  assert.throws(() => r({stacks: [{label: 'A', value: 1}, {label: 'B', value: 100}], per: 1}), /params\.per must be between 6\.25 and 100/);
  assert.throws(() => r({stacks: [{label: 'A', value: 1, count: 17}]}), /params\.stacks\[0\]\.count/);
  assert.throws(() => r({stacks: [{label: 'A', value: 0}]}), /params\.stacks needs at least one value above 0/);
  const model = r(SAMPLES['coin-stack']);
  assert.deepEqual(model.content.stacks.map(s => s.coins), [1, 10]);
  const state = frameState(catalogHTimeline(model), model.motion.exitStart - 0.01);
  for (const [i, s] of model.content.stacks.entries()) for (let k = 0; k < s.coins; k++) {
    const props = state.get(`scene-c${i}-${k}`);
    assert.equal(props.y, 0, `coin ${i}/${k} landed`);
    assert.equal(props.scaleY, 1);
  }
  assert.ok(model.events.some(e => e.name === 'callout'));
});

test('rack-shelf: trays stack top-down, the focus slides out; rail cubes glide to their values', () => {
  const r = (params, aspect) => resolve('rack-shelf', params, aspect);
  assert.throws(() => r({rows: [{label: 'A'}, {label: 'B'}], variant: 'rail'}), /params\.rows\[0\]\.value/);
  assert.throws(() => r({rows: [{label: 'A'}, {label: 'B'}], axis: 'x'}), /params\.axis is the rail variant's caption/);
  assert.throws(() => r({rows: [{label: 'A', icon: 'nope'}, {label: 'B'}]}), /params\.rows\[0\]\.icon must be an icon name/);
  const rack = r(SAMPLES['rack-shelf']);
  const e = rack.content.trays.map(t => t.e);
  assert.deepEqual([...e].sort((a, c) => c - a), e, 'the first row is the top tray');
  const end = frameState(catalogHTimeline(rack), rack.motion.exitStart - 0.01);
  assert.equal(end.get(`scene-s${rack.content.focus}`).y, rack.content.slide, 'the focus tray slid out');
  assert.ok(end.get('scene-cam').scaleX > 1, 'the camera dollied in');
  const rail = r({...EXTRA_SAMPLES.find(x => x.name === 'rack-shelf-rail').params, variant: 'rail'}, '16:9');
  const xs = rail.content.cubes.map(c => c.x);
  assert.deepEqual([...xs].sort((a, c) => a - c), xs, 'cubes sit in value order');
  const railEnd = frameState(catalogHTimeline(rail), rail.motion.exitStart - 0.01);
  for (const i of xs.keys()) assert.equal(railEnd.get(`scene-g${i}`).x, 0, `cube ${i} reached its value`);
  assert.throws(() => r({rows: [{label: 'A', value: 5}, {label: 'B', value: 5.2}], variant: 'rail'}, '16:9'), /sits too close/);
});

test('device-box: the readout counts to its value, the clock ticks on whole seconds, fans spin', () => {
  const r = params => resolve('device-box', params);
  assert.throws(() => r({readout: {label: 'requests', to: 5}, clock: {start: '3:7:42'}}), /params\.clock\.start must be H:MM:SS/);
  assert.throws(() => r({readout: {to: 5}}), /params\.readout/);
  const model = r(SAMPLES['device-box']);
  const ops = catalogHTimeline(model);
  const end = frameState(ops, model.end - 0.06);
  assert.equal(end.get('scene-read').text, 'requests: 1,284');
  // Scene starts at 1 s: at 3.5 s, 2 whole seconds have passed since 03:17:42.
  assert.equal(frameState(ops, 3.5).get('scene-clkt').text, '03:17:44');
  assert.ok(frameState(ops, 3).get('scene-fan0a').rotation > frameState(ops, 2).get('scene-fan0a').rotation);
  assert.ok(model.events.some(e => e.name === 'readout'));
});

test('paper-stack: statuses pop on their cues, portrait sections label the edges, the folder opens', () => {
  const r = (params, aspect) => resolve('paper-stack', params, aspect);
  assert.throws(() => r({items: [{label: 'A', status: 'maybe'}, {label: 'B'}]}), /params\.items\[0\]\.status/);
  assert.throws(() => r({items: [{label: 'A'}, {label: 'B'}], openAt: 2}), /params\.openAt opens the folder variant/);
  const model = r(SAMPLES['paper-stack'], '16:9');
  const names = model.events.map(e => e.name);
  for (const i of [0, 1, 2, 3]) assert.ok(names.includes(`status-${i}`), `status-${i}`);
  const e = model.content.items.map(item => item.e);
  assert.deepEqual([...e].sort((a, c) => c - a), e, 'the first item is the top of the stack');
  assert.equal(model.content.onFace, false);
  assert.equal(r(SAMPLES['paper-stack'], '9:16').content.onFace, true);
  const folder = r({...SAMPLES['paper-stack'], variant: 'folder'}, '16:9');
  const end = frameState(catalogHTimeline(folder), folder.motion.exitStart - 0.01);
  assert.equal(end.get('scene-flap').rotation, -78, 'the front swung open');
  folder.content.items.forEach((item, i) => assert.equal(end.get(`scene-f${i}`).y, -item.lift));
});

test('planet-family: kinds are procedural, the camera tracks body to body, stars are seeded', () => {
  const r = (params, aspect) => resolve('planet-family', params, aspect);
  assert.throws(() => r({bodies: [{kind: 'comet', name: 'A'}, {kind: 'sun', name: 'B'}]}), /params\.bodies\[0\]\.kind/);
  assert.throws(() => r({bodies: [{kind: 'moon', name: 'A'}, {kind: 'sun', name: 'B', at: 1.2}]}), /comes less than 0\.75 s after the previous body/);
  const model = r(SAMPLES['planet-family'], '16:9');
  const html = EMITTERS['planet-family'](model).html;
  assert.doesNotMatch(html, /<img|url\(/, 'no images: every body is drawn from gradients');
  const ops = catalogHTimeline(model);
  const last = model.content.bodies.at(-1);
  const x = frameState(ops, last.time + 0.8).get('scene-strip').x;
  assert.ok(Math.abs(x + (model.content.bodies.length - 1) * model.content.spacing) < 80 * model.unit, `the strip sits on the last body (x ${x})`);
  const far = frameState(ops, last.time + 0.8).get('scene-stars0').x;
  assert.ok(far > x && far < 0, 'the far stars move less than the strip');
  assert.deepEqual(r(SAMPLES['planet-family'], '16:9').content.layers, model.content.layers, 'the same stars every time');
});

test('glass-bars-3d: a landscape staircase with title, source and marker fits with one-line names', () => {
  const model = resolve('glass-bars-3d', {variant: 'staircase', title: 'The line-up, by output price', source: 'Vendor price lists, Oct 2026',
    data: [{label: 'Atlas Max', value: 50, display: '$50'}, {label: 'Atlas', value: 10, display: '$10'}, {label: 'Nova', value: 5, display: '$5'}, {label: 'Nova Mini', value: 0.5, display: '$0.50'}],
    marker: {text: '59.3%', label: 'best score', steps: [0, 1, 2]}}, '16:9', {duration: 7.5});
  assert.ok(model.content.bars.every(bar => bar.size.lines === 1), 'every name on one line');
  assert.ok(model.content.k > 0.5, `the scene keeps its scale (k ${model.content.k})`);
});

const TERRA = {title: 'Output, $ per 1M tokens', data: [{label: 'GPT-6.1 Sol', value: 10, display: '$10'}, {label: 'GPT-6.1 Terra', value: 5, display: '$5'}], reference: {value: 5, label: 'half'}, highlight: 1, orbit: 12, source: 'OpenRouter, OrcaRouter', rect: {x: 360, y: 133, width: 1200, height: 700}};

test('glass-bars-3d: two or three bars are hero-sized, wide in their rect, with one-line names', () => {
  const model = resolve('glass-bars-3d', TERRA, '16:9', {start: 0});
  const c = model.content;
  const span = c.bars.at(-1).x + c.bars.at(-1).w / 2 - (c.bars[0].x - c.bars[0].w / 2);
  assert.ok(span >= 0.45 * model.rect.width, `two bars span ${span} of ${model.rect.width}`);
  assert.ok(c.bars[0].w >= 0.18 * model.rect.width, `a bar is ${c.bars[0].w} px wide`);
  assert.ok(c.bars.every(bar => bar.size.lines === 1), 'names stay on one line');
  assert.ok(Math.max(...c.bars.map(bar => bar.size.value * bar.size.scale)) >= 76, 'values are hero-sized');
  const three = resolve('glass-bars-3d', {data: [{label: 'Gemini 4 Argon', value: 10}, {label: 'GPT-6 Astra', value: 50}, {label: 'Claude Opus 5.5', value: 20}]}, '16:9');
  const s3 = three.content.bars.at(-1).x + three.content.bars.at(-1).w / 2 - (three.content.bars[0].x - three.content.bars[0].w / 2);
  assert.ok(s3 >= 0.55 * three.rect.width, `three bars span ${s3} of ${three.rect.width}`);
});

test('glass-bars-3d: the reference label faces the camera past the last bar', () => {
  const model = resolve('glass-bars-3d', TERRA, '16:9', {start: 0});
  const ops = catalogHTimeline(model);
  const end = frameState(ops, model.motion.exitStart - 0.01);
  assert.equal(end.get('scene-reft').opacity, 1);
  assert.equal(end.get('scene-refbb').rotation, -end.get('scene-turn').rotation, 'it counter-rotates with the orbit');
  assert.ok(model.content.reference.size >= 30, 'meta size at least');
});

test('glass-bars-3d: bars reach readable height within about 0.6 s of the scene start', () => {
  const model = resolve('glass-bars-3d', TERRA, '16:9', {start: 0});
  const ops = catalogHTimeline(model);
  assert.ok(model.content.buildAt <= 0.2, `build starts at ${model.content.buildAt}`);
  for (const i of model.content.bars.keys()) assert.ok(frameState(ops, 0.6).get(`scene-g${i}`).scaleY >= 0.75, `bar ${i} at 0.6 s`);
  assert.ok(frameState(ops, 0.9).get('scene-g1').scaleY >= 0.97);
});

test('picture panels: images are project assets, and plates stand in from the palette', () => {
  for (const id of ['strip-flip', 'picture-deck', 'picture-ring', 'picture-hall']) {
    assert.throws(() => resolve(id, {images: ['https://example.com/a.jpg']}), /params\.images\[0\] must be a project-local assets\/ path/, id);
    assert.throws(() => resolve(id, {images: []}), /params\.images must be an array of 1–12 entries/, id);
    const tags = model => { const out = []; walk(catalogHView(model), node => { if (node.tag === 'img') out.push(node.attrs.src); }); return out; };
    assert.deepEqual(tags(resolve(id, {})), [], `${id}: no images, no <img>`);
    assert.ok(new Set(tags(resolve(id, {images: ['assets/a.jpg', 'assets/b.jpg']}))).size === 2, `${id}: both pictures are used`);
    const plain = JSON.stringify(catalogHView(resolve(id, {})));
    for (const role of ['primary', 'accent']) assert.ok(plain.includes(brand.colors[role]), `${id}: plates carry the ${role} colour`);
  }
});

test('strip-flip: every flip is a half turn that lands before the next, and a hidden face takes the next picture', () => {
  for (const variant of VARIANTS['strip-flip']) {
    const model = resolve('strip-flip', {word: 'Launch', variant}, '9:16', {duration: 6});
    const c = model.content, ops = catalogHTimeline(model);
    assert.equal(c.strips.length, 5);
    for (const [i, s] of c.strips.entries()) {
      assert.ok(s.flips.length >= 1, `${variant}: strip ${i} flips`);
      s.flips.forEach((t, j) => { if (j) assert.ok(t - s.flips[j - 1] >= c.flipDur - 1e-6, `${variant}: strip ${i} lands before it turns again`); });
      assert.equal(frameState(ops, model.motion.exitStart).get(`scene-s${i}`).rotation, 180 * s.flips.length, `${variant}: strip ${i} rests face on`);
      // Layer j is lit only after flip j − 2 has landed, when its face points away.
      for (const op of ops.filter(o => o.type === 'set' && o.target.startsWith(`scene-p${i}-`) && o.props.opacity === 1)) assert.ok(s.flips.some(t => Math.abs(t + c.flipDur - op.time) < 1e-6), op.target);
    }
  }
  const order = id => resolve('strip-flip', {}, '9:16', {id}).content.strips.map(s => s.enterAt);
  assert.deepEqual(order('scene'), order('scene'), 'the scattered order is seeded by the scene id');
  assert.throws(() => resolve('strip-flip', {word: 'Much too long'}), /params\.word must be a string of 1–10 characters/);
  // A short scene still builds, holds and drops the word.
  const short = resolve('strip-flip', {word: 'Launch'}, '9:16', {duration: 3.5});
  assert.ok(short.content.word.dropAt >= short.content.word.at + 5 * short.content.word.step + 0.3 - 1e-6);
});

test('picture-deck: cards fan one by one, turn a notch a beat inside the fitted sweep, and close to the slab', () => {
  const model = resolve('picture-deck', {count: 7}, '16:9', {duration: 6});
  const c = model.content, ops = catalogHTimeline(model);
  assert.equal(c.cards.length, 7);
  assert.ok(c.turns.length >= 3 && c.notch > 0 && c.notch <= 8);
  assert.ok(c.cam.orbit[0] === -48 && c.cam.orbit[1] <= -18, 'the camera stays three-quarter on');
  assert.equal(c.cam.orbit[1], Math.round((c.cam.orbit[0] + c.notch * c.turns.length) * 100) / 100, 'the fit covers the last notch');
  c.turns.forEach((t, j) => { if (j) assert.ok(Math.abs(t - c.turns[j - 1] - 0.5) < 1e-6, 'a notch a beat at 120 bpm'); });
  const end = frameState(ops, model.motion.exitStart);
  for (let i = 0; i < 7; i++) assert.deepEqual([end.get(`scene-k${i}`).x, end.get(`scene-k${i}`).y], [0, 0], `card ${i} is back in the slab`);
  assert.throws(() => resolve('picture-deck', {count: 12}), /params\.count must be an integer between 3 and 9/);
  assert.throws(() => resolve('picture-deck', {count: 9}, '9:16', {duration: 2}), /needs a scene of at least/);
});

test('picture-ring: one panel a bar, and the front panel lands square in the frame', () => {
  const model = resolve('picture-ring', {word: 'Line-up', bpm: 120}, '9:16', {duration: 8});
  const c = model.content, ops = catalogHTimeline(model);
  assert.deepEqual(c.turns.map(t => Math.round((t - c.buildAt) * 100) / 100), [2, 4, 6]);
  for (const [j, t] of c.turns.entries()) assert.ok(Math.abs(frameState(ops, t + c.turnDur).get('scene-ring').rotation - 360 / c.n * (j + 1)) < 0.01);
  assert.deepEqual(model.events.filter(e => e.name.startsWith('turn-')).map(e => e.name), ['turn-0', 'turn-1', 'turn-2']);
});

test('picture-hall: an even dolly, every frame clear by the time it passes the camera', () => {
  const model = resolve('picture-hall', {speed: 2});
  const c = model.content, ops = catalogHTimeline(model);
  const run = ops.filter(op => op.target === 'scene-run' && op.type === 'tween');
  assert.equal(run.length, 1);
  assert.equal(run[0].ease, 'none');
  assert.equal(c.travel, 2 * resolve('picture-hall', {speed: 1}).content.travel);
  for (const t of [model.start, model.start + 2.2, model.end - 0.1]) {
    const state = frameState(ops, t), moved = state.get('scene-run').y;
    for (const f of c.frames) {
      const z = (f.y + moved) / c.cam.perspective, opacity = state.get(`scene-f${f.id}`).opacity;
      assert.ok(opacity >= -1e-6 && opacity <= 1 + 1e-6);
      if (z >= 0.45 || z <= -6) assert.ok(opacity < 0.02, `frame ${f.id} at depth ${z} is gone`);
      if (z >= -2.5 && z <= 0.15) assert.ok(opacity > 0.98, `frame ${f.id} at depth ${z} is clear`);
    }
  }
  assert.throws(() => resolve('picture-hall', {speed: 9}), /params\.speed/);
});

test('column-word: letters lock in a scattered order, every slab ghosted until its letter locks', () => {
  const model = resolve('column-word', {word: 'Sold'}, '16:9', {duration: 6});
  const c = model.content, ops = catalogHTimeline(model);
  assert.deepEqual(c.cells.map(cell => cell.ch), ['S', 'O', 'L', 'D']);
  assert.equal(new Set(c.cells.map(cell => cell.lockAt)).size, 4);
  for (const [i, cell] of c.cells.entries()) for (const [j, s] of cell.slabs.entries()) {
    assert.equal(frameState(ops, s.at + 0.01).get(`scene-f${i}-${j}`).opacity, 0.3);
    assert.equal(frameState(ops, cell.lockAt).get(`scene-f${i}-${j}`).opacity, 1);
    assert.equal(frameState(ops, cell.lockAt).get(`scene-c${i}-${j}`).y, 0);
  }
  assert.equal(resolve('column-word', {word: 'Win'}).content.cells.map(cell => cell.k).join(), '4,1,3', 'wide letters take four columns, an I one');
  assert.throws(() => resolve('column-word', {word: 'no way'}), /params\.word must be one word/);
  assert.throws(() => resolve('column-word', {}), /params\.word/);
});

test('bokeh-sweep: a whole number of crossings, each disc lifted as the light reaches it, and home at the end', () => {
  for (const variant of VARIANTS['bokeh-sweep']) {
    const model = resolve('bokeh-sweep', {count: 12, variant}, '9:16', {duration: 8});
    const c = model.content, ops = catalogHTimeline(model);
    assert.equal(c.discs.length, 12);
    assert.equal(c.crossings, 2);
    for (const [i, d] of c.discs.entries()) {
      const hit = model.start + d.along * c.period;
      assert.ok(Math.abs(frameState(ops, hit + 0.1).get(`scene-d${i}`).opacity - d.peak) < 1e-6, `${variant}: disc ${i} is lit at the crossing`);
      const home = frameState(ops, model.start + c.period).get(`scene-d${i}`);
      assert.deepEqual([home.x, home.y], [0, 0], `${variant}: disc ${i} is home after a crossing`);
    }
  }
  assert.ok(JSON.stringify(catalogHView(resolve('bokeh-sweep', {}, '9:16', {brand: light}))).includes('multiply'), 'light stains a light ground');
  assert.throws(() => resolve('bokeh-sweep', {count: 100}), /params\.count must be an integer between 6 and 40/);
});
