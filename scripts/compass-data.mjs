#!/usr/bin/env node
// Derives River Compass and River Signal data from the published catalog snapshot.
// Reads only the already-validated snapshot (via src/freebies/data.cjs); never collects,
// publishes or guesses. Unknown values stay null and are rendered as "Unknown".
// Usage: node scripts/compass-data.mjs  -> JSON on stdout.
import { createRequire } from 'node:module';
import { FACTORS, DEFAULT_WEIGHTS, factorsOf, rank, explain } from '../src/freebies/tools/public/compass-score.mjs';

const require = createRequire(import.meta.url);
const { loadFreebiesData } = require('../src/freebies/data.cjs');

const DAY = 86400000;
// Material fields: a change in any of these alters what "free" means for a visitor.
export const MATERIAL = Object.freeze([
  ['access.class', 'Access type'],
  ['access.limits', 'Free limits'],
  ['access.free_portion', 'What is free'],
  ['access.upsell', 'Paid upsell'],
  ['access.registration_required', 'Registration required'],
  ['access.account_required', 'Account required'],
  ['license.spdx', 'Licence'],
  ['license.commercial_use', 'Commercial use'],
  ['requirements.phone_friendly', 'Phone friendly'],
  ['requirements.gpu_required', 'GPU required'],
]);

const get = (o, p) => p.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
const norm = (v) => (v === undefined ? null : v);

export function materialDiff(before, after) {
  const out = [];
  for (const [p, label] of MATERIAL) {
    const a = norm(get(before, p)), b = norm(get(after, p));
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ field: p, label, before: a, after: b });
  }
  return out;
}

export function freshnessOf(lastVerified, asOf) {
  const v = Date.parse(lastVerified || ''), ref = Date.parse(asOf || '');
  if (!Number.isFinite(v) || !Number.isFinite(ref)) return { state: 'unknown', days: null };
  const days = Math.max(0, Math.floor((ref - v) / DAY));
  return { state: days <= 30 ? 'fresh' : days <= 90 ? 'due' : 'stale', days };
}

function words(r) {
  return [r.title, r.summary, ...(r.tags || []), ...(r.categories || []), ...(r.journeys || []), ...(r.use_cases || [])]
    .join(' ').toLowerCase().replace(/[^\p{L}\p{N}\s.+#-]/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function buildCompassData(data) {
  const asOf = data.evalNow instanceof Date ? data.evalNow.toISOString() : String(data.evalNow);
  const items = data.activeResources.map((r) => ({
    slug: r.slug, title: r.title, summary: r.summary, journeys: r.journeys || [],
    terms: words(r), factors: factorsOf(r, asOf),
    access_class: r.access?.class ?? null, limits: r.access?.limits ?? null,
    commercial_use: r.license?.commercial_use ?? null, spdx: r.license?.spdx ?? null,
    phone_friendly: typeof r.requirements?.phone_friendly === 'boolean' ? r.requirements.phone_friendly : null,
    gpu_required: typeof r.requirements?.gpu_required === 'boolean' ? r.requirements.gpu_required : null,
    last_verified: r.verification?.last_verified_at ?? null, url: `/freebies/r/${r.slug}/`,
  })).sort((a, b) => a.title.localeCompare(b.title, 'en'));
  const ranked = rank(items, { weights: DEFAULT_WEIGHTS }).map((it) => ({ slug: it.slug, score: Math.round(it.score * 1000) / 1000, why: explain(it, DEFAULT_WEIGHTS) }));
  const journeys = (data.journeys || []).map((j) => ({ id: j.id, title: j.title }));
  return { asOf, catalogVersion: data.versionDoc?.catalog_version ?? data.snapshot?.catalog_version ?? null, factors: FACTORS, defaultWeights: DEFAULT_WEIGHTS, journeys, items, defaultRanking: ranked };
}

export function buildSignalData(data) {
  const asOf = data.evalNow instanceof Date ? data.evalNow.toISOString() : String(data.evalNow);
  const freshness = { fresh: [], due: [], stale: [], unknown: [] };
  const unknownRights = [];
  for (const r of data.activeResources) {
    const f = freshnessOf(r.verification?.last_verified_at, asOf);
    freshness[f.state].push({ slug: r.slug, title: r.title, days: f.days, last_verified: r.verification?.last_verified_at ?? null });
    if (!['allowed', 'restricted', 'noncommercial_only'].includes(r.license?.commercial_use)) unknownRights.push({ slug: r.slug, title: r.title });
  }
  for (const k of Object.keys(freshness)) freshness[k].sort((a, b) => (b.days ?? -1) - (a.days ?? -1) || a.title.localeCompare(b.title, 'en'));
  // Material changes between consecutive published snapshots of the same stable_id.
  const byId = new Map();
  for (const c of data.changes) { if (!c.resource) continue; if (!byId.has(c.stable_id)) byId.set(c.stable_id, []); byId.get(c.stable_id).push(c); }
  const material = [];
  for (const list of byId.values()) {
    list.sort((a, b) => (a.catalog_version - b.catalog_version) || String(a.at).localeCompare(String(b.at)));
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1], cur = list[i];
      if (cur.action === 'withdrawn') continue;
      const diff = materialDiff(prev.resource, cur.resource);
      if (diff.length) material.push({ slug: cur.slug, title: cur.title, at: cur.at, catalog_version: cur.catalog_version, from_version: prev.catalog_version, href: cur.href, eligible: cur.eligible, changes: diff });
    }
  }
  material.sort((a, b) => String(b.at).localeCompare(String(a.at)) || a.title.localeCompare(b.title, 'en'));
  const withdrawn = data.changes.filter((c) => c.action === 'withdrawn')
    .map((c) => ({ slug: c.slug, title: c.title, at: c.at, catalog_version: c.catalog_version, href: c.href }))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const counts = { active: data.activeResources.length, fresh: freshness.fresh.length, due: freshness.due.length, stale: freshness.stale.length, unknownFreshness: freshness.unknown.length, unknownRights: unknownRights.length, material: material.length, withdrawn: withdrawn.length };
  return { asOf, counts, freshness, unknownRights: unknownRights.sort((a, b) => a.title.localeCompare(b.title, 'en')), material: material.slice(0, 200), withdrawn };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const data = loadFreebiesData();
  process.stdout.write(JSON.stringify({ compass: buildCompassData(data), signal: buildSignalData(data) }));
}
