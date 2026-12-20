#!/usr/bin/env node
// Derives River Compass and River Signal data from the published catalog snapshot
// and evidence-backed offers layer. Reads only already-validated data; never collects,
// publishes or guesses. Unknown values stay null and are rendered as "Unknown".
// Usage: node scripts/compass-data.mjs  -> JSON on stdout.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { FACTORS, DEFAULT_WEIGHTS, factorsOf, rank, explain } from '../src/freebies/tools/public/compass-score.mjs';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const { loadFreebiesData } = require('../src/freebies/data.cjs');
const { readOffersFile, resolveHardClaim, HARD_CLAIM_KEYS, summarizeCatalogOfferCoverage } = require('../src/freebies/offers.cjs');
const { reviewDueAt, isReviewOverdue, REVIEW_TTL_DAYS } = require('../river/shared/eligibility.cjs');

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

function classifyDomain(r, offer) {
  if (offer?.domain_class) return offer.domain_class;
  const rt = r.resource_type || '';
  if (['public_course', 'free_guide', 'tutorial', 'free_certification_opportunity', 'professional_pathway'].includes(rt)) {
    return 'learning_material';
  }
  const blob = [r.title, r.summary, ...(r.categories || []), ...(r.tags || [])].join(' ').toLowerCase();
  if (rt === 'model' || rt === 'prompt' || /\b(llm|diffusion|whisper|mcp|agent|comfyui|ollama|llama\.cpp|rag|openrouter|gemini|claude|openai|tts|voice synthesis|generative ai|ai-video|ai-audio|ai-agents)\b/.test(blob)) {
    return 'ai_native';
  }
  if (rt === 'workflow' || /\b(kdenlive|audacity|ffmpeg|subtitle|n8n|activepieces|windmill|pexels|mixkit|freesound|obs|shotcut|davinci|photopea|inkscape|krita|gimp|openrefine|excalidraw|tesseract|ocr|automation)\b/.test(blob)) {
    return 'ai_workflow_companion';
  }
  return 'ordinary_utility';
}

function inferActionVerb(r, offer) {
  if (offer?.action_verb) return offer.action_verb;
  if (['public_course', 'free_guide', 'tutorial', 'free_certification_opportunity', 'professional_pathway'].includes(r.resource_type)) {
    return 'Read guide';
  }
  if (r.requirements?.setup && /desktop|local_|docker|cli/i.test(r.requirements.setup)) {
    return 'Download from source';
  }
  return 'Open provider';
}

function words(r, offer) {
  return [
    r.title,
    r.summary,
    r.contributor?.name || '',
    r.access?.limits || '',
    r.access?.free_portion || '',
    ...(r.tags || []),
    ...(r.categories || []),
    ...(r.journeys || []),
    ...(r.use_cases || []),
    ...(offer?.task_families || []),
    ...(offer?.export?.formats || []),
    offer?.zero_payment_output?.summary || ''
  ]
    .join(' ')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.+#-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadOptionalJson(relPath, fallback) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return fallback;
  try { return JSON.parse(fs.readFileSync(full, 'utf8')); } catch { return fallback; }
}

export function buildCompassData(data) {
  const asOf = data.evalNow instanceof Date ? data.evalNow.toISOString() : String(data.evalNow);
  const contentDir = path.join(data.rootDir || ROOT, 'content', 'freebies');
  const offersDoc = readOffersFile(contentDir);
  const offersById = new Map();
  for (const o of offersDoc.offers || []) {
    if (!offersById.has(o.stable_id)) offersById.set(o.stable_id, []);
    offersById.get(o.stable_id).push(o);
  }
  const dossiersDoc = loadOptionalJson('content/freebies/dossiers.json', { dossiers: [] });
  const dossierSlugs = new Set((dossiersDoc.dossiers || []).map((d) => d.slug));
  const kitResourceIds = new Set();
  for (const kit of data.kits || []) {
    for (const id of [...(kit.resources || []), ...(kit.resource_ids || []), ...((kit.steps || []).flatMap((s) => s.resources || s.resource_ids || []))]) {
      kitResourceIds.add(id);
    }
  }

  const items = data.activeResources.map((r) => {
    const offerList = offersById.get(r.stable_id) || [];
    const offer = offerList[0] || null;
    const claims = {};
    for (const key of HARD_CLAIM_KEYS) {
      claims[key] = resolveHardClaim(offer, r, key).value;
    }
    return {
      stable_id: r.stable_id,
      slug: r.slug,
      title: r.title,
      summary: r.summary,
      contributor: r.contributor?.name ?? null,
      journeys: r.journeys || [],
      terms: words(r, offer),
      factors: factorsOf(r, asOf),
      access_class: r.access?.class ?? null,
      limits: r.access?.limits ?? null,
      commercial_use: r.license?.commercial_use ?? null,
      spdx: r.license?.spdx ?? null,
      phone_friendly: typeof r.requirements?.phone_friendly === 'boolean' ? r.requirements.phone_friendly : null,
      gpu_required: typeof r.requirements?.gpu_required === 'boolean' ? r.requirements.gpu_required : null,
      setup: r.requirements?.setup ?? null,
      verification_level: r.verification?.level ?? null,
      last_verified: r.verification?.last_verified_at ?? null,
      region: r.access?.region ?? null,
      domain_class: classifyDomain(r, offer),
      action_verb: inferActionVerb(r, offer),
      task_families: offer?.task_families || [],
      export_formats: offer?.export?.formats || [],
      first_paywall: offer?.zero_payment_output?.first_paywall ?? r.access?.upsell ?? null,
      has_offer_profile: Boolean(offer),
      plan_variants: offerList.map((o) => ({ offer_id: o.offer_id, plan: o.plan, region: o.region })),
      has_dossier: dossierSlugs.has(r.slug),
      in_kit: kitResourceIds.has(r.stable_id) || kitResourceIds.has(r.slug) || (r.related?.kits?.length ?? 0) > 0,
      claims,
      url: `/freebies/r/${r.slug}/`,
      canonical_url: r.canonical_url
    };
  }).sort((a, b) => a.title.localeCompare(b.title, 'en'));

  const ranked = rank(items, { weights: DEFAULT_WEIGHTS }).map((it) => ({
    slug: it.slug,
    score: Math.round(it.score * 1000) / 1000,
    why: explain(it, DEFAULT_WEIGHTS)
  }));
  const journeys = (data.journeys || []).map((j) => ({ id: j.id, title: j.title }));
  const offerCoverage = summarizeCatalogOfferCoverage(data.activeResources, offersDoc);
  return {
    asOf,
    catalogVersion: data.versionDoc?.catalog_version ?? data.snapshot?.catalog_version ?? null,
    factors: FACTORS,
    defaultWeights: DEFAULT_WEIGHTS,
    journeys,
    synonyms: data.synonyms || {},
    offerCoverage,
    items,
    defaultRanking: ranked
  };
}

export function buildSignalData(data) {
  const asOf = data.evalNow instanceof Date ? data.evalNow.toISOString() : String(data.evalNow);
  const freshness = { fresh: [], due: [], stale: [], unknown: [] };
  const unknownRights = [];
  let cohort30 = 0;
  let cohort90 = 0;
  let overdue = 0;
  let regionUnknown = 0;

  for (const r of data.activeResources) {
    const f = freshnessOf(r.verification?.last_verified_at, asOf);
    const dueIso = reviewDueAt(r);
    const ttl = REVIEW_TTL_DAYS[r.access?.class] ?? null;
    if (ttl === 30) cohort30 += 1;
    else if (ttl === 90) cohort90 += 1;
    if (isReviewOverdue(r, asOf)) overdue += 1;
    if (!r.access?.region) regionUnknown += 1;

    freshness[f.state].push({
      stable_id: r.stable_id,
      slug: r.slug,
      title: r.title,
      days: f.days,
      last_verified: r.verification?.last_verified_at ?? null,
      review_due_at: dueIso
    });
    if (!['allowed', 'restricted', 'noncommercial_only'].includes(r.license?.commercial_use)) {
      unknownRights.push({ stable_id: r.stable_id, slug: r.slug, title: r.title });
    }
  }
  for (const k of Object.keys(freshness)) {
    freshness[k].sort((a, b) => (b.days ?? -1) - (a.days ?? -1) || a.title.localeCompare(b.title, 'en'));
  }

  // Material changes between consecutive published snapshots of the same stable_id
  const byId = new Map();
  for (const c of data.changes) {
    if (!c.resource) continue;
    if (!byId.has(c.stable_id)) byId.set(c.stable_id, []);
    byId.get(c.stable_id).push(c);
  }
  const material = [];
  for (const list of byId.values()) {
    list.sort((a, b) => (a.catalog_version - b.catalog_version) || String(a.at).localeCompare(String(b.at)));
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1], cur = list[i];
      if (cur.action === 'withdrawn') continue;
      const diff = materialDiff(prev.resource, cur.resource);
      if (diff.length) {
        material.push({
          stable_id: cur.stable_id,
          slug: cur.slug,
          title: cur.title,
          at: cur.at,
          catalog_version: cur.catalog_version,
          from_version: prev.catalog_version,
          href: cur.href,
          eligible: cur.eligible,
          changes: diff
        });
      }
    }
  }

  // Also include verified editorial change stories from content/freebies/change-events.json
  const curatedEventsDoc = loadOptionalJson('content/freebies/change-events.json', { events: [] });
  const curatedEvents = (curatedEventsDoc.events || []).filter((e) => e.channel === 'public_change');
  for (const ev of curatedEvents) {
    if (ev.changes && ev.changes.length > 0 && !material.some((m) => m.stable_id === ev.stable_id && m.catalog_version === ev.catalog_version)) {
      material.push({
        event_id: ev.event_id,
        event_type: ev.event_type,
        stable_id: ev.stable_id,
        slug: ev.slug,
        title: ev.title,
        at: ev.changed_at,
        published_at: ev.published_on_river_at,
        last_checked_at: ev.last_checked_at,
        catalog_version: ev.catalog_version,
        from_version: ev.from_version ?? Math.max(1, ev.catalog_version - 1),
        href: `/freebies/r/${ev.slug}/`,
        eligible: ev.event_type !== 'retired',
        task_impact: ev.task_impact,
        verification_method: ev.verification_method,
        source_url: ev.source_url,
        next_action: ev.next_action,
        changes: ev.changes
      });
    }
  }

  material.sort((a, b) => String(b.at).localeCompare(String(a.at)) || a.title.localeCompare(b.title, 'en'));
  const withdrawn = data.changes
    .filter((c) => c.action === 'withdrawn')
    .map((c) => ({ stable_id: c.stable_id, slug: c.slug, title: c.title, at: c.at, catalog_version: c.catalog_version, href: c.href }))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));

  const counts = {
    active: data.activeResources.length,
    fresh: freshness.fresh.length,
    due: freshness.due.length,
    stale: freshness.stale.length,
    unknownFreshness: freshness.unknown.length,
    unknownRights: unknownRights.length,
    unknownRegion: regionUnknown,
    cohort30,
    cohort90,
    overdue,
    material: material.length,
    withdrawn: withdrawn.length
  };
  return {
    asOf,
    catalogVersion: data.versionDoc?.catalog_version ?? data.snapshot?.catalog_version ?? null,
    counts,
    freshness,
    unknownRights: unknownRights.sort((a, b) => a.title.localeCompare(b.title, 'en')),
    material: material.slice(0, 200),
    curatedEvents,
    withdrawn
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const data = loadFreebiesData();
  process.stdout.write(JSON.stringify({ compass: buildCompassData(data), signal: buildSignalData(data) }));
}
