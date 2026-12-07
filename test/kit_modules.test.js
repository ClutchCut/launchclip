// Kit modules (docs/LEARNED_STYLES_RFC.md §10.0, phase 13; docs/KIT_CONTRACTS.md,
// "Kit modules"): the contracts checked when a kit loads, the story field both
// renderers draw from, stand-ins labelled as drafts, promotion into kit/core,
// and the first real kit build (test/fixtures/kits/rimlit-stick) in both renderers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {KIT_MODULES_FIELD, kitModuleOf, kitPainters} from '@launchclip/core/kit-modules.mjs';
import {CORE_KIT_MODULES, checkKitModules, compareFrames, kitStandIns, lintKitCode, modulePromoteCommand, readKitModule, readKitModules, samplePasses, stillsBoth} from '../src/kit_modules.js';
import {readProjectStory} from '../src/story_loader.js';
import {moduleParamErrors} from '../src/story_cli.js';
import {gapSummary} from '../src/style_gap.js';
import {compileStoryToHyperFrames} from '../kit/hyperframes/story-compiler.mjs';
import {mediaSkip} from './helpers/media.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const KIT = path.join(ROOT, 'test', 'fixtures', 'kits', 'rimlit-stick');
const STORY = path.join(ROOT, 'test', 'fixtures', 'kits', 'rimlit-stick-story');
const MODULES = ['freeze-frame', 'letterbox', 'lowkey-set', 'rimlit-shot', 'stick-figure'];

const tmp = () => mkdtemp(path.join(os.tmpdir(), 'launchclip-kit-modules-'));
async function writeModule(dir, code, fixture = {params: {}, duration: 1, times: [0, 0.5]}) {
  await mkdir(dir, {recursive: true});
  await writeFile(path.join(dir, 'module.mjs'), code);
  if (fixture) await writeFile(path.join(dir, 'fixture.json'), JSON.stringify(fixture));
}
const GOOD = `export const schema = {type: 'object', properties: {x: {type: 'number'}}};
export function paint(ctx, f) { ctx.fillStyle = '#ffffff'; ctx.fillRect(f.t * 10, 0, 10, 10); }\n`;

test('the rimlit-stick kit loads: every module passes its contracts and joins the story for both renderers', async () => {
  const entries = await readKitModules(path.join(KIT, 'template'));
  assert.deepEqual(entries.map((entry) => entry.name), MODULES);
  const {modules, refused} = checkKitModules(entries);
  assert.deepEqual(refused, [], 'each module has a passing parity record for its current code');
  assert.deepEqual(modules.map((mod) => mod.name), MODULES);
  const {resolved, warnings = []} = await readProjectStory(STORY);
  const field = resolved[KIT_MODULES_FIELD];
  assert.equal(field.kit, 'rimlit-stick');
  assert.deepEqual(Object.keys(field.modules).sort(), MODULES);
  assert.ok(resolved.scenes.every((scene) => kitModuleOf(resolved, scene)), 'every scene is drawn by the kit');
  assert.deepEqual(moduleParamErrors(resolved), []);
  assert.equal(warnings.filter?.((line) => /placeholder/.test(line)).length ?? 0, 0);
  // Remotion evaluates the same runtime text HyperFrames inlines.
  const painters = kitPainters(field.runtime);
  assert.deepEqual(Object.keys(painters).sort(), MODULES);
  const out = await tmp();
  try {
    const compiled = await compileStoryToHyperFrames(resolved, {projectDir: out, sourceDir: out, write: false});
    assert.deepEqual(compiled.warnings.filter((line) => /placeholder/.test(line)), []);
    assert.match(compiled.html, /<canvas id="lc-kit-arrive"/);
    assert.match(compiled.html, /window\.lcKitModules = window\.lcKitModules \|\|/);
  } finally { await rm(out, {recursive: true, force: true}); }
  // A scene's params are checked against the module's own schema.
  const bad = structuredClone(resolved);
  bad.scenes[0].params.camera = {drift: 500};
  assert.match(moduleParamErrors(bad).join('\n'), /scene "arrive": kit module rimlit-shot \/scenes\/arrive\/params\/camera\/drift must be at most 80/);
});

test('a module that breaks a contract is refused with the reason', async () => {
  const dir = await tmp();
  try {
    await writeModule(path.join(dir, 'chance'), GOOD.replace("f.t * 10", 'Math.random() * 10'));
    await writeModule(path.join(dir, 'clock'), GOOD.replace("f.t * 10", 'Date.now() % 10'));
    await writeModule(path.join(dir, 'page'), GOOD.replace("ctx.fillStyle = '#ffffff';", "document.title = 'x';"));
    await writeModule(path.join(dir, 'stateful'), `let n = 0;\nexport const schema = {type: 'object'};\nexport function paint(ctx, f) { n += 1; ctx.fillRect(n, 0, 1, 1); }\n`);
    await writeModule(path.join(dir, 'arrow'), `export const schema = {type: 'object'};\nexport const helpers = [(x) => x];\nexport function paint(ctx, f) { ctx.fillRect(0, 0, 1, 1); }\n`);
    await writeModule(path.join(dir, 'no-fixture'), GOOD, null);
    await writeModule(path.join(dir, 'bad-params'), GOOD, {params: {x: 'one'}, duration: 1});
    await writeModule(path.join(dir, 'nan'), GOOD.replace("f.t * 10", 'f.t / 0 * 0'));
    await writeModule(path.join(dir, 'good'), GOOD);
    const entries = await Promise.all((await readdir(dir)).sort().map((name) => readKitModule(path.join(dir, name))));
    const {modules, refused} = checkKitModules(entries, {parity: false});
    const why = Object.fromEntries(refused.map((entry) => [entry.name, entry.reason]));
    assert.deepEqual(modules.map((mod) => mod.name), ['good']);
    assert.match(why.chance, /uses Math\.random/);
    assert.match(why.clock, /uses a clock/);
    assert.match(why.page, /the page outside its canvas/);
    // State outside paint and its helpers is not carried into the page, so it fails at once.
    assert.match(why.stateful, /is not frame-pure: n is not defined/);
    assert.match(why.arrow, /helpers must be named function declarations/);
    assert.match(why['no-fixture'], /has no fixture\.json/);
    assert.match(why['bad-params'], /fixture does not pass its schema: \/params\/x must be a number/);
    assert.match(why.nan, /non-finite number/);
    // Without a parity record for its code, a module does not draw.
    const [unchecked] = checkKitModules([entries.find((entry) => entry.name === 'good')]).refused;
    assert.match(unchecked.reason, /has not passed its parity fixture in both renderers; run launchclip module check/);
    const stale = {...entries.find((entry) => entry.name === 'good'), parity: {hash: 'sha256:old', pass: true}};
    assert.match(checkKitModules([stale]).refused[0].reason, /since it changed/);
  } finally { await rm(dir, {recursive: true, force: true}); }
  assert.deepEqual(lintKitCode('// Math.random in a comment is fine\nconst a = 1;'), []);
});

test('a catalogue stand-in for a part the kit has no module for is a labelled draft in finish and the gap report', () => {
  const story = {scenes: [{id: 'plan', module: 'process-steps'}, {id: 's1', module: 'rimlit-shot'}],
    [KIT_MODULES_FIELD]: {modules: {'rimlit-shot': {}}, parts: [{part: 'shot', module: 'rimlit-shot', stand_in: null}, {part: 'blueprint', module: null, stand_in: 'process-steps'}]}};
  const drafts = kitStandIns(story);
  assert.deepEqual(drafts.map((entry) => [entry.part, entry.scene, entry.module]), [['blueprint', 'plan', 'process-steps']]);
  assert.match(drafts[0].reason, /a stand-in: a draft until the kit has its own blueprint module/);
  assert.deepEqual(kitStandIns({scenes: story.scenes}), []);
  const summary = gapSummary({kit: 'rimlit-stick', round: 0, source: 'plan', score: 10, distance: 0, done: true, areas: {}, needs_render: [], unreliable: [], stand_ins: drafts});
  assert.match(summary, /Draft: stand-ins for the kit's parts:\n- scene "plan" draws the kit's blueprint/);
});

test('module promote copies a module two kits carry into kit/core with its fixture; one kit is not enough', async () => {
  const home = await tmp(), core = path.join(home, 'core-kit-modules');
  const env = {LAUNCHCLIP_HOME: home};
  const kitModule = (kit, name) => path.join(home, 'formats', kit, 'template', 'modules', name);
  try {
    await writeModule(kitModule('kit-a', 'glow'), GOOD);
    const {hash} = await readKitModule(kitModule('kit-a', 'glow'));
    await writeFile(path.join(kitModule('kit-a', 'glow'), 'parity.json'), JSON.stringify({hash, pass: true, samples: []}));
    await assert.rejects(modulePromoteCommand('kit-a/glow', {}, {env, coreDir: core}), /only kit-a carries a glow module; a kit module is promoted when two or more kits need it/);
    await cp(kitModule('kit-a', 'glow'), kitModule('kit-b', 'glow'), {recursive: true});
    const result = await modulePromoteCommand('kit-a/glow', {}, {env, coreDir: core});
    assert.equal(result.status, 'promoted');
    assert.deepEqual(result.kits, ['kit-a', 'kit-b']);
    assert.deepEqual((await readdir(path.join(core, 'glow'))).sort(), ['fixture.json', 'module.mjs', 'parity.json']);
    await assert.rejects(modulePromoteCommand('kit-a/glow', {}, {env, coreDir: core}), /kit\/core already has a kit module glow/);
    // A module that imports its kit's own files cannot stand alone in kit/core.
    for (const kit of ['kit-a', 'kit-b']) {
      await cp(path.join(KIT, 'template', 'modules', 'letterbox'), kitModule(kit, 'letterbox'), {recursive: true});
      await cp(path.join(KIT, 'template', 'lib'), path.join(home, 'formats', kit, 'template', 'lib'), {recursive: true});
    }
    await assert.rejects(modulePromoteCommand('kit-a/letterbox', {}, {env, coreDir: core}), /imports files of its kit/);
    assert.deepEqual((await readdir(core)).sort(), ['glow']);
  } finally { await rm(home, {recursive: true, force: true}); }
});

test('every promoted kit module in kit/core passes its fixture', async () => {
  for (const name of await readdir(CORE_KIT_MODULES).catch(() => [])) {
    const {refused} = checkKitModules([await readKitModule(path.join(CORE_KIT_MODULES, name))]);
    assert.deepEqual(refused, [], `kit/core/kit-modules/${name}`);
  }
});

// The kit's story through both renderers: stills of the whole frame, compared
// with the parity harness's rule (SSIM 0.97, or an invisible error on a dark frame).
test('the rimlit-stick story renders the same in HyperFrames and Remotion', {skip: mediaSkip(), timeout: 600_000}, async () => {
  const {resolved} = await readProjectStory(STORY);
  const times = [1.6, 5.2, 8.2, 11.2];
  const work = await tmp();
  try {
    const stills = await stillsBoth(resolved, times, work);
    for (const [i, time] of times.entries()) {
      const score = await compareFrames(stills.hyperframes[i], stills.remotion[i]);
      assert.ok(samplePasses(score), `t=${time}: ssim ${score.ssim} psnr ${score.psnr}`);
    }
  } finally { await rm(work, {recursive: true, force: true}); }
});
