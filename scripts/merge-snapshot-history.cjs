'use strict';
// Reproducible history-preserving merge for data/freebies/catalog.snapshot.json.
//
// Why: a fresh local lake (gitignored) has no history, so a plain `river:export` would reset
// first_published_at / updated_at / rank / content_version of every previously published record.
// This script takes the freshly exported snapshot and a base git ref, then:
//   * keeps resources whose curated fields are unchanged byte-identical from the base snapshot,
//   * for changed resources keeps first_published_at/rank, applies the new curated fields,
//     sets updated_at=generated_at and increments content_version,
//   * appends 'published'/'updated' entries to `changes` ahead of the base history.
// Usage: node scripts/merge-snapshot-history.cjs [baseRef=HEAD]
// Procedure is documented in docs/freebies/snapshot-regeneration.md.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const FILE = 'data/freebies/catalog.snapshot.json';
const VOLATILE = new Set(['updated_at', 'first_published_at', 'rank', 'content_version']);
const base = process.argv[2] || 'HEAD';

const old = JSON.parse(execFileSync('git', ['show', `${base}:${FILE}`], { cwd: ROOT, maxBuffer: 1 << 28 }));
const next = JSON.parse(fs.readFileSync(path.join(ROOT, FILE), 'utf8'));
const stable = (r) => JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => !VOLATILE.has(k))));
const oldBy = new Map(old.resources.map((r, i) => [r.slug, { r, i }]));

const resources = [];
const added = [];
const updated = [];
for (const r of next.resources) {
  const prev = oldBy.get(r.slug);
  if (!prev) {
    resources.push({ r, order: 1e9 });
    added.push(r.stable_id);
  } else if (stable(prev.r) === stable(r)) {
    resources.push({ r: prev.r, order: prev.i });
  } else {
    const merged = { ...r, first_published_at: prev.r.first_published_at, rank: prev.r.rank };
    merged.updated_at = next.generated_at;
    merged.content_version = prev.r.content_version + 1;
    resources.push({ r: merged, order: prev.i });
    updated.push(r.stable_id);
  }
}
resources.sort((a, b) => a.order - b.order || a.r.slug.localeCompare(b.r.slug));
const at = next.last_success_at;
const v = next.catalog_version;
next.resources = resources.map((x) => x.r);
const activeIds = new Set(next.resources.map((r) => r.stable_id));
const unavailable = new Map([...old.unavailable, ...next.unavailable].map((r) => [r.stable_id, r]));
const withdrawals = [];
for (const prior of old.resources) {
  if (activeIds.has(prior.stable_id) || unavailable.has(prior.stable_id)) continue;
  const editorialPath = path.join(ROOT, 'content/freebies/resources', prior.slug + '.json');
  if (!fs.existsSync(editorialPath)) continue;
  const editorial = JSON.parse(fs.readFileSync(editorialPath, 'utf8'));
  if (editorial.stable_id !== prior.stable_id || editorial.status !== 'withdrawn') continue;
  unavailable.set(prior.stable_id, {
    stable_id: prior.stable_id, slug: prior.slug, title: prior.title,
    reason: 'withdrawn', alternative_stable_id: null, at
  });
  withdrawals.push(prior.stable_id);
}
next.unavailable = [...unavailable.values()].filter((r) => !activeIds.has(r.stable_id));
next.counts.withdrawn = next.unavailable.filter((r) => r.reason === 'withdrawn').length;
next.counts.expired = next.unavailable.filter((r) => r.reason === 'expired').length;
next.changes = [
  ...added.map((stable_id) => ({ stable_id, action: 'published', at, catalog_version: v })),
  ...updated.map((stable_id) => ({ stable_id, action: 'updated', at, catalog_version: v })),
  ...withdrawals.map((stable_id) => ({ stable_id, action: 'withdrawn', at, catalog_version: v })),
  ...old.changes
];
next.counts.first_published = old.counts.first_published + added.length;
next.counts.updated = updated.length;
fs.writeFileSync(path.join(ROOT, FILE), JSON.stringify(next, null, 2) + '\n');
console.log(JSON.stringify({ added: added.length, updated: updated.length, resources: next.resources.length, changes: next.changes.length }));
