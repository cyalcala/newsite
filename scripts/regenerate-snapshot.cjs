'use strict';
// Reproducible snapshot regeneration (see docs/freebies/snapshot-regeneration.md).
// Usage: node scripts/regenerate-snapshot.cjs [baseRef=HEAD]
// Runs the repo's own River CLI against a fresh local lake/catalog, then merges history from baseRef.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const base = process.argv[2] || 'HEAD';
const snapPath = 'data/freebies/catalog.snapshot.json';

const prior = JSON.parse(execFileSync('git', ['show', `${base}:${snapPath}`], { cwd: ROOT, maxBuffer: 1 << 28 }));
const local = fs.mkdtempSync(path.join(os.tmpdir(), 'river-snapshot-'));
const lakePath = path.join(local, 'lake.sqlite');
const catalogPath = path.join(local, 'catalog.sqlite');
const run = (...args) => {
  const r = spawnSync('npm', ['run', '--silent', ...args], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`npm run ${args.join(' ')} failed:\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
};

try {
  run('river:ingest', '--', '--local', '--lake-db', lakePath);
  run('river:refine', '--', '--local', '--lake-db', lakePath);

  // The client update banner relies on a monotonic catalog_version.
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(catalogPath);
  try {
    db.exec(fs.readFileSync(path.join(ROOT, 'river/migrations/catalog/0001_initial_catalog.sql'), 'utf8'));
    db.prepare('INSERT OR REPLACE INTO catalog_meta (id, catalog_version, pipeline_status, paused, updated_at) VALUES (1, ?, ?, 0, ?)')
      .run(prior.catalog_version, 'ok', new Date().toISOString());
  } finally {
    db.close();
  }

  const dbArgs = ['--local', '--lake-db', lakePath, '--catalog-db', catalogPath];
  // The publish gateway caps each batch. Export only after all batches have finished.
  let complete = false;
  for (let i = 0; i < 10; i += 1) {
    const out = run('river:publish', '--', ...dbArgs);
    console.log(`publish #${i + 1}: ${out.trim().slice(0, 200)}`);
    complete = JSON.parse(out).status === 'no_changes';
    if (complete) break;
  }
  if (!complete) throw new Error('Snapshot publication did not finish within 10 batches');
  run('river:export', '--', ...dbArgs);
  execFileSync(process.execPath, ['scripts/merge-snapshot-history.cjs', base], { cwd: ROOT, stdio: 'inherit' });
} finally {
  fs.rmSync(local, { recursive: true, force: true });
}
