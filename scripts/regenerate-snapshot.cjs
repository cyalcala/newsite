'use strict';
// Reproducible snapshot regeneration (see docs/freebies/snapshot-regeneration.md).
// Usage: node scripts/regenerate-snapshot.cjs [baseRef=HEAD]
// Runs the repo's own River CLI against a fresh local lake/catalog, then merges history from baseRef.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const base = process.argv[2] || 'HEAD';
const local = path.join(ROOT, '.river-local');
const snapPath = 'data/freebies/catalog.snapshot.json';

const prior = JSON.parse(execFileSync('git', ['show', `${base}:${snapPath}`], { cwd: ROOT, maxBuffer: 1 << 28 }));
const run = (...args) => {
  const r = spawnSync('npm', ['run', '--silent', ...args], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`npm run ${args.join(' ')} failed:\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
};

fs.rmSync(local, { recursive: true, force: true });
run('river:ingest', '--', '--local');
run('river:refine', '--', '--local');

// Seed the catalog DB at the base snapshot's catalog_version so the new publish gets a strictly higher version
// (the client update banner relies on a monotonic catalog_version).
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(path.join(local, 'catalog.sqlite'));
db.exec(fs.readFileSync(path.join(ROOT, 'river/migrations/catalog/0001_initial_catalog.sql'), 'utf8'));
db.prepare('INSERT OR REPLACE INTO catalog_meta (id, catalog_version, pipeline_status, paused, updated_at) VALUES (1, ?, ?, 0, ?)')
  .run(prior.catalog_version, 'ok', new Date().toISOString());
db.close();

// The publish gateway caps each batch (DEFAULT_MAX_BATCH_INTENTS); repeat until a batch publishes nothing.
for (let i = 0; i < 10; i += 1) {
  const out = run('river:publish', '--', '--local');
  console.log(`publish #${i + 1}: ${out.trim().slice(0, 200)}`);
  if (/"status":\s*"no_changes"/.test(out)) break;
}
run('river:export', '--', '--local');
execFileSync('node', ['scripts/merge-snapshot-history.cjs', base], { cwd: ROOT, stdio: 'inherit' });
