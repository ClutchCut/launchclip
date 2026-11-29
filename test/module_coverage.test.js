// Every module is drawn by both renderers and has a per-module parity fixture
// (scripts/parity-coverage.mjs). Structural only: it reads the registries and
// the fixture files and renders nothing, so it runs in the fast suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {FIXTURE_ALLOWLIST, moduleCoverage} from '../scripts/parity-coverage.mjs';
import {CAPABILITY_ALLOWLIST, inventory} from '../scripts/parity-inventory.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const report = await moduleCoverage();
const all = await inventory();
const list = ids => ids.join(', ');

test('every module has a HyperFrames emitter', () => {
  assert.deepEqual(report.missingHyperframes, [], `add an emitter to an EMITTERS map in kit/hyperframes/ for: ${list(report.missingHyperframes)}`);
});

test('every module has a Remotion component', () => {
  assert.deepEqual(report.missingRemotion, [], `add a component to a registry merged by kit/remotion/modules/index.ts for: ${list(report.missingRemotion)}`);
});

test('neither renderer registers a module the core does not know', () => {
  assert.deepEqual(report.unknownHyperframes, [], `HyperFrames emitters with no module in kit/core: ${list(report.unknownHyperframes)}`);
  assert.deepEqual(report.unknownRemotion, [], `Remotion components with no module in kit/core: ${list(report.unknownRemotion)}`);
});

test('every module has a per-module parity fixture, or is on the allowlist', () => {
  assert.deepEqual(report.uncovered, [], `add a fixture under test/fixtures/parity/ (CONTRIBUTING.md, "Add a parity fixture") for: ${list(report.uncovered)}`);
  for (const files of Object.values(report.fixtures)) for (const file of files) assert.ok(existsSync(path.join(ROOT, file)), file);
});

test('the fixture allowlist only names known modules that still have no fixture', () => {
  assert.deepEqual(report.unknownAllowlist, [], `not a module: ${list(report.unknownAllowlist)}`);
  assert.deepEqual(report.staleAllowlist, [], `these now have a fixture, so remove them from FIXTURE_ALLOWLIST: ${list(report.staleAllowlist)}`);
  for (const [id, reason] of Object.entries(FIXTURE_ALLOWLIST)) assert.ok(typeof reason === 'string' && reason.length > 0, `${id} needs a reason`);
});

// The same rule for everything that is not a module (scripts/parity-inventory.mjs,
// docs/PARITY_INVENTORY.md): transitions, behaviours, captions, backgrounds,
// plates, panels, looks, grades, finish passes, VFX, lights and fonts.
test('every parity check points at a project that is in the repo', () => {
  assert.deepEqual(all.missing.map(source => `${source.suite}: ${source.name} → ${source.missing}`), [], 'examples/ is gitignored: add the project with git add -f');
});

test('every capability outside the modules is drawn by a parity check, or is on the allowlist', () => {
  const rows = all.families.flatMap(family => family.rows.map(row => ({...row, key: `${family.title}: ${row.id}`})));
  assert.deepEqual(rows.filter(row => !row.by.length && !row.allowlisted).map(row => row.key), [], 'add a fixture or a story that draws each (docs/PARITY_INVENTORY.md says where each family\'s checks live)');
  assert.deepEqual(rows.filter(row => row.by.length && row.allowlisted).map(row => row.key), [], 'these now have a parity check, so remove them from CAPABILITY_ALLOWLIST');
  assert.deepEqual(Object.keys(CAPABILITY_ALLOWLIST).filter(key => !rows.some(row => row.key === key)), [], 'not a capability');
});

test('every designed variant of a module has a per-module parity fixture', () => {
  assert.deepEqual(all.modules.filter(module => module.fixtures.length && module.variantsMissing.length).map(module => `${module.id}: ${module.variantsMissing.join(', ')}`), []);
});

test('a threshold below 0.97 says why', () => {
  assert.deepEqual(all.lowered.filter(source => !source.note).map(source => `${source.suite}: ${source.name}`), [], 'add a threshold_note (CONTRIBUTING.md, "Add a parity fixture")');
});
