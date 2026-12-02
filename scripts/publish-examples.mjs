#!/usr/bin/env node
// Publish the Formats tab's example videos: each kit/recipes/<id>/example.mp4
// rendered here that differs from kit/recipes/examples.json is uploaded to the
// examples release as <id>.mp4 (replacing the old one) and the manifest's
// sha256 and size are updated. Commit examples.json afterwards; the videos
// themselves never go in git or the npm package.
//
//   node scripts/publish-examples.mjs [--dry-run] [--only id,id]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RECIPES = path.join(ROOT, 'kit', 'recipes');
const MANIFEST = path.join(RECIPES, 'examples.json');
const REPO = 'ClutchCut/launchclip';
const dry = process.argv.includes('--dry-run');
const onlyAt = process.argv.indexOf('--only');
const only = onlyAt > 0 ? new Set(process.argv[onlyAt + 1].split(',')) : null;

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
const work = mkdtempSync(path.join(os.tmpdir(), 'launchclip-examples-'));
const changed = [];
try {
  for (const id of readdirSync(RECIPES).sort()) {
    const local = path.join(RECIPES, id, 'example.mp4');
    if (!existsSync(local) || (only && !only.has(id))) continue;
    const body = readFileSync(local);
    const sha256 = createHash('sha256').update(body).digest('hex');
    if (manifest.videos[id]?.sha256 === sha256) continue;
    const file = `${id}.mp4`;
    copyFileSync(local, path.join(work, file));
    changed.push(file);
    manifest.videos[id] = { file, bytes: body.length, sha256 };
  }
  if (!changed.length) { console.log('examples: nothing new to publish'); process.exit(0); }
  console.log(`examples: ${dry ? 'would upload' : 'uploading'} ${changed.join(', ')} to ${manifest.release}`);
  if (!dry) {
    execFileSync('gh', ['release', 'upload', manifest.release, '--repo', REPO, '--clobber', ...changed.map((file) => path.join(work, file))], { stdio: 'inherit' });
    manifest.videos = Object.fromEntries(Object.entries(manifest.videos).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log('examples: kit/recipes/examples.json updated; commit it');
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
