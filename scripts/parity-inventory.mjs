#!/usr/bin/env node
// The renderer parity inventory (docs/PARITY_INVENTORY.md): everything the
// library offers, whether both renderers draw it, and which parity fixture or
// story proves it. Reads the registries and the fixture files; renders nothing.
//
//   node scripts/parity-inventory.mjs > docs/PARITY_INVENTORY.md
//   node scripts/parity-inventory.mjs --run 123456789      # add what that "Parity corpus" CI run measured (needs gh)
//   node scripts/parity-inventory.mjs --json               # the data, for a test or another tool
import {execFileSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {knownModules, moduleVariants} from '@launchclip/core/modules.mjs';
import {TRANSITION_TYPES} from '@launchclip/core/transitions.mjs';
import {BEHAVIOUR_KINDS} from '@launchclip/core/behaviours.mjs';
import {CAPTION_POSITIONS, CAPTION_PRESET_NAMES} from '@launchclip/core/captions.mjs';
import {BACKGROUND_KINDS, BACKGROUND_MOTIFS, BACKGROUND_TEXTURES, BACKGROUND_WEATHER} from '@launchclip/core/backgrounds.mjs';
import {PLATE_KINDS} from '@launchclip/core/plates.mjs';
import {PANEL_TREATMENTS} from '@launchclip/core/panels.mjs';
import {LOOK_NAMES} from '@launchclip/core/look.mjs';
import {GRADE_PRESET_NAMES} from '@launchclip/core/grade.mjs';
import {FINISH_PASS_NAMES} from '@launchclip/core/finish.mjs';
import {LIGHT_PRESET_NAMES} from '@launchclip/core/lighting.mjs';
import {FONT_REGISTRY} from '@launchclip/core/fonts.mjs';
import {VFX_EFFECT_NAMES} from '@launchclip/core/vfx/catalog.mjs';
import {FIXTURE_ALLOWLIST, hyperframesModuleIds, remotionModuleIds} from './parity-coverage.mjs';
import {knownFailures} from './parity-shard.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIX = path.join(ROOT, 'test', 'fixtures');
const DEFAULT = 0.97;
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const fixtures = dir => readdirSync(path.join(FIX, dir)).filter(name => name.endsWith('.json')).sort().map(name => ({name: name.replace(/\.json$/, ''), file: `test/fixtures/${dir}/${name}`, ...readJson(path.join(FIX, dir, name))}));
// A story that names a kit style takes that style's settings where it sets none of its own (the compiler's merge, to the depth this table needs).
const styled = story => { const file = path.join(ROOT, 'kit', 'styles', `${story.style}.json`); return typeof story.style === 'string' && existsSync(file) ? {...Object.fromEntries(STYLE_KEYS.map(key => [key, readJson(file)[key]])), ...story} : story; };
const STYLE_KEYS = ['light', 'look', 'background', 'panel', 'plate', 'captions', 'finish'];
const project = dir => { const file = path.join(ROOT, dir, 'storyboard.json'); return existsSync(file) ? styled(readJson(file)) : null; };

/**
 * Every parity check in the repo as {suite, name, story, threshold, note,
 * sceneId?, missing?}: `story` is the storyboard the check renders (a fixture's
 * patch applied the way the harness applies it, top-level keys replaced).
 */
export function paritySources() {
  const out = [];
  for (const f of fixtures('parity')) out.push({suite: 'module', name: f.name, story: f.story, sceneId: f.sceneId, threshold: f.threshold?.ssim ?? DEFAULT, note: f.threshold_note});
  for (const f of fixtures('parity-footage')) {
    const base = project(f.project);
    out.push({suite: 'footage', name: f.name, story: base ? {...base, ...(f.patch ?? {})} : null, missing: base ? null : f.project, sceneId: f.sceneId, threshold: f.threshold?.ssim ?? DEFAULT, note: f.threshold_note});
  }
  for (const f of fixtures('parity-backgrounds')) {
    const base = project(f.project);
    out.push({suite: 'background', name: f.name, story: base ? {...base, ...(f.patch ?? {})} : null, missing: base ? null : f.project, threshold: DEFAULT});
  }
  for (const f of fixtures('parity-finish')) {
    const base = project(`examples/story/${f.story}`);
    out.push({suite: 'finish', name: f.name, story: base ? {...base, ...(f.patch ?? {finish: f.finish})} : null, missing: base ? null : f.story, threshold: DEFAULT});
  }
  for (const f of fixtures('parity-captions')) out.push({suite: 'caption', name: f.name, story: {captions: {preset: f.preset, ...(f.overlay ?? {})}, brand: f.brand}, threshold: f.threshold?.ssim ?? DEFAULT});
  // shortcut: the story and camera lists live in the test files as literals, read here by pattern; export them from a module if their shape changes.
  for (const [suite, file] of [['story', 'test/parity.test.js'], ['camera', 'test/parity_camera.test.js']]) {
    for (const match of readFileSync(path.join(ROOT, file), 'utf8').matchAll(/^\s*\{id: '([a-z0-9-]+)',(?: threshold: ([\d.]+),)?/gm)) {
      const base = project(`examples/story/${match[1]}`);
      out.push({suite, name: match[1], story: base, missing: base ? null : `examples/story/${match[1]}`, threshold: match[2] ? Number(match[2]) : DEFAULT, note: match[2] && Number(match[2]) < DEFAULT ? `see the comment above this story in ${file}` : undefined});
    }
  }
  return out;
}

const scenesOf = story => Array.isArray(story?.scenes) ? story.scenes : [];
const lookOf = story => typeof story?.look === 'string' ? story.look : story?.look?.name;
const passesOf = story => Array.isArray(story?.finish) ? story.finish : Array.isArray(story?.finish?.passes) ? story.finish.passes : [];
const backgroundsOf = story => [story?.background, story?.panel?.fill, ...scenesOf(story).map(scene => scene.background)].filter(Boolean);
const captionsOf = story => [story?.captions, ...(Array.isArray(story?.overlays) ? story.overlays.filter(overlay => overlay?.type === 'captions') : [])].filter(Boolean);
const slug = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** The non-module capability families: {title, ids, used(story) → the ids that story draws, how: where the two renderers get it from}. */
export const FAMILIES = Object.freeze([
  {title: 'Transitions', ids: TRANSITION_TYPES, used: story => [...scenesOf(story).flatMap(scene => [scene.in?.type, scene.out?.type]), story?.ending?.in?.type, scenesOf(story).length > 1 ? 'cut' : null]},
  {title: 'Behaviours', ids: BEHAVIOUR_KINDS, used: story => scenesOf(story).map(scene => scene.behaviour?.kind)},
  {title: 'Caption presets', ids: CAPTION_PRESET_NAMES, used: story => captionsOf(story).map(captions => captions.preset ?? (captions.style === 'word-highlight' ? 'word-highlight' : null))},
  {title: 'Caption positions', ids: CAPTION_POSITIONS, used: story => captionsOf(story).map(captions => captions.position ?? (captions.preset ? 'auto' : null))},
  {title: 'Backgrounds', ids: BACKGROUND_KINDS, used: story => backgroundsOf(story).map(background => background.kind)},
  {title: 'Background motifs', ids: BACKGROUND_MOTIFS, used: story => backgroundsOf(story).filter(b => b.kind === 'motif').map(b => b.params?.shape)},
  {title: 'Background textures', ids: BACKGROUND_TEXTURES, used: story => backgroundsOf(story).filter(b => b.kind === 'texture').map(b => b.params?.type)},
  {title: 'Background weather', ids: BACKGROUND_WEATHER, used: story => backgroundsOf(story).filter(b => b.kind === 'weather').map(b => b.params?.type)},
  {title: 'Backdrop plates', ids: PLATE_KINDS, used: story => [story?.plate?.kind, ...(Array.isArray(story?.plates) ? story.plates.map(plate => plate?.kind ?? plate) : []), ...scenesOf(story).map(scene => scene.plate?.kind)]},
  {title: 'Panel treatments', ids: PANEL_TREATMENTS, used: story => [story?.panel?.treatment]},
  {title: 'Looks', ids: LOOK_NAMES.filter(name => name !== 'none'), used: story => [lookOf(story)]},
  {title: 'Grade presets', ids: GRADE_PRESET_NAMES, used: story => passesOf(story).filter(pass => pass.pass === 'grade').map(pass => pass.preset)},
  {title: 'Finish passes', ids: FINISH_PASS_NAMES, used: story => [...passesOf(story).map(pass => pass.pass), FINISH_PASS_NAMES.includes(lookOf(story)) ? lookOf(story) : null]},
  {title: 'Canvas VFX', ids: VFX_EFFECT_NAMES, used: story => scenesOf(story).flatMap(scene => Array.isArray(scene.vfx) ? scene.vfx.map(cue => cue.effect) : [])},
  {title: 'Lighting presets', ids: LIGHT_PRESET_NAMES.filter(name => name !== 'none'), used: story => [typeof story?.light === 'string' ? story.light : story?.light?.preset]},
  {title: 'Fonts', ids: Object.keys(FONT_REGISTRY), used: story => { const named = Object.values(story?.brand?.fonts ?? {}).map(slug); return Object.keys(FONT_REGISTRY).filter(family => named.includes(slug(family))); }}
]);

/**
 * Capabilities no parity check names in a story, each with where it is drawn
 * instead. Keyed "<family>: <id>". Keep it short: a new id ships with a parity
 * check, and the coverage test fails for an entry that has since gained one.
 */
export const CAPABILITY_ALLOWLIST = Object.freeze({
  'Fonts: STIX Two Math': 'the math role default, drawn by the equation-lockup fixtures (a-cat-equation-lockup is in the pull-request smoke)',
  'Fonts: STIX Two Text': 'the math role default, drawn by the equation-lockup fixtures (a-cat-equation-lockup is in the pull-request smoke)'
});

const format = story => { const {width, height} = story?.format ?? {}; return !width || !height ? null : height > width ? 'portrait' : width > height ? 'landscape' : 'square'; };

/**
 * What a "Parity corpus" workflow run measured → {<suite>:<name>: {ssim, pass}}.
 * The per-module shards print each fixture's lowest SSIM in their log; the
 * other suites print pass or fail per test and upload their reports
 * (parity-suite-* artifacts), which carry the number.
 */
export function runMeasurements(runId) {
  const out = {};
  const log = execFileSync('gh', ['run', 'view', String(runId), '--log'], {encoding: 'utf8', maxBuffer: 1 << 28});
  for (const line of log.split('\n')) {
    const shard = /Z (pass|FAIL) (\S+)\.json (\d\.\d+|error) /.exec(line);
    if (shard) out[`module:${shard[2]}`] = {ssim: shard[3] === 'error' ? null : Number(shard[3]), pass: shard[1] === 'pass'};
    const tap = /Z (ok|not ok) \d+ - (?:footage parity|parity): (?:(story|camera story|finish|background) )?(\S+?)(?:\.json)?(?: \(ambient\))?$/.exec(line);
    if (tap) out[`${tap[2]?.split(' ')[0] ?? 'footage'}:${tap[3]}`] = {ssim: null, pass: tap[1] === 'ok'};
    // The caption test is one test for every preset and stops at its first failing sample: a pass covers them all, a failure names one.
    if (/Z ok \d+ - caption parity: every preset/.test(line)) out['caption:*'] = {ssim: null, pass: true};
    const caption = /error: '(\S+) \S+: ssim (\d\.\d+) < /.exec(line);
    if (caption) out[`caption:${caption[1]}`] = {ssim: Number(caption[2]), pass: false};
  }
  const dir = mkdtempSync(path.join(os.tmpdir(), 'launchclip-parity-run-'));
  try {
    execFileSync('gh', ['run', 'download', String(runId), '--pattern', 'parity-suite-*', '--dir', dir], {stdio: 'ignore'});
    for (const file of readdirSync(dir, {recursive: true}).filter(name => path.basename(name) === 'report.json')) {
      const report = readJson(path.join(dir, file)), name = path.basename(path.dirname(file));
      const key = file.includes('parity-footage') ? `footage:${name}` : file.includes('parity-captions') ? `caption:${name}` : name.replace(/^(story|camera|finish)-/, '$1:');
      const ssim = report.min ?? report.minSsim;
      if (typeof ssim === 'number') out[key.includes(':') ? key : `background:${key}`] = {ssim, pass: report.pass};
    }
  } catch { /* no suite artifacts on this run: the log's pass or fail stands */ } finally {
    rmSync(dir, {recursive: true, force: true});
  }
  return out;
}

/** The whole inventory as data. */
export async function inventory({run = null} = {}) {
  const sources = paritySources();
  const measured = run ? runMeasurements(run) : null;
  const hyperframes = new Set(hyperframesModuleIds()), remotion = new Set(await remotionModuleIds());
  const variants = moduleVariants();
  const known = knownFailures('linux');
  const modules = knownModules().map(id => {
    const own = sources.filter(source => source.sceneId && scenesOf(source.story).find(scene => scene.id === source.sceneId)?.module === id);
    const names = variants[id] ?? [];
    const drawn = new Set(own.map(source => scenesOf(source.story).find(scene => scene.id === source.sceneId).params?.variant ?? source.story.variants?.[id] ?? names[0]));
    const runs = measured ? own.map(source => ({name: source.name, ...measured[`${source.suite}:${source.name}`]})).filter(entry => entry.pass !== undefined) : [];
    const ssims = runs.map(entry => entry.ssim).filter(value => value != null);
    return {id, hyperframes: hyperframes.has(id), remotion: remotion.has(id), variants: names, variantsMissing: names.filter(name => !drawn.has(name)),
      fixtures: own.map(source => source.name), portrait: own.some(source => format(source.story) === 'portrait'), landscape: own.some(source => format(source.story) === 'landscape'),
      threshold: own.length ? Math.min(...own.map(source => source.threshold)) : null, allowlisted: FIXTURE_ALLOWLIST[id] ?? null,
      knownFailures: own.filter(source => `${source.name}.json` in known).map(source => source.name),
      measured: !measured ? null : !runs.length ? 'not run' : {minSsim: ssims.length ? Math.min(...ssims) : null, failing: runs.filter(entry => !entry.pass).map(entry => entry.name)}};
  });
  const families = FAMILIES.map(family => ({title: family.title, rows: family.ids.map(id => ({id, allowlisted: CAPABILITY_ALLOWLIST[`${family.title}: ${id}`] ?? null, by: sources.filter(source => source.story && family.used(source.story).includes(id)).map(source => `${source.suite}:${source.name}`)}))}));
  const result = source => measured?.[`${source.suite}:${source.name}`] ?? (source.suite === 'caption' ? measured?.['caption:*'] : null) ?? null;
  const checks = sources.map(source => ({suite: source.suite, name: source.name, threshold: source.threshold, note: source.note, measured: result(source)}));
  return {modules, families, checks, lowered: checks.filter(check => check.threshold < DEFAULT), missing: sources.filter(source => source.missing), known, allowlist: FIXTURE_ALLOWLIST, sources: sources.length, run};
}

const ci = check => !check.measured ? 'not run' : `${check.measured.ssim == null ? '' : `${check.measured.ssim.toFixed(4)} `}${check.measured.pass ? 'pass' : '**FAIL**'}`;
const yes = value => value ? 'yes' : '**no**';

/** The inventory as the markdown of docs/PARITY_INVENTORY.md's generated part. */
export function markdown(data) {
  const {modules, families} = data;
  const count = test => modules.filter(test).length;
  const capabilities = families.flatMap(family => family.rows);
  const lines = ['# Renderer parity inventory', '',
    'Everything the library offers, whether both renderers draw it, and the parity check that proves it. Generated: do not edit by hand.', '',
    '```bash', 'node scripts/parity-inventory.mjs > docs/PARITY_INVENTORY.md', 'node scripts/parity-inventory.mjs --run <id> > docs/PARITY_INVENTORY.md   # with what that "Parity corpus" workflow run measured (needs gh)', '```', '',
    'A parity check renders the same story with HyperFrames and with Remotion and compares the frames (SSIM, 0.97 unless the check says otherwise). The suites: `module` is test/fixtures/parity/ (twelve CI shards on a pull request that touches the kit, and nightly), `footage` is test/fixtures/parity-footage/ and `caption` is test/fixtures/parity-captions/ (the same), `background` is test/fixtures/parity-backgrounds/, `finish` is test/fixtures/parity-finish/, `story` and `camera` are the lists in test/parity.test.js and test/parity_camera.test.js (nightly). `npm test` fails (test/module_coverage.test.js) when a module, a designed variant or an id in one of the families below has no check.', '',
    '## Counts', '',
    `- ${modules.length} modules: ${count(m => m.hyperframes && m.remotion)} in both renderers, ${count(m => m.fixtures.length)} with a per-module fixture, ${count(m => m.allowlisted)} allowlisted, ${count(m => m.fixtures.length && m.threshold >= DEFAULT)} with every fixture at ${DEFAULT}, ${count(m => m.portrait && m.landscape)} drawn in portrait and landscape.`,
    `- ${modules.reduce((sum, m) => sum + m.variants.length, 0)} named variants on ${count(m => m.variants.length)} modules: ${modules.reduce((sum, m) => sum + m.variantsMissing.length, 0)} with no fixture.`,
    `- ${capabilities.length} other capabilities in ${families.length} families: ${capabilities.filter(row => row.by.length).length} drawn by at least one parity check, ${capabilities.filter(row => !row.by.length && row.allowlisted).length} allowlisted, ${capabilities.filter(row => !row.by.length && !row.allowlisted).length} by none.`,
    `- ${data.sources} parity checks in all; ${data.lowered.length} below ${DEFAULT}; ${Object.keys(data.known).length} per-module fixtures on the Linux known-failures list; ${data.missing.length} pointing at a project that is not in the repo.`,
    ...(data.run ? ['', `## Workflow run ${data.run}`, '', `${data.checks.filter(check => check.measured).length} of ${data.checks.length} checks ran: ${data.checks.filter(check => check.measured?.pass).length} passed, ${data.checks.filter(check => check.measured && !check.measured.pass).length} failed, ${data.checks.filter(check => !check.measured).length} did not run.`, '',
      '| Failed or did not run | Threshold | Measured |', '|---|---|---|', ...data.checks.filter(check => !check.measured?.pass).map(check => `| ${check.suite}: ${check.name} | ${check.threshold} | ${ci(check)} |`)] : []),
    '', '## Lowered thresholds', '', `| Check | Threshold | Recorded reason |${data.run ? ' CI |' : ''}`, `|---|---|---|${data.run ? '---|' : ''}`,
    ...data.lowered.map(source => `| ${source.suite}: ${source.name} | ${source.threshold} | ${source.note ?? '**none recorded**'} |${data.run ? ` ${ci(source)} |` : ''}`),
    '', '## Exemptions', '', '| What | Kind | Reason |', '|---|---|---|',
    ...Object.entries(data.allowlist).map(([id, reason]) => `| ${id} | no per-module fixture (FIXTURE_ALLOWLIST) | ${reason} |`),
    ...Object.entries(data.known).map(([name, reason]) => `| ${name} | fails on Linux, not counted (parity-known-failures.json) | ${reason} |`),
    ...data.missing.map(source => `| ${source.suite}: ${source.name} | **cannot run** | ${source.missing} is not in the repo |`),
    '', '## Modules', '', `"Variants without a fixture" lists the designed variants no per-module fixture draws. ${data.run ? `"CI" is the lowest SSIM over the module's fixtures in workflow run ${data.run} (per-module corpus only; a footage fixture reports pass or fail).` : 'Run with --run <id> to add what CI measured.'}`, '',
    `| Module | HyperFrames | Remotion | Fixtures | Portrait | Landscape | Lowest threshold | Variants without a fixture | Notes |${data.run ? ' CI |' : ''}`, `|---|---|---|---|---|---|---|---|---|${data.run ? '---|' : ''}`,
    ...modules.map(m => {
      const notes = [m.allowlisted && `allowlisted: ${m.allowlisted}`, m.knownFailures.length && `known to fail on Linux: ${m.knownFailures.join(', ')}`].filter(Boolean).join('; ');
      const ci = !data.run ? '' : ` ${m.measured === 'not run' || !m.measured ? 'not run' : `${m.measured.minSsim == null ? 'pass' : m.measured.minSsim.toFixed(4)}${m.measured.failing.length ? ` **failing: ${m.measured.failing.join(', ')}**` : ''}`} |`;
      return `| ${m.id} | ${yes(m.hyperframes)} | ${yes(m.remotion)} | ${m.fixtures.length || '**0**'} | ${m.fixtures.length ? yes(m.portrait) : ''} | ${m.fixtures.length ? yes(m.landscape) : ''} | ${m.threshold == null ? '' : m.threshold < DEFAULT ? `**${m.threshold}**` : m.threshold} | ${m.variantsMissing.length ? `${m.variantsMissing.join(', ')} (${m.variantsMissing.length} of ${m.variants.length})` : ''} | ${notes} |${ci}`;
    })];
  for (const family of families) {
    lines.push('', `## ${family.title}`, '', '| Id | Parity checks that draw it |', '|---|---|',
      ...family.rows.map(row => `| ${row.id} | ${row.by.length ? `${row.by.slice(0, 3).join(', ')}${row.by.length > 3 ? ` and ${row.by.length - 3} more` : ''}` : row.allowlisted ? `none named; ${row.allowlisted}` : '**none**'} |`));
  }
  return `${lines.join('\n')}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const run = argv.includes('--run') ? argv[argv.indexOf('--run') + 1] : null;
  const data = await inventory({run});
  process.stdout.write(argv.includes('--json') ? `${JSON.stringify(data, null, 2)}\n` : markdown(data));
}
